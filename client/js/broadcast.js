import { helicopter } from './helicopter.js';
import { apache, thunderbolt } from './air-support.js';
import { carrier } from './armored.js';
import { brute } from './crowd.js';

const headlines={
  thunder:'«Тандерболт» над городом',
  tank:'Тяжёлый заражённый',casualty:'Потери городских служб',
  apache:'Воздушная поддержка',apc:'Патруль на улицах',convoy:'Грузовик покинул город',
  alert:'Тревога в городе',flight:'Вертолёт в воздухе',drop:'Высадка S.T.A.R.S.',
  lost:'Потерян борт',breach:'Прорыв на границе',cleared:'Квартал зачищен',
  assault:'Штурм комплекса',attack:'Атака на участок',rescued:'Эвакуация с крыши',
  protocol:'Ядерный протокол',blast:'Связь потеряна',clear:'Карантин снят',news:'Сводка штаба'
};
const rank={blast:10,clear:10,protocol:9,lost:8,tank:8,thunder:7,casualty:6,attack:7,breach:7,assault:6,drop:6,alert:5,rescued:4,apache:3,apc:3,flight:3,cleared:2,news:1};

const feeds={
  thunder:'БОРТ 02',
  tank:'ВЫХОД 04',
  apache:'АПАЧ',apc:'ПАТРУЛЬ 01',
  crowd:'УЛИЦА 03',flight:'БОРТ 01',drop:'КАМЕРА 12',gate:'КПП 04',flash:'ПАНОРАМА',
  fire:'ПРОМЗОНА',rescue:'МЕДБОРТ',evac:'ВОКЗАЛ',patrol:'ПАТРУЛЬ',hospital:'КЛИНИКА',
  lost:'СВЯЗЬ / SOS',cleared:'СЕКТОР 7',studio:'БРИФИНГ'
};
function source(item) {
  if(item.kind==='convoy')return 'evac';
  if(item.kind==='apc'||item.kind==='apache'||item.kind==='thunder')return item.kind;
  const special={tank:'tank',casualty:'patrol',drop:'drop',flight:'flight',rescued:'rescue',lost:'lost',assault:'fire',
    attack:'patrol',breach:'gate',cleared:'cleared',protocol:'flash',blast:'flash'};
  if(special[item.kind])return special[item.kind];
  if(item.time===5)return 'studio';
  if(item.kind==='news')return item.time%20?'evac':'hospital';
  return item.time?['crowd','fire','evac'][Math.floor(item.time/12)%3]:'crowd';
}

