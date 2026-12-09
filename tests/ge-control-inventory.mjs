// Read-only source inventory. A literal control is not proof of behavior.
import fs from 'node:fs';
import path from 'node:path';
const entries=['index.html','radio/index.html','backroom/index.html','support/index.html','vault/index.html','radio/preview-lab.html','radio/lite.html','radio/ge-music-v5.js','ge-accessibility.js'];
const visited=new Set(),rows=[];
function inspect(file){if(visited.has(file)||!fs.existsSync(file))return;visited.add(file);const source=fs.readFileSync(file,'utf8');for(const m of source.matchAll(/<(button|input|select|textarea|a)\b([^<>]*?)>/gi)){const attrs=m[2],id=attrs.match(/\bid=["']([^"']+)["']/i)?.[1]||'',label=attrs.match(/\b(?:aria-label|title)=["']([^"']+)["']/i)?.[1]||'',href=attrs.match(/\bhref=["']([^"']+)["']/i)?.[1]||'';rows.push({file,line:source.slice(0,m.index).split('\n').length,tag:m[1],id,label,href,coverage:'requires runtime verification'});}for(const m of source.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)){const raw=m[1].split(/[?#]/)[0];if(!raw||/^(?:https?:|\/\/|data:)/i.test(raw))continue;const local=path.normalize(raw.startsWith('/')?raw.slice(1):path.join(path.dirname(file),raw));if(!local.startsWith('..')&&local.endsWith('.js'))inspect(local);}}
for(const file of entries)inspect(file);
fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/ge-control-inventory.json',JSON.stringify({scope:entries,sourceFiles:[...visited],controls:rows,limitations:'Literal HTML/template controls only. Runtime-generated controls, state transitions and real device behavior require browser tests and explicit scenario coverage.'},null,2));
console.log('Inventory: '+rows.length+' literal control occurrences across '+visited.size+' source files. Not a functional pass count.');
