// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Disposable test asset only. Its issuer can mint and pause to exercise failure recovery.
contract TestBackingToken is ERC20 {
    address public immutable issuer;
    uint8 private immutable _assetDecimals;
    bool public transfersPaused;

    error UnauthorizedIssuer();
    error TransfersPaused();

    constructor(uint8 assetDecimals) ERC20("HexOrion Test Backing", "hTEST") {
        issuer = msg.sender;
        _assetDecimals = assetDecimals;
    }

    function decimals() public view override returns (uint8) {
        return _assetDecimals;
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != issuer) revert UnauthorizedIssuer();
        _mint(to, amount);
    }

    function setTransfersPaused(bool paused) external {
        if (msg.sender != issuer) revert UnauthorizedIssuer();
        transfersPaused = paused;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && transfersPaused) revert TransfersPaused();
        super._update(from, to, value);
    }
}
