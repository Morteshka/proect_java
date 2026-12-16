import { TH, TW, vehicleSprite } from './sprites.js';

export const CIVIL=4, ZOMBIE=5;
export const WALK=0, RUN=1, FIGHT=2, FALL=3, WAIT=4;
const kinds=['stars','police','medic','worker','walker','infected'];
const offsets=[[0,0]];
for(let ring=1;ring<=3;ring++)for(let i=0;i<ring*6;i++){
  const a=i*Math.PI/(ring*3);
  offsets.push([Math.cos(a)*ring*6.35,Math.sin(a)*ring*5.35]);
}

function ease(f){
  f=Math.min(1,Math.max(0,f));
  return f*f*(3-2*f);
}

// Винтовка и начало луча используют одну проекцию, включая укорочение
// силуэта при повороте вдоль линии взгляда камеры.
export function sniperPose(x,y,dir,target){
  if(target)dir=target.x<x?-1:1;
  const sx=x+.75*dir,sy=y-4.85;
  const angle=target?Math.atan2(target.y-sy,(target.x-sx)*dir):.21;
  const length=9.6*(1-.46*Math.sin(angle)**2);
  return {dir,angle,length,sx,sy,x:sx+dir*Math.cos(angle)*length,y:sy+Math.sin(angle)*length};
}

function longSilhouette(g,length){
  g.save();g.scale(length/9.6,1);
  g.fillStyle='#19282e';
  g.fillRect(-1.12,-.55,5.87,1.04);
  g.fillRect(4.5,-.29,5.1,.58);
  g.fillRect(8.35,-.42,1.25,.84);
  g.fillRect(1.33,.16,.78,1.18);
  g.fillRect(1.22,-1.34,2.4,.93);
  g.fillStyle='#6b7b68';
  g.fillRect(2.94,-.44,2.63,.67);
  g.fillStyle='#a5d6cd';g.fillRect(3.35,-1.32,.32,.7);
  g.restore();
}

