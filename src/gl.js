"use strict";
// WebGL2 helpers.
const gl=c.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});
if(!gl)fail('WebGL2 is blocked. Allow it for this page (address bar icon) and reload.');
if(!gl.getExtension('EXT_color_buffer_float'))fail('Float textures are not available.');
// stay inside the browser's texture limit
const MAXT=gl.getParameter(gl.MAX_TEXTURE_SIZE);
if(NX>MAXT)fail(`This size needs ${NX} pixel textures, your browser allows ${MAXT}. Pick a smaller size.`);
// spare row and column for the fast deposit, only if they fit
const PAD=NX+1<=MAXT?1:0,D=2*NX+PAD<=MAXT?2:1,HX=D*NX,HY=D*NY;

const HEAD=`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
`;
const VS=HEAD+`void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
function prog(fs,vs){
  const p=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vs||VS],[gl.FRAGMENT_SHADER,HEAD+'out vec4 o;\n'+fs]]){
    const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))fail('Shader: '+gl.getShaderInfoLog(s));
    gl.attachShader(p,s);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))fail('Link: '+gl.getProgramInfoLog(p));
  return {p,loc:{}};
}
function tex(w,h,fmt){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texStorage2D(gl.TEXTURE_2D,1,fmt||gl.RGBA32F,w,h);
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
  const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)fail(`Cannot create a ${w} x ${h} buffer (browser limit ${MAXT}). Pick a smaller size.`);
  return {t,f,w,h,fmt};
}
const pair=(w,h,fmt)=>({r:tex(w,h,fmt),w:tex(w,h,fmt)});
const swap=p=>{const t=p.r;p.r=p.w;p.w=t};
const put=(t,data)=>{gl.bindTexture(gl.TEXTURE_2D,t.t);
  if(t.fmt===gl.RG32F){const e=new Float32Array(t.w*t.h*2);for(let i=0;i<t.w*t.h;i++){e[2*i]=data[4*i];e[2*i+1]=data[4*i+1]}
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,t.w,t.h,gl.RG,gl.FLOAT,e)}
  else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,t.w,t.h,gl.RGBA,gl.FLOAT,data)};
const get=t=>{const d=new Float32Array(t.w*t.h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,t.f);gl.readPixels(0,0,t.w,t.h,gl.RGBA,gl.FLOAT,d);return d};
// uniforms: names starting with "i" are integers
function use(pr,textures,uni){
  gl.useProgram(pr.p);
  const loc=n=>n in pr.loc?pr.loc[n]:(pr.loc[n]=gl.getUniformLocation(pr.p,n));
  let unit=0;
  for(const n in textures){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,textures[n].t);gl.uniform1i(loc(n),unit++)}
  gl.activeTexture(gl.TEXTURE0);
  for(const n in uni){const v=[].concat(uni[n]);gl['uniform'+v.length+(n[0]==='i'?'i':'f')](loc(n),...v)}
}
function run(pr,out,textures,uni){
  use(pr,textures,uni);
  gl.bindFramebuffer(gl.FRAMEBUFFER,out?out.f:null);
  gl.viewport(0,0,out?out.w:c.width,out?out.h:c.height);
  gl.drawArrays(gl.TRIANGLES,0,3);
}

// Privacy settings in some browsers add noise to data read back from the GPU. The physics
// needs exact values, so write a known pattern, read it back and stop early if it changed.
let altered=false;
{
  const probe=tex(64,64),sent=Float32Array.from({length:64*64*4},(_,i)=>i%251+.5);
  put(probe,sent);
  altered=get(probe).some((v,i)=>v!==sent[i]);
  if(altered)$('info').textContent=('Your browser is altering graphics data, usually because of fingerprinting protection. Open this file in Chrome or Edge, or turn that protection off and reload.');
  gl.deleteTexture(probe.t);gl.deleteFramebuffer(probe.f);
}