// Статический пул видеокадров для новостей. Шум и размытие вычисляются только при создании.
function shot(kind) {
  const cv=document.createElement('canvas');cv.width=156;cv.height=102;
  const g=cv.getContext('2d');
  const sky=g.createLinearGradient(0,0,0,102);
  const burning=['fire','lost','flash'].includes(kind);
  sky.addColorStop(0,burning?'#e98a57':kind==='cleared'?'#ffdf95':'#648da3');sky.addColorStop(1,'#111923');
  g.fillStyle=sky;g.fillRect(0,0,156,102);
  for(let i=0;i<13;i++){
    const y=25+(i*17)%47;
    g.fillStyle='#283544';g.fillRect(i*13,y,12,100);
    g.fillStyle='#edbc7e';g.fillRect(i*13+2,y+5,3,3);
  }
  function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h);}
  function disk(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();}
  function person(x,y,r){
    disk(x,y,r,'#101722');rect(x-r*1.3,y+r,r*2.6,r*3.4,'#101722');
    for(const d of [-1,1])rect(x+d*r*.8-r*.35,y+4*r,r*.7,r*2.5,'#101722');
  }
  g.filter='blur(1.45px)';
  if(kind==='drop'||kind==='rescue'){
    rect(0,0,156,62,kind==='drop'?'#ad9272':'#7195ac');
    rect(0,86,156,20,'#131d24');rect(77,28,2,58,'#101621');
    helicopter(g,92,32,.85,1.19,.25,kind==='rescue',1);
    person(78,55,3.8);person(103,71,3);person(121,69,3.5);
  }
  if(burning){
    for(let i=0;i<19;i++){
      const x=18+i*7,h=(i*17)%42;
      rect(x,75-h,11,h+15,'#ed5a23');disk(x,73-h*.52,7,'#ffb434');
      disk(x+11,21-h*.3,11+i%6,'#382f32b5');
    }
    if(kind==='lost'){g.save();g.translate(82,51);g.rotate(.65);helicopter(g,0,0,.4,1.25,.25,true);g.restore();}
  }
  if(kind==='patrol'||kind==='gate'){
    rect(28,60,101,28,'#101823');rect(44,40,67,22,'#1c2936');rect(48,43,59,15,'#43616e');
    rect(57,34,21,6,'#ff3022');rect(78,34,21,6,'#449aff');
    for(const x of [37,105])rect(x,66,15,7,'#fff4c2');
    person(133,48,7);
  }
  if(kind==='cleared'){
    disk(117,26,13,'#fff5b4');
    rect(0,62,156,40,'#404a49');
    for(let i=0;i<5;i++)rect(72-i*2,62+i*9,2+i*2,3,'#e1bd6e');
    person(109,46,6);person(125,57,4);
  }
  if(kind==='evac'){
    rect(20,33,105,47,'#bd9860');rect(21,59,103,7,'#54463c');
    for(let i=0;i<6;i++)rect(23+i*17,38,13,16,'#182a3a');
    for(const x of [34,110])disk(x,80,9,'#171c24');
    for(let i=0;i<7;i++)person(40+i*15,59+i%3*3,5);
  }
  if(kind==='hospital'){
    rect(38,23,81,75,'#bdc9cb');rect(52,54,54,43,'#224058');
    rect(75,26,8,24,'#cb3028');rect(67,34,24,8,'#cb3028');
    person(34,55,6);person(54,58,5);
  }
  if(kind==='studio'){
    rect(0,0,156,102,'#203c55');
    for(let i=0;i<6;i++)rect(5+i*30,0,4,102,'#345979');
    person(80,34,16);rect(29,69,100,33,'#634335');rect(38,72,81,3,'#b49565');
  }
  if(kind==='flight'){
    rect(0,0,156,63,'#98aeb4');
    helicopter(g,97,47,2,1.35,.27,false);
  }
  if(kind==='apache'){
    rect(0,0,156,56,'#9bafb4');
    apache(g,91,58,1.3,1.18,.34,-.07);
  }
  if(kind==='thunder'){
    rect(0,0,156,62,'#9bafb4');
    thunderbolt(g,79,51,1.14,false,-.18,0);
  }
  if(kind==='apc'){
    rect(0,62,156,40,'#4e5860');
    carrier(g,78,79,3.8,.47,1,.3);
  }
  if(kind==='gate') {
    person(19,43,8);
    for(let i=0;i<7;i++){g.fillStyle=i%2?'#ee6454':'#ebd1b3';g.fillRect(i*20+5,80,20,7);}
  }
  if(kind==='crowd')for(let i=0;i<14;i++){
    const x=i*12,y=52+(i*17)%28;
    g.fillStyle='#0a141f';g.beginPath();g.arc(x,y,6,0,Math.PI*2);g.fill();g.fillRect(x-7,y+6,15,45);
  }
  if(kind==='tank'){
    rect(0,75,156,27,'#435058');
    for(let i=0;i<8;i++)person(i*22,44+i%3*6,3.8);
    g.save();g.translate(83,95);g.scale(5,5);brute(g,0,0,-1,.27,.85,.67,{});g.restore();
  }
  const lights=burning?[[81,64,'#ffc251'],[45,60,'#ff411e']]:
    ['studio','flight','cleared','apc','apache','thunder'].includes(kind)?[]:kind==='patrol'||kind==='gate'?[[64,35,'#ff2013'],[91,35,'#238bff']]:
    [[29,66,'#ff3e1a'],[121,71,'#37aeff']];
  for(const [x,y,c] of lights) {
    const radius=kind==='flash'?84:22;
    const glow=g.createRadialGradient(x,y,2,x,y,radius);
    glow.addColorStop(0,kind==='flash'?'#fffbd9':c);glow.addColorStop(1,c+'00');
    g.fillStyle=glow;g.fillRect(0,0,156,102);
  }
  g.filter='none';
  const data=g.getImageData(0,0,156,102);
  for(let i=0;i<data.data.length;i+=4) {
    const x=(i/4%156)/156-.5,y=Math.floor(i/624)/102-.5;
    const noise=Math.random()*36-18-78*(x*x+y*y);
    for(let j=0;j<3;j++)data.data[i+j]+=noise;
  }
  g.putImageData(data,0,0);
  for(let y=0;y<102;y+=4)rect(0,y,156,1,'#0b17252a');
  rect(4,4,10,10,'#c32430');rect(16,4,94,11,'#081622a0');
  g.font='bold 10px monospace';g.fillStyle='#ffffff';g.fillText(feeds[kind],20,13);
  return cv;
}