// Ноги анимируются отдельно от корпуса. Поворот и наклон происходят вокруг стоп.
function pedestrian(g,x,y,role,pose,phase,dir,t,zoom,state,actor,f) {
  const sprite=vehicleSprite(actor?.sniper?'sniper':kinds[role],0,role===CIVIL?phase%8:0,true);
  if(!sprite.ready)return;
  const infected=role===ZOMBIE;
  const wave=Math.sin(state?.cycle??(t*7+phase));
  const stride=state?.stride??0;
  const effort=state?.effort??0;
  const fall=pose===FALL?ease((f-actor.hit)/.27):0;
  const impact=actor?.hit==null?0:Math.sin(Math.PI*ease((f-actor.hit)/.25));
  const action=actor?.action||actor?.lastAction;
  let kick=0;
  if(action){
    const age=f+(actor.action?0:1)-action.start;
    for(let i=0;i<(action.shots||1);i++){
      const dt=age-i*(action.gap||0);
      if(dt>=0&&dt<.1)kick=Math.max(kick,Math.sin(Math.PI*ease(dt/.1)));
    }
  }
  const assist=actor?.patient?effort*ease(f/.28)*ease((1-f)/.24):0;
  const reach=infected?effort*Math.sin(Math.PI*f)**2:0;
  const service=role===0||role===1;
  const brace=service?(state?.brace||0):0;
  const signal=service&&actor?.guard&&actor.station?.checking?
    Math.sin(Math.PI*Math.min(1,((t+phase*.47)%4)/1.45))**2*(1-brace):0;
  const bob=stride*wave*wave*(service?.29:.42);
  g.save();
  g.translate(x,y);
  if(dir<0)g.scale(-1,1);
  if(fall)g.globalAlpha*=1-ease((f-actor.hit-.22)/.24);
  if(fall)g.rotate(-1.48*fall);
  const step=wave*stride*(actor?.retreat?-1:1);
  g.fillStyle=infected?'#47523d':role===2?'#de9d29':'#25343c';
  if(actor?.onRoof||actor?.down){
    g.lineCap='round';g.lineJoin='round';g.lineWidth=1.28;g.strokeStyle='#25343c';
    g.beginPath();g.moveTo(-2.97,-.72);g.lineTo(-1.27,-.55);g.lineTo(-.72,-1.92);g.stroke();
    g.fillStyle='#19282e';g.fillRect(-3.6,-1.48,.93,1.35);
  }else if(zoom<.95){
    g.fillRect(-1.42-step*.7,-2.85,1.32,3-Math.max(0,step)*.45);
    g.fillRect(.18+step*.7,-2.85,1.32,3+Math.min(0,step)*.45);
  }else{
    g.lineCap='round';g.lineJoin='round';g.lineWidth=1.18;g.strokeStyle=g.fillStyle;
    g.beginPath();
    for(let side=-1;side<=1;side+=2){
      const foot=side*(.66+step+.4*effort+.48*brace)+step*.22;
      const lift=Math.max(0,-side*step)*.58;
      g.moveTo(side*.55,-2.68-bob+assist+brace*.85);
      g.lineTo(side*.6+.32*step*side+.6*lift+brace*.78,-1.62-lift*.45+brace*(side<0?.98:.05));
      g.lineTo(foot,-.46-lift);g.lineTo(foot+.36,-.46-lift);
    }
    g.stroke();
  }
  g.translate(-kick*.35,-bob+assist*1.65+brace*1.35+(service?.11*Math.sin(t*3+phase):0));
  const lean=infected?.16+.09*wave+.24*reach:(actor?.retreat?-.14:.11*stride)+.08*effort+.2*assist;
  g.rotate(lean-.34*impact-.07*kick);
  // Срезаем пустые поля и неподвижную тень транспортного спрайта.
  const k=sprite.img.width/sprite.width;
  if(service){
    const scan=Math.sin(t*1.77+phase*1.7)*.22*(1-effort);
    const sx=(sprite.ox-6)*k,sy=(TH/2+sprite.oy-13)*k;
    g.drawImage(sprite.img,sx,sy+6.6*k,12*k,5.15*k,-5.36,-6.4,12,5.15);
    g.drawImage(sprite.img,sx,sy,12*k,6.85*k,-5.36+scan+brace*.27,-13+kick*.15,12,6.85);
    if(actor?.onRoof||actor?.down){g.restore();return;}
    // Сигнал на КПП, короткий шаг, опора на колено и возврат в стойку.
    const ready=effort*.83+(1-effort)*(role===0?.34:.12);
    if(!actor?.guard||effort>.08){
      g.save();g.translate(1.34-kick*.19,-3.39-ready*2.48);g.rotate(.75*(1-effort)-kick*.12);
      g.fillStyle='#192832';
      if(actor?.sniper)longSilhouette(g,8.4);
      else if(role===0){
        g.fillRect(-1.06,-.44,4.22,.84);g.fillRect(2.94,-.25,.84,.42);
        g.fillRect(.31,.28,.59,.78);
        g.fillStyle='#495b5a';g.fillRect(.19,-.4,1.96,.21);
      }else if(effort>.12){
        g.fillRect(.42,-.33,1.99,.64);g.fillRect(.6,.11,.5,.75);
      }
      g.restore();
    }
    // У постового локоть выходит в сторону, ладонь остаётся сбоку от маски.
    const handX=-.94+step*.65+ready*3.55-signal*3.27;
    const handY=-3.69-ready*2.45-signal*2.68;
    g.lineWidth=1.36;g.lineJoin='round';g.lineCap='round';
    g.strokeStyle=role===0?'#394f49':'#386da1';
    g.beginPath();g.moveTo(-1.6,-5.46);
    g.lineTo(-1.84+ready*.8-signal*1.46,-4.05-ready*.51-signal*.54);
    g.lineTo(handX,handY);g.stroke();
    g.fillStyle='#192e36';
    g.beginPath();g.ellipse(handX,handY,.57,.57+signal*.29,-.22*signal,0,Math.PI*2);g.fill();
    if(ready>.25)g.fillRect(1.06,-4.48-ready,1.05,.8);
    g.restore();return;
  }
  g.drawImage(sprite.img,(sprite.ox-6)*k,(TH/2+sprite.oy-13)*k,12*k,11.75*k,-5.36,-13,12,11.75);
  if(infected&&actor?.formerRole<3){
    g.fillStyle=['#354c48','#386798','#d6a636'][actor.formerRole];
    g.fillRect(-1.55,-6,3.15,3.14);
    g.fillStyle='#192e36';g.fillRect(-1.6,-3.35,3.25,.64);
    g.fillStyle='#dfb05a';g.fillRect(.31,-5.78,.74,.66);
  }
  if(zoom>=.95||effort>.05){
    g.fillStyle=infected?'#a1af79':role===2?'#374d54':role===0?'#344642':role===1?'#274974':'#ddae87';
    const arm=effort*(infected?1.8:1.45);
    if(zoom>=.95){
      const hand=-1.4+step*.78+arm*1.35;
      g.strokeStyle=role===2?'#efb527':role===1?'#386da1':infected?'#78935f':'#1b243329';
      g.lineWidth=1.24;g.beginPath();g.moveTo(-1.15,-5.63);
      g.lineTo(-1.55+step*.2,-4.53);g.lineTo(hand,-3.53-arm);g.stroke();
      g.fillRect(hand-.54,-3.77-arm,1.08,1.14);
    }else g.fillRect(-1.65+step*.7+arm,-4.25-arm*.72,1.15+arm,1.22);
    if(effort>.05&&!infected)g.fillRect(1.05,-5.14,1+arm,1.2);
  }
  g.restore();
}

