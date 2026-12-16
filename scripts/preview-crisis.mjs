// node scripts/preview-crisis.mjs <каталог JSON> <снимок JSON>
import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
const catalog=JSON.parse(read(process.argv[2]||'target/catalog.json'));
const city=JSON.parse(read(process.argv[3]||'target/city.json'));
if(city.epoch!==3) throw Error('Для демо нужен снимок IV эпохи');
const imports={};
for(const name of ['sprites','transit','vehicles','iso','quarantine','street-life','outbreak','crowd','helicopter','air-support','armored','road-ops','infected','finale','incident-art','outbreak-view','broadcast','crisis-engine','crisis']){
  const code=read('client/js/'+name+'.js').replaceAll("from './","from '");
  imports[name+'.js']='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
}
const json=v=>JSON.stringify(v).replaceAll('<','\\u003c');
fs.writeFileSync('docs/crisis.html',`<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Аутбрейк — City Evolution</title>
<style>${read('client/css/app.css')}\n${read('client/css/crisis.css')}
main{padding:10vh 8vw}main button{background:#bd2037;border:0;border-radius:10px;padding:14px;cursor:pointer}</style>
<script type="importmap">${json({imports})}</script>
<main><h1>Аутбрейк · IV эпоха</h1><p>Карта ${city.w} × ${city.h} · ${city.metrics.population} жителей</p><button>Открыть штаб</button></main>
<script type="module">
import {openCrisis} from 'crisis.js';
const start=()=>openCrisis(${json(catalog)},${json(city)},1);
document.querySelector('main button').onclick=start;
start();
</script></html>`);

const modules=keys=>Object.fromEntries(keys.map(k=>[k+'.js',imports[k+'.js']]));
const units=modules(['sprites','crowd','helicopter','air-support','armored','outbreak','quarantine','infected']);
fs.writeFileSync('docs/crisis-units.html',read('scripts/crisis-units.html').replace('<!-- imports -->',
  '<script type="importmap">'+json({imports:units})+'</script>'));

const filmModules=modules(['sprites','transit','vehicles','iso','helicopter','finale']);
fs.writeFileSync('docs/finale.html',`<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Аутбрейк · Финал</title>
<style>body{margin:0;background:#131c26;color:white;font:15px system-ui}canvas{position:absolute;width:100%;height:100%}
footer{position:fixed;bottom:18px;left:5%;right:5%;background:#08111de3;display:flex;align-items:center;gap:14px;padding:13px;border-radius:12px}
input{flex:1;accent-color:#fc994b;min-width:40px}button,a{color:white;background:#364353;border:0;border-radius:6px;padding:9px;cursor:pointer;text-decoration:none}
@media(max-width:600px){strong{display:none}}</style>
<canvas></canvas><footer><strong>АУТБРЕЙК　 /　 ФИНАЛ</strong><button>Пауза</button>
<input aria-label="Время" type="range" min="0" step=".01" value="0"><a href="crisis.html">К игре</a></footer>
<script type="importmap">${json({imports:filmModules})}</script>
<script type="module">
import {IsoMap} from 'iso.js';
import {Finale,END_SECONDS} from 'finale.js';
const map=new IsoMap(document.querySelector('canvas'),${json(catalog)},{interactive:false});
map.playing=false;map.vehicles.lockdown=true;
map.setSnapshot(${json(city)});
map.centerOn(map.data.centerX,map.data.centerY,1);
const film=map.finale=new Finale(map);
const button=document.querySelector('button'),slider=document.querySelector('input');
slider.max=END_SECONDS;
let paused=matchMedia('(prefers-reduced-motion: reduce)').matches,time=0,last=performance.now()+800;
function render(){
  film.update(time);
  map.dirty=false;map.draw();
  slider.value=time;button.textContent=time>=END_SECONDS?'Повторить':paused?'Смотреть':'Пауза';
}
button.onclick=()=>{if(time>=END_SECONDS){time=0;paused=false;}else paused=!paused;last=performance.now();render()};
slider.oninput=()=>{paused=true;time=+slider.value;render()};
function tick(now){
  if(!paused&&!document.hidden&&now-last>=33){
    time=Math.min(END_SECONDS,time+Math.min(.1,(now-last)/1000));
    last=now;
    if(time>=END_SECONDS)paused=true;
    render();
  }
  requestAnimationFrame(tick);
}
render();requestAnimationFrame(tick);
</script></html>`);

