"use strict";
// 2D web: gas, gravity, dark matter and drawing shaders.
// Gas sweep: MUSCL-Hancock + HLL, same as sweep() in universe.c. State = (rho, mx, my).
const pSweep=prog(`uniform sampler2D uS;uniform ivec2 iDir;uniform float lam,cs;
const float FL=${FLOOR};ivec2 P;
float c2(float r){return cs*cs*pow(min(r,100.),.6667);}
vec3 q(int k){vec4 s=texelFetch(uS,(P+k*iDir)&ivec2(${NX-1},${NY-1}),0);
  vec2 m=iDir.x==1?s.gb:s.bg;return vec3(s.r,m/s.r);}
vec3 mm(vec3 a,vec3 b){return mix(vec3(0),mix(b,a,lessThan(abs(a),abs(b))),greaterThan(a*b,vec3(0)));}
void rec(vec3 l,vec3 m,vec3 h,out vec3 lo,out vec3 hi){
  vec3 d=mm(m-l,h-m);
  vec3 e=vec3(m.y*d.x+m.x*d.y, m.y*d.y+c2(m.x)*d.x/m.x, m.y*d.z);
  vec3 mid=m-.5*lam*e;lo=mid-.5*d;hi=mid+.5*d;
  lo.x=max(lo.x,FL);hi.x=max(hi.x,FL);}
vec3 flux(vec3 L,vec3 R){
  float cl=c2(L.x),cr=c2(R.x),c=sqrt(max(cl,cr)),sl=min(min(L.y,R.y)-c,0.),sr=max(max(L.y,R.y)+c,0.);
  vec3 ql=vec3(L.x,L.x*L.y,L.x*L.z),qr=vec3(R.x,R.x*R.y,R.x*R.z);
  vec3 fl=vec3(ql.y,ql.y*L.y+.6*cl*L.x,ql.z*L.y),fr=vec3(qr.y,qr.y*R.y+.6*cr*R.x,qr.z*R.y);
  return (sr*fl-sl*fr+sl*sr*(qr-ql))/(sr-sl);}
void main(){P=ivec2(gl_FragCoord.xy);
  vec3 a=q(-2),b=q(-1),m=q(0),d=q(1),e=q(2);
  vec3 lol,hil,lom,him,loh,hih;
  rec(a,b,m,lol,hil);rec(b,m,d,lom,him);rec(m,d,e,loh,hih);
  vec3 df=flux(him,loh)-flux(hil,lom);
  vec3 u=vec3(m.x,m.x*m.y,m.x*m.z)-lam*df;u.x=max(u.x,FL);
  o=vec4(u.x,iDir.x==1?u.yz:u.zy,0);}`);

// Gravity: Stockham FFT, one butterfly pass at a time.
const pSrc=prog(`uniform sampler2D uS,uD;uniform float a,fb,late;
float fold(sampler2D t,ivec2 p,ivec2 N){float d=texelFetch(t,p,0).r;
  if(p.x==0)d+=texelFetch(t,ivec2(N.x,p.y),0).r;if(p.y==0)d+=texelFetch(t,ivec2(p.x,N.y),0).r;
  if(p.x==0&&p.y==0)d+=texelFetch(t,N,0).r;return d;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=vec4((fb*(texelFetch(uS,p,0).r-1.)+(1.-fb)*late*(fold(uD,p,ivec2(${NX},${NY}))-1.))/a,0,0,0);}`);
const pFft=prog(`uniform sampler2D uF;uniform ivec2 iAxis;uniform int iNs,iN;uniform float dir;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
  int i=iAxis.x==1?p.x:p.y,r=i%(2*iNs),i0=(i/(2*iNs))*iNs+i%iNs;
  ivec2 rest=p*(1-iAxis);
  vec2 u=texelFetch(uF,rest+i0*iAxis,0).rg,v=texelFetch(uF,rest+(i0+iN/2)*iAxis,0).rg;
  float t=dir*6.2831853*float(r)/float(2*iNs),C=cos(t),S=sin(t);
  o=vec4(u+vec2(v.x*C-v.y*S,v.x*S+v.y*C),0,0);}`);
const WAVE=`uniform sampler2D uF;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
  float x=float(p.x<${NX/2}?p.x:p.x-${NX}),y=2.*float(p.y<${NY/2}?p.y:p.y-${NY}),k2=x*x+y*y;
  vec2 v=texelFetch(uF,p,0).rg;`;
const pGreen=prog(WAVE+`o=vec4(k2>0.?v*(-1./(k2*39.4784176*${NN}.)):vec2(0),0,0);}`);
const pFilter=prog(WAVE+`o=vec4(k2>0.?v*pow(k2,-.15)*exp(-k2/${(190*NX/512)**2}.):vec2(0),0,0);}`);

