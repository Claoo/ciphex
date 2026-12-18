// Vanilla Canvas 2D on-demand FX engine for cipheX.
// Zero WebGL, zero external dependencies, zero idle CPU.

const clamp=(v,lo,hi)=>v<lo?lo:v>hi?hi:v;
const lerp=(a,b,t)=>a+(b-a)*t;

function xyOf(pt){
 if(!pt)return null;
 return Array.isArray(pt)?{x:Number(pt[0]),y:Number(pt[1])}:{x:Number(pt.x),y:Number(pt.y)};
}

function quadPoint(p0,c,p1,t){
 const u=1-t;
 return {
  x:u*u*p0.x+2*u*t*c.x+t*t*p1.x,
  y:u*u*p0.y+2*u*t*c.y+t*t*p1.y,
 };
}

function quadTangent(p0,c,p1,t){
 const u=1-t;
 return {
  x:2*u*(c.x-p0.x)+2*t*(p1.x-c.x),
  y:2*u*(c.y-p0.y)+2*t*(p1.y-c.y),
 };
}

function controlPoint(from,to,index,total){
 const dx=to.x-from.x,dy=to.y-from.y;
 const len=Math.hypot(dx,dy)||1;
 const nx=-dy/len,ny=dx/len;
 const spread=total>1?(index-(total-1)/2)*0.16:0.14;
 const bend=clamp(len*0.2,18,68)*(spread>=0?1:-1)*Math.max(0.65,Math.abs(spread)*5);
 return {x:(from.x+to.x)/2+nx*bend,y:(from.y+to.y)/2+ny*bend};
}

function hexPath(ctx,x,y,r,rot=0){
 ctx.beginPath();
 for(let i=0;i<6;i++){
  const a=rot+i*Math.PI/3-Math.PI/2;
  const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;
  if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
 }
 ctx.closePath();
}

function drawDeltaShip(ctx,x,y,angle,scale,color,alpha=1){
 ctx.save();
 ctx.translate(x,y);
 ctx.rotate(angle);
 ctx.globalAlpha=alpha;
 // Engine glow
 const grad=ctx.createRadialGradient(-scale*1.05,0,0,-scale*1.05,0,scale*1.3);
 grad.addColorStop(0,'rgba(220,255,255,0.95)');
 grad.addColorStop(0.45,color);
 grad.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=grad;
 ctx.beginPath();
 ctx.arc(-scale*1.0,0,scale*1.25,0,Math.PI*2);
 ctx.fill();
 // Delta hull
 ctx.fillStyle=color;
 ctx.strokeStyle='#eaf6ff';
 ctx.lineWidth=1.1;
 ctx.beginPath();
 ctx.moveTo(scale*1.35,0);
 ctx.lineTo(-scale*0.95,-scale*0.72);
 ctx.lineTo(-scale*0.52,0);
 ctx.lineTo(-scale*0.95,scale*0.72);
 ctx.closePath();
 ctx.fill();
 ctx.stroke();
 // Canopy core
 ctx.fillStyle='#ffffff';
 ctx.beginPath();
 ctx.ellipse(scale*0.28,0,scale*0.36,scale*0.14,0,0,Math.PI*2);
 ctx.fill();
 ctx.restore();
}

function drawShuttle(ctx,x,y,angle,scale,color,alpha=1){
 ctx.save();
 ctx.translate(x,y);
 ctx.rotate(angle);
 ctx.globalAlpha=alpha;
 ctx.fillStyle=color;
 ctx.strokeStyle='#d6f2ff';
 ctx.lineWidth=1;
 ctx.beginPath();
 ctx.moveTo(scale*1.05,0);
 ctx.lineTo(scale*0.45,-scale*0.36);
 ctx.lineTo(-scale*0.85,-scale*0.36);
 ctx.lineTo(-scale*1.0,0);
 ctx.lineTo(-scale*0.85,scale*0.36);
 ctx.lineTo(scale*0.45,scale*0.36);
 ctx.closePath();
 ctx.fill();
 ctx.stroke();
 ctx.fillStyle='#ffffff';
 ctx.beginPath();
 ctx.arc(scale*0.4,0,scale*0.18,0,Math.PI*2);
 ctx.fill();
 ctx.restore();
}

