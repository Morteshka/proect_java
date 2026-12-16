import assert from 'node:assert/strict';
import { Dispatch } from '../client/js/crisis-engine.js';
import { advance, moveGroup, updatePerimeter, StreetTraffic } from '../client/js/outbreak.js';
import { deploy, carPose } from '../client/js/road-ops.js';
import { clearStreet, scanStreets, moveResidents, streetPosition, updateStreetLife } from '../client/js/street-life.js';
import { connected, edgeKey, tile, recountSheltered } from '../client/js/quarantine.js';
import { airSupport, supportPose } from '../client/js/air-support.js';
import { Crowd, WALK } from '../client/js/crowd.js';

const w=12,road=new Uint8Array(w*w),kind=new Uint8Array(w*w);
for(let i=0;i<w;i++){
  road[5*w+i]=road[6*w+i]=1;
  road[i*w+5]=1;
}
const roads={w,h:w,road,kind};
function sector(i,j){
  return {roads,i,j,size:4,x:i*4+1.5,y:j*4+1.5,ids:[1],sites:{},people:160,name:'A'+i+j};
}
const base={...sector(1,1),sites:{MILITARY:1}},factory={...sector(2,1),sites:{INDUSTRY:2}};
const sim=new Dispatch([base,factory]);
const d=sim.zones[0],e=sim.origin;
function setUpPosts(s){
  assert.ok(!s.shelters.length&&s.convoys.length===6);
  assert.ok(s.convoys.every(v=>v.crew.every(u=>u.inCar===v)));
  let parked=false,unloaded=false;
  for(let i=0;i<30&&!s.shelters.length;i++){
    s.time++;s.traffic=new StreetTraffic();deploy(s);updatePerimeter(s);
    scanStreets(s);moveResidents(s);
    for(const v of s.convoys){
      assert.ok(road[tile(roads,carPose(v,.5))]);
      if(v.state==='Парковка')parked=true;
      if(v.state==='Высадка')unloaded=true;
      if(!v.ready)assert.ok(s.posts.get(v.exit.key).open);
    }
  }
  assert.ok(parked&&unloaded&&s.convoys.every(v=>v.ready));
  assert.ok(s.shelters.length);
}
setUpPosts(sim);
assert.ok(!e.controlled&&e.heat>0&&d.controlled&&!d.heat);
assert.equal(sim.posts.size,6);
assert.ok(sim.guards.every(u=>sim.teams.includes(u)));
assert.ok(sim.pedestrians.length>15);
for(const post of sim.posts.values()){
  assert.ok(connected(roads,tile(roads,post.inside),tile(roads,post.outside)));
  assert.equal(sim.zoneAt(post.inside),d);
  assert.notEqual(sim.zoneAt(post.outside),d);
  for(const guard of post.staff)assert.equal(tile(roads,guard),tile(roads,post.inside));
}
const resident={x:3.5,y:5.5,id:1,role:4,seeking:true};
sim.pedestrians=[resident];
for(let i=1;i<=5;i++){
  sim.time++;scanStreets(sim);moveResidents(sim);recountSheltered(sim);
  if(i<3){
    assert.ok(!resident.shelter&&resident.x<4);
    assert.equal(sim.screening,1);
  }else{
    assert.equal(resident.shelter,d);
    assert.ok(resident.x>=4);
    assert.equal(sim.sheltered,1);
    assert.equal(sim.saved,0);
  }
}
kind[5*w+8]=2;
assert.equal(new Dispatch([base,factory]).posts.size,5);
kind[5*w+8]=0;
const g={x:8.5,y:5.5,target:d,speed:1.55};
moveGroup(sim,g,sim.power);
assert.ok(g.waiting&&g.x>=8&&!g.arriving);
const post=[...sim.posts.values()].find(p=>p.y===5.5&&p.x===8);
assert.equal(post.pressure,1);
const rush=()=>({x:8.5,y:5.5,target:d,speed:1.55});
moveGroup(sim,rush(),sim.power);
assert.ok(!post.open);
const firstInside=rush();
moveGroup(sim,firstInside,sim.power);
assert.ok(!firstInside.waiting&&firstInside.x<8);
assert.ok(post.open);
assert.equal([...sim.posts.values()].filter(p=>p.open).length,1);
const guard=post.staff[0];
updatePerimeter(sim);recountSheltered(sim);
assert.ok(!d.controlled&&!sim.sheltered);
sim.time+=7;
updatePerimeter(sim);
assert.ok(d.controlled);
d.heat=.3;
updatePerimeter(sim);
assert.equal(sim.posts.size,0);
const lost=new Dispatch([base,factory]);
lost.teams=lost.teams.filter(u=>u.role!==0);
updatePerimeter(lost);
assert.equal(lost.shelters.length,0);

