"use strict";
// 3D simulation inside the lasso sphere.
// Zoom simulation: a 3D gas+gravity run whose middle slab is seeded from the picked circle.
function zoomSim(N){
const NP=N*N*N,W=2048,HT=NP/W,OM=.315,OL=1-OM,AI=.02,STEPS=200,DL=Math.log(1/AI)/STEPS;
const E=a=>Math.sqrt(OM/(a*a*a)+OL);
function D(a){let s=0;for(let i=0;i<2000;i++){const x=(i+.5)*a/2000;s+=1/Math.pow(x*E(x),3)}return 2.5*OM*E(a)*s*a/2000}
const BLEND32=!!gl.getExtension('EXT_float_blend');
const HEAD=`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
const int N=${N};
ivec2 at(int i){return ivec2(i%${W},i/${W});}
int cell(ivec3 p){p&=N-1;return p.x+N*(p.y+N*p.z);}
`;
const VS=HEAD+`void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
function prog(fs,vs){
  const p=gl.createProgram();
  for(const [t,src] of [[gl.VERTEX_SHADER,vs||VS],[gl.FRAGMENT_SHADER,HEAD+'int me(){return int(gl_FragCoord.x)+'+W+'*int(gl_FragCoord.y);}\n'+(fs.includes('layout(')?'':'out vec4 o;\n')+fs]]){
    const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Shader: '+gl.getShaderInfoLog(s));
    gl.attachShader(p,s);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Link: '+gl.getProgramInfoLog(p));
  return p;
}
function tex(){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,W,HT);
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
  const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
  return {t,f};
}
const pair=()=>({r:tex(),w:tex()}),swap=p=>{const t=p.r;p.r=p.w;p.w=t};
const put=(t,d)=>{gl.bindTexture(gl.TEXTURE_2D,t.t);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,W,HT,gl.RGBA,gl.FLOAT,d)};
const get=t=>{const d=new Float32Array(NP*4);gl.bindFramebuffer(gl.FRAMEBUFFER,t.f);gl.readPixels(0,0,W,HT,gl.RGBA,gl.FLOAT,d);return d};
// uniforms starting with "i" are integers, "m" is a 3x3 matrix
function use(p,textures,uni){
  gl.useProgram(p);let unit=0;
  for(const n in textures){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,textures[n].t);gl.uniform1i(gl.getUniformLocation(p,n),unit++)}
  gl.activeTexture(gl.TEXTURE0);
  for(const n in uni){const l=gl.getUniformLocation(p,n),v=[].concat(uni[n]);
    if(n==='m')gl.uniformMatrix3fv(l,false,uni[n]);else gl['uniform'+v.length+(n[0]==='i'?'i':'f')](l,...v)}
}
function run(p,out,textures,uni){use(p,textures,uni);gl.bindFramebuffer(gl.FRAMEBUFFER,out.f);gl.viewport(0,0,W,HT);gl.drawArrays(gl.TRIANGLES,0,3)}

// cloud-in-cell: each particle is shared between its 8 nearest grid points
const pDep=prog(`in float w;void main(){o=vec4(w,0,0,0);}`,HEAD+`uniform sampler2D uX;out float w;
void main(){int i=gl_VertexID>>3,k=gl_VertexID&7;vec3 x=texelFetch(uX,at(i),0).xyz,f=fract(x);
  ivec3 q=ivec3(k&1,(k>>1)&1,k>>2);vec3 s=mix(1.-f,f,vec3(q));w=s.x*s.y*s.z;
  gl_Position=vec4((vec2(at(cell(ivec3(x)+q)))+.5)/vec2(${W},${HT})*2.-1.,0,1);gl_PointSize=1.;}`);
const pDelta=prog(`uniform sampler2D uD,uU;uniform float fg;void main(){ivec2 p=at(me());o=vec4(mix(texelFetch(uD,p,0).r,texelFetch(uU,p,0).r,fg)-1.,0,0,0);}`);
const pFft=prog(`uniform sampler2D uF;uniform int iS,iNs;uniform float dir;
void main(){int i=me(),x=(i/iS)%N,r=x%(2*iNs),j=(x/(2*iNs))*iNs+x%iNs;
  vec2 u=texelFetch(uF,at(i+(j-x)*iS),0).rg,v=texelFetch(uF,at(i+(j+N/2-x)*iS),0).rg;
  float t=dir*6.28318530718*float(r)/float(2*iNs),C=cos(t),S=sin(t);
  o=vec4(u+vec2(v.x*C-v.y*S,v.x*S+v.y*C),0,0);}`);
const pGreen=prog(`uniform sampler2D uF;
void main(){int i=me();ivec3 p=ivec3(i%N,(i/N)%N,i/(N*N));p-=N*ivec3(greaterThanEqual(p,ivec3(N/2)));
  vec3 k=vec3(p)*${2*Math.PI/N};float k2=dot(k,k);
  o=vec4(k2>0.?texelFetch(uF,at(i),0).rg*(-1./(k2*${NP}.)):vec2(0),0,0);}`);
const pKick=prog(`uniform sampler2D uX,uV,uF;uniform float kick;
float psi(ivec3 p){return texelFetch(uF,at(cell(p)),0).r;}
void main(){ivec2 m=ivec2(gl_FragCoord.xy);vec3 x=texelFetch(uX,m,0).xyz,f=fract(x),g=vec3(0);
  for(int k=0;k<8;k++){ivec3 q=ivec3(k&1,(k>>1)&1,k>>2),n=ivec3(x)+q;vec3 s=mix(1.-f,f,vec3(q));
    g+=s.x*s.y*s.z*.5*vec3(psi(n+ivec3(1,0,0))-psi(n-ivec3(1,0,0)),psi(n+ivec3(0,1,0))-psi(n-ivec3(0,1,0)),psi(n+ivec3(0,0,1))-psi(n-ivec3(0,0,1)));}
  o=vec4(texelFetch(uV,m,0).xyz-kick*g,0);}`);
const pDrift=prog(`uniform sampler2D uX,uV;uniform float drift;
void main(){ivec2 m=ivec2(gl_FragCoord.xy);o=vec4(mod(texelFetch(uX,m,0).xyz+drift*texelFetch(uV,m,0).xyz,${N}.),0);}`);
// Fill in between particles (the dark matter "sheet"), then add them up along the line of sight.
const SUB=N<128?2:1;
const pCloud=prog(`in vec4 c;void main(){vec2 k=max(1.-abs(gl_FragCoord.xy-c.xy)/c.z,0.);o=vec4(k.x*k.y*c.w,0,0,0);}`,HEAD+`uniform sampler2D uX;uniform mat3 m;uniform vec2 size;uniform vec3 centre,hw;uniform float B,weight,radius;out vec4 c;
void main(){int i=gl_VertexID/${SUB*SUB*SUB},k=gl_VertexID%${SUB*SUB*SUB};
  ivec3 p=ivec3(i%N,(i/N)%N,i/(N*N));uvec3 h=uvec3(gl_VertexID)*uvec3(2654435761u,3266489917u,668265263u);h^=h>>15u;h*=2246822519u;h^=h>>13u;
  vec3 rnd=vec3(h>>8u)/16777216.,t=(vec3(k%${SUB},(k/${SUB})%${SUB},k/${SUB*SUB})+rnd)/${SUB}.,A=texelFetch(uX,at(i),0).xyz,x=A;
  for(int j=1;j<8;j++){ivec3 q=ivec3(j&1,(j>>1)&1,j>>2);vec3 s=mix(1.-t,t,vec3(q));
    x+=s.x*s.y*s.z*(mod(texelFetch(uX,at(cell(p+q)),0).xyz-A+${N/2}.,${N}.)-${N/2}.);}
  vec3 d=fract(x/${N}.-centre+.5)-.5;if(length(d)>.5){gl_Position=vec4(2,2,0,1);c=vec4(0);return;}
  gl_Position=vec4(2,2,0,1);gl_PointSize=1.;c=vec4(0);
  if(any(greaterThan(abs(d),hw)))return;
  vec2 s=.5*size+(m*d).xy*B;c=vec4(s,radius,weight);
  gl_Position=vec4(s/size*2.-1.,0,1);gl_PointSize=2.*radius;}`);
const pGasCloud=prog(`in vec3 c;void main(){vec2 k=max(1.-abs(gl_FragCoord.xy-c.xy)/c.z,0.);o=vec4(0);o.rg=k.x*k.y*gwt*vec2(1,heat);}`.replace('in vec3 c;','in vec3 c;in float gwt,heat;'),HEAD+`uniform sampler2D uU,uW;uniform mat3 m;uniform vec2 size;uniform float B,weight,radius;out vec3 c;out float gwt,heat;
void main(){int i=gl_VertexID>>3,k=gl_VertexID&7;uvec3 h=uvec3(gl_VertexID)*uvec3(2654435761u,3266489917u,668265263u);h^=h>>15u;h*=2246822519u;h^=h>>13u;
  vec3 x=vec3(i%N,(i/N)%N,i/(N*N))+(vec3(k&1,(k>>1)&1,k>>2)+vec3(h>>8u)/16777216.)*.5,f=fract(x);ivec3 p=ivec3(x);vec4 u=vec4(0),w=vec4(0);
  for(int j=0;j<8;j++){ivec3 q=ivec3(j&1,(j>>1)&1,j>>2);vec3 s=mix(1.-f,f,vec3(q));ivec2 t=at(cell(p+q));u+=s.x*s.y*s.z*texelFetch(uU,t,0);w+=s.x*s.y*s.z*texelFetch(uW,t,0);}
  vec3 d=x/float(N)-.5;gl_Position=vec4(2,2,0,1);gl_PointSize=1.;c=vec3(0);gwt=heat=0.;if(length(d)>.5)return;
  float T=max(w.x-.5*dot(u.yzw,u.yzw)/u.x,0.)/1.5/u.x;heat=clamp(log(max(T,1e-2)/1e-2)/6.9,0.,1.);
  vec2 sp=.5*size+(m*d).xy*B;c=vec3(sp,radius);gwt=weight*u.x;gl_Position=vec4(sp/size*2.-1.,0,1);gl_PointSize=2.*radius;}`);
// same colours as the 2D page
const pPaint=prog(`uniform sampler2D uA;
void main(){vec2 A=texelFetch(uA,ivec2(gl_FragCoord.xy),0).rg;float d=pow(A.r,1.8),t=clamp((log(d+.08)/2.3025851+.95)*2.6,0.,4.999);int j=int(t);
  vec3 R[6]=vec3[6](vec3(6,2,18),vec3(42,18,82),vec3(98,46,132),vec3(168,78,142),vec3(242,148,82),vec3(255,236,188));
  o=vec4(mix(mix(R[j],R[j+1],fract(t)),vec3(120,210,255),.7*(A.r>0.?A.g/A.r:0.)*smoothstep(.1,1.,d))/255.,1);}`);
const FB=.157,T0=1e-4;
const PRIM=`uniform sampler2D uU,uW;
void prim(int i,out vec4 q,out float p){vec4 u=texelFetch(uU,at(i),0),w=texelFetch(uW,at(i),0);
  float r=max(u.x,.02),th=w.x-.5*dot(u.yzw,u.yzw)/r;
  p=th>.02*w.x?th/1.5:w.y/r*pow(r,1.6666667);p=max(p,r*1e-6);q=vec4(r,u.yzw/r);}
layout(location=0) out vec4 oU;layout(location=1) out vec4 oW;
`;
const pSweep=prog(PRIM+`uniform int iAx;uniform float lam;
vec4 Q[5];float P[5];
vec4 mm(vec4 a,vec4 b){return .5*(sign(a)+sign(b))*min(abs(a),abs(b));}
float mm(float a,float b){return .5*(sign(a)+sign(b))*min(abs(a),abs(b));}
void flux(int k,out vec4 F,out vec2 G){
  vec4 ql=Q[k]+.5*mm(Q[k]-Q[k-1],Q[k+1]-Q[k]),qr=Q[k+1]-.5*mm(Q[k+1]-Q[k],Q[k+2]-Q[k+1]);
  float pl=P[k]+.5*mm(P[k]-P[k-1],P[k+1]-P[k]),pr=P[k+1]-.5*mm(P[k+1]-P[k],P[k+2]-P[k+1]);
  float ul=ql[1+iAx],ur=qr[1+iAx],cl=sqrt(1.6666667*pl/ql.x),cr=sqrt(1.6666667*pr/qr.x);
  float a=min(min(ul-cl,ur-cr),0.),b=max(max(ul+cl,ur+cr),0.);
  vec4 Ul=vec4(ql.x,ql.x*ql.yzw),Ur=vec4(qr.x,qr.x*qr.yzw),Fl=Ul*ul,Fr=Ur*ur;Fl[1+iAx]+=pl;Fr[1+iAx]+=pr;
  float El=1.5*pl+.5*ql.x*dot(ql.yzw,ql.yzw),Er=1.5*pr+.5*qr.x*dot(qr.yzw,qr.yzw);
  float d=max(b-a,1e-9);F=(b*Fl-a*Fr+a*b*(Ur-Ul))/d;
  G.x=(b*(El+pl)*ul-a*(Er+pr)*ur+a*b*(Er-El))/d;
  G.y=F.x*(F.x>0.?pl/pow(ql.x,1.6666667):pr/pow(qr.x,1.6666667));}
void main(){int i=me(),st=iAx==0?1:iAx==1?N:N*N,x=(i/st)%N;
  for(int k=0;k<5;k++)prim(i+((x+k-2+N)%N-x)*st,Q[k],P[k]);
  vec4 Fa,Fb;vec2 Ga,Gb;flux(1,Fa,Ga);flux(2,Fb,Gb);
  vec4 u=texelFetch(uU,at(i),0)-lam*(Fb-Fa);u.x=max(u.x,.02);
  oU=u;oW=vec4(texelFetch(uW,at(i),0).xy-lam*(Gb-Ga),0,0);}`);
// gravity on the gas, then keep energy and entropy consistent
const pGrav=prog(PRIM+`uniform sampler2D uF;uniform float kick,toK,cool;
float psi(ivec3 p){return texelFetch(uF,at(cell(p)),0).r;}
void main(){int i=me();ivec3 n=ivec3(i%N,(i/N)%N,i/(N*N));vec4 q;float p;prim(i,q,p);
  vec3 g=.5*vec3(psi(n+ivec3(1,0,0))-psi(n-ivec3(1,0,0)),psi(n+ivec3(0,1,0))-psi(n-ivec3(0,1,0)),psi(n+ivec3(0,0,1))-psi(n-ivec3(0,0,1)));
  vec3 v=q.yzw-kick*g;
  // radiative cooling of hydrogen + helium (approximate fit, units 1e-23 erg cm^3/s); none below 1e4 K
  float T=toK*p/q.x;if(T>1e4){float l=log(T)/2.3025851,L23=1.7e-4*sqrt(T)+10.*exp(-pow(l-4.3,2.)/.08)+7.*exp(-pow(l-5.,2.)/.1);
    p*=max(1e4/T,1./(1.+cool*q.x*L23/T));}
  oU=vec4(q.x,q.x*v);oW=vec4(1.5*p+.5*q.x*dot(v,v),p*pow(q.x,-.6666667),0,0);}`);
const gasTex=()=>{const f=gl.createFramebuffer(),t=[0,1].map(i=>{const x=tex();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,x.t,0);return x});
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);return {f,U:t[0],W:t[1]}};
const gas={r:gasTex(),w:gasTex()};
function gasRun(p,uni,more){run(p,gas.w,Object.assign({uU:gas.r.U,uW:gas.r.W},more),uni);swap(gas)}
const X=pair(),V=pair(),F=pair(),dens=tex();if(!BLEND32){gl.deleteTexture(dens.t);dens.t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,dens.t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,W,HT);for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,dens.f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,dens.t,0);}
let a=AI,step=0;

function deposit(){
  gl.bindFramebuffer(gl.FRAMEBUFFER,dens.f);gl.viewport(0,0,W,HT);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  use(pDep,{uX:X.r},{});gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.drawArrays(gl.POINTS,0,NP*8);gl.disable(gl.BLEND);
}
function fft(dir){
  for(const s of [1,N,N*N])for(let ns=1;ns<N;ns*=2){run(pFft,F.w,{uF:F.r},{iS:s,iNs:ns,dir});swap(F)}
}
function poisson(){fft(-1);run(pGreen,F.w,{uF:F.r},{});swap(F);fft(1)}
function force(){deposit();run(pDelta,F.r,{uD:dens,uU:gas.r.U},{fg:L.fg});poisson()}
function kick(at_,da){run(pKick,V.w,{uX:X.r,uV:V.r,uF:F.r},{kick:1.5*OM*da/(at_*at_*E(at_))});swap(V)}
function advance(){
  const a1=a*Math.exp(DL),da=a1-a,am=a+da/2;
  kick(a+da/4,da/2);
  run(pDrift,X.w,{uX:X.r,uV:V.r},{drift:da/(am*am*am*E(am))});swap(X);
  force();kick(a+3*da/4,da/2);
  a=a1;step++;
}

// Start: particles on a lattice, pushed along -grad(psi) with the matching velocity (Zel'dovich).
function start(delta){
  a=AI;step=0;
  put(F.r,delta);poisson();
  const psi=get(F.r),x=new Float32Array(NP*4),v=new Float32Array(NP*4);
  const f=(Math.log(D(AI*1.001))-Math.log(D(AI/1.001)))/(2*Math.log(1.001)),vf=AI*AI*E(AI)*f;
  for(let z=0,i=0;z<N;z++)for(let y=0;y<N;y++)for(let q=0;q<N;q++,i++){
    const p=[q,y,z],s=[1,N,N*N];
    for(let d=0;d<3;d++){const up=i+(p[d]===N-1?-(N-1):1)*s[d],dn=i+(p[d]===0?N-1:-1)*s[d],xi=-.5*(psi[4*up]-psi[4*dn]);
      x[4*i+d]=(p[d]+xi+N)%N;v[4*i+d]=vf*xi}
  }
  put(X.r,x);put(V.r,v);deposit();
  const rho=get(dens),U=new Float32Array(NP*4),Wd=new Float32Array(NP*4);
  for(let z=0,i=0;z<N;z++)for(let y=0;y<N;y++)for(let q=0;q<N;q++,i++){
    const r=Math.max(.05,rho[4*i]),p=[q,y,z],s=[1,N,N*N];let v2=0;U[4*i]=r;
    for(let d=0;d<3;d++){const up=i+(p[d]===N-1?-(N-1):1)*s[d],dn=i+(p[d]===0?N-1:-1)*s[d],u=-.5*vf*(psi[4*up]-psi[4*dn]);U[4*i+1+d]=r*u;v2+=u*u}
    const P=r*T0*.6;Wd[4*i]=1.5*P+.5*r*v2;Wd[4*i+1]=P*Math.pow(r,-2/3)}
  put(gas.r.U,U);put(gas.r.W,Wd);force();
}
function init(B,seed){
  let s=(seed>>>0)||1;
  const rnd=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296};
  const d=new Float32Array(NP*4);
  for(let i=0;i<NP;i++)d[4*i]=Math.sqrt(-2*Math.log(rnd()+1e-12))*Math.cos(2*Math.PI*rnd());
  put(F.r,d);fft(-1);
  const k=get(F.r);
  for(let i=0;i<NP;i++){const w=n=>n<N/2?n:n-N,k2=w(i%N)**2+w((i/N|0)%N)**2+w(i/(N*N)|0)**2,m=k2?Math.pow(k2,-.5)*Math.exp(-k2/1600):0;k[4*i]*=m;k[4*i+1]*=m}
  put(F.r,k);fft(1);
  const r=get(F.r);let v=0;for(let i=0;i<NP;i++)v+=r[4*i]**2;
  const norm=.0707/Math.sqrt(v/NP);for(let i=0;i<NP;i++){r[4*i]*=norm;r[4*i+1]=0}
  const G=128,n=G*G;let mean=0,sd=0;for(const v of B)mean+=v/n;for(const v of B)sd+=(v-mean)**2/n;sd=Math.sqrt(sd)||1;
  for(let z=0,i=0;z<N;z++){const w=.09*Math.exp(-(((z-N/2)/(.22*N))**2));
    for(let y=0;y<N;y++)for(let x=0;x<N;x++,i++)r[4*i]=.45*r[4*i]+w*Math.max(-2,Math.min(3,(B[(y*G/N|0)*G+(x*G/N|0)]-mean)/sd))}
  start(r);acc_=null;job=null;
}
let acc_=null,key='';
function* fftJobs(dir){for(const st of [1,N,N*N])for(let ns=1;ns<N;ns*=2){run(pFft,F.w,{uF:F.r},{iS:st,iNs:ns,dir});swap(F);yield}}
function* stepJobs(){
  const grown=a*Math.exp(DL),da=grown-a,am=a+da/2;
  kick(a+da/4,da/2);yield;
  const dt=da/(am*am*am*E(am));run(pDrift,X.w,{uX:X.r,uV:V.r},{drift:dt});swap(X);yield;
  for(let k=0;k<3;k++){gasRun(pSweep,{iAx:step&1?2-k:k,lam:dt});yield}
  deposit();yield;run(pDelta,F.r,{uD:dens,uU:gas.r.U},{fg:L.fg});
  yield* fftJobs(-1);run(pGreen,F.w,{uF:F.r},{});swap(F);yield;yield* fftJobs(1);
  // kelvin per code temperature, and this step's cooling strength (cell size in Mpc is the assigned one)
  const cell=L.size/N,toK=71.5*(67.4*cell/am)**2,dts=da/am/(2.18e-18*E(am)),cool=dts*(1.9e-7/am**3)*1e-23/4.1e-16;
  gasRun(pGrav,{kick:1.5*OM*da/(am*am*E(am)),toK,cool},{uF:F.r});yield;
  kick(a+3*da/4,da/2);a=Math.min(grown,100);step++;
}
let job=null,J=6,last=0,owed=0;
function render(yaw,pitch,zoom){
  const now=performance.now();J=now-last>24?Math.max(1,J-1):Math.min(128,J+1);last=now;
  // Speed sets the work wanted per frame; J keeps the page responsive
  owed=L.paused?0:Math.min(J,4*L.speed);
  for(let n=0;n<owed;n++){if(!job)job=stepJobs();if(job.next().done){job=null;break}}
  if(!acc_||acc_.w!==c.width||acc_.h!==c.height){
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,c.width,c.height);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
    const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
    acc_={t,f,w:c.width,h:c.height};key='';
  }
  const k=[step,yaw,pitch,zoom,L.dm].join();
  if(k!==key){key=k;
    const sub3=L.dm?SUB**3:8,B=.85*Math.min(c.width,c.height)*zoom,perPixel=NP*sub3/zoom/(B*B),radius=Math.min(32,Math.max(1.5,1.8/Math.sqrt(perPixel)));
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),h=.5;
    gl.bindFramebuffer(gl.FRAMEBUFFER,acc_.f);gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    const view={m:[cy,sy*sp,-sy*cp,0,cp,sp,sy,-cy*sp,cy*cp],size:[c.width,c.height],B,weight:1/(perPixel*radius*radius),radius};
    if(L.dm)use(pCloud,{uX:X.r},{...view,centre:[.5,.5,.5],hw:[h,h,h]});else use(pGasCloud,{uU:gas.r.U,uW:gas.r.W},view);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.drawArrays(gl.POINTS,0,NP*sub3);gl.disable(gl.BLEND);
  }
  use(pPaint,{uA:acc_},{});gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,c.width,c.height);gl.drawArrays(gl.TRIANGLES,0,3);
  return `step ${step}, universe size ${a.toPrecision(2)}`;
}
return {init,render};
}
