import { deployments, ethers } from "hardhat";

// Takes one seat with the deployer account (a stand-in human that never bids).
// ROLE env picks the role (default Eye), MODE the queue (0 = vs bots, 1 = PvP; default 0).
async function main() {
  const game = await ethers.getContractAt("DarkLot", (await deployments.get("DarkLot")).address);
  const mode = Number(process.env.MODE ?? 0);
  const id = await game.openTable(mode);
  const fee = await ethers.provider.getFeeData(); // hardhat's default fee guess is ~1 gwei, far above Sepolia's
  const tx = await game.join(mode, Number(process.env.ROLE ?? 0), 0, 0, ethers.ZeroHash, "0x", {
    maxFeePerGas: fee.maxFeePerGas! * 2n,
    maxPriorityFeePerGas: fee.maxPriorityFeePerGas!,
  });
  const r = await tx.wait();
  console.log(`joined table ${id} tx=${tx.hash} gas=${r!.gasUsed}`);
}
main();