export class Bulletin {
  constructor(node,focus) {
    this.node=node;
    this.ctx=node.querySelector('canvas').getContext('2d');
    this.frames=Object.fromEntries(Object.keys(feeds).map(k=>[k,shot(k)]));
    this.ticker=node.querySelector('footer span');
    node.querySelector('button').onclick=()=>focus(this.current);
    this.reset();
  }
  reset() {
    this.queue=[];this.current=null;this.until=0;
    this.stopVoice();
  }
  stopVoice(){
    if(this.utterance)window.speechSynthesis?.cancel();
    this.utterance=null;
  }
  push(item) {
    const score=rank[item.kind]||1;
    if(score>=9)this.queue.length=0;
    if(!this.current||score>=9||item.time>=this.until||score>(rank[this.current.kind]||1)+1) {
      this.show(item,item.time);
    } else {
      this.queue=this.queue.filter(n=>n.kind!==item.kind);
      this.queue.push(item);
      this.queue.sort((a,b)=>rank[b.kind]-rank[a.kind]||a.time-b.time);
    }
  }
  tick(sim) {
    this.queue=this.queue.filter(e=>sim.time-e.time<10);
    if(sim.time>=this.until&&this.queue.length)this.show(this.queue.shift(),sim.time);
    const strip='ГН24   •   Очагов '+sim.active.length+'   /   Спасено '+sim.saved+
      '   /   На борту '+sim.flights.reduce((sum,f)=>sum+f.load,0)+'   /   Вакцина '+Math.floor(sim.doses*100)+'%   /   Выживаемость '+sim.survival+'%　 /　 ';
    this.ticker.textContent=strip.repeat(2);
  }
  show(item,time) {
    this.current=item;this.until=time+3;
    const k=item.kind;
    const title=item.time===0?'Вспышка в городе':k==='rescued'?'Борт вернулся':headlines[k];
    const frame=source(item);
    this.ctx.drawImage(this.frames[frame],0,0);
    this.node.querySelector('time').textContent=[Math.floor(item.time/60),item.time%60].map(n=>String(n).padStart(2,'0')).join(':');
    this.node.querySelector('strong').textContent=title;
    this.node.querySelector('small').textContent=item.text;
    if(this.voice&&rank[k]>=5&&window.speechSynthesis) {
      this.stopVoice();
      const phrase=new SpeechSynthesisUtterance(title);
      phrase.lang='ru-RU';phrase.rate=1.04;
      this.utterance=phrase;
      window.speechSynthesis.speak(phrase);
    }
  }
}

// Немузыкальные эффекты — фильтрованный шум лопастей и меняющий высоту сигнал сирены.
export function effects(ctx,noise) {
  const rotor=ctx.createGain(), pulse=ctx.createOscillator(), mod=ctx.createGain();
  const low=ctx.createBiquadFilter();low.frequency.value=170;
  rotor.gain.value=0;mod.gain.value=0;pulse.frequency.value=13;
  noise.connect(low).connect(rotor).connect(ctx.destination);pulse.connect(mod).connect(rotor.gain);pulse.start();
  const siren=ctx.createOscillator(), level=ctx.createGain();
  siren.type='triangle';level.gain.value=0;siren.connect(level).connect(ctx.destination);siren.start();
  let last=-1;
  return (strength,alarm)=>{
    const t=ctx.currentTime;
    if(t-last<.08)return;
    last=t;
    rotor.gain.setTargetAtTime(strength*.32,t,.1);
    mod.gain.setTargetAtTime(strength*.3,t,.1);
    level.gain.setTargetAtTime(alarm?.038:0,t,.08);
    siren.frequency.setTargetAtTime(615+220*Math.sin(t*3),t,.06);
  };
}