function drawCrystal(ctx,x,y,size,rot,color,alpha=1){
 ctx.save();
 ctx.translate(x,y);
 ctx.rotate(rot);
 ctx.globalAlpha=alpha;
 const glow=ctx.createRadialGradient(0,0,0,0,0,size*2.1);
 glow.addColorStop(0,'#ffffffcc');
 glow.addColorStop(0.35,color+'aa');
 glow.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=glow;
 ctx.beginPath();
 ctx.arc(0,0,size*2.1,0,Math.PI*2);
 ctx.fill();

 ctx.fillStyle=color;
 ctx.strokeStyle='#ffffff';
 ctx.lineWidth=1.2;
 ctx.beginPath();
 ctx.moveTo(0,-size);
 ctx.lineTo(size*0.64,0);
 ctx.lineTo(0,size);
 ctx.lineTo(-size*0.64,0);
 ctx.closePath();
 ctx.fill();
 ctx.stroke();

 ctx.fillStyle='rgba(255,255,255,0.65)';
 ctx.beginPath();
 ctx.moveTo(0,-size*0.72);
 ctx.lineTo(size*0.32,0);
 ctx.lineTo(0,size*0.2);
 ctx.closePath();
 ctx.fill();
 ctx.restore();
}

/**
 * On-demand Canvas 2D FX Engine for cipheX.
 * Keeps a single persistent canvas across DOM re-renders and runs rAF only while work exists.
 */
export class FxEngine{
 constructor(quality){
  this.canvas=document.createElement('canvas');
  this.canvas.className='fx-canvas';
  this.canvas.setAttribute('aria-hidden','true');
  this.ctx=this.canvas.getContext('2d',{alpha:true});

  this.flightCanvas=document.createElement('canvas');
  this.flightCanvas.className='fx-flight-canvas';
  this.flightCanvas.setAttribute('aria-hidden','true');
  this.flightCanvas.style.display='none';
  this.flightCtx=this.flightCanvas.getContext('2d',{alpha:true});

  this.toastLayer=document.createElement('div');
  this.toastLayer.className='fx-toast-layer';
  this.toastLayer.setAttribute('aria-hidden','true');

  this.host=null;
  this.width=1;
  this.height=1;
  this.dpr=1;
  this.rafId=0;
  this.lastFrameTime=0;
  this.lastSimTime=0;
  this.elapsed=0;

  this.activeInvasion=null;
  this.impacts=[];
  this.flights=[];
  this.particles=[];
  this.beamTimer=0;
  this.podTimer=0;

  this.mediaReduce=typeof window!=='undefined'&&window.matchMedia
   ?window.matchMedia('(prefers-reduced-motion: reduce)')
   :null;
  this.reducedMotion=Boolean(this.mediaReduce?.matches);
  this.quality=quality==='light'||quality==='full'
   ?quality
   :(this.reducedMotion||(typeof window!=='undefined'&&window.innerWidth<900)?'light':'full');

  this.#boundTick=this.#tick.bind(this);
  this.#boundVisibility=this.#onVisibilityChange.bind(this);
  this.#boundResize=()=>{
   this.resize();
   if(this.flights.length)this.#resizeFlightCanvas();
  };

  if(typeof ResizeObserver!=='undefined'){
   this.observer=new ResizeObserver(()=>this.resize());
  }else{
   this.observer=null;
  }
  if(typeof document!=='undefined'){
   document.addEventListener('visibilitychange',this.#boundVisibility);
  }
  if(typeof window!=='undefined'){
   window.addEventListener('resize',this.#boundResize,{passive:true});
  }
  if(this.mediaReduce?.addEventListener){
   this.mediaReduce.addEventListener('change',ev=>{
    this.reducedMotion=ev.matches;
    if(this.reducedMotion){
     this.particles.length=0;
     this.#drawStaticSnapshot();
    }else if(this.#hasWork()){
     this.#ensureLoop();
    }
   });
  }
 }

 #boundTick;
 #boundVisibility;
 #boundResize;

 #isMobile(){
  return typeof window!=='undefined'&&window.innerWidth<900;
 }

 #maxParticles(){
  return (this.quality==='light'||this.#isMobile())?18:40;
 }

 #targetDpr(){
  const cap=(this.quality==='light'||this.#isMobile())?1.0:1.5;
  return Math.min((typeof window!=='undefined'?window.devicePixelRatio:1)||1,cap);
 }

 #minInterval(){
  return (this.quality==='light'||this.#isMobile())?31:15;
 }

