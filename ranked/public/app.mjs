export function resolveEntry(value){
 const url=new URL(value,'https://ciphex.invalid');
 if(url.searchParams.has('match'))return 'game';
 if(['/how-to-play','/how-to-play.html'].includes(url.pathname))return 'learning';
 if(['/','/index.html'].includes(url.pathname)&&!/^#(invite|credits|guest)=/.test(url.hash))return 'landing';
 return 'directory';
}
if(typeof window!=='undefined'){
 const entry=resolveEntry(location.href);
 if(entry==='learning')location.replace('/how-to-play.html'+location.search+location.hash);
 else import('./'+entry+'.mjs').catch(()=>{document.getElementById('root').textContent='Reload to update cipheX.';});
}
