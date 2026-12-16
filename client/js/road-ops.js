import { advance, motionAt, streetPath } from './outbreak.js';
import { connected, tile } from './quarantine.js';
import { apartmentRoof, buildingVariant, buildingProfile } from './sprites.js';
import { impact } from './infected.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const highway=k=>k>=1&&k<=4;
const direction=(a,b)=>Math.abs(a.x-b.x)>Math.abs(a.y-b.y)?b.x>a.x?0:2:b.y>a.y?1:3;

// Выходы служб и высота крыши совпадают с размерами из sprites.js.
export function address(d,b,type,map){
  if(!map)return;
  const height=type.id==='panel_block'||type.id==='residential_tower'?
    apartmentRoof(buildingVariant(type,b),type.id==='residential_tower'):
    type.id==='admin_center'?55:type.id==='bank_office'?84:0;
  const profile=buildingProfile(type,b);
  if(profile&&profile[4]>6){
    const [x0,y0,x1,y1,h]=profile;
    const shape={id:b.id,left:b.x+x0,top:b.y+y0,right:b.x+x1,bottom:b.y+y1,height:height||h};
    map.facades??=new Array(map.w*map.h);
    for(let i=0;i<b.h;i++)for(let j=0;j<b.w;j++)map.facades[(b.y+i)*map.w+b.x+j]=shape;
  }
  let door;
  for(let i=0;i<Math.max(b.w,b.h);i++){
    for(const [x,y,dx,dy] of [[b.x+b.w,b.y+i,1,0],[b.x+i,b.y+b.h,0,1],[b.x-1,b.y+i,-1,0],[b.x+i,b.y-1,0,-1]]){
      if(i>=(dx?b.h:b.w))continue;
      if(x<0||y<0||x>=map.w||y>=map.h||!map.road[y*map.w+x])continue;
      const local=Math.floor(x/d.size)===d.i&&Math.floor(y/d.size)===d.j;
      if(!door||local&&!door.local)door={x:x+.5,y:y+.5,local,entry:{x:x+.5-dx*.46,y:y+.5-dy*.46}};
    }
  }
  const site={id:b.id,x:b.x+b.w/2,y:b.y+b.h/2,height:profile?.[4]||22,door};
  if(type.category==='INDUSTRY'&&(!d.complex||door?.local&&!d.complex.door?.local))d.complex=site;
  if(type.category==='MILITARY')(d.bases??=[]).push(site);
  if(!door)return;
  if(door.local)(d.entries??=[]).push(door);
  if(height){
    const shift=b.w===1?.54:.91;
    (d.roofs??=[]).push({x:b.x+shift,y:b.y+shift,height,id:b.id,door,name:d.name});
  }else if(type.category==='POLICE'||type.category==='MILITARY'){
    const porch=type.id==='military_unit'?{x:b.x+.97,y:b.y+.82}:
      type.id==='military_base'?{x:b.x+.8,y:b.y+.89}:null;
    if(porch&&door.y===b.y+.5)door.entry.y=porch.y;
    (d.depots??=[]).push({...door,porch,role:type.category==='POLICE'?1:0,id:b.id});
  }
}

function closestGarage(sim,u,exit){
  const stations=sim.zones.flatMap(d=>(d.depots||[]).filter(p=>p.role===u.role));
  const options=u.role===1?stations:[...(u.station.depots||[]).filter(p=>p.role===0)];
  options.sort((a,b)=>distance(a,exit.inside)-distance(b,exit.inside));
  for(const start of [...options,u.station.street,...u.station.streets]){
    if(!start)continue;
    const path=streetPath(exit.zone.roads,start,exit.inside);
    if(path)return start;
  }
}

export function sendCrew(sim,u,partner=null){
  const d=u.station,exit=d.exits.find(e=>e.key===u.door);
  const start=closestGarage(sim,u,exit);
  if(!start)return;
  const end={x:exit.x-exit.dx*.17,y:exit.y-exit.dy*.17};
  const delay=sim.convoys.filter(v=>v.start===start&&v.arrived==null).length;
  const crew=partner?[u,partner]:[u];
  const v={x:start.x,y:start.y,start,end,exit,crew,role:u.role,depart:sim.time+1+delay*2,
    state:'Сбор',dir:direction(start,end),speed:0,car:true};
  for(const unit of crew){
    Object.assign(unit,{x:start.x,y:start.y,prevX:start.x,prevY:start.y,inCar:v,state:'inCar',
      action:null,route:null,segment:null,trackEnd:null,prevTrack:null});
  }
  sim.convoys.push(v);sim.carByGate.set(exit.key,v);
}

const secondPlace=e=>({x:e.x-e.dx*.72-e.dy*.19,y:e.y-e.dy*.72+e.dx*.19});

