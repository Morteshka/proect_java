import assert from 'node:assert/strict';
import { advance, StreetTraffic, lane, postFor } from '../client/js/outbreak.js';
import { flightPose } from '../client/js/helicopter.js';
import { Crowd, WALK } from '../client/js/crowd.js';
import { thunderboltStep, thunderPose } from '../client/js/air-support.js';

const roads={w:7,h:7,road:new Uint8Array(49).fill(1)};
for(const vertical of [false,true])for(const cancel of [false,true]){
  const street={w:7,h:7,road:new Uint8Array(49)};
  const infected=[2,3,3,4,0].map(k=>({x:(vertical?3:k)+.5,y:(vertical?k:3)+.5}));
  for(const z of infected)street.road[Math.floor(z.x)+Math.floor(z.y)*7]=1;
  const sim={time:16,zones:[{roads:street}],zoneAt:()=>({name:'A'}),weights:[1],report(){}};
  thunderboltStep(sim,infected,[]);
  const flight=sim.thunder;
  assert.equal(flight.vertical,vertical);
  assert.equal(new Set(flight.cells.map(c=>c.tile)).size,3);
  assert.ok(flight.cells.every(c=>street.road[c.tile]));
  const axis=vertical?'y':'x';
  assert.ok(thunderPose(flight,16)[axis]<0);
  sim.time+=3;
  thunderboltStep(sim,infected,cancel?[flight.cells[0]]:[]);
  assert.equal(flight.cancelled,cancel);
  assert.equal(infected.filter(z=>z.hit!=null).length,cancel?0:4);
  assert.equal(infected.at(-1).hit,undefined);
  assert.ok(thunderPose(flight,22.9)[axis]>7);
  sim.time+=4;
  thunderboltStep(sim,infected,[]);
  assert.equal(sim.thunder,null);
}
const west={x:.5,y:3.5},east={x:6.5,y:3.5},south={x:3.5,y:6.5};
const lead={...west},second={...west},crossing={x:3.5,y:.5},opposing={...east};
const traffic=new StreetTraffic();
assert.ok(advance(lead,east,roads,6,traffic));
assert.ok(!advance(second,east,roads,6,traffic)&&second.yielding);
assert.ok(!advance(crossing,south,roads,6,traffic)&&crossing.yielding);
assert.ok(crossing.y<3);
assert.ok(advance(opposing,west,roads,6,traffic));
const a=lane(lead.segment,.5),b=lane(opposing.segment,.5);
assert.ok(Math.abs(a.y-b.y)>.4);
assert.ok(advance(crossing,south,roads,6,new StreetTraffic()));
assert.ok(!crossing.yielding);

const target={roads,street:{x:3.5,y:3.5}};
const teams=Array.from({length:9},()=>({...west,target}));
for(const u of teams)postFor(u,target,teams);
assert.equal(new Set(teams.map(u=>u.post.x+','+u.post.y)).size,teams.length);

const map={cw:500,ch:500,zoom:1,data:{...roads,at:new Int32Array(49).fill(-1)},screenToWorld:(x,y)=>[x,y]};
const crowd=new Crowd(map);
crowd.begin(map,0);
for(let i=0;i<12;i++)crowd.add(0,112,0,WALK);
assert.equal(crowd.n,12);
for(const v of crowd.pool)for(const w of crowd.pool)if(v!==w)
  assert.ok(Math.hypot(v.x-w.x,v.y-w.y)>4.4);

const flight={kind:'lift',duration:5,start:west,end:south};
const pose=(phase,age,t)=>flightPose({...flight,phase,age},t);
assert.equal(pose('in',4,1).altitude,pose('hover',0,0).altitude);
assert.equal(pose('hover',3,.5).yaw,pose('out',0,0).yaw);
assert.ok(pose('out',3,1).altitude>pose('hover',1,.5).altitude);
assert.equal(pose('hover',1,0).door,0);
assert.equal(pose('hover',1,.5).rope,0);
assert.ok(pose('hover',1,.5).door>0);
assert.equal(pose('hover',3,0).rope,1);
assert.equal(pose('out',1,1).rope,0);
for(const [a,b] of [[pose('in',4,1),pose('hover',0,0)],[pose('hover',7,1),flightPose({...flight,phase:'out',age:0,hoverTime:8},0)]]){
  for(const key of ['x','y','altitude','yaw','door','rope','dust'])assert.equal(a[key],b[key],key);
}
console.log('Проверены очередность, встречные полосы, разъезд, дистанция, размещение отрядов и заход вертолёта');
