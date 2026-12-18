export const MAX_ZOOM=4;
export const mapCenter=bounds=>({x:bounds[0]+bounds[2]/2,y:bounds[1]+bounds[3]/2});
export function zoomAt(bounds,currentZoom,currentCenter,nextZoom,anchor){
 const zoom=Math.max(1,Math.min(MAX_ZOOM,nextZoom)),center=currentCenter??mapCenter(bounds);
 if(zoom===1)return {zoom,center:null};
 const pivot=anchor??center,ratio=currentZoom/zoom;
 return {zoom,center:{x:pivot.x+(center.x-pivot.x)*ratio,y:pivot.y+(center.y-pivot.y)*ratio}};
}
export function wheelZoom(zoom,delta,deltaMode,height){
 const pixels=delta*(deltaMode===1?16:deltaMode===2?height:1);
 return Math.max(1,Math.min(MAX_ZOOM,zoom*Math.exp(-Math.max(-120,Math.min(120,pixels))*.002)));
}
