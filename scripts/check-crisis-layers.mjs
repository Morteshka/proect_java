import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IsoMap } from '../client/js/iso.js';
import { Vehicles } from '../client/js/vehicles.js';
import { Finale, END_SECONDS } from '../client/js/finale.js';
import { Crowd, CIVIL, WALK } from '../client/js/crowd.js';
import { advance, along } from '../client/js/outbreak.js';

// Проверяем порядок команд самого IsoMap.draw без браузера.
globalThis.Image=class {set src(value){this.onload();}};
globalThis.requestAnimationFrame=()=>0;
const {buildings}=JSON.parse(readFileSync('city-model/src/main/resources/ru/citysim/model/catalog.json'));
const type=buildings.findIndex(t=>t.id==='hospital');
const commands=[];
const map=Object.assign(Object.create(IsoMap.prototype),{
  canvas:{width:800,height:620,getBoundingClientRect:()=>({width:1000,height:800})},bg:{w:1000,h:800},
  dpr:1,camX:17,camY:170,types:buildings,
  data:{w:16,h:16,at:new Int32Array(256).fill(-1),buildings:new Map()},
  vehicles:{visible:()=>[],isPlot:()=>false},
  ctx:{setTransform(){},fillRect(){},drawImage(){commands.push('building');}},
  chunkCanvas(){},drawOverlay(){}
});
// До готовности нового кадра оба слоя сохраняют прежний размер и содержимое.
map.resize();
assert.deepEqual([map.canvas.width,map.canvas.height],[800,620]);
map.putBuilding([1,type,5,5,1]);
const crowd=new Crowd(map),b=map.data.buildings.get(1);
for(const zoom of [.45,1,2.4]){
  map.zoom=zoom;
  crowd.begin(map,0);
  commands.length=0;
  const add=(x,y,label)=>crowd.add(...map.worldToScreen(...map.tileTop(x,y)),CIVIL,WALK,0,1,()=>commands.push(label));
  add(5+b.w+.5,5+b.h+.5,'front');
  add(5.5,5.5,'inside');
  add(4.5,4.5,'behind');
  map.draw();
  assert.deepEqual([map.canvas.width,map.canvas.height],[1000,800]);
  assert.deepEqual(commands,['behind','building','front']);
}
crowd.destroy();
assert.equal(map.actors,null);
map.data.woods=[{tx:0,ty:112,depth:6.8,paint:()=>commands.push('tree')}];
const treeLayer=new Crowd(map);
treeLayer.begin(map,1);
commands.length=0;
for(const [x,y,tag] of [[4.5,3.5,'front'],[2.5,3.5,'behind']]){
  treeLayer.add(...map.worldToScreen(...map.tileTop(x,y)),1,WALK,0,1,()=>commands.push(tag));
}
map.draw();
assert.deepEqual(commands,['behind','tree','front','building']);
treeLayer.destroy();
map.data.woods=null;
console.log('Проверено перекрытие патруля деревьями на переднем плане');
const roads={w:3,h:2,road:[1,0,1,1,1,1]};
const unit={x:.5,y:.5},goal={x:2.5,y:.5};
assert.equal(advance(unit,goal,roads,4),true);
assert.deepEqual(along(unit.segment,.5),{x:1.5,y:1.5});
console.log('Проверены перекрытие больницей, три масштаба и движение через повороты');

const layers=new Crowd(map);
layers.begin(map,1);
commands.length=0;
layers.layer({x:4.5,y:4.5},false,()=>commands.push('rope'));
layers.layer({x:5.5,y:5.5},true,()=>commands.push('roof'));
map.draw();
assert.deepEqual(commands,['rope','building','roof']);
// Далёкая по индексу парковка рисуется первой и не сдвигает очередь актёров.
map.putBuilding([2,buildings.findIndex(t=>t.id==='parking_lot'),10,10,1]);
commands.length=0;
layers.ground=()=>commands.push('zone');
map.draw();
assert.deepEqual(commands,['building','zone','rope','building','roof']);
layers.follow({x:4.5,y:4.5});
assert.ok(layers.opacity(b,0,160,50)<.35);
layers.follow({x:5.5,y:5.5,height:36,id:1});
assert.equal(layers.opacity(b,0,160,50),1);
layers.begin(map,2);
assert.equal(layers.ground,null);
assert.equal(layers.opacity(b,0,160,50),1);
layers.destroy();
console.log('Лебёдка за домом, точка подъёма на крыше поверх дома');
const traffic={map:{data:{roadTiles:[1,2]}},lockdown:true,time:0,list:[],want:10};
Vehicles.prototype.update.call(traffic,1);
assert.equal(traffic.list.length,0);
const scene=new Finale(map);
scene.update(3);
assert.equal(scene.radius,0);
scene.update(4.25);
assert.ok(Math.abs(scene.age-.4)<1e-6);
scene.update(6);
assert.ok(scene.radius>0&&scene.radius<scene.span);
assert.ok(scene.radius>.9*scene.span);
assert.equal(END_SECONDS,7);
scene.update(END_SECONDS);
assert.equal(scene.radius,scene.span);
console.log('Проверены остановка трафика и расширение области разрушений');
