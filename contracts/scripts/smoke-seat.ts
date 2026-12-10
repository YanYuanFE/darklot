import { ethers } from "hardhat";
import fs from "fs";

const JOIN_GAS_CAP = 16_777_216n;

// Sepolia smoke test: deployer + 3 burner wallets take the 4 seats (Counter, no scout), the 4th join seals the lot.
// Burner keys are kept in BURNERS (a JSON file) so later runs reuse them. Each account must already hold >= 1 ticket.
async function main() {
  const game = await ethers.getContractAt("DarkLot", process.env.GAME!);
  const [deployer] = await ethers.getSigners();
  const file = process.env.BURNERS!;
  const keys: string[] = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : Array.from({ length: 3 }, () => ethers.Wallet.createRandom().privateKey);
  fs.writeFileSync(file, JSON.stringify(keys));
  const burners = keys.map((k) => new ethers.Wallet(k, ethers.provider));

  const fee = await ethers.provider.getFeeData();
  const opts = { maxFeePerGas: fee.maxFeePerGas! * 2n, maxPriorityFeePerGas: fee.maxPriorityFeePerGas! };
  const fund = ethers.parseEther("0.02");
  for (const b of burners) {
    if ((await ethers.provider.getBalance(b.address)) < fund / 2n) {
      await (await deployer.sendTransaction({ to: b.address, value: fund, ...opts })).wait();
    }
  }

  for (const s of [deployer, ...burners]) {
    if ((await game.tickets(s.address)) === 0n) {
      throw new Error(`${s.address} has 0 tickets. Fund it with cUSDT and buy a ticket before running smoke-seat.`);
    }
  }

  const id = await game.openTable(0);
  console.log(`table ${id}`);
  for (const s of [deployer, ...burners]) {
    const tx = await game.connect(s).join(0, 1, 0, 0, ethers.ZeroHash, "0x", { ...opts, gasLimit: JOIN_GAS_CAP });
    const r = await tx.wait();
    console.log(`join ${s.address} tx=${tx.hash} status=${r!.status} gasUsed=${r!.gasUsed}`);
  }
  const info = await game.tableInfo(id);
  console.log(`phase=${info.phase} round=${info.round} seated=${info.seated} deadline=${info.deadline}`);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
