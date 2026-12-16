import {Finale,END_SECONDS} from './finale.js';
import { OutbreakView } from './outbreak-view.js';
import { Bulletin, effects } from './broadcast.js';
import { IsoMap } from './iso.js';
import { onSpriteReady, spritesLoaded } from './sprites.js';
import { supportPose } from './air-support.js';
import { vehiclePose } from './armored.js';
import { carPose } from './road-ops.js';
import { motionAt } from './outbreak.js';
import { Dispatch, districts, roles, choosePlan, plans } from './crisis-engine.js';

const clock = n => [Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
const colors=['#ffc369','#65b7ff','#5ff4c9','#ccbaff'];
const key='city.crisis.v1';
function readLog() {
  try {
    const data=JSON.parse(localStorage.getItem(key)||'[]');
    return data.filter(r=>Number.isFinite(r?.score)&&Array.isArray(r.news)).slice(-40);
  } catch {return [];}
}

// Снимок для отдельного просмотра. Состояние основного города продолжает обновляться.
export function crisisSnapshot(map,metrics) {
  const d=map.data;
  const encode=bytes=>btoa(String.fromCharCode(...bytes));
  return {w:d.w,h:d.h,tick:d.tick,epoch:d.epoch,centerX:d.centerX,centerY:d.centerY,
    terrain:encode(d.terrain),resource:encode(d.resource),road:encode(d.road),traffic:encode(d.traffic),
    roadKind:encode(d.kind),metrics,districtSize:d.ds,dw:d.dw,dh:d.dh,overlays:d.overlays,
    buildings:[...d.buildings.values()].map(b=>[b.id,b.type,b.x,b.y,b.state,b.residents,b.workers,b.users,b.upgradeAt])};
}

export function openCrisis(catalog,snapshot,seed=42,onClose) {
  const dialog=document.createElement('dialog');
  dialog.className='crisis';
  dialog.setAttribute('aria-label','Кризисный штаб');
  dialog.innerHTML=`
    <div class="cr-stage">
      <canvas class="cr-city" aria-label="Город в режиме карантина"></canvas>
      <canvas class="cr-heat" aria-hidden="true"></canvas>
      <header><b>◉　ЭФИР 04</b><strong>Аутбрейк</strong><time></time>
        <button data-action="pause">Пауза</button><button data-action="close" aria-label="Закрыть сценарий">✕</button></header>
      <div class="cr-status"></div>
      <div class="cr-scene"></div>
      <div class="cr-feed">
        <div><b>BREAKING</b><time></time><span>◉　ГОРОДСКИЕ НОВОСТИ 24</span></div>
        <button title="Перейти к месту события">
          <canvas width="156" height="102" aria-hidden="true"></canvas>
          <span aria-live="polite"><strong></strong><small></small></span>
        </button>
        <footer><span></span></footer>
      </div>
      <button class="cr-toggle">Штаб</button>
    </div>
    <aside><div class="cr-title"><h2>Штаб города</h2><button data-action="sound">Звук выкл.</button></div>
      <div class="cr-numbers"></div>
      <canvas class="cr-mini" width="520" height="270" aria-label="Карта угроз"></canvas>
      <div class="cr-legend"><i></i> Очаг　<i></i> КПП　<i></i> Карантин</div>
      <div class="cr-buttons cr-track cr-sites">
        <button data-action="stars" aria-pressed="false" title="Переключать базы">★ S.T.A.R.S.</button>
        <button data-action="lab" aria-pressed="false" title="Источник вспышки">Амбрелла</button>
        <button data-action="tank" aria-pressed="false" title="Найти тяжёлого заражённого">Танк</button>
      </div>
      <button class="cr-cordon" data-action="shelter" title="Показать следующий защищённый квартал">
        <strong></strong><span></span></button>
      <div class="cr-air"></div>
      <div class="cr-loss"></div>
      <div class="cr-buttons cr-track" aria-label="Слежение за техникой">
        <button data-action="apache" aria-pressed="false" title="Следить за вертолётом"></button>
        <button data-action="apc" aria-pressed="false" title="Следить за бронетранспортёром"></button>
      </div>
      <div class="cr-buttons cr-track cr-ground">
        <button data-action="posts" aria-pressed="false">КПП</button>
        <button data-action="truck" aria-pressed="false">Грузовик</button>
        <button data-action="roof" aria-pressed="false">Снайпер</button>
      </div>
      <div class="cr-buttons cr-locate"><button data-action="locate">К борту</button><button data-action="focus">К очагу</button><button data-action="voice">Диктор выкл.</button></div>
      <h3>Распределение ресурсов</h3>
      <div class="cr-sliders"></div><small>Штаб распределяет общий бюджет. Для доставки вакцины нужны медики.</small>
      <div class="cr-buttons"><button data-action="auto">Авто</button><button data-action="heat">Скрыть угрозы</button><button data-action="journal">Журнал</button></div>
      <div class="cr-plan"></div>
      <details><summary>О сценарии</summary>Остановите распространение до конца отсчёта. Испытание проходит на снимке IV эпохи. Серверный город живёт отдельно. Штаб сравнивает результаты четырёх планов в этом браузере.</details>
    </aside>
    <section class="cr-history" hidden><button data-action="journal">Вернуться</button><h2>Журнал штаба</h2><div></div></section>
    <section class="cr-result" hidden><article></article></section>`;
  document.body.append(dialog);
  dialog.showModal();
  const $=s=>dialog.querySelector(s);
  const map=new IsoMap($('.cr-city'),catalog,{manual:true});
  map.vehicles.lockdown=true;
  map.setSnapshot(snapshot);
  const layout=districts(map.data.buildings.values(),map.types,6,map.data);
  if(!layout.length) {map.destroy(); dialog.remove(); throw Error('Нет действующих зданий');}
  const log=readLog();
  const fx=$('.cr-heat'), mini=$('.cr-mini');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sim,paused=false,heat=true,raf,last,carry,unsubscribe,sceneUntil,ending=0,closed=false;
  let audio,noise,volume,sound,stored=true,flightIndex=0,shelterIndex=0;
  const view=new OutbreakView(map);
  const stopLoading=onSpriteReady(()=>{
    // На паузе загруженные спрайты должны попасть даже в последний кадр.
    if(paused&&!closed&&!document.hidden)paint(performance.now());
  });
  const bulletin=new Bulletin($('.cr-feed'),focus);
  if(!window.speechSynthesis) $('[data-action=voice]').disabled=true;
  const sliders=roles.map((name,i)=>{
    const label=document.createElement('label');
    label.innerHTML=`<span style="color:${colors[i]}">${name}</span><output></output><input type="range" min="0" max="100" style="accent-color:${colors[i]}">`;
    const input=label.querySelector('input');
    input.oninput=()=>{sim.weights[i]=+input.value;sim.manual=true;refresh();};
    $('.cr-sliders').append(label);
    return input;
  });
  const views=['apache','apc','posts','truck','roof','stars','lab','tank'];
  function roofCamera(u,f){
    if(u.onRoof)return u.roof;
    const p=motionAt(u,f);
    if(!u.roof||!u.climb&&!u.down)return p;
    const age=sim.time+f;
    const k=Math.min(1,Math.max(0,u.down?1-(age-u.down)/1.8:age-u.climb-1));
    const blend=k*k*(3-2*k);
    return {x:p.x+(u.roof.x-p.x)*blend,y:p.y+(u.roof.y-p.y)*blend,height:u.roof.height*blend};
  }
  let pan=null,follow=null,subject=null;
  function subjects(key){
    if(key==='stars')return sim.bases;
    if(key==='lab')return sim.origin.complex?[sim.origin.complex]:[];
    if(key==='posts')return sim.convoys.filter(v=>sim.carByGate.get(v.exit.key)===v)
      .sort((a,b)=>Number(a.ready)-Number(b.ready)||Number(a.arrived!=null)-Number(b.arrived!=null)||a.depart-b.depart);
    if(key==='truck')return sim.trucks.filter(v=>!v.cancelled&&!v.done);
    if(key==='roof')return sim.teams.filter(u=>u.sniper&&u.state!=='infected').sort((a,b)=>Number(!!b.onRoof)-Number(!!a.onRoof));
    return sim[key]?[sim[key]]:[];
  }
  function track(name){
    const list=name?subjects(name):[];
    subject=list[follow===name?list.indexOf(subject)+1:0];
    if(!subject)name=null;
    follow=name;
    view.watched=subject;
    map.dirty=true;
    for(const k of views)$('[data-action='+k+']').setAttribute('aria-pressed',String(name===k));
  }
  const cancelPan=()=>{pan=null;if(follow)track(null);};
  for(const name of ['pointerdown','wheel','keydown'])map.canvas.addEventListener(name,cancelPan);
  function focus(d) {
    if(d?.x==null)return;
    cancelPan();
    if(reduced){map.centerOn(d.x,d.y,Math.max(map.zoom,1.18));return;}
    const [x,y]=map.tileTop(d.x,d.y);
    pan={x,y,fromX:map.camX,fromY:map.camY,start:performance.now()};
  }
  function broadcast(item) {
    bulletin.push(item);
    const titles={thunder:'«Тандерболт» над городом',attack:'Атака на участок',protocol:'Ядерный протокол',blast:'Связь потеряна',clear:'Город спасён',lost:'Борт потерян',assault:'Комплекс «Амбреллы»'};
    if(titles[item.kind]||item.time===0) {
      $('.cr-scene').textContent=item.time===0?'Первая вспышка':titles[item.kind];
      sceneUntil=sim.time+2;
      if(item.kind==='thunder'&&!follow&&!reduced&&!pan){
        focus(item);
        pan.y-=47;
        pan.fromZoom=map.zoom;pan.zoom=Math.max(map.zoom,1.65);
      }
      if(!follow&&!reduced && ['attack','assault'].includes(item.kind)&&!sim.flights.some(f=>f.phase==='hover'))focus(item);
    }
    if(volume && item.kind!=='news') {
      const t=audio.currentTime;
      volume.gain.setValueAtTime(.12,t);
      volume.gain.exponentialRampToValueAtTime(.001,t+.45);
    }
  }
  function begin() {
    unsubscribe?.();
    sim=new Dispatch(layout,log,seed);
    unsubscribe=sim.subscribe(broadcast);
    map.finale=null;dialog.classList.remove('cinema');
    map.canvas.style.pointerEvents='';
    cancelPan();paused=false; ending=0; carry=0; last=performance.now();
    bulletin.reset();flightIndex=0;shelterIndex=0;
    $('.cr-result').hidden=true;
    $('.cr-history').hidden=true;
    dialog.classList.remove('show-hq','protocol','cr-paused');
    map.centerOn(sim.origin.x,sim.origin.y,1.08);
    map.playing=true;
    broadcast(sim.news[0]);refresh();
  }
  function refresh() {
    const t=sim.time;
    bulletin.tick(sim);
    $('.cr-air').textContent='Вывезено '+sim.saved+' · Грузовиками '+sim.truckSaved+' · Бортов '+(2-sim.lost)+'/2';
    const count=k=>sim.casualties.reduce((n,r)=>n+r[k],0);
    $('.cr-loss').textContent='Службы · Погибло '+count('dead')+' · Заражено '+count('infected');
    for(const key of ['stars','lab','tank']){
      const list=subjects(key);
      $('[data-action='+key+']').disabled=!list.length;
      if(follow===key&&!list.includes(subject))cancelPan();
    }
    for(const [key,name] of [['posts','КПП'],['truck','Грузовик'],['roof','Снайпер']]){
      const b=$('[data-action='+key+']'),list=subjects(key);
      b.disabled=!list.length;
      b.textContent=name+(list.length?' · '+(key==='posts'?list.filter(v=>sim.posts.get(v.exit.key)?.open===false).length+'/':'')+list.length:'');
      if(follow===key&&!list.includes(subject))cancelPan();
    }
    for(const key of ['apache','apc']){
      const b=$('[data-action='+key+']');
      b.disabled=!sim[key];
      b.textContent=(key==='apc'?'БТР':'Апач')+' · '+(sim[key]?.state||'На базе');
    }
    $('[data-action=locate]').disabled=!sim.flights.length&&!sim.apache;
    $('[data-action=focus]').disabled=!sim.active.length;
    const active=sim.active;
    $('.cr-cordon').disabled=!sim.shelters.length;
    $('.cr-cordon strong').textContent=sim.shelters.length?'К карантину  ·  '+sim.shelters.map(d=>d.name).join(' / ')+'  →':
      sim.zones.some(d=>d.forming)?'Патрули разворачивают КПП':'Нет защищённых кварталов';
    $('.cr-cordon span').textContent=(sim.weights[2]?'Осмотр ':'Ждут медиков ')+sim.screening+'　В укрытиях '+sim.sheltered;
    const away=u=>['evacuating','infected'].includes(u.state);
    $('header time').textContent=clock(t);
    $('[data-action=pause]').textContent=paused?'Продолжить':'Пауза';
    dialog.classList.toggle('protocol',sim.remaining!=null&&!sim.result);
    $('.cr-status').textContent=sim.result?'':sim.remaining!=null?'До удара  '+clock(sim.remaining):
      'В укрытиях  '+sim.sheltered+'   /   Выживаемость  '+sim.survival+'%';
    $('.cr-numbers').innerHTML=`<div>Выживаемость<b>${sim.survival}%</b></div><div>Очаги<b>${active.length}</b></div><div>Вакцина<b>${Math.floor(sim.doses*100)}%</b></div>`;
    sliders.forEach((v,i)=>{
      v.value=sim.weights[i];
      const units=sim.teams.filter(u=>u.role===i);
      const losses=sim.casualties[i];
      const total=losses?units.length+losses.infected+losses.dead:0;
      v.previousElementSibling.textContent=(i<3?units.filter(u=>!away(u)).length+'/'+total+' чел. · ':'')+Math.round(sim.power[i]*100)+'%';
      if(losses)v.previousElementSibling.title='Погибло '+losses.dead+' · Заражено '+losses.infected;
    });
    $('.cr-plan').textContent=(sim.manual?'Ручное управление':'План ИИ №'+(sim.plan+1))+' · Завершено попыток: '+log.length;
    map.dim=Math.min(.68,.1+active.length/layout.length*.95);
    map.blackout=new Set(active.filter(d=>d.heat>.4).flatMap(d=>d.ids));
    map.dirty=true;
    if(t>=sceneUntil) $('.cr-scene').textContent='';
    if(volume && sim.remaining!=null && sim.remaining<=10) {
      volume.gain.setTargetAtTime(.025+(10-sim.remaining)*.012,audio.currentTime,.25);
    }
  }
  function toggleSound() {
    if(audio) {audio.close();audio=null;volume=null;sound=null;}
    else {
      audio=new AudioContext();
      if(paused)audio.suspend();
      const buf=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
      const samples=buf.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
      noise=audio.createBufferSource(); noise.buffer=buf; noise.loop=true;
      const filter=audio.createBiquadFilter();filter.type='lowpass';filter.frequency.value=350;
      volume=audio.createGain(); volume.gain.value=.001;
      noise.connect(filter).connect(volume).connect(audio.destination);noise.start();sound=effects(audio,noise);
    }
    $('[data-action=sound]').textContent=audio?'Звук вкл.':'Звук выкл.';
  }
  function paint(now) {
    const g=fx.getContext('2d'), w=map.cw,h=map.ch;
    const seconds=Math.min(END_SECONDS,Math.floor((now-ending)*.03)/30);
    if(!map.dirty && (map.finale?.time===seconds||paused||!$('.cr-result').hidden))return;
    if(fx.width!==map.bufferWidth)fx.width=map.bufferWidth;
    if(fx.height!==map.bufferHeight)fx.height=map.bufferHeight;
    g.setTransform(map.dpr,0,0,map.dpr,0,0);g.clearRect(0,0,w,h);
    if(map.finale){
      map.finale.update(seconds);
      map.dirty=false;
      map.draw();
      g.drawImage(map.canvas,0,0,w,h);
      return;
    }
    const fraction=carry/1000;
    g.fillStyle='rgba(12,21,32,'+map.dim+')';g.fillRect(0,0,w,h);
    view.paint(g,mini.getContext('2d'),sim,reduced?sim.time:sim.time+fraction,fraction,heat);
    map.dirty=false;
    map.draw();
    if(sound)sound(ending?0:view.rotor,!ending&&sim.remaining!=null);
  }
  function finish(now) {
    cancelPan();ending=now;map.playing=false;
    const r=sim.result;
    if(!r.win&&!reduced){
      pan=null;view.crowd.begin(map,sim.time);view.damage.clear();
      map.blackout=null;
      map.canvas.style.pointerEvents='none';
      map.finale=new Finale(map);dialog.classList.add('cinema');
      if(sound)sound(0,false);
    }
    log.push(r);if(log.length>40)log.shift();
    try {localStorage.setItem(key,JSON.stringify(log));}catch{stored=false;}
    if(volume)volume.gain.setTargetAtTime(0,audio.currentTime,.35);
    const next=choosePlan(log);
    const points=(i,max)=>r.trace.map((p,j)=>[j*360/(r.time-1),88-82*p[i]/max].join(',')).join(' ');
    const priority=roles[plans[next].indexOf(Math.max(...plans[next]))];
    const attempts=log.filter(a=>a.plan===next);
    const lesson=attempts.length
      ? 'Этот план в среднем набирал '+Math.round(attempts.reduce((sum,a)=>sum+a.score,0)/attempts.length)+' из 100.'
      : 'Штаб проверит ещё не испытанный план.';
    const delivery=sim.ready && sim.power[2]<.13
      ? 'Медиков не хватало для доставки вакцины.'
      : sim.ready ? 'Вакцину успели подготовить.' : 'Вакцину не успели подготовить.';
    $('.cr-result article').innerHTML=`<small>ОТЧЁТ ШТАБА　 /　 ${clock(r.time)}</small>
      <h2>${r.win?'Кризис локализован':'Город потерян'}</h2>
      <p>Оценка обороны <b>${r.score}/100</b> · В укрытиях ${r.sheltered}</p><p>Эвакуировано ${r.saved} · Грузовиками ${r.truckSaved} · По воздуху ${r.airSaved} · Потеряно бортов ${r.lost}</p>
      <p>Потери служб · погибли / заразились<br>${r.casualties.map((c,i)=>roles[i]+' '+c.dead+' / '+c.infected).join('　')}<br>Остановлено танков-зомби ${r.tanksLost}</p>
      <svg viewBox="0 0 360 96"><polyline points="${points(1,layout.length)}" fill="none" stroke="#ff7373" stroke-width="2"/><polyline points="${points(0,100)}" fill="none" stroke="#63e6bf" stroke-width="2"/></svg>
      <small style="color:#63e6bf">Выживаемость ${r.survival}%　</small><small style="color:#ff7373">Пик очагов ${r.peak} из ${layout.length}</small>
      <p>${delivery} ${r.plan<0?'Ручная попытка записана отдельно.':''} Следующий план №${next+1} отдаёт приоритет группе «${priority}». ${lesson}</p>
      ${stored?'':'<p>Запись в браузере недоступна.</p>'}
      <button data-action="retry">Переиграть</button> <button data-action="journal">Журнал</button> <button data-action="close">Выйти</button>`;
  }
  function frame(now) {
    if(closed)return;
    const dt=Math.max(0,now-last);last=now;
    if(!paused&&!document.hidden&&!ending) {
      carry+=Math.min(150,dt);
      if(carry>=1000){carry-=1000;sim.step();refresh();if(sim.result)finish(now);}
    }
    if(follow&&subject){
      const f=carry/1000;
      const unit=follow==='apache'?supportPose(subject,sim.time+f):follow==='apc'?vehiclePose(subject,f):
        follow==='roof'?roofCamera(subject,f):follow==='tank'?motionAt(subject,f):
        follow==='stars'||follow==='lab'?subject:carPose(subject,f);
      const [x,y]=map.tileTop(unit.x,unit.y);
      const cy=y-(unit.altitude||unit.height||0)*.62;
      if(pan){pan.x=x;pan.y=cy;}
      else if(map.camX!==x||map.camY!==cy){map.camX=x;map.camY=cy;map.dirty=true;}
    }
    if(pan){
      const f=Math.min(1,Math.max(0,(now-pan.start)/1050)),k=f*f*(3-2*f);
      if(pan.zoom)map.setZoom(pan.fromZoom+(pan.zoom-pan.fromZoom)*k);
      map.camX=pan.fromX+(pan.x-pan.fromX)*k;
      map.camY=pan.fromY+(pan.y-pan.fromY)*k;
      map.dirty=true;
      if(f>=1)pan=null;
    }
    if(ending && now-ending>(reduced?0:sim.result.win?1200:END_SECONDS*1000)) {
      $('.cr-result').hidden=false;
    }
    if(!document.hidden)paint(now);
    raf=requestAnimationFrame(frame);
  }
  function close() {
    if(closed)return;
    closed=true;cancelAnimationFrame(raf);unsubscribe();stopLoading();audio?.close();bulletin.stopVoice();view.destroy();map.destroy();
    dialog.close();dialog.remove();onClose?.();
  }
  function pause(value) {
    dialog.classList.toggle('cr-paused',value);
    paused=value;map.playing=!paused&&!ending;
    if(audio) paused?audio.suspend():audio.resume();
    refresh();
  }
  let wasPaused;
  dialog.onclick=e=>{
    const action=e.target.dataset.action;
    if(action==='close')close();
    if(action==='retry')begin();
    if(action==='sound')toggleSound();
    if(action==='voice'){
      bulletin.voice=!bulletin.voice;
      e.target.textContent=bulletin.voice?'Диктор вкл.':'Диктор выкл.';
      if(!bulletin.voice)bulletin.stopVoice();
      else if(bulletin.current)bulletin.show(bulletin.current,sim.time);
    }
    if(action==='locate'){
      const flights=sim.apache?[supportPose(sim.apache,sim.time+carry/1000),...sim.flights]:sim.flights;
      if(flights.length)focus(flights[flightIndex++%flights.length]);
    }
    if(views.includes(action)&&!ending){
      track(action);
      if(follow){
        pan=reduced?null:{fromX:map.camX,fromY:map.camY,start:performance.now()};
        const zoom=['roof','tank','stars','lab'].includes(follow)?2.4:follow==='truck'||follow==='posts'?1.8:0;
        if(zoom>map.zoom){
          if(pan){pan.fromZoom=map.zoom;pan.zoom=zoom;}
          else map.setZoom(zoom);
        }
        dialog.classList.remove('show-hq');
      }else pan=null;
    }
    if(action==='shelter'&&sim.shelters.length){
      const d=sim.shelters[shelterIndex++%sim.shelters.length];
      focus({x:(d.i+.5)*d.size,y:(d.j+.5)*d.size});
    }
    if(action==='focus')focus(sim.active.sort((a,b)=>b.heat-a.heat)[0]);
    if(action==='pause'&&!ending)pause(!paused);
    if(action==='heat'){heat=!heat;map.dirty=true;e.target.textContent=heat?'Скрыть угрозы':'Показать угрозы';}
    if(action==='auto'){sim.weights=[...plans[sim.plan]];sim.manual=false;refresh();}
    if(e.target.matches('.cr-toggle'))dialog.classList.toggle('show-hq');
    if(action==='journal'){
      const panel=$('.cr-history');
      if(!panel.hidden){panel.hidden=true;pause(wasPaused);return;}
      wasPaused=paused;pause(true);panel.hidden=false;
      const lines=[sim.news,...log.slice(0,ending?-1:log.length).reverse().map(r=>r.news)];
      $('.cr-history div').textContent=lines.map((items,i)=>(i?'Прошлая попытка · '+i:'Текущая попытка')+'\n'+items.map(n=>clock(n.time)+'　'+n.text).join('\n')).join('\n\n');
    }
  };
  dialog.oncancel=e=>{e.preventDefault();close();};
  begin();paint(performance.now());
  spritesLoaded().then(()=>{
    if(closed)return;
    map.chunks.clear();map.streetView=null;map.dirty=true;
    last=performance.now();paint(last);
    raf=requestAnimationFrame(frame);
  });
  return close;
}
