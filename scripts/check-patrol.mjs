import assert from 'node:assert/strict';
import { Dispatch } from '../client/js/crisis-engine.js';
import { vehiclePose, drive } from '../client/js/armored.js';
import { patrols, advance, motionAt, StreetTraffic } from '../client/js/outbreak.js';
import { disperse, scanStreets } from '../client/js/street-life.js';
import { tile } from '../client/js/quarantine.js';

const w=18,road=new Uint8Array(w*w),at=new Int16Array(w*w).fill(-1);
for(let i=0;i<w;i++){
  road[i+8*w]=road[i*w+8]=1;
  if(i<6)at[i+7*w]=7;
}
const roads={w,h:w,road,at};
function sector(i,j,sites={}){
  return {i,j,roads,size:6,ids:[i+j*3],sites,x:i*6+2.5,y:j*6+2.5,
    name:String.fromCharCode(i+65)+(j+1),people:180};
}
const layout=[sector(0,1,{MILITARY:4}),sector(1,1,{INDUSTRY:9}),sector(2,1),sector(1,0),sector(1,2)];
const sim=new Dispatch(layout,[],1);
const mobile=Array.from({length:5},(_,id)=>({id,role:0,x:1+id*.2,y:8.5,state:'patrol'}));
mobile[4].guard=true;
let groups=patrols(mobile);
assert.equal(groups.get(mobile[0]).members.length,3);
assert.equal(groups.get(mobile[1]).leader,mobile[0]);
assert.ok(!groups.has(mobile[4]));
mobile[1].x=16;
groups=patrols(mobile);
assert.equal(groups.get(mobile[1]).members.length,1);
const actor={x:1.5,y:8.5,role:0};
advance(actor,{x:6.5,y:8.5},roads,1.3);
assert.ok(motionAt(actor,1).y<8.25);
assert.equal(road[tile(roads,motionAt(actor,1))],1);

sim.time=5;
const d=sim.origin;
d.heat=1;d.locals=Array.from({length:14},(_,id)=>({id,x:8.5,y:8.5}));
for(const z of sim.zones)z.incoming=0;
const original=new Set(d.locals);
disperse(sim,d);
assert.equal(sim.groups.length,3);
assert.equal(new Set(sim.groups.map(u=>u.target)).size,3);
assert.ok(sim.groups.every(u=>original.has(u)&&!d.locals.includes(u)));
assert.equal(d.locals.length+sim.groups.length,original.size);

sim.teams=[];sim.groups=[];sim.pedestrians=[];
sim.traffic=new StreetTraffic();scanStreets(sim);drive(sim);
const v=sim.apc;
assert.ok(v);
d.nextSpawn=999;
d.locals=[{id:11,x:v.x+1.6,y:v.y}];
sim.updateLocals();
assert.equal(v.action.actor.id,11);
assert.equal(v.action.shots,1);
const seen=new Set();
for(let i=0;i<32;i++){
  const end=vehiclePose(v,1);
  sim.time++;sim.traffic=new StreetTraffic();
  scanStreets(sim);drive(sim);
  assert.equal(sim.apc,v);
  const from=vehiclePose(v,0);
  assert.ok(Math.hypot(end.x-from.x,end.y-from.y)<1e-6);
  for(const k of [0,.25,.5,.75,1]){
    const p=vehiclePose(v,k);
    assert.ok(Number.isFinite(p.yaw)&&road[tile(roads,p)]);
    seen.add(tile(roads,p));
  }
}
assert.ok(seen.size>6);
const before=v.miles;
sim.weights[0]=0;
drive(sim);
assert.ok(!v.duty&&!v.action&&v.miles===before);
console.log('Проверены движение у фасада, свободные группы, разные выезды, непрерывный маршрут и работа одного БТР');
