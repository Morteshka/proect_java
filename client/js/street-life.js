import { admissions, connected, edgeKey, tile, roadPost, seekShelter } from './quarantine.js';
import { advance, lane, motionAt, moveGroup, streetPath } from './outbreak.js';
import { airSupport, thunderboltStep } from './air-support.js';
import { roofWatch } from './road-ops.js';
import { impact, releaseTank, removeTank } from './infected.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const direction=(a,b)=>b.x-a.x<b.y-a.y?-1:1;
const clamp=v=>Math.max(0,Math.min(1,v));
const touch=.41;
const lost=u=>u.state==='infected'||u.state==='dead';
const indexKey=(x,y)=>x+65536*y;

// Локальная сетка для проверок на улице. Число сравнений зависит от соседей.
class Neighbours {
  cells=new Map();
  add(p) {
    const key=indexKey(Math.floor(p.x/2),Math.floor(p.y/2));
    let cell=this.cells.get(key);
    if(!cell)this.cells.set(key,cell=[]);
    cell.push(p);
  }
  nearest(p,r,roads,{unclaimed=false,ignore=null,posts}={}) {
    let best=null,limit=r*r;
    for(let i=Math.floor((p.x-r)/2);i<=Math.floor((p.x+r)/2);i++){
      for(let j=Math.floor((p.y-r)/2);j<=Math.floor((p.y+r)/2);j++){
        const cell=this.cells.get(indexKey(i,j));
        if(!cell)continue;
        for(const v of cell){
          if(v===ignore||unclaimed&&v.actor.hit!=null)continue;
          const sq=(p.x-v.x)**2+(p.y-v.y)**2;
          if(sq<=limit&&clearStreet(roads,p,v,posts)){limit=sq;best=v;}
        }
      }
    }
    return best;
  }
}

function passable(roads,from,to,posts){
  if(!connected(roads,from,to))return false;
  const post=posts?.size&&posts.get(edgeKey(from,to));
  return !post||post.open||post.staff?.every(lost);
}

// Идём от границы клетки до следующей границы. На перекрёстке проверяем
// оба варианта поворота, чтобы не перескочить стену или закрытый вход.
export function clearStreet(roads,a,b,posts){
  if(!roads)return true;
  const {w,h,road}=roads;
  let x=Math.floor(a.x),y=Math.floor(a.y);
  const tx=Math.floor(b.x),ty=Math.floor(b.y);
  if(!(x>=0&&y>=0&&tx>=0&&ty>=0&&x<w&&y<h&&tx<w&&ty<h&&road[x+y*w]&&road[tx+ty*w]))return false;
  const dx=b.x-a.x,dy=b.y-a.y,sx=Math.sign(dx),sy=Math.sign(dy);
  while(x!==tx||y!==ty){
    const from=x+y*w;
    const fx=x===tx?Infinity:(x+(sx>0?1:0)-a.x)/dx;
    const fy=y===ty?Infinity:(y+(sy>0?1:0)-a.y)/dy;
    if(Math.abs(fx-fy)<1e-10){
      const right=from+sx,down=from+sy*w,next=right+sy*w;
      if(!(passable(roads,from,right,posts)&&passable(roads,right,next,posts))&&
         !(passable(roads,from,down,posts)&&passable(roads,down,next,posts)))return false;
      x+=sx;y+=sy;
    }else{
      if(fx<fy)x+=sx;else y+=sy;
      if(!passable(roads,from,x+y*w,posts))return false;
    }
  }
  return true;
}

function adjacent(roads,u,k){
  const n=tile(roads,u),next=n+[1,roads.w,-1,-roads.w][k];
  if(!connected(roads,n,next))return;
  const side=(u.id%2?1:-1)*.18;
  return {x:next%roads.w+.5+(k%2?side:0),y:Math.floor(next/roads.w)+.5+(k%2?0:side)};
}

