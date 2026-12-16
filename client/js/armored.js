import { advance, motionAt } from './outbreak.js';
import { connected, tile } from './quarantine.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const angle=(a,b)=>Math.atan2(b.x-a.x+b.y-a.y,b.x-a.x-b.y+a.y);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// У машины один экипаж и одна дорожная сеть на всю партию.
function dispatch(sim,roads){
  const home=sim.zones.find(d=>d.sites.MILITARY!=null&&d.street)||sim.base;
  const start=home.street||home.streets[0]||sim.zones.find(d=>d.streets.length)?.streets[0];
  if(!start)return;
  const first=tile(roads,start);
  if(!roads.road[first])return;
  const queue=[first],seen=new Uint8Array(roads.road.length);
  seen[first]=1;
  for(let i=0;i<queue.length;i++){
    const a=queue[i];
    for(const n of [a-1,a+1,a-roads.w,a+roads.w]){
      if(seen[n]||!connected(roads,a,n))continue;
      seen[n]=1;queue.push(n);
    }
  }
  const route=sim.zones.filter(d=>d.street&&seen[tile(roads,d.street)]);
  if(route.length<2)return;
  sim.apc={id:-1,role:3,x:start.x,y:start.y,reachable:seen,stops:route,heading:Math.PI*.25,
    miles:0,speed:0,scan:0,index:0,state:'Дозор',armor:true};
  sim.report('apc','Бронетранспортёр вышел на улицы из квартала '+home.name+'.',start);
}

function destination(sim,v){
  let best=-Infinity,zone;
  for(const d of v.stops){
    if(!d.heat||d.controlled)continue;
    const score=d.heat*5+Math.min(16,d.locals.length)*.18-distance(v,d.street)*.21+
      (d===v.zone?1.8:0)-(d===v.visited&&sim.time<v.until?9:0);
    if(score>best){best=score;zone=d;}
  }
  if(zone)return zone;
  if(v.zone&&distance(v,v.zone.street)>1)return v.zone;
  for(let i=0;i<v.stops.length;i++){
    const d=v.stops[v.index++%v.stops.length];
    if(distance(v,d.street)>2&&!d.controlled)return d;
  }
  return v.stops.find(d=>distance(v,d.street)>.5);
}

export function drive(sim){
  const roads=sim.zones[0].roads;
  if(!roads)return;
  if(!sim.triedDispatch&&sim.weights[0]){
    sim.triedDispatch=true;
    dispatch(sim,roads);
  }
  const v=sim.apc;
  if(!v)return;
  v.prevLook=v.action?angle(v,v.action.actor):v.heading;
  v.prevX=v.x;v.prevY=v.y;v.prevTrack=v.trackEnd;v.segment=null;
  v.previousHeading=v.heading;v.previousMiles=v.miles;
  v.action=null;v.duty=!!sim.weights[0];
  if(!v.duty){v.state='Стоянка';v.speed=0;return;}
  if(v.zone&&distance(v,v.zone.street)<.25){
    v.visited=v.zone;v.until=sim.time+9;v.scan=0;
  }
  if(!v.zone||sim.time>=v.scan||!v.zone.heat&&distance(v,v.zone.street)<1){
    v.zone=destination(sim,v);v.scan=sim.time+4;
    if(v.zone){
      v.point=v.zone.street;
      if(v.zone===v.visited&&distance(v,v.point)<.25){
        v.point=v.zone.streets.find(p=>v.reachable[p.index]&&distance(v,p)>2.5)||v.point;
      }
    }
  }
  const close=sim.threats.nearest(v,2.4,roads);
  if(close&&sim.time>=(v.nextStop||0)){
    v.stopUntil=sim.time+2;v.nextStop=sim.time+8;
  }
  const limit=close?sim.time<v.stopUntil?0:.85:1.48;
  v.speed+=Math.max(-.84,Math.min(.52,limit-v.speed));
  if(v.zone&&v.speed>0)advance(v,v.point,roads,v.speed,sim.traffic);
  if(v.segment?.length>1){
    v.miles+=v.motion.at(-1).length;
    v.heading=angle(v.segment.at(-2),v);
  }
  v.state=close?'Прикрытие':v.zone?.heat?'Выезд':'Дозор';
}

