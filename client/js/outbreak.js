import { connected, roadPost, syncPosts } from './quarantine.js';
// Состояние операций не зависит от камеры. Время измеряется в шагах Dispatch.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const limit=(n,max)=>Math.max(0,Math.min(max,n));
const nearest=(list,p)=>list.reduce((best,d)=>!best||distance(d,p)<distance(best,p)?d:best,null);
const between=(a,b,f)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});
export const zoneColors={red:'#ff544c',yellow:'#ffc548',green:'#56d5a5'};

export function updatePerimeter(sim) {
  for(const d of sim.zones) {
    const prior=d.color;
    d.color=d.heat>0?'red':d.cooldown>sim.time||d.near.some(n=>n.heat>0)?'yellow':'green';
    if(prior!=='red'&&d.heat)d.outbreakAt=sim.time;
    if(prior==='red' && !d.heat) {
      d.cooldown=sim.time+6;
      d.color='yellow';
      d.cleared=sim.time;
      if(sim.time-sim.lastClear>=5) {
        sim.lastClear=sim.time;
        sim.report('cleared','Квартал '+d.name+' зачищен. Спасатели проверяют дома.',d);
      }
    }
    if(d.color==='green') {d.pressure=0;d.breach=0;}
    d.checkpoint=!d.roads&&d.color==='yellow' && d.breach<=sim.time && sim.weights[1]>0;
  }
  syncPosts(sim);
}

// Группа остаётся у границы, пока её не рассеют или не произойдёт прорыв.
export function moveGroup(sim,g,p) {
  const d=g.target;
  if(d.roads){
    g.waiting=false;
    g.arriving=advance(g,g.exit?.outside||d.street||d,d.roads,g.speed||1.3,sim.traffic,(a,b)=>{
      const post=roadPost(sim,a,b);
      if(!post||post.open)return false;
      g.waiting=true;
      post.pressure+=g.tank?3:1;
      if(post.pressure>=3){
        post.open=true;post.breach=sim.time+6;post.pressure=0;
        sim.report('breach','Прорыв на выезде из '+post.zone.name+'. Патруль запрашивает помощь.',post);
        g.waiting=false;
        return false;
      }
      return true;
    });
    if(g.exit&&g.route==null){
      // Несвязанные улицы бывают даже внутри квартала. Оставляем жителя
      // там, где он был, чтобы он мог попробовать другой выезд.
      g.done=true;g.target=null;g.goal=null;g.exit=null;
      g.zone.locals.push(g);
    }
    return;
  }
  if(!d.checkpoint)g.waiting=false;
  const destination=d.checkpoint?g.gate:d.street||d;
  if(!advance(g,destination,d.roads,g.speed||1.3,sim.traffic))return;
  if(d.checkpoint) {
    g.waiting=true;
    d.pressure+=g.id?6:g.count;
    if(d.pressure<20+Math.round(45*p[1])) {
      if(g.id){
        g.held=(g.held||0)+1;
        g.done=g.held>=Math.max(2,5-Math.floor(p[1]*7));
        return;
      }
      g.count-=Math.ceil(1+p[1]*5);
      g.done=g.count<=0;
      return;
    }
    d.checkpoint=false;d.breach=sim.time+6;d.pressure=0;
    sim.report('breach','Блокпост '+d.name+' потерян. Штаб перенаправляет ближайший патруль.',g);
    const patrol=nearest(sim.teams.filter(u=>!u.guard&&u.role===1&&!['infected','evacuating'].includes(u.state)),d);
    if(patrol){patrol.target=d;patrol.reinforce=sim.time+6;}
    return;
  }
  g.done=true;
  d.heat=limit(d.heat+(g.id ? .18 : .38)*(1-d.shield),1);
}

function safeLanding(sim,source) {
  const sites=sim.zones.filter(d=>d.color==='green' && d.pad && !sim.flights.some(f=>f.zone===d));
  return nearest(sites,source);
}

const available=u=>u.role===0&&!u.guard&&!u.sniper&&!u.air&&!u.yard&&
  (u.depot?u.state==='standby':u.state==='patrol'&&!u.covering&&!u.retreat);
