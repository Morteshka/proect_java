import { ease } from './helicopter.js';

export const END_SECONDS=7;
const clamp=x=>Math.min(1,Math.max(0,x));
function oval(g,x,y,w,h,color) {
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
}
function polygon(g,color,points) {
  g.fillStyle=color;g.beginPath();
  points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
  g.closePath();g.fill();
}
function glow(g,x,y,r,color) {
  const gradient=g.createRadialGradient(x,y,0,x,y,r);
  gradient.addColorStop(0,color);gradient.addColorStop(1,'#ff692000');
  g.fillStyle=gradient;g.fillRect(x-r,y-r,2*r,2*r);
}
function aircraft(g,x,y,shadow) {
  g.save();g.translate(x,y);g.rotate(.26);
  g.scale(1.65,1.65);
  const dark=shadow?'#141c20':'#424e52',mid=shadow?dark:'#7c898c',light=shadow?dark:'#b4b8ac';
  polygon(g,mid,[[16,-3],[-25,-43],[-38,-43],[-14,-1],[-29,39],[-14,39],[16,5]]);
  polygon(g,dark,[[-40,0],[-60,-15],[-52,-15],[-27,-2],[-50,15],[-60,15]]);
  polygon(g,dark,[[-54,-3],[26,-7],[49,-2],[55,2],[36,7],[-34,5]]);
  polygon(g,light,[[-54,-3],[26,-8],[49,-3],[28,0],[-32,1]]);
  polygon(g,mid,[[13,1],[-14,39],[-29,39],[-11,1]]);
  polygon(g,dark,[[-48,-1],[-60,-21],[-50,-21],[-31,-2]]);
  polygon(g,dark,[[27,-7],[36,-6],[43,-3],[28,-2]]);
  for(const k of [-1,1]){oval(g,-8,19*k,12,3,mid);oval(g,2,19*k,2.4,3,dark);}
  g.restore();
}

function tint(a,b,f){
  const rgb=[1,3,5].map(i=>{
    const v=parseInt(a.slice(i,i+2),16),w=parseInt(b.slice(i,i+2),16);
    return Math.round(v+(w-v)*f);
  });
  return 'rgb('+rgb.join(',')+')';
}

