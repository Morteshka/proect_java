// Фонограмма трейлера. Флаг --music добавляет две записи к голосам и шумам.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {cuts,seconds,flashAt} from './trailer-cuts.mjs';
const folder=process.env.TRAILER_AUDIO||path.join(os.homedir(),'Downloads');
const music=process.argv.includes('--music');
const [alarm,lift,drop,,apache,apc,thunder,,finale,card]=cuts.slice(6).map(row=>row[0]);
const ff=process.env.FFMPEG||'ffmpeg',dir='target/trailer/';
const run=args=>execFileSync(ff,['-y','-loglevel','error','-nostdin',...args],{stdio:'inherit'});
fs.mkdirSync(dir,{recursive:true});
const hz=44100,n=seconds*hz,tau=2*Math.PI;
const left=new Float32Array(n),right=new Float32Array(n);
const clamp=x=>Math.max(0,Math.min(1,x));
const env=(t,d,a,r)=>clamp(t/a)*clamp((d-t)/r);
let seed=17;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function sound(start,duration,pan,render){
  const first=Math.round(start*hz);
  for(let i=0;i<hz*duration&&first+i<n;i++){
    const t=i/hz,x=render(t,i),p=typeof pan==='function'?pan(t):pan;
    left[first+i]+=x*Math.sqrt(1-p);right[first+i]+=x*Math.sqrt(1+p);
  }
}
function air(start,duration,amp,cut,pan=0,shape){
  let low=0,bass=0;
  sound(start,duration,pan,t=>{
    low+=(random()*2-1-low)*cut;bass+=(low-bass)*cut*.12;
    const gain=shape?shape(t):env(t,duration,Math.min(.4,duration*.18),duration*.4);
    return amp*(low-bass)/Math.sqrt(cut)*gain;
  });
}
// Ветер, костёр и короткие птичьи переклички за деревней.
for(const p of [-.6,.6])air(0,alarm+.12,.018,.018,p,t=>env(t,alarm+.12,1,.6)*(.62+.23*Math.sin(t*1.63+p)+.08*Math.sin(t*4)));
air(.05,5.2,.009,.6,.18);
for(let j=0;j<93;j++){
  const d=.007+random()*.054;
  air(.4+random()*4.4,d,.032+.054*random(),.51,.1+random()*.24,t=>Math.exp(-t*7/d));
}
for(const [start,pan] of [[.9,.45],[3.3,-.47],[6.3,-.6],[7.8,.52]]){
  for(let j=0;j<3;j++){
    const d=.08+.15*random(),pitch=1970+random()*1100;
    let phase=0;
    sound(start+j*.32,d,pan,t=>{
      phase+=tau*(pitch+600*Math.sin(5.3*t/d)+110*Math.sin(123*t))/hz;
      return .026*Math.sin(phase)*Math.sin(Math.PI*t/d)**2;
    });
  }
}
// Гул улицы и парный стук колёс на стыках рельсов.
for(const p of [-.65,.65])air(8.62,alarm-8.42,.041,.009,p,t=>env(t,alarm-8.42,1.3,.32)*(.64+.17*Math.sin(3*t+p)));
air(12.73,4,.073,.015,t=>.5-.25*t);
for(let at=13;at<16.44;at+=.49){
  const pan=.54-.31*(at-13),level=env(at-12.65,4.2,1.46,1.53);
  for(const delay of [0,.101]){
    const amp=level*(delay?.72:1)*(.85+.24*random());
    air(at+delay,.1,amp*.14,.38,pan,t=>Math.exp(-89*t));
    sound(at+delay,.29,pan,t=>amp*(.082*Math.sin(tau*97*t)*Math.exp(-24*t)
      +.032*Math.sin(tau*442*t)*Math.exp(-37*t)+.019*Math.sin(tau*1267*t)*Math.exp(-29*t)));
  }
}
function passing(start,duration,level,reverse=1){
  const pan=t=>reverse*.74*Math.tanh((t-duration*.5)*1.6);
  for(const [cut,amp] of [[.01,1],[.031,.54],[.23,.16]]){
    air(start,duration,level*amp,cut,pan,t=>Math.sin(Math.PI*t/duration)**3*(.82+.095*Math.sin(24*t)));
  }
}
passing(16.05,4.7,.096);
passing(18.9,2.15,.058,-1);
for(const pan of [-.6,.6])air(alarm,finale-alarm,.026,.021,pan,t=>env(t,finale-alarm,.15,1.2)*(.72+.16*Math.cos(t*2.7+pan)));
function rotor(start,d,pan){
  let phase=0;
  air(start,d,.104,.019,pan,t=>{
    phase+=tau*(12.1+.44*Math.sin(t*2.8))/hz;
    return env(t,d,.86,1.3)*(.26+.78*Math.max(0,Math.cos(phase))**3);
  });
  air(start,d,.038,.007,pan);
}
rotor(lift-.85,drop-lift+4.4,t=>.5-.085*t);
rotor(apache-.6,4.9,t=>-.61+.25*t);
passing(finale+.12,3.55,.105);
// Шлейф взрыва продолжается под титром.
air(flashAt,.8,.42,.2,0,t=>Math.exp(-6.3*t));
air(flashAt+.01,4.5,.51,.008,0,t=>env(t,4.5,.035,3.6)*Math.exp(-.4*t));
for(const p of [-.7,.7])air(flashAt+.13,4.9,.252,.0034,p,t=>env(t,4.9,.14,4.6));
for(let i=0;i<26;i++)air(flashAt+.22+random()*1.64,.24,.086,.07,random()*1.56-.78,t=>Math.exp(-17*t));
air(card+.06,1.5,.073,.012,.1);

