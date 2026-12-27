"use strict";
// Lasso selection and sphere control.
// Fixed-size circle lasso: knots are read from the picked circle, then a 3D web is built inside a ball.
const L={on:false,solid:false,pick:null,yaw:0,pitch:0,z:1,speed:1,paused:false,dm:false,fg:FB};
{
const sims={},G=128,sh=(t,src)=>{const o=gl.createShader(t);gl.shaderSource(o,src);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));return o};
const link=(v,f)=>{const P=gl.createProgram();gl.attachShader(P,sh(gl.VERTEX_SHADER,'#version 300 es\n'+v));gl.attachShader(P,sh(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;\n'+f));gl.linkProgram(P);if(!gl.getProgramParameter(P,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(P));return P};
const copy=link(`void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}`,`uniform sampler2D u;out vec4 o;void main(){o=texture(u,gl_FragCoord.xy/${G}.);}`);
const T=gl.createTexture(),F=gl.createTexture(),fb=gl.createFramebuffer();let zs=null,made=null;
gl.bindTexture(gl.TEXTURE_2D,F);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,G,G);
gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,F,0);
const side=()=>Math.round(.17*Math.min(c.width,c.height));
L.grab=()=>{if(!L.pick)return;const n=side(),[x,y]=L.pick;L.pick=null;
  const x0=Math.max(0,Math.min(c.width-n,Math.round(x-n/2))),y0=Math.max(0,Math.min(c.height-n,Math.round(y-n/2)));
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T);
  gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGB,x0,c.height-y0-n,n,n,0);
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,G,G);gl.useProgram(copy);gl.drawArrays(gl.TRIANGLES,0,3);
  const px=new Float32Array(G*G*4);gl.readPixels(0,0,G,G,gl.RGBA,gl.FLOAT,px);
  const B=new Float32Array(G*G);
  for(let y=0;y<G;y++)for(let x=0;x<G;x++){let t=0;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const k=4*(Math.min(G-1,Math.max(0,y+j))*G+Math.min(G-1,Math.max(0,x+i)));t+=.3*px[k]+.5*px[k+1]+.2*px[k+2]}B[y*G+x]=t/25}
    L.size=L.solid?L.size*n/(.85*Math.min(c.width,c.height)*L.z):100*n/Math.min(c.width,c.height)/zoom;
  L.level=L.solid?L.level+1:1;L.on=false;$('back').hidden=false;made=[B,x0*7919+y0*104729];L.restart();
  L.yaw=L.pitch=0;L.z=1;L.solid=true;$('box').hidden=true;$('note').hidden=false;$('lasso').textContent='Lasso: off';};
L.restart=()=>{const N=L.hi?128:64;zs=sims[N]||=zoomSim(N);zs.init(...made)};
L.render=()=>{const t=zs.render(L.yaw,L.pitch,L.z);
  const w=L.size>=1?L.size.toPrecision(2)+' Mpc':(L.size*1000).toPrecision(2)+' kpc';
  $('note').textContent=`Lasso level ${L.level}, ${w} across. ${t}${L.paused?' (paused)':''}. 3D detail is invented from your circle. Drag to rotate, scroll to zoom.`;};
L.move=e=>{const n=side()*innerWidth/c.width,b=$('box');b.hidden=!L.on;
  b.style.width=b.style.height=n+'px';b.style.left=Math.max(0,Math.min(innerWidth-n,e.clientX-n/2))-2+'px';b.style.top=Math.max(0,Math.min(innerHeight-n,e.clientY-n/2))-2+'px';};
$('lasso').onclick=()=>{L.on=!L.on;$('box').hidden=true;$('lasso').textContent='Lasso: '+(L.on?'on':'off');};
}
