export function sessionData(account,game,seat,session,expiry,epoch=0){
 const domain={name:'HexOrion Ranked',version:'1',chainId:11155111,verifyingContract:account};
 const types={Play:[['game','address'],['seat','uint8'],['session','address'],['expiry','uint256'],['epoch','uint256']].map(([name,type])=>({name,type}))};
 return {domain,types,value:{game,seat,session,expiry,epoch}}
}
export function orderHash(e,account,game,seat,data,epoch=0){
 return e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['uint256','address','address','uint8','uint256','bytes32'],[11155111,account,game,seat,epoch,e.keccak256(data)]))
}
export const guestProof=(id,challenge)=>'cipheX guest · '+id+' · '+challenge;
export function cancellation(game,refundTo,deadline,chainId=11155111){
 const domain={name:'HexOrion Ranked',version:'3',chainId,verifyingContract:game};
 const types={CancelMatch:[{name:'refundTo',type:'address'},{name:'deadline',type:'uint64'}]};
 return {domain,types,value:{refundTo,deadline}};
}
