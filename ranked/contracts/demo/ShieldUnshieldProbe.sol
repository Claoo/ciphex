// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Public-wallet test wrapper; no game eligibility, map, player or withdrawal-key rules.
contract ShieldUnshieldProbe is ERC7984ERC20Wrapper, ZamaEthereumConfig {
    constructor(IERC20 asset)
        ERC7984("Confidential HexOrion Test Backing", "chTEST", "")
        ERC7984ERC20Wrapper(asset)
    {}
}
