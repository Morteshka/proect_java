// Запуск из корня проекта: node scripts/preview-city.mjs
import fs from 'node:fs';
import {buildingSvg, variantCount} from '../client/js/sprites.js';

const raw = JSON.parse(fs.readFileSync('city-model/src/main/resources/ru/citysim/model/catalog.json')).buildings;
const catalog = raw.map(t => ({...raw.find(b => b.id === t.variantOf), ...t}));
const names = ['Первобытная эпоха','Средневековье','Индустриальный город','Постиндустриальный город','Современный город'];
const epochs = [...new Set(catalog.map(t => t.epoch))];
const featured = ['fire_pit','market','school','park_cinema','civic_tower',
                  'barter_ground','mill_farm','factory','university','business_complex',
                  'healer_tent','town_hall_m','city_hall','agro_complex','medical_center'];
const cards = new Map();
for (const t of catalog) {
  const count = ['parking_lot','car_park'].includes(t.id) ? 4 : variantCount(t);
  for (let v=0;v<count;v++) {
    const svg=buildingSvg(t,v);
    if (/NaN|undefined|Infinity/.test(svg)) throw Error(t.id);
    if(v>=variantCount(t)) continue;
    const body=svg.replace(/^<svg[^>]*>/,'').replace('</svg>','');
    const scale=t.w===1?1.31:4/(t.w+t.h);
    const w=16*(t.w+t.h), h=w/2;
    const art=`<g transform="scale(${scale})">
      <path d="M${-w} 0L0 ${h} ${w} 0V3L0 ${h+3} ${-w} 3Z" fill="#50644b"/>
      <path d="M${-w} 0L0 ${-h} ${w} 0 0 ${h}Z" fill="#95b975"/>
      <g transform="translate(${-w} ${-116-h})">${body}</g></g>`;
    cards.set(t.id+(v?'-'+v:''),{...t,art,v});
  }
}

fs.mkdirSync('target',{recursive:true});
const title='Архитектура города';
const sections=epochs.map((ep,i)=>`<section id="e${i}"><h2>${names[i]}</h2><div class="grid">${[...cards.values()].filter(t=>t.epoch===ep).map(t=>
  `<button><svg viewBox="-76 -167 152 215" aria-hidden="true">${t.art}</svg><span>${t.name}${variantCount(t)>1?' · '+(t.v+1):''}</span></button>`).join('')}</div></section>`).join('');
fs.writeFileSync('docs/city-gallery.html',`<!doctype html><html lang="ru"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
*{box-sizing:border-box}body{background:#10222d;color:#fff4d7;font:16px "Segoe UI",sans-serif;margin:auto;max-width:1550px;padding:4vw}header{color:#94dbbe;letter-spacing:3px}h1{font-size:clamp(32px,5vw,68px);margin:14px 0}p{color:#a1bbc8}nav{display:flex;flex-wrap:wrap;gap:12px 22px;padding:15px 0}a{color:#94dbbe;text-underline-offset:5px}h2{border-top:1px solid #33505a;padding:25px 0 0;margin-top:45px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(204px,100%),1fr));gap:12px}button{cursor:zoom-in;background:#193443;border:1px solid #284857;color:#eff4e8;font:inherit;border-radius:16px;padding:8px 8px 18px;display:flex;flex-direction:column;justify-content:space-between;align-items:center}button:hover,button:focus-visible{border-color:#94dbbe;background:#204251}svg{width:100%;display:block}dialog{cursor:zoom-out;background:#193443;color:#fff4d7;border:1px solid #416575;border-radius:24px;text-align:center;padding:0 36px 32px;width:min(95vw,680px);font-size:21px}dialog svg{height:74vh}dialog::backdrop{background:#06151cdf}
</style><header>CITY EVOLUTION</header><h1>${title}</h1><p>${catalog.length} моделей · ${cards.size} вариантов. Нажмите на здание, чтобы рассмотреть его поближе.</p>
<nav>${names.map((n,i)=>`<a href="#e${i}">${n}</a>`).join('')}</nav>${sections}
<dialog aria-label="Увеличенная модель"></dialog><script>
const d=document.querySelector('dialog');
document.querySelectorAll('button').forEach(b=>b.onclick=()=>{d.replaceChildren(...Array.from(b.children,n=>n.cloneNode(true)));d.showModal()});
d.onclick=()=>d.close();
</script></html>`);

function sheet(ids,label,file,columns=5,cell=238,height=248) {
  const w=cell*columns+32,h=104+Math.ceil(ids.length/columns)*height;
  const items=ids.map((id,i)=>{
    const t=cards.get(id),x=16+(i%columns+.5)*cell,y=104+Math.floor(i/columns)*height;
    const sc=columns===5?1.4:Math.min((cell-36)/128,(height-52)/171);
    return `<g transform="translate(${x} ${y+height-42-sc*35}) scale(${sc})">${t.art}</g>
    <text x="${x}" y="${y+height-16}" text-anchor="middle" fill="#d6e5e6" font-size="${Math.min(16,(cell-16)*1.7/t.name.length)}">${t.name}</text>`;
  }).join('');
  fs.writeFileSync(file,`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Segoe UI,sans-serif"><rect width="100%" height="100%" fill="#132835"/><text x="34" y="61" fill="#fff3d4" font-size="33" font-weight="600">${label}</text><text x="${w-34}" y="59" font-size="16" letter-spacing="3" text-anchor="end" fill="#94dbbe">CITY EVOLUTION</text><path d="M34 88H${w-34}" stroke="#375060"/>${items}</svg>`);
}
sheet(featured,'Пять эпох города','target/featured.svg',5,240,266);
sheet(catalog.map(t=>t.id),'Каталог','target/all.svg',10,149,173);
console.log(catalog.length, cards.size);