 #hasWork(){
  return Boolean(this.activeInvasion||this.impacts.length||this.flights.length||this.particles.length);
 }

 setQuality(q){
  if(q!=='full'&&q!=='light')return;
  this.quality=q;
  const max=this.#maxParticles();
  if(this.particles.length>max)this.particles.length=max;
  this.resize();
  if(this.reducedMotion)this.#drawStaticSnapshot();
 }

 attach(container){
  if(!container)return;
  const changedHost=this.host!==container;
  this.host=container;
  if(this.canvas.parentNode!==container)container.appendChild(this.canvas);
  if(this.toastLayer.parentNode!==container)container.appendChild(this.toastLayer);
  if(changedHost&&this.observer){
   this.observer.disconnect();
   this.observer.observe(container);
  }
  this.resize();
  if(this.reducedMotion&&this.activeInvasion)this.#drawStaticSnapshot();
  else if(this.#hasWork())this.#ensureLoop();
 }

 resize(){
  if(!this.host)return;
  const rect=this.host.getBoundingClientRect();
  const w=Math.max(1,Math.round(rect.width));
  const h=Math.max(1,Math.round(rect.height));
  const dpr=this.#targetDpr();
  const bw=Math.round(w*dpr),bh=Math.round(h*dpr);
  if(this.canvas.width!==bw||this.canvas.height!==bh){
   this.canvas.width=bw;
   this.canvas.height=bh;
  }
  this.width=w;
  this.height=h;
  this.dpr=dpr;
  if(this.reducedMotion&&this.activeInvasion)this.#drawStaticSnapshot();
 }

 #resizeFlightCanvas(){
  if(typeof document==='undefined')return;
  if(!this.flightCanvas.parentNode&&document.body){
   document.body.appendChild(this.flightCanvas);
  }
  const dpr=this.#targetDpr();
  const w=Math.max(1,window.innerWidth);
  const h=Math.max(1,window.innerHeight);
  const bw=Math.round(w*dpr),bh=Math.round(h*dpr);
  if(this.flightCanvas.width!==bw||this.flightCanvas.height!==bh){
   this.flightCanvas.width=bw;
   this.flightCanvas.height=bh;
  }
  this.flightCanvas.style.display='block';
  return {w,h,dpr};
 }

 #hideFlightCanvas(){
  if(this.flightCanvas.style.display!=='none'){
   this.flightCtx?.setTransform(1,0,0,1,0,0);
   this.flightCtx?.clearRect(0,0,this.flightCanvas.width,this.flightCanvas.height);
   this.flightCanvas.style.display='none';
  }
 }

 #clearCanvases(){
  if(this.ctx){
   this.ctx.setTransform(1,0,0,1,0,0);
   this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
  }
  this.#hideFlightCanvas();
 }

 #spawnParticle(p){
  if(this.reducedMotion)return;
  const max=this.#maxParticles();
  if(this.particles.length>=max){
   this.particles.shift();
  }
  this.particles.push(p);
 }

 /**
  * Sync live active order animation with target & source coordinates relative to map host.
  */
 syncOrder(orderSpec){
  if(!orderSpec||!orderSpec.targetXY){
   this.activeInvasion=null;
   if(!this.#hasWork())this.#stopLoop();
   return;
  }
  const targetXY=xyOf(orderSpec.targetXY);
  const sourceXYs=(orderSpec.sourceXYs||[]).map(xyOf).filter(Boolean);
  const isSame=this.activeInvasion&&this.activeInvasion.key===orderSpec.key;
  this.activeInvasion={
   key:orderSpec.key||`${orderSpec.kind}:${targetXY.x},${targetXY.y}`,
   kind:orderSpec.kind||1,
   stage:orderSpec.stage||'order',
   targetXY,
   sourceXYs,
   color:orderSpec.color||'#73edcb',
   isBorder:Boolean(orderSpec.isBorder),
   hasShield:Boolean(orderSpec.hasShield),
   hexR:clamp(Number(orderSpec.hexR)||26,14,68),
   phase:isSame?this.activeInvasion.phase:0,
   beams:isSame?this.activeInvasion.beams:[],
   pods:isSame?this.activeInvasion.pods:[],
  };
  if(this.reducedMotion){
   this.#drawStaticSnapshot();
   return;
  }
  this.#ensureLoop();
 }

 /**
  * Trigger 1.8s combat or logistics confirmation burst at xy (host-relative CSS px).
  */
 triggerImpact({xy,kind=1,success=true,color='#73edcb',isBorder=false,hexR=26}){
  const pt=xyOf(xy);
  if(!pt)return;
  if(this.reducedMotion){
   this.#drawStaticImpact(pt,kind,success,color);
   return;
  }
  const radius=clamp(Number(hexR)||26,14,68);
  this.impacts.push({
   xy:pt,
   kind,
   success:Boolean(success),
   color,
   isBorder:Boolean(isBorder),
   hexR:radius,
   age:0,
   duration:1.8,
  });
  const burstCount=this.quality==='light'?8:16;
  if(kind===1&&success){
   // Hex shield shatter shards + shockwave sparks
   for(let i=0;i<burstCount;i++){
    const ang=(i/burstCount)*Math.PI*2+(Math.random()-0.5)*0.3;
    const spd=45+Math.random()*95;
    this.#spawnParticle({
     x:pt.x+Math.cos(ang)*radius*0.65,
     y:pt.y+Math.sin(ang)*radius*0.65,
     vx:Math.cos(ang)*spd,
     vy:Math.sin(ang)*spd,
     life:0,
     maxLife:0.65+Math.random()*0.65,
     size:3+Math.random()*3.5,
     color:i%2===0?'#73edcb':color,
     shape:'shard',
     rot:ang,
     vRot:(Math.random()-0.5)*8,
    });
   }
  }else if(kind===1&&!success){
   // Golden-amber shield surge + ricochet deflection sparks (+ meteorite glint if border)
   for(let i=0;i<burstCount;i++){
    const ang=(i/burstCount)*Math.PI*2+(Math.random()-0.5)*0.45;
    const spd=55+Math.random()*115;
    this.#spawnParticle({
     x:pt.x+Math.cos(ang)*radius*0.92,
     y:pt.y+Math.sin(ang)*radius*0.92,
     vx:Math.cos(ang)*spd,
     vy:Math.sin(ang)*spd,
     life:0,
     maxLife:0.5+Math.random()*0.55,
     size:2.2+Math.random()*2.5,
     color:isBorder&&i%3===0?'#c6e2ff':'#ffd073',
     shape:'spark',
     rot:ang,
     vRot:0,
    });
   }
  }else{
   // Transfer / Reinforce crisp pulse motes
   const accent=kind===2?'#7fcaff':'#73edcb';
   for(let i=0;i<Math.min(10,burstCount);i++){
    const ang=(i/10)*Math.PI*2;
    this.#spawnParticle({
     x:pt.x+Math.cos(ang)*radius*0.5,
     y:pt.y+Math.sin(ang)*radius*0.5,
     vx:Math.cos(ang)*32,
     vy:Math.sin(ang)*32-18,
     life:0,
     maxLife:0.75,
     size:2.5,
     color:accent,
     shape:'spark',
     rot:0,
     vRot:0,
    });
   }
  }
  this.#ensureLoop();
 }

 /**
  * Launch crystalline shard fly-in from map hex to HUD segment (viewport coordinates).
  */
 launchFragmentFlyIn({fromXY,toXY,kindName='Fragment',color='#bda0ff',deltaText='',subText='',hudSlotEl=null,hudSelector=''}){
  const from=xyOf(fromXY);
  const to=xyOf(toXY);
  this.#showFragmentToast({kindName,color,deltaText,subText});

  const pulseHud=()=>{
   const target=(hudSlotEl&&hudSlotEl.isConnected)?hudSlotEl:(hudSelector?document.querySelector(hudSelector):null);
   if(!target)return;
   target.classList.remove('slot-just-lit');
   void target.offsetWidth;
   target.classList.add('slot-just-lit');
   setTimeout(()=>{if(target.isConnected)target.classList.remove('slot-just-lit')},1400);
  };

  if(this.reducedMotion||!from||!to){
   setTimeout(pulseHud,120);
   return;
  }

  const midX=(from.x+to.x)*0.5+(from.x>to.x?-70:70);
  const midY=Math.min(from.y,to.y)-90;
  this.flights.push({
   from,
   to,
   ctrl:{x:midX,y:midY},
   color,
   hudSlotEl,
   hudSelector,
   age:0,
   duration:1.4,
   trail:[],
   onArrive:pulseHud,
  });
  this.#resizeFlightCanvas();
  this.#ensureLoop();
 }

 #showFragmentToast({kindName,color,deltaText,subText}){
  const card=document.createElement('div');
  card.className='fragment-toast';
  card.style.setProperty('--fc',color||'#73edcb');

  const title=document.createElement('strong');
  title.textContent=deltaText||`+1 ${kindName}`;
  const sub=document.createElement('small');
  sub.textContent=subText||kindName;

  const icon=document.createElement('span');
  icon.className='fragment-toast-gem';
  icon.textContent='◆';

  const body=document.createElement('div');
  body.append(title,sub);
  card.append(icon,body);
  this.toastLayer.appendChild(card);

  // Keep toast stack compact
  while(this.toastLayer.children.length>3){
   this.toastLayer.firstElementChild?.remove();
  }
  setTimeout(()=>{if(card.isConnected)card.remove()},2850);
 }

 #onVisibilityChange(){
  if(typeof document==='undefined')return;
  if(document.hidden){
   this.#stopLoop(false);
  }else if(this.#hasWork()&&!this.reducedMotion){
   this.lastFrameTime=0;
   this.lastSimTime=0;
   this.#ensureLoop();
  }
 }

 #ensureLoop(){
  if(this.rafId||(typeof document!=='undefined'&&document.hidden)||this.reducedMotion)return;
  this.lastSimTime=performance.now();
  this.rafId=requestAnimationFrame(this.#boundTick);
 }

 #stopLoop(clear=true){
  if(this.rafId){
   cancelAnimationFrame(this.rafId);
   this.rafId=0;
  }
  if(clear)this.#clearCanvases();
 }

 #tick(now){
  if(typeof document!=='undefined'&&document.hidden){
   this.rafId=0;
   return;
  }
  const minInterval=this.#minInterval();
  if(this.lastFrameTime&&now-this.lastFrameTime<minInterval){
   this.rafId=requestAnimationFrame(this.#boundTick);
   return;
  }
  this.lastFrameTime=now;
  const dt=clamp((now-(this.lastSimTime||now))/1000,0.001,0.05);
  this.lastSimTime=now;
  this.elapsed+=dt;

  this.#update(dt);
  this.#render();

  if(this.#hasWork()){
   this.rafId=requestAnimationFrame(this.#boundTick);
  }else{
   this.rafId=0;
   this.#clearCanvases();
  }
 }

 #update(dt){
  const inv=this.activeInvasion;
  if(inv){
   inv.phase+=dt;
   if(inv.kind===1){
    this.beamTimer+=dt;
    const beamCadence=this.quality==='light'?0.34:0.20;
    if(this.beamTimer>=beamCadence&&inv.sourceXYs.length){
     this.beamTimer=0;
     const idx=Math.floor(Math.random()*inv.sourceXYs.length);
     const src=inv.sourceXYs[idx];
     const ctrl=controlPoint(src,inv.targetXY,idx,inv.sourceXYs.length);
     const tShip=clamp(0.45+((inv.phase*0.52+idx*0.27)%0.42),0.38,0.88);
     const origin=quadPoint(src,ctrl,inv.targetXY,tShip);
     const ang=Math.atan2(inv.targetXY.y-origin.y,inv.targetXY.x-origin.x)+(Math.random()-0.5)*0.16;
     const hitDist=inv.hasShield?inv.hexR*0.88:inv.hexR*0.55;
     const hit={
      x:inv.targetXY.x-Math.cos(ang)*hitDist,
      y:inv.targetXY.y-Math.sin(ang)*hitDist,
     };
     inv.beams.push({
      from:origin,
      to:hit,
      age:0,
      maxAge:0.24,
      color:inv.beams.length%2===0?'#76f7ff':'#ffd073',
     });
     if(inv.isBorder&&this.particles.length<this.#maxParticles()){
      const defAng=ang+Math.PI+(Math.random()-0.5)*1.1;
      const spd=40+Math.random()*75;
      this.#spawnParticle({
       x:hit.x,y:hit.y,
       vx:Math.cos(defAng)*spd,vy:Math.sin(defAng)*spd,
       life:0,maxLife:0.42,size:2,
       color:'#ffd88a',shape:'spark',rot:defAng,vRot:0,
      });
     }
    }
    for(let i=inv.beams.length-1;i>=0;i--){
     inv.beams[i].age+=dt;
     if(inv.beams[i].age>=inv.beams[i].maxAge)inv.beams.splice(i,1);
    }

    // Orbital drop-pods in later confirmation/KMS/publication stages
    if(['act','kms','publish','private'].includes(inv.stage)){
     this.podTimer+=dt;
     if(this.podTimer>=(this.quality==='light'?0.75:0.45)){
      this.podTimer=0;
      const xOff=(Math.random()-0.5)*inv.hexR*0.75;
      inv.pods.push({
       startX:inv.targetXY.x+xOff*1.4,
       startY:inv.targetXY.y-inv.hexR*2.4,
       endX:inv.targetXY.x+xOff*0.25,
       endY:inv.targetXY.y,
       age:0,
       maxAge:0.62,
      });
     }
    }
    for(let i=inv.pods.length-1;i>=0;i--){
     inv.pods[i].age+=dt;
     if(inv.pods[i].age>=inv.pods[i].maxAge)inv.pods.splice(i,1);
    }
   }
  }

  for(let i=this.impacts.length-1;i>=0;i--){
   this.impacts[i].age+=dt;
   if(this.impacts[i].age>=this.impacts[i].duration)this.impacts.splice(i,1);
  }

  for(let i=this.particles.length-1;i>=0;i--){
   const p=this.particles[i];
   p.life+=dt;
   if(p.life>=p.maxLife){
    this.particles.splice(i,1);
    continue;
   }
   p.x+=p.vx*dt;
   p.y+=p.vy*dt;
   p.vx*=0.95;
   p.vy*=0.95;
   p.rot+=p.vRot*dt;
  }

  for(let i=this.flights.length-1;i>=0;i--){
   const fl=this.flights[i];
   fl.age+=dt;
   // Dynamically track connected HUD slot in case sticky HUD or reflow moved it
   const liveEl=(fl.hudSlotEl&&fl.hudSlotEl.isConnected)?fl.hudSlotEl:(fl.hudSelector?document.querySelector(fl.hudSelector):null);
   if(liveEl){
    const r=liveEl.getBoundingClientRect();
    fl.to={x:r.left+r.width/2,y:r.top+r.height/2};
   }
   if(fl.age>=fl.duration){
    fl.onArrive?.();
    this.flights.splice(i,1);
   }else{
    const progress=fl.age/fl.duration;
    if(progress>=0.25){
     const t=(progress-0.25)/0.75;
     const eased=1-Math.pow(1-t,2.4);
     const pos=quadPoint(
      {x:fl.from.x,y:fl.from.y-22},
      fl.ctrl,
      fl.to,
      eased
     );
     fl.trail.push({x:pos.x,y:pos.y,a:1});
     if(fl.trail.length>(this.quality==='light'?8:16))fl.trail.shift();
    }
   }
  }
 }

 #render(){
  const ctx=this.ctx;
  if(ctx){
   ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
   ctx.clearRect(0,0,this.width,this.height);

   if(this.activeInvasion)this.#drawInvasion(ctx,this.activeInvasion);
   for(const imp of this.impacts)this.#drawImpact(ctx,imp);
   this.#drawParticles(ctx);
  }

  if(this.flights.length){
   const fCtx=this.flightCtx;
   const size=this.#resizeFlightCanvas();
   if(fCtx&&size){
    fCtx.setTransform(size.dpr,0,0,size.dpr,0,0);
    fCtx.clearRect(0,0,size.w,size.h);
    for(const fl of this.flights)this.#drawFlight(fCtx,fl);
   }
  }else{
   this.#hideFlightCanvas();
  }
 }

 #drawInvasion(ctx,inv){
  const {kind,targetXY,sourceXYs,color,hexR,phase,stage,hasShield,isBorder}=inv;
  const routeColor=kind===2?'#7fcaff':kind===3?'#73edcb':color;
  const shipsPerSource=this.quality==='light'?1:2;

  // Curved trajectories & starships / shuttles
  for(let s=0;s<sourceXYs.length;s++){
   const src=sourceXYs[s];
   const ctrl=controlPoint(src,targetXY,s,sourceXYs.length);
   ctx.save();
   ctx.strokeStyle=routeColor;
   ctx.globalAlpha=0.34;
   ctx.lineWidth=1.6;
   ctx.setLineDash([6,6]);
   ctx.lineDashOffset=-phase*38;
   ctx.beginPath();
   ctx.moveTo(src.x,src.y);
   ctx.quadraticCurveTo(ctrl.x,ctrl.y,targetXY.x,targetXY.y);
   ctx.stroke();
   ctx.restore();

   for(let k=0;k<shipsPerSource;k++){
    const t=kind===1
     ?0.18+((phase*0.52+s*0.27+k*0.38)%0.72)
     :((phase*0.48+s*0.24+k*0.5)%0.92);
    const pos=quadPoint(src,ctrl,targetXY,t);
    const tan=quadTangent(src,ctrl,targetXY,t);
    const angle=Math.atan2(tan.y,tan.x);
    const alpha=clamp(Math.sin(t*Math.PI)*1.5,0.25,1);
    if(kind===1)drawDeltaShip(ctx,pos.x,pos.y,angle,clamp(hexR*0.22,4.5,8.5),routeColor,alpha);
    else if(kind===2)drawShuttle(ctx,pos.x,pos.y,angle,clamp(hexR*0.22,4.5,8.5),'#7fcaff',alpha);
   }
  }

  // Attack ion/laser beams, shield ripples, drop-pods & cryptographic halo
  if(kind===1){
   for(const b of inv.beams){
    const alpha=1-b.age/b.maxAge;
    ctx.save();
    ctx.strokeStyle=b.color;
    ctx.globalAlpha=alpha*0.48;
    ctx.lineWidth=4.5;
    ctx.beginPath();
    ctx.moveTo(b.from.x,b.from.y);
    ctx.lineTo(b.to.x,b.to.y);
    ctx.stroke();

    ctx.strokeStyle='#ffffff';
    ctx.globalAlpha=alpha;
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.moveTo(b.from.x,b.from.y);
    ctx.lineTo(b.to.x,b.to.y);
    ctx.stroke();

    // Shield impact ripple at hit point
    if(hasShield||isBorder){
     ctx.strokeStyle=isBorder?'#9ed4ff':'#73edcb';
     ctx.globalAlpha=alpha*0.85;
     ctx.lineWidth=1.6;
     ctx.beginPath();
     ctx.arc(b.to.x,b.to.y,3+(1-alpha)*11,0,Math.PI*2);
     ctx.stroke();
    }
    ctx.restore();
   }

   // Hex perimeter shield pulse while under attack
   if(hasShield){
    const pulse=0.32+0.25*Math.sin(phase*6);
    ctx.save();
    hexPath(ctx,targetXY.x,targetXY.y,hexR*0.92,0);
    ctx.strokeStyle='#70e8cf';
    ctx.globalAlpha=pulse;
    ctx.lineWidth=2;
    ctx.stroke();
    ctx.restore();
   }

   // Orbital drop-pods in confirmation / KMS / publication stages
   for(const pod of inv.pods){
    const t=clamp(pod.age/pod.maxAge,0,1);
    const px=lerp(pod.startX,pod.endX,t);
    const py=lerp(pod.startY,pod.endY,t*t);
    ctx.save();
    ctx.strokeStyle='#ffb978';
    ctx.globalAlpha=(1-t*0.5)*0.85;
    ctx.lineWidth=2.2;
    ctx.beginPath();
    ctx.moveTo(lerp(pod.startX,px,0.55),lerp(pod.startY,py,0.55));
    ctx.lineTo(px,py);
    ctx.stroke();

    ctx.fillStyle='#ffffff';
    ctx.beginPath();
    ctx.arc(px,py,3.2,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
   }
  }

  // Reinforce emerald orbital drop-beams
  if(kind===3){
   const dropCount=this.quality==='light'?2:3;
   for(let i=0;i<dropCount;i++){
    const t=(phase*0.95+i/dropCount)%1;
    const xOff=(i-(dropCount-1)/2)*hexR*0.42;
    const py=lerp(targetXY.y-hexR*2.2,targetXY.y,t*t);
    ctx.save();
    ctx.strokeStyle='#73edcb';
    ctx.globalAlpha=(1-t)*0.7;
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.moveTo(targetXY.x+xOff,targetXY.y-hexR*2.2);
    ctx.lineTo(targetXY.x+xOff,py);
    ctx.stroke();
    ctx.fillStyle='#e5fff8';
    ctx.beginPath();
    ctx.arc(targetXY.x+xOff,py,3.2,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
   }
   const ringT=phase%1;
   ctx.save();
   hexPath(ctx,targetXY.x,targetXY.y,hexR*(0.65+ringT*0.45),0);
   ctx.strokeStyle='#73edcb';
   ctx.globalAlpha=(1-ringT)*0.7;
   ctx.lineWidth=2;
   ctx.stroke();
   ctx.restore();
  }

  // Holographic FHEVM cryptographic lock halo above target
  if(['encrypt','order','npc','act','kms','publish'].includes(stage)){
   const hx=targetXY.x,hy=targetXY.y-hexR*1.12;
   const r=clamp(hexR*0.44,9,17);
   ctx.save();
   ctx.translate(hx,hy);
   ctx.strokeStyle='#70e8cf';
   ctx.lineWidth=1.8;
   ctx.globalAlpha=0.88;
   for(let a=0;a<2;a++){
    const start=phase*2.4+a*Math.PI;
    ctx.beginPath();
    ctx.arc(0,0,r,start,start+Math.PI*0.65);
    ctx.stroke();
   }
   ctx.strokeStyle='#ffd073';
   ctx.lineWidth=1.4;
   const innerStart=-phase*3.1;
   ctx.beginPath();
   ctx.arc(0,0,r*0.64,innerStart,innerStart+Math.PI*1.1);
   ctx.stroke();
   // Tiny lock core
   ctx.fillStyle='#d5fff6';
   ctx.fillRect(-3.2,-1.5,6.4,5);
   ctx.beginPath();
   ctx.arc(0,-2,2.4,Math.PI,0);
   ctx.strokeStyle='#d5fff6';
   ctx.lineWidth=1.3;
   ctx.stroke();
   ctx.restore();
  }
 }

 #drawImpact(ctx,imp){
  const t=clamp(imp.age/imp.duration,0,1);
  const {xy,kind,success,color,hexR}=imp;
  ctx.save();
  if(kind===1&&success){
   const r1=hexR*(0.65+t*1.55);
   const r2=hexR*(0.4+t*1.1);
   hexPath(ctx,xy.x,xy.y,r1,t*0.35);
   ctx.strokeStyle='#73edcb';
   ctx.globalAlpha=(1-t)*0.9;
   ctx.lineWidth=3.2*(1-t)+0.8;
   ctx.stroke();

   ctx.beginPath();
   ctx.arc(xy.x,xy.y,r2,0,Math.PI*2);
   ctx.strokeStyle=color;
   ctx.globalAlpha=(1-t)*0.75;
   ctx.lineWidth=2.5;
   ctx.stroke();
  }else if(kind===1&&!success){
   const r=hexR*(0.92+Math.sin(t*Math.PI)*0.22);
   hexPath(ctx,xy.x,xy.y,r,0);
   ctx.strokeStyle='#ffd073';
   ctx.globalAlpha=(1-t)*0.95;
   ctx.lineWidth=3.5;
   ctx.stroke();
   hexPath(ctx,xy.x,xy.y,hexR*0.92,0);
   ctx.fillStyle='#ffd073';
   ctx.globalAlpha=(1-t)*0.22;
   ctx.fill();
  }else{
   const accent=kind===2?'#7fcaff':'#73edcb';
   const r=hexR*(0.7+t*1.2);
   ctx.beginPath();
   ctx.arc(xy.x,xy.y,r,0,Math.PI*2);
   ctx.strokeStyle=accent;
   ctx.globalAlpha=(1-t)*0.85;
   ctx.lineWidth=2.5;
   ctx.stroke();
  }
  ctx.restore();
 }

 #drawParticles(ctx){
  for(const p of this.particles){
   const alpha=1-p.life/p.maxLife;
   ctx.save();
   ctx.translate(p.x,p.y);
   ctx.rotate(p.rot);
   ctx.globalAlpha=alpha;
   ctx.fillStyle=p.color;
   if(p.shape==='shard'){
    ctx.beginPath();
    ctx.moveTo(p.size,0);
    ctx.lineTo(-p.size*0.6,-p.size*0.55);
    ctx.lineTo(-p.size*0.3,p.size*0.65);
    ctx.closePath();
    ctx.fill();
   }else{
    ctx.beginPath();
    ctx.arc(0,0,p.size,0,Math.PI*2);
    ctx.fill();
   }
   ctx.restore();
  }
 }

 #drawFlight(ctx,fl){
  const progress=clamp(fl.age/fl.duration,0,1);
  if(progress<0.25){
   const rise=progress/0.25;
   const x=fl.from.x,y=lerp(fl.from.y,fl.from.y-24,rise);
   drawCrystal(ctx,x,y,lerp(5,12,rise),rise*Math.PI*0.7,fl.color,clamp(rise*1.6,0.3,1));
   return;
  }
  const t=(progress-0.25)/0.75;
  const eased=1-Math.pow(1-t,2.4);
  const pos=quadPoint({x:fl.from.x,y:fl.from.y-24},fl.ctrl,fl.to,eased);

  // Trail
  for(let i=0;i<fl.trail.length;i++){
   const pt=fl.trail[i];
   const frac=(i+1)/fl.trail.length;
   ctx.save();
   ctx.fillStyle=fl.color;
   ctx.globalAlpha=frac*0.55;
   ctx.beginPath();
   ctx.arc(pt.x,pt.y,lerp(1.5,5.5,frac),0,Math.PI*2);
   ctx.fill();
   ctx.restore();
  }

  drawCrystal(ctx,pos.x,pos.y,lerp(11,7.5,eased),eased*Math.PI*2.2,fl.color,1);
 }

 #drawStaticSnapshot(){
  if(!this.ctx)return;
  this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
  this.ctx.clearRect(0,0,this.width,this.height);
  const inv=this.activeInvasion;
  if(!inv)return;
  const routeColor=inv.kind===2?'#7fcaff':inv.kind===3?'#73edcb':inv.color;
  this.ctx.save();
  this.ctx.strokeStyle=routeColor;
  this.ctx.globalAlpha=0.55;
  this.ctx.lineWidth=2;
  for(let s=0;s<inv.sourceXYs.length;s++){
   const src=inv.sourceXYs[s];
   const ctrl=controlPoint(src,inv.targetXY,s,inv.sourceXYs.length);
   this.ctx.beginPath();
   this.ctx.moveTo(src.x,src.y);
   this.ctx.quadraticCurveTo(ctrl.x,ctrl.y,inv.targetXY.x,inv.targetXY.y);
   this.ctx.stroke();
  }
  hexPath(this.ctx,inv.targetXY.x,inv.targetXY.y,inv.hexR*0.92,0);
  this.ctx.stroke();
  this.ctx.restore();
 }

 #drawStaticImpact(pt,kind,success,color){
  if(!this.ctx)return;
  this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
  this.ctx.save();
  this.ctx.strokeStyle=kind===1?(success?'#73edcb':'#ffd073'):color;
  this.ctx.globalAlpha=0.85;
  this.ctx.lineWidth=2.5;
  hexPath(this.ctx,pt.x,pt.y,26,0);
  this.ctx.stroke();
  this.ctx.restore();
  setTimeout(()=>{if(!this.activeInvasion)this.#clearCanvases()},650);
 }
}
