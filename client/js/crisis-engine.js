import { operations, updatePerimeter, advance, borderPost, StreetTraffic, postFor, patrols } from './outbreak.js';
import { streetsIn, exitsFor, mobilize, recountSheltered } from './quarantine.js';
import { populate, avoidThreat, safeGap, clearStreet, scanStreets, moveResidents, updateStreetLife, disperse } from './street-life.js';
import { drive } from './armored.js';
import { launchApache } from './air-support.js';
import { address, prepareServices, deploy, evacuate, goToRoof } from './road-ops.js';
// Один шаг сценария — секунда. Отряды и группы заражённых работают на копии карты.
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const clamp = x => Math.max(0,Math.min(1,x));

export { clearStreet };

export const roles = ['S.T.A.R.S.', 'Полиция', 'Медики', 'Вакцина'];
export const plans = [[38,26,20,16],[22,22,18,38],[24,18,40,18],[30,40,15,15]];

// Сравниваем средний балл завершённых попыток, периодически проверяем другие планы.
export function choosePlan(log) {
  const values = plans.map((_,i) => log.filter(r=>r.plan===i).map(r=>r.score));
  const utility = values.map(v=>v.length ? v.reduce((a,b)=>a+b)/v.length +
    14*Math.sqrt(Math.log(log.length+1)/v.length) : Infinity);
  return utility.indexOf(Math.max(...utility));
}

export function districts(buildings, types, size=6, map=null) {
  const cells = new Map();
  const roads=map&&{w:map.w,h:map.h,road:map.road,kind:map.kind,at:map.at};
  for (const b of buildings) {
    if (!b.state) continue;
    const i=Math.floor(b.x/size), j=Math.floor(b.y/size), key=i+','+j;
    if (!cells.has(key)) cells.set(key,{name:String.fromCharCode(65+i%26)+(j+1),
      x:0,y:0,i,j,size,people:0,ids:[],sites:{}});
    const d=cells.get(key);
    d.x+=b.x+b.w/2; d.y+=b.y+b.h/2; d.people+=b.residents;
    d.ids.push(b.id);
    d.sites[types[b.type].category] ??= b.id;
    const type=types[b.type];
    address(d,b,type,roads);
    const center={x:b.x+b.w/2,y:b.y+b.h/2};
    if(type.category==='HEALTH') d.clinic=center;
    if(type.category==='INDUSTRY'&&!map)d.complex=center;
    if(type.category==='PARKING'||['sports_ground','park_stadium'].includes(type.id))
      d.pad={...center,label:type.category==='PARKING'?'парковка':'стадион',height:type.id==='parking_garage'?29:0};
    else if(!d.pad && ['mall','hospital','medical_center','admin_center','warehouse'].includes(type.id))
      d.pad={...center,label:'крыша',height:({mall:26,hospital:34,medical_center:44,admin_center:55,warehouse:18})[type.id]};
    if(map) {
      for(const [x,y] of [[b.x+b.w,b.y],[b.x,b.y+b.h],[b.x-1,b.y],[b.x,b.y-1]]) {
        if(x>=0&&x<map.w&&y>=0&&y<map.h&&map.road[y*map.w+x]) {
          const open=(dx,dy)=>map.road[(y+dy)*map.w+x+dx]?1:0;
          const score=open(1,0)+open(0,1)+open(1,1)+(x+y)*.001;
          if(!d.street||score>d.street.score)d.street={x:x+.5,y:y+.5,score};
        }
      }
    }
  }
  return [...cells.values()].map(d=>({...d,roads,x:d.x/d.ids.length,y:d.y/d.ids.length}));
}