function landingStreet(sim,zone){
  const center=zone.street||zone;
  if(!zone.roads||!sim.threats)return center;
  const spare=zone.streets.filter(p=>!sim.threats.nearest(p,1.7,zone.roads));
  return nearest(spare,center)||center;
}
function send(sim,kind,zone,unit=null) {
  const end=kind==='drop'?landingStreet(sim,zone):zone.pad;
  const start=unit?{x:unit.x,y:unit.y}:sim.base;
  const duration=Math.max(4,Math.ceil(distance(start,end)/4));
  const f={kind,zone,unit,start,end,duration,age:0,stay:8,load:0,phase:'in',...between(start,end,0)};
  sim.flights.push(f);
  if(unit){
    f.crew=sim.teams.filter(u=>available(u)&&u.depot===unit.depot&&distance(start,u)<1.5).slice(0,3);
    for(const member of f.crew){member.air=f;member.state='air';}
  }
  sim.report('flight',kind==='drop'?'Борт S.T.A.R.S. направлен в '+zone.name+'.':'Открыта площадка '+zone.name+'. Место посадки — '+end.label+'.',end);
  return f;
}

function safeCount(sim,source) {
  return Math.max(0,Math.floor(Math.min(source.people*(1-source.evac)-source.reserved,
    sim.population*(1-sim.loss)-sim.saved-sim.reserved-(sim.indoorResidents||0))+1e-6));
}

// Маршрут рассчитывается при выходе колонны или смене убежища.
export function streetPath(map,start,end,closed=()=>false) {
  if(!map)return [start,end];
  const {w,h,road}=map;
  const tile=p=>Math.floor(p.y)*w+Math.floor(p.x);
  const a=tile(start),b=tile(end);
  if(!road[a]||!road[b])return [start,end];
  const parent=new Int32Array(w*h).fill(-1),queue=[a];
  parent[a]=a;
  for(let i=0;i<queue.length&&parent[b]<0;i++){
    const k=queue[i];
    for(const n of [k+w,k+1,k-w,k-1]){
      if(parent[n]>=0||!connected(map,k,n))continue;
      if(closed(n%w,Math.floor(n/w)))continue;
      parent[n]=k;queue.push(n);
    }
  }
  if(parent[b]<0)return null;
  const path=[];
  for(let k=b;k!==a;k=parent[k])path.push({x:k%w+.5,y:Math.floor(k/w)+.5});
  path.push(start);
  return path.reverse();
}

export function along(path,progress) {
  const pos=limit(progress,1)*(path.length-1),i=Math.floor(pos);
  return between(path[i],path[i+1]||path[i],pos-i);
}

// На один шаг резервируем пройденные отрезки улиц. Встречное движение
// использует противоположную сторону. Поперечный поток ждёт на перекрёстке.
export class StreetTraffic {
  constructor(){this.cells=new Map();}
  claim(unit,a,b) {
    const dx=b.x-a.x,dy=b.y-a.y;
    if(Math.hypot(dx,dy)<.001)return true;
    const direction=Math.abs(dx)>Math.abs(dy)?Math.sign(dx):2*Math.sign(dy);
    const key=p=>Math.floor(p.x)+65536*Math.floor(p.y);
    const first=key(a),last=key(b);
    for(const k of [first,last]){
      const entries=this.cells.get(k);
      if(entries?.some(e=>{
        if(e.unit===unit||e.direction===-direction)return false;
        // За напарником можно войти на уже пройденный отрезок, но только
        // если он успел освободить место и не меняет направление движения.
        const follows=unit.patrolId!=null&&unit.patrolId===e.unit.patrolId&&e.direction===direction;
        return !follows||distance(e.unit,b)<1.12;
      }))return false;
    }
    for(const k of first===last?[first]:[first,last]){
      if(!this.cells.has(k))this.cells.set(k,[]);
      this.cells.get(k).push({unit,direction});
    }
    return true;
  }
}

