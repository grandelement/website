import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
const root=process.cwd();
const html=await readFile('light/index.html','utf8');
const full=await readFile('index.html','utf8');
const imagePath='ge-images/images/ge-logo-2.jpg';
const bytes=Buffer.byteLength(html)+(await stat(imagePath)).size;
assert.ok(Buffer.byteLength(html)<3000,'light HTML budget: 3 KB');
assert.ok(bytes<50000,'light first-load payload budget: 50 KB');
assert.doesNotMatch(html,/<(?:script|iframe|canvas|video|audio|object|embed)\b/i);
assert.doesNotMatch(html,/animation\s*:|transition\s*:|filter\s*:|@import\b|url\(/i);
assert.equal((html.match(/<img\b/g)||[]).length,1);
assert.doesNotMatch(full,/id="geLightLink"|href="\.\/light\/"|#geLightLink/,'GE LIGHT must not be a homepage control');
assert.match(html,/href="\.\.\/radio\/"[\s\S]*href="\.\.\/"/);
const server=createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  const rel=pathname.endsWith('/')?pathname+'index.html':pathname;
  const filename=path.resolve(root,'.'+rel);
  if(!filename.startsWith(root+path.sep))throw Error('invalid path');
  const body=await readFile(filename);
  res.writeHead(200,{'Content-Type':filename.endsWith('.html')?'text/html; charset=utf-8':filename.endsWith('.jpg')?'image/jpeg':'application/octet-stream','Cache-Control':'no-store'});
  res.end(body);
 }catch{res.writeHead(404);res.end('Not found')}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
async function checkPage(url,viewport,live=false){
 const page=await browser.newPage();
 try{
  await page.setViewport(viewport);
  await page.setJavaScriptEnabled(false);
  const requests=[],errors=[];
  page.on('request',req=>{if(/^https?:/.test(req.url()))requests.push(new URL(req.url()).pathname)});
  page.on('pageerror',error=>errors.push(String(error)));
  const response=await page.goto(url,{waitUntil:'load',timeout:30000});
  assert.equal(response.status(),200);
  const result=await page.evaluate(()=>({
   title:document.title,valid:document.querySelector('#geLight')!==null,
   image:document.querySelector('img')?.naturalWidth,
   overflow:document.documentElement.scrollWidth>innerWidth+1,
   links:[...document.querySelectorAll('nav a')].map(a=>({href:new URL(a.href).pathname,height:a.getBoundingClientRect().height}))
  }));
  assert.equal(result.valid,true);
  assert.ok(result.image>0,'original Blue Sun loaded');
  assert.equal(result.overflow,false);
  assert.deepEqual(result.links.map(x=>x.href),['/radio/','/']);
  assert.ok(result.links.every(x=>x.height>=44),'large touch targets');
  assert.deepEqual(errors,[]);
  assert.deepEqual([...new Set(requests)].sort(),['/ge-images/images/ge-logo-2.jpg','/light/'].sort(),'no full application requests');
  console.log((live?'PRODUCTION':'LOCAL')+' GE LIGHT '+viewport.width+'×'+viewport.height+' PASS: '+requests.length+' HTTP requests, zero scripts/effects');
 }finally{await page.close()}
}
try{
 for(const viewport of [{width:320,height:568,isMobile:true,hasTouch:true},{width:390,height:844,isMobile:true,hasTouch:true},{width:844,height:390,isMobile:true,hasTouch:true},{width:768,height:1024,isMobile:true,hasTouch:true},{width:1440,height:900}])await checkPage(origin+'/light/',viewport);
 console.log('GE LIGHT initial uncompressed bytes: '+bytes);
 if(process.env.GE_LIGHT_LIVE_URL){
  const url=process.env.GE_LIGHT_LIVE_URL;
  let last;
  for(let n=0;n<12;n++){
   try{await checkPage(url,{width:390,height:844,isMobile:true,hasTouch:true},true);last=null;break}
   catch(error){last=error;if(n<11)await new Promise(resolve=>setTimeout(resolve,15000))}
  }
  if(last)throw last;
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