// Неровная дуга с крупными клубами в центре и мелкими завитками по краям.
// У верхнего контура и нижней кромки разные фазы движения.
function bank(g,t,shadow,body,lit){
  const knots=[-224,-188,-163,-102,-24,31,112,151,202,224];
  const crest=(i,offset)=>offset-67*(1-(knots[i]/224)**2)+Math.sin(t*2+i*3.47)*8;
  function outline(offset){
    g.beginPath();g.moveTo(knots[0],crest(0,offset));
    for(let i=1;i<knots.length;i++){
      const x=knots[i-1],xx=knots[i],y=crest(i-1,offset),yy=crest(i,offset);
      const h=(xx-x)*(.62+.16*Math.cos(t*2+i*2.7));
      g.bezierCurveTo(x-3,y-h*.78,xx-9,yy-h,xx,yy);
    }
    for(let i=knots.length-1;i>0;i--){
      const x=knots[i],xx=knots[i-1];
      const y=offset+32*(1-(xx/224)**2)+Math.sin(t*2.5+i*1.3)*8;
      g.bezierCurveTo(x+3,y+21,xx+9,y+29,xx,i===1?crest(0,offset):y);
    }
    g.closePath();
  }
  outline(0);g.fillStyle=shadow;g.fill();
  g.save();g.clip();
  outline(-16);g.fillStyle=body;g.fill();
  for(let i=1;i<knots.length;i++){
    const x=knots[i-1],y=crest(i-1,0),w=knots[i]-x;
    const h=w*(.62+.16*Math.cos(t*2+i*2.7));
    g.fillStyle=lit;g.beginPath();g.moveTo(x-1,y+4);
    g.bezierCurveTo(x-3,y-h,x+w*.63,y-h*1.06,x+w*.81,y-h*.47);
    g.bezierCurveTo(x+w*.58,y-h*.71,x+w*.16,y-h*.62,x+w*.17,y+2);
    g.closePath();g.fill();
    g.fillStyle=shadow;
    if(i%3===0)continue;
    const b=y+26+Math.cos(i+t*2)*14;
    g.beginPath();g.moveTo(x+5,b+8);
    g.bezierCurveTo(x+w*.09,b-20,x+w*.9,b-26,x+w,b+6);
    g.bezierCurveTo(x+w*.67,b-11,x+w*.29,b+2,x+5,b+8);
    g.fill();
  }
  g.restore();
}
// Осколки и остатки стен в координатах участка. Один и тот же вариант
// используется при повторном просмотре и перемотке финала.
function ruinSprite(w,h,variant){
  const pic=document.createElement('canvas');
  pic.width=32*(w+h)+40;pic.height=16*(w+h)+96;
  const g=pic.getContext('2d');
  g.translate(pic.width/2,pic.height/2);
  let seed=variant*97531+577;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const iso=(u,v)=>[(u-v)*32,(u+v)*16];
  const base=[];
  for(const [u,v,du,dv] of [[-1,-1,2,0],[1,-1,0,2],[1,1,-2,0],[-1,1,0,-2]]){
    for(let i=0;i<6;i++)base.push(iso((u+du*i/6)*w/2+rand()*.23-.115,(v+dv*i/6)*h/2+rand()*.23-.115));
  }
  polygon(g,'#27252ccc',base);
  const fragments=[];
  const height=variant%3===0?36:variant%3===1?8:21;
  for(let i=0;i<10*w*h;i++){
    const [x,y]=iso((rand()-.5)*w*.9,(rand()-.5)*h*.9);
    const a=3+rand()*9,b=2+rand()*6;
    const z=2+rand()*(i%6?6:height);
    fragments.push({x,y,a,b,z});
  }
  for(const {x,y,a,b,z} of fragments.sort((a,b)=>a.y-b.y)){
    const edge=y-z,dy=rand()*4-2;
    polygon(g,'#393438',[[x-a,y-a/2],[x-a,edge-a/2],[x,edge+dy],[x,y]]);
    polygon(g,rand()<.3?'#7b6251':'#574e4a',[[x,y],[x,edge+dy],[x+b,edge-b/2],[x+b,y-b/2]]);
    polygon(g,rand()<.32?'#95816b':'#665b55',[[x-a,edge-a/2],[x-a+b,edge-(a+b)/2],[x+b,edge-b/2],[x,edge+dy]]);
    for(let v=edge+3;v<y-5;v+=7){
      g.fillStyle=rand()<.15?'#ff8b38':'#221f25';g.fillRect(x-a*.74,v-a*.3,3,4);
    }
    if(rand()<.15)polygon(g,'#ff9348',[[x,y],[x+2,y-6],[x+5,y-2]]);
  }
  return pic;
}