// На общем плане повторяются одинаковые фазы шага. Кэшируем маленькие
// кадры, оставляя непрерывную интерполяцию положения и сортировку по ногам.
const frames=[];
function distant(g,v){
  const tone=v.role===CIVIL?v.phase%8:8;
  const stride=v.state?.stride||0;
  const step=Math.round(Math.sin(v.state?.cycle||0)*Math.min(1,stride)*3);
  const key=(tone*2+Number(v.dir<0))*7+step+3;
  let cv=frames[key];
  if(!cv){
    if(!vehicleSprite(kinds[v.role],0,tone%8,true).ready)return;
    cv=document.createElement('canvas');cv.width=24;cv.height=32;
    const ctx=cv.getContext('2d');ctx.scale(2,2);
    pedestrian(ctx,6,14,v.role,WALK,v.phase,v.dir,0,1.1,
      {cycle:Math.asin(step/3),stride:step?1:0,effort:0},null,0);
    frames[key]=cv;
  }
  g.drawImage(cv,v.x-6,v.y-14,12,16);
}
// Широкие плечи, тяжёлая поступь и рваная рабочая форма.
export function brute(g,x,y,dir,t,stride,attack,actor){
  const fall=actor.hit==null?0:ease((t%1-actor.hit)/.32);
  const flinch=actor.stagger==null?0:Math.max(0,1-Math.abs(t-actor.stagger-.1)*6);
  const step=Math.sin(t*5.2)*stride;
  const oval=(x,y,w,h,color)=>{
    g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
  };
  g.save();g.translate(x,y);g.scale(dir,1);g.lineJoin='round';
  if(actor.hit!=null)g.globalAlpha*=1-ease((t%1-actor.hit-.22)/.24);
  g.rotate(-fall*1.52-flinch*.14);
  for(const s of [-1,1]){
    const foot=s*(1.67+step*1.38);
    g.lineWidth=2.9;g.lineCap='round';g.strokeStyle='#424638';
    g.beginPath();g.moveTo(s*1.3,-4.65);g.lineTo(foot,-1);g.stroke();
    oval(foot+.36,-.75,1.77,.85,'#283235');
  }
  g.translate(.36*step,.5*Math.abs(step)+.5*flinch);
  const arm=(s,front)=>{
    const reach=attack*(.48+.52*Math.sin(10*t));
    const ax=s*4.2,hand=ax+s*step*1.62+reach*4.8,ay=-4.5-2*Math.max(0,-s*step)-reach*4;
    g.strokeStyle=front?'#768556':'#526041';g.lineWidth=3.45;
    g.beginPath();g.moveTo(ax*.75,-9.6);g.lineTo(ax*1.22,-7.7);g.lineTo(hand,ay);g.stroke();
    oval(hand,ay,1.94,1.89,front?'#9aa76a':'#738452');
    oval(ax*.88,-10.07,2.38,2.22,front?'#a2ae72':'#778656');
  };
  arm(1,false);
  oval(0,-7.45,3.89,4.76,'#424e3a');
  oval(.16,-9.58,4.62,3.7,'#91a366');
  g.fillStyle='#af5934';g.beginPath();g.moveTo(-3.64,-11.3);g.lineTo(-1.35,-12.1);
  g.lineTo(.29,-8);g.lineTo(2.94,-8.99);g.lineTo(2.79,-5);g.lineTo(-2.87,-4.66);g.fill();
  g.fillStyle='#edb860';g.fillRect(-2.62,-6.5,5.48,.78);
  g.fillStyle='#344038';g.fillRect(-2.88,-4.8,5.72,1.1);
  arm(-1,true);
  oval(1.11,-12.33,2.69,2.75,'#61724a');
  oval(1.39,-12.55,2.44,2.48,'#bbbf82');
  g.fillStyle='#3d4837';g.fillRect(.1,-13.02,3.76,.91);
  g.fillStyle='#ffbb66';g.fillRect(.48,-12.9,1.05,.55);g.fillRect(2.94,-12.9,.61,.55);
  g.fillStyle='#5e6143';g.fillRect(1.5,-11.24,2.02,.58);
  if(flinch)oval(0,-8,3,3,'rgba(255,215,164,'+flinch*.62+')');
  g.restore();
}

