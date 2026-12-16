import { vehicleSprite, TW, TH } from './sprites.js';
import { ease } from './helicopter.js';
import { carPose } from './road-ops.js';

function spot(g,x,y,w,h,color) {
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,2*Math.PI);g.fill();
}

// Вывеска рисуется вместе со зданием, в том числе при затемнении квартала.
function badgeStar(g,x,y,r){
  g.beginPath();
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5-Math.PI/2,k=i%2?r*.44:r;
    g.lineTo(x+Math.cos(a)*k,y+Math.sin(a)*k);
  }
  g.closePath();g.fillStyle='#ffce57';g.fill();
}

function unitBadge(g){
  spot(g,0,0,12.3,12.3,'#182534');
  spot(g,0,0,11.67,11.67,'#e3eaec');
  spot(g,0,0,10.8,10.8,'#243b5b');
  spot(g,0,0,7.15,7.15,'#97aebb');
  spot(g,0,0,6.65,6.65,'#131f33');
  const name='S.T.A.R.S.';
  g.font='900 3.8px Arial, sans-serif';g.fillStyle='#fffef5';
  for(let i=0;i<name.length;i++){
    g.save();g.rotate((i-4.5)*.24);g.fillText(name[i],0,-8.84);g.restore();
  }
  badgeStar(g,0,-1.7,4.35);
  badgeStar(g,-3.3,2.77,2.35);
  badgeStar(g,3.3,2.77,2.35);
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      g.save();g.rotate(s*(.55+i*.23));
      g.fillStyle='#edf2e8';g.fillRect(-.72,8.05,1.44,.95);g.restore();
    }
  }
  g.fillStyle='#eef1ec';g.font='bold 3.45px Arial';g.fillText('IV',0,8.68);
}

function labBadge(g){
  const ring=(i,r)=>[Math.cos((i+.5)*Math.PI/4)*r,Math.sin((i+.5)*Math.PI/4)*r];
  g.beginPath();
  for(let i=0;i<8;i++)g.lineTo(...ring(i,11.7));
  g.closePath();g.fillStyle='#212631';g.fill();
  g.lineWidth=.47;g.strokeStyle='#20242e';
  for(let i=0;i<8;i++){
    g.fillStyle=i%2?'#fff9ee':'#ec3441';g.beginPath();
    g.moveTo(...ring(i,2.4));g.lineTo(...ring(i,10.9));
    g.lineTo(...ring(i+1,10.9));g.lineTo(...ring(i+1,2.4));g.closePath();g.fill();g.stroke();
  }
  g.fillStyle='#fbf4e3';g.fillRect(-1.45,-.48,2.9,.96);g.fillRect(-.48,-1.45,.96,2.9);
  g.fillStyle='#212631';g.fillRect(-12,10,24,5.6);
  g.font='900 4px Arial, sans-serif';g.fillStyle='#ffffff';g.fillText('UMBRELLA',0,12.92,21);
}

// На кронштейнах по плоскости крыши. Весь знак уходит за соседний фасад.
export function facility(g,tx,ty,type,stars){
  const [x,y,h]=stars?(type==='military_base'?[.77,.6,18]:[.93,.48,22]):
    type==='plant'?[1.25,1.33,20]:[.97,1.05,16];
  g.save();g.translate(tx+(x-y)*TW/2,ty+(x+y)*TH/2-h);
  g.transform(.95,.31,0,1,0,0);
  g.fillStyle='#28373c';
  for(const p of [-4.5,3.1])g.fillRect(p,-9,1.4,9);
  g.translate(0,stars?-15:-18);
  g.textAlign='center';g.textBaseline='middle';
  if(stars)unitBadge(g);else labBadge(g);
  g.restore();
}

export function patrol(g,x,y,z,side,t,military) {
  const sprite=vehicleSprite(military?'patrol_4x4':'police_modern',side>0?0:1,0,true);
  if(!sprite.ready)return;
  g.save();g.translate(x,y);
  g.drawImage(sprite.img,-sprite.ox,-TH/2-sprite.oy,sprite.width,sprite.height);
  if(!military){
    const flash=Math.sin(t*12+x)>0;
    const light=flash?'#ff3e37':'#48afff';
    g.globalAlpha=.3;spot(g,0,-8,6,3,light);
    g.globalAlpha=1;spot(g,flash?-1:1,-8.6,1.3,1,light);
  }
  g.restore();
}

