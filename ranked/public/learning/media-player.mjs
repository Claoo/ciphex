// Server status can arrive after a visitor starts watching. Keep the existing
// media section connected so native playback, captions and open chapters survive.
export function updateLanding(root,markup){
 const media=root.querySelector('#tutorials');
 if(!media){root.innerHTML=markup;return;}
 const template=root.ownerDocument.createElement('template');template.innerHTML=markup;
 const current=[...root.children],next=[...template.content.children];
 for(let i=0;i<next.length;i++){
  if(next[i].id==='tutorials'){
   const incoming=next[i].querySelector('[data-open-games]'),existing=media.querySelector('[data-open-games]');
   if(incoming&&existing)existing.replaceWith(incoming);
  }else if(current[i])current[i].replaceWith(next[i]);else root.append(next[i]);
 }
}

const pendingSeeks=new WeakMap();
// Latest chapter wins even when metadata has not arrived. Never start or stop
// playback here; native controls remain in charge of the visitor's play state.
export function seekChapter(video,time){
 if(!video||!Number.isFinite(time)||time<0)return;
 const previous=pendingSeeks.get(video);
 if(previous)video.removeEventListener('loadedmetadata',previous);
 const seek=()=>{
  pendingSeeks.delete(video);
  video.currentTime=Math.min(time,Number.isFinite(video.duration)?video.duration:time);
 };
 if(video.readyState>=1)seek();
 else{pendingSeeks.set(video,seek);video.addEventListener('loadedmetadata',seek,{once:true});}
}