export function prepareServices(sim){
  sim.convoys=[];sim.carByGate=new Map();sim.trucks=[];sim.truckSaved=0;sim.pendingPosts=[];
  for(const u of [...sim.teams]){
    if(!u.guard||u.role>1||sim.carByGate.has(u.door))continue;
    const e=u.station.exits.find(p=>p.key===u.door);
    const partner={...u,id:sim.teams.length,anchor:secondPlace(e)};
    sim.teams.push(partner);
    sendCrew(sim,u,partner);
  }
  sim.serial=sim.teams.length;
  const army=sim.teams.filter(u=>u.role===0);
  const count=Math.round(army.length*.1);
  if(sim.zones.some(d=>d.roofs?.length)){
    for(const u of army.filter(u=>!u.guard).reverse().slice(0,count))u.sniper=true;
  }
  sim.bases=sim.zones.flatMap(d=>d.bases||[]);
  const queue=new Map();
  for(const u of sim.teams.filter(u=>!u.guard&&u.role<2).sort((a,b)=>Number(!!b.sniper)-Number(!!a.sniper))){
    const depot=u.home.depots?.find(p=>p.role===u.role);
    if(!depot)continue;
    const order=queue.get(depot)||0;
    queue.set(depot,order+1);
    const p=depot.porch||depot.entry;
    Object.assign(u,{depot,x:p.x,y:p.y,state:'standby',leaveAt:2+order});
  }
}

function roll(sim,v,limit){
  v.prevX=v.x;v.prevY=v.y;v.prevTrack=v.trackEnd;v.segment=null;
  v.speed+=Math.max(-.55,Math.min(.72,limit-v.speed));
  const arrived=advance(v,v.end,sim.zones[0].roads,v.speed,sim.traffic);
  if(v.segment?.length>1)v.dir=direction(v.segment.at(-2),v);
  return arrived;
}

export function deploy(sim){
  for(const u of sim.teams){
    if(u.state==='standby'&&u.depot.porch&&sim.time===u.leaveAt-1){
      u.yard=true;
      u.x=u.depot.entry.x;u.y=u.depot.entry.y;
    }else if(u.state==='standby'&&sim.time>=u.leaveAt){
      u.yard=false;
      u.prevX=u.depot.entry.x;u.prevY=u.depot.entry.y;
      u.x=u.depot.x;u.y=u.depot.y;u.state='leaving';
    }else if(u.state==='leaving')u.state='patrol';
  }
  for(const u of sim.pendingPosts){
    if(!u.guard||!u.station||u.station.heat||sim.carByGate.has(u.door))continue;
    const e=u.station.exits.find(p=>p.key===u.door);
    const relief={id:++sim.serial,role:u.role,home:u.station,station:u.station,door:u.door,guard:true,
      speed:1,risk:0,anchor:secondPlace(e),dir:u.dir};
    sendCrew(sim,relief);
    if(relief.inCar)sim.teams.push(relief);
  }
  sim.pendingPosts.length=0;
  for(const v of sim.convoys){
    if(sim.time<v.depart||v.ready)continue;
    if(v.arrived==null){
      v.state='Выезд';
      if(roll(sim,v,2.1)){
        v.arrived=sim.time;
        v.state='Парковка';
      }
      continue;
    }
    const age=sim.time-v.arrived;
    v.segment=null;v.prevTrack=v.trackEnd;v.prevX=v.x;v.prevY=v.y;
    if(age<2)continue;
    v.state='Высадка';
    for(let i=0;i<v.crew.length;i++){
      const u=v.crew[i];
      if(!u.inCar||age<i+2)continue;
      Object.assign(u,{inCar:null,x:v.x,y:v.y,prevX:v.x,prevY:v.y,state:'guard',unloaded:sim.time});
    }
    if(age>=v.crew.length+2){
      v.ready=true;v.state='На посту';
    }
  }
}

export function carPose(v,f){
  const p=motionAt(v,f),path=v.segment;
  if(!path||path.length<2)return {...p,dir:v.dir};
  const a=motionAt(v,Math.max(0,f-.06)),b=motionAt(v,Math.min(1,f+.06));
  return {...p,dir:direction(a,b)};
}

// Самостоятельный путь от входа в квартал до развязки и дальше по магистрали.
function departure(d){
  const roads=d.roads;
  if(!roads?.kind||!d.street)return null;
  const {w,h,kind}=roads;
  let best;
  for(let i=0;i<kind.length;i++){
    if(!highway(kind[i]))continue;
    const x=i%w,y=Math.floor(i/w);
    const dx=x===0?-1:x===w-1?1:0,dy=y===0?-1:y===h-1?1:0;
    if(!(dx||dy)||kind[i]===1&&!dx||kind[i]===2&&!dy)continue;
    const end={x:x+.5,y:y+.5};
    const path=streetPath(roads,d.street,end);
    if(!path||path.length<2)continue;
    const last=path.at(-2);
    if(!highway(kind[tile(roads,last)])||!connected(roads,tile(roads,last),i))continue;
    if(!best||path.length<best.length)best={end,dx,dy,dir:direction(path[0],path[1]),length:path.length};
  }
  return best;
}

