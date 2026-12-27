"use strict";
// Camera, pointer input and buttons.
let cx=.5,cy=.5,zoom=1,paused=false,drag=null,frames=0,steps=0,since=performance.now(),dead=false;
const size=()=>{const k=Math.min(devicePixelRatio,Math.min(2560,MAXT)/Math.max(innerWidth,innerHeight));c.width=Math.round(innerWidth*k);c.height=Math.round(innerHeight*k)};
onresize=size;size();
const cells=()=>Math.min(NX/c.width,NY/c.height)/zoom;
const at=e=>[(e.clientX/innerWidth-.5)*c.width,(e.clientY/innerHeight-.5)*c.height];
const wrap=v=>(v%1+1)%1;
c.onpointerdown=e=>{if(L.on){L.pick=at(e).map((v,i)=>v+(i?c.height:c.width)/2);return}drag=at(e);c.setPointerCapture(e.pointerId)};
c.onpointerup=c.onpointercancel=()=>drag=null;
c.onpointermove=e=>{L.move(e);if(!drag)return;const p=at(e),s=cells();if(L.solid){L.yaw+=(p[0]-drag[0])*.005;L.pitch+=(p[1]-drag[1])*.005;drag=p;return}cx=wrap(cx-(p[0]-drag[0])*s/NX);cy=wrap(cy-(p[1]-drag[1])*s/NY);drag=p};
c.addEventListener('wheel',e=>{e.preventDefault();if(L.solid){L.z=Math.min(6,Math.max(.5,L.z*Math.exp(-e.deltaY*.0015)));return}const p=at(e),s=cells();zoom=Math.min(12<<SZ,Math.max(1,zoom*Math.exp(-e.deltaY*.0015)));
  const d=s-cells();cx=wrap(cx+p[0]*d/NX);cy=wrap(cy+p[1]*d/NY)},{passive:false});
const leave=()=>{L.solid=L.on=false;$('back').hidden=$('note').hidden=$('box').hidden=true;$('lasso').textContent='Lasso: off';};
$('bang').onclick=()=>{leave();L.stale=false;reset(true)};
$('back').onclick=()=>{leave();if(L.stale){L.stale=false;reset(false)}};
$('dm').onclick=()=>{dark=!dark;L.fg=dark?FB:1;$('dm').textContent='Dark matter: '+(dark?'on':'off');
  if(L.solid){L.stale=true;L.restart()}else reset(false)};
$('view').onclick=()=>{showDm=!showDm;L.dm=showDm;$('view').textContent='View: '+(showDm?'dark matter':'gas')};
$('home').onclick=()=>{if(L.solid){L.yaw=L.pitch=0;L.z=1}else{cx=cy=.5;zoom=1}};
$('pause').onclick=()=>{paused=!paused;L.paused=paused;$('pause').textContent=paused?'Resume':'Pause'};
$('q').onclick=()=>{L.hi=!L.hi;$('q').textContent='Sphere: '+(L.hi?'sharp':'smooth');if(L.solid)L.restart()};
c.addEventListener('webglcontextlost',()=>{dead=true;$('info').textContent='The graphics card reset. Reload the page.'});

$('res').value=['small','big','huge'][SZ];$('res').onchange=()=>{location.hash=$('res').value;location.reload()};
