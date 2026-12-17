import {Interface,id,AbiCoder,ZeroHash} from 'ethers';
import {check} from './rooms.mjs';

const wrapper=new Interface(['function wrap(address,uint256)',
 'function confidentialTransferAndCall(address,bytes32,bytes,bytes)',
 'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
const receiver=new Interface(['event FundingChecked(address indexed arena,address indexed maker,bytes32 indexed room,bytes32 result)']);
const checkoutIface=new Interface([
 'event CheckoutSubmitted(bytes32 indexed roomId,address indexed payer,uint256 gasWei,uint64 credits,bool isBacking,bytes32 acceptedHandle)',
]);
const mismatch='This transaction does not match the payment for this room.';
export const gasPaymentTag=room=>id('cipheX Play by Link · '+room);
export const wrapPaymentData=(arena,amount)=>wrapper.encodeFunctionData('wrap',[arena,amount]);

async function confirmed(provider,hash,expected){
 check(typeof hash==='string'&&/^0x[0-9a-f]{64}$/i.test(hash),'Enter a valid Sepolia transaction hash.');
 const receipt=await provider.getTransactionReceipt(hash);
 if(!receipt)return null;
 check(receipt.status===1,'The payment reverted on Sepolia. You can try again.');
 if(await receipt.confirmations()<2)return null;
 const tx=await provider.getTransaction(hash);
 if(!tx||tx.blockHash!==receipt.blockHash)return null;
 check(tx.chainId===11155111n&&tx.from===expected.from&&tx.to===expected.to&&tx.value===expected.value,mismatch);
 return {tx,receipt,payment:{hash:receipt.hash,block:receipt.blockNumber}};
}
export async function confirmedPayment(provider,hash,expected){
 const result=await confirmed(provider,hash,expected);
 if(!result)return null;
 check(result.tx.data.toLowerCase()===expected.data.toLowerCase(),mismatch);
 return result.payment;
}

function events(logs,address,abi,name){
 const topic=abi.getEvent(name).topicHash;
 return logs.filter(l=>l.address===address&&l.topics[0]===topic).map(l=>abi.parseLog(l).args);
}

// A successful ERC-7984 transaction can move encrypted zero. Only accept the
// receiver's public funding bit for this maker, room and arena.
export async function confirmedArenaPayment(provider,hash,expected){
 const result=await confirmed(provider,hash,expected);
 if(!result)return null;
 const {tx,receipt,payment}=result;
 if(tx.data.toLowerCase()===wrapPaymentData(expected.arena,expected.amount).toLowerCase()){
  expected.verifyBacking(receipt,expected.from,expected.to,expected.amount);
  return payment;
 }
 const {receiver:target,arena,room,from,to}=expected;
 check(target,mismatch);
 let handle;
 try{
  const args=wrapper.decodeFunctionData('confidentialTransferAndCall',tx.data);
  const binding=AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[id(room),arena]);
  check(args[0]===target&&args[3]===binding&&args[1]!==ZeroHash&&args[2]!=='0x',mismatch);
  check(wrapper.encodeFunctionData('confidentialTransferAndCall',args)===tx.data.toLowerCase(),mismatch);
  const checks=events(receipt.logs,target,receiver,'FundingChecked');
  check(checks.length===1&&checks[0].maker===from&&checks[0].arena===arena&&checks[0].room===id(room),mismatch);
  handle=checks[0].result;
  check(handle!==ZeroHash,mismatch);
  const transfers=events(receipt.logs,to,wrapper,'ConfidentialTransfer');
  check(transfers.some(t=>t.from===from&&t.to===target)&&transfers.some(t=>t.from===target&&t.to===arena),mismatch);
 }catch{throw Error(mismatch)}
 const paid=await expected.resultOf(handle);
 if(paid===undefined||paid===null)throw Error('Waiting for the encrypted payment result.');
 check(BigInt(paid)===1n,'Encrypted payment declined. Check your cZAMAMock balance and try again.');
 return {...payment,source:'credits'};
}

// Verify atomic 1-tx MatchCheckoutV8 payment (SepETH gas + ZAMAMock or shielded cZAMAMock).
export async function confirmedCheckoutPayment(provider,hash,expected){
 const result=await confirmed(provider,hash,{from:expected.from,to:expected.checkoutV8,value:expected.gasWei});
 if(!result)return null;
 const {receipt,payment}=result;
 const logs=events(receipt.logs,expected.checkoutV8,checkoutIface,'CheckoutSubmitted');
 check(logs.length===1,mismatch);
 const ev=logs[0];
 const expectedKey=expected.orderKey??id(expected.room);
 check(
  ev.roomId===expectedKey&&
  ev.payer===expected.from&&
  ev.gasWei>=expected.gasWei&&
  ev.credits===expected.credits,
  mismatch
 );
 if(ev.isBacking){
  return {...payment,source:'backing',v8:true};
 }
 const handle=ev.acceptedHandle;
 check(handle!==ZeroHash,mismatch);
 const paid=await expected.resultOf(handle);
 if(paid===undefined||paid===null)throw Error('Waiting for the encrypted payment result.');
 check(BigInt(paid)===1n,'Encrypted payment declined. Check your cZAMAMock balance and try again.');
 return {...payment,source:'credits',v8:true};
}