// Бойцы в пределах квартала подстраиваются друг под друга. У каждого
// остаётся собственный маршрут. Отставший может присоединиться к другой паре.
export function patrols(teams){
  const packs=[],membership=new Map();
  for(const u of teams){
    if(u.role!==0||u.guard||u.air||u.sniper||u.state==='standby'||u.state==='leaving'||u.state==='infected'||u.state==='evacuating'){
      u.patrolId=null;
      continue;
    }
    let best=null,score=Infinity;
    for(const pack of packs){
      if(pack.members.length>=3)continue;
      const gap=distance(u,pack.leader);
      const together=u.patrolId===pack.leader.id;
      if(gap>(together?6:3.3))continue;
      const cost=gap-(together?3:0);
      if(cost<score){score=cost;best=pack;}
    }
    if(!best){
      best={leader:u,members:[],stretch:0};
      packs.push(best);
    }
    best.members.push(u);
    best.stretch=Math.max(best.stretch,distance(u,best.leader));
    u.patrolId=best.leader.id;
    membership.set(u,best);
  }
  return membership;
}

// Свободная позиция рядом с очагом, на улице со стороны подхода.
export function postFor(unit,zone,teams,leader) {
  const center=zone.street||zone;
  if(!zone.roads)return center;
  if(unit.postZone===zone&&unit.post)return unit.post;
  const {w,h,road}=zone.roads;
  const used=teams.filter(u=>u!==unit&&!u.air&&u.target===zone&&u.postZone===zone);
  const slots=[];
  for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
    for(const radius of [.56,1.12,1.68]){
      const x=center.x+dx*radius,y=center.y+dy*radius;
      if(x<0||y<0||x>=w||y>=h||!road[Math.floor(y)*w+Math.floor(x)])break;
      const margin=unit.role===0?.31:.22;
      for(const side of [-margin,margin]){
        const p={x:x-dy*side,y:y+dx*side};
        if(used.every(u=>distance(u.post,p)>.39))slots.push(p);
      }
    }
  }
  unit.postZone=zone;
  unit.post=nearest(slots,leader?.postZone===zone?leader.post:unit)||center;
  return unit.post;
}

export function lane(path,progress,width=.22) {
  const p=along(path,progress);
  const lead=.18/Math.max(1,path.length-1);
  const a=along(path,progress-lead),b=along(path,progress+lead);
  const scale=width/Math.max(.001,distance(a,b));
  return {x:p.x-(b.y-a.y)*scale,y:p.y+(b.x-a.x)*scale};
}

// Строим траекторию один раз за такт. Сохраняем полосу на границе тактов,
// скругляем повороты и измеряем длину каждого отрезка, включая неполные.
function prepareMotion(u,roads) {
  const path=u.segment,last=path.length-1;
  const start=u.trackEnd||path[0];
  const nodes=[{...start,length:0}];
  // На прямом участке спецназ держится у фасада. У перекрёстков сохраняем
  // прежнюю сторону, чтобы не перебегать с одного тротуара на другой.
  let width=u.armor?0:u.car?.08:.22;
  if(u.role===0&&last&&!u.car){
    const a=path[0],b=path[1],x=Math.floor(a.x),y=Math.floor(a.y);
    const dx=Math.abs(b.x-a.x)>Math.abs(b.y-a.y)?Math.sign(b.x-a.x):0;
    const dy=dx?0:Math.sign(b.y-a.y);
    const side=s=>{
      const i=x-dy*s,j=y+dx*s,k=i+j*roads.w;
      if(i<0||j<0||i>=roads.w||j>=roads.h)return 0;
      return roads.at?.[k]>=0?2:roads.road[k]?0:1;
    };
    const left=side(-1),right=side(1);
    if(left!==right)u.edge=right>left?1:-1;
    width=.32*(u.edge||1);
  }
  const onStreet=t=>lane(path,t,width);
  function push(p) {
    const prev=nodes.at(-1),len=distance(prev,p);
    if(len>.00001)nodes.push({...p,length:prev.length+len});
  }
  for(let i=1;i<last;i++){
    const a=path[i-1],b=path[i],c=path[i+1];
    const p=onStreet(i/last);
    const incoming=between(p,onStreet((i-.45)/last),.55);
    const outgoing=between(p,onStreet((i+.45)/last),.55);
    if((b.x-a.x)*(c.y-b.y)!==(b.y-a.y)*(c.x-b.x)){
      push(incoming);
      push(between(p,between(incoming,outgoing,.5),.5));
      push(outgoing);
    }else push(p);
  }
  if(last)push(u.route.length?onStreet(1):path[last]);
  u.motion=nodes;
  u.trackEnd={x:nodes.at(-1).x,y:nodes.at(-1).y};
}