function paint(g) {
  if(this.alpha<1){g.save();g.globalAlpha*=this.alpha;}
  if(this.prop)this.prop(g,this.x,this.y,1,this.dir,this.t,this.phase);
  else if(this.actor?.tank)brute(g,this.x,this.y,this.dir,this.clock,this.state.stride,this.state.effort,this.actor);
  else if(this.zoom<1.38&&this.role>=CIVIL&&this.pose!==FALL&&this.pose!==FIGHT&&!(this.actor?.formerRole<3))distant(g,this);
  else pedestrian(g,this.x,this.y,this.role,this.pose,this.phase,this.dir,this.t,this.zoom,this.state,this.actor,this.f);
  if(this.alpha<1)g.restore();
}

// Храним мировые координаты. Панорамирование и масштаб применяет сама карта.
export class Crowd {
  constructor(map) {
    this.map=map;
    this.pool=[];
    this.layers=[];
    this.occupied=new Map();
    this.tracks=new WeakMap();
    this.revealed=new WeakMap();
    this.n=0;
    map.actors=this;
  }
  begin(map,t,clock=t) {
    this.n=0;this.w=map.cw;this.h=map.ch;this.z=map.zoom;this.t=t;this.clock=clock;
    this.ground=null;
    this.focus=null;
    this.occupied.clear();
    this.layers.length=0;
    for(const v of map.vehicles?.list||[]){
      if(v.kind==='walker'&&v.mode!=='gone')this.reserve(v.x,v.y);
    }
  }
  follow(p){
    const [x,y]=this.map.tileTop(p.x,p.y);
    this.focus={x,y:y-(p.height||0)-6,depth:p.x+p.y-.19,host:p.height?p.id:null};
  }
  // В режиме слежения плавно открываем только заслоняющий объект фасад.
  opacity(b,tx,ty,height){
    const focus=this.focus;
    if(!focus||focus.host===b.id)return 1;
    const amount=this.overlap(focus,b,tx,ty,height);
    if(focus.host==null)return 1-.85*amount;
    const other=focus.target?this.overlap(focus.target,b,tx,ty,height):0;
    let reveal=this.revealed.get(b);
    if(!other&&!reveal)return 1-.85*amount;
    if(!reveal||reveal.host!==focus.host||this.clock-reveal.time>.7||this.clock<reveal.time){
      reveal={host:focus.host,time:this.clock,amount:other};
      this.revealed.set(b,reveal);
    }
    const blend=1-Math.exp(-(this.clock-reveal.time)*(other?11:4));
    reveal.amount+=(other-reveal.amount)*blend;
    reveal.time=this.clock;
    return 1-.85*Math.max(amount,reveal.amount);
  }
  overlap(p,b,tx,ty,height){
    if(b.depth<=p.depth)return 0;
    const dx=p.x-tx,dy=p.y-ty;
    const across=Math.min(b.w*TW/2-dx,b.h*TW/2+dx);
    const above=dy+height-Math.abs(dx)*TH/TW;
    const below=(b.w+b.h)*TH/2-Math.abs(dx-(b.w-b.h)*TW/2)*TH/TW-dy;
    const k=Math.max(0,Math.min(1,(Math.min(across,above,below)+12)/18));
    return k*k*(3-2*k);
  }
  // Размер ячейки задан в координатах карты и не зависит от зума.
  reserve(x,y,commit=true) {
    const a=Math.floor(x/6),b=Math.floor(y/5);
    for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
      for(let p=this.occupied.get(i+65536*j);p;p=p.next)
        if(((x-p.x)/6)**2+((y-p.y)/5)**2<1)return false;
    }
    if(commit)this.occupy(x,y);
    return true;
  }
  occupy(x,y) {
    const key=Math.floor(x/6)+65536*Math.floor(y/5);
    this.occupied.set(key,{x,y,next:this.occupied.get(key)});
  }
  collect(vs) {
    for(let i=0;i<this.n;i++)vs.push(this.pool[i]);
    vs.push(...this.layers);
  }
  add(x,y,role,pose,phase=0,dir=1,prop=null,actor=null) {
    if(x< -42||y< -24||x>this.w+42||y>this.h+60)return;
    const [originX,originY]=this.map.screenToWorld(x,y);
    const d=this.map.data;
    let state=this.tracks.get(actor);
    const dt=this.clock-(state?.time??-1);
    if(dt>.32||dt<0)state=null;
    // Сохраняем личное место при остановке и плавно возвращаемся на полосу.
    const retain=state?Math.exp(-dt*4):0;
    const ox=state?(state.x-state.originX)*retain:0;
    const oy=state?(state.y-state.originY)*retain:0;
    const step=state?Math.hypot(originX-state.originX,originY-state.originY):0;
    // Пробуем вернуться к центру, затем удержать смещение или уступить.
    // Бронируется реальное место, а не точка, до которой ещё нужно дойти.
    for(let i=state?-2:0;i<=offsets.length;i++) {
      const last=i===offsets.length;
      if(last&&!state)return;
      const [dx,dy]=offsets[i]||offsets[0];
      const targetX=last?state.x:originX+(i===-2?ox:i===-1?state.x-state.originX:dx);
      const targetY=last?state.y:originY+(i===-2?oy:i===-1?state.y-state.originY:dy);
      let wx=targetX,wy=targetY;
      if(state&&(i>=0||role<3)){
        const dist=Math.hypot(wx-state.x,wy-state.y);
        const budget=role<3?Math.min(step+dt*23,dt*62):step+dt*32;
        const amount=Math.min(1,budget/Math.max(.0001,dist));
        wx=state.x+(wx-state.x)*amount;
        wy=state.y+(wy-state.y)*amount;
      }
      const fx=wy/TH+wx/TW,fy=wy/TH-wx/TW;
      if(fx<0||fy<0||fx>=d.w||fy>=d.h)continue;
      const index=Math.floor(fy)*d.w+Math.floor(fx);
      if(d.at[index]>=0){if(!i&&!state)return;continue;}
      if((wx!==originX||wy!==originY||d.terrain?.[index]===2||actor?.guard)&&!d.road?.[index])continue;
      if(!prop&&!this.reserve(wx,wy)){
        // Если поток сдвинулся на один кадр, не заставляем человека исчезать.
        // Продолжаем плавный обход к ближайшему свободному месту.
        if(!last&&(!state||i<1||!this.reserve(targetX,targetY,false)))continue;
        this.occupy(wx,wy);
      }
      const v=this.pool[this.n++]??={paint};
      v.x=wx;v.y=wy;
      if(actor){
        if(!state){
          state={x:wx,y:wy,cycle:phase*2.39,stride:0,effort:0,brace:0,dir};
          this.tracks.set(actor,state);
        }else{
          if(pose===WAIT)dir=state.dir;
          else if((pose===WALK||pose===RUN)&&!actor.retreat){
            const dx=originX-state.originX;
            dir=Math.abs(dx)>.01?Math.sign(dx):state.dir;
          }
          const blend=1-Math.exp(-dt*14);
          const walking=pose===RUN||pose===WALK||actor.retreat;
          const stride=walking?Math.min(pose===RUN?1.35:.9,step/Math.max(.0001,dt*11)):0;
          state.stride+=(stride-state.stride)*blend;
          state.effort+=(Number(pose===FIGHT)-state.effort)*blend;
          if(role<2){
            const low=pose===FIGHT&&!actor.retreat&&(role===0||actor.guard||actor.covering);
            state.brace+=(Number(low)-state.brace)*(1-Math.exp(-dt*7));
          }
          state.cycle+=Math.min(step*.23,dt*(pose===RUN?15:role===ZOMBIE?7:11));
        }
        state.x=v.x;state.y=v.y;state.time=this.clock;state.originX=originX;state.originY=originY;
        state.dir=dir;
      }
      v.depth=2*v.y/TH-.2;
      v.role=role;v.pose=pose;v.phase=phase;v.dir=dir;v.prop=prop;v.t=this.t;v.zoom=this.z;
      v.actor=actor;v.state=state;v.f=this.clock%1;v.clock=this.clock;
      v.alpha=(actor?.born>0&&actor.born===Math.floor(this.clock)||actor?.state==='leaving'&&!actor.depot.porch||actor?.exited===Math.floor(this.clock))?ease(v.f/.37):1;
      return v;
    }
  }
  layer(position,roof,paint) {
    const d=this.map.data;
    const id=d.at[Math.floor(position.y)*d.w+Math.floor(position.x)];
    const host=roof&&d.buildings.get(id);
    const [x,y]=this.map.tileTop(position.x,position.y);
    this.layers.push({get depth(){return host?host.depth+.01:position.x+position.y-.2;},paint:g=>paint(g,x,y)});
  }
  airborne(g,x,y,role,phase) {
    pedestrian(g,x,y,role,WAIT,phase,1,this.t,this.z,null,null,0);
  }
  leaveBase(u,p,f){
    const [x,y]=this.map.tileTop(p.x,p.y);
    const dir=u.x-u.prevX<u.y-u.prevY?-1:1;
    this.layer(u.depot.porch,true,g=>{
      g.save();g.globalAlpha*=ease(f/.24);
      pedestrian(g,x,y,u.role,WALK,u.id,dir,this.t,this.z,
        {stride:.9,cycle:this.clock*10,effort:0,brace:0},u,f);
      g.restore();
    });
  }
  rooftop(g,x,y,u,f,pose){
    const {dir,sx,sy,angle,length}=pose;
    pedestrian(g,x,y,0,FIGHT,u.id,dir,this.t,this.z,
      {effort:u.action?1:.55,brace:1,stride:0,cycle:0},u,f);
    g.save();g.translate(sx,sy);g.scale(dir,1);
    g.lineWidth=1.38;g.lineCap='round';g.lineJoin='round';
    g.strokeStyle='#25343c';g.beginPath();g.moveTo(-1.46,3.54);
    g.lineTo(1.33,2.52);g.lineTo(1.62,4.32);g.stroke();
    g.fillStyle='#19282e';g.fillRect(1.09,3.91,1.96,.89);
    g.fillStyle='#526957';g.fillRect(.88,2.16,.93,.92);
    g.save();g.rotate(angle);longSilhouette(g,length);g.restore();
    const hx=length*.36*Math.cos(angle),hy=length*.36*Math.sin(angle)+.35;
    g.lineWidth=1.32;
    g.strokeStyle='#344d44';g.beginPath();g.moveTo(-2.01,.26);
    g.lineTo(-1.24,2);g.lineTo(.65,.38);g.stroke();
    g.strokeStyle='#546956';g.beginPath();g.moveTo(-.09,1.74);g.lineTo(hx,hy);g.stroke();
    g.fillStyle='#172c32';g.fillRect(hx-.54,hy-.46,1.16,.98);
    g.restore();
  }
  destroy(){this.map.actors=null;}
}