function walk(u,goal,speed){
  const k=Math.min(1,speed/Math.max(.001,distance(u,goal)));
  u.dir=direction(u,goal);
  u.x+=(goal.x-u.x)*k;u.y+=(goal.y-u.y)*k;
  if(k===1)u.goal=null;
}

// Прохожие принадлежат населению снимка, движение не зависит от камеры.
export function populate(sim){
  const roads=sim.zones[0].roads;
  sim.pedestrians=[];
  if(!roads)return;
  const slots=[];
  for(let n=0;n<roads.road.length;n++)if(roads.road[n])slots.push(n);
  const count=Math.min(2300,Math.floor(sim.population*.32),Math.ceil(slots.length*1.76));
  let seed=sim.seed;
  for(let i=0;i<count;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const n=i%slots.length,j=n+seed%(slots.length-n);
    [slots[j],slots[n]]=[slots[n],slots[j]];
    const k=slots[n],x=k%roads.w+.27+(seed%5)*.11,y=Math.floor(k/roads.w)+.29+(i%4)*.14;
    sim.pedestrians.push({id:i,x,y,prevX:x,prevY:y,dir:i%2?1:-1,role:4,heading:seed%4});
  }
}

export function scanStreets(sim){
  const threats=new Neighbours();
  for(const d of sim.zones)for(const u of d.locals||[])threats.add(u);
  for(const u of sim.groups)if(u.depart<=sim.time)threats.add(u);
  sim.threats=threats;
  for(const post of sim.posts.values())post.pressure=Math.max(0,post.pressure-.23);
  const tank=sim.tank;
  if(tank&&!tank.target&&!tank.arriving&&sim.time>=tank.born+2&&sim.time>=(tank.scan||0)){
    const d=tank.zone,index=d.locals.indexOf(tank);
    tank.scan=sim.time+5;
    if(index<0||!d.heat)return;
    const destinations=sim.zones.filter(z=>z!==d&&z.street&&(z.controlled||z.forming||z.inside));
    destinations.sort((a,b)=>distance(tank,a.street)-distance(tank,b.street));
    const target=destinations.find(z=>streetPath(d.roads,tank,z.street));
    if(!target)return;
    d.locals.splice(index,1);
    Object.assign(tank,{target,depart:sim.time,done:false,route:null,goal:null,speed:.88,count:1});
    sim.groups.push(tank);
  }
}

function reset(u){
  u.prevX=u.x;u.prevY=u.y;u.action=null;u.retreat=false;
}

// Шаг назад возможен только по улице и в пределах своей стороны оцепления.
function evade(sim,u,enemy,speed){
  const roads=sim.zones[0].roads;
  if(!roads)return;
  const gap=distance(u,enemy);
  if(gap<=touch)return;
  let best=gap,goal=null;
  const angle=Math.atan2(u.y-enemy.y,u.x-enemy.x);
  // У фасада прямой шаг назад часто невозможен. Проверяем также направления
  // вдоль улиц и выбираем место по расстоянию до всей ближайшей толпы.
  for(const a of [angle,angle+.72,angle-.72,0,Math.PI/2,Math.PI,-Math.PI/2]){
    const p={x:u.x+speed*Math.cos(a),y:u.y+speed*Math.sin(a)};
    if(!clearStreet(roads,u,p,sim.posts)||roadPost(sim,u,p))continue;
    if(u.guard&&distance(p,u.anchor)>1.24)continue;
    const near=sim.threats.nearest(p,gap+speed,roads,{posts:sim.posts});
    const space=near?distance(near,p):gap+speed;
    if(space>best){goal=p;best=space;}
    if(best>=gap+speed-.001)break;
  }
  if(goal){
    u.x=goal.x;u.y=goal.y;u.retreat=true;
    u.route=null;u.segment=null;u.trackEnd=null;u.goal=null;
  }
}

export const safeGap=u=>u.role===2?1.85:1.52;

