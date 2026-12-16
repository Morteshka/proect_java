import {IsoMap} from '../client/js/iso.js';
import {Dispatch, districts, plans} from '../client/js/crisis-engine.js';
import {OutbreakView} from '../client/js/outbreak-view.js';
import {flightPose} from '../client/js/helicopter.js';
import {supportPose,thunderPose} from '../client/js/air-support.js';
import {vehiclePose} from '../client/js/armored.js';
import {Finale} from '../client/js/finale.js';

const {fps,seconds,step,preview,titles,flashAt}=window.film;
const W=1280,H=720;
function surface(w=W,h=H){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');
}
const frame=surface(),fx=surface(),mini=surface(520,270),previous=surface();
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x));
const mix=(a,b,k)=>a+(b-a)*k;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const white='#fff6df',red='#ef483b',black='#0c171e';
let map,shots,scene,view,sim,film,epoch=-1,lastFleet;
function setEra(e){
  if(e===epoch)return;
  epoch=e;
  if(e>=5){
    view?.destroy();view=null;
    map.centerOn(21,27,1.66);map.camY-=38;
    film=map.finale=new Finale(map);return;
  }
  map.vehicles.lockdown=e===4;
  map.setSnapshot(shots[Math.min(e,3)],{recenter:true});
  map.vehicles.nextIncident=Infinity;
  map.vehicles.seed=12345;map.vehicles.time=0;lastFleet=0;
  if(e===4)restart();
}
function restart(){
  view?.destroy();
  view=new OutbreakView(map);view.cinematic=true;
  const layout=districts(map.data.buildings.values(),map.types,6,map.data);
  sim=new Dispatch(layout,[],1);
  sim.weights=plans[1];
}
function camera(x,y,z,height=15,slide=0){
  [map.camX,map.camY]=map.tileTop(x,y);
  map.camY-=height;map.camX+=slide;map.zoom=z;
}
function street(t,id,k){
  const clock=[2,4,3,2,7,10][id]+t-titles[id][0];
  const fleet=map.vehicles;
  while(lastFleet+1/48<=clock+.0001){fleet.update(1/48);lastFleet+=1/48;}
  switch(id){
    case 0: camera(25,25,3.8-.98*k,13,-30+55*k);break;
    case 1: camera(25,25,2.95-.64*k,25,-49+89*k);break;
    case 2: camera(14,28,2.55-.38*k,20,-68+130*k);break;
    case 3: camera(7.5,7.5,2.84-.5*k,16,-56+88*k);break;
    case 4: camera(42.8,43.6,2.65-.38*k,11,-41+88*k);break;
    case 5: camera(25,25,1.74-.68*k,20,28-65*k);break;
  }
}
function crisis(t,id,k){
  const clock=[0,0,0,0,0,0,.15+k*.8,1+k*4,5.75+k*4.75,12.7+k*2.9,
    14.86+k*3.2,12.35+k*3.38,17.1+k*4.65,19.45+k*4.15][id];
  if(Math.floor(clock)<sim.time)restart();
  while(sim.time<Math.floor(clock))sim.step();
  const fraction=clock-sim.time;
  map.blackout=new Set(sim.active.filter(d=>d.heat>.4).flatMap(d=>d.ids));
  if(id===6)camera(14.55,28,1.9+k*.95,24,34-48*k);
  if(id===7){
    const flight=sim.flights.find(f=>f.kind==='drop'),p=flightPose(flight,fraction);
    camera(p.x,p.y,2.55-.32*k,p.altitude*.72,-24);
  }
  if(id===8)camera(15.43,28.42,3.06+.45*k,39-14*k,16-26*k);
  if(id===9)camera(19.25,23.55,5.25-.86*k,9,23-54*k);
  if(id===10){
    const p=supportPose(sim.apache,clock);
    camera(mix(p.x,15.25,.4),mix(p.y,29.3,.4),2.95+.19*k,52);
  }
  if(id===11){
    const p=vehiclePose(sim.apc,fraction);
    camera(p.x,p.y,3.92-.38*k,14,-38);
  }
  if(id===12){
    const f=sim.thunder,p=thunderPose(f,clock),center=f.cells[1];
    const d=Math.max(-4,Math.min(4,(f.vertical?p.y-center.y:p.x-center.x)*.36));
    camera(center.x+(f.vertical?0:d),center.y+(f.vertical?d:0),2.12+.6*Math.sin(k*Math.PI),51);
  }
  if(id===13)camera(27.5,29.5,5.4-4.1*smooth((k-.23)/.77),7+13*k,34-76*k);
  view.paint(fx,mini,sim,t,fraction,false);
}
function drawWorld(t,id,k){
  fx.clearRect(0,0,W,H);
  if(id<6)street(t,id,k);
  else if(id<14)crisis(t,id,k);
  else if(id===14)film.update(t-titles[id][0]);
  else return;
  map.dirty=false;map.draw();
  for(let i=0;map.dirty&&i<6;i++){map.dirty=false;map.draw();}
}
function fill(color,alpha=1,x=0,y=0,w=W,h=H){
  frame.save();frame.globalAlpha*=clamp(alpha);frame.fillStyle=color;frame.fillRect(x,y,w,h);frame.restore();
}
function text(str,x,y,size,color=white,weight=700,align='left',spacing=0){
  frame.fillStyle=color;frame.textAlign=align;
  frame.font=weight+' '+size+'px "Segoe UI",Arial,sans-serif';
  frame.letterSpacing=spacing+'px';
  frame.fillText(str,x,y);frame.letterSpacing='0px';
}
function noise(t,power){
  let seed=Math.floor(t*41)+114;
  for(let j=0;j<90;j++){
    seed=Math.imul(seed,48271)>>>0;
    const y=seed%H,w=seed%503+15;
    fill(j%3?'#d7e9ef':black,power*((j%6)/6),seed%W,y,w,j%9===1?4:1);
  }
}
function grade(t,id){
  const warm=id<6,shade=frame.createLinearGradient(0,120,0,H);
  shade.addColorStop(0,warm?'#ffdda512':'#20344545');
  shade.addColorStop(.46,'#08151e06');
  shade.addColorStop(1,warm?'#03171bd9':'#060d18f2');
  fill(shade);
  if(!warm&&id<14){
    const alert=frame.createRadialGradient(640,350,240,640,350,790);
    alert.addColorStop(0,'#1f384000');alert.addColorStop(1,'#670d0ed1');
    fill(alert,.52+.29*Math.sin(t*5));
  }
}
function captions(t,id,elapsed,left,k){
  const title=titles[id][3];
  if(id<6){
    frame.save();
    frame.globalAlpha=smooth(elapsed/.55)*smooth(left/.45);
    const x=75,y=593;
    fill('#e5b263',1,x,y-64,5,72);
    text(['I    П Е Р В О Б Ы Т Н А Я   Э П О Х А','II    С Р Е Д Н И Е   В Е К А','III    И Н Д У С Т Р И Я',
      'III    И Н Д У С Т Р И Я','IV    Н О В Ы Е   С В Я З И','IV    Г О Р О Д'][id],x+22,y-45,17,'#ffe19f');
    text(title,x+19,y+6,47);
    frame.restore();
  }else if(id<14){
    const flash=Math.sin(t*7)>.3;
    fill(black,.88,76,80,209,36);fill(red,1,76,80,79,36);
    text('Z 24',88,106,22,'#fff',900);
    if(flash)fill(red,1,167,94,8,8);
    text('ЭФИР',187,105,19,white);
    const label=title;
    frame.save();frame.globalAlpha=Math.min(smooth(elapsed/.13),smooth(left/.17));
    const x=76-20*(1-smooth(elapsed/.28));
    frame.font='700 34px "Segoe UI",Arial,sans-serif';
    fill('#091620',.93,x,546,Math.max(375,frame.measureText(label).width+57),67);
    fill(red,1,x,546,7,67);fill(red,1,x,508,145,38);
    text(id===13?'ОБРЫВ':'СРОЧНО',x+18,536,21,'#fff',900,'left',1);
    fill('#0d1b25',.92,x+145,508,144,38);
    text('19:40:'+String(10+Math.floor(t-titles[6][0])).padStart(2,'0'),x+163,536,21,'#c7e4e6',600,'left',1);
    text(label,x+24,591,34,'#fff',700);
    frame.restore();
    if(id===13)noise(t,.14*(1+3*k));
  }else if(id===15){
    fill('#060a0e');frame.save();
    frame.globalAlpha=smooth(elapsed/.26)*smooth(left/.58);
    text('ПРОЕКТ',647,358,102,white,900,'center',14);
    fill(red,1,516,391,248,4);
    text('АУТБРЕЙК',645,458,41,'#f16855',800,'center',10);
    frame.restore();
  }
}
async function render(t){
  const id=titles.findIndex(a=>t>=a[0]&&t<a[1]);
  const [start,end,e]=titles[id],elapsed=t-start,left=end-t,k=elapsed/(end-start);
  const cut=id!==scene;
  if(cut){
    previous.drawImage(frame.canvas,0,0);
    setEra(e);scene=id;
  }
  drawWorld(t,id,k);
  if(cut&&id<15){
    for(let i=0;i<3;i++){await wait(36);drawWorld(t,id,k);}
  }
  frame.drawImage(map.canvas,0,0,W,H);
  frame.drawImage(fx.canvas,0,0);
  grade(t,id);
  if(id>0&&id<6&&elapsed<.53){
    frame.save();frame.globalAlpha=1-smooth(elapsed/.53);
    frame.drawImage(previous.canvas,0,0);frame.restore();
  }
  if(id===0)fill(black,1-smooth(t/.85));
  captions(t,id,elapsed,left,k);
  if(Math.abs(t-titles[6][0])<.24||Math.abs(t-titles[14][0])<.25){
    noise(t,.95);
    if((Math.floor(t*fps)%3)===0)fill('#e2e8dd',.72);
  }
  if(id===14){
    const distance=t-flashAt;
    if(distance>=0)fill('#ffedc3',.96*Math.exp(-distance*6.2));
    fill('#080e14',1-smooth(left/.53));
  }
  fill('#071016',1,0,0,W,42);fill('#071016',1,0,H-42,W,42);
}
async function main(){
  const [cat,...data]=await Promise.all(['-cat','-0','-1','-2',''].map(key=>fetch('urban'+key+'.json').then(r=>r.json())));
  shots=data;
  map=new IsoMap(document.querySelector('canvas'),cat,{interactive:false,manual:true});
  map.playing=false;
  await wait(60);
  for(let i=0;i<seconds*fps;i+=step){
    await render((i+(preview?10:0))/fps);
    const body=Uint8Array.fromBase64(frame.canvas.toDataURL('image/jpeg',.965).split(',')[1]);
    const response=await fetch('frame/'+i,{method:'POST',body});
    if(!response.ok)throw Error('Frame '+i);
  }
  await fetch('finish',{method:'POST'});
}
main().catch(e=>fetch('error',{method:'POST',body:e.stack||String(e)}));
