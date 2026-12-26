import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {webcrypto} from 'node:crypto';
import worker from '../vault-worker/src/index.js';
globalThis.crypto ||= webcrypto;

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../vault-worker/schema.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../vault-worker/migrations/20261027_unified_access_experience.sql',import.meta.url),'utf8'));
const t=Math.floor(Date.now()/1000);
// A large old history with only four matching recent events. The report must
// retain the precise recent counts instead of scanning a dimension-first index.
db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<100000)
 INSERT INTO fan_events(id,occurred_at,anon_id,session_id,surface,event_type,country,region,page_path)
 SELECT 'old-'||i,${t-86400*60},'old-visitor-'||(i%500),'old-session','website','page_view','US','Kansas','/' FROM n;`);
const insert=db.prepare('INSERT INTO fan_events(id,occurred_at,anon_id,session_id,surface,event_type,country,region,page_path,track_title,referrer) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
for(const row of [
 ['new1',t-10,'visitor-first-1234567890','s1','radio','track_start','US','Kansas','/radio/','Gravity','https://example.org/a?private=1'],
 ['new2',t-12,'visitor-first-1234567890','s1','radio','track_start','US','Kansas','/radio/','Gravity','https://example.org/b?private=2'],
 ['new3',t-15,'visitor-second-1234567890','s2','website','page_view','US','Missouri','/',null,null],
 ['new4',t-20,'visitor-third-1234567890','s3','website','page_view','CA','Ontario','/',null,null],
 ['station',t-3,'ge-radio-station','ss','radio','track_start','US','Kansas','/radio/','Gravity',null]
])insert.run(...row);

const statements=[];
let writes=0;
const binding={prepare(sql){
 const entry={sql,args:[]};statements.push(entry);
 const stmt=db.prepare(sql);
 return {bind(...args){entry.args=args;return this},
  async first(){return stmt.get(...entry.args)??null},
  async all(){return {results:stmt.all(...entry.args)}},
  async run(){writes++;return {meta:stmt.run(...entry.args)}}};
}};
const env={VAULT_DB:binding,VAULT_ADMIN_TOKEN:'admin-only-test',VAULT_ACCESS_CODES_TOKEN:'scoped-test',VAULT_HASH_KEY:'test-hash'};
const get=async(path,auth='scoped-test')=>worker.fetch(new Request('https://vault.example'+path,{headers:{Authorization:'Bearer '+auth}}),env);
let r=await get('/v1/admin/fan-geography?period=1h&country=ALL','invalid');
assert.equal(r.status,401);assert.equal(statements.length,0);
r=await get('/v1/admin/fan-geography?period=1h&country=ALL');
assert.equal(r.status,200);
let data=await r.json();
assert.equal(data.totals.events,4);assert.equal(data.totals.visitors,3);
assert.equal(data.totals.sessions,3);assert.equal(data.ledger,null);
assert.deepEqual(data.event_types.map(x=>[x.event_type,x.events]).sort(),[['page_view',2],['track_start',2]]);
assert.deepEqual(data.surfaces.map(x=>[x.surface,x.events]).sort(),[['radio',2],['website',2]]);
assert.equal(data.songs[0].song,'Gravity');assert.equal(data.songs[0].events,2);
assert.deepEqual(data.referrer_hosts,[{host:'example.org',events:2}]);
assert.equal(statements.length,8,'one bounded count plus seven bounded category aggregates');
const plans=[];
function explain(entry){
 return db.prepare('EXPLAIN QUERY PLAN '+entry.sql).all(...entry.args).map(r=>r.detail).join('; ');
}
for(const entry of statements){
 const plan=explain(entry);
 assert.match(plan,/SEARCH fan_events USING (?:COVERING )?INDEX .*occurred_at>\?/,
  'each report query must seek its date range: '+entry.sql+' '+plan);
 plans.push(plan);
}
// This plan demonstrates the regression in the original source SQL, even
// when the approved schema indexes are present.
const legacy=statements.find(x=>x.sql.includes("GROUP BY event_type || ''"));
const oldPlan=explain({...legacy,sql:legacy.sql.replace("GROUP BY event_type || ''","GROUP BY event_type")});
assert.match(oldPlan,/SCAN fan_events USING INDEX idx_fan_events_type/);
statements.length=0;
r=await get('/v1/admin/fan-geography?period=1h&country=ALL&state=Unmatched');
assert.equal(r.status,200);
data=await r.json();
assert.equal(data.totals.events,0);assert.deepEqual(data.states,[]);
assert.equal(data.ledger.has_events,true);assert.equal(data.ledger.last_seen,t-10);
assert.equal(statements.length,2,'empty report must not execute each category or count all history');
assert.match(statements[1].sql,/ORDER BY occurred_at DESC LIMIT 1/);
assert.doesNotMatch(statements[1].sql,/COUNT\(/);
statements.length=0;
r=await get('/v1/admin/fan-visitors?period=1h&country=ALL');
assert.equal(r.status,200);data=await r.json();
assert.equal(data.visitors.length,3);
assert.match(explain(statements[0]),/SEARCH e USING INDEX idx_fan_events_time \(occurred_at>\?\)/);
statements.length=0;
r=await get('/v1/admin/fan-access?period=1h');
assert.equal(r.status,200,await r.clone().text());data=await r.json();
const recent=statements.find(x=>x.sql.includes('GROUP BY anon_id'));
assert.match(explain(recent),/SEARCH fan_events USING INDEX idx_fan_events_time \(occurred_at>\?\)/);
assert.ok(data.recent.every(x=>x.last_activity>=t-3600));
assert.equal(writes,0,'dashboard audit must be read-only');

// Empty / invalid Music session traffic cannot consume the D1 quota. Security
// still checks account policy and current code for correctly signed requests
// (covered by the existing access-music-session test).
statements.length=0;
r=await worker.fetch(new Request('https://vault.example/v1/public/access/music-session',{
 method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'verify',token:''})
}),env);
assert.equal(r.status,403);assert.equal(statements.length,0);

// A quota error on schema probes must not be treated as a missing table,
// triggering a series of schema writes. No D1 rows were accessed in this test.
let repairWrites=0;
const blockedDB={prepare(sql){return {
 async first(){if(sql.includes('FROM playlists'))return {id:'playlist'};throw Error('D1 daily row read limit exceeded')},
 async run(){repairWrites++;return {success:true}}
}},async batch(){repairWrites++;throw Error('should never repair on quota error')}};
r=await worker.fetch(new Request('https://vault.example/health'),{...env,VAULT_DB:blockedDB});
assert.equal(r.status,503);assert.equal(repairWrites,0);

const ui=readFileSync(new URL('../backroom/index.html',import.meta.url),'utf8');
const geo=ui.slice(ui.indexOf('<script id="br-geography-controller">'),ui.indexOf('<script src="./fan-visitor-drilldown.js'));
assert.match(geo,/window\.GE_BACKROOM_SHOW_FAN_STATS=\(\)=>\{/);
assert.match(geo,/getAttribute\('aria-selected'\)==='true'/);
assert.doesNotMatch(geo,/if\(sessionStorage\.getItem\(tokenKey\)\)void refresh\(\);/);
assert.match(ui,/window\.GE_BACKROOM_SHOW_FAN_STATS\?\.\(\)/);
assert.match(ui,/if\(fanDirectoryRequest\)return fanDirectoryRequest/);
console.log('PASS: 100,000 old events; all selected-period reports use time-index seeks, exact current counts and referral privacy, 2 queries on empty report, no background loads, no quota-triggered repair writes.');