export function vehiclePose(v,k){
  const p=motionAt(v,k);
  let yaw=v.heading;
  if(v.segment?.length>1){
    const from=motionAt(v,Math.max(0,k-.22)),to=motionAt(v,Math.min(1,k+.22));
    const a=angle(from,to);
    yaw=v.previousHeading+wrap(a-v.previousHeading)*Math.min(1,k*3);
    if(k>.82)yaw+=wrap(v.heading-yaw)*(k-.82)/.18;
  }
  const desired=v.action?angle(v,v.action.actor):yaw;
  const t=Math.min(1,k/.36);
  const look=v.prevLook+wrap(desired-v.prevLook)*t*t*(3-2*t);
  return {...p,yaw,look,roll:v.previousMiles+(v.miles-v.previousMiles)*k};
}

// Изометрическая миниатюра. Продольная ось кузова поворачивается вместе с дорогой.
export function carrier(g,x,y,scale,yaw,roll,look=yaw){
  g.save();g.translate(x,y);g.scale(scale,scale);
  const cs=Math.cos(yaw),sn=Math.sin(yaw);
  // Гусеницы сохраняют высоту, борта над ними и башня имеют низкий профиль.
  const p=(u,v,h)=>[cs*u-sn*v,(sn*u+cs*v)*.5-(h<=4.2?h:4.2+(h-4.2)*.56)];
  const front=sn>0?1:-1,side=cs>0?1:-1;
  const dark='#253539',track='#364347',sand='#b6b384',base='#83875e',shadow='#5d684e';
  g.lineJoin='round';g.lineCap='round';
  function panel(tone,...pos){
    g.beginPath();for(const a of pos)g.lineTo(...p(...a));g.closePath();
    g.fillStyle=tone;g.fill();g.strokeStyle=dark;g.lineWidth=.64;g.stroke();
  }
  function line(a,b,tone,w){
    g.strokeStyle=tone;g.lineWidth=w;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();
  }
  function dot(point,r,tone){
    g.fillStyle=tone;g.beginPath();g.arc(...point,r,0,Math.PI*2);g.fill();
  }
  const loop=s=>{
    const v=s*6.2;
    panel(track,[-14,v,5],[14,v,5],[11.5,v,.6],[-11,v,.6]);
    for(let j=0;j<6;j++){
      const u=-10+4*j;
      const wheel=p(u,v,2.94);
      dot(wheel,1.71,dark);dot(wheel,1.12,'#858976');
      dot(p(u+.65*Math.cos(roll*12),v,2.94+.65*Math.sin(roll*12)),.32,dark);
    }
  };
  loop(-side);
  panel(track,[-12,6,1],[12,6,1],[12,-6,1],[-12,-6,1]);
  loop(side);
  const e=side*7;
  panel(shadow,[-14,e,4.2],[15,e,4.2],[14,e,7],[9,e,10.2],[-13,e,10.2]);
  panel(front>0?base:shadow,[14*front,-7,4.2],[14*front,7,4.2],[front>0?9:-13,7,10.2],[front>0?9:-13,-7,10.2]);
  panel(sand,[-13,-7,10.2],[9,-7,10.2],[9,7,10.2],[-13,7,10.2]);
  for(let i=-13;i<9;i+=5.5)panel(base,[i,e,5.2],[i+5,e,5.2],[i+5,e,9.3],[i,e,9.3]);
  line(p(-4,e,6.1),p(-2,e,7.4),'#f1e7bf',.86);
  line(p(-2,e,7.4),p(-4,e,8.5),'#f1e7bf',.86);
  for(const k of [-1,1]){
    line(p(6,k*1.6,10.6),p(6,k*5.2,10.6),'#354e53',1.72);
    if(front>0)dot(p(13,k*5,6.5),.78,'#ffe7a4');
    else dot(p(-13.7,k*5,6.4),.75,'#df8053');
  }
  for(let j=0;j<4;j++)line(p(-11+j,-4,10.4),p(-11+j,3,10.4),shadow,.53);
  const roof=p(-1.3,0,10.5);
  g.translate(...roof);g.scale(1,.5);
  function hatch(h,w,r,col){
    g.save();g.translate(0,-h*.5);g.rotate(look);
    g.fillStyle=col;g.strokeStyle=dark;g.lineWidth=.85;g.beginPath();
    for(let i=0;i<8;i++)g.lineTo(Math.cos((i+.5)*Math.PI/4)*w,Math.sin((i+.5)*Math.PI/4)*r);
    g.closePath();g.fill();g.stroke();g.restore();
  }
  hatch(1,7,5.6,shadow);hatch(4.4,6.6,5.5,shadow);
  line([0,-3],[Math.cos(look)*14,Math.sin(look)*14-3],dark,2.35);
  hatch(8,6.4,5.3,'#9b9e72');hatch(10,2.8,2.8,'#46594c');
  g.restore();
}
