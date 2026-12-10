// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16, euint64, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

/// @title DarkLot
/// @notice Sealed-bid auction for an encrypted lot of 8 items, played for chips.
/// Seats cost a cUSDT ticket that funds the season pool. Rules: DESIGN.md v0.2.
contract DarkLot is ZamaEthereumConfig, IERC7984Receiver {
    // ---------------------------------------------------------------- constants

    uint8 public constant SLOTS = 8;
    uint8 public constant SEATS = 4;
    uint8 public constant ROUNDS = 3;
    uint64 public constant STAKE = 400;
    uint64 public constant TICKET_PRICE = 1_000_000; // 1 cUSDT (6 decimals)
    uint64 public constant PLATFORM_PCT = 10; // of ticket sales; the rest goes to the season pool
    uint64 public constant FEE_PCT = 0; // Published for clients that also support earlier deployments.
    uint16 public constant BID_CAP = uint16(STAKE);
    uint64 public constant GRANT = 10_000;
    uint64 public constant RELIEF = STAKE;
    uint64 public constant RELIEF_COOLDOWN = 1 days;
    uint64 public constant BID_WINDOW = 120;
    uint8 public constant SAMPLE_VOUCHER_RECIPE = 1;

    // Role ids follow web/src/game/engine.ts ROLES order.
    uint8 private constant EYE = 0;
    uint8 private constant COUNTER = 1;
    uint8 private constant SCAVENGER = 2;
    uint8 private constant RUNNER = 3;
    uint8 private constant OWL = 4;
    uint8 private constant APPRAISER = 5;
    uint8 private constant INFORMANT = 6;
    uint8 private constant ROLE_COUNT = 7;

    enum Phase {
        Seating,
        Bidding,
        Resolving,
        Done
    }

    /// @dev Bots: the bot process fills empty seats. Pvp: humans only, seats wait until four players join.
    enum Mode {
        Bots,
        Pvp
    }

    enum Scout {
        None,
        Appraise, // true total of Rare-looking items only
        Sample, // one random slot's tier, fake flag and value
        Glimpse // two distinct random slots' visible tiers
    }

    // ---------------------------------------------------------------- storage

    struct Seat {
        address player;
        uint8 role;
        uint8 usedScouts; // bitmask of Scout kinds already registered
        Scout scout; // pending, runs before the next round's bids
        bool sampleVoucherPending; // reserved until there is a next round
        bool bidThisRound;
        euint16 bid;
        euint16[3] scoutResult; // private appraisal handles by round
        uint8[3] scoutReveals; // by round: kind in high 2 bits, then two 3-bit slot indices
        euint8[3] feedback; // by round
    }

    struct Lot {
        euint8[8] items; // true value
        euint8[8] tiers; // visible tier 0..3
        ebool[8] fakes;
        euint16 total;
        euint16 reserve; // min(total * 80%, BID_CAP)
        euint16 rareValue; // lazily calculated for the first appraisal
        euint8 scrapCount; // public clue 0
        euint8 rarePlus; // Counter
        euint8 maxTier; // Eye
        euint16 low; // Scavenger
        euint8 fakeCount; // Appraiser
        uint8 runnerStart; // Runner sees slots runnerStart + 0..3 (mod 8)
        uint8 clue1; // tier revealed after round 1
        uint8 clue2; // full item revealed after round 2
        bytes32 scoutSeed; // fixed at seal so closeRound cannot pick prevrandao for scouts
    }

    struct Table {
        Mode mode;
        Phase phase;
        uint8 round;
        uint8 seated;
        uint8 nBids; // bids submitted this round
        uint8 winner;
        bool sold;
        uint16 price;
        uint16 value;
        uint64 deadline;
        uint8[4] order; // seats in submission order this round
        uint8[4] prevOrder; // last round's processing order, earliest first
        // round result, publicly decryptable once the round is closed
        euint8 leaderH;
        ebool soldH;
        euint16 priceH;
        euint16 valueH;
    }

    struct RevealedItem {
        uint8 tier;
        uint8 value;
        bool fake;
    }

    struct Collectible {
        address owner;
        uint8 tier;
        uint8 value;
        bool fake;
    }

    uint256[2] public openTable; // seating table per Mode
    uint256 public tableCount; // ids handed out so far
    mapping(uint256 => Table) internal _tables;
    mapping(uint256 => Seat[4]) internal _seats;
    mapping(uint256 => Lot) internal _lots;

    mapping(address => uint64) public balanceOf;
    mapping(address => bool) public registered;
    mapping(address => uint64) public lastRelief;
    mapping(address => int256) public auctionProfit; // sum of value minus price over lots won
    mapping(address => uint32) public lotsWon;
    int256 public house;

    /// @dev A ticket order paid through cUSDT transferAndCall; `paid` is publicly decrypted to confirm it.
    struct Purchase {
        address buyer;
        uint32 count;
        ebool paid;
        bool confirmed;
        uint32 season;
    }

    address public immutable owner;
    address public immutable cusdt;
    Purchase[] public purchases;
    mapping(address => uint32) public tickets;
    uint32 public season = 1;
    mapping(uint32 => uint256) public seasonPool; // cUSDT units
    uint256 public platformFunds; // cUSDT units
    uint256 public revenue; // all confirmed ticket sales, cUSDT units
    uint256 public withdrawn; // cUSDT units the owner has taken out for payouts
    mapping(uint32 => mapping(address => int256)) public seasonProfit;
    mapping(uint32 => mapping(address => uint32)) public seasonLots;
    mapping(uint256 => bool) public lotItemsClaimed;
    mapping(uint256 => Collectible) public collectibles;
    mapping(address => uint256) public sampleVouchers;

    // ---------------------------------------------------------------- events

    event Joined(uint256 indexed tableId, uint8 seat, address indexed player, uint8 role);
    event Left(uint256 indexed tableId, address indexed player);
    event Sealed(uint256 indexed tableId, uint8 runnerStart, uint8 clue1, uint8 clue2);
    event BidPlaced(uint256 indexed tableId, uint8 round, uint8 seat);
    event RoundClosed(uint256 indexed tableId, uint8 round);
    event RoundResult(uint256 indexed tableId, uint8 round, uint8 leader, bool sold, uint16 price, uint16 value);
    event Settled(uint256 indexed tableId, bool sold, address winner, uint16 price, uint16 value);
    event ReliefClaimed(address indexed player, uint64 amount);
    event TicketsOrdered(uint256 indexed purchaseId, address indexed buyer, uint32 count);
    event TicketsConfirmed(uint256 indexed purchaseId, address indexed buyer, uint32 count, bool paid);
    event SeasonStarted(uint32 season);
    event Withdrawn(address indexed to, uint64 amount);
    event LotItemsClaimed(uint256 indexed tableId, address indexed winner);
    event ItemsSold(address indexed player, uint256[] itemIds, uint64 proceeds);
    event ItemsRedeemed(address indexed player, uint8 indexed recipeId, uint256[] itemIds);

    // ---------------------------------------------------------------- errors

    error BadRole();
    error BadScout();
    error BadPhase();
    error InsufficientChips();
    error AlreadySeated();
    error NotSeated();
    error AlreadyBid();
    error DeadlinePassed();
    error RoundStillOpen();
    error ReliefNotAllowed();
    error NotToken();
    error BadCount();
    error AlreadyConfirmed();
    error NoTicket();
    error NotOwner();
    error OverWithdraw();
    error LotNotSold();
    error LotItemsAlreadyClaimed();
    error MismatchedLotValue();
    error NotItemOwner(uint256 itemId);
    error BadRecipe();
    error NoSampleVoucher();

    constructor(address cusdt_) {
        owner = msg.sender;
        cusdt = cusdt_;
        openTable[uint8(Mode.Pvp)] = 1;
        _tables[1].mode = Mode.Pvp;
        tableCount = 2;
    }

    // ---------------------------------------------------------------- tickets and seasons

    /// @notice cUSDT transferAndCall hook: `data` is abi.encode(uint32 count). Only an exact payment is kept; the token
    /// refunds anything else. Confirm with confirmTickets once `paid` is publicly decrypted.
    function onConfidentialTransferReceived(
        address,
        address from,
        euint64 amount,
        bytes calldata data
    ) external returns (ebool) {
        if (msg.sender != cusdt) revert NotToken();
        uint32 count = abi.decode(data, (uint32));
        if (count == 0) revert BadCount();
        ebool paid = FHE.eq(amount, uint64(count) * TICKET_PRICE);
        FHE.allowThis(paid);
        FHE.allowTransient(paid, msg.sender);
        FHE.makePubliclyDecryptable(paid);
        purchases.push(Purchase(from, count, paid, false, season));
        emit TicketsOrdered(purchases.length - 1, from, count);
        return paid;
    }

    /// @notice Credit an order once its KMS-signed `paid` flag is in. Anyone can call.
    /// @param cleartexts abi.encode(bool paid) as returned by the relayer for purchases(id).paid.
    function confirmTickets(uint256 id, bytes calldata cleartexts, bytes calldata decryptionProof) external {
        Purchase storage o = purchases[id];
        if (o.confirmed) revert AlreadyConfirmed();
        bytes32[] memory h = new bytes32[](1);
        h[0] = FHE.toBytes32(o.paid);
        FHE.checkSignatures(h, cleartexts, decryptionProof);
        bool paid = abi.decode(cleartexts, (bool));
        o.confirmed = true;
        if (paid) {
            tickets[o.buyer] += o.count;
            uint256 total = uint256(o.count) * TICKET_PRICE;
            uint256 cut = (total * PLATFORM_PCT) / 100;
            revenue += total;
            platformFunds += cut;
            seasonPool[o.season] += total - cut;
        }
        emit TicketsConfirmed(id, o.buyer, o.count, paid);
    }

    /// @notice Owner takes ticket revenue out to pay the season's leaderboard and the platform off chain.
    function withdraw(address to, uint64 amount) external {
        if (msg.sender != owner) revert NotOwner();
        if (withdrawn + amount > revenue) revert OverWithdraw();
        withdrawn += amount;
        euint64 enc = FHE.asEuint64(amount);
        FHE.allowTransient(enc, cusdt);
        IERC7984(cusdt).confidentialTransfer(to, enc);
        emit Withdrawn(to, amount);
    }

    /// @notice Close the current season's scores and pool; later lots and ticket sales count toward the next one.
    function newSeason() external {
        if (msg.sender != owner) revert NotOwner();
        emit SeasonStarted(++season);
    }

    // ---------------------------------------------------------------- chips

    /// @notice Top up a player who cannot afford a seat, once per cooldown.
    function claimRelief() external {
        if (!registered[msg.sender]) revert ReliefNotAllowed();
        if (balanceOf[msg.sender] >= STAKE) revert ReliefNotAllowed();
        if (block.timestamp < lastRelief[msg.sender] + RELIEF_COOLDOWN) revert ReliefNotAllowed();
        lastRelief[msg.sender] = uint64(block.timestamp);
        balanceOf[msg.sender] += RELIEF;
        house -= int256(uint256(RELIEF));
        emit ReliefClaimed(msg.sender, RELIEF);
    }

    // ---------------------------------------------------------------- collectibles

    /// @notice Anyone can register a sold lot's items for its winner using the public decryption proof.
    /// @dev Cleartexts must follow lotItemHandles: tier, value, fake for each slot in order.
    function claimLotItems(uint256 id, bytes calldata cleartexts, bytes calldata decryptionProof) external {
        Table storage t = _tables[id];
        if (t.phase != Phase.Done || !t.sold) revert LotNotSold();
        if (lotItemsClaimed[id]) revert LotItemsAlreadyClaimed();
        FHE.checkSignatures(lotItemHandles(id), cleartexts, decryptionProof);

        RevealedItem[8] memory items = abi.decode(cleartexts, (RevealedItem[8]));
        address winner = _seats[id][t.winner].player;
        uint256 firstItemId = id * SLOTS;
        uint16 total;
        for (uint256 i = 0; i < SLOTS; i++) {
            RevealedItem memory item = items[i];
            total += item.value;
            collectibles[firstItemId + i] = Collectible(winner, item.tier, item.value, item.fake);
        }
        if (total != t.value) revert MismatchedLotValue();
        lotItemsClaimed[id] = true;
        emit LotItemsClaimed(id, winner);
    }

    /// @notice Sell owned items to the house for their verified opening values.
    function sellItems(uint256[] calldata itemIds) external {
        if (itemIds.length == 0) revert BadCount();
        uint64 proceeds;
        for (uint256 i = 0; i < itemIds.length; i++) proceeds += _consumeItem(itemIds[i]).value;
        balanceOf[msg.sender] += proceeds;
        house -= int256(uint256(proceeds));
        emit ItemsSold(msg.sender, itemIds, proceeds);
    }

    /// @notice Exchange three genuine Rare items for one repeat Sample voucher.
    function redeemItems(uint8 recipeId, uint256[] calldata itemIds) external {
        if (recipeId != SAMPLE_VOUCHER_RECIPE || itemIds.length != 3) revert BadRecipe();
        for (uint256 i = 0; i < itemIds.length; i++) {
            Collectible memory item = _consumeItem(itemIds[i]);
            if (item.tier != 2 || item.fake) revert BadRecipe();
        }
        sampleVouchers[msg.sender]++;
        emit ItemsRedeemed(msg.sender, recipeId, itemIds);
    }

    // ---------------------------------------------------------------- seating

    /// @notice Take a seat at the open table of `mode`, pick a role and register the round-1 scout.
    /// @dev The final three arguments retain the existing transaction signature. The 4th join seals the lot.
    function join(Mode mode, uint8 role, Scout scout, uint8, externalEuint16, bytes calldata) external {
        if (role >= ROLE_COUNT) revert BadRole();

        if (!registered[msg.sender]) {
            registered[msg.sender] = true;
            balanceOf[msg.sender] = GRANT;
            house -= int256(uint256(GRANT));
        }
        uint256 id = openTable[uint8(mode)];
        Table storage t = _tables[id];
        Seat[4] storage seats = _seats[id];
        for (uint8 i = 0; i < t.seated; i++) if (seats[i].player == msg.sender) revert AlreadySeated();
        if (balanceOf[msg.sender] < STAKE) revert InsufficientChips();
        if (tickets[msg.sender] == 0) revert NoTicket();

        balanceOf[msg.sender] -= STAKE;
        tickets[msg.sender]--;

        uint8 s = t.seated++;
        seats[s].player = msg.sender;
        seats[s].role = role;
        _registerScout(seats[s], scout);
        emit Joined(id, s, msg.sender, role);

        if (t.seated == SEATS) {
            _seal(id);
            uint256 next = tableCount++;
            openTable[uint8(mode)] = next;
            _tables[next].mode = mode;
        }
    }

    /// @notice Give up a seat before the table fills; stake and ticket are refunded.
    function leave(uint256 id) external {
        Table storage t = _tables[id];
        if (t.phase != Phase.Seating) revert BadPhase();
        Seat[4] storage seats = _seats[id];
        uint8 s = _seatOf(id, msg.sender);
        uint8 last = --t.seated;
        if (s != last) seats[s] = seats[last];
        delete seats[last];
        balanceOf[msg.sender] += STAKE;
        tickets[msg.sender]++;
        emit Left(id, msg.sender);
    }

    // ---------------------------------------------------------------- bidding

    /// @notice Submit this round's sealed bid and register the next round's scout (None in the last round).
    /// @dev The unused arguments retain the existing transaction signature.
    function bid(
        uint256 id,
        externalEuint16 encBid,
        externalEuint16,
        bytes calldata proof,
        Scout next,
        uint8
    ) external {
        _bid(id, encBid, proof, next, false);
    }

    /// @notice Bid and reserve a voucher to repeat Sample before the next round.
    function bidWithSampleVoucher(uint256 id, externalEuint16 encBid, bytes calldata proof) external {
        _bid(id, encBid, proof, Scout.Sample, true);
    }

    function _bid(uint256 id, externalEuint16 encBid, bytes calldata proof, Scout next, bool useVoucher) private {
        Table storage t = _tables[id];
        if (t.phase != Phase.Bidding) revert BadPhase();
        if (block.timestamp >= t.deadline) revert DeadlinePassed();
        uint8 s = _seatOf(id, msg.sender);
        Seat storage seat = _seats[id][s];
        if (seat.bidThisRound) revert AlreadyBid();
        if (t.round == ROUNDS && next != Scout.None) revert BadScout();

        euint16 b = FHE.min(FHE.fromExternal(encBid, proof), BID_CAP);
        if (t.round > 1) b = FHE.max(b, seat.bid); // a bid never goes down
        seat.bid = b;
        FHE.allowThis(b);
        FHE.allow(b, msg.sender);

        seat.bidThisRound = true;
        t.order[t.nBids++] = s;
        if (useVoucher) _reserveSampleVoucher(seat);
        else _registerScout(seat, next);
        emit BidPlaced(id, t.round, s);
    }

    // ---------------------------------------------------------------- resolving

    /// @notice Close the round once everyone has bid or the deadline has passed. Anyone can call.
    function closeRound(uint256 id) external {
        Table storage t = _tables[id];
        if (t.phase != Phase.Bidding) revert BadPhase();
        if (t.nBids < SEATS && block.timestamp < t.deadline) revert RoundStillOpen();
        Lot storage lot = _lots[id];
        Seat[4] storage seats = _seats[id];
        uint8 round = t.round;

        // Earliest submission first; strict > lets it keep the lead on a tie.
        uint8[4] memory order = _processingOrder(t);
        euint16 top = seats[order[0]].bid;
        euint16 second = FHE.asEuint16(0);
        euint8 lead = FHE.asEuint8(order[0]);
        for (uint8 k = 1; k < SEATS; k++) {
            euint16 b = seats[order[k]].bid;
            ebool beats = FHE.gt(b, top);
            second = FHE.select(beats, top, FHE.max(second, b));
            top = FHE.select(beats, b, top);
            lead = FHE.select(beats, FHE.asEuint8(order[k]), lead);
        }

        // reserve >= 6 (total >= 8), so a zero top never sells.
        ebool sold = FHE.ge(top, lot.reserve);
        if (round == 1) sold = FHE.and(sold, FHE.ge(top, FHE.shl(second, 1)));
        else if (round == 2) sold = FHE.and(sold, FHE.ge(FHE.mul(top, 5), FHE.mul(second, 8)));

        _feedback(seats, round, top);

        t.leaderH = lead;
        t.soldH = sold;
        t.priceH = FHE.select(sold, top, FHE.asEuint16(0));
        t.valueH = FHE.select(sold, lot.total, FHE.asEuint16(0));
        _publish8(t.leaderH);
        FHE.allowThis(t.soldH);
        FHE.makePubliclyDecryptable(t.soldH);
        _publish16(t.priceH);
        _publish16(t.valueH);

        if (round < ROUNDS) {
            _runScouts(id, round + 1);
            _revealBetweenRounds(id, round);
        }
        t.phase = Phase.Resolving;
        emit RoundClosed(id, round);
    }

    /// @notice Submit the KMS-signed result of the closed round. Anyone can call.
    /// @param cleartexts abi.encode(leader, sold, price, value) as returned by the relayer for roundHandles(id).
    function finalizeRound(uint256 id, bytes calldata cleartexts, bytes calldata decryptionProof) external {
        Table storage t = _tables[id];
        if (t.phase != Phase.Resolving) revert BadPhase();
        FHE.checkSignatures(_roundHandleList(t), cleartexts, decryptionProof);
        (uint8 leader, bool sold, uint16 price, uint16 value) = abi.decode(cleartexts, (uint8, bool, uint16, uint16));
        emit RoundResult(id, t.round, leader, sold, price, value);

        bool finished = sold || t.round == ROUNDS;
        _finalizeSampleVouchers(id, finished);
        if (finished) {
            _settle(id, leader, sold, price, value);
            return;
        }
        t.round++;
        _startRound(id);
    }

    // ---------------------------------------------------------------- views

    function tableInfo(
        uint256 id
    )
        external
        view
        returns (
            Mode mode,
            Phase phase,
            uint8 round,
            uint8 seated,
            uint64 deadline,
            uint8 winner,
            bool sold,
            uint16 price,
            uint16 value
        )
    {
        Table storage t = _tables[id];
        return (t.mode, t.phase, t.round, t.seated, t.deadline, t.winner, t.sold, t.price, t.value);
    }

    function seatInfo(uint256 id, uint8 s) external view returns (address player, uint8 role, bool bidThisRound) {
        Seat storage seat = _seats[id][s];
        return (seat.player, seat.role, seat.bidThisRound);
    }

    /// @notice Encrypted handles readable by the seat owner: own bid, scout answers and feedback by round.
    function seatHandles(
        uint256 id,
        uint8 s
    ) external view returns (euint16 bidH, euint16[3] memory scoutResult, euint8[3] memory feedback) {
        Seat storage seat = _seats[id][s];
        return (seat.bid, seat.scoutResult, seat.feedback);
    }

    /// @notice The tool used and its slot indices per round. Item contents require the seat's decryption permission.
    function seatScouts(uint256 id, uint8 s) external view returns (uint8[3] memory) {
        return _seats[id][s].scoutReveals;
    }

    function itemHandles(uint256 id, uint8 slot) external view returns (euint8 tier, euint8 value, ebool fake) {
        Lot storage lot = _lots[id];
        return (lot.tiers[slot], lot.items[slot], lot.fakes[slot]);
    }

    /// @notice Handles in the exact order required by claimLotItems.
    function lotItemHandles(uint256 id) public view returns (bytes32[] memory handles) {
        Lot storage lot = _lots[id];
        handles = new bytes32[](SLOTS * 3);
        for (uint256 i = 0; i < SLOTS; i++) {
            uint256 offset = i * 3;
            handles[offset] = FHE.toBytes32(lot.tiers[i]);
            handles[offset + 1] = FHE.toBytes32(lot.items[i]);
            handles[offset + 2] = FHE.toBytes32(lot.fakes[i]);
        }
    }

    /// @notice Lot-level handles: clue 0, role intel, and total / reserve (public after opening).
    function lotHandles(
        uint256 id
    )
        external
        view
        returns (
            euint8 scrapCount,
            euint8 rarePlus,
            euint8 maxTier,
            euint16 low,
            euint8 fakeCount,
            euint16 total,
            euint16 reserve
        )
    {
        Lot storage lot = _lots[id];
        return (lot.scrapCount, lot.rarePlus, lot.maxTier, lot.low, lot.fakeCount, lot.total, lot.reserve);
    }

    function lotSlots(uint256 id) external view returns (uint8 runnerStart, uint8 clue1, uint8 clue2) {
        Lot storage lot = _lots[id];
        return (lot.runnerStart, lot.clue1, lot.clue2);
    }

    /// @notice Handles to public-decrypt for finalizeRound, in cleartext order.
    function roundHandles(uint256 id) external view returns (bytes32[] memory) {
        return _roundHandleList(_tables[id]);
    }

    // ---------------------------------------------------------------- internals: seal

    struct Acc {
        euint16 sum;
        euint16 low;
        euint8 commonPlus;
        euint8 rarePlus;
        euint8 fakeN;
        euint8 top;
        bool eye;
        bool scav;
        bool appr;
    }

    function _seal(uint256 id) private {
        Seat[4] storage seats = _seats[id];
        Lot storage lot = _lots[id];
        Acc memory a = Acc(
            FHE.asEuint16(0),
            FHE.asEuint16(0),
            FHE.asEuint8(0),
            FHE.asEuint8(0),
            FHE.asEuint8(0),
            FHE.asEuint8(0),
            _hasRole(seats, EYE),
            _hasRole(seats, SCAVENGER),
            _hasRole(seats, APPRAISER)
        );
        for (uint256 i = 0; i < SLOTS; i++) _sealSlot(lot, i, a);

        lot.total = a.sum;
        // total <= 1280, so total * 4 fits in 16 bits.
        lot.reserve = FHE.min(FHE.div(FHE.mul(a.sum, 4), 5), BID_CAP);
        lot.scrapCount = FHE.sub(SLOTS, a.commonPlus);
        lot.rarePlus = a.rarePlus;
        lot.maxTier = a.top;
        lot.low = a.low;
        lot.fakeCount = a.fakeN;
        FHE.allowThis(lot.total);
        FHE.allowThis(lot.reserve);
        FHE.allowThis(lot.scrapCount);
        FHE.allowThis(lot.rarePlus);
        FHE.allowThis(lot.maxTier);
        FHE.allowThis(lot.low);
        FHE.allowThis(lot.fakeCount);
        FHE.makePubliclyDecryptable(lot.scrapCount);

        // Slot picks only choose which handles to reveal; nobody knows the contents, so plain randomness is enough.
        bytes32 seed = keccak256(abi.encode(block.prevrandao, id, address(this)));
        uint256 r = uint256(seed);
        lot.scoutSeed = seed;
        lot.runnerStart = uint8(r % SLOTS);
        lot.clue1 = uint8((r >> 8) % SLOTS);
        lot.clue2 = uint8((lot.clue1 + 1 + ((r >> 16) % (SLOTS - 1))) % SLOTS);
        emit Sealed(id, lot.runnerStart, lot.clue1, lot.clue2);

        for (uint8 s = 0; s < SEATS; s++) _openingIntel(lot, seats[s]);
        _runScouts(id, 1);
        _tables[id].prevOrder = [0, 1, 2, 3];
        _tables[id].round = 1;
        _startRound(id);
    }

    /// @dev One randEuint16 per slot: low byte = tier (high nibble) + value spread (low nibble), r < 2^14 = fake (1/4).
    function _sealSlot(Lot storage lot, uint256 i, Acc memory a) private {
        euint16 r = _rollItem(i);
        euint8 b = FHE.asEuint8(r);
        ebool isRarePlus = FHE.ge(b, 192); // tier nibble >= 12
        ebool fake = FHE.and(isRarePlus, FHE.lt(r, 16384));
        (euint8 value, euint8 lowItem, euint8 tier) = _item(b, isRarePlus, fake, i == 0, a);

        lot.items[i] = value;
        lot.tiers[i] = tier;
        lot.fakes[i] = fake;
        FHE.allowThis(value);
        FHE.allowThis(tier);
        FHE.allowThis(fake);

        euint16 val16 = FHE.asEuint16(value);
        euint8 rp = FHE.asEuint8(isRarePlus);
        a.sum = i == 0 ? val16 : FHE.add(a.sum, val16);
        a.rarePlus = i == 0 ? rp : FHE.add(a.rarePlus, rp);
        if (a.eye) a.top = i == 0 ? tier : FHE.max(a.top, tier);
        if (a.scav) {
            euint16 low16 = FHE.asEuint16(FHE.select(isRarePlus, FHE.asEuint8(0), lowItem));
            a.low = i == 0 ? low16 : FHE.add(a.low, low16);
        }
        if (a.appr) {
            euint8 fk = FHE.asEuint8(fake);
            a.fakeN = i == 0 ? fk : FHE.add(a.fakeN, fk);
        }
    }

    /// @dev Value and visible tier from the low byte b: tier = high nibble (8/4/3/1 of 16), spread n = low nibble.
    function _item(
        euint8 b,
        ebool isRarePlus,
        ebool fake,
        bool first,
        Acc memory a
    ) private returns (euint8 value, euint8 lowItem, euint8 tier) {
        ebool isCommonPlus = FHE.ge(b, 128); // >= 8
        ebool isRelic = FHE.ge(b, 240); // == 15
        {
            euint8 n = FHE.and(b, 15);
            euint8 h = FHE.shr(n, 1);
            euint8 high = FHE.select(
                fake,
                FHE.select(isRelic, FHE.add(n, 20), FHE.add(h, 6)),
                FHE.select(isRelic, FHE.add(FHE.shl(n, 2), 100), FHE.add(FHE.shl(n, 1), 30))
            );
            lowItem = FHE.select(isCommonPlus, FHE.add(n, 10), FHE.add(h, 1));
            value = FHE.select(isRarePlus, high, lowItem);
        }
        euint8 cp = FHE.asEuint8(isCommonPlus);
        tier = FHE.add(FHE.add(cp, FHE.asEuint8(isRarePlus)), FHE.asEuint8(isRelic));
        a.commonPlus = first ? cp : FHE.add(a.commonPlus, cp);
    }

    function _openingIntel(Lot storage lot, Seat storage seat) private {
        uint8 role = seat.role;
        address p = seat.player;
        if (role == EYE) FHE.allow(lot.maxTier, p);
        else if (role == COUNTER) FHE.allow(lot.rarePlus, p);
        else if (role == SCAVENGER) FHE.allow(lot.low, p);
        else if (role == APPRAISER) FHE.allow(lot.fakeCount, p);
        else if (role == RUNNER) {
            FHE.allow(lot.tiers[lot.runnerStart], p);
            FHE.allow(lot.tiers[(lot.runnerStart + 1) % SLOTS], p);
        }
    }

    // ---------------------------------------------------------------- internals: rounds

    function _startRound(uint256 id) private {
        Table storage t = _tables[id];
        t.phase = Phase.Bidding;
        t.nBids = 0;
        t.deadline = uint64(block.timestamp) + BID_WINDOW;
        Seat[4] storage seats = _seats[id];
        for (uint8 s = 0; s < SEATS; s++) seats[s].bidThisRound = false;
    }

    /// @dev Carried-over bids were submitted earlier: they go first, in last round's order, then this round's bids.
    function _processingOrder(Table storage t) private returns (uint8[4] memory order) {
        bool[4] memory bidNow;
        uint8 nBids = t.nBids;
        for (uint8 k = 0; k < nBids; k++) bidNow[t.order[k]] = true;
        uint8 n = 0;
        for (uint8 k = 0; k < SEATS; k++) if (!bidNow[t.prevOrder[k]]) order[n++] = t.prevOrder[k];
        for (uint8 k = 0; k < nBids; k++) order[n++] = t.order[k];
        t.prevOrder = order;
    }

    /// @dev Every seat gets one, the leader included: the leader is only known in ciphertext here.
    /// Informant: buckets <50 / 50-75 / 75-90 / >=90% of the top bid; others: >=75% or not. Bids <= 400, so x10 fits.
    function _feedback(Seat[4] storage seats, uint8 round, euint16 top) private {
        ebool hasTop = FHE.gt(top, 0);
        euint16 top3 = FHE.mul(top, 3);
        euint16 top9 = _hasRole(seats, INFORMANT) ? FHE.mul(top, 9) : top;
        for (uint8 s = 0; s < SEATS; s++) {
            Seat storage seat = seats[s];
            euint16 b = seat.bid;
            euint8 fb = FHE.asEuint8(FHE.ge(FHE.shl(b, 2), top3));
            if (seat.role == INFORMANT) {
                fb = FHE.add(
                    FHE.add(fb, FHE.asEuint8(FHE.ge(FHE.shl(b, 1), top))),
                    FHE.asEuint8(FHE.ge(FHE.mul(b, 10), top9))
                );
            }
            fb = FHE.select(hasTop, fb, FHE.asEuint8(0));
            seat.feedback[round - 1] = fb;
            FHE.allowThis(fb);
            FHE.allow(fb, seat.player);
        }
    }

    function _registerScout(Seat storage seat, Scout kind) private {
        if (kind == Scout.None) return;
        uint8 bit = uint8(1 << uint8(kind));
        if (seat.usedScouts & bit != 0) revert BadScout();
        seat.usedScouts |= bit;
        seat.scout = kind;
    }

    function _reserveSampleVoucher(Seat storage seat) private {
        if ((seat.usedScouts & uint8(1 << uint8(Scout.Sample))) == 0) revert BadScout();
        if (sampleVouchers[seat.player] == 0) revert NoSampleVoucher();
        sampleVouchers[seat.player]--;
        seat.sampleVoucherPending = true;
        seat.scout = Scout.Sample;
    }

    function _repeatSampleSlot(Seat storage seat, uint8 round, uint256 random) private view returns (uint8) {
        uint8 sampled;
        uint8 remaining = SLOTS;
        for (uint256 i = 0; i + 1 < round; i++) {
            uint8 reveal = seat.scoutReveals[i];
            if (reveal >> 6 != uint8(Scout.Sample)) continue;
            sampled |= uint8(1 << (reveal & 7));
            remaining--;
        }
        uint256 offset = random % remaining;
        for (uint8 slot = 0; slot < SLOTS; slot++) {
            if ((sampled & uint8(1 << slot)) != 0) continue;
            if (offset == 0) return slot;
            offset--;
        }
        revert BadScout();
    }

    function _finalizeSampleVouchers(uint256 id, bool finished) private {
        Seat[4] storage seats = _seats[id];
        for (uint256 i = 0; i < SEATS; i++) {
            Seat storage seat = seats[i];
            if (!seat.sampleVoucherPending) continue;
            seat.sampleVoucherPending = false;
            if (finished) sampleVouchers[seat.player]++;
        }
    }

    /// @dev Slot randomness chooses among sealed handles. Only the player receives permission to read them.
    function _runScouts(uint256 id, uint8 round) private {
        Lot storage lot = _lots[id];
        Seat[4] storage seats = _seats[id];
        for (uint8 s = 0; s < SEATS; s++) {
            Seat storage seat = seats[s];
            Scout kind = seat.scout;
            if (kind == Scout.None) continue;
            seat.scout = Scout.None;
            address p = seat.player;
            uint8 reveal = uint8(kind) << 6;
            if (kind == Scout.Appraise) {
                if (!FHE.isInitialized(lot.rareValue)) {
                    euint16 subtotal;
                    for (uint8 i = 0; i < SLOTS; i++) {
                        euint8 rareItem = FHE.select(FHE.eq(lot.tiers[i], 2), lot.items[i], FHE.asEuint8(0));
                        euint16 value = FHE.asEuint16(rareItem);
                        subtotal = i == 0 ? value : FHE.add(subtotal, value);
                    }
                    lot.rareValue = subtotal;
                    FHE.allowThis(subtotal);
                }
                seat.scoutResult[round - 1] = lot.rareValue;
                FHE.allow(lot.rareValue, p);
            } else {
                // Derived from the seal-time seed plus the sealed round-leader handle, never closeRound's prevrandao.
                uint256 r = uint256(keccak256(abi.encode(lot.scoutSeed, round, p, FHE.toBytes32(_tables[id].leaderH))));
                uint8 first = seat.sampleVoucherPending ? _repeatSampleSlot(seat, round, r) : uint8(r % SLOTS);
                reveal |= first;
                FHE.allow(lot.tiers[first], p);
                if (kind == Scout.Sample) {
                    FHE.allow(lot.items[first], p);
                    FHE.allow(lot.fakes[first], p);
                } else {
                    uint8 second = uint8((first + 1 + ((r >> 8) % (SLOTS - 1))) % SLOTS);
                    reveal |= second << 3;
                    FHE.allow(lot.tiers[second], p);
                }
            }
            seat.scoutReveals[round - 1] = reveal;
        }
    }

    /// @dev After round 1: clue 1 and Runner +1. After round 2: clue 2, Runner +1, Owl sees every tier.
    function _revealBetweenRounds(uint256 id, uint8 round) private {
        Lot storage lot = _lots[id];
        Seat[4] storage seats = _seats[id];
        if (round == 1) {
            FHE.makePubliclyDecryptable(lot.tiers[lot.clue1]);
        } else {
            uint8 c = lot.clue2;
            FHE.makePubliclyDecryptable(lot.tiers[c]);
            FHE.makePubliclyDecryptable(lot.items[c]);
            FHE.makePubliclyDecryptable(lot.fakes[c]);
        }
        uint8 runnerSlot = (lot.runnerStart + 1 + round) % SLOTS;
        for (uint8 s = 0; s < SEATS; s++) {
            Seat storage seat = seats[s];
            if (seat.role == RUNNER) FHE.allow(lot.tiers[runnerSlot], seat.player);
            if (seat.role == OWL && round == 2) {
                for (uint8 i = 0; i < SLOTS; i++) FHE.allow(lot.tiers[i], seat.player);
            }
        }
    }

    function _settle(uint256 id, uint8 leader, bool sold, uint16 price, uint16 value) private {
        Table storage t = _tables[id];
        Seat[4] storage seats = _seats[id];
        t.phase = Phase.Done;
        t.winner = leader;
        t.sold = sold;
        t.price = price;
        t.value = value;

        for (uint8 s = 0; s < SEATS; s++) {
            balanceOf[seats[s].player] += STAKE;
            seasonLots[season][seats[s].player]++;
        }
        address winner = address(0);
        if (sold) {
            winner = seats[leader].player;
            balanceOf[winner] -= price;
            int256 net = int256(uint256(value)) - int256(uint256(price));
            house += int256(uint256(price));
            auctionProfit[winner] += net;
            seasonProfit[season][winner] += net;
            lotsWon[winner]++;
        }

        // Opening: every item, plus total and reserve for the verification page.
        Lot storage lot = _lots[id];
        for (uint8 i = 0; i < SLOTS; i++) {
            FHE.makePubliclyDecryptable(lot.items[i]);
            FHE.makePubliclyDecryptable(lot.tiers[i]);
            FHE.makePubliclyDecryptable(lot.fakes[i]);
        }
        FHE.makePubliclyDecryptable(lot.total);
        FHE.makePubliclyDecryptable(lot.reserve);
        emit Settled(id, sold, winner, price, value);
    }

    // ---------------------------------------------------------------- internals: helpers

    function _rollItem(uint256) internal virtual returns (euint16) {
        return FHE.randEuint16();
    }

    function _consumeItem(uint256 itemId) private returns (Collectible memory item) {
        item = collectibles[itemId];
        if (item.owner != msg.sender) revert NotItemOwner(itemId);
        delete collectibles[itemId];
    }

    function _roundHandleList(Table storage t) private view returns (bytes32[] memory h) {
        h = new bytes32[](4);
        h[0] = FHE.toBytes32(t.leaderH);
        h[1] = FHE.toBytes32(t.soldH);
        h[2] = FHE.toBytes32(t.priceH);
        h[3] = FHE.toBytes32(t.valueH);
    }

    function _seatOf(uint256 id, address p) private view returns (uint8) {
        Seat[4] storage seats = _seats[id];
        for (uint8 s = 0; s < SEATS; s++) if (seats[s].player == p) return s;
        revert NotSeated();
    }

    function _hasRole(Seat[4] storage seats, uint8 role) private view returns (bool) {
        for (uint8 s = 0; s < SEATS; s++) if (seats[s].role == role) return true;
        return false;
    }

    function _publish8(euint8 v) private {
        FHE.allowThis(v);
        FHE.makePubliclyDecryptable(v);
    }

    function _publish16(euint16 v) private {
        FHE.allowThis(v);
        FHE.makePubliclyDecryptable(v);
    }
}
