import { helicopter,flightPose,ease } from './helicopter.js';
import { checkpoint,drawDamage,streetVehicle,facility } from './incident-art.js';
import { carPose } from './road-ops.js';
import { Crowd,CIVIL,ZOMBIE,WALK,RUN,FIGHT,FALL,WAIT,sniperPose } from './crowd.js';
import { zoneColors,lane } from './outbreak.js';
import { streetPosition } from './street-life.js';
import { TH } from './sprites.js';
import { apache, supportPose, thunderbolt, thunderPose } from './air-support.js';
import { carrier, vehiclePose } from './armored.js';

function line(g,x,y,x1,y1,color,width=1) {
  g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.stroke();
}
function oval(g,x,y,a,b,color) {
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,a,b,0,0,2*Math.PI);g.fill();
}
function frameLabels(width,height) {
  const placed=[];
  return (g,x,y,text,color)=>{
    if(x<0||x>width||y<0||y>height+5)return;
    g.font='bold 11px Consolas, monospace';
    const w=g.measureText(text).width+11;
    x=Math.max(w/2,Math.min(width-w/2,x));
    for(let i=0;i<3;i++){
      const overlap=placed.find(b=>Math.abs(x-b.x)<(w+b.w)/2+2&&Math.abs(y-b.y)<19);
      if(!overlap)break;
      y=overlap.y-20;
    }
    if(y<13)return;
    placed.push({x,y,w});
    g.fillStyle='#0a141fee';g.fillRect(x-w/2,y-13,w,17);
    g.fillStyle=color;g.textAlign='center';g.fillText(text,x,y);
  };
}
function flare(g,x,y,t,size) {
  const f=(t*2)%1;
  g.save();g.globalAlpha=1-f;
  for(let i=0;i<9;i++){
    const a=2.4*i;
    line(g,x,y,x+Math.cos(a)*f*size,y+Math.sin(a)*f*size,'#ffb545',2);
  }
  oval(g,x,y,size*.39*(1-f),size*.39*(1-f),'#ffedab');
  g.restore();
}
const ink='#101926';

function roofUnit(c,u,f,watched){
  const roof=u.roof;
  const [x,y]=c.map.tileTop(roof.x,roof.y);
  const top=y-roof.height;
  const alpha=u.down?1-ease((c.clock-u.down)/.53):ease((c.clock-u.onRoof)/.53);
  const a=u.action;
  let target;
  if(a?.beam){
    const track=c.tracks.get(a.actor);
    if(track?.time===c.clock)target={x:track.x,y:track.y-4};
    else {
      const p=streetPosition(a.actor,f);
      const [tx,ty]=c.map.tileTop(p.x,p.y);
      target={x:tx,y:ty-4};
    }
  }
  const pose=sniperPose(x,top,u.dir||1,target);
  c.layer(roof,true,g=>{
    g.save();g.globalAlpha=alpha;
    c.rooftop(g,x,top,u,f,pose);
    g.restore();
  });
  if(!target)return;
  const dx=target.x-pose.x,dy=target.y-pose.y;
  const host=c.map.data.buildings.get(roof.id);
  const originDepth=host.depth??host.x+host.y+host.w+host.h-1.5;
  const endDepth=2*(target.y+4)/TH-.15;
  // Отрезки подсветки уходят за фасады точно так же, как цель на улице.
  const steps=Math.max(2,Math.ceil(Math.hypot(dx,dy)/5));
  if(watched)c.focus.target={...target,depth:endDepth};
  if(f>=a.hit+.1)return;
  const pulse=alpha*ease(f/.18)*ease((a.hit+.1-f)/.14);
  const step=(f-a.start)/(a.hit-a.start);
  for(let i=0;i<steps;i++){
    const l=i/steps,r=(i+1)/steps;
    const depth=i<3&&r<1?originDepth+.02:originDepth+(endDepth-originDepth)*r;
    c.layers.push({depth,paint(g){
      const xx=pose.x+dx*l,yy=pose.y+dy*l,x1=pose.x+dx*r,y1=pose.y+dy*r;
      line(g,xx,yy,x1,y1,'rgba(255,53,48,'+pulse*.21+')',1.8);
      line(g,xx,yy,x1,y1,'rgba(255,58,50,'+pulse*.94+')',.6);
      if(r===1){
        oval(g,target.x,target.y,2.8,2.3,'rgba(255,45,38,'+pulse*.55+')');
        oval(g,target.x,target.y,.93,.92,'rgba(255,211,172,'+pulse+')');
      }
      if(step>=l&&step<r)oval(g,pose.x+dx*step,pose.y+dy*step,1.38,1.19,'#ffe898');
      if(!i&&step>=0&&step<.5)oval(g,pose.x,pose.y,2.3,1.81,'#ffd77bcb');
    }});
  }
}