export function avoidThreat(sim,u) {
  const roads=sim.zones[0].roads;
  u.retreat=false;
  if(!roads)return false;
  const enemy=sim.threats.nearest(u,safeGap(u),roads,{posts:sim.posts});
  if(!enemy)return false;
  evade(sim,u,enemy,u.role===2?.91:.68);
  u.dir=direction(u,enemy);
  return true;
}

export function moveResidents(sim){
  const roads=sim.zones[0].roads;
  admissions(sim);
  sim.indoorResidents=0;
  for(const u of sim.pedestrians)if(u.shelter?.controlled)sim.indoorResidents++;
  for(const u of sim.guards){
    reset(u);
    const enemy=sim.threats.nearest(u,3.3,roads);
    u.covering=!!enemy;
    if(enemy)u.dir=direction(u,enemy);
    if(!avoidThreat(sim,u)&&distance(u,u.anchor)>.02){
      if(clearStreet(roads,u,u.anchor))walk(u,u.anchor,.34);
      else advance(u,u.anchor,roads,.85,sim.traffic);
    }
  }
  for(const u of sim.pedestrians){
    reset(u);
    u.waitingAt=null;
    if(u.shelter?.controlled){seekShelter(sim,u,walk);continue;}
    if(u.shelter){u.shelter=null;u.indoors=false;u.goal=null;u.seeking=true;}
    const enemy=sim.threats.nearest(u,2.8,roads,{posts:sim.posts});
    if(enemy){
      u.fleeing=(u.fleeing||0)+1;
      const speed=u.fleeing===1&&distance(u,enemy)<.75?.66:u.fleeing<=3?1.08:.86;
      evade(sim,u,enemy,speed);
      u.goal=null;u.inspect=0;u.seeking=true;
      continue;
    }
    u.fleeing=0;
    if(seekShelter(sim,u,walk))continue;
    const zone=sim.zoneAt(u);
    if((sim.time+u.id)%13<2&&!zone?.heat)continue;
    if(!u.goal){
      const offset=(u.id*7+sim.time)%9===0?1:0;
      for(const delta of [offset,1-offset,-1,2]){
        const k=(u.heading+delta+4)%4,p=adjacent(roads,u,k);
        if(!p||roadPost(sim,u,p)||sim.zoneAt(p)?.heat&&sim.zoneAt(p)!==zone)continue;
        u.heading=k;u.goal=p;break;
      }
    }
    if(!u.goal)continue;
    if(roadPost(sim,u,u.goal)||sim.threats.nearest(u.goal,1.15,roads)){
      u.goal=null;
      continue;
    }
    walk(u,u.goal,zone?.heat ? .64 : .32+u.id%5*.055);
  }
}

function inhabitant(sim,d,targets){
  const id=++sim.serial,streets=sim.time&&d.entries?.length?d.entries:d.streets;
  for(let i=0;i<Math.max(1,Math.min(16,streets.length));i++){
    const cell=streets.length?streets[(id*7+Math.floor(id/3)+i)%streets.length]:d.street||d;
    const x=cell.x+((id+i)%5-2)*.145,y=cell.y+((id*3+i*5)%7-3)*.095;
    if(d.roads&&targets.nearest({x,y},sim.time===0?.45:.64,d.roads))continue;
    if(d.locals.some(u=>(u.x-x)**2+(u.y-y)**2<.09))continue;
    return {id,x,y,prevX:cell.entry?.x??x,prevY:cell.entry?.y??y,dir:id%2?1:-1,rest:id%3,born:sim.time};
  }
}

