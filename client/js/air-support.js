import { impact } from './infected.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const turn=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Короткий эпизод над одной улицей. Три клетки фиксируются до пролёта,
// при изменении обстановки проход отменяется, самолёт продолжает полёт.
const cellOf=(p,w)=>Math.floor(p.x)+w*Math.floor(p.y);
function protectedStreet(sim,cells,people){
  const {w}=sim.zones[0].roads;
  return cells.some(p=>sim.zoneAt(p)?.controlled)||
    people.some(u=>cells.some(p=>p.tile===cellOf(u,w)));
}
export function thunderboltStep(sim,infected,people){
  const map=sim.zones[0].roads;
  if(!map)return;
  let f=sim.thunder;
  if(f&&sim.time>=f.start+7)f=sim.thunder=null;
  if(!f&&sim.time>=(sim.nextFlyby??16)&&sim.weights[0]>0){
    sim.nextFlyby=sim.time+4;
    const {w,h,road}=map,counts=new Map();
    for(const z of infected)if(z.hit==null){
      const i=cellOf(z,w);
      if(road[i])counts.set(i,(counts.get(i)||0)+1);
    }
    let best=3;
    for(const i of counts.keys())for(const step of [1,w]){
      if(step===1&&(i%w===0||i%w===w-1))continue;
      const cells=[i-step,i,i+step];
      if(cells.some(n=>!road[n]))continue;
      const score=cells.reduce((sum,n)=>sum+(counts.get(n)||0),0);
      if(score<=best)continue;
      const path=cells.map(tile=>({x:tile%w+.5,y:Math.floor(tile/w)+.5,tile}));
      if(protectedStreet(sim,path,people))continue;
      best=score;
      f={cells:path,start:sim.time,vertical:step===w,span:Math.max(w,h)+8};
    }
    if(!f)return;
    sim.thunder=f;sim.nextFlyby=sim.time+38;
    sim.report('thunder','«Тандерболт» над городом. Штаб просит освободить улицу в квартале '+(sim.zoneAt(f.cells[1])?.name||'у очага')+'.',f.cells[1]);
  }
  if(!f||sim.time!==f.start+3||f.resolved)return;
  f.resolved=true;
  f.cancelled=!sim.weights[0]||protectedStreet(sim,f.cells,people);
  if(f.cancelled)return;
  for(const [j,p] of f.cells.entries()){
    const group=infected.filter(u=>u.hit==null&&cellOf(u,map.w)===p.tile);
    for(const u of group.slice(0,3))impact(sim,u,.24+j*.19);
  }
}

export function thunderPose(f,time){
  const t=time-f.start-3.43;
  const along=t*7.2+Math.sign(t)*Math.max(0,Math.abs(t)-1)**2*f.span/5;
  const center=f.cells[1];
  return {x:center.x+(f.vertical?0:along),y:center.y+(f.vertical?along:0),
    altitude:92+Math.min(135,12*t*t),bank:.07*Math.sin(t*1.3)};
}

// Изометрическая модель, нарисованная в палитре городской авиации.
export function thunderbolt(g,x,y,z,vertical,bank,pulse){
  g.save();g.translate(x,y);g.scale(vertical?-z:z,z);g.rotate(bank);
  g.lineJoin='round';
  const p=(u,v,h)=>[(u-v)*.81,(u+v)*.405-h];
  function face(color,...points){
    g.beginPath();for(const a of points)g.lineTo(...p(...a));g.closePath();
    g.fillStyle=color;g.fill();g.strokeStyle='#344349';g.lineWidth=.85;g.stroke();
  }
  const wing=(s,col)=>{
    face(col,[-13,3*s,4],[-20,54*s,5],[-7,55*s,5],[11,4*s,5]);
    face('#65736d',[-17,43*s,5],[-19,50*s,5],[-5,50*s,5],[-2,43*s,5]);
  };
  wing(-1,'#85928a');
  face('#7f8e87',[-45,-21,6],[-35,-21,6],[-31,21,6],[-44,21,6]);
  for(const side of [-19,19])face('#586762',[-43,side,6],[-45,side,18],[-40,side,18],[-34,side,6]);
  face('#485b59',[-45,0,6],[-9,-5,9],[26,-4,8],[42,0,4],[33,4,0],[2,6,0],[-34,2,2]);
  face('#adb6a4',[-45,0,6],[-7,-6,10],[30,-4,10],[42,0,4],[24,5,7],[-13,5,7]);
  wing(1,'#a4afa0');
  for(const v of [-10,10]){
    face('#667972',[-31,v-4,9],[-30,v-3,16],[-13,v-3,16],[-12,v+4,10],[-29,v+4,6]);
    face('#b8bfac',[-31,v-3,15],[-25,v-5,17],[-12,v-4,16],[-12,v+3,15],[-29,v+3,13]);
    face('#273d40',[-12,v-4,16],[-11,v+3,15],[-11,v+4,9],[-12,v-2,8]);
  }
  face('#345362',[8,0,10],[17,-3,15],[24,0,15],[30,2,8],[17,4,9]);
  face('#95bec5',[12,0,12],[18,-3,15],[23,0,15],[20,1,13]);
  if(pulse>0){
    g.globalAlpha=pulse;
    face('#ffda85',[41,-2,4],[53,0,4],[41,2,3]);
  }
  g.restore();
}

