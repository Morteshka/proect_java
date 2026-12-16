// Один тяжёлый заражённый на карте. Он участвует в том же движении,
// что и остальные жители очага, и сохраняет состояние на границе кварталов.
export function releaseTank(sim){
  const d=sim.origin;
  if(!d.roads||!d.heat||sim.tank||sim.time<(sim.nextTank??4))return;
  const gate=d.complex?.door;
  if(!gate)return;
  const zone=sim.zoneAt(gate)||d;
  if(!zone.heat)zone.heat=.14;
  const u={id:++sim.serial,tank:true,hp:6,zone,x:gate.x,y:gate.y,dir:1,
    prevX:gate.entry.x,prevY:gate.entry.y,born:sim.time,rest:0};
  zone.locals.push(u);
  sim.tank=u;
  sim.report('tank','Из ворот «Амбреллы» вышел тяжёлый заражённый. В квартале '+zone.name+' объявлена тревога.',gate);
}

export function impact(sim,u,f){
  if(u.hit!=null)return;
  if(u.tank){
    u.hp--;
    u.stagger=sim.time+f;
    if(u.hp>0)return;
  }
  u.hit=f;
}

export function removeTank(sim,u){
  if(sim.tank!==u)return;
  sim.tank=null;sim.tanksLost++;
  sim.nextTank=sim.time+28;
  sim.report('news','В квартале '+u.zone.name+' остановлен тяжёлый заражённый.',u);
}