function pursue(sim,u,targets,range){
  const roads=sim.zones[0].roads;
  const start=u.prevTrack||u;
  const seen=targets.nearest(start,range,roads,{posts:sim.posts});
  if(!seen)return false;
  // Смотрим, кто был рядом в начале шага. Если человек уже скрылся за
  // поворотом, идём к последней видимой точке, не срезая угол через дом.
  const end=seen.person&&locate(seen.person,1);
  const goal=end&&clearStreet(roads,start,end,sim.posts)?end:seen;
  const gap=distance(start,goal);
  const pace=u.tank?.86:roads?.91+u.id%4*.06:.52+u.id%4*.075;
  u.x=start.x;u.y=start.y;
  u.chasing=true;u.goal=null;u.rest=0;u.route=null;u.trackEnd=null;
  u.waiting=false;u.yielding=false;
  walk(u,goal,Math.min(Math.max(0,gap-.16),pace));
  u.reaching=distance(u,goal)<.72;
  return true;
}

function wander(sim,d,u,targets){
  if(u.arriving){
    u.arriving=false;u.segment=null;u.prevTrack=u.trackEnd;u.trackEnd=null;
  }else u.prevTrack=null;
  reset(u);u.hit=null;u.chasing=false;u.reaching=false;u.turnedAt=null;u.before=null;
  const roads=d.roads;
  if(pursue(sim,u,targets,u.tank?5:roads?3.7:2.6))return;
  if(!roads&&u.rest>0){u.rest--;return;}
  if(!u.goal){
    let best=-Infinity,heading;
    for(let i=0;i<4;i++){
      const k=(u.id*7+sim.time+i)%4;
      const p=roads?adjacent(roads,u,k):{x:u.x+Math.cos(k*1.57),y:u.y+Math.sin(k*1.57)};
      if(!p||roads&&sim.zoneAt(p)!==d||!roads&&distance(p,d)>2.5)continue;
      if(!roads){u.goal=p;break;}
      const reverse=(k+2)%4===u.heading;
      const score=(k===u.heading?.9:reverse?-2.8:0)-sim.packDensity[tile(roads,p)]*1.35+
        ((u.id*17+sim.time*3+k*11)%23)/23;
      if(score>best){best=score;u.goal=p;heading=k;}
    }
    if(u.goal&&roads){u.heading=heading;sim.packDensity[tile(roads,u.goal)]++;}
  }
  if(u.goal)walk(u,u.goal,u.tank?.53:roads ? .61+u.id%5*.071 : .26+u.id%5*.055);
  if(!u.goal)u.rest=(sim.time+u.id)%3;
}

// В соседний квартал выбегают конкретные жители очага. На развилках
// выбирают разные дороги, предпочитая ещё не занятые улицы.
export function disperse(sim,d){
  if(!d.exits.length||!d.locals.length||d.heat<.49||sim.time<d.nextRun||sim.time-d.outbreakAt<3)return;
  d.nextRun=sim.time+Math.max(5,Math.round(9-d.heat*4))+Math.floor(d.shield*4);
  const exits=[];
  for(const exit of d.exits){
    const zone=sim.zoneAt(exit.outside);
    if(!zone)continue;
    const score=(zone.controlled?1.6:0)-zone.heat*4-zone.incoming*2+
      Math.min(1,zone.people/250)+(sim.time-(exit.used??-10))*.07+sim.rand()*.9;
    exits.push({exit,zone,score});
  }
  const count=Math.min(exits.length,1+Number(d.heat>.66)+Number(d.heat>.91),Math.ceil(d.locals.length/4));
  for(let i=0;i<count;i++){
    exits.sort((a,b)=>b.score-a.score);
    const {exit,zone}=exits.shift();
    let best=Infinity,index=-1;
    for(let j=0;j<d.locals.length;j++){
      const u=d.locals[j];
      if(u.turnedAt!=null||u.reaching||u.arriving||u.tank||u.born===sim.time)continue;
      const cost=distance(u,exit.inside)+(u.chasing?1:0);
      if(cost<best){best=cost;index=j;}
    }
    if(index<0)break;
    const post=sim.posts.get(exit.key);
    const size=post&&!post.open&&post.zone===zone?Math.min(5,Math.ceil(d.locals.length/3)):1;
    for(let n=0;n<size;n++){
      if(n){
        index=-1;best=Infinity;
        for(let j=0;j<d.locals.length;j++){
          const other=d.locals[j],gap=distance(other,exit.inside);
          if(!other.tank&&!other.arriving&&!other.reaching&&other.turnedAt==null&&other.born!==sim.time&&gap<best){best=gap;index=j;}
        }
        if(index<0)break;
      }
      const u=d.locals.splice(index,1)[0];
      Object.assign(u,{zone:d,target:zone,exit,depart:sim.time,count:1,speed:1.04+u.id%7*.07,
        done:false,route:null,goal:null,prevX:u.x,prevY:u.y,hit:null,treated:0});
      exit.used=sim.time;zone.incoming++;sim.groups.push(u);
    }
    for(const choice of exits)if(choice.zone===zone)choice.score-=4;
  }
}

