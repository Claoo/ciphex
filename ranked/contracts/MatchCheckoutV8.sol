// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface ICheckoutWrapper {
    function underlying() external view returns (address);
    function rate() external view returns (uint256);
    function wrap(address to, uint256 amount) external;
    function isOperator(address holder, address spender) external view returns (bool);
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
}

/// @notice Atomic 1-transaction checkout vault for cipheX Ranked v8.
/// Combines SepETH gas prepayment (msg.value) + either ZAMAMock (1-time approve)
/// or cZAMAMock (1-time ERC-7984 setOperator) in a single user transaction.
/// The keeper forwards escrowed cZAMAMock into the newly cloned arena without
/// requiring a second user MetaMask confirmation.
contract MatchCheckoutV8 is ZamaEthereumConfig {
    uint256 public constant RATE = 1e12;

    IERC20 public immutable backing;
    ICheckoutWrapper public immutable wrapper;
    address public immutable keeper;

    struct Order {
        address payer;
        uint64 expectedCredits;
        uint64 createdAt;
        uint256 gasWei;
        euint64 escrowed;
        ebool accepted;
        bool settled;
        bool isBacking;
    }

    mapping(bytes32 => Order) public orders;

    event CheckoutSubmitted(
        bytes32 indexed roomId,
        address indexed payer,
        uint256 gasWei,
        uint64 credits,
        bool isBacking,
        bytes32 acceptedHandle
    );
    event CheckoutForwarded(bytes32 indexed roomId, address indexed arena);
    event CheckoutRefunded(bytes32 indexed roomId, address indexed payer);

    constructor(IERC20 backingToken, ICheckoutWrapper creditWrapper, address sponsorKeeper) {
        require(
            address(backingToken).code.length > 0 &&
            address(creditWrapper).code.length > 0 &&
            sponsorKeeper != address(0),
            "Invalid checkout config"
        );
        require(creditWrapper.underlying() == address(backingToken), "Wrapper underlying mismatch");
        require(creditWrapper.rate() == RATE, "Wrapper rate mismatch");
        backing = backingToken;
        wrapper = creditWrapper;
        keeper = sponsorKeeper;
    }

    /// @notice Atomic 1-tx checkout paying SepETH gas + public ZAMAMock (wrapped into cZAMAMock escrow).
    function payWithBacking(bytes32 roomId, uint64 credits) external payable {
        require(roomId != bytes32(0) && msg.value > 0 && credits > 0, "Invalid checkout params");
        require(orders[roomId].payer == address(0), "Room already checked out");

        uint256 backingAmount = uint256(credits) * RATE;
        require(backing.transferFrom(msg.sender, address(this), backingAmount), "Backing transfer failed");
        require(backing.approve(address(wrapper), backingAmount), "Wrapper approve failed");
        wrapper.wrap(address(this), backingAmount);

        euint64 escrowed = FHE.asEuint64(credits);
        ebool ok = FHE.asEbool(true);
        FHE.allowThis(escrowed);
        FHE.allowThis(ok);
        FHE.makePubliclyDecryptable(ok);

        orders[roomId] = Order({
            payer: msg.sender,
            expectedCredits: credits,
            createdAt: uint64(block.timestamp),
            gasWei: msg.value,
            escrowed: escrowed,
            accepted: ok,
            settled: false,
            isBacking: true
        });

        emit CheckoutSubmitted(roomId, msg.sender, msg.value, credits, true, ebool.unwrap(ok));
        (bool sent, ) = payable(keeper).call{value: msg.value}("");
        require(sent, "Gas forward failed");
    }

    /// @notice Atomic 1-tx checkout paying SepETH gas + shielded cZAMAMock (requires 1-time setOperator).
    function payWithCredits(
        bytes32 roomId,
        externalEuint64 encAmount,
        bytes calldata inputProof,
        uint64 expectedCredits
    ) external payable {
        require(roomId != bytes32(0) && msg.value > 0 && expectedCredits > 0, "Invalid checkout params");
        require(orders[roomId].payer == address(0), "Room already checked out");

        euint64 requested = FHE.fromExternal(encAmount, inputProof);
        FHE.allowTransient(requested, address(wrapper));
        euint64 actual = wrapper.confidentialTransferFrom(msg.sender, address(this), requested);
        ebool ok = FHE.eq(actual, expectedCredits);
        FHE.allowThis(actual);
        FHE.allowThis(ok);
        FHE.makePubliclyDecryptable(ok);

        orders[roomId] = Order({
            payer: msg.sender,
            expectedCredits: expectedCredits,
            createdAt: uint64(block.timestamp),
            gasWei: msg.value,
            escrowed: actual,
            accepted: ok,
            settled: false,
            isBacking: false
        });

        emit CheckoutSubmitted(roomId, msg.sender, msg.value, expectedCredits, false, ebool.unwrap(ok));
        (bool sent, ) = payable(keeper).call{value: msg.value}("");
        require(sent, "Gas forward failed");
    }

    /// @notice Keeper forwards verified escrowed cZAMAMock into the newly cloned arena.
    function forwardToArena(bytes32 roomId, address arena) external {
        require(msg.sender == keeper && arena != address(0), "Unauthorized or invalid arena");
        Order storage o = orders[roomId];
        require(o.payer != address(0) && !o.settled, "Order not active");
        o.settled = true;
        FHE.allowTransient(o.escrowed, address(wrapper));
        wrapper.confidentialTransfer(arena, o.escrowed);
        emit CheckoutForwarded(roomId, arena);
    }

    /// @notice Refunds escrowed cZAMAMock back to the payer (keeper anytime, or payer self-refund after 10 minutes if unsettled).
    function refund(bytes32 roomId) external {
        Order storage o = orders[roomId];
        require(o.payer != address(0) && !o.settled, "Order not active");
        require(
            msg.sender == keeper || (msg.sender == o.payer && block.timestamp >= uint256(o.createdAt) + 10 minutes),
            "Unauthorized"
        );
        address payerAddr = o.payer;
        euint64 escrowed = o.escrowed;
        delete orders[roomId];
        FHE.allowTransient(escrowed, address(wrapper));
        wrapper.confidentialTransfer(payerAddr, escrowed);
        emit CheckoutRefunded(roomId, payerAddr);
    }
}
