const scale=1_000_000n;
const limit=(1n<<64n)-1n;
export const backingUnitsPerCreditUnit=10n**12n;

export function creditUnits(text){
 const value=text.trim().replace(',','.');
 if(!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,6})?$/.test(value))throw Error('Enter a credit amount with up to six decimal places.');
 const [whole,fraction='']=value.split('.');
 const units=BigInt(whole)*scale+BigInt(fraction.padEnd(6,'0'));
 if(units===0n||units>limit)throw Error('Credit amount is out of range.');
 return units;
}

export function creditAmount(value){
 const whole=value/scale;
 const fraction=String(value%scale).padStart(6,'0').replace(/0+$/,'');
 return fraction?whole+'.'+fraction:String(whole);
}
export function encryptedPaymentData(e,receiver,room,arena,input){
 const data=e.AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[e.id(room),arena]);
 const token=new e.Interface(['function confidentialTransferAndCall(address,bytes32,bytes,bytes)']);
 return token.encodeFunctionData('confidentialTransferAndCall',[receiver,input.encryptedValues[0],input.inputProof,data]);
}
export async function visibleBacking(e,wallet,config,address){
 if(Number(await wallet.request({method:'eth_chainId'}))!==11155111)return null;
 const abi=new e.Interface(['function balanceOf(address) view returns(uint256)']);
 const request={to:e.getAddress(config.backing),data:abi.encodeFunctionData('balanceOf',[address])};
 const result=await wallet.request({method:'eth_call',params:[request,'latest']});
 return abi.decodeFunctionResult('balanceOf',result)[0];
}

export async function creditWallet(e,wallet,config){
 const wrapperAddress=e.getAddress(config.wrapper);
 const backingAddress=e.getAddress(config.backing);
 const [selected]=await wallet.request({method:'eth_requestAccounts'});
 if(!selected)throw Error('Connect a MetaMask account to get Game Credits.');
 const address=e.getAddress(selected);
 if(Number(await wallet.request({method:'eth_chainId'}))!==11155111){
  await wallet.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 }
 const rpc=new e.BrowserProvider(wallet);
 const backing=new e.Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)',
  'function decimals() view returns(uint8)','function approve(address,uint256)','function mint(address,uint256)',
  'event Transfer(address indexed from,address indexed to,uint256 amount)',
  'event Approval(address indexed owner,address indexed spender,uint256 value)']);
 const wrapper=new e.Interface(['function underlying() view returns(address)','function rate() view returns(uint256)',
  'function decimals() view returns(uint8)','function wrap(address,uint256)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
 const call=async(to,abi,method,args=[])=>{
  const result=await wallet.request({method:'eth_call',params:[{to,data:abi.encodeFunctionData(method,args)},'latest']});
  return abi.decodeFunctionResult(method,result)[0];
 };
 async function checkAccount(expected=address){
  if(Number(await wallet.request({method:'eth_chainId'}))!==11155111)throw Error('Switch to Sepolia in MetaMask.');
  const [current]=await wallet.request({method:'eth_accounts'});
  if(!current||e.getAddress(current)!==expected)throw Error('The active MetaMask account changed.');
 }
 await checkAccount();
 const [underlying,rate,wrapperDecimals,backingDecimals]=await Promise.all([
  call(wrapperAddress,wrapper,'underlying'),call(wrapperAddress,wrapper,'rate'),
  call(wrapperAddress,wrapper,'decimals'),call(backingAddress,backing,'decimals'),
 ]);
 if(underlying!==backingAddress||rate!==backingUnitsPerCreditUnit||wrapperDecimals!==6n||backingDecimals!==18n){
  throw Error('The configured test token does not match the Game Credits wrapper.');
 }
 const balance=()=>call(backingAddress,backing,'balanceOf',[address]);
 const allowance=()=>call(backingAddress,backing,'allowance',[address,wrapperAddress]);
 async function send(action,units,onPending){
  const value=units*backingUnitsPerCreditUnit;
  const callByAction={
   claim:[backingAddress,backing,'mint',[address,value]],
   approve:[backingAddress,backing,'approve',[wrapperAddress,value]],
   shield:[wrapperAddress,wrapper,'wrap',[address,value]],
  };
  const [to,abi,method,args]=callByAction[action];
  await checkAccount();
  const hash=await wallet.request({method:'eth_sendTransaction',params:[{from:address,to,data:abi.encodeFunctionData(method,args)}]});
  if(!e.isHexString(hash,32))throw Error('MetaMask did not return a transaction hash.');
  const tx={hash,action,units:String(units),address,backing:backingAddress,wrapper:wrapperAddress};
  onPending(tx);
  try{return verify(tx,await rpc.waitForTransaction(hash,1,90000))}
  catch(error){if(error.code==='TIMEOUT')return null;throw error}
 }
 function transfer(receipt,contract,abi,name,from,to,amount){
  return receipt.logs.some(log=>{
   if(log.address!==contract||log.topics[0]!==abi.getEvent(name).topicHash)return false;
   const event=abi.parseLog(log);
   return event.args.from===from&&event.args.to===to&&(amount===undefined||event.args.amount===amount);
  });
 }
 function verify(tx,receipt){
  if(!receipt)return null;
  const {action}=tx;
  const value=BigInt(tx.units)*backingUnitsPerCreditUnit;
  if(receipt.status!==1||receipt.from!==tx.address||receipt.to!==(action==='shield'?wrapperAddress:backingAddress))return false;
  if(action==='claim')return transfer(receipt,backingAddress,backing,'Transfer',e.ZeroAddress,tx.address,value);
  if(action==='shield')return transfer(receipt,backingAddress,backing,'Transfer',tx.address,wrapperAddress,value)&&
   transfer(receipt,wrapperAddress,wrapper,'ConfidentialTransfer',e.ZeroAddress,tx.address);
  return action==='approve'&&receipt.logs.some(log=>{
   if(log.address!==backingAddress||log.topics[0]!==backing.getEvent('Approval').topicHash)return false;
   const {args}=backing.parseLog(log);
   return args.owner===tx.address&&args.spender===wrapperAddress&&args.value===value;
  });
 }
 async function check(tx){
  if(tx.address!==address||tx.backing!==backingAddress||tx.wrapper!==wrapperAddress)throw Error('Connect the wallet that submitted this credits transaction.');
  return verify(tx,await rpc.getTransactionReceipt(tx.hash));
 }
 return {address,balance,allowance,send,check};
}