const pKick=prog(`uniform sampler2D uS,uF;uniform float k,drag;
void main(){ivec2 p=ivec2(gl_FragCoord.xy),M=ivec2(${NX-1},${NY-1});
  vec4 s=texelFetch(uS,p,0);
  vec2 g=${NX/2}.*vec2(texelFetch(uF,(p+ivec2(1,0))&M,0).r-texelFetch(uF,(p-ivec2(1,0))&M,0).r,
                       texelFetch(uF,(p+ivec2(0,1))&M,0).r-texelFetch(uF,(p-ivec2(0,1))&M,0).r);
  o=vec4(s.r,(s.gb-k*s.r*g)/(1.+drag),0);}`);
const pMove=prog(`uniform sampler2D uS,uT;uniform float lam;
vec2 v(ivec2 p){vec4 s=texelFetch(uS,p&ivec2(${NX-1},${NY-1}),0);return s.gb/s.r*lam;}
void main(){vec2 t=texelFetch(uT,ivec2(gl_FragCoord.xy),0).rg,f=fract(t);ivec2 p=ivec2(t);
  t+=mix(mix(v(p),v(p+ivec2(1,0)),f.x),mix(v(p+ivec2(0,1)),v(p+ivec2(1,1)),f.x),f.y);
  o=vec4(mod(t,vec2(${NX},${NY})),0,0);}`);
const pDm=prog(`uniform sampler2D uP,uF;uniform float k,drag,lam;
const ivec2 M=ivec2(${NX-1},${NY-1});
float f(ivec2 p){return texelFetch(uF,p&M,0).r;}
vec2 g(ivec2 p){return ${NX/2}.*vec2(f(p+ivec2(1,0))-f(p-ivec2(1,0)),f(p+ivec2(0,1))-f(p-ivec2(0,1)));}
void main(){vec4 q=texelFetch(uP,ivec2(gl_FragCoord.xy),0);vec2 w=fract(q.xy);ivec2 p=ivec2(q.xy);
  vec2 G=mix(mix(g(p),g(p+ivec2(1,0)),w.x),mix(g(p+ivec2(0,1)),g(p+ivec2(1,1)),w.x),w.y);
  vec2 v=(q.zw-k*G)/(1.+drag);
  o=vec4(mod(q.xy+v*lam,vec2(${NX},${NY})),v);}`);
const pScale=prog(`uniform sampler2D uS;uniform float fix;
void main(){o=texelFetch(uS,ivec2(gl_FragCoord.xy),0)*fix;}`);
// Reductions: red = largest speed, green = mean density.
const pStat=prog(`uniform sampler2D uS,uP;uniform float cs;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 s=texelFetch(uS,p,0),q=texelFetch(uP,p,0);
  o=vec4(max(max(abs(s.g),abs(s.b))/s.r+cs*pow(min(s.r,100.),.3333),max(abs(q.z),abs(q.w))),s.r,0,0);}`);
const pDown=prog(`uniform sampler2D uS;uniform ivec2 iF;
void main(){ivec2 b=ivec2(gl_FragCoord.xy)*iF;vec2 r=vec2(0);
  for(int y=0;y<iF.y;y++)for(int x=0;x<iF.x;x++){vec2 v=texelFetch(uS,b+ivec2(x,y),0).rg;r=vec2(max(r.x,v.x),r.y+v.y);}
  o=vec4(r.x,r.y/float(iF.x*iF.y),0,0);}`);

// Tracers -> detail picture: each one is spread over 4 pixels, as in gas_draw().
const pDep=prog(`in vec3 c;void main(){vec2 k=max(1.-abs(gl_FragCoord.xy-c.xy),0.);o=vec4(k.x*k.y*c.z,0,0,0);}`,HEAD+`uniform sampler2D uT;uniform float mul,weight;uniform int iW;uniform ivec2 iGrid;out vec3 c;
void main(){vec2 p=texelFetch(uT,ivec2(gl_VertexID%iW,gl_VertexID/iW),0).rg*mul+.5;
  c=vec3(p,weight);gl_Position=vec4(p/vec2(iGrid+1)*2.-1.,0,1);gl_PointSize=2.;}`);
