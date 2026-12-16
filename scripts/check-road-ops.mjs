import assert from 'node:assert/strict';
import { Dispatch } from '../client/js/crisis-engine.js';
import { address, deploy, evacuate, goToRoof, roofWatch, carPose, visibleFromRoof } from '../client/js/road-ops.js';
import { StreetTraffic, moveGroup } from '../client/js/outbreak.js';
import { tile, recountSheltered } from '../client/js/quarantine.js';
import { sniperPose } from '../client/js/crowd.js';
import { impact, releaseTank } from '../client/js/infected.js';
import { scanStreets } from '../client/js/street-life.js';

const w=18,road=new Uint8Array(w*w),kind=new Uint8Array(w*w);
for(let i=0;i<w;i++){
  road[8*w+i]=road[i*w+8]=road[i*w+1]=1;
  kind[i*w+1]=2;
}
kind[8*w+1]=4;
const roads={w,h:w,road,kind};
const sector=i=>({roads,i,j:1,size:6,x:i*6+2.5,y:8.5,ids:[i],sites:{},people:360,name:'A'+i});
const base={...sector(1),sites:{MILITARY:1}},factory={...sector(2),sites:{INDUSTRY:2}};
const police={...sector(0),sites:{POLICE:3}};
address(base,{x:7,y:7,w:1,h:1,id:1},{category:'MILITARY'},roads);
address(police,{x:2,y:7,w:1,h:1,id:3},{category:'POLICE'},roads);
address(factory,{x:13,y:7,w:1,h:1,id:4},{id:'residential_tower'},roads);

// Один и тот же участок при смене номера дома сохраняет вариант фасада.
for(const [x,height] of [[11,56],[12,65],[13,47]]){
  for(const id of [1,2,3]){
    const zone={};
    address(zone,{x,y:7,w:1,h:1,id},{id:'panel_block'},roads);
    assert.equal(zone.roofs[0].height,height);
  }
}
for(const target of [{x:-80,y:3},{x:130,y:60},{x:56,y:-58},{x:0,y:31}]){
  const pose=sniperPose(0,0,1,target);
  const dx=target.x-pose.sx,dy=target.y-pose.sy;
  assert.ok(Math.abs((pose.x-pose.sx)*dy-(pose.y-pose.sy)*dx)<1e-6);
  assert.ok(Math.hypot(target.x-pose.x,target.y-pose.y)<Math.hypot(dx,dy));
}
const city={...roads},roof={x:7.54,y:7.54,height:56,id:7};
address({}, {x:9,y:7,w:1,h:1,id:9}, {id:'residential_tower',w:1,h:1},city);
assert.equal(visibleFromRoof(city,roof,{x:11.5,y:7.5}),false);
assert.equal(visibleFromRoof(city,roof,{x:7.5,y:10.5}),true);

const sim=new Dispatch([base,factory,police]);
assert.ok(sim.convoys.some(v=>v.role===1)&&sim.convoys.some(v=>v.role===0));
for(const v of sim.convoys){
  assert.equal(v.start.id,v.role===1?3:1);
  assert.ok(v.crew.every(u=>u.inCar===v&&u.x===v.start.x&&u.y===v.start.y));
}
function tick(s){
  s.time++;
  s.traffic=new StreetTraffic();
}
const army=sim.teams.filter(u=>u.role===0);
const snipers=army.filter(u=>u.sniper);
assert.equal(snipers.length,Math.round(army.length*.1));
const u=snipers[0];
assert.ok(!u.guard);
assert.equal(u.state,'standby');
assert.equal(u.depot.id,1);
assert.deepEqual({x:u.x,y:u.y},u.depot.entry);
while(u.state==='standby'||u.state==='leaving'){tick(sim);deploy(sim);}
assert.equal(u.x,u.depot.x);assert.equal(u.y,u.depot.y);
for(let i=0;i<20&&!u.onRoof;i++){
  tick(sim);
  const {x,y}=u;
  goToRoof(sim,u,1.08);
  assert.ok(Math.hypot(u.x-x,u.y-y)<=1.080001);
}
assert.ok(u.onRoof&&u.roof.height>60&&u.roof.id===4);
assert.equal(tile(roads,u),tile(roads,u.roof.door));
const nearby={x:14.5,y:8.5},far={x:2.5,y:8.5};
roofWatch(sim,[far,nearby]);
assert.ok(u.action.beam&&u.action.actor===nearby);
assert.ok(nearby.hit>u.action.start&&far.hit==null);

