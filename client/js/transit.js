import {airlinerSprite} from './sprites.js';

// Разметка переездов и насыпь входят в кэш земли.
export function railTile(g,axis,tx,ty,road,bridge){
  g.save();
  g.transform(axis?-32:32,16,axis?32:-32,16,tx,ty);
  const strip=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
  if(bridge){
    strip(.38,.25,.24,.68,'#454e51');
    strip(-.01,.12,1.02,.76,'#525e63');
    strip(0,.12,1,.055,'#b9b6a3');
    strip(0,.80,1,.046,'#c7c1af');
    for(let i=0;i<4;i++)strip(i/4,.78,.05,.1,'#89908a');
  }
  if(!road)strip(-.012,.22,1.024,.56,'#908a78');
  for(let i=0;i<5;i++)strip(i/5+.04,.29,.085,.42,road?'#4f5355':'#614f41');
  for(const y of [.39,.61]){
    strip(-.01,y-.027,1.02,.065,'#343c42');
    strip(-.01,y-.016,1.02,.021,'#cfdbd9');
  }
  if(road)for(const y of [.18,.77])for(let i=0;i<6;i++)strip(.12+i*.126,y,.125,.045,i%2?'#ffebcc':'#ce6844');
  g.restore();
}

export function railAt(d,tile){
  return d.railAxis===0?Math.floor(tile/d.w)===d.railLine:d.railAxis===1&&tile%d.w===d.railLine;
}

// Дуги соединяют центры дорожных полос на соседних плитках.
export function rampTile(g,mask,tx,ty){
  const k=[3,6,12,9].indexOf(mask);
  g.save();
  g.transform(32,16,-32,16,tx,ty+16);
  if(k>=0){
    g.rotate(k*Math.PI/2);
    g.beginPath();g.arc(.5,.5,.5,Math.PI,1.5*Math.PI);
    for(const [color,width] of [['#939d94',.65],['#555e64',.568],['#778083',.018]]){
      g.lineWidth=width;g.strokeStyle=color;g.stroke();
    }
    g.lineWidth=.024;g.strokeStyle='#ffedbe';g.setLineDash([.12,.11]);g.stroke();
    g.setLineDash([]);g.strokeStyle='#e7d095';
    g.beginPath();g.arc(.5,.5,.74,Math.PI,Math.PI*1.5);g.stroke();
    g.strokeStyle='#e5e3d8';
    g.beginPath();g.arc(.5,.5,.26,Math.PI,Math.PI*1.5);g.stroke();
  }else if(mask===5||mask===10){
    if(mask===10)g.rotate(Math.PI/2);
    for(const y of [-.24,.22]){
      g.fillStyle='#efe1b4';g.fillRect(-.5,y,1,.022);
    }
  }
  g.restore();
}