// Без медиков очередь стоит. У одного входа три места осмотра.
const queued=new Dispatch([base,factory]);
setUpPosts(queued);
queued.pedestrians=Array.from({length:4},(_,i)=>({x:3.5,y:5.5,id:i,role:4,seeking:true}));
function waitAtGate(medics){
  queued.weights[2]=medics;
  for(let i=0;i<3;i++){
    queued.time++;scanStreets(queued);moveResidents(queued);recountSheltered(queued);
  }
}
waitAtGate(0);
assert.deepEqual([queued.screening,queued.sheltered],[4,0]);
waitAtGate(25);
assert.deepEqual([queued.screening,queued.sheltered],[1,3]);
waitAtGate(25);
assert.deepEqual([queued.screening,queued.sheltered,queued.saved],[0,4,0]);
assert.ok(queued.pedestrians.every(u=>queued.zoneAt(u)===u.shelter));
queued.groups.push({x:5.5,y:5.5,depart:queued.time});
updatePerimeter(queued);recountSheltered(queued);
assert.equal(queued.sheltered,0);

function encounter(){
  const s=new Dispatch([sector(1,1),sector(2,1)]);
  s.pedestrians=[];s.teams=[];s.guards=[];s.groups=[];s.time=1;
  for(const z of s.zones){z.locals=[];z.nextSpawn=99;}
  return s;
}
const patrol=encounter();
const cop={x:5.5,y:5.5,id:3,role:1,state:'patrol',target:patrol.zones[1]};
const runner={x:1.5,y:5.5,id:2,depart:0,target:patrol.zones[1]};
advance(runner,{x:10.5,y:5.5},roads,9);
patrol.teams=[cop];patrol.groups=[runner];
patrol.updateLocals();
assert.equal(cop.action.actor,runner);
assert.equal(patrol.fallen[0],runner);
assert.equal(patrol.groups.length,0);
assert.deepEqual(streetPosition(runner,1),streetPosition(runner,runner.hit));
assert.ok(streetPosition(runner,1).x<cop.x);
assert.ok(!clearStreet(roads,{x:4.5,y:4.5},{x:5.5,y:5.5}));
assert.ok(clearStreet(roads,{x:5.92,y:5.92},{x:6.08,y:6.08}));
assert.ok(!clearStreet({w:2,h:2,road:[1,0,0,1]},{x:.9,y:.9},{x:1.1,y:1.1}));

// Граница квартала не останавливает погоню. У закрытого входа должна
// выбираться следующая доступная цель, даже если первая совсем рядом.
for(const status of ['street','open','closed']){
  const s=encounter(),z={x:7.8,y:5.5,id:6};
  const person={x:status==='closed'?8.1:8.74,y:5.5,id:18,role:4};
  const other={x:6.61,y:5.5,id:19,role:4};
  s.origin.locals=[z];s.pedestrians=[person,other];
  if(status!=='street')s.posts.set(edgeKey(tile(roads,z),tile(roads,person)),{open:status==='open',staff:[{}]});
  s.updateLocals();
  assert.ok(z.chasing);
  if(status==='closed'){
    assert.ok(z.x<7.8);
    assert.equal(person.state,undefined);
    assert.equal(other.state,'infected');
  }else{
    assert.equal(person.state,'infected');
    assert.ok(z.x>8&&z.x-7.8<=1.09);
    assert.equal(z.zone,s.zones[1]);
    assert.ok(!s.origin.locals.includes(z)&&z.zone.locals.includes(z));
  }
}

// Заражённый бежал вправо по маршруту, но человек оказался слева.
const pursuit=encounter();
const traveller={id:12,x:6.3,y:5.5,depart:0,target:pursuit.zones[1],speed:1.3};
const passer={id:112,x:5.35,y:5.5,role:4};
pursuit.pedestrians=[passer];
pursuit.groups=[traveller];
updateStreetLife(pursuit,pursuit.power);
assert.ok(traveller.chasing&&traveller.x<6.3);
assert.equal(passer.state,'infected');
assert.equal(pursuit.pedestrians.length,0);

// Уже соприкоснувшиеся в начале шага не расходятся, даже если на его
// последнем кадре между ними больше клетки.
const crossing=encounter();
crossing.origin.locals=[{x:7.85,y:5.5,id:6}];
const fleeing={id:117,prevX:8.24,prevY:5.5,x:9.25,y:5.5,role:4};
crossing.pedestrians=[fleeing];
crossing.updateLocals();
assert.equal(fleeing.state,'infected');
assert.equal(crossing.zones[1].locals.find(z=>z.before===fleeing).turnedAt,0);
console.log('Проверены погоня на маршруте, перекрёстки и контакт у открытого и закрытого КПП');

