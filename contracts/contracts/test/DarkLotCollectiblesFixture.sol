// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, euint16} from "@fhevm/solidity/lib/FHE.sol";
import {DarkLot} from "../DarkLot.sol";

contract DarkLotCollectiblesFixture is DarkLot {
    constructor(address cusdt_) DarkLot(cusdt_) {}

    function setChipBalance(address player, uint64 amount) external {
        balanceOf[player] = amount;
    }

    function _rollItem(uint256 slot) internal override returns (euint16) {
        // Three genuine Rare items, one Rare forgery, then mixed qualities.
        uint16[8] memory rolls = [uint16(0x40c0), 0x40c5, 0x40ca, 0x00cf, 0x0037, 0x0088, 0x0073, 0x40f6];
        return FHE.asEuint16(rolls[slot]);
    }
}
