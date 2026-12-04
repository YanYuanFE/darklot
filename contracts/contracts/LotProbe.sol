// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice HCU probe for the two heaviest DarkLot v0.2 steps: sealing a lot and resolving a round.
/// @dev Mirrors web/src/game/engine.ts (makeItem, reserveOf, resolveRound, bidFeedback).
contract LotProbe is ZamaEthereumConfig {
    uint8 public constant SLOTS = 8;
    uint8 public constant SEATS = 4;
    uint16 public constant BID_CAP = 380; // floor(400 * 100 / 105)

    // Role ids follow engine.ts ROLES order.
    uint8 public constant EYE = 0;
    uint8 public constant SCAVENGER = 2;
    uint8 public constant APPRAISER = 5;
    uint8 public constant INFORMANT = 6;

    uint8[4] public roles;

    euint8[8] public items; // true value
    euint8[8] public tiers; // visible tier 0..3
    ebool[8] public fakes;
    euint16 public total;
    euint16 public reserve; // min(total * 80%, BID_CAP)
    euint8 public scrapCount; // public clue 0
    euint8 public rarePlusCount; // Counter
    euint8 public maxTier; // Eye
    euint16 public lowValue; // Scavenger: Scrap + Common total
    euint8 public fakeCount; // Appraiser

    euint16[4] public bids;
    euint8 public leader;
    ebool public sold;
    euint16 public price;
    euint16 public openedTotal;
    euint8[4] public feedback; // Informant: 0..3 buckets (<50/50-75/75-90/>=90%), others: 0/1 (>=75%)

    function _has(uint8 role) private view returns (bool) {
        for (uint256 i = 0; i < SEATS; i++) if (roles[i] == role) return true;
        return false;
    }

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

    /// @dev Value and visible tier from the low byte b: tier = high nibble (8/4/3/1 of 16), spread n = low nibble.
    function _item(
        euint8 b,
        ebool isRarePlus,
        ebool fake,
        Acc memory a
    ) private returns (euint8 value, euint8 lowItem, euint8 tier) {
        euint8 n = FHE.and(b, 15);
        euint8 h = FHE.shr(n, 1);
        ebool isCommonPlus = FHE.ge(b, 128); // >= 8
        ebool isRelic = FHE.ge(b, 240); // == 15
        euint8 high = FHE.select(
            fake,
            FHE.select(isRelic, FHE.add(n, 20), FHE.add(h, 6)),
            FHE.select(isRelic, FHE.add(FHE.shl(n, 2), 100), FHE.add(FHE.shl(n, 1), 30))
        );
        lowItem = FHE.select(isCommonPlus, FHE.add(n, 10), FHE.add(h, 1));
        value = FHE.select(isRarePlus, high, lowItem);
        euint8 cp = FHE.asEuint8(isCommonPlus);
        tier = FHE.add(FHE.add(cp, FHE.asEuint8(isRarePlus)), FHE.asEuint8(isRelic));
        a.commonPlus = FHE.add(a.commonPlus, cp);
    }

    /// @dev One randEuint16 per slot: low byte = tier (high nibble) + value spread (low nibble), r < 2^14 = fake (1/4).
    function _sealSlot(uint256 i, Acc memory a) private {
        euint16 r = FHE.randEuint16();
        euint8 b = FHE.asEuint8(r);
        ebool isRarePlus = FHE.ge(b, 192); // tier nibble >= 12
        ebool fake = FHE.and(isRarePlus, FHE.lt(r, 16384));
        (euint8 value, euint8 lowItem, euint8 tier) = _item(b, isRarePlus, fake, a);

        items[i] = value;
        tiers[i] = tier;
        fakes[i] = fake;
        FHE.allowThis(value);
        FHE.allowThis(tier);
        FHE.allowThis(fake);

        a.sum = FHE.add(a.sum, FHE.asEuint16(value));
        a.rarePlus = FHE.add(a.rarePlus, FHE.asEuint8(isRarePlus));
        if (a.eye) a.top = FHE.max(a.top, tier);
        if (a.scav) a.low = FHE.add(a.low, FHE.asEuint16(FHE.select(isRarePlus, FHE.asEuint8(0), lowItem)));
        if (a.appr) a.fakeN = FHE.add(a.fakeN, FHE.asEuint8(fake));
    }

    function seal(uint8[4] calldata seatRoles) external {
        roles = seatRoles;
        Acc memory a = Acc(
            FHE.asEuint16(0),
            FHE.asEuint16(0),
            FHE.asEuint8(0),
            FHE.asEuint8(0),
            FHE.asEuint8(0),
            FHE.asEuint8(0),
            _has(EYE),
            _has(SCAVENGER),
            _has(APPRAISER)
        );
        for (uint256 i = 0; i < SLOTS; i++) _sealSlot(i, a);
        euint16 sum = a.sum;
        total = sum;
        // total <= 1280, so total * 4 fits in 16 bits.
        reserve = FHE.min(FHE.div(FHE.mul(sum, 4), 5), BID_CAP);
        scrapCount = FHE.sub(SLOTS, a.commonPlus);
        rarePlusCount = a.rarePlus;
        maxTier = a.top;
        lowValue = a.low;
        fakeCount = a.fakeN;

        FHE.allowThis(total);
        FHE.allowThis(reserve);
        FHE.allowThis(scrapCount);
        FHE.allowThis(rarePlusCount);
        FHE.allowThis(maxTier);
        FHE.allowThis(lowValue);
        FHE.allowThis(fakeCount);
        // Probe only: lets the test read everything back.
        FHE.makePubliclyDecryptable(total);
        FHE.makePubliclyDecryptable(reserve);
        FHE.makePubliclyDecryptable(scrapCount);
        FHE.makePubliclyDecryptable(rarePlusCount);
        FHE.makePubliclyDecryptable(maxTier);
        FHE.makePubliclyDecryptable(lowValue);
        FHE.makePubliclyDecryptable(fakeCount);
        for (uint256 i = 0; i < SLOTS; i++) {
            FHE.makePubliclyDecryptable(items[i]);
            FHE.makePubliclyDecryptable(tiers[i]);
            FHE.makePubliclyDecryptable(fakes[i]);
        }
    }

    function bid(uint8 seat, externalEuint16 encBid, bytes calldata proof) external {
        bids[seat] = FHE.fromExternal(encBid, proof);
        FHE.allowThis(bids[seat]);
    }

    /// @dev Early close needs top * den >= second * num and top >= reserve; the final round sells iff top >= reserve.
    /// reserve >= 6 (total >= 8), so a zero top never sells.
    function resolve(uint16 num, uint16 den, bool finalRound) external {
        euint16 top = bids[0];
        euint16 second = FHE.asEuint16(0);
        euint8 lead = FHE.asEuint8(0);
        for (uint8 i = 1; i < SEATS; i++) {
            ebool beats = FHE.gt(bids[i], top);
            second = FHE.select(beats, top, FHE.max(second, bids[i]));
            top = FHE.select(beats, bids[i], top);
            lead = FHE.select(beats, FHE.asEuint8(i), lead);
        }
        ebool meets = FHE.ge(top, reserve);
        ebool done = finalRound ? meets : FHE.and(meets, FHE.ge(FHE.mul(top, den), FHE.mul(second, num)));

        // Bids <= BID_CAP, so x10 stays far below 2^16.
        euint16 top3 = FHE.mul(top, 3);
        euint16 top9 = FHE.mul(top, 9);
        for (uint256 i = 0; i < SEATS; i++) {
            euint16 b4 = FHE.shl(bids[i], 2);
            euint8 fb;
            if (roles[i] == INFORMANT) {
                fb = FHE.add(
                    FHE.add(FHE.asEuint8(FHE.ge(FHE.shl(bids[i], 1), top)), FHE.asEuint8(FHE.ge(b4, top3))),
                    FHE.asEuint8(FHE.ge(FHE.mul(bids[i], 10), top9))
                );
            } else {
                fb = FHE.asEuint8(FHE.ge(b4, top3));
            }
            feedback[i] = fb;
            FHE.allowThis(fb);
            FHE.makePubliclyDecryptable(fb); // probe only; real contract allows the seat owner
        }

        leader = lead;
        sold = done;
        price = FHE.select(done, top, FHE.asEuint16(0));
        openedTotal = FHE.select(done, total, FHE.asEuint16(0));
        FHE.allowThis(leader);
        FHE.allowThis(sold);
        FHE.allowThis(price);
        FHE.allowThis(openedTotal);
        FHE.makePubliclyDecryptable(leader);
        FHE.makePubliclyDecryptable(sold);
        FHE.makePubliclyDecryptable(price);
        FHE.makePubliclyDecryptable(openedTotal);
    }
}
