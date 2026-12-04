// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

interface IMintableERC20 {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IERC7984Wrapper {
    function wrap(address to, uint256 amount) external;
}

/// @notice Testnet only: mints Zama's public USDTMock and wraps it into cUSDTMock for the caller, in one transaction.
contract CUSDTFaucet {
    uint256 public constant DRIP = 10_000_000; // 10 cUSDT (6 decimals)

    IMintableERC20 public immutable usdt;
    IERC7984Wrapper public immutable cusdt;

    constructor(IMintableERC20 usdt_, IERC7984Wrapper cusdt_) {
        usdt = usdt_;
        cusdt = cusdt_;
    }

    function drip() external {
        usdt.mint(address(this), DRIP);
        usdt.approve(address(cusdt), DRIP);
        cusdt.wrap(msg.sender, DRIP);
    }
}
