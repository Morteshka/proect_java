import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IsoMap} from '../client/js/iso.js';
import {Dispatch, districts, choosePlan, plans} from '../client/js/crisis-engine.js';

// Та же карта с дорогами, что в демонстрации транспорта. Для каждой
// попытки создаём новый мир, сохраняя только сериализованный журнал.
const page=readFileSync('docs/transport.html','utf8');
const [catalog,shots]=JSON.parse(page.match(/const \[cat,shots\]=(.*);/)[1]);
const seed=42;
function play(log){
  const map=Object.create(IsoMap.prototype),s=structuredClone(shots.at(-1));
  const bytes=k=>new Uint8Array(Buffer.from(s[k],'base64'));
  map.types=catalog.buildings;
  const d=map.data={...s,terrain:bytes('terrain'),kind:bytes('roadKind'),
    traffic:bytes('traffic'),road:bytes('road'),buildings:new Map(),
    at:new Int32Array(s.w*s.h).fill(-1),roadTiles:[]};
  for(const b of s.buildings)map.putBuilding(b);
  for(let i=0;i<d.road.length;i++)if(d.road[i])d.roadTiles.push(i);
  const sim=new Dispatch(districts(d.buildings.values(),map.types,6,d),log,seed);
  for(let i=0;i<300&&!sim.result;i++)sim.step();
  assert.ok(sim.result,'Кризис не завершился');
  return sim.result;
}
const entries=[];
for(let i=0;i<=plans.length;i++){
  const result=play(JSON.parse(JSON.stringify(entries)));
  const {plan,score,survival,saved,time,win}=result;
  console.log({attempt:i+1,plan:plan+1,score,survival,saved,time,win});
  if(i<plans.length)assert.equal(plan,i);
  entries.push(result);
}
assert.deepEqual(play([]),entries[0]);
const first=entries.slice(0,plans.length);
const top=first.reduce((a,b)=>a.score>=b.score?a:b);
assert.deepEqual(entries.at(-1),top);
const changed=first.map(r=>({...r,score:r.plan===top.plan?-1:r.score}));
assert.notEqual(choosePlan(changed),top.plan);
console.log('Повтор, выбор по журналу и контрольная смена оценок прошли проверку.');
