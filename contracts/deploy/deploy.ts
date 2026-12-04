import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// Zama's Sepolia test tokens (docs.zama.org protocol-apps addresses): cUSDTMock wraps a public-mint USDTMock.
// Mainnet cUSDT is 0xAe0207C757Aa2B4019Ad96edD0092ddc63EF0c50.
const SEPOLIA_CUSDT = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
const SEPOLIA_USDT = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;
  // hardhat-deploy defaults to a ~1 gwei max fee; use the chain's own fee data instead.
  const fee = await hre.ethers.provider.getFeeData();
  const fees = {
    maxFeePerGas: fee.maxFeePerGas!.toString(),
    maxPriorityFeePerGas: fee.maxPriorityFeePerGas!.toString(),
  };

  const sepolia = hre.network.name === "sepolia";
  const cusdt = sepolia ? SEPOLIA_CUSDT : (await deploy("TestCUSDT", { from: deployer, log: true, ...fees })).address;
  if (sepolia) {
    const faucet = await deploy("CUSDTFaucet", {
      from: deployer,
      log: true,
      args: [SEPOLIA_USDT, SEPOLIA_CUSDT],
      ...fees,
    });
    console.log(`CUSDTFaucet contract: `, faucet.address);
  }

  const deployed = await deploy("DarkLot", {
    from: deployer,
    log: true,
    args: [cusdt],
    // Sepolia's initcode costs vary with contract size. Estimate the current artifact and allow some headroom.
    estimateGasExtra: sepolia ? 1_000_000 : undefined,
    ...fees,
  });

  console.log(`DarkLot contract: `, deployed.address);
};
export default func;
func.id = "deploy_darkLot"; // id required to prevent reexecution
func.tags = ["DarkLot"];