export class PublicTransport {
  constructor(fleet){
    this.fleet=fleet;
    this.dispatchAt=0;
    this.rail=null;
    this.flight=0;
    this.stops=[];
  }
  update(dt){
    const f=this.fleet,d=f.map.data;
    if(f.time>=this.dispatchAt){
      this.dispatchAt=f.time+3;
      this.stops=[];
      for(const [index,line] of (d.busLines||[]).entries()){
        const stops=line.map(id=>d.buildings.get(id)).map(b=>b&&b.state&&f.access(b));
        if(stops.some(s=>!s))continue;
        for(const stop of stops.slice(1))this.stops.push(stop);
        if(f.list.some(v=>v.role==='bus'&&v.line[0]===line[0]))continue;
        const route=f.route(stops[0].road,stops[1].road);
        if(!route)continue;
        const v=f.make('bus',stops[0].road,'bus');
        v.line=line;v.color=index%3;v.number=index+1;v.passengers=0;
        f.launch(v,route,{type:'stop',index:1});
        if(f.busyAt(...f.drivePos(v,.5),.55))continue;
        f.emerge(v,stops[0].side);
        f.list.push(v);
      }
    }
    const stations=f.byCat('RAIL');
    if(d.railAxis>=0&&stations.length>=2)this.moveTrain(dt,d,stations);
    else this.rail=null;
    if(f.byCat('AIRPORT').length)this.flight=(this.flight+dt)%20;
    else this.flight=0;
  }
  arrived(v,index){
    const f=this.fleet,d=f.map.data;
    if(!index){
      const depot=d.buildings.get(v.line[0]),access=depot&&f.access(depot);
      if(access)f.enter(v,access.side);else v.dying=true;
      return;
    }
    const b=d.buildings.get(v.line[index]);
    v.passengers=index===1?Math.min(42,Math.ceil((b?.residents||0)*.7)+4):0;
    v.speed=0;v.mode='wait';v.wait=2.1;
    v.next=()=>{
      const next=(index+1)%3,building=d.buildings.get(v.line[next]);
      const access=building&&f.access(building);
      const route=access&&f.route(v.tile,access.road);
      if(!route){v.dying=true;return;}
      f.resume(v,route,{type:'stop',index:next});
    };
  }
  moveTrain(dt,d,stations){
    const length=d.railAxis===0?d.w:d.h;
    const train=this.rail??={p:-1,sign:1,speed:2.2,wait:0,station:0,
      stops:stations.map(b=>(d.railAxis===0?b.x:b.y)+1).sort((a,b)=>a-b)};
    if(train.wait>0){train.wait-=dt;return;}
    const stop=train.stops[train.sign>0?train.station:train.stops.length-1-train.station];
    const left=stop==null?Infinity:(stop-train.p)*train.sign+.9;
    train.speed=Math.min(3.35,train.speed+dt*1.35,Math.sqrt(Math.max(0,3.8*left)));
    if(left<=train.speed*dt+.002){
      train.p=stop+.9*train.sign;train.speed=0;train.wait=2.6;train.station++;
    }else train.p+=train.speed*dt*train.sign;
    if(train.p>length+4||train.p< -4){
      train.sign*=-1;train.wait=3;train.station=0;
    }
  }
  crossing(tile){
    const t=this.rail,d=this.fleet.map.data;
    if(!t||!railAt(d,tile))return false;
    const gap=((d.railAxis===0?tile%d.w:Math.floor(tile/d.w))+.5-t.p)*t.sign;
    return gap>=-2.95&&gap<=Math.max(.92,t.speed*1.65);
  }
  collect(out){
    const f=this.fleet,d=f.map.data,t=this.rail;
    if(t){
      const length=d.railAxis===0?d.w:d.h;
      for(let p=0;p<length;p++){
        const x=d.railAxis===0?p:d.railLine,y=d.railAxis===0?d.railLine:p,i=x+y*d.w;
        if(!d.road[i])continue;
        const closed=this.crossing(i),[px,py]=f.map.tileTop(x+.82,y+.22);
        out.push({depth:x+y+.92,paint(g){
          g.fillStyle='#414c54';g.fillRect(px-.68,py-10,1.36,10);
          g.fillStyle='#293840';g.fillRect(px-3.1,py-12,6.2,3.8);
          for(const j of [0,1]){
            g.fillStyle=closed?(Math.floor(f.time*4)%2===j?'#ff6847':'#793732'):'#b4d7b6';
            g.fillRect(px-2.3+2.9*j,py-11,1.75,1.8);
          }
        }});
      }
    }
    if(t)for(let i=0;i<3;i++){
      const along=t.p-i*.91*t.sign;
      if(along<-.46||along>(d.railAxis===0?d.w:d.h)+.46)continue;
      const across=d.railLine+.5;
      const car={kind:i?'railcar':'locomotive',mode:'rail',dir:d.railAxis+(t.sign<0?2:0),a:1,color:0,
        fx:d.railAxis===0?along:across,fy:d.railAxis===0?across:along};
      f.place(car);out.push(car);
    }
    for(const s of this.stops){
      const x=s.road%d.w+.5+[.38,0,-.38,0][s.side],y=Math.floor(s.road/d.w)+.5+[0,.38,0,-.38][s.side];
      const [px,py]=f.map.tileTop(x,y);
      out.push({depth:x+y-.1,paint(g){
        g.fillStyle='#41494b';g.fillRect(px-.5,py-10,1,10);
        g.fillStyle='#f8edd3';g.fillRect(px-3,py-12,6,6);
        g.fillStyle='#237a92';g.fillRect(px-2.4,py-11.4,4.8,4.8);
        g.fillStyle='#fff4d9';g.fillRect(px-1.6,py-10.4,3.2,2);
      }});
    }
    const airport=f.byCat('AIRPORT')[0];
    if(airport&&this.flight<18){
      const q=this.flight;
      // Касание, торможение, короткая стоянка, разбег и набор высоты.
      // За пределами аэродрома продолжаем путь до края карты даже при общем плане.
      const offset=q<8?2.75-.25*(8-q)**2-airport.x*(Math.max(0,4-q)/4)**2:
        q<10?2.75:2.75+.25*(q-10)**2+(d.w-airport.x)*(Math.max(0,q-14)/4)**2;
      const height=Math.max(0,1.05-offset,offset-4.85)*13;
      const x=airport.x+offset,y=airport.y+2.3;
      const [px,py]=f.map.tileTop(x,y);
      out.push({depth:Math.max(x+y,airport.x+airport.y+9.1)+height*.16,paint(g){
        const s=airlinerSprite();
        if(s.ready)g.drawImage(s.img,px-s.ox,py-48-s.oy-height,s.width,s.height);
      }});
    }
  }
}
