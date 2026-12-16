// Улица считается выездом, только если связаны обе клетки по сторонам границы.
const axes=[[1,0],[0,1],[-1,0],[0,-1]];
export function connected(map,a,b){
  const {w,road,kind}=map;
  if(!road[a]||!road[b])return false;
  const dx=Math.abs(a%w-b%w),dy=Math.abs(Math.floor(a/w)-Math.floor(b/w));
  if(dx+dy!==1)return false;
  if(!kind)return true;
  return dx ? kind[a]!==2&&kind[b]!==2 : kind[a]!==1&&kind[b]!==1;
}
export const tile=(map,p)=>Math.floor(p.x)+map.w*Math.floor(p.y);
export const edgeKey=(a,b)=>Math.min(a,b)*2+Number(Math.abs(a-b)>1);

export function streetsIn(zone){
  const {roads,i,j,size}=zone;
  if(!roads)return [];
  const cells=[];
  for(let y=j*size;y<Math.min(roads.h,(j+1)*size);y++){
    for(let x=i*size;x<Math.min(roads.w,(i+1)*size);x++){
      const index=y*roads.w+x;
      if(roads.road[index])cells.push({x:x+.5,y:y+.5,index});
    }
  }
  return cells;
}

export function exitsFor(zone){
  const {roads,i,j,size}=zone;
  if(!roads)return [];
  const exits=[];
  for(const a of zone.streets)for(const [dx,dy] of axes){
    const x=a.x+dx,y=a.y+dy;
    if(x<0||x>=roads.w||y<0||y>=roads.h)continue;
    if(Math.floor(x/size)===i&&Math.floor(y/size)===j)continue;
    const b=a.index+dy*roads.w+dx;
    if(!connected(roads,a.index,b))continue;
    exits.push({key:edgeKey(a.index,b),inside:a,outside:{x,y},dx,dy,
      x:a.x+dx*.5,y:a.y+dy*.5,zone});
  }
  return exits;
}


// Гарнизоны входят в общую численность штаба. Место сбора выбирается
// по реальному присутствию бойцов, отдельно от расположения очагов.
function presence(sim){
  const units=new Map();
  for(const u of sim.teams){
    if(u.air||u.inCar||u.sniper||u.state==='standby'||u.state==='leaving'||u.state==='infected'||u.state==='evacuating'||u.role>1||!sim.weights[u.role])continue;
    const zone=sim.zoneAt(u);
    if(!zone||zone.heat||!zone.exits.length)continue;
    if(!units.has(zone))units.set(zone,[]);
    units.get(zone).push(u);
  }
  return units;
}

function anchor(exit){
  return {x:exit.x-exit.dx*.56+exit.dy*.22,y:exit.y-exit.dy*.56-exit.dx*.22};
}
export function mobilize(sim){
  const sites=[...presence(sim)].filter(([d,units])=>units.length>=3&&units.some(u=>u.role===0))
    .sort((a,b)=>b[1].length-a[1].length).slice(0,2);
  for(const [d,units] of sites){
    const commander=units.find(u=>u.role===0);
    // Назначаем смену каждому входу. На место её доставляет патруль.
    for(let i=0;i<Math.max(3,d.exits.length);i++){
      const exit=d.exits[i%d.exits.length],pos=i<d.exits.length?anchor(exit):d.street;
      const u=i===0?commander:{id:sim.teams.length,home:d,role:i%2,risk:0,speed:1};
      Object.assign(u,{x:pos.x,y:pos.y,station:d,anchor:pos,guard:true,state:'guard',door:exit.key,dir:Math.sign(exit.dx-exit.dy)});
      if(i)sim.teams.push(u);
    }
    const desk=d.streets.reduce((a,b)=>Math.hypot(a.x-d.x,a.y-d.y)<Math.hypot(b.x-d.x,b.y-d.y)?a:b);
    sim.teams.push({id:sim.teams.length,home:d,role:2,x:desk.x,y:desk.y,anchor:desk,station:d,
      guard:true,state:'guard',risk:0,speed:1,dir:1});
  }
}