// Последний грузовик ещё пересекает границу. Само ожидание не должно
// запускать отсчёт или засчитывать поражение в очищенном городе.
for(const remaining of [null,1]){
  const s=encounter();
  s.time=89;s.remaining=remaining;s.origin.heat=0;s.reserved=1;
  s.trucks=[{zone:s.origin,x:11.5,y:5.5,out:89,dx:1,dy:0,load:1}];
  s.step();
  assert.equal(s.remaining,null);
  assert.equal(s.result,null);
  s.step();
  assert.ok(s.result.win);
  assert.equal(s.result.truckSaved,1);
}

const sentry=encounter();
sentry.guards=[guard];sentry.teams=[guard];
sentry.groups=[{id:7,x:8.25,y:5.5,depart:0,target:sentry.zones[1]}];
sentry.updateLocals();
assert.equal(sentry.fallen.length,1);
assert.equal(guard.action.actor,sentry.fallen[0]);

for(const role of [0,1,2,4]){
  const close=encounter();
  const person={x:5.5,y:5.55,id:2,role,state:'patrol',risk:0};
  if(role===4)close.pedestrians=[person];else close.teams=[person];
  close.origin.locals=[{x:5.44,y:5.55,id:7}];
  close.updateLocals();
  assert.equal(person.state,'infected');
  assert.equal(person.risk,1);
  assert.equal(person.action,null);
  assert.equal(close.origin.locals.find(v=>v.before===person).turnedAt,0);
  if(role<3){
    assert.equal(close.casualties[role].infected,1);
    assert.ok(!close.teams.includes(person));
    for(let i=0;i<18;i++)close.step();
    assert.equal(close.teams.length,0);
  }
}

// В окружении или при контакте с тяжёлым заражённым сотрудник погибает
// на месте. У такого персонажа нет двойника в следующей волне.
for(const role of [0,1]){
  for(const tank of [false,true]){
    const s=encounter();
    const unit={x:5.5,y:5.5,id:9,role,state:'patrol',risk:0};
    s.teams=[unit];
    s.origin.locals=[{x:5.55,y:5.5,id:15,tank,hp:6}];
    if(!tank)s.origin.locals.push({x:5.61,y:5.5,id:16});
    s.updateLocals();
    assert.equal(unit.state,'dead');
    assert.equal(s.fallen[0],unit);
    assert.deepEqual(s.casualties[role],{dead:1,infected:0});
    assert.equal(s.teams.length,0);
    assert.ok(!s.origin.locals.some(z=>z.before===unit));
  }
}

const flee=encounter();
flee.pedestrians=[{x:6.25,y:5.5,id:3,role:4}];
flee.origin.locals=[{x:5.5,y:5.5,id:1}];
scanStreets(flee);moveResidents(flee);
assert.ok(flee.pedestrians[0].x>6.25&&flee.pedestrians[0].retreat);
const map={cw:400,ch:400,zoom:1,screenToWorld:(x,y)=>[x,y],
  data:{...roads,at:new Int32Array(w*w).fill(-1),terrain:new Uint8Array(w*w)}};
map.data.terrain[4*w+4]=2;
const crowd=new Crowd(map);crowd.begin(map,0);
const sentrySprite=crowd.add(0,144,1,WALK,0,1,null,guard);
assert.ok(sentrySprite);
const fx=sentrySprite.y/32+sentrySprite.x/64,fy=sentrySprite.y/32-sentrySprite.x/64;
assert.ok(road[tile(roads,{x:fx,y:fy})]);
const support=encounter();
const cluster=Array.from({length:7},(_,i)=>({x:5.45+i*.08,y:5.5,zone:support.origin}));
support.origin.locals=cluster.slice(0,4);
airSupport(support,support.origin.locals);
assert.ok(!support.apache);
support.origin.locals=cluster;
airSupport(support,cluster);
assert.ok(support.apache);
const pose=supportPose(support.apache,2);
assert.ok(Number.isFinite(pose.x)&&pose.altitude>0);
support.time+=4;
airSupport(support,cluster);
assert.equal(support.apache.hits.length,4);
assert.ok(support.apache.hits.every(a=>a.hit>0&&a.hit<1));
support.time++;
airSupport(support,cluster.slice(-2));
assert.equal(support.apache.hits.length,0);
support.time+=8;
airSupport(support,cluster);
const apache=support.apache;
assert.ok(apache);
support.origin.locals=[];
for(let i=0;i<40;i++){
  const before=supportPose(apache,support.time+1);
  support.time++;
  airSupport(support,[]);
  assert.equal(support.apache,apache);
  const now=supportPose(apache,support.time);
  assert.ok(Math.hypot(now.x-before.x,now.y-before.y)<1e-6);
  assert.equal(now.alpha,1);
  assert.equal(apache.hits.length,0);
}
assert.equal(apache.state,'Патруль');
console.log('Проверены охрана, осмотр, укрытие, потеря контроля, перехват, контакт и воздушная поддержка');
