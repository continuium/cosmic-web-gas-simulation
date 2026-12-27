"use strict";
// 2D web: drawing.
let target=null;
const shown=()=>intro<1?3e-4*Math.pow(A0/3e-4,intro):a;
let cached=null;
function draw(){
  const grow=.02+.98*intro,T=2.725/shown(),direct=grow*zoom>=1;
  if(direct){
    if(!target||target.w!==c.width||target.h!==c.height){
      if(target){gl.deleteTexture(target.t);gl.deleteFramebuffer(target.f)}
      target=tex(c.width,c.height,gl.R16F);
    }
    const part=showDm?dm:trace,tx=part.r.w,ty=part.r.h,sc=Math.min(NX/c.width,NY/c.height)/(grow*zoom);
    const step=Math.sqrt(NN/(tx*ty))/sc<1.5?2:1,sx=NX/tx,sy=NY/ty;
    const sub=step===1&&zoom>=4?Math.max(1,Math.min(4,Math.floor(Math.sqrt(NN/(tx*ty))/sc/8))):1;
    let from=[0,0],span=[tx/step,ty/step];
    if(zoom>=4){ // only the part of the sheet that can reach the view
      const M=48,W=sc*c.width+2*M,H=sc*c.height+2*M;
      from=[Math.floor((cx*NX-W/2)/sx),Math.floor((cy*NY-H/2)/sy)];
      span=[Math.min(span[0],Math.ceil(W/(sx*step))),Math.min(span[1],Math.ceil(H/(sy*step)))];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,target.f);gl.viewport(0,0,target.w,target.h);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    use(pMesh,{uT:part.r,uO:part.w},{f:done/total,sc,size:[c.width,c.height],centre:[cx,cy],iT:[tx,ty],iFrom:from,iSpan:span,iStep:step,iSub:sub,area:NN/(tx*ty),K:NN/(tx*ty)*step*step/(sc*sc)});
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.drawArrays(gl.TRIANGLES,0,span[0]*span[1]*6*sub*sub);gl.disable(gl.BLEND);
  }else if(cached!==showDm){ // nothing moves during the birth: build the picture once
    if(showDm)deposit(dens,dm,D,HX*HY/NN);else deposit(dens,trace,D,HX*HY/NT);
    cached=showDm;
  }
  run(pShow,null,{uD:direct?target:dens},{size:[c.width,c.height],centre:[cx,cy],zoom,grow,heat:Math.max(0,1-intro/.4),fog:Math.min(1,Math.max(0,(T-2200)/1500)),iDark:showDm?1:0,iDirect:direct?1:0,off:Math.min(10,Math.max(1,.35*zoom*c.width/NX)),sharp:zoom<2?.2:0});
}