export function checkpoint(c,point,post) {
  const {dx,dy,x,y}=post;
  const at=(along,across)=>point({x:x+along*dx-across*dy,y:y+along*dy+across*dx});
  const side=dx?-1:1;
  if(post.forming)return;
  if(!post.open&&!post.car)c.add(...at(.24,0),1,0,Number(post.staff[0].role===0),side,patrol);
  for(const s of [-1,1]){
    c.add(...at(-.12,s*.37),1,0,0,side,cone);
  }
  // Знак осмотра привязан к уличной клетке, чтобы ближний дом закрывал и его.
  if(c.z>=1&&!post.open&&post.zone.controlled&&(post.inspection||post.queue)){
    const progress=post.inspection?Math.min(1,(post.inspection-1+c.clock%1)/3):0;
    c.layer(post.inside,false,(g,x,y)=>{
      y-=18;
      spot(g,x,y,5.3,5.3,'#152c32ed');
      g.beginPath();g.strokeStyle=progress?'#63efbf':'#ffce74';g.lineWidth=1.1;
      g.arc(x,y,4.55,-Math.PI/2,Math.PI*(progress*2-.5));g.stroke();
      g.fillStyle=progress?'#e7fff7':'#ffce74';
      g.fillRect(x-2.6,y-.8,5.2,1.6);
      if(post.inspection)g.fillRect(x-.8,y-2.6,1.6,5.2);
    });
  }
}
function cone(g,x,y){
  spot(g,x,y,2,1,'#2d3435');
  g.fillStyle='#ed8736';g.beginPath();g.moveTo(x-1.6,y);g.lineTo(x,y-5);g.lineTo(x+1.6,y);g.fill();
  g.fillStyle='#fff5da';g.fillRect(x-1,y-2.6,2,1);
}

const debris=new Map(),plumes=[];
function rubble(g,span,seed){
  for(let i=0;i<13;i++){
    const a=(seed+i*13)%31/31*span,dy=-a*.5+Math.sin(seed+i*3)*4;
    spot(g,a,dy,3+(i%4),1.8,'#251e1a60');
    g.fillStyle=i%3?'#443e39':'#958576';
    g.fillRect(a-2,dy-1,2+i%4,1+i%3);
  }
}

// Дальние очаги используют общие фазы дыма со сдвигом по времени.
function plume(frame,burning){
  const key=frame+(burning?40:0);
  if(plumes[key])return plumes[key];
  const cv=document.createElement('canvas');
  cv.width=46;cv.height=78;
  const g=cv.getContext('2d');g.translate(15,70);
  fire(g,0,frame/40/.27,1,1,burning);
  return plumes[key]=cv;
}

// Рисуется сразу после фасада, до соседних зданий переднего плана.
export function drawDamage(g,b,tx,ty,zone,t,z=1) {
  const seed=b.id*37;
  const age=t-zone.outbreakAt;
  const strength=ease((age-(seed%4)*.5)/2.8);
  const fade=zone.heat?1:1-ease((t-zone.cleared)/12);
  if(!strength||!fade)return;
  const x=tx+(b.w-b.h)*TW/2,y=ty+(b.w+b.h)*TH/2-4;
  g.save();g.translate(x,y);g.globalAlpha=strength*fade;
  const side=seed%2?1:-1;
  g.scale(side,1);
  const span=Math.min(1.5,side>0?b.h:b.w)*TW/2;
  if(z<1.4){
    const key=span*10+seed%7;
    let img=debris.get(key);
    if(!img){
      img=document.createElement('canvas');img.width=span+14;img.height=span/2+16;
      const ctx=img.getContext('2d');ctx.translate(7,img.height-8);
      rubble(ctx,span,seed%7*17);debris.set(key,img);
    }
    g.drawImage(img,-7,8-img.height);
  }else rubble(g,span,seed);
  if(seed%3===0){g.restore();return;}
  g.translate(span*.44,-span*.22);
  if(z<1.4)g.drawImage(plume(Math.floor((t*.27+seed*.13)%1*40),zone.heat>.25),-15,-70);
  else fire(g,seed,t,strength,fade,zone.heat>.25);
  g.restore();
}

