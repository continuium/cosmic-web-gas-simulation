"use strict";
// Grid size and physics constants.
const $=i=>document.getElementById(i),c=$('c');
function fail(msg){$('info').textContent=msg;throw Error(msg)}
const SZ=location.hash==='#small'?0:location.hash==='#huge'?2:1;
const NX=512<<SZ,NY=NX/2,NN=NX*NY,TX=SZ===2?2048:1024,TY=SZ===0?512:1024,NT=TX*TY;
const FB=.157; // share of matter that is ordinary gas; the rest is dark
const CS=.008*512/NX,A0=.005,FLOOR=.002,OM=.31;
