// Снимки одного города создаёт scripts/UrbanSample.java.
import fs from 'node:fs';
const read=file=>fs.readFileSync(file,'utf8');
const imports={};
for(const name of ['sprites','transit','vehicles','iso']){
  const code=read('client/js/'+name+'.js').replaceAll("from './","from '");
  imports[name+'.js']='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
}
const catalog=JSON.parse(read('target/urban-cat.json'));
const snapshots=['-0','-1','-2',''].map(key=>JSON.parse(read('target/urban'+key+'.json')));
const page=read('scripts/transport.html')
  .replace('<!-- imports -->','<script type="importmap">'+JSON.stringify({imports})+'</script>')
  .replace('/* snapshots */',()=>JSON.stringify([catalog,snapshots]).replaceAll('<','\\u003c'));
fs.writeFileSync('docs/transport.html',page);
