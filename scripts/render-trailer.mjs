// Запуск из корня проекта после UrbanSample. Node 22, Edge или Chrome, FFmpeg.
import http from 'node:http';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import path from 'node:path';
import {titles,flashAt,fps,seconds} from './trailer-cuts.mjs';

const dir='target/trailer';
fs.mkdirSync(dir,{recursive:true});
const preview=process.argv.includes('--preview');
const step=preview?fps:1;
const token=randomBytes(16).toString('hex');
const browser=process.env.BROWSER_EXE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ff=process.env.FFMPEG||'ffmpeg';
const assets=new Map();
for(const name of fs.readdirSync('client/js'))if(name.endsWith('.js'))
  assets.set('client/js/'+name,fs.readFileSync('client/js/'+name));
assets.set('scripts/trailer.mjs',fs.readFileSync('scripts/trailer.mjs'));
for(const k of ['-cat','-0','-1','-2',''])assets.set('urban'+k+'.json',fs.readFileSync('target/urban'+k+'.json'));
let next=0,edge,encoder,started=Date.now(),timer,closed=false,loading;
function close(error){
  if(closed)return;
  closed=true;
  clearTimeout(timer);
  loading?.end();
  server.close();
  server.closeAllConnections();
  if(error){encoder?.kill();console.error(String(error));process.exitCode=1;}
}
function touch(){clearTimeout(timer);timer=setTimeout(()=>close('No frames for 90 s'),90000);}
const server=http.createServer(async(req,res)=>{
  const prefix='/'+token+'/';
  if(!req.url.startsWith(prefix)){res.writeHead(404).end();return;}
  const name=req.url.slice(prefix.length);
  try{
    if(req.method==='GET'){
      if(!name){
        console.log('Loading trailer');
        res.setHeader('content-type','text/html;charset=utf-8');
        res.end('<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{width:1280px;height:720px;display:block}</style><canvas></canvas><script>window.film='+JSON.stringify({fps,step,seconds,preview,titles,flashAt})+';window.onerror=m=>fetch("error",{method:"POST",body:String(m)});import("./scripts/trailer.mjs").catch(e=>fetch("error",{method:"POST",body:String(e)}))</script><img src="rendering">');return;
      }
      if(name==='rendering'){loading=res;res.writeHead(200,{'Content-Type':'image/png'});res.flushHeaders();return;}
      if(!assets.has(name)){res.writeHead(404).end();return;}
      res.setHeader('content-type',name.endsWith('.json')?'application/json':'text/javascript;charset=utf-8');
      res.end(assets.get(name));return;
    }
    const chunks=[];
    let length=0;
    for await(const part of req){length+=part.length;if(length>4000000)throw Error('Frame size');chunks.push(part);}
    const data=Buffer.concat(chunks);
    if(name==='error')throw Error(data.toString());
    if(name==='finish'&&next===fps*seconds){
      res.end('done');
      if(encoder){encoder.stdin.end();const [code]=await once(encoder,'exit');if(code)throw Error('Encoding failed');}
      console.log('Finished',next/step,'frames in',(Date.now()-started)/1000,'s');close();return;
    }
    if(name!=='frame/'+next||data[0]!==255||data[1]!==216)throw Error('Unexpected frame '+next);
    if(preview)fs.writeFileSync(dir+'/still-'+String(next/fps).padStart(2,'0')+'.jpg',data);
    else if(!encoder.stdin.write(data))await once(encoder.stdin,'drain');
    if(next%(fps*4)===0){
      console.log(next/fps,'s /',Math.round((Date.now()-started)/100)/10,'s');
      fs.writeFileSync(dir+'/progress.txt',String(next/fps));
    }
    next+=step;touch();res.end('ok');
  }catch(e){res.writeHead(500).end();close(e);}
});
server.listen(0,'127.0.0.1',()=>{
  touch();
  if(!preview){
    encoder=spawn(ff,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-',
      '-an','-vcodec','libx264','-threads','4','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','docs/project-outbreak-clean.mp4'],
      {windowsHide:true,stdio:['pipe','ignore','inherit']});
    encoder.on('error',close);encoder.stdin.on('error',close);
  }
  edge=spawn(browser,['--headless','--disable-background-networking','--disable-gpu','--disable-accelerated-2d-canvas',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--force-device-scale-factor=1',
    '--no-first-run','--disable-extensions','--user-data-dir='+path.resolve(dir,'edge-trailer'),
    '--window-size=1280,720','--screenshot='+path.resolve(dir,'last.png'),'http://127.0.0.1:'+server.address().port+'/'+token+'/'],{windowsHide:true,stdio:['ignore','ignore','inherit']});
  edge.on('error',close);
  edge.on('exit',code=>{if(!closed&&code)close('Render window exited '+code);});
});
