// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

library RankBoard {
    struct Board {
        address[] readers;
        bytes coords;
        bytes homes;
        uint8[] owners;
        uint8 initialReserve;
        uint8 neutralUnits;
    }
    function configure(Board storage b,bytes storage tiles,address[] calldata identities,address spectator,
        bytes calldata positions,bytes calldata bases,uint8 rounds) public returns(uint64 stake){
        require(identities.length>=2&&identities.length<=8&&bases.length==identities.length);
        require(positions.length%2==0&&positions.length<=256&&positions.length/2>=bases.length+10);
        require(rounds>0&&rounds<=50);
        uint8 players=uint8(bases.length); uint8 size=uint8(positions.length/2);
        uint64 units=uint64(players)*(15+uint64(b.initialReserve)+uint64(rounds))+uint64(size-players)*b.neutralUnits;
        stake=units*(units<=1450?500000:250000);
        b.coords=positions; b.homes=bases;
        b.owners=new uint8[](size);
        for(uint8 i;i<size;i++){
            require(uint8(positions[2*uint16(i)])<64&&uint8(positions[2*uint16(i)+1])<64);
            b.owners[i]=players;
        }
        for(uint8 i;i<players;i++){
            require(identities[i]!=spectator&&identities[i]!=address(0)&&identities[i]!=msg.sender);
            for(uint8 j;j<i;j++)require(identities[i]!=identities[j]);
            b.readers.push(identities[i]);
            uint8 base=uint8(bases[i]);
            require(base<size&&b.owners[base]==players);
            b.owners[base]=i;
        }
        for(uint8 i;i<size;i++)if(b.owners[i]==players)tiles.push(bytes1(i));
    }
    function direction(bytes memory p,uint16 a,uint16 b) private pure returns(uint8){
        int8 x=int8(uint8(p[2*a]))-int8(uint8(p[2*b]));
        int8 y=int8(uint8(p[2*a+1]))-int8(uint8(p[2*b+1]));
        if(x==1&&y==-1)return 0;
        if(x==1&&y==0)return 1;
        if(x==0&&y==1)return 2;
        if(x==-1&&y==1)return 3;
        if(x==-1&&y==0)return 4;
        if(x==0&&y==-1)return 5;
        return 6;
    }
    // Reserve two disjoint neutral neighbors per capital. The public schedule does
    // not encode which of them is weak. Preserve all unaffected troop pairs.
    function openingPlan(bytes memory p,bytes memory homes,bytes memory tiles)
        public pure returns(bytes memory order,uint64 openingPairs)
    {
        require(tiles.length>=2*homes.length&&tiles.length<=128);
        bytes memory replacements=new bytes(tiles.length);
        uint256 selected;
        uint256 used;
        for(uint256 h;h<homes.length;h++){
            uint256 start=used;
            for(uint256 j;j<tiles.length&&used<start+2;j++){
                uint8 id=uint8(tiles[j]);
                if(direction(p,id,uint8(homes[h]))>=6)continue;
                for(uint256 k;k<homes.length;k++){
                    if(k!=h)require(direction(p,id,uint8(homes[k]))>=6);
                }
                selected|=uint256(1)<<id;
                replacements[used++]=tiles[j];
            }
            require(used==start+2);
        }
        order=new bytes(tiles.length);
        uint256 cursor;
        for(uint256 j;j<tiles.length;j+=2){
            bool single=j+1==tiles.length;
            bool left=selected&(uint256(1)<<uint8(tiles[j]))!=0;
            bool right=!single&&selected&(uint256(1)<<uint8(tiles[j+1]))!=0;
            if(!single&&!left&&!right){
                order[j]=tiles[j];order[j+1]=tiles[j+1];continue;
            }
            if(!left)replacements[used++]=tiles[j];
            if(!single&&!right)replacements[used++]=tiles[j+1];
            if(cursor<2*homes.length)openingPairs|=uint64(1)<<uint8(j/2);
            order[j]=replacements[cursor++];
            if(!single)order[j+1]=replacements[cursor++];
        }
        require(cursor==used);
    }

    function victim(Board storage b,uint8 id,uint8 alive) public view returns(uint8){
        uint8 owner=b.owners[id];
        return owner<b.homes.length && uint8(b.homes[owner])==id && alive&(1<<owner)!=0 ? owner : 8;
    }

    function validate(Board storage b,uint8 seat,uint8 action,bytes calldata sources,uint8 dst) public view returns(uint16 support){
        require(action>0&&action<=3&&dst<b.owners.length&&sources.length>0&&sources.length<=6);
        bytes memory p=b.coords;
        if(action==3){
            require(b.owners[dst]==seat&&sources.length==1&&uint8(sources[0])==255);
            return 0;
        }
        require((b.owners[dst]==seat)==(action==2));
        uint8 last;
        for(uint8 j;j<sources.length;j++){
            uint8 i=uint8(sources[j]);
            require(b.owners[i]==seat);
            uint8 d=direction(p,i,dst);
            require(d<6&&(j==0||d>last));last=d;
        }
        if(action==1){
            uint8 blocked;
            for(uint8 i;i<b.owners.length;i++)if(b.owners[i]!=b.owners[dst]){
                uint8 k=direction(p,i,dst);
                if(k<6)blocked|=uint8(1<<k)|uint8(1<<((k+1)%6));
            }
            for(uint8 i;i<6;i++)if(blocked&(1<<i)==0)++support;
        }
    }
    function capture(Board storage b,uint8 seat,uint8 dst,uint8 alive) public returns(uint8){
        uint8 defeated=victim(b,dst,alive);
        if(defeated<b.homes.length){
            alive &= ~uint8(1<<defeated);
            for(uint8 i;i<b.owners.length;i++)if(b.owners[i]==defeated)b.owners[i]=uint8(b.homes.length);
        }
        b.owners[dst]=seat;
        return alive;
    }
}