export function motionAt(u,f) {
  if(!u.segment||!u.motion){
    const from=u.prevTrack||{x:u.prevX??u.x,y:u.prevY??u.y};
    return between(from,u.trackEnd&&u.prevX===u.x&&u.prevY===u.y?u.trackEnd:u,f);
  }
  const path=u.motion,total=path.at(-1).length;
  // Только перед остановкой плавно замедляемся.
  const stop=Math.max(0,(f-.7)/.3);
  const progress=u.route.length?f:f+.3*stop*stop*(1-stop);
  const dist=total*progress;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if(dist<=b.length)return between(a,b,(dist-a.length)/(b.length-a.length));
  }
  return {x:path.at(-1).x,y:path.at(-1).y};
}

export function advance(unit,goal,roads,speed,traffic,blocked) {
  unit.segment=null;
  unit.yielding=false;
  if(!roads) {
    const k=Math.min(1,speed/Math.max(.01,distance(unit,goal)));
    Object.assign(unit,between(unit,goal,k));
    return k===1;
  }
  if(unit.goal!==goal || !unit.route) {
    unit.goal=goal;
    const start={x:unit.x,y:unit.y};
    const path=streetPath(roads,start,goal);
    if(!path){unit.route=null;unit.yielding=true;return false;}
    unit.route=path.slice(1);
    if(!unit.route.length||distance(unit.route.at(-1),goal)>.001)unit.route.push(goal);
  }
  unit.segment=[{x:unit.x,y:unit.y}];
  while(unit.route.length && speed>0){
    const next=unit.route[0],len=distance(unit,next);
    if(len<.00001){unit.route.shift();continue;}
    const pos=between(unit,next,len>speed?speed/len:1);
    if(blocked?.(unit,pos)){unit.yielding=true;break;}
    if(traffic&&!traffic.claim(unit,unit,pos)){unit.yielding=true;break;}
    unit.x=pos.x;unit.y=pos.y;unit.segment.push(pos);
    if(len<=speed)unit.route.shift();
    speed-=len;
  }
  prepareMotion(unit,roads);
  return !unit.route.length;
}

export function borderPost(d,n) {
  const x=d.i!==n.i?Math.max(d.i,n.i)*d.size:(n.x+d.x)/2;
  const y=d.j!==n.j?Math.max(d.j,n.j)*d.size:(n.y+d.y)/2;
  if(!d.roads)return {x,y};
  const {w,h,road}=d.roads;
  for(let i=0;i<d.size;i++)for(const sign of [-1,1]){
    const a=d.i===n.i?Math.floor(x)+i*sign:x;
    const b=d.j===n.j?Math.floor(y)+i*sign:y;
    if(a>=0&&a<w&&b>=0&&b<h&&road[b*w+a])return {x:a+.5,y:b+.5};
  }
  return d.street||n.street||{x,y};
}

function routeColumn(sim,c) {
  const red=sim.zones.filter(d=>d!==c.source&&d!==c.dest&&(d.heat||d.controlled));
  const size=c.source.size;
  const blocked=new Set(red.map(d=>d.i+65536*d.j));
  const closed=(x,y)=>blocked.has(Math.floor(x/size)+65536*Math.floor(y/size));
  c.path=streetPath(c.source.roads,c.start,c.dest.street||c.end,closed);
  if(!c.path)return false;
  const crossing=c.path.findIndex((p,i)=>i>0&&roadPost(sim,c.path[i-1],p)?.zone===c.dest);
  c.entrance=crossing>0?roadPost(sim,c.path[crossing-1],c.path[crossing]):null;
  if(c.dest.controlled&&!c.entrance)return false;
  c.stop=crossing>0?(crossing-.7)/(c.path.length-1):.44;
  c.gate=along(c.path,c.stop);
  c.checked=false;c.waiting=false;c.wait=0;
  c.progress=0;c.previous=0;
  c.travel=Math.max(3,Math.min(16,Math.ceil(Math.max(c.path.length-1,distance(c.start,c.end))/2)));
  return true;
}

