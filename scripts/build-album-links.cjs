'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'config/music-routing.js'),'utf8'),ctx);
function landing(a){
 const name=a.name,canonical='https://grandelement.com'+a.path,cover='https://grandelement.com'+a.cover,intro='../qr/radio/?album='+a.slug;
 return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} · Grand Element</title>
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="music.album">
<meta property="og:site_name" content="Grand Element Radio">
<meta property="og:title" content="${name} · Grand Element">
<meta property="og:url" content="${canonical}">
<meta property="og:description" content="Listen to ${name} on Grand Element Radio.">
<meta property="og:image" content="${cover}">
<meta property="og:image:secure_url" content="${cover}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${name} album cover">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${name} · Grand Element">
<meta name="twitter:image" content="${cover}">
<style>html,body{margin:0;background:#000;color:white;font:16px system-ui}main{min-height:100vh;display:grid;align-content:center;justify-items:center;gap:12px;padding:20px;box-sizing:border-box;text-align:center}img{width:min(78vw,360px);height:auto;aspect-ratio:1;object-fit:cover}h1,p{margin:0}a{color:white;background:#124a74;border:1px solid #8ad9ff;padding:12px 20px;border-radius:8px}</style>
</head><body><main><img src="${a.cover}" alt="${name} album cover"><h1>${name}</h1><p>Grand Element Radio</p><a id="enterAlbum" href="${intro}">Open album</a></main>
<script>location.replace(document.getElementById('enterAlbum').href);</script></body></html>
`;
}
const registry=ctx.window.GEMusicRouting;
for(const slug of Object.keys(registry.albumLinks)){const file=path.join(root,slug,'index.html'),content=landing(registry.albumLink(slug));if(process.argv.includes('--check')){if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content)throw Error('Album page out of sync: '+slug);}else{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}}