export function syncPosts(sim){
  const previous=sim.posts;
  const posts=new Map(),present=presence(sim);
  const hostile=new Set();
  for(const g of sim.groups)if(g.depart<=sim.time&&!g.done)hostile.add(sim.zoneAt(g));
  sim.guards=[];sim.shelters=[];
  for(const d of sim.zones){
    const locals=present.get(d)||[];
    const wasOpen=d.controlled;
    d.controlled=false;d.guarded=0;d.postCount=0;
    const defenders=locals.filter(u=>u.station===d);
    // После зачистки патруль может закрепиться в новом безопасном квартале.
    const forming=sim.convoys.some(v=>v.exit.zone===d&&!v.ready);
    d.forming=forming&&!d.heat;
    if(!forming&&!defenders.length&&locals.length>=Math.max(4,d.exits.length+1)&&
       locals.some(u=>u.role===0)&&!hostile.has(d)&&d.color==='green'){
      d.heldSince??=sim.time;
      if(sim.time-d.heldSince>=3&&sim.teams.filter(u=>!u.guard&&u.role<2&&!u.air&&u.state!=='infected').length>=d.exits.length+6){
        const free=locals.filter(u=>!u.guard&&!u.action).sort((a,b)=>a.role-b.role);
        if(free.length>=Math.max(3,d.exits.length)&&free[0].role===0){
          for(let i=0;i<Math.max(3,d.exits.length);i++){
            const exit=d.exits[i%d.exits.length],u=free[i];
            Object.assign(u,{station:d,door:exit.key,guard:true,anchor:anchor(exit),state:'guard',target:null});
            if(!sim.carByGate.has(exit.key))sim.pendingPosts.push(u);
            defenders.push(u);
          }
        }
      }
    }else d.heldSince=null;
    const staffed=defenders.length>=3&&defenders.some(u=>u.role===0);
    if(!d.heat&&(staffed||forming)){
      for(const exit of d.exits){
        const old=previous?.get(exit.key);
        const post=old?.zone===d?old:{...exit,pressure:0,breach:0};
        post.staff=defenders.filter(u=>u.door===exit.key&&Math.hypot(u.x-exit.x,u.y-exit.y)<1.9);
        post.car=sim.carByGate.get(exit.key);
        post.forming=post.car?!post.car.ready:sim.pendingPosts.some(u=>u.door===exit.key);
        post.open=post.forming||!post.staff.length||post.breach>sim.time;
        if(!post.open)d.guarded++;
        d.postCount++;
        posts.set(exit.key,post);
      }
      d.controlled=staffed&&d.guarded===d.postCount&&!hostile.has(d);
      if(d.controlled)sim.shelters.push(d);
    }
    if(wasOpen&&!d.controlled)sim.report('breach','Штаб приостановил приём в '+d.name+'. Жителей направляют в другие укрытия.',d);
    if(!wasOpen&&d.controlled&&sim.time>0)sim.report('news','Квартал '+d.name+' под охраной. На входах началась проверка жителей.',d);
  }
  for(const u of sim.teams){
    if(!u.guard||u.inCar||u.state==='infected')continue;
    if(u.station.heat){
      u.guard=false;u.station=null;u.state='patrol';u.target=null;u.route=null;
    }else sim.guards.push(u);
  }
  sim.posts=posts;
}

export function roadPost(sim,a,b){
  const roads=sim.zones[0].roads;
  if(!roads||!sim.posts.size)return;
  const i=tile(roads,a),j=tile(roads,b);
  if(i!==j&&connected(roads,i,j))return sim.posts.get(edgeKey(i,j));
}

