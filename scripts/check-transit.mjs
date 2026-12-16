import assert from 'node:assert/strict';
import fs from 'node:fs';
import {IsoMap} from '../client/js/iso.js';
import {Vehicles} from '../client/js/vehicles.js';
import {railAt} from '../client/js/transit.js';

// Автономное демо собрано из настоящих снимков Java. Canvas для расчёта движения не нужен.
const page=fs.readFileSync('docs/transport.html','utf8');
const [catalog,shots]=JSON.parse(page.match(/const \[cat,shots\]=(.*);/)[1]);
assert.deepEqual(shots.map(s=>s.epoch),[0,1,2,3]);
for(const s of shots){
  assert.equal(s.overlays.noise.length,s.overlays.population.length);
  assert.ok(s.overlays.noise.every(v=>v>=0&&v<=1));
  if(s.epoch<2){
    assert.equal(s.railAxis,-1);
    assert.equal(s.busLines.length,0);
  }
}
const map=Object.create(IsoMap.prototype),s=shots.at(-1),w=s.w;
map.types=catalog.buildings;
const bytes=k=>new Uint8Array(Buffer.from(s[k],'base64'));
const d=map.data={...s,terrain:bytes('terrain'),kind:bytes('roadKind'),traffic:bytes('traffic'),road:bytes('road'),
  at:new Int32Array(w*s.h).fill(-1),buildings:new Map(),roadTiles:[]};
for(const b of s.buildings)map.putBuilding(b);
for(let i=0;i<d.road.length;i++){
  if(d.road[i])d.roadTiles.push(i);
  if(railAt(d,i))assert.equal(d.at[i],-1);
}
assert.ok(d.busLines.length&&d.kind.includes(6));
const f=map.vehicles=new Vehicles(map);
map.lotSide=new Map();
map.computeLots();
const privateCars=new Set(['early_car','car80','modern_car']);
const known=new Set(),departed=new Set(),parkedAgain=new Set();
const walkers=new Map();
let maxWalk=0;
f.cityStatus(s.metrics);
f.nextIncident=Infinity; // тест непрерывных рейсов без случайных ДТП или вызовов
let approach=false,pass=false,wait=false,load=false,cross=false,signal=false,depart=false;
const seen=new Set(),routes=new Set();
for(let i=0;i<2400;i++){
  f.update(.05);
  for(const p of f.parked){
    if(p.away||p.dying)continue;
    assert.equal(f.slots.get(p.slot),p);
    if(p.lot<0)assert.ok(f.curbable(p.road));
    if(departed.has(p))parkedAgain.add(p);
    known.add(p);
  }
  const t=f.transit.rail;
  assert.ok(t&&Number.isFinite(t.p));
  if(t.wait>0&&t.station)seen.add(t.station);
  if(t.sign<0)pass=true;
  const crossing=d.roadTiles.find(j=>f.transit.crossing(j));
  if(crossing!=null)signal=true;
  for(const v of f.list){
    assert.ok(Number.isFinite(v.fx+v.fy));
    if(privateCars.has(v.kind)&&!v.away){
      assert.ok(known.has(v),'Выезд без стоянки');
      departed.add(v);
      const tile=Math.floor(v.fx)+Math.floor(v.fy)*w;
      if(v.fx<0||v.fy<0||v.fx>=d.w||v.fy>=d.h)assert.equal(v.goal.type,'leave');
      else assert.ok(d.at[tile]<0||d.lotGroup.has(tile),'Машина внутри здания');
    }
    if(v.kind==='walker'){
      const prior=walkers.get(v);
      if(prior)maxWalk=Math.max(maxWalk,Math.hypot(v.fx-prior.x,v.fy-prior.y));
      walkers.set(v,{x:v.fx,y:v.fy});
    }
    if(v.mode==='drive'&&v.route.length){
      assert.ok(map.linked(v.tile,v.dir));
      if(!v.speed&&f.transit.crossing(v.route[0]))cross=true;
    }
    if(v.role!=='bus')continue;
    routes.add(v.number);
    if(v.mode==='drive'&&v.speed>0)approach=true;
    if(v.mode==='wait')wait=true;
    if(v.passengers>0)load=true;
    if(v.goal.index===0)depart=true;
  }
}
assert.deepEqual([approach,pass,wait,load,signal,depart],[true,true,true,true,true,true]);
assert.equal(routes.size,d.busLines.length);
assert.equal(seen.size,2);
assert.ok(cross);
console.log('Со стоянки выехали',departed.size,'припарковались повторно',parkedAgain.size,'шаг за 50 мс',maxWalk);
assert.ok(parkedAgain.size>0);
assert.ok(maxWalk<.095);
console.log('Маршрутов',routes.size,'остановок поезда',seen.size,'ожидание переезда',cross);
const split=Object.create(IsoMap.prototype);
split.data={w:7,h:3,road:new Uint8Array(21).fill(1),kind:new Uint8Array(21),traffic:new Uint8Array(21)};
const cars=new Vehicles(split);
assert.equal(cars.route(7,13).length,6);
split.data.traffic[10]=225;
assert.ok(!cars.route(7,13).includes(10));
console.log('Объезд пробки проверен');