// Все эффекты привязаны к центру города в мировых координатах.
export class Finale {
  constructor(map){
    this.map=map;
    this.debris=new Map();
    const d=map.data;
    const cx=d.centerX??d.w/2,cy=d.centerY??d.h/2;
    [this.x,this.y]=map.tileTop(cx+.5,cy+.5);
    this.start=[map.camX,map.camY,map.zoom];
    this.span=Math.hypot(Math.max(cx,d.w-cx),Math.max(cy,d.h-cy))+3;
  }
  update(time) {
    this.time=time;
    const m=this.map,k=ease(time/2.5),[a,b,z]=this.start;
    const endZoom=Math.max(.2,Math.min(.86,m.cw/1600,m.ch/980));
    m.camX=a+(this.x-a)*k;
    m.camY=b+(this.y-110-b)*k;
    m.zoom=z+(endZoom-z)*k;
    // Пролёт и первая вспышка идут в прежнем темпе. Затем ускоряем подъём облака.
    const age=time-3.85;
    this.age=age+Math.max(0,age-.45)*1.1;
    this.radius=this.span*ease(this.age/4.7);
  }
  ground(g){
    if(this.age<0)return;
    const r=this.radius*45;
    g.save();
    const m=this.map,{w,h}=m.data;
    g.beginPath();g.moveTo(0,0);
    for(const [x,y] of [[w,0],[w,h],[0,h]])g.lineTo(...m.tileTop(x,y));
    g.closePath();g.clip();
    oval(g,this.x,this.y,r,r*.5,'#301e1a98');
    if(this.age<3.1){
      g.save();g.globalAlpha=1-ease((this.age-1.6)/1.5);
      g.strokeStyle='#ffcb84';g.lineWidth=5;g.stroke();g.restore();
    }
    g.restore();
  }
  collapse(g,b,x,y) {
    if(this.age<0)return false;
    const dx=x+(b.w-b.h)*16-this.x,dy=y+(b.w+b.h)*8-this.y;
    const d=Math.hypot(dx,dy*2)/45;
    if(d>this.radius)return false;
    const k=ease((this.radius-d)/2);
    const key=b.w+','+b.h+','+(b.id%19);
    let ruin=this.debris.get(key);
    if(!ruin){
      ruin=ruinSprite(b.w,b.h,b.id%19);
      this.debris.set(key,ruin);
    }
    g.save();g.translate(this.x+dx,this.y+dy);
    g.drawImage(ruin,-ruin.width/2,-ruin.height/2);
    if(k<1)glow(g,0,-13,70*(1-k),'#fffac1');
    if(b.id%4===0){
      const phase=b.id*2.39+this.age*3;
      g.translate(0,-7);
      glow(g,0,0,22+7*Math.sin(phase),'#ff732580');
      for(let j=0;j<3;j++){
        const x=6*j-5;
        polygon(g,j===1?'#ffca65':'#f46830',[[x-4,0],[x+5*Math.sin(phase+j),-15-9*Math.cos(phase+2*j)],[x+4,0]]);
      }
    }
    g.restore();return true;
  }
  draw(g) {
    const {map:m,time:t,age}=this;
    g.save();
    const [sx,sy]=m.worldToScreen(this.x,this.y);
    g.translate(sx,sy);g.scale(m.zoom,m.zoom);
    if(t<5.4) {
      const px=(t-3.05)*Math.max(560,m.cw/m.zoom*.49),py=px*.27;
      g.save();g.globalAlpha=.35;aircraft(g,px,py,true);g.restore();
      aircraft(g,px,py-215,false);
    }
    if(age>=0) this.cloud(g,age);
    g.restore();
  }

