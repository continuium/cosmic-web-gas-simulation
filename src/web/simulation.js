"use strict";
// 2D web: state, initial conditions, time stepping.
const state=pair(NX,NY),four=pair(NX,NY,gl.RG32F),trace=pair(TX,TY),dens=tex(HX+PAD,HY+PAD,gl.R16F);
const dm=pair(NX,NY),rhoDm=tex(NX+PAD,NY+PAD,gl.getExtension('EXT_float_blend')?gl.RGBA32F:gl.R16F);
const levels=[{f:[1,1],t:tex(NX,NY)}];
for(let w=NX,h=NY;w>1||h>1;){const fx=Math.min(4,w),fy=Math.min(4,h);w/=fx;h/=fy;levels.push({f:[fx,fy],t:tex(w,h)})}
let dark=true,showDm=false,seed=1;
function deposit(out,part,mul,weight){
  gl.bindFramebuffer(gl.FRAMEBUFFER,out.f);gl.viewport(0,0,out.w,out.h);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  use(PAD?pDep:pDep4,{uT:part.r},{mul,weight,iW:part.r.w,iGrid:[out.w-PAD,out.h-PAD]});
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.drawArrays(gl.POINTS,0,part.r.w*part.r.h*(PAD?1:4));gl.disable(gl.BLEND);
}
const pbo=gl.createBuffer(),stat=new Float32Array(4);
gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo);gl.bufferData(gl.PIXEL_PACK_BUFFER,16,gl.STREAM_READ);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
let a=A0,n=0,vmax=0,sync=null;

function fftOps(dir){
  const ops=[];
  for(const [axis,N] of [[[1,0],NX],[[0,1],NY]])
    for(let Ns=1;Ns<N;Ns*=2)ops.push(()=>{run(pFft,four.w,{uF:four.r},{iAxis:axis,iNs:Ns,iN:N,dir});swap(four)});
  return ops;
}
const fft=dir=>fftOps(dir).forEach(f=>f());
let aDm=A0,phi=tex(NX,NY,gl.RG32F),job=[],chunk=1,intro=0;
function plan(){
  job=[()=>{aDm=a-da;deposit(rhoDm,dm,1,1)},()=>run(pSrc,four.r,{uS:state.r,uD:rhoDm},{a,fb:dark?FB:1,late:a/aDm}),
    ...fftOps(-1),()=>{run(pGreen,four.w,{uF:four.r});swap(four)},...fftOps(1),
    ()=>{const t=phi;phi=four.r;four.r=t}];
  chunk=Math.ceil(job.length/4);
}
function wave(pr){fft(-1);run(pr,four.w,{uF:four.r});swap(four);fft(1)}

function reset(fresh){
  if(fresh)seed=(Date.now()>>>0)||1;
  if(sync){gl.deleteSync(sync);sync=null}
  a=A0;n=0;da=0;
  const d=new Float32Array(NN*4),hash=(x,y,k)=>{let h=Math.imul(seed^Math.imul(x,0x27d4eb2d),0x85ebca6b)^Math.imul(y,0xc2b2ae35)^k;
    h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return((h^(h>>>16))>>>0)/4294967296};
  const wx=i=>i<NX/2?i:i-NX,wy=i=>2*(i<NY/2?i:i-NY);
  for(let i=0;i<NN;i++){const x=wx(i%NX),y=wy(i/NX|0),k2=x*x+y*y;if(!k2)continue;
    const w=Math.pow(k2,-.15)*Math.exp(-k2/(190*NX/512)**2),r=w*Math.sqrt(-2*Math.log(hash(x,y,1)+1e-9)),t=2*Math.PI*hash(x,y,2);
    d[4*i]=r*Math.cos(t);d[4*i+1]=r*Math.sin(t)}
  put(four.r,d);fft(1);
  const raw=get(four.r);
  // one fixed amplitude per wave for all sizes, set so that Huge has rms 3
  let v=0;for(let y=-512;y<512;y+=1)for(let x=-1024;x<1024;x++){const k2=x*x+4*y*y;if(k2)v+=Math.pow(k2,-.3)*Math.exp(-2*k2/760**2)}
  const norm=3/Math.sqrt(v);
  d.fill(0);for(let i=0;i<NN;i++)d[4*i]=raw[4*i]*norm;
  put(four.r,d);wave(pGreen);
  const psi=get(four.r),st=new Float32Array(NN*4);
  const pd=new Float32Array(NN*4);
  vmax=0;
  for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){
    const i=y*NX+x,r=Math.max(1+A0*d[4*i],FLOOR);
    const at=(X,Y)=>psi[4*(((Y+NY)%NY)*NX+(X+NX)%NX)];
    const u=-.5*NX*(at(x+1,y)-at(x-1,y)),w=-.5*NX*(at(x,y+1)-at(x,y-1));
    st[4*i]=r;st[4*i+1]=r*u;st[4*i+2]=r*w;
    pd[4*i]=(x+A0*u*NX+NX)%NX;pd[4*i+1]=(y+A0*w*NX+NY)%NY;pd[4*i+2]=u;pd[4*i+3]=w;
    vmax=Math.max(vmax,Math.abs(u),Math.abs(w));
  }
  put(state.r,st);put(dm.r,pd);
  const t=new Float32Array(NT*4);
  for(let i=0;i<NT;i++){
    t[4*i]=((i%TX)+.5)*(NX/TX);
    t[4*i+1]=(Math.floor(i/TX)+.5)*(NY/TY);
  }
  put(trace.r,t);
  intro=fresh?0:1;cached=null;q=[];done=0;credit=0;put(trace.w,t);put(dm.w,pd);plan();job.forEach(f=>f());job=[];
}

