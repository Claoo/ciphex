// Pure virtual clock shared by the UI and deterministic playback tests.
export class ReplayClock{
 constructor(last=0){this.last=last;this.position=0;this.speed=1;this.playing=false;}
 setSpeed(value){if(!Number.isFinite(value)||value<.5||value>10)throw Error('Speed must be 0.5..10');this.speed=value;}
 seek(index){this.position=Math.max(0,Math.min(this.last,index));}
 play(){if(this.position>=this.last)this.position=0;this.playing=this.last>0;}
 pause(){this.playing=false;}
 advance(seconds){if(!this.playing)return;this.position=Math.min(this.last,this.position+Math.max(0,seconds)*this.speed/1.2);if(this.position>=this.last)this.playing=false;}
 get index(){return Math.floor(this.position+1e-8);}
}