function column(sim,source,dest,flight) {
  const n=Math.min(flight?24:12,safeCount(sim,source));
  if(!n)return;

  const end=flight?dest.pad:dest.street||dest.clinic||dest;
  const start=source.street||source;

  const c={source,dest,count:n,start,end,age:0,checked:false,delayed:0,
    x:start.x,y:start.y};
  c.people=Array.from({length:n},(_,i)=>({id:i,offset:i*.19,lane:.16+(i*7%5)*.035}));
  if(!routeColumn(sim,c))return;
  source.reserved+=n;sim.reserved+=n;
  sim.columns.push(c);
  if(flight){c.flight=send(sim,'lift',dest);c.flight.column=c;}
  return c;
}

function release(sim,c,rescued) {
  if(c.done)return;
  c.done=true;
  c.source.reserved-=c.count;sim.reserved-=c.count;
  if(rescued) {
    c.source.evac+=c.count/c.source.people;
    sim.saved+=c.count;
    if(c.flight)sim.airSaved+=c.count;
    else sim.footSaved+=c.count;
  }
}

function fly(sim,f) {
  f.age++;
  const {zone,unit,column:c}=f;
  if(f.phase==='in') {
    Object.assign(f,between(f.start,f.end,f.age/f.duration));
    if(f.age>=f.duration) {f.phase='hover';f.age=0;}
  } else if(f.phase==='hover') {
    if(f.kind==='lift' && zone.heat>.42) {
      sim.lost++; f.done=true;
      if(c) release(sim,c,false);
      sim.report('lost','На площадке '+zone.name+' толпа окружила вертолёт. Борт потерян.',f);
      return;
    }
    if(unit && f.age===f.stay) {
      for(const [i,member] of f.crew.entries()){
        member.x=f.end.x+(i-1)*.19;member.y=f.end.y;member.prevX=member.x;member.prevY=member.y;
        member.route=null;member.segment=null;member.trackEnd=null;member.prevTrack=null;
        member.air=null;member.state='patrol';member.target=zone;
        member.landed=sim.time;member.postZone=null;
      }
      sim.report('drop','S.T.A.R.S. высадились в квартале '+zone.name+'.',zone);
    }
    if(c?.arrived&&!c.done&&f.age>=2){
      f.boarding??=f.age;
      f.load=Math.min(c.count,Math.floor(c.count*(f.age-f.boarding)/5));
    }
    if(unit?f.age>=f.stay:!c||c.done||f.load===c.count||f.age>27) {
      if(c&&f.load!==c.count) release(sim,c,false);
      f.hoverTime=f.age;
      f.phase='out';f.age=0;
    }
  } else {
    Object.assign(f,between(f.end,f.start,limit((f.age-1)/f.duration,1)));
    if(f.age>=f.duration+2) {
      if(c&&!c.done&&c.count===f.load) {
        release(sim,c,true);
        sim.report('rescued','Вертолёт из '+zone.name+' доставил в убежище '+f.load+' человек.',zone);
      }
      f.done=true;
    }
  }
}