const incident=new Dispatch([base,factory,police]);
const source=incident.origin;
address(source,{id:5,x:14,y:7,w:1,h:1},{category:'INDUSTRY'},roads);
incident.time=4;incident.teams=[];incident.guards=[];incident.pedestrians=[];
for(const zone of incident.zones){zone.locals=[];zone.nextSpawn=100;}
releaseTank(incident);
const tank=incident.tank;
assert.ok(tank.tank&&tank.x===source.complex.door.x&&tank.prevY===source.complex.door.entry.y);
releaseTank(incident);
assert.equal(source.locals.length,1);
incident.time=6;incident.zones[0].controlled=true;
scanStreets(incident);
assert.equal(incident.groups[0],tank);
assert.equal(source.locals.length,0);
const gate=[...incident.posts.values()].find(g=>g.x===12);
gate.open=false;
for(let i=0;i<5&&!gate.open;i++){
  tick(incident);
  moveGroup(incident,tank,incident.power);
}
assert.ok(gate.open&&gate.breach>incident.time);
for(let i=0;i<5;i++)impact(incident,tank,.32);
assert.equal(tank.hp,1);
assert.equal(tank.hit,undefined);
impact(incident,tank,.45);
incident.updateLocals();
assert.equal(incident.tank,null);
assert.equal(incident.tanksLost,1);
assert.equal(incident.groups.length,0);
assert.ok(incident.fallen.includes(tank));
releaseTank(incident);
assert.equal(incident.tank,null);

// Даже при полном бюджете одной службы маршрут проходится с разгоном.
for(const role of [0,1]){
  const s=new Dispatch([base,factory,police]);
  const actor=s.teams.find(a=>!a.guard&&!a.sniper&&a.role===role);
  s.teams=[actor];s.convoys=[];s.guards=[];s.pedestrians=[];s.nextDrop=99;s.triedDispatch=true;
  s.weights=[0,0,0,0];s.weights[role]=100;
  s.origin.locals=[];s.origin.nextSpawn=99;
  while(s.time<actor.leaveAt)s.step();
  assert.equal(actor.state,'leaving');
  for(let i=1;i<=3;i++){
    const {x,y}=actor;
    s.step();
    const moved=Math.hypot(actor.x-x,actor.y-y);
    assert.ok(moved>0&&moved<=Math.min(i*.52,1.38)+1e-6);
  }
}

function boarding(){
  const s=new Dispatch([base,factory,police]);
  const d=s.zones[0];
  d.controlled=true;s.shelters=[d];
  s.pedestrians=Array.from({length:18},(_,id)=>({id,shelter:d,indoors:true}));
  recountSheltered(s);
  evacuate(s);
  return s;
}
const trip=boarding();
const truck=trip.trucks[0];
assert.equal(truck.state,'Посадка');
let highway=false;
for(let i=0;i<35&&!truck.done;i++){
  tick(trip);evacuate(trip);recountSheltered(trip);
  if(trip.time<4)assert.equal(trip.sheltered,18);
  else assert.equal(trip.sheltered,2);
  if(!truck.done)assert.equal(trip.saved,0);
  if(truck.state==='Магистраль')highway=true;
  if(truck.out==null)assert.ok(road[tile(roads,carPose(truck,.5))]);
  assert.equal(trip.saved+trip.sheltered+trip.reserved,18);
}
assert.ok(highway&&truck.done&&(truck.y<0||truck.y>w));
tick(trip);evacuate(trip);
assert.deepEqual([trip.saved,trip.truckSaved,trip.reserved,trip.trucks.length],[16,16,0,0]);
const cancelled=boarding();
cancelled.shelters[0].controlled=false;cancelled.shelters=[];
tick(cancelled);evacuate(cancelled);
assert.ok(cancelled.trucks[0].cancelled);
assert.deepEqual([cancelled.pedestrians.length,cancelled.saved,cancelled.reserved],[18,0,0]);
kind.fill(0);
assert.equal(boarding().trucks.length,0);
console.log('Проверены выезд из части и участка, подъём на крышу, подсветка, посадка, выезд за карту и отмена посадки');