export class Dispatch {
  constructor(layout, log=[], seed=42) {
    this.plan=choosePlan(log);
    this.weights=[...plans[this.plan]];
    this.seed=seed;
    this.time=0; this.doses=0; this.remaining=null; this.result=null;
    this.saved=0; this.loss=0; this.peak=0; this.trace=[]; this.news=[];
    this.listeners=new Set();
    this.zones=layout.map(d=>({...d,heat:0,shield:0,evac:0,attacked:false,pressure:0,
      reserved:0,cooldown:0,breach:0,color:'green'}));
    if (!this.zones.length) throw Error('Нет действующих зданий');
    this.grid=new Map(this.zones.map(d=>[d.i+65536*d.j,d]));
    for (const d of this.zones) {
      d.near=this.zones.filter(n=>n!==d && Math.abs(n.i-d.i)+Math.abs(n.j-d.j)===1);
      d.streets=streetsIn(d);
      if(d.streets.length&&(!d.street||this.zoneAt(d.street)!==d)){
        d.street=d.streets.reduce((a,b)=>dist(a,d)<dist(b,d)?a:b);
      }
      d.exits=exitsFor(d);
    }
    const select=category=>this.zones.filter(d=>d.sites[category]!=null);
    const base=select('ADMIN')[0] || this.zones[0];
    this.base=base;this.flights=[];this.columns=[];this.lost=0;this.nextLift=2;this.nextDrop=1;
    this.reserved=0;this.airSaved=0;this.footSaved=0;this.lastClear=-5;
    const sources=select('INDUSTRY');
    this.origin=sources[Math.abs(seed)%sources.length] || base;
    this.origin.heat=.68;
    this.population=Math.max(1,this.zones.reduce((sum,d)=>sum+d.people,0));
    this.teams=[];
    this.casualties=[0,1,2].map(()=>({dead:0,infected:0}));
    this.tanksLost=0;
    for (const [role,category] of ['MILITARY','POLICE','HEALTH'].entries()) {
      const sites=select(category);
      const count=Math.min(5,1+Math.ceil(this.zones.length/32),1+sites.length);
      for(let i=0;i<count*3;i++) {
        const home=sites[i%sites.length]||base;
        this.teams.push({role,home,id:this.teams.length,speed:.88+.04*(i*5%7),
          x:(home.street||home).x,y:(home.street||home).y,state:'patrol',risk:0,target:null});
      }
    }
    this.groups=[];
    this.serial=0;
    this.sheltered=0;this.screening=0;
    mobilize(this);
    prepareServices(this);
    updatePerimeter(this);
    populate(this);
    recountSheltered(this);
    this.updateLocals();
    this.report('alert','Амбрелла объявила об утечке. Первые заражённые замечены '+(sources.length?'в промзоне ':'в квартале ')+this.origin.name+'.',this.origin);
  }
  subscribe(fn) { this.listeners.add(fn); return ()=>this.listeners.delete(fn); }
  report(kind,text,zone) {
    const item={kind,text,time:this.time,x:zone?.x,y:zone?.y};
    this.news.push(item);
    for(const fn of this.listeners) fn(item);
  }
  get active() { return this.zones.filter(d=>d.heat>0); }
  zoneAt(p) {
    const size=this.zones[0].size;
    return this.grid.get(Math.floor(p.x/size)+65536*Math.floor(p.y/size));
  }
  updateLocals(){updateStreetLife(this);}
  get survival() { return Math.round(100*(1-this.loss)); }
  get power() {
    const sum=this.weights.reduce((a,b)=>a+b,0);
    return this.weights.map(v=>v/Math.max(1,sum));
  }
  rand() {
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }
  step() {
    if(this.result) return;
    this.time++;
    for (const list of [this.groups,this.teams,this.columns,this.flights]) for(const u of list) {
      u.prevX=u.x;u.prevY=u.y;u.prevTrack=u.trackEnd;u.segment=null;
      u.previousState=u.state;
      if(u.role<2)u.lastAction=u.action?.end>1?u.action:null;
      u.patient=null;
    }
    const p=this.power;
    if(this.time===5) this.report('news','«Амбрелла» отказалась комментировать причины прорыва.');
    if(this.time===12 || this.time===24) {
      const exposed=this.zones.filter(d=>!d.controlled);
      const site=(this.time===12 && exposed.find(d=>d.sites.POLICE!=null)) ||
        exposed[Math.floor(this.rand()*exposed.length)]||this.origin;
      site.heat=Math.max(.65,site.heat);
      this.report('alert','Новая вспышка в квартале '+site.name+'. Штаб объявил эвакуацию.',site);
    }
    // Уличные медики помогают исследованиям, пока обе службы получают бюджет.
    const fieldWork=this.zones[0].roads?Math.min(p[2],p[3])*.6:0;
    this.doses=clamp(this.doses+Math.min(.4,p[3]+fieldWork)*.066);
    if(this.doses===1 && !this.ready) {
      this.ready=true;
      this.report('news','Медпункты получили вакцину. Началась массовая защита кварталов.');
    }
    // Сопровождение ускоряет развоз, но без медиков доставка невозможна.
    const escort=this.zones[0].roads?Math.min(p[2]*.12,p[1]*.06):0;
    const delivery=this.ready?Math.min(.064+p[1]*.02,p[2]*.36+escort):0;
    for(const d of this.zones) {
      d.pressure=Math.max(0,d.pressure-3);
      d.shield=Math.max(0,d.shield-.055); d.assigned=[0,0,0];
      if(d.heat>0){
        const growing=d.roads&&d.heat<.36&&d.locals.length<7?.003+d.locals.length*.0015:.026;
        d.heat=clamp(d.heat+(growing+.018*d.heat)*(1-d.shield*.6)-delivery);
      }
      if(d.heat>.5 && d.sites.POLICE!=null && !d.attacked) {
        d.attacked=true;
        this.report('attack','Заражённые атаковали участок №'+d.sites.POLICE+' в квартале '+d.name+'.',d);
      }
    }
    this.traffic=new StreetTraffic();
    deploy(this);
    updatePerimeter(this);
    scanStreets(this);
    if(this.time===1&&p[0])launchApache(this,this.origin.street||this.origin);
    drive(this);
    moveResidents(this);
    evacuate(this);
    operations(this,p);
    const focus=this.active;
    const packs=patrols(this.teams);
    for(const u of this.teams) {
      const r=u.role;
      if(u.air||u.inCar||u.landed===this.time||u.state==='standby'||u.state==='leaving')continue;
      if(u.guard)continue;
      if(u.sniper){goToRoof(this,u,1.08);continue;}
      const pack=packs.get(u);
      const leader=pack&&pack.leader!==u?pack.leader:null;
      if(u.state==='evacuating') {
        u.target=u.home;
      } else {
        const score=d=>(.7+d.heat+(r===2?d.people/this.population*6:0))/
          (1+dist(d,u)*.035+d.assigned[r]*1.8);
        if(u.reinforce>this.time&&u.target) {
          u.state='patrol';
        } else if(leader?.target?.heat&&(!u.target?.heat||!u.covering)){
          u.target=leader.target;
        } else if(!u.target?.heat || (this.time+u.id)%6===1) {
          let next;
          for(const d of focus)if(d.heat&&(!next||score(d)>score(next)))next=d;
          if(!u.target?.heat||!next||score(next)>score(u.target)*1.25)u.target=next;
        }
        if(!u.target) {u.state='patrol';u.covering=false;u.retreat=false;continue;}
        u.target.assigned[r]++;
      }
      const d=u.target;
      const goal=postFor(u,d,this.teams,leader);
      const backing=avoidThreat(this,u);
      const threat=d.roads&&this.threats.nearest(u,r===2?2.45:2.15,d.roads);
      const holding=!!threat&&!backing&&u.state!=='evacuating';
      u.covering=holding;
      if(holding)u.dir=threat.x-u.x<threat.y-u.y?-1:1;
      const pace=leader&&dist(leader,u)>2.1?1.08:!leader&&pack?.stretch>3.1?.78:1;
      const desired=Math.min(1.38,(r===0?1.24:1.13)*u.speed*pace);
      u.pace=backing||holding?0:Math.min(desired,(u.pace||0)+.52);
      const reached=!backing&&!holding&&advance(u,goal,d.roads,d.roads?u.pace:(1.2+5*p[r])*u.speed,this.traffic,
        (a,b)=>!!this.threats.nearest(b,safeGap(u),d.roads,{posts:this.posts}));
      if(reached||u.yielding)u.pace=0;
      const local=threat&&this.zoneAt(threat);
      const arrived=reached||((backing||holding||u.yielding)&&dist(u,d.street||d)<2.85);
      if(u.state==='evacuating') {
        if(arrived){u.risk=0;u.state='patrol';u.target=null;}
        continue;
      }
      // Боец может помочь на своей улице, сохраняя дальнее назначение.
      const engaged=local?.heat?local:arrived?d:null;
      u.state=engaged?'combat':'patrol';
      if(!engaged)continue;
      if(!p[r]) {u.state='patrol';continue;}
      if(r===0 && engaged===this.origin && !this.assault && engaged.heat>0) {
        this.assault=this.time;
        this.report('assault','S.T.A.R.S. вошли в комплекс «Амбреллы». Внутри видны вспышки.',engaged.complex||engaged);
      }
      if(r===1) engaged.shield=clamp(engaged.shield+.31*p[r]);
      u.risk=clamp(u.risk+engaged.heat*.075*(1-engaged.shield));
      engaged.heat=clamp(engaged.heat-p[r]*[.06,.018,.036][r]);
    }
    // Сначала все занимают позиции. Каждый медик помогает одному пострадавшему.
    const treated=new Set();
    for(const u of this.teams){
      if(u.role!==2||u.state!=='combat'||u.air||!p[2])continue;
      const patient=this.teams.filter(v=>v!==u&&!v.air&&v.state==='combat'&&!treated.has(v)&&
        v.risk>0&&dist(v,u)<2.5&&clearStreet(u.target.roads,u,v))
        .sort((a,b)=>b.risk-a.risk)[0];
      if(patient){
        treated.add(patient);
        patient.risk=clamp(patient.risk-p[2]*.19);
        u.patient=patient;
      }
    }
    if(this.zones[0].roads&&!this.ready){
      for(const d of this.zones)d.incoming=0;
      for(const g of this.groups)g.target.incoming++;
      for(const d of focus)if(d.heat)disperse(this,d);
    }
    for(const d of this.active) {
      if(!d.roads&&d.near.length && !this.ready && this.rand()<d.heat*.31*(1-d.shield*.65)) {
        const target=d.near[Math.floor(this.rand()*d.near.length)];
        const gate=d.roads?null:borderPost(target,d);
        const start=d.street||d;
        for(let i=0;i<Math.ceil(d.heat*3);i++){
          const id=++this.serial;
          this.groups.push({id,x:start.x,y:start.y,target,gate,count:1,
            depart:this.time+i,speed:.9+(id*7%11)*.065});
        }
      }
      this.loss=Math.min(1-(this.saved+this.reserved+this.indoorResidents)/this.population,this.loss+
        .016*d.heat*(1-d.evac)*d.people/this.population);
    }
    updateStreetLife(this,p,delivery);
    updatePerimeter(this);
    recountSheltered(this);
    const active=this.active,n=active.length;
    // Одиночный забег виден на карте, но для оценки масштаба бедствия
    // учитываем только закрепившиеся очаги. Для победы очищаем все.
    const outbreaks=active.filter(d=>!d.roads||d.heat>.4).length;
    this.trace.push([this.survival,n]);
    this.peak=Math.max(this.peak,n);
    if(this.survival<=50 && !this.half) {
      this.half=true; this.report('alert','Выживаемость упала до 50%. Штаб призывает к эвакуации.');
    }
    if(this.time%10===0) this.report('news','В зоне риска кварталов — '+n+'. Эвакуировано жителей — '+Math.round(this.saved)+'.');
    const inTransit=this.trucks.some(v=>!v.done&&!v.cancelled);
    if(this.time>=25&&!n&&!this.groups.length){
      if(!inTransit&&(this.columns.every(c=>c.protected)||this.time>=90))return this.finish(true);
      if(this.remaining!=null){
        this.remaining=null;
        this.report('news','Угроза устранена. Отсчёт отменён, штаб завершает эвакуацию.');
      }
      return;
    }
    if(this.remaining!=null) {
      if(--this.remaining===0) return this.finish(false);
      if([30,10,5].includes(this.remaining)) this.report('alert','До удара осталось '+this.remaining+' сек. Ещё можно остановить отсчёт.');
    } else if(this.time>=90 || this.survival<=50 || outbreaks>=Math.max(5,this.zones.length*.36)) {
      this.remaining=60;
      this.report('protocol','Активирован ядерный протокол. Для отмены локализуйте все очаги за 60 секунд.');
    }
  }
  finish(win) {
    this.report(win?'clear':'blast',win?'Распространение остановлено. Карантин снят.':'Ядерный удар. Связь с городом прервана.',this.origin);
    this.result={win,plan:this.manual?-1:this.plan,weights:[...this.weights],time:this.time,
      score:Math.round((win?45:0)+this.survival*.35+20*(1-this.peak/this.zones.length)),
      saved:Math.round(this.saved),sheltered:this.sheltered,airSaved:this.airSaved,footSaved:this.footSaved,truckSaved:this.truckSaved,lost:this.lost,
      survival:this.survival,peak:this.peak,casualties:this.casualties,tanksLost:this.tanksLost,news:this.news,trace:this.trace};
  }
}
