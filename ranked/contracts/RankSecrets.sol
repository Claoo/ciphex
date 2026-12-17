// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;
import {FHE,ebool,euint16,euint32,euint64} from "@fhevm/solidity/lib/FHE.sol";

interface IMatchCredit {
    function confidentialBalanceOf(address) external view returns(euint64);
    function confidentialTransfer(address,euint64) external returns(euint64);
}

// Private 24-bit game puzzle. Six 4-bit key pieces and four 6-bit sealed pieces.
// This payload is a game objective, never a wallet or protocol key.
library RankSecrets {
    uint32 private constant X_KEY = 63;
    uint32 private constant PUZZLE = 1023;
    uint32 private constant RETREAT = 7168;

    struct Set {euint32 types; euint32 pad; euint32 payload;}
    struct Map {
        euint16[128] capital;
        euint16[8] reserve;
        Set[128] cells;
        Set[8] known;
        bytes tiles;
        euint32 secret;
        euint32 key;
        euint32 sealedWord;
        euint32 answer;
        bytes troopTiles;
        uint64 openingPairs;
        // Ownership changes are public. One bit per physical system and seat.
        mapping(uint8 => uint128) captured;
    }

    function release(IMatchCredit token,address keeper,uint64 stake) public {
        euint64 amount=FHE.asEuint64(stake);
        FHE.allowTransient(amount,address(token));
        token.confidentialTransfer(keeper,amount);
    }

    function start(Map storage m,IMatchCredit token,address[] memory readers,bytes memory homes,uint64 stake,uint8 initialReserve)
        public returns(ebool backing)
    {
        backing=FHE.ge(token.confidentialBalanceOf(address(this)),stake);
        FHE.allowThis(backing); FHE.makePubliclyDecryptable(backing);
        for(uint8 i;i<readers.length;i++){
            // Identical trivial encryptions share a handle and therefore an ACL.
            euint16 salt=FHE.randEuint16();
            euint16 zero=FHE.sub(salt,salt);
            euint16 value=FHE.add(zero,10);
            m.reserve[i]=FHE.add(zero,uint16(initialReserve));
            FHE.allowThis(m.reserve[i]);FHE.allow(m.reserve[i],readers[i]);
            m.capital[uint8(homes[i])]=value;
            FHE.allowThis(value); FHE.allow(value,readers[i]);
        }
        m.secret=FHE.randEuint32(16777216);
        m.key=FHE.randEuint32(16777216);
        m.sealedWord=FHE.xor(m.secret,m.key);
        FHE.allowThis(m.secret); FHE.allowThis(m.key); FHE.allowThis(m.sealedWord);
    }

    function piece(Map storage m,uint8 k) private returns(Set memory) {
        return Set(FHE.asEuint32(uint32(1)<<k),
          FHE.and(m.key,k<6 ? uint32(15)<<(4*k) : 0),
          FHE.and(m.sealedWord,k>=6 ? uint32(63)<<(6*(k-6)) : 0));
    }

    function store(Set storage out,Set memory a) private {
        out.types=a.types; out.pad=a.pad; out.payload=a.payload;
        FHE.allowThis(a.types); FHE.allowThis(a.pad); FHE.allowThis(a.payload);
    }

    function choose(ebool bit,Set memory a,Set memory b) private returns(Set memory) {
        return Set(FHE.select(bit,a.types,b.types),FHE.select(bit,a.pad,b.pad),FHE.select(bit,a.payload,b.payload));
    }

    function seedTroops(Map storage m,uint8 i) private {
        bytes storage troopOrder=m.troopTiles.length==0?m.tiles:m.troopTiles;
        uint8 x=uint8(troopOrder[2*i]);
        uint8 y=uint8(troopOrder[2*i+1]);
        euint16 value=FHE.add(FHE.randEuint16(8),1);
        // Skip five without exposing the orientation of the 1..4 / 6..9 split.
        if(m.openingPairs&(uint64(1)<<i)!=0){
            value=FHE.select(FHE.gt(value,4),FHE.add(value,1),value);
        }
        m.capital[x]=value;
        m.capital[y]=FHE.sub(FHE.asEuint16(10),value);
        FHE.allowThis(value); FHE.allowThis(m.capital[y]);
        if(i==0 && troopOrder.length%2==1){
            uint8 last=uint8(troopOrder[troopOrder.length-1]);
            m.capital[last]=FHE.asEuint16(5);
            FHE.allowThis(m.capital[last]);
        }
    }

    function seedNeutral(Map storage m,uint8 id) private {
        // Two independent bits give 0/1/2 with probabilities 1/4, 1/2, 1/4.
        euint16 amount=FHE.add(FHE.randEuint16(2),FHE.randEuint16(2));
        m.capital[id]=amount;
        FHE.allowThis(amount);
    }

    function seedPair(Map storage m,uint8 i,bool independent) public {
        uint8 x=uint8(m.tiles[2*i]);
        uint8 y=uint8(m.tiles[2*i+1]);
        if(independent){
            seedNeutral(m,x);
            seedNeutral(m,y);
            if(i==0&&m.tiles.length%2==1)seedNeutral(m,uint8(m.tiles[m.tiles.length-1]));
        }else seedTroops(m,i);
        // Five pairs cover all ten puzzle pieces on every supported board.
        uint8 k=i%5;
        Set memory a=piece(m,k);
        Set memory b=piece(m,k+5);
        ebool bit=FHE.randEbool();
        Set memory first=choose(bit,a,b);
        Set memory second=choose(bit,b,a);
        ebool u=FHE.randEbool();
        euint32 left=FHE.asEuint32(uint32(1)<<(10+i%3));
        euint32 right=FHE.asEuint32(uint32(1)<<(10+(i+1)%3));
        first.types=FHE.or(first.types,FHE.select(u,left,right));
        second.types=FHE.or(second.types,FHE.select(u,right,left));
        store(m.cells[x],first);
        store(m.cells[y],second);
        if(i==0 && m.tiles.length%2==1){
            uint8 last=uint8(m.tiles[m.tiles.length-1]);
            Set memory extra=choose(FHE.randEbool(),piece(m,2),piece(m,8));
            extra.types=FHE.or(extra.types,FHE.select(FHE.randEbool(),left,right));
            store(m.cells[last],extra);
        }
    }

    function merge(Set memory a,Set memory b) private returns(Set memory) {
        return Set(FHE.or(a.types,b.types),FHE.or(a.pad,b.pad),FHE.or(a.payload,b.payload));
    }

    function discover(Map storage m,uint8 seat,uint8 target,uint8 victim,ebool won,address reader)
        public returns(ebool)
    {
        return discoverPieces(m,seat,target,victim,won,reader,false);
    }

    function discoverWithRetreat(Map storage m,uint8 seat,uint8 target,uint8 victim,ebool won,address reader)
        public returns(ebool)
    {
        return discoverPieces(m,seat,target,victim,won,reader,true);
    }

    function discoverPieces(Map storage m,uint8 seat,uint8 target,uint8 victim,ebool won,address reader,bool retreatRequired)
        private returns(ebool)
    {
        Set memory found=m.cells[target];
        euint32 physical=found.types;
        // Safe Retreat Code markers belong to the seat that discovered them.
        if(victim<8) {
            Set memory inherited=m.known[victim];
            inherited.types=FHE.and(inherited.types,PUZZLE);
            found=merge(found,inherited);
        }
        Set memory prior=m.known[seat];
        Set memory collected=merge(prior,found);
        if(retreatRequired&&(m.captured[seat]&(uint128(1)<<target))==0){
            // Only a new physical copy can be converted. Inherited knowledge still
            // helps solve X. A cell can also provide its original retreat piece.
            ebool duplicate=FHE.ne(FHE.and(prior.types,FHE.and(physical,X_KEY)),0);
            euint32 missing=FHE.xor(FHE.and(collected.types,RETREAT),RETREAT);
            // Isolate the lowest missing bit with encrypted unsigned arithmetic.
            euint32 nextPiece=FHE.and(missing,FHE.sub(FHE.asEuint32(0),missing));
            collected.types=FHE.or(collected.types,FHE.select(duplicate,nextPiece,FHE.asEuint32(0)));
        }
        Set memory next=choose(won,collected,prior);
        store(m.known[seat],next);
        FHE.allow(next.types,reader);
        euint32 answer=FHE.xor(next.pad,next.payload);
        m.answer=answer;
        FHE.allowThis(answer);
        uint32 required=retreatRequired?PUZZLE|RETREAT:PUZZLE;
        return FHE.and(FHE.eq(FHE.and(next.types,required),required),FHE.eq(answer,m.secret));
    }
}
