import { deployments, ethers } from "hardhat";

// Owner only: sends ticket revenue (cUSDT) out of DarkLot for off-chain season payouts.
// TO = recipient address, AMOUNT = whole cUSDT (6 decimals are added here). Prints what is left to withdraw.
async function main() {
  const game = await ethers.getContractAt("DarkLot", (await deployments.get("DarkLot")).address);
  const to = process.env.TO;
  if (!to) throw new Error("TO (recipient address) is required");
  if (!process.env.AMOUNT) throw new Error("AMOUNT (whole cUSDT) is required");
  const amount = ethers.parseUnits(process.env.AMOUNT, 6);
  const receipt = await (await game.withdraw(to, amount)).wait();
  const left = (await game.revenue()) - (await game.withdrawn());
  console.log(
    `withdrew ${process.env.AMOUNT} cUSDT to ${to} in ${receipt!.hash}; ${ethers.formatUnits(left, 6)} cUSDT left`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
