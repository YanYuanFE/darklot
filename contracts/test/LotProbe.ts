import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import type { LotProbe } from "../types";

const GLOBAL_LIMIT = 20_000_000;
const DEPTH_LIMIT = 5_000_000;
const [EYE, COUNTER, SCAVENGER, , , APPRAISER, INFORMANT] = [0, 1, 2, 3, 4, 5, 6];

type Item = { tier: number; value: number; fake: boolean };

// Value ranges per engine.ts makeItem.
function itemOk({ tier, value, fake }: Item): boolean {
  if (tier === 0) return !fake && value >= 1 && value <= 8;
  if (tier === 1) return !fake && value >= 10 && value <= 25;
  if (tier === 2) return fake ? value >= 6 && value <= 13 : value >= 30 && value <= 60 && value % 2 === 0;
  return fake ? value >= 20 && value <= 35 : value >= 100 && value <= 160 && value % 4 === 0;
}

describe("LotProbe", function () {
  before(function () {
    if (!fhevm.isMock) this.skip();
  });

  async function deploy() {
    const probe = (await (await ethers.getContractFactory("LotProbe")).deploy()) as unknown as LotProbe;
    return { probe, address: await probe.getAddress(), signer: (await ethers.getSigners())[0] };
  }

  const u8 = async (h: string) => Number(await fhevm.publicDecryptEuint(FhevmType.euint8, h));
  const u16 = async (h: string) => Number(await fhevm.publicDecryptEuint(FhevmType.euint16, h));

  function logHcu(label: string, receipt: Parameters<typeof fhevm.computeTransactionHCU>[0]) {
    const hcu = fhevm.computeTransactionHCU(receipt);
    const pct = (x: number, lim: number) => ((x / lim) * 100).toFixed(1);
    console.log(
      `      ${label.padEnd(26)} global=${hcu.globalHCU} (${pct(hcu.globalHCU, GLOBAL_LIMIT)}%) depth=${hcu.maxHCUDepth} (${pct(hcu.maxHCUDepth, DEPTH_LIMIT)}%)`,
    );
    expect(hcu.globalHCU).to.be.lt(GLOBAL_LIMIT);
    expect(hcu.maxHCUDepth).to.be.lt(DEPTH_LIMIT);
  }

  async function readLot(probe: LotProbe): Promise<Item[]> {
    const lot: Item[] = [];
    for (let i = 0; i < 8; i++) {
      lot.push({
        tier: await u8(await probe.tiers(i)),
        value: await u8(await probe.items(i)),
        fake: await fhevm.publicDecryptEbool(await probe.fakes(i)),
      });
    }
    return lot;
  }

  it("seals a v0.2 lot with all role intel, consistent with the items, within HCU limits", async function () {
    const { probe } = await deploy();
    // Several lots so fakes and high tiers show up at least sometimes.
    for (let run = 0; run < 4; run++) {
      const receipt = await (await probe.seal([EYE, SCAVENGER, APPRAISER, COUNTER])).wait();
      logHcu(`seal (eye+scav+appr) #${run}`, receipt!);

      const lot = await readLot(probe);
      for (const it of lot) expect(itemOk(it), JSON.stringify(it)).to.eq(true);
      const total = lot.reduce((s, it) => s + it.value, 0);
      expect(await u16(await probe.total())).to.eq(total);
      expect(await u16(await probe.reserve())).to.eq(Math.min(Math.floor((total * 80) / 100), 400));
      expect(await u8(await probe.scrapCount())).to.eq(lot.filter((it) => it.tier === 0).length);
      expect(await u8(await probe.rarePlusCount())).to.eq(lot.filter((it) => it.tier >= 2).length);
      expect(await u8(await probe.maxTier())).to.eq(Math.max(...lot.map((it) => it.tier)));
      expect(await u16(await probe.lowValue())).to.eq(
        lot.filter((it) => it.tier <= 1).reduce((s, it) => s + it.value, 0),
      );
      expect(await u8(await probe.fakeCount())).to.eq(lot.filter((it) => it.fake).length);
    }
  });

  it("seals with only free-intel roles (lower bound)", async function () {
    const { probe } = await deploy();
    logHcu("seal (no heavy roles)", (await (await probe.seal([COUNTER, COUNTER, COUNTER, COUNTER])).wait())!);
  });

  describe("resolve", function () {
    async function table(seatRoles: number[]) {
      const ctx = await deploy();
      await (await ctx.probe.seal(seatRoles as [number, number, number, number])).wait();
      const reserve = await u16(await ctx.probe.reserve());
      const total = await u16(await ctx.probe.total());
      const submit = async (amounts: number[]) => {
        for (let seat = 0; seat < 4; seat++) {
          const enc = await fhevm.createEncryptedInput(ctx.address, ctx.signer.address).add16(amounts[seat]).encrypt();
          await (await ctx.probe.bid(seat, enc.handles[0], enc.inputProof)).wait();
        }
      };
      const read = async () => ({
        leader: await u8(await ctx.probe.leader()),
        sold: await fhevm.publicDecryptEbool(await ctx.probe.sold()),
        price: await u16(await ctx.probe.price()),
        openedTotal: await u16(await ctx.probe.openedTotal()),
      });
      const fb = async () => {
        const out: number[] = [];
        for (let i = 0; i < 4; i++) out.push(await u8(await ctx.probe.feedback(i))); // mock decrypt is not concurrency-safe
        return out;
      };
      return { ...ctx, reserve, total, submit, read, fb };
    }

    it("measures the worst case: 4 Informants", async function () {
      const t = await table([INFORMANT, INFORMANT, INFORMANT, INFORMANT]);
      await t.submit([100, 75, 74, 90]);
      logHcu("resolve (4 informants)", (await (await t.probe.resolve(2, 1, false)).wait())!);
      logHcu("resolve final (4 inf.)", (await (await t.probe.resolve(1, 1, true)).wait())!);
    });

    it("private feedback: Informant gets 4 buckets, others >= 75%", async function () {
      const t = await table([INFORMANT, INFORMANT, COUNTER, INFORMANT]);
      await t.submit([100, 75, 74, 49]);
      logHcu("resolve (3 informants)", (await (await t.probe.resolve(2, 1, false)).wait())!);
      // seat0 leads (100%), seat1 exactly 75%, seat2 normal just under 75%, seat3 just under 50%.
      expect(await t.fb()).to.deep.eq([3, 2, 0, 0]);
      await t.submit([100, 90, 75, 50]);
      await (await t.probe.resolve(2, 1, false)).wait();
      expect(await t.fb()).to.deep.eq([3, 3, 1, 1]);
    });

    it("round 1: 2x is not enough below the reserve; exactly 2x at exactly the reserve sells", async function () {
      const t = await table([COUNTER, COUNTER, COUNTER, COUNTER]);
      const R = t.reserve;
      expect(R).to.be.gte(6);

      await t.submit([1, R - 1, 0, 1]);
      await (await t.probe.resolve(2, 1, false)).wait();
      expect(await t.read()).to.deep.eq({ leader: 1, sold: false, price: 0, openedTotal: 0 });

      const half = Math.floor(R / 2);
      await t.submit([half + 1, R, half, 0]); // R < 2 * (half + 1): ratio fails
      await (await t.probe.resolve(2, 1, false)).wait();
      expect(await t.read()).to.deep.eq({ leader: 1, sold: false, price: 0, openedTotal: 0 });

      await t.submit([half, R, half, 0]);
      await (await t.probe.resolve(2, 1, false)).wait();
      expect(await t.read()).to.deep.eq({ leader: 1, sold: true, price: R, openedTotal: t.total });
    });

    it("round 2: exactly 1.6x sells, one chip more on second does not", async function () {
      const t = await table([COUNTER, COUNTER, COUNTER, COUNTER]);
      const k = Math.ceil(t.reserve / 8);
      await t.submit([5 * k + 1, 0, 8 * k, 0]);
      await (await t.probe.resolve(8, 5, false)).wait();
      expect((await t.read()).sold).to.eq(false);

      await t.submit([5 * k, 0, 8 * k, 0]);
      await (await t.probe.resolve(8, 5, false)).wait();
      expect(await t.read()).to.deep.eq({ leader: 2, sold: true, price: 8 * k, openedTotal: t.total });
    });

    it("final round: one below the reserve is a no-sale; a tie at the reserve goes to the lower seat", async function () {
      const t = await table([COUNTER, COUNTER, COUNTER, COUNTER]);
      const R = t.reserve;
      await t.submit([0, R - 1, R - 1, 0]);
      await (await t.probe.resolve(1, 1, true)).wait();
      expect(await t.read()).to.deep.eq({ leader: 1, sold: false, price: 0, openedTotal: 0 });

      await t.submit([0, R, R, R - 1]);
      await (await t.probe.resolve(1, 1, true)).wait();
      expect(await t.read()).to.deep.eq({ leader: 1, sold: true, price: R, openedTotal: t.total });
    });
  });
});