function fire(g,seed,t,strength,fade,burning){
  for(let i=0;i<6;i++) {
    const f=(t*.27+i/6+seed*.13)%1;
    g.globalAlpha=strength*fade*(1-f)*.62;
    spot(g,f*14+Math.sin(seed+i)*3,-8-f*43,4+8*f,5+7*f,'#353335');
  }
  if(burning){
    g.globalAlpha=strength*(.75+.15*Math.sin(9*t+seed));
    spot(g,0,-3,11,7,'#ff762347');
    for(let i=-1;i<=1;i++){
      const h=7+3*Math.sin(t*7+i+seed);
      g.fillStyle='#e36c30';g.beginPath();g.moveTo(i*4-3,0);
      g.lineTo(i*4+2,-h);g.lineTo(i*4+3,0);g.fill();
      spot(g,i*4,-1,1.9,h*.31,'#ffcf68');
    }
  }
}

// Машины и люди используют одну и ту же линию глубины у колёс и стоп.
export function streetVehicle(c,v,time,f){
  const pos=carPose(v,f);
  const truck=!!v.zone;
  const parking=truck||v.arrived==null?0:ease((time+f-v.arrived-1)/.92);
  const across=!truck&&(v.exit.dx?1:0);
  const dir=parking>.5?across:pos.dir;
  const sprite=vehicleSprite(truck?'army_truck':v.role?'police_modern':'patrol_4x4',dir,0,true);
  const [x,y]=c.map.tileTop(pos.x,pos.y);
  const [sx,sy]=c.map.worldToScreen(x,y);
  if(sx< -60||sy< -50||sx>c.w+60||sy>c.h+70)return;
  const vehicleAngle=(dir%2?-1:1)*.5;
  for(const d of [-6,0,6])c.occupy(x+d,y+d*vehicleAngle);
  const angle0=pos.dir%2?-.464:.464,angle1=across?-.464:.464;
  const turn=parking?(angle1-angle0)*(parking-(parking>.5?1:0)):0;
  const age=time+f-(v.arrived??Infinity);
  c.layers.push({depth:pos.x+pos.y-.19,paint(g){
    if(!sprite.ready)return;
    g.save();g.translate(x,y);g.rotate(turn);
    if(truck)g.scale(1.23,1.23);
    g.drawImage(sprite.img,-sprite.ox,-TH/2-sprite.oy,sprite.width,sprite.height);
    if(truck){
      g.fillStyle='#ffdc83';g.fillRect(-3,-13,6,2);
      g.fillStyle='#f8efd4';g.fillRect(-.7,-14,1.4,4);
      const flash=.5+.4*Math.sin(c.t*8);
      spot(g,0,-13,3,1.5,'rgba(255,178,66,'+flash+')');
    }else{
      if(v.role===1){
        const red=Math.sin(c.t*13)>0;
        spot(g,0,-9,4,2,red?'#ff64648a':'#64c8ff90');
        spot(g,red?-1:1,-9,1.4,1,red?'#ff5454':'#64c8ff');
      }
      for(let i=0;i<v.crew.length;i++){
        const s=i?1:-1,door=age-i-1.6;
        if(door<0||door>1.5)continue;
        const open=Math.sin(door*Math.PI/1.5);
        g.fillStyle=v.role?'#dce4ec':'#74845e';g.strokeStyle='#283638';g.lineWidth=.6;
        g.beginPath();g.moveTo(2*s,-5);g.lineTo((3+4*open)*s,-4+open);
        g.lineTo((3+4*open)*s,-.5+open);g.lineTo(2*s,-2);g.closePath();g.fill();g.stroke();
      }
    }
    g.restore();
  }});
  if(truck&&!v.load){
    for(let i=0;i<4;i++){
      const k=(time+f-v.since)*.78-i*.54;
      if(k<0||k>1)continue;
      const a=1-ease(k);
      const dir=pos.dir%2?-1:1;
      c.add(sx-21*a*dir*c.z,sy-10.5*a*c.z,4,0,i,dir);
    }
  }
}