function streetActors(sim){
  const actors=sim.teams.filter(u=>!u.air&&!u.inCar&&!u.onRoof&&!u.down&&!(u.climb&&u.climb<sim.time)
    &&u.state!=='standby'&&u.state!=='infected'&&u.state!=='dead');
  for(const u of sim.pedestrians)if(!u.shelter&&!u.indoors)actors.push(u);
  for(const c of sim.columns){
    if(!c.people||c.protected)continue;
    const waiting=c.count-(c.flight?.load||0);
    for(let i=0;i<waiting;i++){
      const person=c.people[i];
      const pos=c.progress-person.offset/Math.max(1,c.path.length-1);
      if(pos<0)break;
      Object.assign(person,lane(c.path,pos,person.lane));
      person.column=c;person.role=4;
      actors.push(person);
    }
  }
  for(const u of actors)u.action=null;
  return actors;
}

function locate(u,f){
  if(!u.column)return motionAt(u,f);
  const c=u.column;
  const pos=c.previous+(c.progress-c.previous)*f-u.offset/Math.max(1,c.path.length-1);
  return pos<0?null:lane(c.path,pos,u.lane);
}

function turn(sim,victim,point,enemy,f,surrounded){
  const d=sim.zoneAt(point)||enemy.zone;
  if(!d)return;
  const fatal=victim.role<3&&(enemy.tank||surrounded||victim.risk>=.75);
  victim.state=fatal?'dead':'infected';victim.risk=1;victim.patient=null;
  victim.infectedAt=sim.time;
  if(victim.role<3){
    sim.casualties[victim.role][victim.state]++;
    if(sim.time-(sim.lastBite??-5)>=5){
      sim.lastBite=sim.time;
      const name=['Боец S.T.A.R.S.','Полицейский','Медик'][victim.role];
      sim.report('casualty',name+(fatal?' погиб':' заражён')+' в квартале '+d.name+(victim.guard?' на КПП.':'.'),point);
    }
    if(fatal){
      victim.hit=f;
      sim.fallen.push(victim);
      return;
    }
  }
  if(victim.column){
    const c=victim.column;
    c.count--;c.source.reserved--;sim.reserved--;
    if(!c.count)c.done=true;
  }
  if(victim.role===4){
    sim.loss=Math.min(1-(sim.saved+sim.reserved+sim.indoorResidents)/sim.population,sim.loss+1/sim.population);
  }
  if(!d.heat)d.heat=.12;
  const u={...point,id:++sim.serial,prevX:point.x,prevY:point.y,dir:direction(point,enemy),formerRole:victim.role,
    turnedAt:f,before:victim,rest:0};
  d.locals.push(u);
}