  cloud(g,age){
    const r=this.radius*45;
    const rise=ease(age/4.7),burst=1-Math.exp(-age*4.4);
    const top=-(65*burst+275*rise),width=burst*(143+174*rise);
    const cooling=ease((age-1.25)/3.35),drift=age*age*1.1;
    g.save();
    // Вращающаяся кромка пыли идёт по земле за фронтом волны.
    if(r>4){
      g.globalAlpha=.76*(1-ease((age-2.1)/1.3));
      for(let j=0;j<68;j++){
        const a=j*2.39996,x=Math.cos(a)*r,y=Math.sin(a)*r*.5;
        const w=Math.min(r*.13,24+j*11%31);
        g.save();g.translate(x,y);g.rotate(Math.atan2(.5*Math.cos(a),-Math.sin(a)));
        g.scale(w,Math.min(w*.7,6+age*7));
        g.fillStyle=j%3?'#ddb078':'#f6d69d';
        g.beginPath();g.moveTo(-1.6,0);g.quadraticCurveTo(-.8,-1.2,.1,-.72);
        g.quadraticCurveTo(1,-.95,1.52,0);g.quadraticCurveTo(.12,.25,-1.6,0);g.fill();g.restore();
      }
    }
    g.globalAlpha=1;
    glow(g,0,-12,1+burst*420*(1-.66*cooling),'#ff903caa');
    // Цельные силуэты вместо наложенных друг на друга прозрачных шаров.
    // Дальняя часть шапки, искривлённая колонна и ближний завиток.
    const dark=tint('#e05221','#413e43',cooling);
    const mid=tint('#ff942b','#74605a',cooling);
    const light=tint('#ffe072','#aa8462',cooling);
    const rim=tint('#fffbd1','#e7ab68',cooling);
    g.save();
    g.translate(drift,top);
    g.scale(width/230,burst*(.66+.48*rise));
    bank(g,age,mid,light,rim);
    g.restore();

    const neck=burst*(39+29*rise);
    g.beginPath();g.moveTo(-neck*2.1,2);
    g.bezierCurveTo(-neck*.45,top*.14,-neck*1.28+drift*.5,top*.65,drift-width*.58,top);
    g.lineTo(drift+width*.62,top);
    g.bezierCurveTo(neck+drift,top*.64,neck*.4,top*.21,neck*2.15,3);
    g.closePath();g.fillStyle=dark;g.fill();
    g.save();g.clip();
    // Восходящие языки дыма поворачивают наружу под сводом.
    for(let i=0;i<7;i++){
      const side=i%2?-1:1;
      const x=side*neck*(1.34-i*.16);
      const bend=neck*(.26*Math.sin(age*1.95+i)+side*.22);
      const y=top*(.43+.22*Math.cos(age*1.8+i*3.3));
      g.fillStyle=[mid,mid,light,dark,mid,dark,light][i];
      g.beginPath();g.moveTo(x,10);
      g.bezierCurveTo(x+bend*3,y*.44,x-bend,y*.84,x*.61,y);
      g.bezierCurveTo(x*.52+bend,y-28,drift+x*.4,top*.84,drift+side*width*.58,top);
      g.lineTo(drift+side*width*.19,top);
      g.bezierCurveTo(x+bend*2,top*.72,x*.24-bend,y*.95,x*.43,y*.78);
      g.quadraticCurveTo(x*.53+bend*2,y*.45,x*.29,10);g.fill();
    }
    g.restore();
    // Сбоку от восходящего потока поднимаются и расширяются завитки дыма.
    for(let i=0;i<9;i++){
      const f=(i*.382+age*.24)%1;
      const side=i%2?1:-1;
      const span=burst*Math.sin(f*Math.PI)*(.16+.09*Math.sin(i+age));
      g.save();
      g.translate(drift*f+side*neck*(.84+.4*f+.12*Math.sin(i+age)),top*f);
      g.scale(side*span,span*1.52);
      bank(g,i+age,dark,i%3===0?mid:dark,mid);
      g.restore();
    }
    // Обод основного облака загибается вперёд и накрывает верх колонны.
    g.save();g.translate(drift,top);
    g.scale(width/230,burst*(.7+.47*rise));
    g.translate(0,22);bank(g,age*.86+2.6,dark,mid,light);
    g.translate(13,-52);g.scale(.79,.79);bank(g,age*1.21,mid,light,rim);
    g.translate(-52,-16);g.scale(.63,.91);bank(g,age+1.6,mid,light,rim);
    g.restore();
    // Пыль у основания расходится по направлениям изометрической сетки.
    for(let i=0;i<3;i++){
      g.save();g.translate((i-1)*burst*82,18+14*(i%2));
      g.scale(burst*(.48+.18*rise),burst*(.34+.08*i));
      bank(g,age*.8+i*2,dark,i===1?mid:dark,mid);
      g.restore();
    }
    g.globalAlpha=1-ease((age-.15)/1.4);
    if(g.globalAlpha>0)glow(g,0,top*.78,1+burst*311,'#fff5b9');
    g.globalAlpha=1;
    // Обломки следуют дугам, лёгкий пепел поднимается с потоком.
    for(let i=0;i<98;i++){
      const t=age-i%7*.061;
      if(t<=0)continue;
      const v=90+i*37%167,angle=i*2.39996;
      const lift=t*(v-95*t);
      if(lift<=0)continue;
      const x=Math.cos(angle)*v*t,y=Math.sin(angle)*v*t*.5-lift;
      const size=i%4+1;
      polygon(g,i%4?'#5c4539':'#ffb441',[[x,y],[x+size*1.7,y-size],[x-size,y-size*1.6]]);
    }
    for(let i=0;i<54;i++){
      const t=(age*.35+i*.618)%1,theta=i*2.4+t*4;
      const x=Math.cos(theta)*(neck+15+i%7*3)+drift*t,y=top*t;
      g.globalAlpha=burst*(1-t)*(.95-.61*cooling);
      g.fillStyle=i%4?'#ffc459':'#f6ede1';
      g.fillRect(x,y,1+i%3,3+i%5);
    }
    g.restore();
  }
}
