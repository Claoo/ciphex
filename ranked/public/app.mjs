import(new URLSearchParams(location.search).has('match')?'./game.mjs':'./directory.mjs').catch(()=>{document.getElementById('root').textContent='Reload to update cipheX.'});
