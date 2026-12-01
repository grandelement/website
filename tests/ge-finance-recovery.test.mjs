import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
const source=readFileSync('support/payments/worker.js','utf8');
const worker=new Function(source.replace('export default {','return {'))();
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync('support/payments/schema.sql','utf8'));
class Prepared {
 constructor(query,args=[]){this.query=query;this.args=args;}
 bind(...args){return new Prepared(this.query,args);}
 async first(){return sql.prepare(this.query).get(...this.args)||null;}
 async all(){return {results:sql.prepare(this.query).all(...this.args)};}
 async run(){return {meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}};}
}
const DB={
 prepare:s=>new Prepared(s),
 async batch(stmts){
  sql.exec('BEGIN IMMEDIATE');
  try{const r=[];for(const stmt of stmts)r.push(await stmt.run());sql.exec('COMMIT');return r}
  catch(e){sql.exec('ROLLBACK');throw e}
 }
};
const env={DB,RECOVERY_ENABLED:'true',RESEND_API_KEY:'synthetic-mail',RECOVERY_FROM:'GE Test <test@example.invalid>',RECOVERY_RATE_SECRET:'synthetic-rate-secret',FINANCE_ADMIN_TOKEN:'synthetic-owner',FINANCE_BACKUP_TOKEN:'synthetic-backup',PAYMENTS_ENABLED:'false',DELIVERY_AUDITED:'true',FINANCIAL_RECORDS_AUDITED:'true',AQUA_RECEIVING_VERIFIED:'true',BTCPAY_URL:'https://test.example.invalid',BTCPAY_STORE_ID:'test',BTCPAY_API_KEY:'test',BTCPAY_WEBHOOK_SECRET:'test'};
const oldFetch=globalThis.fetch,mail=[];
globalThis.fetch=async (url,options)=>{
 assert.equal(url,'https://api.resend.com/emails','No real payment or network calls in recovery tests');
 mail.push(JSON.parse(options.body));
 return Response.json({id:'synthetic'});
};
const call=async(path,{method='GET',body,token,origin='https://grandelement.com',ip='192.0.2.1'}={})=>{
 const headers={Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':ip};
 if(token)headers.Authorization='Bearer '+token;
 const r=await worker.fetch(new Request('https://worker.example.invalid'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
 return {status:r.status,data:await r.json()};
};
const addOrder=(email,name)=>{
 const id=randomUUID(),date=new Date().toISOString();
 sql.prepare("INSERT INTO orders(id,created_at,updated_at,status,total_cents,email,items_json,access_hash) VALUES(?,?,?,'paid_unfulfilled',100,?,?,?)").run(id,date,date,email,JSON.stringify([{name,qty:1}]),'synthetic-hash');
 return id;
};
const authenticate=async(email,ip)=>{
 const start=await call('/customer/recover/start',{method:'POST',body:{email},ip});
 assert.equal(start.status,200);
 const code=mail.at(-1).text.match(/\b[a-f0-9]{64}\b/)[0];
 const verified=await call('/customer/recover/verify',{method:'POST',body:{email,code},ip});
 assert.equal(verified.status,200);
 return {code,...verified.data};
};
try{
 const alice=addOrder('Alice@example.invalid','Alice recording'),bob=addOrder('bob@example.invalid','Bob recording');
 assert.equal((await call('/customer/purchases')).status,401);
 assert.equal((await call('/customer/recover/start',{method:'POST',body:{email:'alice@example.invalid'},origin:'https://evil.example.invalid'})).status,403);
 assert.equal((await call('/health')).data.ready,false);
 const first=await authenticate('alice@example.invalid','192.0.2.1');
 assert.equal((await call('/customer/recover/verify',{method:'POST',body:{email:'alice@example.invalid',code:first.code}})).status,401,'one-time code cannot be replayed');
 assert.equal((await call('/customer/recover/verify',{method:'POST',body:{email:'bob@example.invalid',code:first.code}})).status,401,'wrong email cannot claim the code');
 const recovered=await call('/customer/purchases',{token:first.session});
 assert.deepEqual(recovered.data.orders.map(x=>x.id),[alice]);
 assert.equal(recovered.data.orders[0].items[0].name,'Alice recording');
 assert.ok(!JSON.stringify(recovered.data).includes(bob));
 const second=await authenticate('alice@example.invalid','192.0.2.2');
 assert.notEqual(second.session,first.session);
 assert.deepEqual((await call('/customer/purchases',{token:second.session})).data.orders.map(x=>x.id),[alice],'second device recovers same durable order');
 const other=await authenticate('bob@example.invalid','192.0.2.3');
 assert.deepEqual((await call('/customer/purchases',{token:other.session})).data.orders.map(x=>x.id),[bob]);
 await call('/customer/logout',{method:'POST',token:first.session});
 assert.equal((await call('/customer/purchases',{token:first.session})).status,401);
 sql.prepare('UPDATE customer_sessions SET expires_at=? WHERE email=?').run(Date.now()-1,'bob@example.invalid');
 assert.equal((await call('/customer/purchases',{token:other.session})).status,401);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM orders').get().n,2,'logout/expiry cannot delete financial records');
 const proof={archiveId:'ge-finance-20261130T120000Z-abcdef123456.sql.gebackup',sha256:'a'.repeat(64),completedAt:Date.now(),orderCount:2,eventCount:0,restoreVerified:true,remoteReadback:true};
 assert.equal((await call('/internal/backup-proof',{method:'POST',token:'wrong',body:proof})).status,401);
 assert.equal((await call('/internal/backup-proof',{method:'POST',token:env.FINANCE_BACKUP_TOKEN,body:{...proof,completedAt:Date.now()-3600000}})).status,400);
 env.PAYMENTS_ENABLED='true';
 assert.equal((await call('/health')).data.ready,false,'payments cannot start before independent backup proof');
 assert.equal((await call('/checkout',{method:'POST',body:{},token:second.session})).status,503);
 assert.equal((await call('/internal/backup-proof',{method:'POST',token:env.FINANCE_BACKUP_TOKEN,body:proof})).status,200);
 assert.equal((await call('/health')).data.ready,true,'synthetic configured environment and fresh proof only');
 sql.prepare('UPDATE financial_backup_runs SET completed_at=?').run(Date.now()-37*3600000);
 assert.equal((await call('/health')).data.ready,false,'stale backup blocks new payments');
 assert.equal((await call('/customer/purchases',{token:second.session})).status,200,'stale backup does not block purchase recovery');
 assert.equal((await call('/internal/finance',{token:'wrong'})).status,401);
 const finance=await call('/internal/finance',{token:env.FINANCE_ADMIN_TOKEN});
 assert.equal(finance.data.backup.fresh,false);
 assert.equal(finance.data.orderCount,2);
 assert.ok(!JSON.stringify(finance.data).includes('@example.invalid'));
 sql.prepare("INSERT INTO order_customer_details VALUES (?,?,?)").run(alice,'Alice Smith','Alice S.');
 const own=env.FINANCE_ADMIN_TOKEN;
 const named=await call('/internal/finance?view=orders&q=Alice%20S.',{token:own});
 assert.equal(named.status,200);assert.equal(named.data.orderViewVersion,2);
 assert.equal(named.data.matchCount,1);assert.equal(named.data.settledCents,100);
 assert.equal(named.data.orders[0].id,alice);assert.equal(named.data.orders[0].customer_name,'Alice Smith');
 assert.doesNotMatch(JSON.stringify(named.data),/access_hash|synthetic-hash|Bob recording/);
 const all=await call('/internal/finance?view=orders',{token:own});
 assert.equal(all.data.matchCount,2);assert.equal(all.data.settledCents,200);
 assert.equal((await call('/internal/finance?view=orders',{token:second.session})).status,401);
 const future=new Date(Date.now()+86400000).toISOString();
 assert.equal((await call('/internal/finance?view=orders&from='+encodeURIComponent(future),{token:own})).data.matchCount,0);
 assert.equal((await call('/internal/finance?view=orders&status=pending',{token:own})).data.matchCount,0);
 assert.equal((await call('/internal/finance?view=orders&from=invalid',{token:own})).status,400);
 assert.equal((await call('/internal/finance?view=orders&before=invalid',{token:own})).status,400);
 assert.equal((await call('/internal/finance?view=orders&q='+encodeURIComponent("%' OR 1=1 --"),{token:own})).data.matchCount,0);
 for(let i=0;i<53;i++)addOrder('paging@example.invalid','Page record');
 const page=await call('/internal/finance?view=orders&q=paging',{token:own});
 assert.equal(page.data.orders.length,50);assert.equal(page.data.matchCount,53);assert.ok(page.data.nextCursor);
 const next=await call('/internal/finance?view=orders&q=paging&before='+encodeURIComponent(page.data.nextCursor),{token:own});
 assert.equal(next.data.orders.length,3);assert.equal(next.data.nextCursor,null);
 assert.equal(new Set([...page.data.orders,...next.data.orders].map(o=>o.id)).size,53);
 // Mixed orders, repeat buyers and unpaid purchases: no double counting or current-price lookup.
 const addItems=(email,items,status='fulfilled',date=new Date().toISOString())=>{
  const id=randomUUID();
  sql.prepare("INSERT INTO orders(id,created_at,updated_at,status,total_cents,email,items_json,access_hash) VALUES(?,?,?,?,?,?,?,?)").run(id,date,date,status,items.reduce((sum,i)=>sum+(i.totalCents||0),0),email,JSON.stringify(items),'synthetic-hash');
  return id;
 };
 const sticker={id:'sticker-sun',name:'Blue Sun Sticker',qty:3,totalCents:600},radio={id:'radio-monthly',name:'Radio membership',qty:1,totalCents:600};
 addItems('Buyer@example.invalid',[sticker,radio]);
 addItems('buyer@example.invalid',[{...sticker,qty:2,totalCents:400}]);
 addItems('other@example.invalid',[{...sticker,qty:1,totalCents:200}]);
 addItems('unpaid@example.invalid',[{...sticker,qty:9,totalCents:1800}],'awaiting_payment');
 addItems('radio2@example.invalid',[{...radio,id:'radio-forever'}]);
 const stickers=await call('/internal/finance?view=orders&category=stickers',{token:own});
 assert.equal(stickers.status,200);assert.equal(stickers.data.matchCount,4);
 assert.deepEqual(stickers.data.productTotals,{buyers:2,paidOrders:3,units:6,salesCents:1200});
 assert.equal(stickers.data.settledCents,1800,'whole-order value includes radio in mixed order');
 assert.equal(stickers.data.products.length,1);assert.equal(stickers.data.products[0].id,'sticker-sun');
 assert.equal(stickers.data.products[0].units,6);
 const paidStickers=await call('/internal/finance?view=orders&category=gear&product=sticker-sun&status=paid',{token:own});
 assert.equal(paidStickers.data.matchCount,3);assert.equal(paidStickers.data.productTotals.buyers,2);
 const radios=await call('/internal/finance?view=orders&category=radio',{token:own});
 assert.deepEqual(radios.data.productTotals,{buyers:2,paidOrders:2,units:2,salesCents:1200});
 assert.equal(radios.data.products.length,2,'legacy one-time and monthly radio are distinct product IDs');
 const pending=await call('/internal/finance?view=orders&category=stickers&status=pending',{token:own});
 assert.equal(pending.data.matchCount,1);assert.deepEqual(pending.data.productTotals,{buyers:0,paidOrders:0,units:0,salesCents:0});
 assert.equal((await call('/internal/finance?view=orders&category=invalid',{token:own})).status,400);
 assert.equal((await call('/internal/finance?view=orders&product='+encodeURIComponent("' OR 1=1 --"),{token:own})).data.matchCount,0);
 addItems('old@example.invalid',[{id:'sticker-ge',name:'GE Logo Sticker',qty:1}]);
 const old=await call('/internal/finance?view=orders&product=sticker-ge',{token:own});
 assert.equal(old.data.productTotals.salesCents,null,'never fabricate missing historical price');
 for(let i=0;i<53;i++)addItems('many@example.invalid',[{id:'hat-blue',name:'Blue GE Hat',qty:1,totalCents:3300}]);
 const hats=await call('/internal/finance?view=orders&category=hats',{token:own});
 assert.equal(hats.data.orders.length,50);assert.equal(hats.data.productTotals.units,53);assert.equal(hats.data.productTotals.buyers,1);
 assert.equal(mail.length,3,'no live email delivery');
 console.log('PASS: independent cross-device order recovery, authorization isolation, one-time codes, sign-out/expiry, no ledger deletion, backup proof authentication and stale-backup payment gate.');
}finally{globalThis.fetch=oldFetch;sql.close();}
