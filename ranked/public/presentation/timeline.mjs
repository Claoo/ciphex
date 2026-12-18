export class Timeline {
  constructor(now=()=>performance.now()){this.now=now;this.origin=now();this.stopped=null;}
  get time(){return ((this.stopped??this.now())-this.origin)/1000;}
  pause(){if(this.stopped===null)this.stopped=this.now();}
  resume(){if(this.stopped!==null){this.origin+=this.now()-this.stopped;this.stopped=null;}}
  get paused(){return this.stopped!==null;}
}
