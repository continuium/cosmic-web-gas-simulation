"use strict";
// Frame loop.
let sim=0,prev=performance.now(),avg=16.7,fast=16.7,tick=0;
$('speed').oninput=()=>{L.speed=+$('speed').value;$('spd').textContent=L.speed+'x'};
function frame(now){
  if(dead)return;
  const gap=Math.min(now-prev,100);prev=now;avg+=(gap-avg)*.1;
  if(gap>4)fast=Math.min(gap,fast*1.001); // the screen's own frame time
  if(++tick%6===0){if(avg>Math.max(fast,8.33)*1.15)budget=Math.max(2,budget*.85);else budget=Math.min(200,budget+1)}
  try{
    if(L.solid){}
    else if(!paused&&intro<1)intro=Math.min(1,intro+gap/9000);
    else if(!paused){
      credit+=budget;
      while(credit>0){
        if(!q.length){newStep(+$('speed').value);steps++;sim+=da/Math.min(.0015*Math.max(a,.6),.02*a)}
        const [f,cost]=q.shift();f();credit-=cost;done+=cost;
      }
      if(!q.length)done=0;
    }
    if(L.solid){L.render();L.grab()}else{draw();L.grab()}
  }catch(e){$('info').textContent=e.message;return}
  frames++;
  const dt=(performance.now()-since)/1000;
  if(dt>=1){
    $('info').textContent=L.solid?`${(frames/dt).toFixed(0)} fps, universe on hold while you are in the sphere`:`${(frames/dt).toFixed(0)} fps, ${(steps/dt).toFixed(0)} physics steps/s, real speed ${(sim/dt/15).toFixed(1)}x, ${2.725/shown()>3000?'hot plasma':intro<1?'first atoms':a<.05?'dark ages':'cosmic web'}, universe size ${shown().toPrecision(2)}, zoom ${zoom.toFixed(1)}x`;
    frames=steps=sim=0;since=performance.now();
  }
  requestAnimationFrame(frame);
}
if(!altered){reset(true);requestAnimationFrame(frame);}
