import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { buildingSvg } from '../client/js/sprites.js';

const { buildings } = JSON.parse(readFileSync('city-model/src/main/resources/ru/citysim/model/catalog.json'));

// Проверяем итоговый SVG, а не порядок вызовов в модели. Любая более поздняя
// непрозрачная грань, пересекающая центр эмблемы, закроет часть знака.
function covers(points, x, y) {
  let inside = false;
  const vertices = points.split(' ').map(p => p.split(',').map(Number));
  for (let i=0, j=vertices.length-1; i<vertices.length; j=i++) {
    const [ax,ay] = vertices[i], [bx,by] = vertices[j];
    if ((ay>y) !== (by>y) && x < ax+(bx-ax)*(y-ay)/(by-ay)) inside = !inside;
  }
  return inside;
}

const signs = ['hospital','polyclinic','medical_center','infirmary','university_labs',
  'temple_school','school','police_station','police_dept','police_hq','bank_office','university','fintech_center','bank','healer_tent'];
for (const id of signs) {
  const svg = buildingSvg(buildings.find(t => t.id === id));
  const sign = /<circle cx="([^"]+)" cy="([^"]+)" r="6.5"/.exec(svg);
  assert.ok(sign, id);
  const later = svg.slice(sign.index);
  for (const [,points] of later.matchAll(/<polygon points="([^"]+)"/g)) {
    for (let dx=-5;dx<=5;dx++) for (let dy=-5;dy<=5;dy++) {
      if (dx*dx+dy*dy<=25) assert.ok(!covers(points,+sign[1]+dx,+sign[2]+dy), id+' '+points);
    }
  }
}
console.log(signs.length+' facade signs checked');
