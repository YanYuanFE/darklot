import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import type { DarkLot, DarkLotCollectiblesFixture, TestCUSDT } from "../types";

const [EYE, COUNTER, SCAVENGER, RUNNER, OWL, APPRAISER, INFORMANT] = [0, 1, 2, 3, 4, 5, 6];
const [NONE, APPRAISE, SAMPLE, GLIMPSE] = [0, 1, 2, 3];
const [BOTS, PVP] = [0, 1];
const ZERO = ethers.ZeroHash;
const GLOBAL_LIMIT = 20_000_000;
const PRICE = 1_000_000; // 1 cUSDT per ticket
const BID_CAP = 400;
const GRANT = 10_000n;
const coder = ethers.AbiCoder.defaultAbiCoder();

describe("DarkLot", function () {
  let game: DarkLot;
  let addr: string;
  let token: TestCUSDT;
  let tokenAddr: string;
  let p: HardhatEthersSigner[];

  before(function () {
    if (!fhevm.isMock) this.skip();
  });

  beforeEach(async function () {
    p = await ethers.getSigners();
    token = (await (await ethers.getContractFactory("TestCUSDT")).deploy()) as unknown as TestCUSDT;
    tokenAddr = await token.getAddress();
    await deployGame("DarkLot");
    for (let i = 0; i < 8; i++) {
      await (await token.mint(p[i].address, 5 * PRICE)).wait();
      await buyTickets(p[i], 3);
    }
  });

  // ------------------------------------------------------------------ helpers

  async function deployGame(name: "DarkLot" | "DarkLotCollectiblesFixture") {
    game = (await (await ethers.getContractFactory(name)).deploy(tokenAddr)) as unknown as DarkLot;
    addr = await game.getAddress();
  }

  /** Sends `pay` cUSDT units with a request for `n` tickets; returns the purchase id and the token tx receipt. */
  async function orderTickets(s: HardhatEthersSigner, n: number, pay = n * PRICE) {
    const enc = await fhevm.createEncryptedInput(tokenAddr, s.address).add64(pay).encrypt();
    const tx = await token
      .connect(s)
      [
        "confidentialTransferAndCall(address,bytes32,bytes,bytes)"
      ](addr, enc.handles[0], enc.inputProof, coder.encode(["uint32"], [n]));
    const receipt = (await tx.wait())!;
    const ordered = receipt.logs.map((l) => game.interface.parseLog(l)).find((e) => e?.name === "TicketsOrdered")!;
    return ordered.args.purchaseId as bigint;
  }

  async function confirmTickets(pid: bigint) {
    const res = await fhevm.publicDecrypt([(await game.purchases(pid)).paid]);
    await (await game.confirmTickets(pid, res.abiEncodedClearValues, res.decryptionProof)).wait();
  }

  async function buyTickets(s: HardhatEthersSigner, n: number) {
    await confirmTickets(await orderTickets(s, n));
  }

  const cBalance = async (who: string) =>
    Number(await fhevm.debugger.decryptEuint(FhevmType.euint64, await token.confidentialBalanceOf(who)));

  async function join(s: HardhatEthersSigner, role: number, scout = NONE, mode = BOTS) {
    return game.connect(s).join(mode, role, scout, 0, ZERO, "0x");
  }

  /** Seats p[from..from+3] with the given roles; returns the table id. */
  async function seat(roles: number[], scouts: number[] = [], from = 0) {
    const id = await game.openTable(BOTS);
    for (let i = 0; i < 4; i++) await (await join(p[from + i], roles[i], scouts[i])).wait();
    return id;
  }

  async function bid(id: bigint, s: HardhatEthersSigner, amount: number, next = NONE) {
    const enc = await fhevm.createEncryptedInput(addr, s.address).add16(amount).encrypt();
    return game.connect(s).bid(id, enc.handles[0], ZERO, enc.inputProof, next, 0);
  }

  async function bidAll(id: bigint, amounts: (number | null)[], from = 0, nexts: number[] = []) {
    for (let i = 0; i < 4; i++)
      if (amounts[i] !== null) await (await bid(id, p[from + i], amounts[i]!, nexts[i])).wait();
  }

  async function finalize(id: bigint) {
    const res = await fhevm.publicDecrypt(await game.roundHandles(id));
    await (await game.finalizeRound(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
    const [leader, sold, price, value] = ethers.AbiCoder.defaultAbiCoder().decode(
      ["uint8", "bool", "uint16", "uint16"],
      res.abiEncodedClearValues,
    );
    return { leader: Number(leader), sold: sold as boolean, price: Number(price), value: Number(value) };
  }

  async function round(id: bigint, amounts: (number | null)[], from = 0, nexts: number[] = []) {
    await bidAll(id, amounts, from, nexts);
    if (amounts.includes(null)) await time.increase(120);
    await (await game.closeRound(id)).wait();
    return finalize(id);
  }

  const dbg8 = async (h: string) => Number(await fhevm.debugger.decryptEuint(FhevmType.euint8, h));
  const dbg16 = async (h: string) => Number(await fhevm.debugger.decryptEuint(FhevmType.euint16, h));
  const dbgBool = (h: string) => fhevm.debugger.decryptEbool(h);
  const user8 = async (h: string, s: HardhatEthersSigner) =>
    Number(await fhevm.userDecryptEuint(FhevmType.euint8, h, addr, s));
  const user16 = async (h: string, s: HardhatEthersSigner) =>
    Number(await fhevm.userDecryptEuint(FhevmType.euint16, h, addr, s));
  const userBool = (h: string, s: HardhatEthersSigner) => fhevm.userDecryptEbool(h, addr, s);
  const canDecrypt8 = async (h: string, s: HardhatEthersSigner) => {
    try {
      await user8(h, s);
      return true;
    } catch {
      return false;
    }
  };

  async function lotTruth(id: bigint) {
    const items = [];
    for (let i = 0; i < 8; i++) {
      const [tier, value, fake] = await game.itemHandles(id, i);
      items.push({ tier: await dbg8(tier), value: await dbg8(value), fake: await dbgBool(fake) });
    }
    const h = await game.lotHandles(id);
    return { items, total: await dbg16(h.total), reserve: await dbg16(h.reserve) };
  }

  function logHcu(label: string, receipt: Parameters<typeof fhevm.computeTransactionHCU>[0]) {
    const hcu = fhevm.computeTransactionHCU(receipt);
    console.log(
      `      ${label.padEnd(30)} hcu=${hcu.globalHCU} (${((hcu.globalHCU / GLOBAL_LIMIT) * 100).toFixed(1)}%) depth=${hcu.maxHCUDepth} gas=${receipt!.gasUsed}`,
    );
    expect(hcu.globalHCU).to.be.lt(GLOBAL_LIMIT);
  }

  // ------------------------------------------------------------------ cUSDT tickets

  describe("tickets", function () {
    it("an exact payment buys tickets: 90% to the season pool, 10% to the platform", async function () {
      // beforeEach bought 3 tickets for each of p[0..7].
      expect(await game.tickets(p[0].address)).to.eq(3n);
      expect(await cBalance(p[0].address)).to.eq(2 * PRICE);
      expect(await cBalance(addr)).to.eq(8 * 3 * PRICE);
      expect(await game.seasonPool(1)).to.eq(BigInt((8 * 3 * PRICE * 90) / 100));
      expect(await game.platformFunds()).to.eq(BigInt((8 * 3 * PRICE * 10) / 100));
    });

    it("a wrong amount is refunded by the token and confirms as unpaid", async function () {
      const pid = await orderTickets(p[9], 2, 1_500_000); // p[9] holds nothing: transfers 0
      await (await token.mint(p[8].address, 3 * PRICE)).wait();
      const short = await orderTickets(p[8], 2, PRICE + 1);
      expect(await cBalance(p[8].address)).to.eq(3 * PRICE);
      expect(await cBalance(addr)).to.eq(8 * 3 * PRICE);

      const pool = await game.seasonPool(1);
      const res = await fhevm.publicDecrypt([(await game.purchases(short)).paid]);
      await expect(game.confirmTickets(short, res.abiEncodedClearValues, res.decryptionProof))
        .to.emit(game, "TicketsConfirmed")
        .withArgs(short, p[8].address, 2, false);
      await confirmTickets(pid);
      expect(await game.tickets(p[8].address)).to.eq(0n);
      expect(await game.tickets(p[9].address)).to.eq(0n);
      expect(await game.seasonPool(1)).to.eq(pool);
    });

    it("rejects a second confirmation, a forged one, zero tickets and callbacks not sent by the token", async function () {
      await (await token.mint(p[8].address, 3 * PRICE)).wait();
      const pid = await orderTickets(p[8], 1);
      const res = await fhevm.publicDecrypt([(await game.purchases(pid)).paid]);
      await expect(game.confirmTickets(pid, coder.encode(["bool"], [false]), res.decryptionProof)).to.be.reverted;
      await (await game.confirmTickets(pid, res.abiEncodedClearValues, res.decryptionProof)).wait();
      expect(await game.tickets(p[8].address)).to.eq(1n);
      await expect(
        game.confirmTickets(pid, res.abiEncodedClearValues, res.decryptionProof),
      ).to.be.revertedWithCustomError(game, "AlreadyConfirmed");

      await expect(orderTickets(p[8], 0, 0)).to.be.revertedWithCustomError(game, "BadCount");
      await expect(
        game
          .connect(p[8])
          .onConfidentialTransferReceived(p[8].address, p[8].address, ZERO, coder.encode(["uint32"], [5])),
      ).to.be.revertedWithCustomError(game, "NotToken");
    });

    it("a seat needs a ticket and uses one", async function () {
      await expect(join(p[9], COUNTER)).to.be.revertedWithCustomError(game, "NoTicket");
      await (await join(p[0], COUNTER)).wait();
      expect(await game.tickets(p[0].address)).to.eq(2n);
    });

    it("the owner withdraws ticket revenue up to what was sold, to any address", async function () {
      const sold = 8 * 3 * PRICE;
      await expect(game.connect(p[1]).withdraw(p[9].address, 1)).to.be.revertedWithCustomError(game, "NotOwner");
      await expect(game.withdraw(p[9].address, sold + 1)).to.be.revertedWithCustomError(game, "OverWithdraw");
      await (await game.withdraw(p[9].address, 2 * PRICE)).wait();
      expect(await cBalance(p[9].address)).to.eq(2 * PRICE);
      expect(await cBalance(addr)).to.eq(sold - 2 * PRICE);
      expect(await game.withdrawn()).to.eq(BigInt(2 * PRICE));
      await expect(game.withdraw(p[9].address, sold - 2 * PRICE + 1)).to.be.revertedWithCustomError(
        game,
        "OverWithdraw",
      );
      await (await game.withdraw(p[0].address, sold - 2 * PRICE)).wait();
      expect(await cBalance(addr)).to.eq(0);
      expect(await cBalance(p[0].address)).to.eq(2 * PRICE + sold - 2 * PRICE);
    });

    it("only the owner starts a new season, which keeps scores apart", async function () {
      await expect(game.connect(p[1]).newSeason()).to.be.revertedWithCustomError(game, "NotOwner");
      // An order placed in season 1 still funds season 1 even if confirmed after season 2 starts.
      const s1Order = await orderTickets(p[0], 1);
      await expect(game.newSeason()).to.emit(game, "SeasonStarted").withArgs(2);
      expect(await game.season()).to.eq(2n);
      await confirmTickets(s1Order);
      expect(await game.seasonPool(1)).to.eq(BigInt(((8 * 3 + 1) * PRICE * 90) / 100));
      expect(await game.seasonPool(2)).to.eq(0n);

      await buyTickets(p[0], 1);
      expect(await game.seasonPool(2)).to.eq(BigInt((PRICE * 90) / 100));
    });
  });

  // ------------------------------------------------------------------ chips

  describe("chips", function () {
    it("grants 10,000 chips once and locks a stake each time the player joins", async function () {
      expect(await game.GRANT()).to.eq(GRANT);
      await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      expect(await game.balanceOf(p[0].address)).to.eq(GRANT - 400n);
      expect(await game.house()).to.eq(-4n * GRANT);

      await (await join(p[0], COUNTER)).wait(); // table 2
      expect(await game.balanceOf(p[0].address)).to.eq(GRANT - 800n);
      expect(await game.house()).to.eq(-4n * GRANT);
      await expect(join(p[0], COUNTER)).to.be.revertedWithCustomError(game, "AlreadySeated");
    });

    it("relief: only below a seat's cost, once per 24 hours", async function () {
      await deployGame("DarkLotCollectiblesFixture");
      await buyTickets(p[0], 2);
      const fixture = game as unknown as DarkLotCollectiblesFixture;
      await expect(game.connect(p[0]).claimRelief()).to.be.revertedWithCustomError(game, "ReliefNotAllowed"); // unregistered
      await (await join(p[0], COUNTER)).wait();
      await expect(game.connect(p[0]).claimRelief()).to.be.revertedWithCustomError(game, "ReliefNotAllowed");
      await (await fixture.setChipBalance(p[0].address, 100)).wait();
      await expect(join(p[0], COUNTER, NONE, PVP)).to.be.revertedWithCustomError(game, "InsufficientChips");

      // One relief claim always covers a seat, even from 0 chips.
      await (await game.connect(p[0]).claimRelief()).wait();
      expect(await game.balanceOf(p[0].address)).to.eq(500n);
      await (await join(p[0], COUNTER, NONE, PVP)).wait(); // 100
      await expect(game.connect(p[0]).claimRelief()).to.be.revertedWithCustomError(game, "ReliefNotAllowed"); // cooldown
      await time.increase(24 * 3600);
      await (await game.connect(p[0]).claimRelief()).wait();
      expect(await game.balanceOf(p[0].address)).to.eq(500n);
    });

    it("rejects an unknown role or tool at join", async function () {
      await expect(join(p[0], 7)).to.be.revertedWithCustomError(game, "BadRole");
      await expect(join(p[0], COUNTER, 4)).to.be.reverted;
    });
  });

  // ------------------------------------------------------------------ modes and leaving

  describe("modes", function () {
    it("keeps a separate seating table per mode and opens the next one with the same mode", async function () {
      await (await join(p[0], COUNTER, NONE, PVP)).wait();
      await (await join(p[1], COUNTER)).wait();
      const pvp = await game.tableInfo(1);
      const bots = await game.tableInfo(0);
      expect([pvp.mode, pvp.seated, bots.mode, bots.seated]).to.deep.eq([1n, 1n, 0n, 1n]);
      // A player may sit at both queues at once.
      await (await join(p[1], COUNTER, NONE, PVP)).wait();
      for (let i = 2; i < 4; i++) await (await join(p[i], COUNTER, NONE, PVP)).wait();

      expect((await game.tableInfo(1)).phase).to.eq(1n);
      expect(await game.openTable(PVP)).to.eq(2n);
      expect((await game.tableInfo(2)).mode).to.eq(1n);
      expect(await game.openTable(BOTS)).to.eq(0n);
      expect(await game.tableCount()).to.eq(3n);
    });

    it("leave refunds stake and ticket, compacts the seats, and is closed once the lot is sealed", async function () {
      for (let i = 0; i < 3; i++) await (await join(p[i], [EYE, OWL, RUNNER][i], SAMPLE)).wait();
      expect(await game.tickets(p[0].address)).to.eq(2n);
      await expect(game.connect(p[0]).leave(0)).to.emit(game, "Left").withArgs(0n, p[0].address);
      expect(await game.balanceOf(p[0].address)).to.eq(GRANT);
      expect(await game.tickets(p[0].address)).to.eq(3n);

      // Seat 2 moved into seat 0 with its role; seat 2 is empty.
      expect((await game.tableInfo(0)).seated).to.eq(2n);
      const s0 = await game.seatInfo(0, 0);
      expect([s0.player, s0.role]).to.deep.eq([p[2].address, BigInt(RUNNER)]);
      expect((await game.seatInfo(0, 2)).player).to.eq(ethers.ZeroAddress);
      await expect(game.connect(p[0]).leave(0)).to.be.revertedWithCustomError(game, "NotSeated");

      // The moved seat keeps its Sample and can read its selected crate.
      await (await join(p[3], COUNTER)).wait();
      await (await join(p[4], COUNTER)).wait();
      const [sample] = await game.seatScouts(0, 0);
      expect(Number(sample) >> 6).to.eq(SAMPLE);
      const [tier] = await game.itemHandles(0, Number(sample) & 7);
      expect(await canDecrypt8(tier, p[2])).to.eq(true);
      expect(await canDecrypt8(tier, p[3])).to.eq(false);
      await expect(game.connect(p[2]).leave(0)).to.be.revertedWithCustomError(game, "BadPhase");
    });
  });

  // ------------------------------------------------------------------ seal and intel

  describe("seal", function () {
    it("seals on the 4th join with the opening intel of each seated role, within HCU limits", async function () {
      const id = await game.openTable(BOTS);
      for (let i = 0; i < 3; i++) await (await join(p[i], [EYE, SCAVENGER, APPRAISER][i], APPRAISE)).wait();
      const receipt = await (await join(p[3], COUNTER, APPRAISE)).wait();
      logHcu("join #4 = seal (worst)", receipt!);

      const info = await game.tableInfo(id);
      expect(info.phase).to.eq(1n);
      expect(info.round).to.eq(1n);
      expect(await game.openTable(BOTS)).to.eq(2n); // table 1 is the first PvP table
      expect(await game.openTable(PVP)).to.eq(1n);

      const { items, total, reserve } = await lotTruth(id);
      expect(total).to.eq(items.reduce((s, it) => s + it.value, 0));
      expect(reserve).to.eq(Math.min(Math.floor((total * 80) / 100), BID_CAP));

      const h = await game.lotHandles(id);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, h.scrapCount))).to.eq(
        items.filter((it) => it.tier === 0).length,
      );
      expect(await user8(h.maxTier, p[0])).to.eq(Math.max(...items.map((it) => it.tier)));
      expect(await user16(h.low, p[1])).to.eq(items.filter((it) => it.tier <= 1).reduce((s, it) => s + it.value, 0));
      expect(await user8(h.fakeCount, p[2])).to.eq(items.filter((it) => it.fake).length);
      expect(await user8(h.rarePlus, p[3])).to.eq(items.filter((it) => it.tier >= 2).length);
      expect(await canDecrypt8(h.maxTier, p[1])).to.eq(false); // only the Eye

      const subtotal = items.filter((it) => it.tier === 2).reduce((sum, it) => sum + it.value, 0);
      for (let i = 0; i < 4; i++) {
        const [, results] = await game.seatHandles(id, i);
        expect(await user16(results[0], p[i])).to.eq(subtotal);
      }
    });

    it("Runner sees 2 tiers, then 1 more per round; Owl sees all 8 only after round 2; public clues", async function () {
      const id = await seat([RUNNER, OWL, COUNTER, COUNTER]);
      const { runnerStart, clue1, clue2 } = await game.lotSlots(id);
      const tierH = async (slot: number) => (await game.itemHandles(id, slot % 8))[0];
      const rs = Number(runnerStart);

      expect(await canDecrypt8(await tierH(rs), p[0])).to.eq(true);
      expect(await canDecrypt8(await tierH(rs + 1), p[0])).to.eq(true);
      expect(await canDecrypt8(await tierH(rs + 2), p[0])).to.eq(false);
      expect(await canDecrypt8(await tierH(0), p[1])).to.eq(false);

      await round(id, [0, 0, 0, 0]);
      expect(await canDecrypt8(await tierH(rs + 2), p[0])).to.eq(true);
      expect(await canDecrypt8(await tierH(rs + 3), p[0])).to.eq(false);
      const [c1Tier] = await game.itemHandles(id, clue1);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, c1Tier))).to.eq(await dbg8(c1Tier));
      expect(await canDecrypt8(await tierH(0), p[1])).to.eq(false);

      await round(id, [0, 0, 0, 0]);
      expect(await canDecrypt8(await tierH(rs + 3), p[0])).to.eq(true);
      for (let i = 0; i < 8; i++) expect(await canDecrypt8(await tierH(i), p[1])).to.eq(true);
      expect(clue2).to.not.eq(clue1);
      const [, c2Value, c2Fake] = await game.itemHandles(id, clue2);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, c2Value))).to.eq(await dbg8(c2Value));
      expect(await fhevm.publicDecryptEbool(c2Fake)).to.eq(await dbgBool(c2Fake));
    });
  });

  // ------------------------------------------------------------------ scouts

  describe("scouts", function () {
    it("reveals one random crate, two distinct appearances, and the private Rare subtotal", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER], [SAMPLE, GLIMPSE]);
      const { items } = await lotTruth(id);

      const [sample] = await game.seatScouts(id, 0);
      expect(Number(sample) >> 6).to.eq(SAMPLE);
      const slot = Number(sample) & 7;
      const [tierH, valueH, fakeH] = await game.itemHandles(id, slot);
      expect(await user8(tierH, p[0])).to.eq(items[slot].tier);
      expect(await user8(valueH, p[0])).to.eq(items[slot].value);
      expect(await userBool(fakeH, p[0])).to.eq(items[slot].fake);
      expect(await canDecrypt8(valueH, p[2])).to.eq(false);

      const [glimpse] = await game.seatScouts(id, 1);
      const first = Number(glimpse) & 7;
      const second = (Number(glimpse) >> 3) & 7;
      expect(Number(glimpse) >> 6).to.eq(GLIMPSE);
      expect(first).to.not.eq(second);
      for (const s of [first, second]) {
        const [tier, value] = await game.itemHandles(id, s);
        expect(await user8(tier, p[1])).to.eq(items[s].tier);
        expect(await canDecrypt8(value, p[1])).to.eq(false);
        expect(await canDecrypt8(tier, p[2])).to.eq(false);
      }

      await expect(bid(id, p[0], 10, SAMPLE)).to.be.revertedWithCustomError(game, "BadScout");
      const r1 = await round(id, [10, 20, 30, 25], 0, [APPRAISE, NONE, NONE, NONE]);
      expect(r1.sold).to.eq(false);
      const [, encoded] = await game.seatScouts(id, 0);
      expect(Number(encoded) >> 6).to.eq(APPRAISE);
      const [, answers] = await game.seatHandles(id, 0);
      const subtotal = items.filter((it) => it.tier === 2).reduce((sum, it) => sum + it.value, 0);
      expect(await user16(answers[1], p[0])).to.eq(subtotal);
      await expect(user16(answers[1], p[2])).to.be.rejected;
      await expect(bid(id, p[0], 10, APPRAISE)).to.be.revertedWithCustomError(game, "BadScout");
      await round(id, [10, 20, 30, 25], 0, [GLIMPSE]);
      await expect(bid(id, p[1], 20, SAMPLE)).to.be.revertedWithCustomError(game, "BadScout");
    });

    it("derives later scout slots without closeRound prevrandao", async function () {
      const id = await seat([RUNNER, COUNTER, COUNTER, COUNTER]);
      await bidAll(id, [10, 20, 30, 25], 0, [SAMPLE, GLIMPSE, NONE, NONE]);
      const snap = await ethers.provider.send("evm_snapshot", []);

      await ethers.provider.send("hardhat_setPrevRandao", [ethers.zeroPadValue("0x01", 32)]);
      await (await game.closeRound(id)).wait();
      const firstRun = [await game.seatScouts(id, 0), await game.seatScouts(id, 1)];

      await ethers.provider.send("evm_revert", [snap]);
      await ethers.provider.send("hardhat_setPrevRandao", [ethers.zeroPadValue("0x02", 32)]);
      await (await game.closeRound(id)).wait();
      const secondRun = [await game.seatScouts(id, 0), await game.seatScouts(id, 1)];

      expect(secondRun).to.deep.eq(firstRun);
    });
  });

  // ------------------------------------------------------------------ bids

  describe("bids", function () {
    it("caps at the full stake, never goes down, carries over when missed, and a round-1 miss is 0", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      await bidAll(id, [1000, 201, null, null]);
      await expect(bid(id, p[0], 1)).to.be.revertedWithCustomError(game, "AlreadyBid");
      await expect(bid(id, p[5], 1)).to.be.revertedWithCustomError(game, "NotSeated");
      await expect(game.closeRound(id)).to.be.revertedWithCustomError(game, "RoundStillOpen");
      await time.increase(120);
      await expect(bid(id, p[2], 1)).to.be.revertedWithCustomError(game, "DeadlinePassed");
      await (await game.connect(p[9]).closeRound(id)).wait(); // anyone, after the deadline
      expect(await user16((await game.seatHandles(id, 0))[0], p[0])).to.eq(BID_CAP);

      // 400 < 2 * 201: stays open.
      expect(await finalize(id)).to.deep.eq({ leader: 0, sold: false, price: 0, value: 0 });
      expect((await game.seatHandles(id, 2))[0]).to.eq(ZERO); // never bid: uninitialized, which FHE ops read as 0
      await bidAll(id, [null, 5, null, null]);
      expect(await user16((await game.seatHandles(id, 1))[0], p[1])).to.eq(201);
    });

    it("on a tie the earlier submission leads, and a carried bid keeps its place", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      await (await bid(id, p[2], 7)).wait();
      expect(await round(id, [null, 7, null, null])).to.deep.eq({ leader: 2, sold: false, price: 0, value: 0 });
      // Seat 3 matches 7 in round 2; seats 2 and 1 carry 7 from round 1, seat 2 still first.
      expect((await round(id, [null, null, null, 7])).leader).to.eq(2);
    });
  });

  // ------------------------------------------------------------------ resolve and settle

  describe("resolve", function () {
    it("round 1: exactly 2x at exactly the reserve sells and settles with the house", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      const { total, reserve: R, items } = await lotTruth(id);
      const half = Math.floor(R / 2);
      const r = await round(id, [half, R, half, 0]);
      expect(r).to.deep.eq({ leader: 1, sold: true, price: R, value: total });

      expect(await game.FEE_PCT()).to.eq(0n);
      expect(await game.balanceOf(p[1].address)).to.eq(GRANT - BigInt(R));
      for (const i of [0, 2, 3]) expect(await game.balanceOf(p[i].address)).to.eq(GRANT);
      expect(await game.house()).to.eq(-4n * GRANT + BigInt(R));
      expect(await game.auctionProfit(p[1].address)).to.eq(BigInt(total - R));
      expect(await game.lotsWon(p[1].address)).to.eq(1n);
      // Season score: every seat played a lot, only the winner has a profit.
      expect(await game.seasonProfit(1, p[1].address)).to.eq(BigInt(total - R));
      expect(await game.seasonProfit(1, p[0].address)).to.eq(0n);
      for (let i = 0; i < 4; i++) expect(await game.seasonLots(1, p[i].address)).to.eq(1n);
      const info = await game.tableInfo(id);
      expect([info.phase, info.winner, info.sold, info.price, info.value]).to.deep.eq([
        3n,
        1n,
        true,
        BigInt(R),
        BigInt(total),
      ]);

      // Opened: every item is public.
      for (let i = 0; i < 8; i++) {
        const [, valueH] = await game.itemHandles(id, i);
        expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, valueH))).to.eq(items[i].value);
      }
    });

    it("round 1: one short of 2x does not sell; round 2: one over 1.6x does not; final tie goes to the carried bid", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      const { total, reserve: R } = await lotTruth(id);
      const k = Math.ceil(R / 8);
      const half = Math.floor(R / 2);

      expect((await round(id, [half + 1, R, half, 0])).sold).to.eq(false);
      // second = 5k + 1 > 8k / 1.6
      expect((await round(id, [5 * k + 1, 8 * k, null, null])).sold).to.eq(false);
      // Seat 2 matches seat 1's carried 8k in the final round.
      expect(await round(id, [null, null, 8 * k, null])).to.deep.eq({
        leader: 1,
        sold: true,
        price: 8 * k,
        value: total,
      });
    });

    it("round 2: exactly 1.6x at or above the reserve sells", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      const { total, reserve: R } = await lotTruth(id);
      const k = Math.ceil(R / 8);
      expect(await round(id, [0, 0, 0, 0])).to.deep.eq({ leader: 0, sold: false, price: 0, value: 0 });
      expect(await round(id, [5 * k, 8 * k, 0, 0])).to.deep.eq({ leader: 1, sold: true, price: 8 * k, value: total });
    });

    it("below the reserve never sells, even at 2x / 1.6x; the final round is a no-sale and every stake comes back", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      const { reserve: R } = await lotTruth(id);
      expect((await round(id, [1, R - 1, 0, 1])).sold).to.eq(false);
      expect((await round(id, [null, null, null, null])).sold).to.eq(false);
      expect(await round(id, [null, null, null, null])).to.deep.eq({ leader: 1, sold: false, price: 0, value: 0 });

      for (let i = 0; i < 4; i++) expect(await game.balanceOf(p[i].address)).to.eq(GRANT);
      expect(await game.house()).to.eq(-4n * GRANT);
      expect((await game.tableInfo(id)).phase).to.eq(3n);
      await expect(game.claimLotItems(id, "0x", "0x")).to.be.revertedWithCustomError(game, "LotNotSold");
    });

    it("private feedback: Informant gets 4 buckets, others whether they reach 75%", async function () {
      const id = await seat([INFORMANT, INFORMANT, COUNTER, INFORMANT]);
      const fb = async (r: number) => {
        const out = [];
        for (let i = 0; i < 4; i++) out.push(await user8((await game.seatHandles(id, i))[2][r], p[i]));
        return out;
      };
      // 100 < 2 * 75 and 100 < 1.6 * 90: neither round sells.
      await round(id, [100, 75, 74, 49]);
      expect(await fb(0)).to.deep.eq([3, 2, 0, 0]);
      await round(id, [100, 90, 75, 50]);
      expect(await fb(1)).to.deep.eq([3, 3, 1, 1]);
    });

    it("private feedback stays 0 for every seat when all bids are 0", async function () {
      const id = await seat([INFORMANT, COUNTER, INFORMANT, COUNTER]);
      await round(id, [0, 0, 0, 0]);
      const out = [];
      for (let i = 0; i < 4; i++) out.push(await user8((await game.seatHandles(id, i))[2][0], p[i]));
      expect(out).to.deep.eq([0, 0, 0, 0]);
    });

    it("finalize rejects forged cleartexts and the wrong phase", async function () {
      const id = await seat([COUNTER, COUNTER, COUNTER, COUNTER]);
      await expect(game.finalizeRound(id, "0x", "0x")).to.be.revertedWithCustomError(game, "BadPhase");
      await bidAll(id, [10, 20, 0, 0]);
      await (await game.closeRound(id)).wait();
      const res = await fhevm.publicDecrypt(await game.roundHandles(id));
      const forged = ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint8", "bool", "uint16", "uint16"],
        [1, true, 20, 999],
      );
      await expect(game.finalizeRound(id, forged, res.decryptionProof)).to.be.reverted;
    });

    it("measures the heaviest close: 4 Informants and 4 scouts", async function () {
      const id = await seat([INFORMANT, INFORMANT, INFORMANT, INFORMANT]);
      await bidAll(id, [100, 75, 74, 49], 0, [APPRAISE, SAMPLE, GLIMPSE, GLIMPSE]);
      logHcu("closeRound (worst)", (await (await game.closeRound(id)).wait())!);
      const enc = await fhevm.createEncryptedInput(addr, p[0].address).add16(100).encrypt();
      await finalize(id);
      logHcu(
        "bid (round 2)",
        (await (await game.connect(p[0]).bid(id, enc.handles[0], ZERO, enc.inputProof, SAMPLE, 0)).wait())!,
      );
    });
  });

  describe("collectibles", function () {
    const roles = [COUNTER, COUNTER, COUNTER, COUNTER];

    async function proofForLot(id: bigint) {
      return fhevm.publicDecrypt(Array.from(await game.lotItemHandles(id)));
    }

    async function wonLot() {
      const id = await seat(roles);
      const sale = await round(id, [BID_CAP, 0, 0, 0]);
      const proof = await proofForLot(id);
      await game.claimLotItems(id, proof.abiEncodedClearValues, proof.decryptionProof);
      const itemIds = Array.from({ length: 8 }, (_, slot) => id * 8n + BigInt(slot));
      return { id, sale, proof, itemIds };
    }

    async function useRecipeFixture() {
      await deployGame("DarkLotCollectiblesFixture");
      for (const player of p.slice(0, 4)) {
        // The original setup left 2 cUSDT in each wallet; the new game needs 3 tickets.
        await (await token.mint(player.address, PRICE)).wait();
        await buyTickets(player, 3);
      }
    }

    it("registers the eight verified items for the winner once, even if someone else submits the proof", async function () {
      const id = await seat(roles);
      await expect(game.claimLotItems(id, "0x", "0x")).to.be.revertedWithCustomError(game, "LotNotSold");
      const { items } = await lotTruth(id);
      await round(id, [0, BID_CAP, 0, 0]);

      const { abiEncodedClearValues, decryptionProof } = await proofForLot(id);
      const forged = coder.encode(
        ["tuple(uint8 tier,uint8 value,bool fake)[8]"],
        [items.map((item, i) => [item.tier, i === 0 ? item.value + 1 : item.value, item.fake])],
      );
      await expect(game.claimLotItems(id, forged, decryptionProof)).to.be.reverted;
      expect(await game.lotItemsClaimed(id)).to.eq(false);
      await expect(game.connect(p[9]).claimLotItems(id, abiEncodedClearValues, decryptionProof))
        .to.emit(game, "LotItemsClaimed")
        .withArgs(id, p[1].address);
      expect(await game.lotItemsClaimed(id)).to.eq(true);
      for (const [slot, item] of items.entries()) {
        expect(await game.collectibles(id * 8n + BigInt(slot))).to.deep.eq([
          p[1].address,
          BigInt(item.tier),
          BigInt(item.value),
          item.fake,
        ]);
      }
      await expect(game.claimLotItems(id, abiEncodedClearValues, decryptionProof)).to.be.revertedWithCustomError(
        game,
        "LotItemsAlreadyClaimed",
      );
    });

    it("pays verified chip values once and rejects duplicate ids, repeat sales, and sales by a non-owner", async function () {
      const { id, sale, proof, itemIds } = await wonLot();
      const player = p[0].address;
      const balance = await game.balanceOf(player);
      const house = await game.house();
      const score = await game.seasonProfit(1, player);
      const first = itemIds[0];
      await expect(game.connect(p[1]).sellItems([first])).to.be.revertedWithCustomError(game, "NotItemOwner");
      await expect(game.sellItems([first, first])).to.be.revertedWithCustomError(game, "NotItemOwner");
      expect((await game.collectibles(first)).owner).to.eq(player);
      expect(await game.balanceOf(player)).to.eq(balance);
      expect(await game.house()).to.eq(house);

      await expect(game.sellItems(itemIds)).to.emit(game, "ItemsSold").withArgs(player, itemIds, sale.value);
      expect(await game.balanceOf(player)).to.eq(balance + BigInt(sale.value));
      expect(await game.house()).to.eq(house - BigInt(sale.value));
      expect(await game.seasonProfit(1, player)).to.eq(score);
      await expect(game.sellItems([first]))
        .to.be.revertedWithCustomError(game, "NotItemOwner")
        .withArgs(first);
      await expect(game.redeemItems(1, itemIds.slice(0, 3))).to.be.revertedWithCustomError(game, "NotItemOwner");
      await expect(
        game.claimLotItems(id, proof.abiEncodedClearValues, proof.decryptionProof),
      ).to.be.revertedWithCustomError(game, "LotItemsAlreadyClaimed");
    });

    it("exchanges only three distinct genuine Rare items, removing them from all subsequent sales and recipes", async function () {
      await useRecipeFixture();
      const { itemIds } = await wonLot();
      const [first, second, third, forgery] = itemIds;
      const player = p[0].address;
      const genuine = [first, second, third];
      const recipe = await game.SAMPLE_VOUCHER_RECIPE();
      const balance = await game.balanceOf(player);

      await expect(game.redeemItems(recipe + 1n, genuine)).to.be.revertedWithCustomError(game, "BadRecipe");
      await expect(game.redeemItems(recipe, [first, second])).to.be.revertedWithCustomError(game, "BadRecipe");
      await expect(game.redeemItems(recipe, [first, second, forgery])).to.be.revertedWithCustomError(game, "BadRecipe");
      await expect(game.redeemItems(recipe, [first, second, first])).to.be.revertedWithCustomError(
        game,
        "NotItemOwner",
      );
      expect(await game.sampleVouchers(player)).to.eq(0n);
      await expect(game.redeemItems(recipe, genuine)).to.emit(game, "ItemsRedeemed").withArgs(player, recipe, genuine);
      expect(await game.sampleVouchers(player)).to.eq(1n);
      expect(await game.balanceOf(player)).to.eq(balance);
      expect((await game.collectibles(forgery)).owner).to.eq(player);
      for (const itemId of genuine) expect((await game.collectibles(itemId)).owner).to.eq(ethers.ZeroAddress);
      await expect(game.redeemItems(recipe, genuine)).to.be.revertedWithCustomError(game, "NotItemOwner");
      await expect(game.sellItems(genuine)).to.be.revertedWithCustomError(game, "NotItemOwner");
    });

    it("refunds a reserved Sample voucher on an early sale and spends it when the next round begins", async function () {
      await useRecipeFixture();
      const { itemIds } = await wonLot();
      const player = p[0];
      await game.redeemItems(await game.SAMPLE_VOUCHER_RECIPE(), itemIds.slice(0, 3));

      async function reserveVoucher(id: bigint) {
        const { handles, inputProof } = await fhevm.createEncryptedInput(addr, player.address).add16(0).encrypt();
        return game.bidWithSampleVoucher(id, handles[0], inputProof);
      }

      const earlyId = await seat(roles, [SAMPLE]);
      await reserveVoucher(earlyId);
      expect(await game.sampleVouchers(player.address)).to.eq(0n);
      await bidAll(earlyId, [null, BID_CAP, 0, 0]);
      await game.closeRound(earlyId);
      expect((await finalize(earlyId)).sold).to.eq(true);
      expect(await game.sampleVouchers(player.address)).to.eq(1n);

      const continuedId = await seat(roles, [SAMPLE]);
      await reserveVoucher(continuedId);
      await bidAll(continuedId, [null, 0, 0, 0]);
      await game.closeRound(continuedId);
      expect((await finalize(continuedId)).sold).to.eq(false);
      expect((await game.tableInfo(continuedId)).round).to.eq(2n);
      const [firstSample, sample] = await game.seatScouts(continuedId, 0);
      expect(Number(sample) >> 6).to.eq(SAMPLE);
      expect(sample & 7n).not.to.eq(firstSample & 7n);
      expect(await game.sampleVouchers(player.address)).to.eq(0n);
      await expect(reserveVoucher(continuedId)).to.be.revertedWithCustomError(game, "NoSampleVoucher");
    });
  });
});