function concentration(sim,f){
  let best=0,zone,focus;
  for(const d of sim.zones){
    if(!d.heat||d.controlled||d.locals.length<5)continue;
    for(const p of d.streets){
      let size=0;
      for(const z of d.locals)if((p.x-z.x)**2+(p.y-z.y)**2<3.6)size++;
      if(size<5)continue;
      const score=size+(d===f?.zone?2:0)-(f?dist(p,f)*.16:0);
      if(score>best){best=score;zone=d;focus=p;}
    }
  }
  return focus&&{zone,focus};
}

export function launchApache(sim,focus){
  if(sim.apache||!sim.zones[0].roads)return;
  const home=sim.base.street||sim.base;
  const angle=Math.atan2(focus.y-home.y,focus.x-home.x);
  sim.apache={x:home.x,y:home.y,prevX:home.x,prevY:home.y,angle,prevAngle:angle,home,
    since:sim.time,ready:sim.time+2,passes:0,scan:0,tick:sim.time,bank:0,prevBank:0,hits:[],state:'Патруль'};
}

// Положение борта непрерывно. Меняется только центр облёта.
export function airSupport(sim,infected){
  if(!sim.zones[0].roads)return;
  let f=sim.apache;
  const enabled=sim.weights[0]>0;
  const search=!f||!enabled||f.zone&&!f.zone.heat||sim.time>=f.scan;
  if(search){
    const next=enabled&&concentration(sim,f);
    if(!f){
      if(!next)return;
      launchApache(sim,next.focus);f=sim.apache;
    }
    const zone=next?.zone;
    if(zone&&zone!==f.zone&&sim.time>=(f.lastNews??-10)+10){
      sim.report('apache','«Апач» направляется в '+zone.name+'. На улицах замечено скопление заражённых.',next.focus);
      f.lastNews=sim.time;
    }
    f.zone=zone;f.focus=next?.focus||(enabled&&sim.origin.heat?sim.origin.street:null)||f.home;
    f.scan=sim.time+3;
  }
  f.hits=[];f.tick=sim.time;
  f.prevX=f.x;f.prevY=f.y;f.prevAngle=f.angle;
  const radius=dist(f,f.focus);
  const desired=Math.atan2(f.focus.y-f.y,f.focus.x-f.x)-Math.max(.06,Math.min(2.4,1.8+(2-radius)*.49));
  const delta=Math.max(-.87,Math.min(.87,turn(desired-f.angle)));
  f.angle+=delta;
  f.prevBank=f.bank||0;f.bank=f.prevBank*.44+delta*.14;
  const speed=Math.min(2.35,.86+radius*.17)*(1-.5*Math.abs(delta));
  f.x+=Math.cos(f.angle)*speed;f.y+=Math.sin(f.angle)*speed;
  f.state=!f.zone?'Патруль':radius>3.5?'Подлёт':'Облёт';
  if(!enabled||!f.zone?.heat||f.zone.controlled||radius>3.5||sim.time<f.ready)return;
  const crowd=infected.filter(u=>u.hit==null&&u.zone===f.zone&&dist(u,f.focus)<2.6);
  if(crowd.length<3)return;
  f.state='Прикрытие';
  for(const u of crowd.slice(0,4)){
    u.airHit=.19+.135*f.hits.length;
    impact(sim,u,u.airHit);
    f.hits.push(u);
  }
  f.zone.heat=Math.max(.01,f.zone.heat-.011*f.hits.length);
  f.ready=sim.time+(++f.passes%3===0?8:1);
}

export function supportPose(f,t){
  const k=Math.max(0,Math.min(1,t-f.tick)),a=f.prevAngle+(f.angle-f.prevAngle)*k;
  return {x:f.prevX+(f.x-f.prevX)*k,y:f.prevY+(f.y-f.prevY)*k,
    yaw:a+Math.PI/4,bank:f.prevBank+(f.bank-f.prevBank)*k,
    altitude:88+Math.sin(t*1.25)*2.8+Math.sin(t*3)*.65,alpha:1};
}