// Проверяем пересечение траекторий внутри секунды. Встреча в начале такта
// важнее последующего попадания. Уже упавший персонаж больше не опасен.
function encounters(sim,actors,infected){
  if(!infected.length||!actors.length&&!sim.apc?.duty)return;
  const roads=sim.zones[0].roads;
  const active=actors.filter(u=>u.role<2&&sim.weights[u.role]>0);
  if(sim.apc?.duty)active.push(sim.apc);
  // Исключаем дальних пешеходов из десяти промежуточных проверок.
  // Колонны и службы могут проходить несколько клеток за такт.
  let candidates=actors;
  if(roads){
    const near=sim.contactArea??=new Uint8Array(roads.w*roads.h);
    near.fill(0);
    for(const z of infected){
      const x=Math.floor(z.x),y=Math.floor(z.y);
      const r=z.segment?3:2;
      for(let j=Math.max(0,y-r);j<=Math.min(roads.h-1,y+r);j++)
        near.fill(1,j*roads.w+Math.max(0,x-r),j*roads.w+Math.min(roads.w,x+r+1));
    }
    candidates=actors.filter(u=>u.role!==4||u.column||near[tile(roads,u)]);
  }
  const samples=10;
  for(let i=0;i<=samples;i++){
    const f=i/samples;
    const threats=new Neighbours();
    for(const z of infected){
      if(z.hit!=null&&z.hit<=f)continue;
      const p=motionAt(z,f);
      p.actor=z;
      threats.add(p);
    }
    if(!threats.cells.size)break;
    if(roads)for(const u of candidates){
      if(lost(u))continue;
      const p=locate(u,f);
      if(!p)continue;
      const enemy=threats.nearest(p,touch,roads,{posts:sim.posts});
      if(enemy){
        const surrounded=u.role<3&&!!threats.nearest(p,.8,roads,{ignore:enemy,posts:sim.posts});
        turn(sim,u,p,enemy.actor,f,surrounded);
      }
    }
    if(i>8)continue;
    for(const u of active){
      if(u.action||lost(u)||u.recoverUntil>sim.time)continue;
      const p=locate(u,f);
      const target=threats.nearest(p,u.guard?3.35:3.05,roads,{unclaimed:true});
      if(!target)continue;
      const actor=target.actor;
      const start=f+.02+((u.id*7+sim.time*3)%5)*.012;
      const hit=Math.min(.99,start+.08+.025*distance(target,p));
      impact(sim,actor,hit);
      actor.dir=direction(target,p);
      // Несколько вспышек в одной анимации. Исход встречи учитываем один раз.
      const shots=u.role===0?3+((u.id+actor.id+sim.time)&1):1;
      const gap=.083;
      u.action={actor,start,hit,shots,gap,end:hit+(shots-1)*gap+.16};
      u.recoverUntil=sim.time+(u.role===1&&!u.guard?2:1);
      u.dir=direction(p,target);
    }
  }
  for(const c of sim.columns)if(c.people)c.people=c.people.filter(u=>u.state!=='infected');
  sim.columns=sim.columns.filter(c=>!c.done);
  sim.pedestrians=sim.pedestrians.filter(u=>u.state!=='infected');
  for(const post of sim.posts.values())if(!post.open&&post.staff.every(lost)){
    post.open=true;post.breach=sim.time+6;
  }
  sim.teams=sim.teams.filter(u=>!lost(u));
  sim.guards=sim.guards.filter(u=>!lost(u));
  for(const u of sim.teams)if(u.patient&&lost(u.patient))u.patient=null;
}

function advanceGroups(sim,targets,power,delivery){
  for(const g of sim.groups)if(g.depart<=sim.time){
    if(delivery>0)g.treated=(g.treated||0)+delivery*(g.yielding ? .4 : 1);
    g.chasing=false;g.reaching=false;
    if(g.treated>=1.55&&!g.tank)g.hit=.38;
    else if(g.target.roads&&pursue(sim,g,targets,1.35)){
      // На следующем шаге маршрут продолжится от места встречи.
      g.arriving=!!g.exit&&sim.zoneAt(g)===g.target;
    }else moveGroup(sim,g,power);
  }
  sim.groups=sim.groups.filter(g=>!g.done);
}