// Одна волна поиска от всех действующих входов. Карта направлений общая
// для пешеходов и меняется только при смене периметра или очагов.
export function admissions(sim){
  const map=sim.zones[0].roads;
  if(!map)return;
  const key=sim.shelters.map(d=>d.name).join(',')+'|'+sim.active.map(d=>d.name).join(',');
  for(const post of sim.posts.values()){post.queue=0;post.inspection=0;}
  if(sim.pathKey===key)return;
  sim.pathKey=key;
  const next=sim.toShelter=new Int32Array(map.w*map.h).fill(-1);
  const gates=sim.shelterGate=new Int32Array(next.length).fill(-1);
  const steps=sim.shelterSteps=new Int16Array(next.length);
  const q=[];
  for(const p of sim.posts.values()){
    const k=tile(map,p.outside);
    if(!p.zone.controlled||p.open||sim.zoneAt(p.outside)?.heat)continue;
    q.push(k);gates[k]=p.key;next[k]=k;
  }
  for(let i=0;i<q.length;i++){
    const a=q[i];
    for(const n of [a-1,a+1,a-map.w,a+map.w]){
      if(next[n]!==-1||!connected(map,a,n))continue;
      const zone=sim.zoneAt({x:n%map.w,y:Math.floor(n/map.w)});
      if(zone?.heat||zone?.controlled)continue;
      gates[n]=gates[a];next[n]=a;steps[n]=steps[a]+1;q.push(n);
    }
  }
}

export function seekShelter(sim,u,walk){
  const map=sim.zones[0].roads;
  const here=sim.zoneAt(u),k=tile(map,u);
  if(u.shelter?.controlled){
    const d=u.shelter;
    if(u.goal)walk(u,u.goal,.39);
    if(!u.goal&&sim.time-u.admitted>4&&d.inside>6)u.indoors=true;
    return true;
  }
  u.shelter=null;u.indoors=false;
  const post=sim.posts.get(sim.shelterGate[k]);
  const d=here?.controlled?here:post?.zone;
  if(!d?.controlled||(!here?.controlled&&!u.seeking&&(u.id%3===0||sim.shelterSteps[k]>13||u.id%8>sim.time))){
    u.inspect=0;u.seeking=false;
    return false;
  }
  u.seeking=true;
  const dest=sim.toShelter[k];
  if(here!==d&&dest!==k){
    u.inspect=0;
    const p={x:dest%map.w+.32+u.id%3*.18,y:Math.floor(dest/map.w)+.32+u.id%3*.18};
    if(!sim.threats.nearest(p,1.05,map))walk(u,p,.53+u.id%4*.055);
    return true;
  }
  const queue=here===d?0:post.queue++;
  u.waitingAt=d;
  u.goal=null;
  if(here!==d&&u.gate!==post.key){u.gate=post.key;u.inspect=0;}
  if(!sim.weights[2]||queue>=3||sim.population*(1-sim.loss)+1e-6<sim.saved+sim.reserved+sim.indoorResidents+1)return true;
  u.inspect=(u.inspect||0)+1;
  if(here!==d)post.inspection=Math.max(post.inspection,u.inspect);
  if(u.inspect<3)return true;
  if(here!==d){
    u.goal={x:post.inside.x+post.dy*.22,y:post.inside.y-post.dx*.22};
    walk(u,u.goal,.86);
    if(sim.zoneAt(u)!==d)return true;
    // Освободить проход, если улица продолжается вглубь квартала.
    const side=(u.id%3-1)*.21;
    const room={x:post.inside.x-post.dx+post.dy*side,y:post.inside.y-post.dy-post.dx*side};
    if(sim.zoneAt(room)===d&&connected(map,post.inside.index,tile(map,room)))u.goal=room;
  }
  u.inspect=0;u.seeking=false;u.admitted=sim.time;u.waitingAt=null;
  u.shelter=d;
  sim.indoorResidents++;
  return true;
}

// Пребывание в квартале временное. Счётчик эвакуации за пределы города
// не увеличивается, при потере контроля жителей придётся вывести снова.
export function recountSheltered(sim){
  sim.sheltered=0;sim.screening=0;
  for(const d of sim.zones){d.inside=0;d.checking=0;}
  for(const u of sim.pedestrians){
    if(u.shelter?.controlled){sim.sheltered++;u.shelter.inside++;}
    else if(u.waitingAt?.controlled){sim.screening++;u.waitingAt.checking++;}
  }
  sim.indoorResidents=sim.sheltered;
  for(const c of sim.columns)if(c.dest.controlled){
    if(c.protected){sim.sheltered+=c.count;c.dest.inside+=c.count;}
    else if(c.waiting){sim.screening+=c.count;c.dest.checking+=c.count;}
  }
}