function leave(sim,v){
  const passengers=sim.pedestrians.filter(u=>u.shelter===v.zone&&u.indoors).slice(0,16);
  if(!passengers.length){v.cancelled=true;return;}
  const boarding=new Set(passengers);
  sim.pedestrians=sim.pedestrians.filter(u=>!boarding.has(u));
  v.load=passengers.length;
  sim.indoorResidents-=v.load;
  sim.reserved+=v.load;
  v.state='Выезд';
  sim.report('news','Из '+v.zone.name+' выехал грузовик. На борту '+v.load+' жителей.',v);
}

export function evacuate(sim){
  const roads=sim.zones[0].roads;
  if(!roads?.kind)return;
  sim.trucks=sim.trucks.filter(v=>!v.done&&!v.cancelled);
  for(const d of sim.shelters){
    if(!sim.weights[2]||!sim.active.length||sim.time<(d.nextTruck||0)||sim.trucks.some(v=>v.zone===d))continue;
    if(sim.pedestrians.filter(u=>u.shelter===d&&u.indoors).length<10)continue;
    if(d.outbound===undefined)d.outbound=departure(d);
    if(!d.outbound)continue;
    const {x,y}=d.street;
    sim.trucks.push({x,y,zone:d,...d.outbound,speed:0,car:true,since:sim.time,load:0,state:'Посадка'});
    d.nextTruck=sim.time+26;
  }
  for(const v of sim.trucks){
    if(!v.load){
      if(!v.zone.controlled||!sim.weights[2])v.cancelled=true;
      else if(sim.time-v.since>=4)leave(sim,v);
      continue;
    }
    if(v.out!=null){
      v.prevX=v.x;v.prevY=v.y;v.segment=null;v.prevTrack=null;v.trackEnd=null;
      v.x+=v.dx*1.6;v.y+=v.dy*1.6;
      if(sim.time>v.out+1){
        sim.reserved-=v.load;sim.saved+=v.load;sim.truckSaved+=v.load;v.done=true;
        sim.report('convoy','Грузовик из '+v.zone.name+' покинул город. В безопасности ещё '+v.load+' человек.',v.end);
      }
      continue;
    }
    const fast=highway(roads.kind[tile(roads,v)]);
    v.state=fast?'Магистраль':'В пути';
    if(roll(sim,v,fast?2.75:1.75))v.out=sim.time;
  }
}

export function goToRoof(sim,u,advanceSpeed){
  const roads=sim.zones[0].roads;
  if(!u.roof){
    const options=sim.zones.flatMap(d=>d.roofs||[]).filter(r=>!sim.teams.some(o=>o.roof===r));
    const hot=sim.active;
    const score=r=>distance(r.door,u)*.45+Math.min(45,...hot.map(d=>distance(r,d.street||d)))-r.height*.018;
    options.sort((a,b)=>score(a)-score(b));
    u.roof=options.find(r=>streetPath(roads,u,r.door));
    if(!u.roof){u.sniper=false;return;}
  }
  if(u.onRoof){
    u.action=null;
    if(!sim.zoneAt(u.roof)?.near.some(d=>d.heat)&&!sim.zoneAt(u.roof)?.heat&&sim.time-u.onRoof>14){
      u.state='descending';u.onRoof=null;u.down=sim.time;
    }
    return;
  }
  if(u.down){
    if(sim.time-u.down<2)return;
    u.prevX=u.roof.door.entry.x;u.prevY=u.roof.door.entry.y;
    u.trackEnd=null;u.prevTrack=null;u.exited=sim.time;
    u.down=null;u.roof=null;u.state='patrol';return;
  }
  if(u.climb){
    u.action=null;
    u.state='climbing';
    if(sim.time-u.climb>=2){u.climb=null;u.onRoof=sim.time;u.state='roof';}
    return;
  }
  u.state='approach';
  if(advance(u,u.roof.door,roads,advanceSpeed,sim.traffic))u.climb=sim.time;
}

// Разметка карты отсеивает закрытые зданиями участки улицы.
export function visibleFromRoof(roads,roof,p){
  if(!roads?.facades)return true;
  const dx=p.x-roof.x,dy=p.y-roof.y;
  const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*8);
  for(let i=1;i<steps;i++){
    const f=i/steps,x=roof.x+dx*f,y=roof.y+dy*f;
    const b=roads.facades[Math.floor(y)*roads.w+Math.floor(x)];
    if(b&&b.id!==roof.id&&x>b.left&&x<b.right&&y>b.top&&y<b.bottom&&
       b.height>4+roof.height*(1-f))return false;
  }
  return true;
}

export function roofWatch(sim,infected){
  const roads=sim.zones[0].roads;
  for(const u of sim.teams){
    if(!u.onRoof||!sim.weights[0])continue;
    let actor,best=6.4;
    for(const z of infected){
      if(z.hit!=null)continue;
      const gap=distance(u.roof,z);
      if(gap<best&&visibleFromRoof(roads,u.roof,z)&&visibleFromRoof(roads,u.roof,motionAt(z,.5))){
        actor=z;best=gap;
      }
    }
    if(!actor)continue;
    u.dir=actor.x-u.roof.x<actor.y-u.roof.y?-1:1;
    u.action={actor,start:.66,hit:.83,shots:1,gap:0,end:.99,beam:true};
    impact(sim,actor,u.action.hit);
  }
}