// Время отсчитывается от начала исходного файла до изменения громкости.
const sources={
  swimming:'Flawed Mangoes Swimming.mp3',
  alice:'28_weeks_later_10. Don Abandons Alice.mp3',
  street:'the-sound-of-gunfire-and-the-screams-of-soldiers.mp3',
  thunder:'@snju.002=202b6e.mp3',
  radio:'@7yxarik_mitya=4e04dd (online-audio-converter.com).mp3',
  armor:'@tiger_dos=a1e177 (online-audio-converter.com).mp3',
  air:'air-siren-air-raid-alarm-air-siren-alarm.mp3',
  ship:'ship39s-siren-alarm-on-the-ship.mp3',
  news:'@zebraf1lmz=1652c8 (online-audio-converter.com).mp3'
};
function excerpt(key,start,end,eq=''){
  // Static, xhunterko (CC0), https://opengameart.org/content/static
  // Horse Trotting, EZduzziteh (CC0), https://opengameart.org/content/horse-trotting
  const local={static:'scripts/trailer-static.wav',trot:'scripts/trailer-trot.ogg'};
  const file=local[key]||path.join(folder,sources[key]);
  const filter='atrim=start='+start+':end='+end+',asetpts=PTS-STARTPTS'+(eq?','+eq:'');
  const bytes=execFileSync(ff,['-nostdin','-v','error','-i',file,'-af',filter,
    '-ar',String(hz),'-ac','2','-f','f32le','-'],{maxBuffer:24*1024*1024});
  const audio=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  if(Math.abs(audio.length/2/hz-(end-start))>.02)throw Error('Неполная запись '+file);
  return audio;
}
function place(clip,at,gain,attack=.02,release=.06,pan=0){
  const first=Math.round(at*hz),length=clip.length/2;
  if(first<0||first+length>n)throw Error('За границей монтажа '+at);
  for(let i=0;i<length;i++){
    const t=i/hz;
    const g=env(t,length/hz,attack,release)*(typeof gain==='function'?gain(t):gain);
    const p=typeof pan==='function'?pan(t):pan;
    left[first+i]+=clip[2*i]*g*Math.sqrt(1-p);
    right[first+i]+=clip[2*i+1]*g*Math.sqrt(1+p);
  }
}
const ramp=(t,a,b)=>clamp((t-a)/(b-a));
const newsAt=alarm+1.18, radioAt=flashAt-18.09;
place(excerpt('trot',.04,4.85,'highpass=f=78'),4.77,.5,.5,.86,t=>-.38+.19*t);
const noise=excerpt('static',0,1.3,'highpass=f=340,lowpass=f=6200');
place(noise,alarm-.34,t=>.84*(1-.84*env(t-.15,.095,.006,.02)),.08,.94);
place(noise.subarray(0,2*Math.round(.31*hz)),newsAt+19.81,1.55,.035,.092);
place(noise.subarray(0,2*Math.round(.42*hz)),finale-.21,.26,.03,.24);
// Пропускаем тишину в начале, чтобы гудок прозвучал прямо на склейке.
place(excerpt('ship',.26,7.94),alarm,t=>1.15-.88*ramp(t,.66,1.22),.032,.95,-.13);
// Последняя сводка в исходнике заметно громче предыдущих.
place(excerpt('news',0,20,'highpass=f=90'),newsAt,t=>19.8-9.8*ramp(t,15.95,16.28),.012,.18);
place(excerpt('street',62,83,'highpass=f=68,lowpass=f=6800'),drop,
  t=>.138+.153*env(t-3.1,6.35,.55,.85)+.055*ramp(t,10,14),.52,.52,-.14);