// Узкий фюзеляж, ступенчатое остекление и короткие боковые плоскости.
export function apache(g,x,y,t,z,yaw,bank=0){
  const co=Math.cos(yaw),s=Math.sin(yaw),c=Math.abs(co);
  const p=(u,v,h)=>[u*c-v*s,(u*s+v*c)*.5-h];
  const edge='#333e37',skin='#63735b',top='#899175',shade='#455444';
  g.save();g.translate(x,y);g.scale(co<0?-z:z,z);g.rotate(bank);
  g.lineJoin='round';g.lineCap='round';
  function panel(color,...vertices){
    g.beginPath();
    for(const v of vertices)g.lineTo(...p(...v));
    g.closePath();g.fillStyle=color;g.fill();g.strokeStyle=edge;g.lineWidth=.85;g.stroke();
  }
  function line(a,b,col,w){
    g.beginPath();g.moveTo(...a);g.lineTo(...b);g.strokeStyle=col;g.lineWidth=w;g.stroke();
  }
  function oval(pos,a,b,col){
    g.fillStyle=col;g.beginPath();g.ellipse(...pos,a,b,0,0,Math.PI*2);g.fill();
  }
  function wing(v){
    panel(shade,[-9,v*5,0],[1,v*5,0],[-4,v*22,-2],[-9,v*22,-2]);
    panel(top,[-9,v*5,2],[1,v*5,2],[-4,v*22,0],[-9,v*22,0]);
    line(p(-8,v*21,0),p(-4,v*21,0),'#e0ad5d',1.8);
  }
  function tail(){
    panel(skin,[-13,3,7],[-52,1,7],[-52,1,3],[-13,3,-4]);
    panel(top,[-13,-3,7],[-52,-1,7],[-52,1,7],[-13,3,7]);
    panel(shade,[-54,0,3],[-62,0,21],[-56,0,21],[-47,0,6]);
    panel(top,[-54,-11,5],[-50,-11,5],[-50,11,5],[-54,11,5]);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+t*32;
      line(p(-58,2,18),p(-58+Math.cos(a)*7,2,18+Math.sin(a)*7),'#273432dc',1.55);
    }
    oval(p(-58,2,18),1.25,1.25,t%1<.14?'#fff5b3':'#e26f53');
  }
  const wheel=v=>{
    line(p(7,v*4,-3),p(9,v*10,-10),edge,1.65);
    oval(p(9,v*10,-10),2,2.4,'#1c2829');
  };
  if(s>0)tail();
  wing(-1);wheel(-1);
  panel(shade,[-21,4,5],[6,5,8],[32,3,0],[28,3,-5],[6,5,-8],[-18,4,-4]);
  panel(skin,[-22,-4,5],[10,-5,7],[32,-2,0],[32,3,0],[4,5,8],[-21,4,5]);
  panel(top,[-21,-4,5],[-12,-5,10],[4,-5,10],[4,5,10],[-12,5,10],[-21,4,5]);
  for(const [a,b,h] of [[4,15,12],[15,26,8]]){
    panel('#375965',[a,4,h],[a+5,4,h],[b,4,h-6],[b,4,h-9],[a,4,h-9]);
    panel('#759ea3',[a+5,-4,h],[b,-4,h-6],[b,4,h-6],[a+5,4,h]);
    panel('#507784',[a,-4,h],[a+5,-4,h],[a+5,4,h],[a,4,h]);
    line(p(a+1,4,h-2),p(a+4,4,h-2),'#9abebe',1);
  }
  panel(skin,[4,5,1],[27,4,-1],[32,3,0],[28,3,-5],[8,5,-6]);
  line(p(-15,6,6),p(-3,6,6),edge,6);
  line(p(-14,6,7),p(-4,6,7),top,3.8);
  oval(p(-16,6,6),2.1,2.6,edge);
  wheel(1);wing(1);
  if(s<=0)tail();
  line(p(-2,0,10),p(-2,0,19),edge,2.5);
  const hub=p(-2,0,17);
  oval(hub,46,23,'#d1e4dc20');
  for(let i=0;i<4;i++){
    const a=20*t+Math.PI*i/2;
    const at=r=>[hub[0]+Math.cos(a)*r,hub[1]+Math.sin(a)*r*.5];
    line(at(2),at(46),'#202d2fc4',2.45);
    line(at(43),at(46),'#cfb37eaa',2.45);
  }
  oval(p(-2,0,20),5,2.7,edge);oval(p(-2,0,21),4.6,2.2,skin);
  g.restore();
}
