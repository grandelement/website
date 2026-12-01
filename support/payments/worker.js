/**
 * Grand Element self-hosted BTCPay checkout API.
 * REQUIRED: D1, secret-bound BTCPAY_API_KEY / BTCPAY_WEBHOOK_SECRET, verified BTCPAY_URL / BTCPAY_STORE_ID.
 * No custodial funds, seed phrases, xpub, personal identity, or wallet private keys belong in code.
 * Deployment is fail-closed. This file does NOT enable commerce without operator configuration.
 */
const SKUS={"album-fire":{"kind":"album","name":"Fire · Complete Album","priceCents":1100,"albumId":"album-fire"},"album-fire-track-1":{"kind":"track","name":"Fire — Alignment","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_01_Alignment.mp3"},"album-fire-track-2":{"kind":"track","name":"Fire — The Fire","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_02_The Fire.mp3"},"album-fire-track-3":{"kind":"track","name":"Fire — Remember","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_03_Remember.mp3"},"album-fire-track-4":{"kind":"track","name":"Fire — Spark","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_04_Spark.mp3"},"album-fire-track-5":{"kind":"track","name":"Fire — Arrival","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_05_Arrival.mp3"},"album-fire-track-6":{"kind":"track","name":"Fire — Smoke","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_06_Smoke.mp3"},"album-fire-track-7":{"kind":"track","name":"Fire — Wildfire","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_07_Wildfire.mp3"},"album-fire-track-8":{"kind":"track","name":"Fire — Transformation","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_08_Transformation.mp3"},"album-fire-track-9":{"kind":"track","name":"Fire — Grounding","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_09_Grounding.mp3"},"album-fire-track-10":{"kind":"track","name":"Fire — Releasure","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_10_Releasure.mp3"},"album-fire-track-11":{"kind":"track","name":"Fire — The Source","priceCents":150,"albumId":"album-fire","sourceFile":"Fire_11_The Source.mp3"},"album-spirit":{"kind":"album","name":"Spirit · Complete Album","priceCents":400,"albumId":"album-spirit"},"album-spirit-track-1":{"kind":"track","name":"Spirit — Magic","priceCents":150,"albumId":"album-spirit","sourceFile":"Spirit_01_Magic.mp3"},"album-spirit-track-2":{"kind":"track","name":"Spirit — Awakenings","priceCents":150,"albumId":"album-spirit","sourceFile":"Spirit_02_Awakenings.mp3"},"album-spirit-track-3":{"kind":"track","name":"Spirit — Illuminate","priceCents":150,"albumId":"album-spirit","sourceFile":"Spirit_03_Illuminate.mp3"},"album-spirit-track-5":{"kind":"track","name":"Spirit — Ying Yang Universe","priceCents":150,"albumId":"album-spirit","sourceFile":"Spirit_05_Ying Yang Universe.mp3"},"album-soul":{"kind":"album","name":"Soul · Complete Album","priceCents":1000,"albumId":"album-soul"},"album-soul-track-1":{"kind":"track","name":"Soul — Sunbeam","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_01_Sunbeam.mp3"},"album-soul-track-2":{"kind":"track","name":"Soul — Halo","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_02_Halo.mp3"},"album-soul-track-3":{"kind":"track","name":"Soul — Lovelorn","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_03_Lovelorn.mp3"},"album-soul-track-4":{"kind":"track","name":"Soul — Intuition","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_04_Intuition.mp3"},"album-soul-track-5":{"kind":"track","name":"Soul — Family Tree","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_05_Family Tree.mp3"},"album-soul-track-6":{"kind":"track","name":"Soul — Flame of Creation","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_06_Flame of Creation.mp3"},"album-soul-track-7":{"kind":"track","name":"Soul — Dogs Day","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_07_Dogs Day.mp3"},"album-soul-track-8":{"kind":"track","name":"Soul — Emerald Green","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_08_Emerald Green.mp3"},"album-soul-track-9":{"kind":"track","name":"Soul — Moon Horizon","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_09_Moon Horizon.mp3"},"album-soul-track-10":{"kind":"track","name":"Soul — Be Here Now","priceCents":150,"albumId":"album-soul","sourceFile":"Soul_10_Be Here Now.mp3"},"album-love":{"kind":"album","name":"Love · Complete Album","priceCents":700,"albumId":"album-love"},"album-love-track-1":{"kind":"track","name":"Love — I=Energy","priceCents":150,"albumId":"album-love","sourceFile":"Love_01_I=Energy.mp3"},"album-love-track-2":{"kind":"track","name":"Love — Be Yourself","priceCents":150,"albumId":"album-love","sourceFile":"Love_02_Be Yourself.mp3"},"album-love-track-3":{"kind":"track","name":"Love — The Delivery","priceCents":150,"albumId":"album-love","sourceFile":"Love_03_The Delivery.mp3"},"album-love-track-5":{"kind":"track","name":"Love — Free","priceCents":150,"albumId":"album-love","sourceFile":"Love_05_Free.mp3"},"album-love-track-6":{"kind":"track","name":"Love — Be Free","priceCents":150,"albumId":"album-love","sourceFile":"Love_06_Be Free.mp3"},"album-love-track-7":{"kind":"track","name":"Love — Entrance","priceCents":150,"albumId":"album-love","sourceFile":"Love_07_Entrance.mp3"},"album-love-track-8":{"kind":"track","name":"Love — RevelAtions","priceCents":150,"albumId":"album-love","sourceFile":"Love_08_RevelAtions.mp3"},"album-intergy":{"kind":"album","name":"Intergy · Complete Album","priceCents":1000,"albumId":"album-intergy"},"album-intergy-track-2":{"kind":"track","name":"Intergy — Intergy","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_02_Intergy.mp3"},"album-intergy-track-3":{"kind":"track","name":"Intergy — Amuse","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_03_Amuse.mp3"},"album-intergy-track-4":{"kind":"track","name":"Intergy — Heartful","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_04_Heartful.mp3"},"album-intergy-track-5":{"kind":"track","name":"Intergy — Teleportation","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_05_Teleportation.mp3"},"album-intergy-track-6":{"kind":"track","name":"Intergy — You Cant Change Me","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_06_You Cant Change Me.mp3"},"album-intergy-track-7":{"kind":"track","name":"Intergy — Selfishteem","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_07_Selfishteem.mp3"},"album-intergy-track-8":{"kind":"track","name":"Intergy — Rebirth","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_08_Rebirth.mp3"},"album-intergy-track-9":{"kind":"track","name":"Intergy — Creature","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_09_Creature.mp3"},"album-intergy-track-10":{"kind":"track","name":"Intergy — Prelude","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_10_Prelude.mp3"},"album-intergy-track-11":{"kind":"track","name":"Intergy — Music Box","priceCents":150,"albumId":"album-intergy","sourceFile":"Intergy_11_Music Box.mp3"},"album-sessions-ii":{"kind":"album","name":"Sessions II · Complete Album","priceCents":600,"albumId":"album-sessions-ii"},"album-sessions-ii-track-1":{"kind":"track","name":"Sessions II — Freedom","priceCents":150,"albumId":"album-sessions-ii","sourceFile":"Sessions II_01_Freedom.mp3"},"album-sessions-ii-track-3":{"kind":"track","name":"Sessions II — Silver Dollar","priceCents":150,"albumId":"album-sessions-ii","sourceFile":"Sessions II_03_Silver Dollar.mp3"},"album-sessions-ii-track-4":{"kind":"track","name":"Sessions II — Be Yourself","priceCents":150,"albumId":"album-sessions-ii","sourceFile":"Sessions II_04_Be Yourself (III).mp3"},"album-sessions-ii-track-5":{"kind":"track","name":"Sessions II — Soul Being","priceCents":150,"albumId":"album-sessions-ii","sourceFile":"Sessions II_05_Soul Being.mp3"},"album-sessions-ii-track-6":{"kind":"track","name":"Sessions II — Awake","priceCents":150,"albumId":"album-sessions-ii","sourceFile":"Sessions II_06_Awake.mp3"},"album-sessions-ii-track-7":{"kind":"track","name":"Sessions II — You Cant Change Me","priceCents":150,"albumId":"album-sessions-ii","sourceFile":"Sessions II_07_You Cant Change Me (II).mp3"},"album-sessions-i":{"kind":"album","name":"Sessions I · Complete Album","priceCents":800,"albumId":"album-sessions-i"},"album-sessions-i-track-1":{"kind":"track","name":"Sessions I — I=Energy","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_01_I=Energy (I).mp3"},"album-sessions-i-track-2":{"kind":"track","name":"Sessions I — Autonomy","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_02_Autonomy.mp3"},"album-sessions-i-track-3":{"kind":"track","name":"Sessions I — Redline","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_03_Redline.mp3"},"album-sessions-i-track-4":{"kind":"track","name":"Sessions I — Transport","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_04_Transport (III).mp3"},"album-sessions-i-track-5":{"kind":"track","name":"Sessions I — SunDay","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_05_SunDay.mp3"},"album-sessions-i-track-6":{"kind":"track","name":"Sessions I — Soul","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_06_Soul.mp3"},"album-sessions-i-track-7":{"kind":"track","name":"Sessions I — Grace","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_07_Grace.mp3"},"album-sessions-i-track-8":{"kind":"track","name":"Sessions I — Resurection","priceCents":150,"albumId":"album-sessions-i","sourceFile":"Sessions I_08_Resurection.mp3"},"album-live":{"kind":"album","name":"Live! · Complete Album","priceCents":900,"albumId":"album-live"},"album-live-track-2":{"kind":"track","name":"Live! — Intro - Prelude","priceCents":150,"albumId":"album-live","sourceFile":"Live_02_Intro - Prelude.mp3"},"album-live-track-4":{"kind":"track","name":"Live! — The Last Song","priceCents":150,"albumId":"album-live","sourceFile":"Live_04_The Last Song.mp3"},"album-live-track-6":{"kind":"track","name":"Live! — The Movement","priceCents":150,"albumId":"album-live","sourceFile":"Live_06_The Movement.mp3"},"album-live-track-8":{"kind":"track","name":"Live! — Autonomy","priceCents":150,"albumId":"album-live","sourceFile":"Live_08_Autonomy.mp3"},"album-live-track-9":{"kind":"track","name":"Live! — Be Yourself","priceCents":150,"albumId":"album-live","sourceFile":"Live_09_Be Yourself.mp3"},"album-live-track-10":{"kind":"track","name":"Live! — Running Man","priceCents":150,"albumId":"album-live","sourceFile":"Live_10_Running Man.mp3"},"album-live-track-11":{"kind":"track","name":"Live! — Automagic","priceCents":150,"albumId":"album-live","sourceFile":"Live_11_Automagic.mp3"},"album-live-track-12":{"kind":"track","name":"Live! — Darkroom","priceCents":150,"albumId":"album-live","sourceFile":"Live_12_Darkroom.mp3"},"album-live-track-13":{"kind":"track","name":"Live! — You Cant Change Me","priceCents":150,"albumId":"album-live","sourceFile":"Live_13_You Cant Change Me.mp3"},"album-trio":{"kind":"album","name":"Trio · Complete Album","priceCents":500,"albumId":"album-trio"},"album-trio-track-2":{"kind":"track","name":"Trio — Prelude","priceCents":150,"albumId":"album-trio","sourceFile":"Trio_02_Prelude (II).wav"},"album-trio-track-7":{"kind":"track","name":"Trio — CrystalBall","priceCents":150,"albumId":"album-trio","sourceFile":"Trio_07_CrystalBall(II).mp3"},"album-trio-track-8":{"kind":"track","name":"Trio — Running Man","priceCents":150,"albumId":"album-trio","sourceFile":"Trio_08_Running Man (II).mp3"},"album-trio-track-9":{"kind":"track","name":"Trio — Automagic","priceCents":150,"albumId":"album-trio","sourceFile":"Trio_09_Automagic(II).mp3"},"album-trio-track-18":{"kind":"track","name":"Trio — Teleportation","priceCents":150,"albumId":"album-trio","sourceFile":"Trio_18_Teleportation.mp3"},"album-singles":{"kind":"album","name":"Singles · Complete Album","priceCents":500,"albumId":"album-singles"},"album-singles-track-1":{"kind":"track","name":"Singles — The Journey","priceCents":150,"albumId":"album-singles","sourceFile":"Singles_01_The Journey.mp3"},"album-singles-track-2":{"kind":"track","name":"Singles — Crystal Ball","priceCents":150,"albumId":"album-singles","sourceFile":"Singles_Crystal Ball.mp3"},"album-singles-track-3":{"kind":"track","name":"Singles — I=Energy","priceCents":150,"albumId":"album-singles","sourceFile":"Singles_I=Energy.mp3"},"album-singles-track-4":{"kind":"track","name":"Singles — Meaning of Love","priceCents":150,"albumId":"album-singles","sourceFile":"Singles_Meaning of Love.mp3"},"album-singles-track-5":{"kind":"track","name":"Singles — Twisted (4hero Cover)","priceCents":150,"albumId":"album-singles","sourceFile":"Singles_Twisted (4hero Cover).mp3"},"tee-white":{"kind":"merch","name":"White GE T-Shirt","priceCents":3300},"tee-black":{"kind":"merch","name":"Black GE T-Shirt","priceCents":3300},"hat-blue":{"kind":"merch","name":"Blue GE Trucker Hat","priceCents":3300},"hat-black":{"kind":"merch","name":"Black GE Trucker Hat","priceCents":3300},"radio-forever":{"kind":"radio","name":"GE Radio · One-Time Access","priceCents":600}};
const CATALOG_VERSION=2;
const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const ALLOWED_ORIGINS=new Set(["https://grandelement.com","https://www.grandelement.com"]);
function cors(origin) {return ALLOWED_ORIGINS.has(origin)?{"access-control-allow-origin":origin,"vary":"Origin","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"Content-Type, X-Order-Token, Authorization","access-control-max-age":"600"}:{"vary":"Origin"}}
function reply(data,status=200,origin=""){return new Response(JSON.stringify(data),{status,headers:{...JSON_HEADERS,...cors(origin)}})}
function requestAllowed(req){const o=req.headers.get("Origin");return o&&ALLOWED_ORIGINS.has(o)}
function enabled(env){return recoveryReady(env)&&env.PAYMENTS_ENABLED==="true"&&env.DELIVERY_AUDITED==="true"&&env.FINANCIAL_RECORDS_AUDITED==="true"&&env.AQUA_RECEIVING_VERIFIED==="true"&&!!(env.DB&&env.BTCPAY_URL&&env.BTCPAY_STORE_ID&&env.BTCPAY_API_KEY&&env.BTCPAY_WEBHOOK_SECRET)}
function paidMethods(){return ["Bitcoin (on-chain)","Lightning (via the configured BTCPay store)"]}
function sanitizeItems(items,env){
 if(!Array.isArray(items)||!items.length||items.length>30)throw new Error("Choose between 1 and 30 products.");
 const used=new Set(),found=[],albums=new Set(),tracks=new Set();let totalCents=0;
 for(const x of items){
  if(!x||typeof x.id!=="string"||typeof x.qty!=="number"||!Number.isInteger(x.qty)||x.qty<1||x.qty>9||used.has(x.id+"|"+(x.fit||"")+"|"+(x.size||"")))throw new Error("Invalid item or quantity.");
  const p=SKUS[x.id];if(!p)throw new Error("Unknown or unavailable item.");
  const fit=typeof x.fit==="string"?x.fit:"",size=typeof x.size==="string"?x.size:"";
  if(fit.length>48||size.length>8)throw new Error("Invalid size/fit.");
  if(p.kind==="merch"){
   if(env.MERCH_CHECKOUT_READY!=="true")throw new Error("Merchandise payments are not yet enabled: shipping, tax and supplier fulfillment must be configured.");
   if(!["tee-white","tee-black","hat-blue","hat-black"].includes(x.id))throw new Error("Product not available.");
   if(x.id.startsWith("tee-")&&(!["XS","S","M","L","XL","2XL","3XL"].includes(size)||!["Unisex / Men's","Women's"].includes(fit)))throw new Error("Select a valid T-shirt fit and size.");
   if(x.id.startsWith("hat-")&&fit!=="Adjustable · One Size")throw new Error("Select a valid hat size.");
  } else {
   if(fit||size)throw new Error("Unexpected options on music or radio.");
   if(x.qty!==1)throw new Error("Music and radio purchases may appear only once per order.");
   if(p.kind==="radio"&&env.RADIO_ACCESS_READY!=="true")throw new Error("Radio activation is not yet connected.");
   if(["album","track"].includes(p.kind)&&env.DIGITAL_DELIVERY_READY!=="true")throw new Error("Paid music delivery is not yet connected.");
   if(x.id==="album-singles-track-5"&&env.COVER_LICENSE_VERIFIED!=="true")throw new Error("This recording requires rights review before sale.");
  }
  if(p.kind==="album")albums.add(p.albumId);if(p.kind==="track")tracks.add(p.albumId);
  used.add(x.id+"|"+fit+"|"+size);
  const cents=p.priceCents*x.qty;totalCents+=cents;
  found.push({id:x.id,name:p.name,qty:x.qty,fit,size,unitCents:p.priceCents,totalCents:cents});
 }
 if([...albums].some(x=>tracks.has(x)))throw new Error("Do not buy the same album and tracks from it in one order.");
 if(totalCents<100||totalCents>250000)throw new Error("Order amount out of range.");
 return {items:found,totalCents};
}
function secureToken(){const bytes=crypto.getRandomValues(new Uint8Array(32));return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("")}
async function digest(s){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")}
function checkInvoiceUrl(str,env){const actual=new URL(str),expected=new URL(env.BTCPAY_URL);if(expected.protocol!=="https:"||actual.protocol!=="https:"||actual.origin!==expected.origin||!actual.pathname.startsWith("/i/"))throw new Error("Unexpected payment URL from payment provider");return actual.href}
// Append-only journal entries are written in the same D1 batch as order changes.
function journal(db,id,orderId,kind,invoiceId,data,at=new Date().toISOString()){
 return db.prepare("INSERT OR IGNORE INTO financial_events (event_id,order_id,event_type,invoice_id,observed_at,data_json) VALUES (?,?,?,?,?,?)")
  .bind(id,orderId,kind,invoiceId||null,at,JSON.stringify(data));
}
async function createOrder(req,env,origin){
 if(!await paymentReady(env))return reply({error:"Payments are not active. Complete BTCPay, wallet and delivery setup before accepting orders."},503,origin);
 const len=Number(req.headers.get("content-length")||0);if(len>12000)return reply({error:"Order too large"},413,origin);
 let input;try{input=await req.json()}catch{return reply({error:"Invalid JSON"},400,origin)}
 let items,totalCents;try{({items,totalCents}=sanitizeItems(input.items,env))}catch(e){return reply({error:e.message},400,origin)}
 const customer=await customerSession(req,env);
 if(!customer)return reply({error:"Verify your receipt email before paying."},401,origin);
 const email=normalizeEmail(input.email);
 if(email!==customer.email)return reply({error:"Checkout email must match your verified account."},403,origin);
 if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))return reply({error:"A valid receipt email is required."},400,origin);
 if(items.some(x=>SKUS[x.id].kind==="merch"))return reply({error:"Merchandise checkout must calculate address-based shipping and taxes before it can accept payment."},503,origin);
 // The client must preserve this attempt ID and random bearer token across retries.
 // A retry never creates a second invoice for the same attempt, including an uncertain response.
 const id=String(input.requestId||""),token=String(input.accessToken||"");
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||!/^[a-f0-9]{64}$/i.test(token))
   return reply({error:"Missing secure checkout attempt. Refresh the store before trying again."},400,origin);
 const tokenHash=await digest(token),now=new Date().toISOString(),money=(totalCents/100).toFixed(2),itemsJson=JSON.stringify(items);
 const db=env.DB;
 const customerName=typeof input.customerName==="string"?input.customerName.trim().replace(/\s+/g," ").slice(0,100):"";
 const customerLabel=financeCustomerLabel(customerName);
 const inserted=await db.batch([
   db.prepare("INSERT OR IGNORE INTO orders (id,created_at,updated_at,status,currency,total_cents,email,items_json,access_hash) VALUES (?,?,?,'initializing','USD',?,?,?,?)").bind(id,now,now,totalCents,email,itemsJson,tokenHash),
   db.prepare("INSERT OR IGNORE INTO financial_events (event_id,order_id,event_type,invoice_id,observed_at,data_json) SELECT ?,id,'order_created',NULL,?,? FROM orders WHERE id=? AND access_hash=?").bind(id+":created",now,JSON.stringify({currency:"USD",totalCents}),id,tokenHash),
   db.prepare("INSERT OR IGNORE INTO order_customer_details (order_id,customer_name,customer_label) SELECT id,?,? FROM orders WHERE id=? AND access_hash=? AND email=?").bind(customerName,customerLabel,id,tokenHash,email)
 ]);
 if(!inserted[0]?.meta?.changes){
   const existing=await db.prepare("SELECT id,status,total_cents,email,items_json,access_hash,invoice_id,checkout_url FROM orders WHERE id=?").bind(id).first();
   if(!existing||!signatureEqual(existing.access_hash,tokenHash)||existing.email!==email||existing.items_json!==itemsJson||existing.total_cents!==totalCents)
     return reply({error:"Checkout attempt does not match the recorded order."},409,origin);
   if(existing.checkout_url&&["awaiting_payment","processing"].includes(existing.status))
     return reply({orderId:id,accessToken:token,checkoutUrl:checkInvoiceUrl(existing.checkout_url,env),paymentMethods:paidMethods(),totalCents},200,origin);
   return reply({error:"This order already exists with status "+existing.status+". Check your order before retrying; no new invoice was created.",orderId:id},409,origin);
 }
 try{
  const target=new URL(env.BTCPAY_URL);if(target.protocol!=="https:")throw new Error("BTCPay URL must use HTTPS");
  const api=new URL("/api/v1/stores/"+encodeURIComponent(env.BTCPAY_STORE_ID)+"/invoices",target);
  const response=await fetch(api.toString(),{method:"POST",headers:{"Authorization":"token "+env.BTCPAY_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({amount:money,currency:"USD",metadata:{orderId:id}}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error("BTCPay API returned "+response.status);
  const invoice=await response.json();
  if(!invoice.id||!invoice.checkoutLink)throw new Error("Missing provider invoice fields");
  const checkoutUrl=checkInvoiceUrl(invoice.checkoutLink,env);
  const recordedAt=new Date().toISOString();
  await db.batch([
   db.prepare("UPDATE orders SET status=CASE WHEN status='initializing' THEN 'awaiting_payment' ELSE status END,invoice_id=?,checkout_url=?,updated_at=? WHERE id=? AND (invoice_id IS NULL OR invoice_id=?)").bind(String(invoice.id),checkoutUrl,recordedAt,id,String(invoice.id)),
   journal(db,id+":invoice",id,"invoice_created",String(invoice.id),{currency:"USD",totalCents},recordedAt)
  ]);
  return reply({orderId:id,accessToken:token,checkoutUrl,paymentMethods:paidMethods(),totalCents},201,origin);
 }catch(e){
  // A timeout can occur after the provider created an invoice. Do not mark the
  // order as failed or create another invoice until it has been reconciled.
  await journal(db,id+":invoice-uncertain",id,"invoice_setup_uncertain",null,{requiresReconciliation:true}).run();
  return reply({error:"Could not confirm invoice creation. This attempt is preserved for reconciliation; do not make a second payment.",orderId:id},502,origin);
 }
}
function signatureEqual(a,b){if(a.length!==b.length)return false;let bad=0;for(let i=0;i<a.length;i++)bad|=a.charCodeAt(i)^b.charCodeAt(i);return bad===0}
async function verifyWebhook(raw,sig,secret){
 if(!/^sha256=[a-f0-9]{64}$/.test(sig||""))return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const bytes=await crypto.subtle.sign("HMAC",key,raw);const hex=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
 return signatureEqual(sig,"sha256="+hex);
}
async function fetchProviderInvoice(id,env){
 const url=new URL("/api/v1/stores/"+encodeURIComponent(env.BTCPAY_STORE_ID)+"/invoices/"+encodeURIComponent(id),env.BTCPAY_URL);
 const r=await fetch(url.toString(),{headers:{"Authorization":"token "+env.BTCPAY_API_KEY},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error("Provider invoice lookup failed");return r.json();
}
async function webhook(req,env){
 if(!env.DB||!env.BTCPAY_WEBHOOK_SECRET||!env.BTCPAY_STORE_ID||!env.BTCPAY_URL||!env.BTCPAY_API_KEY)return reply({error:"Unconfigured"},503);
 if(Number(req.headers.get("content-length")||0)>20000)return reply({error:"Too large"},413);
 const bytes=await req.arrayBuffer();
 if(bytes.byteLength>20000)return reply({error:"Too large"},413);
 if(!await verifyWebhook(bytes,req.headers.get("BTCPay-Sig"),env.BTCPAY_WEBHOOK_SECRET))return reply({error:"Invalid webhook signature"},401);
 let event;try{event=JSON.parse(new TextDecoder().decode(bytes))}catch{return reply({error:"Malformed payload"},400)}
 if(!event.invoiceId||event.storeId!==env.BTCPAY_STORE_ID)return reply({error:"Invalid invoice/store"},400);
 const db=env.DB;
 const invoice=await fetchProviderInvoice(String(event.invoiceId),env);
 if(String(invoice.id)!==String(event.invoiceId)||String(invoice.storeId)!==String(env.BTCPAY_STORE_ID))return reply({error:"Invoice mismatch"},409);
 let row=await db.prepare("SELECT id,status,total_cents,invoice_id FROM orders WHERE invoice_id=?").bind(String(event.invoiceId)).first();
 // Recover a provider invoice created just before a network interruption by
 // linking the verified provider metadata to the existing initializing order.
 if(!row&&typeof invoice.metadata?.orderId==="string"){
   row=await db.prepare("SELECT id,status,total_cents,invoice_id FROM orders WHERE id=? AND invoice_id IS NULL").bind(invoice.metadata.orderId).first();
 }
 if(!row)return reply({error:"Unknown invoice"},404);
 if(invoice.metadata?.orderId!==row.id||Math.round(Number(invoice.amount)*100)!==row.total_cents||invoice.currency!=="USD")return reply({error:"Invoice amount or order mismatch"},409);
 const current=String(invoice.status);
 const status=current==="Settled"?"paid_unfulfilled":current==="Expired"?"expired":current==="Invalid"?"invalid":current==="Processing"?"processing":current==="New"?"awaiting_payment":null;
 if(!status)return reply({error:"Unrecognized provider invoice status; reconcile before delivery."},409);
 const observedAt=new Date().toISOString(),eventDigest=await digest(new TextDecoder().decode(bytes));
 const checkoutUrl=invoice.checkoutLink?checkInvoiceUrl(invoice.checkoutLink,env):null;
 await db.batch([
   journal(db,row.id+":provider:"+eventDigest+":"+current,row.id,"provider_invoice_verified",String(invoice.id),{providerStatus:current,currency:invoice.currency,totalCents:row.total_cents,webhookDigest:eventDigest},observedAt),
   db.prepare("UPDATE orders SET invoice_id=COALESCE(invoice_id,?),checkout_url=COALESCE(checkout_url,?),status=CASE WHEN status IN ('paid_unfulfilled','fulfilled') THEN status ELSE ? END,updated_at=? WHERE id=? AND (invoice_id IS NULL OR invoice_id=?)").bind(String(invoice.id),checkoutUrl,status,observedAt,row.id,String(invoice.id))
 ]);
 // A Settled invoice is paid_unfulfilled, never fulfilled by a webhook alone.
 return reply({ok:true});
}
async function orderStatus(req,env,origin,url){
 if(!env.DB)return reply({error:"Not configured"},503,origin);
 const id=url.searchParams.get("id"),token=req.headers.get("x-order-token");
 if(!id||!token||!/^[0-9a-f-]{36}$/i.test(id)||!/^[0-9a-f]{64}$/i.test(token))return reply({error:"Missing order access"},401,origin);
 const row=await env.DB.prepare("SELECT id,status,total_cents,access_hash FROM orders WHERE id=?").bind(id).first();
 if(!row||!signatureEqual(row.access_hash,await digest(token)))return reply({error:"Order not found"},404,origin);
 return reply({orderId:row.id,status:row.status,totalCents:row.total_cents},200,origin);
}
// Email-verified customer recovery is independent of payment and device storage.
function normalizeEmail(value){return typeof value==="string"?value.trim().toLowerCase():"";}
function validEmail(value){return value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);}
function recoveryReady(env){return env.RECOVERY_ENABLED==="true"&&!!(env.DB&&env.RESEND_API_KEY&&env.RECOVERY_FROM&&env.RECOVERY_RATE_SECRET);}
async function rateKey(env,value){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.RECOVERY_RATE_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const bytes=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
async function allowRecovery(db,key,max,seconds){
 const now=Math.floor(Date.now()/1000),bucket=Math.floor(now/seconds)*seconds;
 const hit=await db.prepare("INSERT INTO recovery_rate (rate_key,bucket,hits) VALUES (?,?,1) ON CONFLICT(rate_key,bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits").bind(key,bucket,max).first();
 return !!hit;
}
async function boundedJSON(req,max=3000){
 const raw=await req.text();if(raw.length>max)throw Error("Request too large");return JSON.parse(raw);
}
async function startRecovery(req,env,origin){
 if(!recoveryReady(env))return reply({error:"Purchase recovery is not connected."},503,origin);
 let body;try{body=await boundedJSON(req)}catch{return reply({error:"Invalid request."},400,origin)}
 const email=normalizeEmail(body?.email);
 if(!validEmail(email))return reply({error:"Enter a valid email address."},400,origin);
 const db=env.DB,ip=req.headers.get("CF-Connecting-IP")||"unknown",now=Date.now();
 if(!await allowRecovery(db,await rateKey(env,"mail-ip:"+ip),10,3600)||
    !await allowRecovery(db,await rateKey(env,"mail-global"),120,3600)||
    !await allowRecovery(db,await rateKey(env,"mail:"+email),3,3600))
   return reply({error:"Too many recovery requests. Try again later."},429,origin);
 const code=secureToken(),hash=await digest(code);
 await db.prepare("INSERT INTO customer_recovery (code_hash,email,expires_at,used_at) VALUES (?,?,?,NULL)").bind(hash,email,now+15*60*1000).run();
 try{
   const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({from:env.RECOVERY_FROM,to:[email],subject:"GE Studios purchase recovery",text:"Your one-time Grand Element verification code:\n\n"+code+"\n\nOpen https://grandelement.com/support/ and select MY PURCHASES. Paste this code within 15 minutes. Do not share it. If you did not request it, ignore this message."}),signal:AbortSignal.timeout(15000)});
   if(!sent.ok)throw Error("Email delivery unavailable");
   return reply({ok:true,message:"Check your email for the one-time verification code."},200,origin);
 }catch(_e){await db.prepare("DELETE FROM customer_recovery WHERE code_hash=? AND used_at IS NULL").bind(hash).run();return reply({error:"Verification email could not be sent. Try again later."},503,origin);}
}
async function finishRecovery(req,env,origin){
 if(!recoveryReady(env))return reply({error:"Purchase recovery is not connected."},503,origin);
 let body;try{body=await boundedJSON(req)}catch{return reply({error:"Invalid request."},400,origin)}
 const email=normalizeEmail(body?.email),code=String(body?.code||"").trim().toLowerCase(),now=Date.now(),db=env.DB;
 if(!validEmail(email)||!/^[a-f0-9]{64}$/.test(code))return reply({error:"Invalid or expired verification code."},401,origin);
 if(!await allowRecovery(db,await rateKey(env,"verify-ip:"+(req.headers.get("CF-Connecting-IP")||"unknown")),30,900))return reply({error:"Try again later."},429,origin);
 const codeHash=await digest(code),session=secureToken(),sessionHash=await digest(session);
 // Consume once and create the session atomically.
 const result=await db.batch([
   db.prepare("INSERT INTO customer_sessions (session_hash,email,expires_at,created_at) SELECT ?,email,?,? FROM customer_recovery WHERE code_hash=? AND email=? AND used_at IS NULL AND expires_at>?").bind(sessionHash,now+86400000,now,codeHash,email,now),
   db.prepare("UPDATE customer_recovery SET used_at=? WHERE code_hash=? AND email=? AND used_at IS NULL AND expires_at>?").bind(now,codeHash,email,now)
 ]);
 if(!result[0]?.meta?.changes)return reply({error:"Invalid or expired verification code."},401,origin);
 return reply({ok:true,session,email,expiresAt:now+86400000},200,origin);
}
async function customerSession(req,env){
 if(!env.DB)return null;
 const match=(req.headers.get("Authorization")||"").match(/^Bearer ([a-f0-9]{64})$/);
 if(!match)return null;
 return env.DB.prepare("SELECT email FROM customer_sessions WHERE session_hash=? AND expires_at>?").bind(await digest(match[1]),Date.now()).first();
}
async function customerPurchases(req,env,origin,url){
 const user=await customerSession(req,env);
 if(!user)return reply({error:"Verify your email to view purchases."},401,origin);
 const cursor=url.searchParams.get("before")||"";
 if(cursor&&!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\|[a-f0-9-]{36}$/i.test(cursor))return reply({error:"Invalid page cursor."},400,origin);
 const [date,id]=cursor.split("|");
 const sql="SELECT id,created_at,status,currency,total_cents,items_json,fulfilled_at FROM orders WHERE lower(trim(email))=?"+(cursor?" AND (created_at<? OR (created_at=? AND id<?))":"")+" ORDER BY created_at DESC,id DESC LIMIT 51";
 const query=env.DB.prepare(sql),result=await (cursor?query.bind(user.email,date,date,id):query.bind(user.email)).all();
 const rows=result.results||[],more=rows.length>50,orders=rows.slice(0,50).map(({items_json,...row})=>({...row,items:JSON.parse(items_json)}));
 const last=orders.at(-1);
 return reply({ok:true,orders,nextCursor:more&&last?last.created_at+"|"+last.id:null},200,origin);
}
async function customerLogout(req,env,origin){
 const match=(req.headers.get("Authorization")||"").match(/^Bearer ([a-f0-9]{64})$/);
 if(match&&env.DB)await env.DB.prepare("DELETE FROM customer_sessions WHERE session_hash=?").bind(await digest(match[1])).run();
 return reply({ok:true},200,origin);
}
// The backup agent reports successful independent readback and isolated restoration.
async function lastBackup(env){
 if(!env.DB)return null;
 try{return await env.DB.prepare("SELECT completed_at,archive_id,sha256,order_count,event_count FROM financial_backup_runs ORDER BY completed_at DESC LIMIT 1").first()}catch{return null}
}
function backupFresh(row){return !!row&&Date.now()-row.completed_at<=36*60*60*1000&&row.completed_at<=Date.now()+5*60*1000;}
async function paymentReady(env){return enabled(env)&&!!env.FINANCE_BACKUP_TOKEN&&backupFresh(await lastBackup(env));}
async function backupProof(req,env){
 const auth=req.headers.get("Authorization")||"";
 if(!env.FINANCE_BACKUP_TOKEN||!signatureEqual(auth,"Bearer "+env.FINANCE_BACKUP_TOKEN))return reply({error:"Backup agent authorization required."},401);
 if(!env.DB)return reply({error:"Database not bound."},503);
 let b;try{b=await boundedJSON(req)}catch{return reply({error:"Invalid backup proof."},400)}
 if(!b||!/^ge-finance-[0-9TZ-]+-[a-f0-9]{12}\.sql\.gebackup$/.test(String(b.archiveId||""))||!/^[a-f0-9]{64}$/.test(String(b.sha256||""))||!Number.isSafeInteger(b.completedAt)||Math.abs(Date.now()-b.completedAt)>15*60*1000||!Number.isSafeInteger(b.orderCount)||b.orderCount<0||!Number.isSafeInteger(b.eventCount)||b.eventCount<0||b.restoreVerified!==true||b.remoteReadback!==true)
  return reply({error:"Incomplete or stale backup evidence."},400);
 await env.DB.prepare("INSERT OR IGNORE INTO financial_backup_runs (archive_id,completed_at,sha256,order_count,event_count) VALUES (?,?,?,?,?)").bind(b.archiveId,b.completedAt,b.sha256,b.orderCount,b.eventCount).run();
 return reply({ok:true},200);
}
// Owner-only, read-only diagnostics. Return fixed status enums, never values.
async function financeDiagnostics(env){
 const checks={database_binding:env.DB?.prepare?'pass':'missing'};
 const present=(key)=>env[key]?'pass':'missing';
 const flag=(key,off='disabled')=>env[key]==='true'?'pass':off;
 Object.assign(checks,{
  aqua_balance_read:'unverified',backup_agent_secret:present('FINANCE_BACKUP_TOKEN'),
  recovery_enabled:flag('RECOVERY_ENABLED'),email_api_key:present('RESEND_API_KEY'),
  email_sender:present('RECOVERY_FROM'),recovery_rate_secret:present('RECOVERY_RATE_SECRET'),
  btcpay_url:present('BTCPAY_URL'),btcpay_store:present('BTCPAY_STORE_ID'),
  btcpay_api_key:present('BTCPAY_API_KEY'),btcpay_webhook_secret:present('BTCPAY_WEBHOOK_SECRET'),
  aqua_receiving_verified:flag('AQUA_RECEIVING_VERIFIED','unverified'),
  financial_records_audited:flag('FINANCIAL_RECORDS_AUDITED','unverified'),
  delivery_audited:flag('DELIVERY_AUDITED','unverified'),
  digital_delivery_ready:flag('DIGITAL_DELIVERY_READY','unverified'),
  radio_access_ready:flag('RADIO_ACCESS_READY','unverified'),
  gear_fulfillment_ready:flag('MERCH_CHECKOUT_READY','unverified'),
  cover_license_verified:flag('COVER_LICENSE_VERIFIED','unverified'),
  payments_enabled:flag('PAYMENTS_ENABLED')
 });
 const probes={
  database_read:'SELECT 1 AS ok',
  orders_schema:'SELECT id,created_at,status,total_cents,email,items_json,access_hash,invoice_id,checkout_url,fulfilled_at FROM orders LIMIT 0',
  customer_details_schema:'SELECT order_id,customer_name,customer_label FROM order_customer_details LIMIT 0',
  journal_schema:'SELECT event_id,order_id,event_type,invoice_id,observed_at,data_json FROM financial_events LIMIT 0',
  recovery_schema:'SELECT r.code_hash,s.session_hash,b.rate_key FROM customer_recovery r,customer_sessions s,recovery_rate b LIMIT 0',
  backup_schema:'SELECT completed_at,archive_id,sha256,order_count,event_count FROM financial_backup_runs LIMIT 0'
 };
 for(const name of Object.keys(probes))checks[name]='not_checked';
 checks.journal_guards='not_checked';checks.backup_proof='not_checked';
 if(checks.database_binding==='pass'){
  await Promise.all(Object.entries(probes).map(async([name,sql])=>{
   try{await env.DB.prepare(sql).all();checks[name]='pass';}
   catch(_e){checks[name]='failed';}
  }));
  if(checks.journal_schema==='pass'){
   try{const row=await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='trigger' AND name IN ('financial_events_no_update','financial_events_no_delete')").first();checks.journal_guards=Number(row?.n)===2?'pass':'missing';}catch(_e){checks.journal_guards='failed';}
  }
  if(checks.backup_schema==='pass'){
   try{const row=await env.DB.prepare('SELECT completed_at FROM financial_backup_runs ORDER BY completed_at DESC LIMIT 1').first();checks.backup_proof=!row?'missing':backupFresh(row)?'pass':'stale';}catch(_e){checks.backup_proof='failed';}
  }
 }
 checks.payment_gate=enabled(env)&&!!env.FINANCE_BACKUP_TOKEN&&checks.backup_proof==='pass'?'pass':'disabled';
 return checks;
}
// Receipt labels are for display/search only. Do not create or reveal an access credential here.
function financeCustomerLabel(name){
 const parts=String(name||'').trim().split(/\s+/).filter(Boolean);
 return parts.length>1?parts[0]+' '+Array.from(parts.at(-1))[0]+'.':parts[0]||'';
}
// Analyze persisted order-line snapshots, never current catalog prices.
const financeLineId="json_extract(j.value,'$.id')";
const financeLineCategory="CASE WHEN "+financeLineId+" LIKE 'sticker-%' THEN 'stickers' WHEN "+financeLineId+" LIKE 'tee-%' THEN 'shirts' WHEN "+financeLineId+" LIKE 'hat-%' THEN 'hats' WHEN "+financeLineId+" LIKE 'radio-%' THEN 'radio' WHEN "+financeLineId+" LIKE 'album-%-track-%' THEN 'tracks' WHEN "+financeLineId+" LIKE 'album-%' THEN 'albums' ELSE 'other' END";
function financeOrderFilters(url){
 const from=url.searchParams.get('from')||'',q=(url.searchParams.get('q')||'').trim().toLowerCase(),status=url.searchParams.get('status')||'all',before=url.searchParams.get('before')||'',category=url.searchParams.get('category')||'all',product=url.searchParams.get('product')||'';
 const iso=value=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
 if(q.length>160||(from&&!iso(from))||!['all','paid','pending','fulfilled','failed'].includes(status)||!['all','stickers','shirts','hats','gear','radio','albums','tracks','music','other'].includes(category)||product.length>160||/[\u0000-\u001f]/.test(product))throw Error('Invalid order filter.');
 const where=[],args=[],lineWhere=[],lineArgs=[];
 if(from){where.push('o.created_at>=?');args.push(from);}
 if(q){where.push("(instr(lower(o.id),?)>0 OR instr(lower(o.email),?)>0 OR instr(lower(coalesce(c.customer_name,'')),?)>0 OR instr(lower(coalesce(c.customer_label,'')),?)>0 OR instr(lower(coalesce(o.invoice_id,'')),?)>0)");args.push(q,q,q,q,q);}
 const states={paid:"o.status IN ('paid_unfulfilled','fulfilled')",pending:"o.status IN ('initializing','awaiting_payment','processing')",fulfilled:"o.status='fulfilled'",failed:"o.status IN ('expired','invalid','setup_error')"};
 if(states[status])where.push(states[status]);
 if(category==='gear')lineWhere.push("("+financeLineCategory+") IN ('stickers','shirts','hats')");
 else if(category==='music')lineWhere.push("("+financeLineCategory+") IN ('albums','tracks')");
 else if(category!=='all'){lineWhere.push("("+financeLineCategory+")=?");lineArgs.push(category);}
 if(product){lineWhere.push(financeLineId+"=?");lineArgs.push(product);}
 const linePredicate=lineWhere.length?' AND '+lineWhere.join(' AND '):'';
 // Exists avoids counting mixed-product orders more than once.
 if(lineWhere.length){where.push('EXISTS (SELECT 1 FROM json_each(o.items_json) j WHERE 1=1'+linePredicate+')');args.push(...lineArgs);}
 const base=' FROM orders o LEFT JOIN order_customer_details c ON c.order_id=o.id';
 const clause=where.length?' WHERE '+where.join(' AND '):'';
 const nextWhere=where.slice(),nextArgs=args.slice();
 if(before){const parts=before.split('|');if(parts.length!==2||!iso(parts[0])||!/^[a-f0-9-]{36}$/i.test(parts[1]))throw Error('Invalid order cursor.');nextWhere.push('(o.created_at<? OR (o.created_at=? AND o.id<?))');nextArgs.push(parts[0],parts[0],parts[1]);}
 return {base,clause,args,nextClause:nextWhere.length?' WHERE '+nextWhere.join(' AND '):'',nextArgs,linePredicate,lineArgs};
}
async function financeOrders(env,url){
 let f;try{f=financeOrderFilters(url);}catch(_e){return {error:'Invalid order filter.',status:400};}
 const statement=(sql,args)=>args.length?env.DB.prepare(sql).bind(...args):env.DB.prepare(sql);
 const totals=await statement("SELECT COUNT(*) AS n,COALESCE(SUM(CASE WHEN o.currency='USD' AND o.status IN ('paid_unfulfilled','fulfilled') THEN o.total_cents ELSE 0 END),0) AS settled"+f.base+f.clause,f.args).first();
 const rows=(await statement("SELECT o.id,o.created_at,o.status,o.currency,o.total_cents,o.email,o.invoice_id,o.items_json,c.customer_name,c.customer_label"+f.base+f.nextClause+" ORDER BY o.created_at DESC,o.id DESC LIMIT 51",f.nextArgs).all()).results||[];
 const orders=rows.slice(0,50).map(({items_json,...row})=>({...row,items:JSON.parse(items_json)}));
 const last=orders.at(-1);
 // Aggregate across the whole filtered set, not just the visible 50 orders.
 // Count normalized receipt emails once, even across repeated purchases.
 const paidSource=" FROM (SELECT o.*"+f.base+f.clause+") o CROSS JOIN json_each(o.items_json) j WHERE o.status IN ('paid_unfulfilled','fulfilled') AND json_type(j.value,'$.id')='text' AND json_type(j.value,'$.qty')='integer' AND json_extract(j.value,'$.qty')>0"+f.linePredicate;
 const paidArgs=[...f.args,...f.lineArgs];
 const counts="COUNT(DISTINCT NULLIF(lower(trim(o.email)),'')) AS buyers,COUNT(DISTINCT o.id) AS paidOrders,COALESCE(SUM(json_extract(j.value,'$.qty')),0) AS units,CASE WHEN COUNT(*)=0 THEN 0 WHEN SUM(CASE WHEN o.currency='USD' AND json_type(j.value,'$.totalCents')='integer' AND json_extract(j.value,'$.totalCents')>=0 THEN 1 ELSE 0 END)=COUNT(*) THEN SUM(json_extract(j.value,'$.totalCents')) ELSE NULL END AS salesCents";
 const productTotals=await statement("SELECT "+counts+paidSource,paidArgs).first();
 const productRows=(await statement("SELECT "+financeLineId+" AS id,COALESCE(MAX(NULLIF(json_extract(j.value,'$.name'),'')),"+financeLineId+") AS name,"+financeLineCategory+" AS category,"+counts+paidSource+" GROUP BY "+financeLineId+" ORDER BY buyers DESC,units DESC,id ASC",paidArgs).all()).results||[];
 const numeric=r=>({buyers:Number(r.buyers),paidOrders:Number(r.paidOrders),units:Number(r.units),salesCents:r.salesCents===null?null:Number(r.salesCents)});
 const products=productRows.map(r=>({id:r.id,name:r.name,category:r.category,...numeric(r)}));
 return {orderViewVersion:2,matchCount:Number(totals.n),settledCents:Number(totals.settled),productTotals:numeric(productTotals),products,orders,nextCursor:rows.length>50&&last?last.created_at+'|'+last.id:null};
}
async function financeRead(req,env){
 const auth=req.headers.get("Authorization")||"";
 if(!env.FINANCE_ADMIN_TOKEN||!signatureEqual(auth,"Bearer "+env.FINANCE_ADMIN_TOKEN))return reply({ok:false,error:"Owner financial authorization required."},401);
 if(new URL(req.url).searchParams.get("diagnostic")==="1")return reply({ok:true,diagnosticVersion:1,checks:await financeDiagnostics(env)});
 if(!env.DB)return reply({ok:false,error:"Private orders database not bound."},503);
 try{
  const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM orders").first();
  const events=await env.DB.prepare("SELECT COUNT(*) AS count FROM financial_events").first();
  const detail=new URL(req.url).searchParams.get("view")==="orders";
  const view=detail?await financeOrders(env,new URL(req.url)):null;
  if(view?.error)return reply({ok:false,error:view.error},view.status);
  const recent=detail?null:await env.DB.prepare("SELECT id,created_at,status,total_cents FROM orders ORDER BY created_at DESC LIMIT 50").all();
  const missing=[];
  const backup=await lastBackup(env);
  if(!recoveryReady(env))missing.push("Verified customer email recovery not connected");
  if(!backupFresh(backup))missing.push("Independent backup and restore not verified within 36 hours");
  if(env.PAYMENTS_ENABLED!=="true")missing.push("Payments disabled");
  if(!env.BTCPAY_URL||!env.BTCPAY_STORE_ID||!env.BTCPAY_API_KEY||!env.BTCPAY_WEBHOOK_SECRET)missing.push("BTCPay connection not configured");
  if(env.AQUA_RECEIVING_VERIFIED!=="true")missing.push("AQUA receiving wallet not verified");
  if(env.FINANCIAL_RECORDS_AUDITED!=="true")missing.push("Financial records and recovery not audited");
  if(env.DELIVERY_AUDITED!=="true")missing.push("Delivery not audited");
  if(env.DIGITAL_DELIVERY_READY!=="true")missing.push("Digital delivery not connected");
  if(env.RADIO_ACCESS_READY!=="true")missing.push("Radio access not connected");
  if(env.MERCH_CHECKOUT_READY!=="true")missing.push("Gear fulfillment not connected");
  return reply({ok:true,ready:await paymentReady(env),recoveryConfigured:recoveryReady(env),backup:backup?{...backup,fresh:backupFresh(backup)}:null,orderCount:Number(count.count),eventCount:Number(events.count),orders:recent?.results||[],...view,missing});
 }catch(_e){return reply({ok:false,error:"Private ledger schema or database unavailable."},503);}
}
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get("Origin")||"";
 if(url.pathname==="/internal/finance"&&request.method==="GET")return financeRead(request,env);
 if(url.pathname==="/internal/backup-proof"&&request.method==="POST")return backupProof(request,env);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors(origin)});
 if(url.pathname==="/health"&&request.method==="GET"){const ready=await paymentReady(env);return reply({service:"GE Studios BTCPay Checkout",ready,recoveryReady:recoveryReady(env),catalogVersion:CATALOG_VERSION,paymentMethods:ready?paidMethods():[]},200,origin);}
 if(url.pathname==="/webhooks/btcpay"&&request.method==="POST")return webhook(request,env);
 if(!requestAllowed(request))return reply({error:"Origin not allowed"},403,origin);
 if(url.pathname==="/customer/recover/start"&&request.method==="POST")return startRecovery(request,env,origin);
 if(url.pathname==="/customer/recover/verify"&&request.method==="POST")return finishRecovery(request,env,origin);
 if(url.pathname==="/customer/purchases"&&request.method==="GET")return customerPurchases(request,env,origin,url);
 if(url.pathname==="/customer/logout"&&request.method==="POST")return customerLogout(request,env,origin);
 if(url.pathname==="/checkout"&&request.method==="POST")return createOrder(request,env,origin);
 if(url.pathname==="/order"&&request.method==="GET")return orderStatus(request,env,origin,url);
 return reply({error:"Not found"},404,origin);
}};