// Tracer lattice drawn as a stretched sheet: brightness = how much it has been squeezed.
const pMesh=prog(`in vec2 L;in float d;uniform float K;
void main(){vec2 x=dFdx(L),y=dFdy(L);o=vec4(d>=0.?d:min(abs(x.x*y.y-x.y*y.x)*K,200.),0,0,0);}`,HEAD+`uniform sampler2D uT,uO;uniform float f,sc;uniform vec2 size,centre;uniform ivec2 iT,iFrom,iSpan;uniform int iStep,iSub;uniform float area;out vec2 L;out float d;
const vec2 N=vec2(${NX},${NY});
vec2 pos(ivec2 k){k&=iT-1;vec2 a=texelFetch(uO,k,0).rg;return mod(a+(mod(texelFetch(uT,k,0).rg-a+.5*N,N)-.5*N)*f,N);}
vec4 cr(float t){float u=t*t,v=u*t;return .5*vec4(-v+2.*u-t,3.*v-5.*u+2.,-3.*v+4.*u+t,v-u);}
vec4 dcr(float t){float u=t*t;return .5*vec4(-3.*u+4.*t-1.,9.*u-10.*t,-9.*u+8.*t+1.,3.*u-2.*t);}
vec2 rel(vec2 x,vec2 y){return mod(x-y+.5*N,N)-.5*N;}
void main(){int n=6*iSub*iSub,q=gl_VertexID/n,k=gl_VertexID%n,c=k%6,e=k/6;
  ivec2 r=ivec2(c==1||c==4||c==5?1:0,c==2||c==3||c==5?1:0),a=iFrom+ivec2(q%iSpan.x,q/iSpan.x)*iStep;
  vec2 A=pos(a),P=vec2(0);
  if(iSub==1){P=rel(pos(a+r*iStep),A);L=vec2(r);d=-1.;}
  else{ // curved sheet: Catmull-Rom through the tracers, density from its slope
    vec2 t=vec2(ivec2(e%iSub,e/iSub)+r)/float(iSub),U=vec2(0),V=vec2(0);
    vec4 wu=cr(t.x),wv=cr(t.y),du=dcr(t.x),dv=dcr(t.y);
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){
      vec2 m=rel(pos(a+ivec2(i-1,j-1)),A);
      P+=wu[i]*wv[j]*m;U+=du[i]*wv[j]*m;V+=wu[i]*dv[j]*m;}
    L=t;d=area/max(abs(U.x*V.y-U.y*V.x),area/60.);
  }
  vec2 p=(rel(A,centre*N)+P)/sc;
  gl_Position=vec4(p.x*2./size.x,-p.y*2./size.y,0,1);}`);
const pDep4=prog(`in float w;void main(){o=vec4(w,0,0,0);}`,HEAD+`uniform sampler2D uT;uniform float mul,weight;uniform int iW;uniform ivec2 iGrid;out float w;
void main(){int i=gl_VertexID>>2;ivec2 q=ivec2(gl_VertexID&1,(gl_VertexID>>1)&1);
  vec2 p=texelFetch(uT,ivec2(i%iW,i/iW),0).rg*mul,f=fract(p),s=mix(1.-f,f,vec2(q));
  w=s.x*s.y*weight;ivec2 x=(ivec2(p)+q)&(iGrid-1);
  gl_Position=vec4((vec2(x)+.5)/vec2(iGrid)*2.-1.,0,1);gl_PointSize=1.;}`);
const pShow=prog(`uniform sampler2D uD;uniform vec2 size,centre;uniform float zoom,grow,heat,fog;uniform int iDark,iDirect;uniform float off,sharp;
float fold(sampler2D t,ivec2 p,ivec2 N){float d=texelFetch(t,p,0).r;
  if(p.x==0)d+=texelFetch(t,ivec2(N.x,p.y),0).r;if(p.y==0)d+=texelFetch(t,ivec2(p.x,N.y),0).r;
  if(p.x==0&&p.y==0)d+=texelFetch(t,N,0).r;return d;}
float den(ivec2 p){return fold(uD,p&ivec2(${HX-1},${HY-1}),ivec2(${HX},${HY}));}
vec3 colour(float d){
  float n=floor(min(d*32.,1023.));
  float t=clamp((log(n/32.+.08)/2.3025851+.95)*2.6,0.,4.999);int j=int(t);
  vec3 R[6]=vec3[6](vec3(6,2,18),vec3(42,18,82),vec3(98,46,132),vec3(168,78,142),vec3(242,148,82),vec3(255,236,188));
  return mix(mix(R[j],R[j+1],fract(t)),vec3(255.,130.+125.*heat,40.+215.*heat*heat),heat)/255.;}
void main(){
  vec2 h=.5*size,q=vec2(gl_FragCoord.x-.5,size.y-gl_FragCoord.y-.5)-h;
  float d=length(q),rad=1.1*length(h)*grow;
  if(d>=rad){o=vec4(0,0,0,1);return;}
  float sc=min(${NX}./size.x,${NY}./size.y)/(grow*zoom);
  vec2 g=centre*vec2(${HX},${HY})+q*sc*${D}.,f=fract(g);ivec2 p=ivec2(floor(g));
  float v=0.;if(iDirect==1){ivec2 P=ivec2(gl_FragCoord.xy);int e=int(off);v=texelFetch(uD,P,0).r;
    float b=.25*(texelFetch(uD,P+ivec2(e,0),0).r+texelFetch(uD,P-ivec2(e,0),0).r+texelFetch(uD,P+ivec2(0,e),0).r+texelFetch(uD,P-ivec2(0,e),0).r);
    v=max(v+sharp*(v-b),.4*v);}
  vec3 col=iDirect==1?colour(v):colour(mix(mix(den(p),den(p+ivec2(1,0)),f.x),mix(den(p+ivec2(0,1)),den(p+ivec2(1,1)),f.x),f.y));
  if(iDark==1)col=col.bgr;
  col=mix(col,mix(vec3(1.,.42,.12),vec3(1.,.95,.85),heat),fog);
  o=vec4(col*min((rad-d)/(.08*rad+1.),1.),1);}`);