// Короткий след летит между фактическими положениями персонажей. В каждом
// кадре сортируем его по глубине улицы так же, как самих персонажей.
function contact(c,from,action,f) {
  for(let i=0;i<(action.shots||1);i++)flash(c,from,action,f-i*(action.gap||0));
}
function flash(c,from,action,f) {
  const {actor,start,hit}=action;
  const to=c.tracks.get(actor);
  if(!from||to?.time!==c.clock||f<start||f>=hit+.16)return;
  const progress=(f-start)/(hit-start);
  const k=Math.min(1,progress);
  const dx=to.x-from.x,dy=to.y-from.y;
  const length=Math.hypot(dx,dy)||1;
  const x=from.x+dx*k,y=from.y+dy*k,h=from.armor?9.5-4.5*k:5;
  const a=dx/length,b=dy/length;
  if(f<start+.08)c.layers.push({depth:from.depth+.01,paint(g){
    const r=from.armor?12:3;
    const sx=from.x+a*r,sy=from.y-(from.armor?9.5:5)+b*r;
    const size=(1-(f-start)/.08)*(from.armor?1.6:1);
    oval(g,sx,sy,5*size,4*size,'#ffb04d73');
    oval(g,sx,sy,2.1*size,1.8*size,'#fff6ca');
  }});
  c.layers.push({depth:2*y/TH-.18,paint(g){
    if(progress<1){
      const tail=Math.min(4.5,length*k*.65);
      oval(g,x-a*tail,y-h-b*tail,.72,.72,'#ff9b4b96');
      oval(g,x-a*tail*.48,y-h-b*tail*.48,.94,.94,'#ffd174');
      oval(g,x,y-h,2.3,1.85,'#ffac494e');
      oval(g,x,y-h,1.12,1.05,'#fff9d6');
    }else{
      const age=(f-hit)/.16;
      for(let j=0;j<4;j++){
        const angle=actor.id+j*2.4,r=1+age*(4+j);
        oval(g,x+Math.cos(angle)*r,y-5+Math.sin(angle)*r*.7-age*2,
          (1-age)*1.25,1-age,j%2?'#e4b374':'#fff0c1');
      }
    }
  }});
}

function gate(g,x,y,z,side) {
  g.save();g.translate(x,y);g.scale(.6*z,.6*z);g.transform(1,side*.5,0,1,0,0);
  oval(g,1,1,19,3,'#15192752');
  line(g,-16,-10,16,-10,'#c5ced5',2);
  g.fillStyle='#17212d';g.fillRect(-17,-9,34,10);
  for(let i=0;i<6;i++)line(g,-16+i*5,-2,-12+i*5,-8,i%2?'#ee5642':'#ffe6b4',4);
  line(g,-16,-11,-16,2,ink,2);line(g,16,-11,16,2,ink,2);
  g.restore();
}

function paintZones(g,map,sim,zones) {
  const z=map.zoom,project=(x,y)=>map.tileTop(x,y);
  g.save();
  for(const {a,b,r,s,d,col} of zones){
    g.beginPath();g.moveTo(...project(a,b));g.lineTo(...project(r,b));g.lineTo(...project(r,s));g.lineTo(...project(a,s));g.closePath();
    g.fillStyle=col+(d.heat?'39':d.controlled?'36':'06');g.fill();
  }
  g.beginPath();
  for(const {a,b,r,s,d} of zones)if(d.controlled){
    for(const [x0,y0,x1,y1] of [[a,b,r,b],[r,b,r,s],[r,s,a,s],[a,s,a,b]]){
      const outside=sim.zoneAt({x:(x0+x1)/2+Math.sign(y1-y0)*.1,y:(y0+y1)/2-Math.sign(x1-x0)*.1});
      if(!outside?.controlled){g.moveTo(...project(x0,y0));g.lineTo(...project(x1,y1));}
    }
  }
  g.strokeStyle='#251f1cda';g.lineWidth=4/z;g.stroke();
  g.setLineDash([9/z,4/z]);g.strokeStyle='#64edbc';g.lineWidth=2.5/z;g.stroke();
  g.restore();
}

