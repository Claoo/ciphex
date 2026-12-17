// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE,ebool,euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IMatchCredit} from "./RankSecrets.sol";

library RankEntry {
    struct Deposits {
        mapping(uint8 => ebool) paid;
        uint64 deadline;
        uint8 humans;
        bool confirmed;
    }

    function accept(Deposits storage d,uint8 seat,euint64 amount,uint64 entry) public returns(ebool accepted) {
        ebool previous=d.paid[seat];
        if(ebool.unwrap(previous)==0)previous=FHE.asEbool(false);
        accepted=FHE.and(FHE.not(previous),FHE.eq(amount,entry));
        ebool paid=FHE.or(previous,accepted);
        d.paid[seat]=paid;
        FHE.allowThis(paid);
        FHE.makePubliclyDecryptable(paid);
        FHE.allowTransient(accepted,msg.sender);
    }

    function confirm(Deposits storage d,bytes calldata proof) public {
        bytes32[] memory handles=new bytes32[](d.humans);
        bytes memory values;
        for(uint8 seat;seat<d.humans;seat++){
            handles[seat]=ebool.unwrap(d.paid[seat]);
            require(handles[seat]!=bytes32(0));
            values=bytes.concat(values,abi.encode(true));
        }
        FHE.checkSignatures(handles,values,proof);
        d.confirmed=true;
    }

    function unopenedRefund(Deposits storage d,uint8 seat,uint64 entry) public returns(euint64) {
        ebool paid=d.paid[seat];
        if(ebool.unwrap(paid)==0)return FHE.asEuint64(0);
        return FHE.select(paid,FHE.asEuint64(entry),FHE.asEuint64(0));
    }

    function pay(IMatchCredit token,address wallet,address observer,euint64 amount) public returns(euint64 actual) {
        FHE.allowTransient(amount,address(token));
        actual=token.confidentialTransfer(wallet,amount);
        FHE.allowThis(actual);
        FHE.allow(actual,observer);
    }
}
