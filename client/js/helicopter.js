// Продольная ось u, поперечная v и высота h в координатах модели.
// Проекция земли 2:1, как у клеток города.
export function helicopter(g,x,y,t,scale,yaw,medical,open=false) {
  const cos=Math.cos(yaw),s=Math.sin(yaw),c=Math.abs(cos);
  const p=(u,v,h)=>[u*c-v*s,(u*s+v*c)*.5-h];
  const edge=medical?'#625f55':'#3b4035';
  const roof=medical?'#e4deca':'#7c8268',side=medical?'#c5bfad':'#565f4b';
  const lower=medical?'#96988a':'#424a3c',accent=medical?'#b45944':'#c69c58';
  g.save();g.translate(x,y);g.scale(cos<0?-scale:scale,scale);
  g.lineJoin='round';g.lineCap='round';
  function face(points,color,outline=edge,w=.72) {
    g.beginPath();g.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)g.lineTo(...points[i]);
    g.closePath();g.fillStyle=color;g.fill();
    if(outline){g.strokeStyle=outline;g.lineWidth=w;g.stroke();}
  }
  function line(a,b,color,w) {
    g.beginPath();g.moveTo(...a);g.lineTo(...b);g.strokeStyle=color;g.lineWidth=w;g.stroke();
  }
  function oval([a,b],rx,ry,col){
    g.fillStyle=col;g.beginPath();g.ellipse(a,b,rx,ry,0,0,Math.PI*2);g.fill();
  }
  function wheel(v){
    line(p(9,v*.56,-4),p(10,v,-11),lower,2);
    oval(p(10,v,-11),1.6+c,2.6,'#1b2428');
    oval(p(10,v,-11),1,.98,'#818986');
  }
  function tail(){
    line(p(-35,0,1),p(-37,0,-10),lower,2);
    oval(p(-37,0,-10),1.8,2,'#192125');
    face([p(-22,3,5),p(-57,1,7),p(-57,1,2),p(-22,3,-3)],side);
    face([p(-22,-3,5),p(-57,-1,7),p(-57,1,7),p(-22,3,5)],roof);
    face([p(-57,0,3),p(-64,0,21),p(-59,0,21),p(-50,0,6)],side);
    face([p(-58,-12,4),p(-53,-10,4),p(-53,10,4),p(-58,12,4)],roof);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+t*36;
      line(p(-61,2,19),p(-61+Math.cos(a)*8,2,19+Math.sin(a)*8),'#162126c9',1.45);
    }
    oval(p(-61,2,19),1.35,1.35,t%1<.14?'#fff4db':'#cc4134');
  }
  wheel(-11);
  if(s>=0)tail();
  // Сечения фюзеляжа от хвоста к носу. Отсекаем невидимые грани.
  const rings=[[-29,3,5,-2],[-16,8,8,-7],[8,8,8,-7],[16,7,7,-7],[22,6,1,-6],[27,3,-2,-5]]
    .map(([u,w,h,b])=>[[w*.7,h],[w,h-3],[w,b+3],[w*.66,b],[-w*.66,b],[-w,b+3],[-w,h-3],[-w*.7,h],[0,h+.5]].map(([v,z])=>p(u,v,z)));
  for(let i=0;i<rings.length-1;i++){
    const a=rings[i],b=rings[i+1];
    for(let j=0;j<a.length;j++){
      const k=(j+1)%a.length,A=a[j],B=b[j],D=a[k];
      if((B[0]-A[0])*(D[1]-A[1])-(B[1]-A[1])*(D[0]-A[0])<=0)continue;
      const glass=i===3&&(j===0||j===1||j>=5);
      const color=glass?(j>=7?'#84b0bb':'#436575'):[roof,side,lower,edge,lower,side,roof,roof,roof][j];
      face([A,B,b[k],D],color,glass&&j>=7?edge:color,.7);
    }
  }
  face(s<0?rings[0]:rings.at(-1),lower);
  if(c>.08) {
    const panel=(a,b,h,l,col,border=edge)=>face([p(a,8,h),p(b,8,h),p(b,8,l),p(a,8,l)],col,border);
    panel(-12,-6,4,.2,'#1c323b');
    panel(9,15,5,-.4,'#416777');
    panel(-4,6,5,0,'#294955');
    if(open){
      panel(6-10*open,6,5,-5,'#14232d');
      line(p(6-10*open,8,-5),p(6,8,-5),accent,1.2);
    }
    if(medical){
      panel(-14,7,-2,-3.7,accent,null);
      panel(-13,-5,5,-2,'#fff9e8',null);
      panel(-10,-8,4,-1,accent,null);panel(-11.5,-6.5,2.5,.5,accent,null);
    }
  }
  wheel(11);
  if(s<0)tail();
  for(const v of [-4,4]){
    line(p(-15,v,9),p(3,v,9),side,6);
    oval(p(-15,v,9),2.1,2,lower);
  }
  line(p(0,0,10),p(0,0,17),edge,2.6);
  oval(p(0,0,17),49,24.5,'#c7e4f01f');
  for(let i=0;i<4;i++){
    const a=t*24+i*Math.PI/2;
    const blade=(r,d)=>[r*Math.cos(a)-d*Math.sin(a),-17+(r*Math.sin(a)+d*Math.cos(a))*.5];
    face([blade(2,-.9),blade(49,-1.4),blade(49,1.4),blade(2,.9)],'#152534b8',null);
  }
  oval([0,-17],3.2,1.9,edge);oval([0,-18],2.2,1.1,roof);
  g.restore();
}

export function ease(value) {
  const v=Math.max(0,Math.min(1,value));
  return v*v*(3-2*v);
}

export function flightPose(f,fraction) {
  const dx=f.end.x-f.start.x,dy=f.end.y-f.start.y;
  const heading=Math.atan2(dx+dy,dx-dy);
  const elapsed=f.age-1+fraction;
  // Переход в новую фазу происходит на границе шага симуляции.
  const departing=f.phase==='out';
  const away=f.phase==='in'?f.duration-elapsed:f.phase==='hover'?Math.max(0,-elapsed):Math.max(0,elapsed-1);
  const h=f.kind==='lift'?43:64;
  const cruise=Math.min(1,away/2.5);
  const altitude=h+(110-h)*cruise*cruise*(3-2*cruise);
  const parked=Math.cos(heading)<0?Math.PI-.5:.5;
  const course=heading+(departing?Math.PI:0);
  const delta=Math.atan2(Math.sin(course-parked),Math.cos(course-parked));
  const turn=Math.min(1,away/1.6);
  const clock=departing?(f.hoverTime||0)+elapsed:f.phase==='hover'?elapsed:elapsed-f.duration;
  const retract=departing?ease(elapsed/.8):0;
  const progress=ease(away/f.duration);
  return {yaw:parked+delta*ease(turn),altitude,clock,
    x:f.end.x-dx*progress,y:f.end.y-dy*progress,
    dust:ease(1-away/1.7),door:ease(clock/.85)*(1-retract),
    rope:ease((clock-.55)/.95)*(1-retract),hover:clock>=0&&away===0};
}