const soundAt=a=>CS*(a>.3?Math.pow(.3/a,1.5):1);
let q=[],total=1,done=0,da=0,budget=10,credit=0;
function sweepJobs(pass,lam,cs){
  const out=[],S=8,dir=((pass+n)&1)===0?[1,0]:[0,1];
  for(let i=0;i<S;i++)out.push([()=>{
    gl.enable(gl.SCISSOR_TEST);gl.scissor(0,i*NY/S,NX,NY/S);
    run(pSweep,state.w,{uS:state.r},{iDir:dir,lam,cs});
    gl.disable(gl.SCISSOR_TEST);if(i===S-1)swap(state)},2]);
  return out;
}
function newStep(speed){
  stats();
  const cs=soundAt(a);
  // speed 1 = the old rate of 15 steps a second; capped where a step stays stable
  da=Math.min(speed*Math.min(.0015*Math.max(a,.6),.02*a),.25/(NX*(vmax+cs)),.003*Math.max(a,.6),.04*a);
  const lam=da*NX;
  q=[...sweepJobs(0,lam,cs),...sweepJobs(1,lam,cs)];
  a+=da;n++;
  if(!job.length)plan();
  q.push(...job.splice(0,chunk).map((f,i)=>[f,1]));
  const m=OM/(OM+(1-OM)*a*a*a),k=1.5*m/a*da,drag=(3-1.5*m)/a*da;
  q.push([()=>{run(pKick,state.w,{uS:state.r,uF:phi},{k,drag});swap(state)},3],
         [()=>{run(pDm,dm.w,{uP:dm.r,uF:phi},{k,drag,lam});swap(dm);
               run(pMove,trace.w,{uS:state.r,uT:trace.r},{lam});swap(trace)},6]);
  total=q.reduce((t,j)=>t+j[1],0);done=0;
}

// Read max speed and mean density without stalling the GPU.
function stats(){
  if(diagnosing)return;
  if(!sync&&n%8)return;
  if(sync){
    if(gl.clientWaitSync(sync,0,0)===gl.TIMEOUT_EXPIRED)return;
    gl.deleteSync(sync);sync=null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo);gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,stat);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
    if(!(stat[1]>0&&isFinite(stat[0])))verify();
    vmax=stat[0];
    run(pScale,state.w,{uS:state.r},{fix:1/stat[1]});swap(state); // keeps total mass fixed
    if(n%8)return;
  }
  run(pStat,levels[0].t,{uS:state.r,uP:dm.r},{cs:soundAt(a)});
  for(let i=1;i<levels.length;i++)run(pDown,levels[i].t,{uS:levels[i-1].t},{iF:[levels[i].f[0],levels[i].f[1]]});
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,0);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
  sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
}


// The GPU's summary looked wrong. Check every cell before giving up.
function verify(){
  const g=get(state.r),p=get(dm.r),cs=soundAt(a);let bad=0,mass=0,v=0;
  for(let i=0;i<NN;i++){const r=g[4*i],mx=g[4*i+1],my=g[4*i+2],u=p[4*i+2],w=p[4*i+3];
    if(!(r>0&&isFinite(r+mx+my+u+w))){bad++;continue}
    mass+=r;v=Math.max(v,Math.abs(mx)/r+cs,Math.abs(my)/r+cs,Math.abs(u),Math.abs(w))}
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const report=`size ${a.toPrecision(3)}, grid ${NX}x${NY}, speed ${$('speed').value}, dark matter ${dark?'on':'off'}, reading ${stat[0]}/${stat[1]}, bad cells ${bad}, GPU ${info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unknown'}`;
  console.warn(report);
  if(bad)fail(`The simulation became unstable: ${report}. Replay: ${diagnose()}`);
  stat[0]=v;stat[1]=mass/NN;
}

// Replay the same seed one GPU job at a time and name the first job that leaves bad cells.
let diagnosing=false;
function diagnose(){
  diagnosing=true;reset(false);intro=1;
  const check=()=>{const g=get(state.r),p=get(dm.r),f=get(phi);let gas=0,part=0,grav=0;
    for(let i=0;i<NN;i++){const k=4*i;
      if(!(g[k]>0&&isFinite(g[k]+g[k+1]+g[k+2])))gas++;
      if(!isFinite(p[k]+p[k+1]+p[k+2]+p[k+3]))part++;
      if(!isFinite(f[k]))grav++}
    return gas||part||grav?`bad gas ${gas}, dark ${part}, gravity ${grav}`:''};
  let found=check();
  if(found)found='at start, '+found;
  for(let step=1;step<=3&&!found;step++){newStep(1);
    for(let i=0;q.length&&!found;i++){const [job]=q.shift();job();const b=check();
      if(b)found=`step ${step}, job ${i} [${String(job).replace(/\s+/g,' ').slice(0,80)}], ${b}`}}
  diagnosing=false;
  return found||'no bad cells in 3 steps without the summary pass';
}
