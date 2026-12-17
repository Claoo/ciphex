// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;
import {FHE,euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
contract MockFunding is ZamaEthereumConfig {
    bool public paid;
    euint64 public balance;
    function confidentialBalanceOf(address) external view returns(euint64){return balance;}
    function fund(address arena) external {
        euint64 v;
        v=FHE.asEuint64(725000000);FHE.allow(v,arena);
        FHE.allowThis(v);balance=v;
    }
    function confidentialTransfer(address,euint64 amount) external returns(euint64){
        require(!paid);paid=true;return amount;
    }
}