// Три отдельных хлопка из одного дубля. Сохраняем двигатель в начале,
// разводим хлопки по кадрам и гасим начало следующего за ними выстрела.
const armor=excerpt('armor',10,12);
const part=(start,end)=>armor.subarray(Math.round(start*hz)*2,Math.round(end*hz)*2);
const hits=[1.038,1.34,1.625];
function threeShots(scene,offsets,level,pan){
  place(part(0,1.03),scene+offsets[0]-1.03,.39,.2,.08,pan);
  hits.forEach((start,j)=>{
    const from=start-.018,to=(hits[j+1]??1.909)-.018;
    const shot=part(from,to),at=scene+offsets[j]-.018;
    place(shot,at,level,.012,.115,pan);
    place(shot,at+.124,level*.13,.018,.14,-pan);
  });
}
threeShots(apache,[.25,1.5,2.75],.46,.19);
threeShots(apc,[.958,2.25,3.625],.64,-.22);

// Начало очереди на 8,90 с исходника совпадает с первой вспышкой.
// В паузе переговоров пролёт выходит на первый план.
const jetAt=thunder+2.25-(8.90-7);
place(excerpt('thunder',7,13),jetAt,t=>
  .105+.315*env(t-1.6,1.92,.34,.45)+.033*ramp(t,3,3.4),.26,.62,t=>.57-.19*t);
place(excerpt('air',0,8.35),flashAt-8.55,.47,.12,1.39,.16);
place(excerpt('radio',5,23),radioAt,t=>
  1.26-.94*env(t-8.68,1.94,.26,.23)-.58*ramp(t,17.1,17.55),.008,.16);

if(music){
  // Первые помехи обрывают гитару. Оставляем сирене отдельный акцент.
  place(excerpt('swimming',0,alarm-.30),0,.41,.13,.12);
  const at=alarm+.32;
  // Вступление электрогитар на 50,82 с совпадает со сменой плана на «Апач».
  const from=50.82-(apache-at);
  place(excerpt('alice',from,from+flashAt-at-.29),at,t=>{
    const now=at+t;
    const level=.86-.35*ramp(now,lift-.8,lift+1)-.10*ramp(now,apache-.3,apache+.7);
    const flight=env(now-thunder-1.6,3,.62,.75);
    return level*(1-.38*flight)*(1-.55*ramp(now,finale+1,flashAt-.7));
  },.85,.56);
  // Под финальный титр возвращается тихое окончание той же записи.
  const tail=flashAt+.525;
  place(excerpt('alice',152,152+seconds-tail),tail,3.8,1.2,1.25);
}

// Мягкое ограничение пиков при наложении нескольких дорожек.
const data=Buffer.alloc(n*4);
for(let i=0;i<n;i++){
  const gain=env(i/hz,seconds,.42,.8);
  for(let c=0;c<2;c++){
    const x=(c?right:left)[i]*gain;
    const sample=x/Math.pow(1+(x/.83)**6,1/6);
    data.writeInt16LE(Math.round(32767*sample),4*i+2*c);
  }
}
const mix=dir+(music?'mix-music':'mix');
fs.writeFileSync(mix+'.pcm',data);
run(['-f','s16le','-ar',String(hz),'-ac','2','-i',mix+'.pcm','-c:a','pcm_s16le',mix+'.wav']);
if(process.argv.includes('--mux')){
  run(['-i','docs/project-outbreak-clean.mp4','-i',mix+'.wav','-map','0:v:0','-map','1:a:0',
    '-c:v','copy','-c:a','aac','-b:a','256k','-metadata','title=ПРОЕКТ — АУТБРЕЙК',
    '-movflags','+faststart',music?'docs/project-outbreak-music.mp4':'docs/project-outbreak.mp4']);
}
