// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;
import {FHE,ebool,euint16,euint32,euint64,externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {RankSecrets,IMatchCredit} from "./RankSecrets.sol";
import {RankBoard} from "./RankBoard.sol";

library RankCombat {
    struct Plan {uint8 seat; uint8 kind; uint8 dst; bytes sources;}
    function seed(RankSecrets.Map storage m,RankBoard.Board storage b,IMatchCredit token,uint64 stake,uint8 offset,uint8 count) public returns(ebool funding){
        if(offset==0)funding=RankSecrets.start(m,token,b.readers,b.homes,stake,b.initialReserve);
        for(uint8 j;j<count;j++)RankSecrets.seedPair(m,offset+j,b.neutralUnits==2);
    }
    function resolve(RankSecrets.Map storage m,RankBoard.Board storage b,Plan calldata p,
        externalEuint16[] calldata inputs,bytes calldata proof,uint8 alive) public returns(euint32){
        return resolveOrder(m,b,p,inputs,proof,alive,false);
    }
    function resolveWithRetreat(RankSecrets.Map storage m,RankBoard.Board storage b,Plan calldata p,
        externalEuint16[] calldata inputs,bytes calldata proof,uint8 alive) public returns(euint32){
        return resolveOrder(m,b,p,inputs,proof,alive,true);
    }
    function resolveOrder(RankSecrets.Map storage m,RankBoard.Board storage b,Plan calldata p,
        externalEuint16[] calldata inputs,bytes calldata proof,uint8 alive,bool retreatRequired) private returns(euint32 result){
        uint16 d=RankBoard.validate(b,p.seat,p.kind,p.sources,p.dst);
        require(inputs.length==p.sources.length);
        euint16[] memory a=new euint16[](inputs.length);
        euint16[] memory v=new euint16[](inputs.length);
        euint16 total=FHE.asEuint16(0);
        ebool valid=FHE.asEbool(true);
        address reader=b.readers[p.seat];
        for(uint8 i;i<inputs.length;i++){
            a[i]=FHE.fromExternal(inputs[i],proof);
            v[i]=p.kind==3?m.reserve[p.seat]:m.capital[uint8(p.sources[i])];
            valid=FHE.and(valid,FHE.and(FHE.gt(a[i],0),p.kind==3?FHE.le(a[i],v[i]):FHE.lt(a[i],v[i])));
            total=FHE.add(total,a[i]);
        }
        // Total funded troops across all boards are below 1,500. An invalid sum is discarded.
        euint16 target=m.capital[p.dst];
        ebool win=FHE.asEbool(false);
        ebool solved=FHE.asEbool(false);
        if(p.kind==1){
            win=FHE.and(valid,FHE.gt(total,FHE.add(target,d)));
            uint8 victim=RankBoard.victim(b,p.dst,alive);
            solved=retreatRequired?RankSecrets.discoverWithRetreat(m,p.seat,p.dst,victim,win,reader):
                RankSecrets.discover(m,p.seat,p.dst,victim,win,reader);
        }else valid=FHE.and(valid,FHE.le(FHE.add(total,target),10));
        euint16 zero=FHE.asEuint16(0);
        euint16 one=FHE.asEuint16(1);
        for(uint8 i;i<v.length;i++){
            euint16 cost=p.kind==1?FHE.select(win,a[i],i==0?one:zero):a[i];
            euint16 left=FHE.sub(v[i],FHE.select(valid,cost,zero));
            FHE.allowThis(left);FHE.allow(left,reader);
            if(p.kind==3)m.reserve[p.seat]=left;
            else m.capital[uint8(p.sources[i])]=left;
        }
        euint16 gain=p.kind==1?FHE.select(win,total,one):total;
        m.capital[p.dst]=FHE.add(target,FHE.select(valid,gain,zero));
        FHE.allowThis(m.capital[p.dst]);
        result=FHE.add(FHE.asEuint32(valid),FHE.add(FHE.mul(FHE.asEuint32(win),2),FHE.mul(FHE.asEuint32(solved),4)));
        FHE.allowThis(result);FHE.makePubliclyDecryptable(result);
    }
    function commit(RankSecrets.Map storage m,RankBoard.Board storage b,uint8 seat,uint8 dst,uint8 result) public {
        address reader=b.readers[seat];
        if(result&2!=0){
            euint32 types=m.cells[dst].types;
            if(euint32.unwrap(types)!=0)FHE.allow(types,reader);
        }
        if(b.owners[dst]<b.readers.length)FHE.allow(m.capital[dst],b.readers[b.owners[dst]]);
        if(result&4!=0)FHE.allow(m.answer,reader);
    }
}
