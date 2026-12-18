export async function api(op,args={}){
 const response=await fetch('/api/local-contracts',{method:'POST',headers:{'Content-Type':'application/json','X-Ciphex-Local':'1'},cache:'no-store',body:JSON.stringify({op,...args})});
 let result;try{result=await response.json();}catch{throw Error('Invalid response from the local backend. Check that the server is running.');}
 if(!response.ok||result.ok!==true)throw Error(result.error||`Local request failed (${response.status}).`);
 return result.data;
}
