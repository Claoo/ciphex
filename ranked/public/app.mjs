const search=new URLSearchParams(location.search);
const isLanding=location.pathname==='/'&&!search.has('match')&&!/^#(invite|credits|guest)=/.test(location.hash);
import(search.has('match')?'./game.mjs':isLanding?'./landing.mjs':'./directory.mjs').catch(()=>{document.getElementById('root').textContent='Reload to update cipheX.'});