export function updateStreetLife(sim,power,delivery=0){
  // Позднее попадание не обрывает анимацию падения на границе секунды.
  sim.fallen=(sim.fallen||[]).filter(u=>u.hit>.54);
  for(const u of sim.fallen){
    u.restingPoint=motionAt(u,u.hit);
    u.hit--;
  }
  const actors=streetActors(sim);
  const targets=new Neighbours();
  for(const a of actors){
    const start=locate(a,0);
    if(start){
      start.person=a;
      targets.add(start);
    }
    if(!start||distance(start,a)>.4)targets.add(a);
  }
  const infected=[];
  const roads=sim.zones[0].roads;
  if(power)advanceGroups(sim,targets,power,delivery);
  releaseTank(sim);
  if(roads){
    const density=sim.packDensity??=new Uint16Array(roads.w*roads.h);
    density.fill(0);
    for(const d of sim.zones)for(const u of d.locals||[])density[tile(roads,u.goal||u)]++;
  }
  for(const d of sim.zones){
    const people=d.locals??=[];
    if(!d.heat){
      for(const u of people){
        u.prevX=u.x;u.prevY=u.y;u.hit=.12+u.id%5*.05;
        if(u.tank)removeTank(sim,u);
        sim.fallen.push(u);
      }
      people.length=0;
      d.nextSpawn=null;
      d.nextRun=null;
      continue;
    }
    // Начальная волна плотнее в жилых районах. Следующую волну отделяет
    // пауза, поэтому обезвреженные заражённые не возрождаются каждый такт.
    const wanted=Math.ceil(d.heat*(26+Math.min(15,d.people/14)));
    if(d.nextSpawn==null||sim.time>=d.nextSpawn){
      const amount=d.nextSpawn==null?wanted:Math.min(Math.ceil(7*d.heat),wanted-people.length);
      for(let i=0;i<amount;i++){
        const actor=inhabitant(sim,d,targets);
        if(actor)people.push(actor);
      }
      d.nextSpawn=sim.time+2;
    }
    for(const u of people){
      u.zone=d;
      if(sim.time>0&&u.born!==sim.time)wander(sim,d,u,targets);
      infected.push(u);
    }
  }
  for(const g of sim.groups)if(g.depart<=sim.time){
    g.zone=sim.zoneAt(g)||g.target;
    infected.push(g);
  }
  if(sim.time>0){
    roofWatch(sim,infected);
    airSupport(sim,infected);
    thunderboltStep(sim,infected,actors);
    encounters(sim,actors,infected);
  }
  for(const u of infected){
    if(u.hit!=null){
      if(u.tank)removeTank(sim,u);
      sim.fallen.push(u);
      if(u.zone?.heat)u.zone.heat=Math.max(0,u.zone.heat-.012);
      if(u.target)u.done=true;
    }else if(!u.target&&roads&&u.chasing){
      // Перенос после общего шага исключает повторное движение в новом квартале.
      const next=sim.zoneAt(u);
      if(next&&next!==u.zone){
        if(!next.heat){next.heat=.085;next.nextSpawn=sim.time+4;}
        next.locals.push(u);
        u.zone=next;
      }
    }else if(u.arriving){
      if(u.exit&&!u.target.heat)u.target.nextSpawn=sim.time+4;
      u.target.heat=clamp(u.target.heat+(u.exit?.085:.18)*(1-u.target.shield));
      if(u.exit||u.tank){
        u.zone=u.target;u.zone.locals.push(u);
        u.target=null;u.goal=null;u.exit=null;
      }
      u.done=true;
    }
  }
  for(const d of sim.zones){
    if(d.locals.length)d.locals=d.locals.filter(u=>u.hit==null&&(!u.zone||u.zone===d));
    if(d.roads&&!d.locals.length&&d.heat<.2&&d.nextSpawn>sim.time)d.heat=0;
  }
  sim.groups=sim.groups.filter(u=>!u.done);
}

export function streetPosition(u,f){
  if(u.restingPoint)return u.restingPoint;
  if(u.before&&f<u.turnedAt)return locate(u.before,f)||u;
  return motionAt(u,Math.min(f,u.hit??1));
}