export function operations(sim,p) {
  sim.arrivals=[];
  for(const f of sim.flights)fly(sim,f);
  sim.flights=sim.flights.filter(f=>!f.done);
  for(const c of sim.columns) {
    c.previous=c.progress;
    if(c.protected&&!c.dest.controlled){
      c.protected=false;c.arrived=false;c.wait=0;
    }
    if(c.done||c.arrived)continue;
    if(c.dest.heat>0||c.entrance&&!c.dest.controlled) {
      if(c.flight) {release(sim,c,false);continue;}
      const next=nearest(sim.shelters,c);
      if(!next){release(sim,c,false);continue;}
      c.dest=next;c.start={x:c.x,y:c.y};c.end=next.street||next.clinic;c.age=0;c.wait=0;
      if(!routeColumn(sim,c)){release(sim,c,false);continue;}
    }
    const check=c.source?.roads?!!c.entrance:c.source?.color!=='green'||c.path.some(p=>sim.zoneAt(p)?.checkpoint);
    c.yielding=false;
    c.sheltering=false;
    if(check&&!c.checked&&c.progress>=c.stop) {
      c.waiting=true;
      if(!(sim.weights[1]||sim.weights[0])||!sim.weights[2])continue;
      c.wait=(c.wait||0)+1;
      if(c.entrance)c.entrance.inspection=Math.max(c.entrance.inspection||0,c.wait);
      if(c.wait>=3){c.checked=true;c.waiting=false;c.wait=0;}
      continue;
    }
    const stop=check&&!c.checked ? c.stop : 1;
    const end=Math.min(stop,c.progress+1/c.travel+1e-10);
    const length=Math.max(1,c.path.length-1);
    // Увидев заражённого впереди, сопровождающий задерживает людей.
    // При появлении патруля колонна продолжает движение.
    const ahead=along(c.path,Math.min(end,c.progress+.6/length));
    const threat=sim.zoneAt(ahead);
    const danger=sim.threats?.nearest(ahead,1.1,c.source?.roads)||threat?.locals?.find(u=>distance(u,ahead)<.72);
    if(danger&&!sim.teams.some(u=>u.role<2&&p[u.role]&&!u.air&&u.state==='combat'&&distance(u,ahead)<1.9)){
      c.sheltering=true;
      if(p[1]&&!c.delayed){
        const patrol=nearest(sim.teams.filter(u=>!u.guard&&u.role===1&&u.state==='patrol'&&!(u.reinforce>sim.time)),ahead);
        if(patrol&&threat){patrol.target=threat;patrol.reinforce=sim.time+5;}
      }
      if(++c.delayed>=5)release(sim,c,false);
      continue;
    }
    c.delayed=0;
    while(c.progress<end){
      const next=Math.min(end,(Math.floor(c.progress*length+1e-8)+1)/length);
      const pos=along(c.path,next);
      if(sim.threats?.nearest(pos,.68,c.source.roads)){
        c.sheltering=true;
        break;
      }
      const zone=sim.zoneAt(pos);
      if(zone!==c.source&&zone?.heat){
        c.start={x:c.x,y:c.y};
        if(!routeColumn(sim,c))release(sim,c,false);
        break;
      }
      if(c.source.roads&&!sim.traffic.claim(c,c,pos)){c.yielding=true;break;}
      c.progress=next;Object.assign(c,pos);
    }
    if(c.progress>=1) {
      c.arrived=true;c.x=c.end.x;c.y=c.end.y;
      if(!c.flight){
        if(c.dest.controlled&&c.checked){c.protected=true;c.housedAt=sim.time;}
        else {sim.arrivals.push(c);release(sim,c,true);}
      }
    }
  }
  sim.columns=sim.columns.filter(c=>!c.done);
  const free=()=>2-sim.lost-sim.flights.length;
  const active=sim.active.sort((a,b)=>b.heat-a.heat);
  if(!active.length)return;
  if(free()>0 && p[0]>0 && sim.time>=sim.nextDrop && !sim.flights.some(f=>f.kind==='drop')) {
    const unit=sim.teams.find(u=>available(u)&&(!u.home?.roads||u.depot||sim.time===1)&&distance(u,active[0])>2);
    if(unit) {
      send(sim,'drop',active[0],unit);
      sim.nextDrop=sim.time+25;
    }
  }
  if(p[2]<=0)return;
  const homes=sim.zones.filter(d=>!d.controlled&&safeCount(sim,d)>0 && !sim.columns.some(c=>c.source===d&&!c.protected));
  const priority=d=>d.heat*12+Math.log(1+d.people)-distance(d,active[0])*.25;
  homes.sort((a,b)=>priority(b)-priority(a));
  if(free()>0 && homes.length && sim.time>=sim.nextLift && !sim.flights.some(f=>f.kind==='lift')) {
    const site=safeLanding(sim,homes[0]);
    if(site) {
      const first=homes.find(home=>column(sim,home,site,true));
      if(first){homes.splice(homes.indexOf(first),1);sim.nextLift=sim.time+18;}
    }
  }
  if(homes.length && sim.time%4===2 && sim.columns.filter(c=>!c.protected).length<6) {
    const first=homes[0];
    const dest=nearest(first.roads?sim.shelters:sim.zones.filter(d=>d!==first&&d.color==='green'&&(d.clinic||d===sim.base)),first);
    if(dest)column(sim,first,dest,null);
  }
}
