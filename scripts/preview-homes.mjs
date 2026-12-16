import {buildingSvg, variantCount} from '../client/js/sprites.js';
import fs from 'node:fs';
const types = JSON.parse(fs.readFileSync('city-model/src/main/resources/ru/citysim/model/catalog.json')).buildings;
fs.mkdirSync('target', {recursive:true});
for (const type of types) {
  const base = types.find(t=>t.id===type.variantOf);
  for (let v=0;v<variantCount(type);v++) {
    if (/NaN|undefined/.test(buildingSvg({...base,...type},v))) throw Error(type.id);
  }
}
const homes=types.filter(t=>variantCount(t)>1);
let body = '';
for (const [i,t] of homes.entries()) {
  const x = 132 + 244*i;
  body += `<text x="${x}" y="132" font-size="16" font-weight="600" text-anchor="middle" fill="#c2d4d8">${['Стоянка','Средневековье','Индустриальный город','Панельные кварталы','Современный город'][i]}</text>`;
  for (let v=0;v<3;v++) {
    const scale=[3.05,3,2.85,2.15,1.8][i];
    const y=390+282*v;
    const sprite=buildingSvg(t,v).replace(/^<svg[^>]*>/,'').replace('</svg>','');
    body+=`<g transform="translate(${x} ${y}) scale(${scale})">
      <path d="M-34 0L0 17 34 0V3L0 20 -34 3Z" fill="#4a694e"/>
      <path d="M-34 0L0 -17 34 0 0 17Z" fill="${i>2?'#b4c6ad':'#96bc73'}"/>
      <g transform="translate(-32 -132)">${sprite}</g></g>`;
  }
}
fs.writeFileSync('target/homes.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1040" font-family="Segoe UI, sans-serif">
<rect width="1240" height="1040" fill="#132835"/>
<text x="36" y="66" fill="#fff5da" font-size="34" font-weight="600">Как меняется жильё</text>
<text x="1200" y="60" fill="#9dd7b3" font-size="16" text-anchor="end" letter-spacing="3">CITY EVOLUTION  /  01—05</text>
<path d="M36 94H1204 M36 461H1204 M36 743H1204" stroke="#304753"/>
${body}</svg>`);