export class OutbreakView {
  constructor(map) {
    this.map=map;this.crowd=new Crowd(map);

    this.damage=new Map();
    this.crowd.damage=(g,b,x,y)=>{
      const zone=this.damage.get(b.id);
      if(zone)drawDamage(g,b,x,y,zone,this.crowd.t,this.crowd.z);
      if(this.lastSim?.origin.complex?.id===b.id||this.stations?.has(b.id)){
        facility(g,x,y,map.types[b.type].id,this.stations.has(b.id));
      }
    };
  }
  paint(g,m,sim,t,fraction,heat) {
    const {map,crowd:c}=this;
    c.begin(map,t,sim.time+fraction);
    const zones=[];
    if(heat)c.ground=ctx=>paintZones(ctx,map,sim,zones);
    const updateMini=this.lastSim!==sim||this.tick!==sim.time;
    if(updateMini){
      this.lastSim=sim;this.tick=sim.time;this.damage.clear();
      this.stations=new Set(sim.bases.map(b=>b.id));
      for(const d of sim.zones)if(d.heat||sim.time-d.cleared<12)
        for(const id of d.ids)this.damage.set(id,d);
    }
    const z=map.zoom,w=map.cw,h=map.ch;
    const label=this.cinematic?()=>{}:frameLabels(w,h);
    const project=(x,y)=>map.worldToScreen(...map.tileTop(x,y));
    const point=d=>project(d.x,d.y);
    const moving=u=>point(streetPosition(u,fraction));
    const small=d=>[18+484*d.x/map.data.w,14+242*d.y/map.data.h];
    if(this.watched&&(this.watched===sim.origin.complex||sim.bases.includes(this.watched)))c.follow(this.watched);
    if(updateMini)m.clearRect(0,0,520,270);
    if(sim.tank){
      const u=sim.tank,p=streetPosition(u,fraction),[x,y]=point(p);
      if(u===this.watched)c.follow(p);
      c.add(x,y,ZOMBIE,u.reaching||u.waiting?FIGHT:u.yielding?WAIT:WALK,u.id,
        u.target&&!u.chasing?(u.target.x-u.x<u.target.y-u.y?-1:1):u.dir,null,u);
      if(u===this.watched||z>1.3)label(g,x,y-20*z,'ТАНК · '+u.hp+'/6','#ffab7b');
    }
    for(const v of sim.convoys){
      if(sim.time<v.depart||v.ready&&sim.carByGate.get(v.exit.key)!==v)continue;
      streetVehicle(c,v,sim.time,fraction);
      if(v===this.watched||!v.ready&&z>1.3){
        const pose=carPose(v,fraction),[px,py]=point(pose);
        if(v===this.watched)c.follow(pose);
        const post=sim.posts.get(v.exit.key);
        if((v===this.watched||v.arrived!=null&&sim.time>v.arrived)&&!(post?.breach>sim.time))
          label(g,px,py-22*z,(v.role?'ПОЛИЦИЯ':'АРМИЯ')+' · '+(v.ready&&(!post||post.open)?'КПП ОТКРЫТ':v.state.toUpperCase()),'#ffdc83');
      }
    }
    for(const v of sim.trucks){
      if(v.cancelled||v.done)continue;
      streetVehicle(c,v,sim.time,fraction);
      const p=carPose(v,fraction),[px,py]=point(p);
      if(v===this.watched)c.follow(p);
      label(g,px,py-21*z,v.load?'ЭВАКУАЦИЯ · '+v.load:'ПОСАДКА','#a5ffda');
      if(updateMini){const [mx,my]=small(p);m.fillStyle='#98ffd3';m.fillRect(mx-7,my-5,14,10);}
    }
    const truck=sim.apc&&vehiclePose(sim.apc,fraction);
    if(truck){
      const [x,y]=map.tileTop(truck.x,truck.y);
      for(const i of [-10,-5,0,5,10])c.occupy(x+i*Math.cos(truck.yaw),y+i*Math.sin(truck.yaw)*.5);
    }
    for(const d of sim.zones) {
      const col=d.controlled?'#63efbf':d.heat?zoneColors.red:d.color==='yellow'?'#af7a5c':'#658299';
      if(updateMini){
        const [mx,my]=small(d),[left,top]=small({x:d.i*d.size,y:d.j*d.size});
        m.fillStyle=col;m.globalAlpha=d.controlled||d.heat?.86:d.color==='green'?.12:.29;
        m.fillRect(left+1,top+1,484*d.size/map.data.w-2,242*d.size/map.data.h-2);m.globalAlpha=1;
        if(d.clinic) {m.fillStyle='white';m.font='bold 23px sans-serif';m.fillText('+',mx-7,my+7);}
      }
      const [x,y]=point(d);
      if(Math.abs(x-w/2)>w/2+z*420||Math.abs(y-h/2)>h/2+z*210)continue;
      if(heat) {
        const a=d.i*d.size,b=d.j*d.size,r=Math.min(a+d.size,map.data.w),s=Math.min(b+d.size,map.data.h);
        zones.push({a,b,r,s,d,col});
        if(d.controlled) {
          const [head,topEdge]=project(a,b);
          if(z>.56)label(g,head,topEdge-9,'КАРАНТИН '+d.name+' · ВНУТРИ '+d.inside,'#8effd7');
          if(z>.86&&d.checking)label(g,...project(r,s),(sim.weights[2]?'ОСМОТР · ':'ЖДУТ МЕДИКОВ · ')+d.checking,'#ffe497');
        }else if(d.forming&&z>.75){
          const [head,topEdge]=project(a,b);
          label(g,head,topEdge-9,'КПП '+d.name+' · '+d.guarded+'/'+d.postCount,'#ffdc83');
        }else if(d.heat&&z>.67){
          const [head,topEdge]=project(a,b);
          label(g,head,topEdge-9,'ОЧАГ '+d.name+' · '+Math.ceil(d.heat*100)+'%','#ff9c84');
        }
      }
      if(d.heat) {
        for(const actor of d.locals||[]){
          if(actor.tank)continue;
          const [px,py]=moving(actor);
          const before=actor.before&&fraction<actor.turnedAt?actor.before:null;
          const pose=before?RUN:actor.reaching?FIGHT:actor.chasing?RUN:actor.prevX===actor.x&&actor.prevY===actor.y?WAIT:WALK;
          c.add(px,py,before?.role??ZOMBIE,pose,before?.id??actor.id,actor.dir,null,before||actor);
        }
      }
      if(d.clinic) {
        const [cx,cy]=point(d.street||d.clinic);
        label(g,cx,cy-19,'✚ МЕД','#69ffd2');
      }
    }
    if(updateMini){
      for(const b of [...sim.bases,sim.origin.complex,sim.tank]){
        if(!b)continue;
        const [mx,my]=small(b);
        m.fillStyle='#101926';m.fillRect(mx-9,my-10,18,19);
        m.textAlign='center';m.font='bold 17px sans-serif';
        m.fillStyle=b.tank?'#ff8b45':this.stations.has(b.id)?'#ffcd68':'#ff6769';
        m.fillText(b.tank?'Т':this.stations.has(b.id)?'★':'U',mx,my+6);
      }
    }
    for(const post of sim.posts.values()){
      checkpoint(c,point,post);
      if(!post.open)c.add(...point({x:post.x-.15*post.dx,y:post.y-.15*post.dy}),1,0,0,post.dx?-1:1,gate);
      if(post.breach>sim.time&&z>.8){
        const [x,y]=point(post);label(g,x,y-22*z,'ПРОРЫВ','#ff8475');
      }
      if(updateMini){
        const [mx,my]=small(post);
        m.fillStyle=post.forming?'#8198ae':post.open?'#ff544c':'#ffe28a';
        m.fillRect(mx-3,my-3,6,6);
      }
    }
    for(const actor of sim.fallen){
      if(fraction<actor.hit+.46)c.add(...moving(actor),actor.role??ZOMBIE,FALL,actor.id,actor.dir,null,actor);
    }
    for(const u of sim.groups) {
      if(u.depart>sim.time||u.tank)continue;
      const [x,y]=moving(u);
      const pose=u.waiting||u.reaching?FIGHT:u.chasing?RUN:u.yielding?WAIT:WALK;
      c.add(x,y,ZOMBIE,pose,u.id,u.chasing?u.dir:u.target.x-u.x<u.target.y-u.y?-1:1,null,u);
    }
    for(const a of sim.columns.concat(sim.arrivals||[])) {
      if(a.protected&&a.housedAt!==sim.time)continue;
      const progress=a.previous+(a.progress-a.previous)*fraction;
      const [x,y]=point(lane(a.path,progress)),goal=a.waiting?a.gate:a.path.at(-1);
      if(a.waiting)label(g,x,y-24,sim.weights[2]?'ПРОВЕРКА':'ЖДУТ МЕДИКОВ','#ffce74');
      if(a.sheltering)label(g,x,y-24,'ЖДУТ ПАТРУЛЬ','#ffce74');
      const count=a.count-(a.flight?.load||0);
      if(count>0) {
        const dir=goal.x-a.x<goal.y-a.y?-1:1;
        for(let i=0;i<count;i++){
          const person=a.people[i];
          const arrival=a.done||a.protected?ease(fraction):0;
          const pos=progress-person.offset*(1-arrival)/Math.max(1,a.path.length-1);
          if(pos<0)break;
          const [px,py]=point(lane(a.path,Math.max(0,pos),person.lane));
          c.add(px,py,CIVIL,a.progress===a.previous?WAIT:RUN,i,dir,null,person);
        }
      }
    }
    if(truck){
      const v=sim.apc,[x,y]=map.tileTop(truck.x,truck.y);
      const [sx,sy]=point(truck);
      if(updateMini){
        const [mx,my]=small(truck);m.fillStyle='#ffae56';m.fillRect(mx-8,my-5,16,10);
      }
      if(sx>-50&&sy>-40&&sx<w+50&&sy<h+65){
        const layer={x,y,armor:true,depth:truck.x+truck.y-.2,
          paint:ctx=>carrier(ctx,x,y,1,truck.yaw,truck.roll,truck.look)};
        c.layers.push(layer);
        if(v.action)contact(c,layer,v.action,fraction);
      }
    }
    for(const u of sim.teams) {
      if(u===this.watched&&u.sniper){
        const inside=u.onRoof||u.down||u.state==='climbing';
        const p=inside?u.roof:streetPosition(u,fraction);
        c.follow(p);
        const [px,py]=point(p);
        if(u.state==='standby')c.focus.host=u.depot.id;
        const state=u.onRoof?'НА КРЫШЕ':u.down?'СПУСК':u.state==='climbing'?'ПОДЪЁМ':u.yard?'ВЫХОД':
          u.state==='standby'?'НА БАЗЕ':u.state==='leaving'?'ВЫХОД':'В ПУТИ';
        label(g,px,py-((p.height||0)+19)*z,'СНАЙПЕР · '+state,'#ffc1b4');
      }
      if(u.yard)c.leaveBase(u,streetPosition(u,fraction),fraction);
      if(u.air||u.inCar||u.state==='standby'||u.state==='infected')continue;
      if(u.down||u.state==='climbing'){
        const {door}=u.roof;
        const age=sim.time+fraction-(u.down||u.climb);
        if(u.down&&age<.55)roofUnit(c,u,fraction,false);
        if(!u.down&&age<1.6){
          const k=ease((age-1)/.6);
          const pos={x:door.x+(door.entry.x-door.x)*k,y:door.y+(door.entry.y-door.y)*k};
          const v=c.add(...point(pos),u.role,WALK,u.id,u.dir,null,u);
          if(v)v.alpha=1-k;
        }
        continue;
      }
      if(u.onRoof){
        roofUnit(c,u,fraction,u===this.watched);
        if(updateMini){const [mx,my]=small(u.roof);m.fillStyle='#ff9083';m.fillRect(mx-5,my-5,10,10);}
        continue;
      }
      const continuing=u.lastAction&&fraction+1<u.lastAction.end;
      const fight=!!u.action||continuing||u.covering||u.patient&&(u.previousState==='combat'||fraction>.78);
      const [x,y]=moving(u);
      const goal=u.action?.actor||u.patient||u.segment?.at(-1)||u;
      const start=u.segment?.[0]||u;
      const dir=(!u.action&&!u.patient&&u.dir)?u.dir:goal.x-start.x<goal.y-start.y?-1:1;
      if(updateMini&&!u.guard){
        const [mx,my]=small(u);
        m.fillStyle=['#ffd05e','#70b8ff','#fff'][u.role];m.fillRect(mx-4,my-4,9,9);
      }
      const stopped=u.x===u.prevX&&u.y===u.prevY;
      const pose=fight?FIGHT:stopped||u.landed===sim.time?WAIT:u.retreat||u.state==='evacuating'?RUN:WALK;
      const v=c.add(x,y,u.role,pose,u.id,dir,null,u);
      if(continuing)contact(c,v,u.lastAction,fraction+1);
      if(u.action)contact(c,v,u.action,fraction);
    }
    for(const u of sim.pedestrians){
      if(u.indoors)continue;
      const pose=u.retreat?RUN:u.x===u.prevX&&u.y===u.prevY?WAIT:WALK;
      c.add(...moving(u),CIVIL,pose,u.id,u.dir,null,u);
    }
    for(const u of sim.teams)if(u.patient){
      const patient=c.tracks.get(u.patient);
      if(patient?.time!==c.clock)continue;
      const age=(fraction-.1-u.id%3*.065)/.75;
      if(age<=0||age>=1)continue;
      const x=patient.x,y=patient.y-12-ease(age)*5;
      c.layers.push({depth:2*patient.y/TH-.15,paint(ctx){
        ctx.save();ctx.globalAlpha=Math.sin(age*Math.PI);
        line(ctx,x-2.25,y,x+2.25,y,'#94ffcf',1.45);
        line(ctx,x,y-2.25,x,y+2.25,'#94ffcf',1.45);
        ctx.restore();
      }});
    }
    if(sim.origin.complex&&sim.assault&&sim.time-sim.assault<5){
      const [x,y]=point(sim.origin.complex);flare(g,x,y-17,t,30);
    }
    this.rotor=0;
    for(const f of sim.flights) {
      const flight=flightPose(f,fraction),[x,y]=point(flight);
      const {yaw,altitude,hover,dust,door,rope,clock}=flight,lift=f.kind==='lift';
      const scale=.62*z,base=y-(f.end.height||0)*z;
      const top=base-altitude*z+Math.sin(t*4)*1.3*z;
      if(updateMini){
        const [mx,my]=small(flight);
        m.fillStyle='#f8fbff';m.font='bold 19px sans-serif';m.fillText('H',mx-5,my);
      }
      if(lift) {
        const [lx,ly]=point(f.end),yy=ly-(f.end.height||0)*z;
        oval(g,lx,yy,27,13,'#153e32d5');label(g,lx,yy+4,'LZ '+f.zone.name,'#84ffd5');
      }
      // Трос, пыль и пассажиры принадлежат ячейке под бортом.
      const passengers=[];
      if(rope>0)for(let k=0;k<(lift?4:f.crew.length);k++){
        const elapsed=clock-(lift?f.boarding+k:1.55+1.47*k);
        if(!Number.isFinite(elapsed)||elapsed<0)continue;
        const duration=lift?2:2.12;
        const step=ease(elapsed/duration);
        if(step<1)passengers.push({u:lift?1-step:step,k});
        else if(!lift&&f.crew[k].air===f){
          const spread=ease((elapsed-duration)/.85);
          c.add(x+(k-1)*6.08*z*spread,y+(k-1)*3.04*z*spread,0,spread<1?WALK:WAIT,k,1,null,f.crew[k]);
        }
      }
      const roof=lift&&hover;
      c.layer(flight,roof,(ctx,wx,wy)=>{
        const floor=wy-(roof?f.end.height||0:0);
        const air=wy+(top-y)/z;
        if(dust>0){
          ctx.save();ctx.globalAlpha=dust;
          for(let i=0;i<22;i++){
            const angle=t*5+i*2.4,r=18+(t*22+i*3)%29;
            oval(ctx,wx+Math.cos(angle)*r,floor+Math.sin(angle)*r*.42,3,1.2,'#ffedca88');
          }
          ctx.restore();
        }
        if(rope>0){
          const anchor=wx-Math.sign(Math.cos(yaw))*2;
          line(ctx,anchor,air+5,wx,air+5+(floor-air-5)*rope,ink,1.2);
          for(const {u,k} of passengers)
            c.airborne(ctx,anchor+(wx-anchor)*u,air+9+(floor-air-9)*u,lift?CIVIL:0,k);
        }
      });
      helicopter(g,x,top,t,scale,yaw,lift,door);
      const task=clock<0?'ПОДЛЁТ':clock<1.5?'ПОДГОТОВКА':lift?'ЭВАКУАЦИЯ  '+f.load:'ВЫСАДКА';
      label(g,x,top-30*z,(lift?'':'S.T.A.R.S. · ')+(f.phase==='out'?'ВОЗВРАТ':task),lift?'#8affce':'#ffcf6e');
      this.rotor=Math.max(this.rotor,Math.max(0,1-Math.hypot(x-w/2,y-h/2)/Math.max(w,h))*(hover?1:.6));
    }
    if(sim.apache){
      const f=sim.apache,pose=supportPose(f,sim.time+fraction);
      const [x,y]=point(pose),top=y-pose.altitude*z;
      let pulse=0;
      for(const actor of f.hits){
        const at=actor.airHit??actor.hit;
        pulse=Math.max(pulse,1-Math.abs(fraction-at+.14)/.065);
        const age=(fraction-at)/.42;
        if(age<-.34||age>=1)continue;
        const impact=streetPosition(actor,fraction);
        const dx=(x-point(impact)[0])/z;
        c.layer(impact,false,(ctx,wx,wy)=>{
          if(age<0){
            const u=-age/.34;
            oval(ctx,wx+u*dx*.24,wy-u*30-3,1.35,2.1,'#ffec99');
            return;
          }
          ctx.save();ctx.globalAlpha=1-age;
          oval(ctx,wx,wy,4+10*age,2+5*age,'#eed2946f');
          for(let j=0;j<6;j++){
            const a=j*2.4+actor.id,r=age*(6+j);
            oval(ctx,wx+Math.cos(a)*r,wy+Math.sin(a)*r*.5-Math.sin(age*Math.PI)*6,
              1+age*2,1.3+age*2,j%2?'#f7d897':'#998771');
          }
          ctx.restore();
        });
      }
      g.save();g.globalAlpha=pose.alpha;
      apache(g,x,top,t,.8*z,pose.yaw,pose.bank);
      if(pulse>0){
        const px=x+Math.cos(pose.yaw)*21*z,py=top+(4+Math.sin(pose.yaw)*11)*z;
        oval(g,px,py,6*z*pulse,4*z*pulse,'#ffc25185');
        oval(g,px,py,2.6*z*pulse,1.8*z*pulse,'#ffface');
      }
      label(g,x,top-38*z,'АПАЧ · '+f.state.toUpperCase(),'#ffe3a2');
      g.restore();
      if(updateMini){const [mx,my]=small(pose);m.fillStyle='#ffae56';m.fillRect(mx-5,my-5,10,10);}
      this.rotor=Math.max(this.rotor,pose.alpha*Math.max(0,1-Math.hypot(x-w/2,y-h/2)/Math.max(w,h)));
    }
    if(sim.thunder){
      const f=sim.thunder,now=sim.time+fraction,pose=thunderPose(f,now);
      const [x,y]=point(pose),top=y-pose.altitude*z;
      let pulse=0;
      if(f.resolved&&!f.cancelled)f.cells.forEach((p,i)=>{
        const age=now-f.start-3.24-i*.19;
        if(age<-.12||age>1.12)return;
        pulse=Math.max(pulse,1-Math.abs(age+.065)/.055);
        c.layer(p,false,(ctx,wx,wy)=>{
          if(age<0){
            const u=-age/.12;
            oval(ctx,wx-u*(f.vertical?-10:10),wy-3-u*32,1.3,2.4,'#ffecaa');return;
          }
          ctx.save();ctx.globalAlpha=Math.max(0,1-age/1.12);
          if(age<.15)flare(ctx,wx,wy-3,age,11);
          for(let j=0;j<12;j++){
            const a=j*2.4+i,r=(j+5)*Math.sqrt(age);
            oval(ctx,wx+Math.cos(a)*r,wy+Math.sin(a)*r*.5-age*(10+j),1.5+age*6,2+age*6,
              age<.19&&j%2?'#ffcd68':j%3?'#8b7c6f':'#c3b29c');
          }
          ctx.restore();
        });
      });
      thunderbolt(g,x,top,z*1.12,f.vertical,pose.bank,pulse);
      label(g,x,top-46*z,'ТАНДЕРБОЛТ','#ffdd98');
    }
  }
  destroy(){this.crowd.destroy();}
}
