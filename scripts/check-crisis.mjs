import assert from 'node:assert/strict';
import { moveGroup, updatePerimeter, streetPath } from '../client/js/outbreak.js';
import { Dispatch, choosePlan, districts, plans } from '../client/js/crisis-engine.js';
const types=['ADMIN','INDUSTRY','POLICE','HEALTH','HOUSING'].map(category=>({category}));
const layout=districts(Array.from({length:36},(_,id)=>({
  id,x:(id%6)*6,y:Math.floor(id/6)*6,w:1,h:1,type:Math.min(id,4),state:1,residents:id>=4?40:0
})),types);
function run(weights,seed=1) {
  const d=new Dispatch(layout,[],seed);
  d.weights=[...weights];
  const events=[];
  const unsubscribe=d.subscribe(e=>events.push(e));
  for(let i=0;i<151 && !d.result;i++) {
    d.step();
    assert.ok(d.saved+d.reserved<=d.population*(1-d.loss)+1e-6);
    assert.equal(d.saved,d.footSaved+d.airSaved);
    assert.equal(d.reserved,d.columns.reduce((n,c)=>n+c.count,0));
    assert.ok(d.flights.length+d.lost<=2);
    assert.ok(d.zones.every(z=>z.heat>=0&&z.heat<=1));
  }
  unsubscribe();
  assert.ok(d.result);
  assert.deepEqual(events,d.news.slice(1));
  const time=d.time;
  d.step();
  assert.equal(d.time,time);
  return d.result;
}
const fail=run([0,0,0,0]);
assert.equal(fail.win,false);
assert.equal(fail.time-fail.news.find(e=>e.kind==='protocol').time,60);
assert.equal(fail.news.at(-1).kind,'blast');
assert.ok(fail.news.some(e=>e.kind==='attack'));
const win=run(plans[1]);
assert.equal(win.win,true);
assert.equal(win.news.at(-1).kind,'clear');
assert.deepEqual(win,run(plans[1]));
assert.equal(choosePlan([]),0);
assert.equal(choosePlan(plans.map((_,plan)=>({plan,score:plan===2?95:30}))),2);
const rescue=new Dispatch(layout);
rescue.weights=[0,0,0,0];
while(rescue.remaining===null) rescue.step();
rescue.doses=1;
rescue.weights=[30,10,60,0];
while(!rescue.result) rescue.step();
assert.equal(rescue.result.win,true);
console.log('Проверены события, воспроизводимость, выбор плана, победа, удар и отмена протокола');

const pads=layout.map((d,i)=>i===17?{...d,pad:{x:d.x,y:d.y,label:'стадион',height:0}}:d);
for(const lost of [false,true]){
  const sim=new Dispatch(pads);
  sim.step();sim.step();
  assert.equal(sim.flights.length,2);
  const lift=sim.flights.find(f=>f.kind==='lift');
  const drop=sim.flights.find(f=>f.kind==='drop');
  assert.equal(new Set(drop.crew.map(u=>u.id)).size,3);
  assert.ok(drop.crew.every(u=>u.air===drop));
  assert.ok(drop.stay>=8);
  while(!lift.load && sim.time<30)sim.step();
  assert.ok(lift.load>0);
  assert.equal(sim.airSaved,0);
  if(lost)lift.zone.heat=.9;
  while(!lift.done&&sim.time<60)sim.step();
  assert.ok(lift.done);
  assert.equal(sim.airSaved,lost?0:lift.column.count);
  assert.equal(sim.lost,Number(lost));
  assert.ok(sim.news.some(e=>e.kind==='drop'));
  assert.equal(sim.news.find(e=>e.kind==='drop').time,1+drop.duration+drop.stay);
  assert.ok(drop.crew.every(u=>u.landed!==undefined));
  assert.ok(sim.news.some(e=>e.kind===(lost?'lost':'rescued')));
}
const sim=new Dispatch(layout),d=sim.origin.near[0];
assert.ok(d.checkpoint);
const group={x:d.x,y:d.y,gate:{x:d.x,y:d.y},count:8,target:d};
moveGroup(sim,group,sim.power);
assert.ok(group.waiting&&group.count<8);
group.count=100;
moveGroup(sim,group,sim.power);
assert.equal(d.heat,0);
assert.equal(sim.news.at(-1).kind,'breach');
moveGroup(sim,group,sim.power);
updatePerimeter(sim);
assert.equal(d.color,'red');
sim.origin.heat=d.heat=0;
updatePerimeter(sim);
assert.equal(d.color,'yellow');
sim.time+=7;updatePerimeter(sim);
assert.equal(d.color,'green');
const roads={w:3,h:2,road:[1,1,1,1,1,1]};
const path=streetPath(roads,{x:.5,y:.5},{x:2.5,y:.5},(x,y)=>x===1&&!y);
assert.equal(path.length,5);
assert.equal(path[2].y,1.5);
console.log('Проверены высадка, спасение, потеря борта, прорыв, снятие карантина и обход закрытой улицы');

