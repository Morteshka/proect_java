import assert from 'node:assert/strict';
import { advance, motionAt, operations, StreetTraffic } from '../client/js/outbreak.js';
import { Dispatch, clearStreet } from '../client/js/crisis-engine.js';
import { OutbreakView } from '../client/js/outbreak-view.js';
import { WALK } from '../client/js/crowd.js';

const roads={w:7,h:7,road:new Uint8Array(49).fill(1)};
const start={x:.5,y:3.5},goal={x:6.5,y:3.5};
const unit={...start};
advance(unit,goal,roads,1.05);
const end=motionAt(unit,1);
advance(unit,goal,roads,2.4);
assert.deepEqual(motionAt(unit,0),end);
for(let i=1;i<=20;i++){
  const a=motionAt(unit,(i-1)/20),b=motionAt(unit,i/20);
  assert.ok(Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-.12)<1e-6);
}
const beforeStop=motionAt(unit,1);
const holding={...unit,prevX:unit.x,prevY:unit.y,prevTrack:unit.trackEnd,segment:null};
assert.deepEqual(motionAt(holding,0),beforeStop);
assert.deepEqual(motionAt(holding,1),beforeStop);
advance(unit,goal,roads,0);
assert.deepEqual(motionAt(unit,.6),beforeStop);
advance(unit,goal,roads,4);
assert.deepEqual(motionAt(unit,0),beforeStop);
assert.deepEqual(motionAt(unit,1),goal);
const wall={...roads,road:roads.road.slice()};
wall.road[24]=0;
assert.ok(clearStreet(roads,start,goal));
assert.ok(!clearStreet(wall,start,goal));

const street={x:3.5,y:3.5};
const zone={...street,street,i:0,j:0,size:7,ids:[1],people:48,sites:{},roads,name:'A1'};
const sim=new Dispatch([zone]);
const d=sim.origin;
const officer={...street,x:2.5,role:0,id:1,target:d,state:'combat',previousState:'combat',risk:0};
const other={...officer,role:1,id:2};
sim.teams=[officer,other];
sim.pedestrians=[];
d.nextSpawn=10;
d.locals=[{...street,id:4},{...street,x:4.2,id:5},{...street,y:4.9,id:6}];
d.heat=.3;
sim.time=4;
sim.updateLocals();
assert.equal(d.locals.length,1);
assert.equal(sim.fallen.length,2);
assert.equal(officer.action.actor,sim.fallen[0]);
assert.notEqual(officer.action.actor,other.action.actor);
assert.ok(officer.action.start<officer.action.hit&&officer.action.hit<.8);
assert.equal(officer.action.hit,officer.action.actor.hit);
assert.ok([3,4].includes(officer.action.shots));
assert.equal(other.action.shots,1);

const map={cw:600,ch:400,zoom:1,data:{...roads,at:new Int32Array(49).fill(-1)},
  tileTop:(x,y)=>[(x-y)*32,(x+y)*16],worldToScreen:(x,y)=>[x+300,y+100],screenToWorld:(x,y)=>[x-300,y-100]};
const view=new OutbreakView(map);
const mini={clearRect(){},fillRect(){}};
const action=officer.action;
sim.teams=[officer];
function frame(f){
  // Любая попытка рисовать путь или выстрел поверх карты вызовет ошибку.
  view.paint({},mini,sim,sim.time+f,f,false);
  const dots=[];
  const ctx={beginPath(){},ellipse(x,y){dots.push({x,y});},fill(){}};
  for(const layer of view.crowd.layers)layer.paint(ctx);
  return dots;
}
assert.equal(frame(action.start-.05).length,0);
const first=frame(action.start+.02).at(-1);
const last=frame(action.hit-.01).reduce((a,b)=>a.x>b.x?a:b);
assert.ok(first.x<last.x);
for(let i=0;i<action.shots;i++){
  assert.ok(frame(action.start+action.gap*i+.02).length>=6);
}
assert.ok(frame(action.hit+.03).length>4);
assert.equal(frame(action.end-.01).length,4);
assert.equal(frame(action.end+.01).length,0);
assert.equal(frame(.999).length,0);
sim.time++;
const approaching=d.locals[0];
approaching.x=3.45;approaching.y=3.5;
officer.recoverUntil=sim.time+1;
sim.updateLocals();
assert.equal(officer.action,null);
assert.ok(approaching.chasing&&approaching.x<approaching.prevX);

// Заливка и пунктир должны попадать только в контекст земли.
map.zoom=.5;
d.controlled=true;
view.paint({},mini,sim,sim.time,0,true);
const surface=[];
view.crowd.ground({
  save(){},restore(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},
  fill(){surface.push('fill');},stroke(){surface.push(this.lineWidth);},
  setLineDash(dash){surface.push(dash);}
});
assert.deepEqual(surface,['fill',8,[18,8],5]);
view.paint({},mini,sim,sim.time,0,false);
assert.equal(view.crowd.ground,null);
map.zoom=1;
d.controlled=false;
const crowd=view.crowd,actors=[{},{}];
for(let step=0;step<40;step++){
  crowd.begin(map,step/60);
  for(const actor of actors)crowd.add(300,212,1,WALK,0,1,null,actor);
  assert.equal(crowd.n,2);
  assert.ok(Math.hypot(crowd.pool[0].x-crowd.pool[1].x,crowd.pool[0].y-crowd.pool[1].y)>4.99);
}
const aid=new Dispatch([zone]);
aid.origin.locals=[];
aid.origin.nextSpawn=10;
aid.teams.forEach(u=>{u.state='combat';u.target=aid.origin;u.postZone=u.target;u.post=street;u.risk=.5;});
aid.step();
const patients=aid.teams.filter(u=>u.patient).map(u=>u.patient);
assert.ok(patients.length>1);
assert.equal(new Set(patients).size,patients.length);

const evac=new Dispatch([zone]);
evac.time=3;evac.nextLift=evac.nextDrop=30;evac.traffic=new StreetTraffic();
const c={source:evac.origin,dest:{heat:0},path:[street,{...street,x:4.5}],checked:true,
  x:3.5,y:3.5,progress:0,travel:4,delayed:0};
evac.columns=[c];
evac.origin.locals=[{...street,x:3.8}];
operations(evac,evac.power);
assert.ok(c.sheltering&&!c.progress);
const patrol=evac.teams.find(u=>u.reinforce);
assert.equal(patrol.role,1);
patrol.state='combat';
operations(evac,evac.power);
assert.ok(!c.sheltering&&c.progress>0);
console.log('Проверены равномерность шага, остановка, преграды, реакция на попадание, медики и сопровождение жителей');
