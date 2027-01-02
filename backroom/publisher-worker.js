/**
 * GE Studios Website Back Room Publisher
 * Cloudflare Worker
 *
 * Secrets required in Cloudflare:
 *   BACKROOM_PASSWORD   admin password (never commit it)
 *   SESSION_SECRET      long random signing secret
 *   GitHub App preferred: GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY
 *   GITHUB_TOKEN        optional legacy fallback during migration
 *
 * Optional vars:
 *   GITHUB_OWNER        default: grandelement
 *   GITHUB_REPO         default: website
 *   GITHUB_BRANCH       default: main
 */

const enc=new TextEncoder();
const dec=new TextDecoder();

function json(data,status=200,origin=''){
  const headers={
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff'
  };
  if(origin){
    headers['Access-Control-Allow-Origin']=origin;
    headers['Vary']='Origin';
    headers['Access-Control-Allow-Headers']='Content-Type, Authorization';
    headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';
    headers['Access-Control-Max-Age']='600';
  }
  return new Response(JSON.stringify(data),{status,headers});
}

function allowedOrigin(origin){
  return new Set([
    'https://grandelement.com',
    'https://www.grandelement.com',
    'https://grandelement.github.io'
  ]).has(origin);
}

function b64url(bytes){
  let s='';
  for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function fromB64url(text){
  let s=String(text||'').replace(/-/g,'+').replace(/_/g,'/');
  while(s.length%4)s+='=';
  const raw=atob(s),out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
function utf8B64(text){
  const bytes=enc.encode(text);let binary='';
  for(const b of bytes)binary+=String.fromCharCode(b);
  return btoa(binary);
}
async function sha256(text){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(String(text||''))))}
function sameBytes(a,b){
  if(a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
  return diff===0;
}
async function hmac(secret,text){
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(text)));
}
async function makeSession(env){
  const payload=b64url(enc.encode(JSON.stringify({sub:'ge-backroom',iat:Date.now(),exp:Date.now()+12*60*60*1000,nonce:crypto.randomUUID()})));
  const sig=b64url(await hmac(env.SESSION_SECRET,payload));
  return payload+'.'+sig;
}
async function verifySession(env,token){
  try{
    const [payload,sig]=String(token||'').split('.');
    if(!payload||!sig)return false;
    const expected=await hmac(env.SESSION_SECRET,payload);
    if(!sameBytes(expected,fromB64url(sig)))return false;
    const body=JSON.parse(dec.decode(fromB64url(payload)));
    return body?.sub==='ge-backroom'&&Number(body.exp)>Date.now();
  }catch(_e){return false}
}
function bearer(request){
  const m=String(request.headers.get('Authorization')||'').match(/^Bearer\s+(.+)$/i);
  return m?m[1]:'';
}
function validConfig(cfg){
  if(!cfg||typeof cfg!=='object'||Array.isArray(cfg))return false;
  if(!cfg.welcome||typeof cfg.welcome!=='object')return false;
  if(!cfg.albums||typeof cfg.albums!=='object')return false;
  if(!cfg.games||typeof cfg.games!=='object')return false;
  return true;
}
// GitHub App credentials stay exclusively in Cloudflare Worker secrets.
// Installation access tokens expire automatically; the Worker requests fresh ones.
let appTokenCache=null;
async function githubAppJwt(env){
  // GitHub accepts either the App ID or the public Client ID as JWT issuer.
  const appId=String(env.GITHUB_APP_ID||'').trim();
  const pem=String(env.GITHUB_APP_PRIVATE_KEY||'').replace(/\\n/g,'\n').trim();
  if(!appId||!pem)throw new Error('GitHub App credentials are incomplete.');
  // GitHub downloads traditional PKCS#1 PEM (BEGIN RSA PRIVATE KEY).
  // WebCrypto accepts PKCS#8. Wrap PKCS#1 in a PKCS#8 PrivateKeyInfo
  // without changing or exporting the owner's private key.
  const pkcs1=/^-----BEGIN RSA PRIVATE KEY-----([\s\S]*?)-----END RSA PRIVATE KEY-----$/;
  const pkcs8=/^-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----$/;
  const match=pem.match(pkcs1)||pem.match(pkcs8);
  if(!match)throw new Error('Unsupported GitHub App private key PEM format.');
  const body=match[1].replace(/\s/g,'');
  const raw=Uint8Array.from(atob(body),c=>c.charCodeAt(0));
  const derLength=n=>{
    if(n<128)return Uint8Array.of(n);
    const bytes=[];
    while(n>0){bytes.unshift(n&255);n=Math.floor(n/256);}
    return Uint8Array.of(0x80|bytes.length,...bytes);
  };
  const der=(tag,content)=>Uint8Array.of(tag,...derLength(content.length),...content);
  const bytes=pem.match(pkcs1)?der(0x30,Uint8Array.of(
    0x02,0x01,0x00,
    0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00,
    ...der(0x04,raw)
  )):raw;
  const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const now=Math.floor(Date.now()/1000);
  const header=b64url(enc.encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
  const payload=b64url(enc.encode(JSON.stringify({iat:now-60,exp:now+540,iss:appId})));
  const unsigned=header+'.'+payload;
  return unsigned+'.'+b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(unsigned)));
}
async function githubCredential(env){
  const hasApp=!!(env.GITHUB_APP_ID&&env.GITHUB_APP_INSTALLATION_ID&&env.GITHUB_APP_PRIVATE_KEY);
  if(!hasApp){
    if(env.GITHUB_TOKEN)return String(env.GITHUB_TOKEN);
    throw new Error('GitHub publishing credentials are not configured.');
  }
  // Cache identity includes a non-reversible digest of the App private key.
  // When the owner rotates the key, never reuse a token minted by the old key.
  const keyFingerprint=Array.from(await sha256(String(env.GITHUB_APP_PRIVATE_KEY))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const identity=String(env.GITHUB_APP_ID)+':'+String(env.GITHUB_APP_INSTALLATION_ID)+':'+keyFingerprint;
  if(appTokenCache&&appTokenCache.identity===identity&&appTokenCache.expires>Date.now()+120000){
    return appTokenCache.token;
  }
  // When the configured GitHub App is broken, the SERVER'S own legacy
  // GITHUB_TOKEN secret is an optional fallback. Never request a token from
  // a visitor, and never expose either credential to the browser.
  try{
  const jwt=await githubAppJwt(env);
  const headers={
    'Accept':'application/vnd.github+json',
    'Authorization':'Bearer '+jwt,
    'X-GitHub-Api-Version':'2022-11-28',
    'User-Agent':'GE-Studios-Backroom-Publisher'
  };
  const issueToken=async installationId=>{
    const response=await fetch('https://api.github.com/app/installations/'+encodeURIComponent(installationId)+'/access_tokens',{
      method:'POST',headers,
      body:JSON.stringify({repositories:[env.GITHUB_REPO||'website'],permissions:{contents:'write'}})
    });
    return {response,data:await response.json().catch(()=>({}))};
  };
  // An App installation ID may become stale after reinstalling the same App.
  // On an issuance failure, verify the App's current installation for THIS repo
  // using the App JWT. Never try an unrelated account or expose the JWT.
  let installationId=String(env.GITHUB_APP_INSTALLATION_ID||'').trim();
  let {response,data}=await issueToken(installationId);
  let jwtHttp=null,installationHttp=null,appMatches=null;
  let verifiedKnownClientId=false;
  if(!response.ok||!data.token){
    const owner=encodeURIComponent(env.GITHUB_OWNER||'grandelement');
    const repo=encodeURIComponent(env.GITHUB_REPO||'website');
    // This endpoint accepts an App JWT, not an installation access token.
    // Its HTTP status independently diagnoses whether the uploaded PEM and
    // configured App ID actually authenticate with GitHub.
    let appCheck=await fetch('https://api.github.com/app',{method:'GET',headers});
    jwtHttp=appCheck.status;
    // GitHub recommends the public App Client ID as issuer. If the App ID
    // issuer is rejected, retry ONCE with the known GE Back Room Publisher
    // Client ID. A valid App signature is still mandatory; no token bypass.
    if(jwtHttp===401){
      const clientId=String(env.GITHUB_APP_CLIENT_ID||'Iv23liIckQZ7XOLyGUQv').trim();
      if(clientId&&clientId!==String(env.GITHUB_APP_ID||'').trim()){
        headers.Authorization='Bearer '+await githubAppJwt({...env,GITHUB_APP_ID:clientId});
        appCheck=await fetch('https://api.github.com/app',{method:'GET',headers});
        jwtHttp=appCheck.status;
        verifiedKnownClientId=appCheck.ok&&clientId==='Iv23liIckQZ7XOLyGUQv';
        if(appCheck.ok)({response,data}=await issueToken(installationId));
      }
    }
    const appDetails=appCheck.ok?await appCheck.json().catch(()=>({})):{};
    const authenticatedAppId=String(appDetails.id||'');
    // A stale Cloudflare App ID must not prevent the *verified* GE Publisher
    // App from using its installed repository. The public Client ID and the
    // expected public App ID BOTH must match; never trust arbitrary Apps.
    const appIdentityMatches=appCheck.ok&&(
      authenticatedAppId===String(env.GITHUB_APP_ID||'').trim()||
      (verifiedKnownClientId&&authenticatedAppId==='5831659'&&
        (!appDetails.client_id||String(appDetails.client_id)==='Iv23liIckQZ7XOLyGUQv'))
    );
    if(appCheck.ok&&!appIdentityMatches)
      throw new Error('GitHub App identity mismatch: authenticated App is not the verified GE Back Room Publisher.');
    if(jwtHttp===401)
      throw new Error('GitHub rejected the signed App JWT (HTTP 401). The Cloudflare GitHub App ID/private key pair is not accepted by GitHub. Check that the key is still active for that exact App.');
    if(!appCheck.ok)
      throw new Error('GitHub App JWT identity check failed (HTTP '+jwtHttp+'). No GitHub write was attempted.');
    const lookup=(!response.ok||!data.token)?await fetch('https://api.github.com/repos/'+owner+'/'+repo+'/installation',{
      method:'GET',headers
    }):null;
    installationHttp=lookup?.status??null;
    if(lookup?.ok){
      const installation=await lookup.json().catch(()=>({}));
      const discovered=String(installation.id||'');
      appMatches=String(installation.app_id||'')===authenticatedAppId;
      if(discovered&&appMatches&&discovered!==installationId){
        ({response,data}=await issueToken(discovered));
        if(response.ok&&data.token)installationId=discovered;
      }
    }
  }
  if(!response.ok||!data.token){
    const diagnostic=installationHttp===404?
      'The authenticated App is not installed for grandelement/website.':
      appMatches===false?'The repository installation belongs to a different GitHub App.':
      installationHttp===200?'The App JWT is valid, but the installation token request was rejected. Check installation permissions and active installation.':
      'GitHub refused the installation token request.';
    throw new Error('GitHub App authentication failed (token HTTP '+response.status+
      ', App JWT HTTP '+String(jwtHttp??'not checked')+
      ', repo installation HTTP '+String(installationHttp??'not checked')+'). '+diagnostic);
  }
  appTokenCache={identity,token:data.token,expires:Date.parse(data.expires_at)||Date.now()+50*60*1000};
  return data.token;
  }catch(error){
    if(env.GITHUB_TOKEN)return String(env.GITHUB_TOKEN);
    throw error;
  }
}
async function github(env,path,init={}){
  const owner=env.GITHUB_OWNER||'grandelement';
  const repo=env.GITHUB_REPO||'website';
  const url='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo)+'/contents/'+path;
  const send=credential=>fetch(url,{
    ...init,
    headers:{
      'Accept':'application/vnd.github+json',
      'Authorization':'Bearer '+credential,
      'X-GitHub-Api-Version':'2022-11-28',
      'User-Agent':'GE-Studios-Backroom-Publisher',
      ...(init.headers||{})
    }
  });
  // An installation token can be revoked before its nominal expiry.
  // On a GitHub 401, refresh it ONCE; never retry a rejected legacy PAT.
  let response=await send(await githubCredential(env));
  if([401,403].includes(response.status)&&env.GITHUB_APP_ID&&env.GITHUB_APP_INSTALLATION_ID&&env.GITHUB_APP_PRIVATE_KEY){
    // An App installation token can be stale, revoked or missing repo permission.
    // Refresh once and then use an existing SERVER-SIDE token if available.
    appTokenCache=null;
    const fresh=await githubCredential(env);
    response=await send(fresh);
    if([401,403].includes(response.status)&&env.GITHUB_TOKEN&&fresh!==String(env.GITHUB_TOKEN))
      response=await send(String(env.GITHUB_TOKEN));
  }
  return response;
}
async function publishLive(env,cfg){
  const branch=env.GITHUB_BRANCH||'main';
  const path='config/site-live.json';
  const current=await github(env,path+'?ref='+encodeURIComponent(branch),{method:'GET'});
  if(!current.ok)throw new Error('Could not read live configuration from GitHub.');
  const currentData=await current.json();
  const live=JSON.parse(decodeGithubText(currentData.content||''));
  if(!validConfig(live))throw new Error('Current GitHub music routing is unavailable; publish blocked.');
  const out=structuredClone(cfg);
  // Legacy full-site publishing must never roll back selections saved through
  // the unified Radio > Music editor or its approved player profile.
  out.music=out.music&&typeof out.music==='object'?out.music:{};
  for(const key of ['radioMasterSongPaths','radioMasterRevision','catalogRouting','publicPlayer']){
    if(Object.prototype.hasOwnProperty.call(live.music||{},key))out.music[key]=structuredClone(live.music[key]);
    else delete out.music[key];
  }
  // Independent scoped Video / EQ saves must survive a full-site publish.
  if(Object.hasOwn(live,'videos'))out.videos=structuredClone(live.videos);else delete out.videos;
  if(live.visual?.sunEQ){out.visual??={};out.visual.sunEQ=structuredClone(live.visual.sunEQ);}
  out.version=Math.max(1,Number(out.version)||1);
  out.mode='live';
  out.publishedAt=new Date().toISOString();
  const content=JSON.stringify(out,null,2)+'\n';
  if(content.length>250000)throw new Error('Configuration is too large.');
  const update=await github(env,path,{
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      message:'Publish live website configuration from Back Room',
      content:utf8B64(content),
      sha:currentData.sha,
      branch
    })
  });
  const result=await update.json().catch(()=>({}));
  if(!update.ok)throw new Error(result?.message||'GitHub rejected the publish.');
  return {commit:result?.commit?.sha||'',contentSha:result?.content?.sha||'',config:out};
}


function decodeGithubText(content){
  const raw=atob(String(content||'').replace(/\s/g,''));
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return dec.decode(bytes);
}
async function readPresetStore(env){
  const branch=env.GITHUB_BRANCH||'main';
  const path='config/backroom-presets.json';
  const current=await github(env,path+'?ref='+encodeURIComponent(branch),{method:'GET'});
  if(current.status===404)return {store:{version:1,presets:[]},sha:''};
  if(!current.ok)throw new Error('Could not read saved Back Room presets from GitHub.');
  const data=await current.json();
  let store={version:1,presets:[]};
  try{store=JSON.parse(decodeGithubText(data.content||''))}catch(_e){}
  if(!store||typeof store!=='object')store={version:1,presets:[]};
  if(!Array.isArray(store.presets))store.presets=[];
  return {store,sha:data.sha||''};
}
async function writePresetStore(env,store,sha=''){
  const branch=env.GITHUB_BRANCH||'main';
  const path='config/backroom-presets.json';
  const content=JSON.stringify(store,null,2)+'\n';
  if(content.length>1000000)throw new Error('Saved presets are too large.');
  const body={
    message:'Save Back Room website preset',
    content:utf8B64(content),
    branch
  };
  if(sha)body.sha=sha;
  const update=await github(env,path,{
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body)
  });
  const result=await update.json().catch(()=>({}));
  if(!update.ok)throw new Error(result?.message||'GitHub rejected the preset save.');
  return result?.commit?.sha||'';
}
async function savePreset(env,preset){
  if(!preset||typeof preset!=='object'||!validConfig(preset.config))throw new Error('Preset configuration is incomplete.');
  const name=String(preset.name||'').trim().slice(0,60);
  if(!name)throw new Error('Give this preset a name.');
  const {store,sha}=await readPresetStore(env);
  const now=new Date().toISOString();
  const existing=(store.presets||[]).find(p=>String(p.name||'').toLowerCase()===name.toLowerCase());
  const item={
    id:existing?.id||crypto.randomUUID(),
    name,
    updatedAt:now,
    config:structuredClone(preset.config),
    soulNames:Array.isArray(preset.soulNames)?preset.soulNames.map(x=>String(x||'').slice(0,18)).slice(0,6):[]
  };
  store.version=1;
  store.presets=(store.presets||[]).filter(p=>p.id!==item.id);
  store.presets.unshift(item);
  store.presets=store.presets.slice(0,50);
  const commit=await writePresetStore(env,store,sha);
  return {preset:item,presets:store.presets,commit};
}
async function deletePreset(env,id){
  const {store,sha}=await readPresetStore(env);
  const before=store.presets.length;
  store.presets=store.presets.filter(p=>p.id!==id);
  if(store.presets.length===before)throw new Error('Saved preset was not found.');
  const commit=await writePresetStore(env,store,sha);
  return {presets:store.presets,commit};
}


/* Owner-only GE Vault bridge. The Vault admin token never reaches the browser.
   No code/playlist record is written to public GitHub or site-live.json. */
async function geVaultBridge(env,path,method='GET',body=null){
  // The dedicated bridge credential is valid for Access Codes and their
  // owner-only Fan assignment directory; the full admin token is optional.
  const route=path.split('?')[0];
  // These exact owner-only routes are allowed through the existing scoped
  // bridge; broader Vault admin functions remain reserved to the full token.
  const accessPath=['/v1/admin/access-codes','/v1/admin/fan-access',
    '/v1/admin/fan-geography','/v1/admin/fan-playlists',
    '/v1/admin/fan-visitors'].includes(route);
  const dedicated=String(env.VAULT_ACCESS_CODES_TOKEN||'').trim();
  const admin=String(env.VAULT_ADMIN_TOKEN||'').trim();
  const secret=accessPath&&dedicated?dedicated:admin;
  if(!secret)return {status:503,data:{ok:false,error:accessPath?
    'Scoped Vault bridge credential is missing on Publisher.':
    'GE Vault admin credential is missing on Publisher.'}};
  const url='https://vault.grandelement.com'+path;
  const invoke=async credential=>{
    const init={method,headers:{'Authorization':'Bearer '+credential,
      'Content-Type':'application/json','Accept':'application/json'},redirect:'manual'};
    if(body!==null)init.body=JSON.stringify(body);
    const response=env.GE_VAULT?.fetch
      ?await env.GE_VAULT.fetch(new Request(url,init))
      :await fetch(url,init);
    const data=await response.json().catch(()=>({ok:false,
      error:'GE Vault returned a non-JSON response (HTTP '+response.status+').'}));
    return {status:response.status,data};
  };
  try{
    let result=await invoke(secret);
    // The full admin token was supported before the dedicated bridge was
    // introduced. Retry ONLY an access-code auth failure, and only when the
    // two independently configured credentials differ. A business validation
    // failure (400/409) must never be retried.
    if(accessPath&&result.status===401&&admin&&admin!==secret)
      result=await invoke(admin);
    return result;
  }catch(error){
    console.error('GE Vault bridge failure',String(error?.name||'Error'));
    return {status:502,data:{ok:false,error:env.GE_VAULT?.fetch?
      'Private GE Vault service binding failed. Check Vault Worker health and binding deployment.':
      'GE Vault could not be reached. Private GE_VAULT binding is missing on the Back Room Worker.'}};
  }
}

// GitHub-only published/unlisted playlist registry. This path does not call
// GE Vault, D1 or any Cloudflare data store. Authentication is the existing
// short-lived Back Room session; permanent writes are GitHub commits.
const GITHUB_PLAYLISTS_PATH='playlists/registry.json';
function playlistSongPath(p){
  return typeof p==='string'&&p.length<=600&&/^ge-music\/music\/.+\.(?:mp3|m4a|wav|ogg|flac)$/i.test(p)&&
    !p.includes('..')&&!p.includes('\\')&&!p.includes('?')&&!p.includes('#');
}
async function readGithubPlaylistRegistry(env){
  const branch=env.GITHUB_BRANCH||'main';
  const response=await github(env,GITHUB_PLAYLISTS_PATH+'?ref='+encodeURIComponent(branch),{method:'GET'});
  if(!response.ok)throw Error('GitHub playlist file could not be read (HTTP '+response.status+'). Nothing was changed.');
  const file=await response.json();
  let data;
  try{data=JSON.parse(decodeGithubText(file.content||''))}catch(_e){throw Error('GitHub playlist registry is invalid JSON. No records were changed.')}
  if(data?.format!=='ge-playlist-registry-v1'||!Array.isArray(data.playlists))
    throw Error('GitHub playlist registry has an unexpected format. No records were changed.');
  return {registry:data,sha:String(file.sha||'')};
}
function githubPlaylistToEditor(row){
  const songs=Array.isArray(row.songs)?row.songs:[];
  return {id:row.id,name:row.name,active:false,locked:false,metadata_json:JSON.stringify({
    source:'ge-github',public:row.visibility==='published',visibility:row.visibility||'unlisted'
  }),tracks:songs.map((track_path,position)=>({track_path,position}))};
}
async function saveGithubPlaylistRegistry(env,registry,sha){
  const branch=env.GITHUB_BRANCH||'main';
  const content=JSON.stringify(registry,null,2)+'\n';
  if(content.length>1100000)throw Error('GitHub playlist registry is too large for safe update.');
  const response=await github(env,GITHUB_PLAYLISTS_PATH,{
    method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      message:'Update GE shared playlists from Back Room',
      branch,sha,content:utf8B64(content)
    })
  });
  const saved=await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===409||response.status===422)
      throw Error('GitHub playlist changed while you were editing. Refresh and review before saving again.');
    throw Error('GitHub refused playlist save (HTTP '+response.status+'): '+String(saved.message||'Unknown error').slice(0,180));
  }
  return String(saved.commit?.sha||'');
}
// The Public Player and Master List share the same owner session and server-side
// GitHub App credential as GE playlists. Never ask a browser for a GitHub PAT.
async function handlePlayerProfile(request,env,cors){
  if(!(await verifySession(env,bearer(request))))
    return json({ok:false,error:'Owner login required. Sign in to Back Room.'},401,cors);
  try{
    const branch=env.GITHUB_BRANCH||'main';
    const path='config/site-live.json';
    const source=await github(env,path+'?ref='+encodeURIComponent(branch),{method:'GET'});
    if(!source.ok)throw Error('Could not read current published GE settings (HTTP '+source.status+').');
    const file=await source.json();
    const current=JSON.parse(decodeGithubText(file.content||''));
    if(!validConfig(current))throw Error('Published GE settings are invalid; no changes made.');
    const music=current.music||{};
    const prior=music.publicPlayer||{};
    const currentProfile={
      playlistId:String(prior.playlistId||''),
      scopes:Array.isArray(prior.scopes)?prior.scopes.filter(x=>PUBLIC_PLAYER_SCOPE_SET.has(x)):[]
    };
    const savedRouting=music.catalogRouting&&typeof music.catalogRouting==='object'?music.catalogRouting:{};
    const routing={
      frontAlbums:Array.isArray(savedRouting.frontAlbums)?savedRouting.frontAlbums:null,
      storeAlbums:Array.isArray(savedRouting.storeAlbums)?savedRouting.storeAlbums:null,
      storeSongPaths:Array.isArray(savedRouting.storeSongPaths)?savedRouting.storeSongPaths:null,
      playerSongPaths:Array.isArray(savedRouting.playerSongPaths)?savedRouting.playerSongPaths:null,
      radioSongPaths:Array.isArray(music.radioMasterSongPaths)?music.radioMasterSongPaths:[],
      assignments:Object.fromEntries(['front','store','player','radio'].map(key=>[
        key,typeof savedRouting.assignments?.[key]==='string'?savedRouting.assignments[key]:''
      ]))
    };
    const {registry,sha:playlistRevision}=await readGithubPlaylistRegistry(env);
    const playlists=registry.playlists.map(p=>({
      id:String(p.id||''),name:String(p.name||''),visibility:String(p.visibility||'unlisted'),
      songCount:Array.isArray(p.songs)?p.songs.length:0,
      songs:Array.isArray(p.songs)?p.songs:[]
    }));
    if(request.method==='GET'){
      return json({ok:true,profile:currentProfile,playlists,
        masterSongPaths:Array.isArray(music.radioMasterSongPaths)?music.radioMasterSongPaths:[],
        routing,playlistRevision},200,cors);
    }
    if(request.method!=='POST')return json({ok:false,error:'Unsupported method.'},405,cors);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=='object')return json({ok:false,error:'Invalid settings.'},400,cors);
    const next=structuredClone(current);
    next.music={...music};
    if(body.action==='rebuild_manifest'){
      // Re-scan the committed GitHub tree, never a browser-provided file list.
      const owner=encodeURIComponent(env.GITHUB_OWNER||'grandelement');
      const repository=encodeURIComponent(env.GITHUB_REPO||'website');
      const treeUrl='https://api.github.com/repos/'+owner+'/'+repository+'/git/trees/'+encodeURIComponent(branch)+'?recursive=1';
      const [treeResponse,manifestResponse]=await Promise.all([
        fetch(treeUrl,{headers:{Accept:'application/vnd.github+json',
          Authorization:'Bearer '+await githubCredential(env),
          'User-Agent':'GE-Studios-Backroom-Publisher','X-GitHub-Api-Version':'2022-11-28'}}),
        github(env,'radio/manifest.json?ref='+encodeURIComponent(branch),{method:'GET'})
      ]);
      if(!treeResponse.ok||!manifestResponse.ok)throw Error('GitHub file inventory unavailable. Manifest unchanged.');
      const tree=await treeResponse.json(),oldFile=await manifestResponse.json();
      if(tree.truncated||!Array.isArray(tree.tree))throw Error('Incomplete GitHub tree. Manifest unchanged.');
      const files=tree.tree.filter(item=>item.type==='blob'&&
        /^ge-music\/(?:music|clips)\/.+\.(?:mp3|m4a|aac|wav|ogg|flac)$/i.test(item.path||''))
        .map(item=>item.path).sort();
      if(!files.length)throw Error('GitHub tree contains no music files. Manifest unchanged.');
      const old=JSON.parse(decodeGithubText(oldFile.content||''));
      if(!Array.isArray(old.files))throw Error('Existing manifest is invalid. Manifest unchanged.');
      const unchanged=JSON.stringify(files)===JSON.stringify([...old.files].sort());
      if(unchanged)return json({ok:true,unchanged:true,count:files.length,commit:''},200,cors);
      const nextManifest={...old,files,generatedAt:new Date().toISOString()};
      const response=await github(env,'radio/manifest.json',{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message:'Back Room: rebuild GE music manifest from GitHub files',
          content:utf8B64(JSON.stringify(nextManifest,null,2)+'\n'),sha:oldFile.sha,branch})
      });
      const saved=await response.json().catch(()=>({}));
      if(!response.ok)throw Error('Manifest update refused (HTTP '+response.status+'). Nothing else changed.');
      return json({ok:true,unchanged:false,count:files.length,commit:String(saved.commit?.sha||'')},200,cors);
    }
    if(body.action==='save_master_cues'){
      const master=body.master,rows=body.cues;
      const [mr,dr]=await Promise.all([
        github(env,'radio/manifest.json?ref='+encodeURIComponent(branch),{method:'GET'}),
        github(env,'radio/track-durations.json?ref='+encodeURIComponent(branch),{method:'GET'})
      ]);
      if(!mr.ok||!dr.ok)throw Error('Committed manifest or measured durations unavailable.');
      const mf=await mr.json(),df=await dr.json(),manifest=JSON.parse(decodeGithubText(mf.content||'')),durations=JSON.parse(decodeGithubText(df.content||''));
      const prior=manifest.cueTracks?.[master]||[];
      if(!Array.isArray(body.expectedCues)||JSON.stringify(body.expectedCues)!==JSON.stringify(prior))
        return json({ok:false,error:'Cue markers changed elsewhere. Reload before saving.'},409,cors);
      if(!validateMasterCueEdit(master,rows,prior,manifest,durations))
        return json({ok:false,error:'Cue times must begin at zero, increase, stay within measured duration and preserve existing Store identities.'},400,cors);
      const clean=rows.map(c=>({title:c.title.trim(),start_ms:c.start_ms,...(c.store_path?{store_path:c.store_path}:{})}));
      const nextManifest={...manifest,cueTracks:{...(manifest.cueTracks||{})}};
      if(clean.length)nextManifest.cueTracks[master]=clean;else delete nextManifest.cueTracks[master];
      const savedResponse=await github(env,'radio/manifest.json',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Back Room: save master cue markers',branch,sha:mf.sha,content:utf8B64(JSON.stringify(nextManifest,null,2)+'\n')})});
      const saved=await savedResponse.json().catch(()=>({}));
      if(!savedResponse.ok)return json({ok:false,error:'Cue save rejected; reload before retrying.'},savedResponse.status===409?409:502,cors);
      return json({ok:true,commit:String(saved.commit?.sha||''),cues:clean},200,cors);
    }
    if(body.action==='save_catalog_routing'){
      if(!body.expectedRouting||JSON.stringify(body.expectedRouting)!==JSON.stringify(routing))
        return json({ok:false,error:'Master routing changed elsewhere. RELOAD before saving.'},409,cors);
      const incoming=body.routing||{};
      const pathKeys=['storeSongPaths','playerSongPaths','radioSongPaths'];
      const albumKeys=['frontAlbums','storeAlbums'];
      for(const key of [...pathKeys,...albumKeys]){
        if(!Array.isArray(incoming[key])||incoming[key].length>10000||
            incoming[key].some(value=>typeof value!=='string')||
            new Set(incoming[key]).size!==incoming[key].length)
          return json({ok:false,error:'Invalid or duplicate '+key+' choices.'},400,cors);
      }
      const assignments={};
      for(const destination of ['front','store','player','radio']){
        const id=incoming.assignments?.[destination]||'';
        if(typeof id!=='string'||id.length>110||
           (id&&id!=='@all'&&!registry.playlists.some(row=>row.id===id)))
          return json({ok:false,error:'Unknown saved playlist for '+destination+'. Refresh playlists.'},409,cors);
        assignments[destination]=id;
      }
      if(Object.values(assignments).some(Boolean)&&body.playlistRevision!==playlistRevision)
        return json({ok:false,error:'Playlists changed since loading. REFRESH before saving destinations.'},409,cors);
      const manifestResponse=await github(env,'radio/manifest.json?ref='+encodeURIComponent(branch),{method:'GET'});
      if(!manifestResponse.ok)throw Error('Published manifest unavailable. No changes made.');
      const manifestFile=await manifestResponse.json();
      const manifest=JSON.parse(decodeGithubText(manifestFile.content||''));
      const available=new Set((manifest.files||[]).filter(p=>typeof p==='string'&&playlistSongPath(p)));
      const albums=new Set([...available].map(p=>
        (p.split('/')[2]||'').replace(/^Grand Element - (?:\d{4} - )?/,'').trim()));
      if(pathKeys.some(key=>incoming[key].some(p=>!playlistSongPath(p)||!available.has(p)))||
          albumKeys.some(key=>incoming[key].some(n=>!albums.has(n))))
        return json({ok:false,error:'Album or song not found in current GitHub manifest. REBUILD and RELOAD first.'},409,cors);
      const selected={
        frontAlbums:[...incoming.frontAlbums],storeAlbums:[...incoming.storeAlbums],
        storeSongPaths:[...incoming.storeSongPaths],playerSongPaths:[...incoming.playerSongPaths],
        radioSongPaths:[...incoming.radioSongPaths]
      };
      const allPaths=[...available].sort();
      const songAlbum=p=>(p.split('/')[2]||'').replace(/^Grand Element - (?:\d{4} - )?/,'').trim();
      for(const [destination,id] of Object.entries(assignments)){
        if(!id)continue;
        const playlist=registry.playlists.find(row=>row.id===id);
        const songs=id==='@all'?allPaths:playlist?.songs;
        if(!Array.isArray(songs)||!songs.length||songs.some(p=>!available.has(p))||
           new Set(songs).size!==songs.length)
          return json({ok:false,error:'Playlist '+destination+' has missing or invalid song files. Edit the shared playlist and refresh.'},409,cors);
        const albumNames=[...new Set(songs.map(songAlbum))];
        if(destination==='front')selected.frontAlbums=albumNames.filter(name=>name!=='Singles');
        if(destination==='store'){selected.storeAlbums=albumNames;selected.storeSongPaths=songs}
        if(destination==='player')selected.playerSongPaths=songs;
        if(destination==='radio')selected.radioSongPaths=songs;
      }
      if(!selected.radioSongPaths.length)
        return json({ok:false,error:'Keep at least one RADIO / SHUFFLE song enabled.'},400,cors);
      next.music.catalogRouting={
        version:2,assignments,frontAlbums:selected.frontAlbums,
        storeAlbums:selected.storeAlbums,storeSongPaths:selected.storeSongPaths,
        playerSongPaths:selected.playerSongPaths
      };
      next.music.radioMasterSongPaths=selected.radioSongPaths;
      if(JSON.stringify(routing.radioSongPaths)!==JSON.stringify(selected.radioSongPaths))
        next.music.radioMasterRevision=(Number(music.radioMasterRevision)||0)+1;
    }else if(body.action==='save_master'){
      if(routing.assignments.radio)
        return json({ok:false,error:'RADIO is assigned to a saved playlist. Change it in Radio / Music, or switch to CUSTOM before editing master approvals.'},409,cors);
      const old=Array.isArray(music.radioMasterSongPaths)?music.radioMasterSongPaths:[];
      const expected=body.expectedMasterSongPaths;
      if(!Array.isArray(expected)||JSON.stringify(expected)!==JSON.stringify(old))
        return json({ok:false,error:'Master List changed since loading. Reload before saving.'},409,cors);
      const selected=body.masterSongPaths;
      if(!Array.isArray(selected)||selected.length<1||selected.length>10000||
         selected.some(p=>!playlistSongPath(p))||new Set(selected).size!==selected.length)
        return json({ok:false,error:'The selected Master List contains invalid or duplicate song paths.'},400,cors);
      const manifestResponse=await github(env,'radio/manifest.json?ref='+encodeURIComponent(branch),{method:'GET'});
      if(!manifestResponse.ok)throw Error('Music catalog cannot be verified. Nothing was saved.');
      const manifestFile=await manifestResponse.json();
      const manifest=JSON.parse(decodeGithubText(manifestFile.content||''));
      const available=new Set(Array.isArray(manifest.files)?manifest.files:[]);
      if(selected.some(p=>!available.has(p)))
        return json({ok:false,error:'Some selected songs are not in the published music manifest. Refresh first.'},409,cors);
      next.music.radioMasterSongPaths=selected;
      next.music.radioMasterRevision=(Number(music.radioMasterRevision)||0)+1;
    }else if(body.action==='save_profile'){
      const incoming=body.profile||{};
      const playlistId=String(incoming.playlistId||'');
      const scopes=incoming.scopes;
      if(playlistId&&!playlists.some(p=>p.id===playlistId))
        return json({ok:false,error:'That playlist was not found. Refresh playlists and try again.'},409,cors);
      if(!Array.isArray(scopes)||scopes.some(x=>!PUBLIC_PLAYER_SCOPE_SET.has(x)))
        return json({ok:false,error:'Invalid public feature selection.'},400,cors);
      next.music.publicPlayer={playlistId,scopes:[...new Set(scopes)]};
    }else return json({ok:false,error:'Unknown player settings action.'},400,cors);
    // Reuse current file SHA: concurrent owner commits fail safely instead of overwriting.
    next.version=Math.max(1,Number(next.version)||1);
    next.publishedAt=new Date().toISOString();
    const content=JSON.stringify(next,null,2)+'\n';
    if(content.length>250000)throw Error('Public configuration exceeds the GitHub limit.');
    const update=await github(env,path,{
      method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        message:body.action==='save_catalog_routing'?'Back Room: publish unified FRONT STORE PLAYER RADIO music controls':
          body.action==='save_master'?'Back Room: update approved Player Master List':'Back Room: update public Player profile',
        content:utf8B64(content),sha:file.sha,branch
      })
    });
    const result=await update.json().catch(()=>({}));
    if(!update.ok){
      if(update.status===409||update.status===422)
        return json({ok:false,error:'Published settings changed during your edit. Reload before saving again.'},409,cors);
      throw Error('GitHub refused player save (HTTP '+update.status+'): '+String(result.message||'Unknown error'));
    }
    return json({ok:true,commit:String(result.commit?.sha||''),profile:next.music.publicPlayer||currentProfile,
      masterSongPaths:next.music.radioMasterSongPaths||[],
      routing:body.action==='save_catalog_routing'?{
        frontAlbums:next.music.catalogRouting.frontAlbums,
        storeAlbums:next.music.catalogRouting.storeAlbums,
        storeSongPaths:next.music.catalogRouting.storeSongPaths,
        playerSongPaths:next.music.catalogRouting.playerSongPaths,
        radioSongPaths:next.music.radioMasterSongPaths,
        assignments:next.music.catalogRouting.assignments
      }:routing,playlistRevision},200,cors);
  }catch(error){
    return json({ok:false,error:String(error?.message||error)},502,cors);
  }
}
const PUBLIC_PLAYER_SCOPE_SET=new Set(['sunlab','offline','reload','debug','legacy','iam']);
async function handleGithubPlaylists(request,env,cors){
  if(!(await verifySession(env,bearer(request))))
    return json({ok:false,error:'Owner login required. Sign in to Back Room.'},401,cors);
  try{
    const {registry,sha}=await readGithubPlaylistRegistry(env);
    if(request.method==='GET'){
      return json({ok:true,storage:'GITHUB',items:registry.playlists.map(githubPlaylistToEditor),commit_sha:sha},200,cors);
    }
    if(request.method!=='POST')return json({ok:false,error:'Only GET and POST are supported.'},405,cors);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=='object')return json({ok:false,error:'Invalid playlist request.'},400,cors);
    const action=String(body.action||'');
    if(action==='save'){
      const proposed=body.playlist||{},name=String(proposed.name||'').trim();
      const id=String(proposed.id||'').trim()||'playlist_'+crypto.randomUUID().replace(/-/g,'');
      const tracks=Array.isArray(proposed.tracks)?proposed.tracks:[];
      if(!name||name.length>100)return json({ok:false,error:'Playlist name is required (up to 100 characters).'},400,cors);
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))return json({ok:false,error:'Invalid playlist ID.'},400,cors);
      if(tracks.length<1||tracks.length>500)return json({ok:false,error:'Select 1–500 songs.'},400,cors);
      const songs=tracks.map(t=>String(t?.track_path||''));
      if(songs.some(p=>!playlistSongPath(p)))return json({ok:false,error:'Playlist contains an invalid GE Music path.'},400,cors);
      if(new Set(songs).size!==songs.length)return json({ok:false,error:'Remove duplicate songs from the playlist.'},400,cors);
      if(registry.playlists.some(p=>p.id!==id&&String(p.name||'').trim().toLowerCase()===name.toLowerCase()))
        return json({ok:false,error:'That playlist name already exists; select it to edit.'},409,cors);
      if(proposed.id&&!registry.playlists.some(p=>p.id===id))
        return json({ok:false,error:'This playlist was removed or renamed elsewhere; refresh before saving.'},409,cors);
      const prior=registry.playlists.find(p=>p.id===id);
      const next={
        id,name,visibility:proposed.public?'published':'unlisted',
        songs,updated_at:new Date().toISOString()
      };
      if(prior?.created_at)next.created_at=prior.created_at;
      else next.created_at=next.updated_at;
      // Never change the live BLITZ queue; this registry is a separate collection.
      registry.playlists=registry.playlists.filter(p=>p.id!==id);
      registry.playlists.push(next);
      const commit=await saveGithubPlaylistRegistry(env,registry,sha);
      return json({ok:true,id,name,commit_sha:commit,storage:'GITHUB'},200,cors);
    }
    if(action==='delete'){
      const id=String(body.id||'');
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))return json({ok:false,error:'Invalid playlist ID.'},400,cors);
      if(!registry.playlists.some(p=>p.id===id))return json({ok:false,error:'Playlist was not found; refresh first.'},404,cors);
      // Never delete the authentic BLITZ Bangers source: it lives on the DJ backend.
      registry.playlists=registry.playlists.filter(p=>p.id!==id);
      const commit=await saveGithubPlaylistRegistry(env,registry,sha);
      return json({ok:true,id,commit_sha:commit,storage:'GITHUB'},200,cors);
    }
    return json({ok:false,error:'Unknown GitHub playlist action.'},400,cors);
  }catch(error){
    return json({ok:false,error:String(error?.message||error).slice(0,280)},502,cors);
  }
}

/* Owner-only, narrowly-scoped merchandise publisher.
   Saves only floating shirt/hat controls; other current public, Radio, DJ,
   Vault and music settings are read from GitHub and retained unchanged. */
function geMerchValidate(source){
  if(!source||typeof source!=='object'||Array.isArray(source))throw Error('Missing merchandise settings.');
  const bounded=(key,min,max)=>{
    if(source[key]===''||source[key]===null||source[key]===undefined)throw Error('Missing '+key+'.');
    const n=Number(source[key]);
    if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid '+key+' (allowed '+min+' to '+max+').');
    return n;
  };
  const data={
    size:bounded('size',25,250),
    speed:bounded('speed',25,400),
    rotation:bounded('rotation',0,400),
    direction:String(source.direction||''),
    entryDirection:String(source.entryDirection||''),
    entryTiming:String(source.entryTiming||''),
    entryMinSeconds:bounded('entryMinSeconds',5,600),
    entryMaxSeconds:bounded('entryMaxSeconds',5,600),
    quantity:bounded('quantity',0,2)
  };
  if(!Number.isInteger(data.quantity))throw Error('Invalid merchandise quantity.');
  if(!['normal','reverse'].includes(data.direction))throw Error('Invalid rotation direction.');
  if(!['random','left','right'].includes(data.entryDirection))throw Error('Invalid entry direction.');
  if(!['random','fixed'].includes(data.entryTiming))throw Error('Invalid entry interval type.');
  if(data.entryMaxSeconds<data.entryMinSeconds)throw Error('Maximum entry interval is below minimum.');
  return data;
}
async function geHandleMerchandise(request,env,cors){
  if(!(await verifySession(env,bearer(request))))
    return json({ok:false,error:'Back Room owner sign-in required. Sign in again.'},401,cors);
  try{
    const branch=env.GITHUB_BRANCH||'main',path='config/site-live.json';
    const source=await github(env,path+'?ref='+encodeURIComponent(branch),{method:'GET'});
    if(!source.ok)throw Error('Cannot read current live GE settings (HTTP '+source.status+').');
    const file=await source.json();
    const current=JSON.parse(decodeGithubText(file.content||''));
    if(!validConfig(current))throw Error('Published configuration is incomplete; not saving.');
    if(request.method==='GET')
      return json({ok:true,merchandise:current.merchandise||{}},200,cors);
    const body=await request.json().catch(()=>null);
    if(!body||!Object.prototype.hasOwnProperty.call(body,'expectedMerchandise'))
      return json({ok:false,error:'Load current merchandise settings before saving.'},400,cors);
    if(JSON.stringify(body.expectedMerchandise||{})!==JSON.stringify(current.merchandise||{}))
      return json({ok:false,error:'Merchandise was changed elsewhere. Reload Back Room before saving.'},409,cors);
    let merch;
    try{merch=geMerchValidate(body.merchandise)}
    catch(e){return json({ok:false,error:String(e.message||e)},400,cors)}
    const next=structuredClone(current);
    next.merchandise={...(current.merchandise||{}),...merch};
    next.publishedAt=new Date().toISOString();
    const contents=JSON.stringify(next,null,2)+'\n';
    if(contents.length>250000)throw Error('Public configuration exceeds GitHub limit.');
    const updated=await github(env,path,{method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        message:'Back Room: publish verified floating merchandise settings only',
        content:utf8B64(contents),sha:file.sha,branch
      })
    });
    const answer=await updated.json().catch(()=>({}));
    if(!updated.ok){
      if(updated.status===409||updated.status===422)
        return json({ok:false,error:'Live settings changed while saving. Reload and retry.'},409,cors);
      throw Error('GitHub refused merchandise save (HTTP '+updated.status+'): '+String(answer.message||''));
    }
    return json({ok:true,commit:String(answer.commit?.sha||''),merchandise:next.merchandise},200,cors);
  }catch(error){
    return json({ok:false,error:String(error?.message||error).slice(0,240)},502,cors);
  }
}

/* One-screen SAVE uses a scoped GitHub patch. Never accept a full stale
   website snapshot, private Vault data, BLITZ on-air controls or new music
   routing from this endpoint. Protected by the existing owner session. */
const GE_PUBLIC_SAVE_PATHS=new Set([
 'welcome','about','visual','albums','videos','easySettings','merchandise','games',
 'gateTiming','radioMoon','hiddenText','music.startupEnabled','music.firstTrack','music.radioPlaybackMode'
]);
function gePublicValue(data,path){
 if(path.startsWith('music.'))return data?.music?.[path.slice(6)]??null;
 return data?.[path]??null;
}
// Validate edited public album selections against the existing committed catalog.
function validatePublishedAlbumRecords(records,previous,manifest){
  if(!records||typeof records!=='object'||Array.isArray(records)||!previous)return false;
  const keys=Object.keys(previous);
  if(Object.keys(records).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(records,k)))return false;
  const available=new Set(manifest.files||[]);
  const storeOnly=new Set(Object.values(manifest.cueTracks||{}).flatMap(rows=>Array.isArray(rows)?rows.map(r=>r?.store_path).filter(Boolean):[]));
  const folder=p=>String(p||'').split('/')[2]||'';
  return keys.every(key=>{
    const row=records[key],old=previous[key],albumFolder=folder(old?.songs?.[0]);
    return !!albumFolder&&row&&typeof row.publicListening==='boolean'&&Array.isArray(row.songs)&&row.songs.length>0&&row.songs.length<=250&&new Set(row.songs).size===row.songs.length&&row.songs.every(p=>playlistSongPath(p)&&available.has(p)&&!storeOnly.has(p)&&folder(p)===albumFolder);
  });
}
function validateVideoRecords(value,manifest){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['records','order'].includes(k))||
    !value.records||typeof value.records!=='object'||Array.isArray(value.records))return false;
  const available=new Set(manifest.files||[]);
  const storeOnly=new Set(Object.values(manifest.cueTracks||{}).flatMap(rows=>Array.isArray(rows)?rows.map(r=>r?.store_path).filter(Boolean):[]));
  const rows=Object.entries(value.records);
  if(Object.hasOwn(value,"order")&&(!Array.isArray(value.order)||value.order.length!==rows.length||new Set(value.order).size!==rows.length||!value.order.every(p=>typeof p==="string"&&Object.hasOwn(value.records,p))))return false;
  return rows.length<=available.size&&rows.every(([p,r])=>playlistSongPath(p)&&available.has(p)&&!storeOnly.has(p)&&
    r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).every(k=>['youtube_id','download_id'].includes(k))&&
    typeof r.youtube_id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(r.youtube_id)&&
    (!Object.hasOwn(r,'download_id')||typeof r.download_id==='string'&&/^[A-Za-z0-9_-]{10,150}$/.test(r.download_id)));
}
function validateMasterCueEdit(master,rows,oldRows,manifest,durations){
  const available=new Set(manifest.files||[]);
  const duration=(durations.tracks||[]).find(t=>t.path===master)?.duration_ms;
  if(!playlistSongPath(master)||!available.has(master)||!Number.isSafeInteger(duration)||duration<=0||!Array.isArray(rows)||rows.length>100||rows.length===1)return false;
  if(Object.values(manifest.cueTracks||{}).some(list=>Array.isArray(list)&&list.some(c=>c?.store_path===master)))return false;
  const storeIds=list=>list.map(c=>c?.store_path||'').filter(Boolean);
  if(JSON.stringify(storeIds(rows))!==JSON.stringify(storeIds(oldRows||[])))return false;
  return rows.every((c,i)=>c&&typeof c.title==='string'&&c.title.trim().length>0&&c.title.length<=160&&Number.isSafeInteger(c.start_ms)&&c.start_ms>=0&&c.start_ms<duration&&(i===0?c.start_ms===0:c.start_ms>rows[i-1].start_ms)&&(!c.store_path||(playlistSongPath(c.store_path)&&available.has(c.store_path)&&c.store_path!==master)));
}
async function geManagePublicSettings(request,env,cors){
 if(!(await verifySession(env,bearer(request))))
  return json({ok:false,error:'Owner sign-in required. Sign in to Back Room.'},401,cors);
 try{
  const branch=env.GITHUB_BRANCH||'main',filePath='config/site-live.json';
  const upstream=await github(env,filePath+'?ref='+encodeURIComponent(branch),{method:'GET'});
  if(!upstream.ok)throw Error('Cannot load the latest GitHub settings (HTTP '+upstream.status+').');
  const file=await upstream.json();
  const current=JSON.parse(decodeGithubText(file.content||''));
  if(!validConfig(current))throw Error('Live website configuration is incomplete. Nothing was changed.');
  const snapshot={};
  for(const path of GE_PUBLIC_SAVE_PATHS)snapshot[path]=gePublicValue(current,path);
  if(request.method==='GET')return json({ok:true,settings:snapshot},200,cors);
  if(request.method!=='POST')return json({ok:false,error:'Method not allowed.'},405,cors);
  const body=await request.json().catch(()=>null);
  const changes=body?.changes,expected=body?.expected;
  if(!changes||typeof changes!=='object'||Array.isArray(changes)||
     !expected||typeof expected!=='object'||Array.isArray(expected))
    return json({ok:false,error:'Missing scoped save changes and previous values.'},400,cors);
  const keys=Object.keys(changes);
  if(!keys.length||keys.length>GE_PUBLIC_SAVE_PATHS.size||
     keys.some(key=>!GE_PUBLIC_SAVE_PATHS.has(key)||
       !Object.prototype.hasOwnProperty.call(expected,key)))
    return json({ok:false,error:'Only selected website settings can be saved.'},400,cors);
  for(const key of keys){
    if(JSON.stringify(gePublicValue(current,key))!==JSON.stringify(expected[key]??null))
      return json({ok:false,error:key+' changed on GitHub. Reload the published settings before saving.'},409,cors);
  }
  const next=structuredClone(current);
  for(const key of keys){
    const value=changes[key];
    if(key==='about'&&value?.copy!==undefined){
      const copy=value.copy;
      if(!copy||typeof copy!=='object'||Array.isArray(copy)||Object.keys(copy).length>100||!Object.entries(copy).every(([k,v])=>/^(language|background|clock|universe|offline|games|contact)\.[a-zA-Z0-9]+$/.test(k)&&typeof v==='string'&&v.length<=2000))
        return json({ok:false,error:'Invalid About section text.'},400,cors);
    }
    if(key==='albums'&&JSON.stringify(value?.publicPlaylists??null)!==JSON.stringify(current.albums?.publicPlaylists??null)){
      const mr=await github(env,'radio/manifest.json?ref='+encodeURIComponent(branch),{method:'GET'});
      if(!mr.ok)throw Error('Music catalog unavailable; album playlist unchanged.');
      const mf=await mr.json(),manifest=JSON.parse(decodeGithubText(mf.content||''));
      if(!validatePublishedAlbumRecords(value?.publicPlaylists,current.albums?.publicPlaylists,manifest))
        return json({ok:false,error:'Invalid album playlist, missing recording, or Store-only recording. Nothing saved.'},400,cors);
    }
    if(key==='visual'&&value?.sunEQ?.namedPresets!==undefined){
      const named=value.sunEQ.namedPresets,seen=new Set();
      const valid=Array.isArray(named)&&named.length<=100&&named.every(p=>{
        const n=p?.name,s=p?.snapshot,o=s?.overrides;
        if(typeof n!=='string'||!n.trim()||n!==n.trim()||n.length>80||seen.has(n)||!['spectrum','rainbow','aurora','rainbow-aurora'].includes(s?.effect)||s.blend!=='radio'||!Number.isFinite(s.reach)||s.reach<1||s.reach>100||!o||typeof o!=='object'||Array.isArray(o))return false;
        seen.add(n);
        return Object.entries(o).every(([mode,fields])=>['spectrum','rainbow','aurora'].includes(mode)&&fields&&typeof fields==='object'&&!Array.isArray(fields)&&Object.keys(fields).length<=64&&Object.entries(fields).every(([k,v])=>/^[a-z][A-Za-z0-9]{0,50}$/.test(k)&&!['constructor','prototype'].includes(k)&&Number.isFinite(v)&&Math.abs(v)<=100000));
      });
      if(!valid)return json({ok:false,error:'Invalid published EQ presets. Nothing saved.'},400,cors);
    }
    if(key==='videos'){
      const mr=await github(env,'radio/manifest.json?ref='+encodeURIComponent(branch),{method:'GET'});
      if(!mr.ok)throw Error('Music catalog unavailable; videos unchanged.');
      const mf=await mr.json(),manifest=JSON.parse(decodeGithubText(mf.content||''));
      if(!validateVideoRecords(value,manifest))return json({ok:false,error:'Invalid video IDs or recording paths. Nothing saved.'},400,cors);
    }
    if(key==='hiddenText'){
      const valid=value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.enabled==='boolean'&&typeof value.randomOrder==='boolean'&&['cursor','timed','both'].includes(value.revealMode)&&[['desktopCount',0,40],['mobileCount',0,40],['intervalSeconds',5,600],['durationSeconds',1,60],['revealRadius',1,30],['opacity',10,100]].every(([k,min,max])=>Number.isInteger(value[k])&&value[k]>=min&&value[k]<=max)&&Array.isArray(value.entries)&&value.entries.length<=200&&value.entries.every(e=>e&&typeof e.text==='string'&&e.text.trim().length>0&&e.text.length<=240&&typeof e.enabled==='boolean');
      if(!valid)return json({ok:false,error:'Invalid hidden text configuration.'},400,cors);
    }
    if(key==='music.radioPlaybackMode'&&!['shuffle','album'].includes(value))return json({ok:false,error:'Invalid radio playback mode.'},400,cors);
    if(key==='music.firstTrack'&&value===null){
      if(next.music&&typeof next.music==='object')delete next.music.firstTrack;
      continue;
    }
    if(value===null||typeof value!=='object'&&typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')
      return json({ok:false,error:'Invalid '+key+' value.'},400,cors);
    if(key.startsWith('music.')){
      if(!next.music||typeof next.music!=='object')next.music={};
      next.music[key.slice(6)]=structuredClone(value);
    }else next[key]=structuredClone(value);
  }
  if(!validConfig(next))return json({ok:false,error:'Incomplete website settings. Nothing saved.'},400,cors);
  next.version=Math.max(1,Number(next.version)||1);
  next.mode='live';next.publishedAt=new Date().toISOString();
  const contents=JSON.stringify(next,null,2)+'\n';
  if(contents.length>250000)return json({ok:false,error:'Public settings exceed the GitHub size limit.'},400,cors);
  const response=await github(env,filePath,{
    method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      message:'Back Room SAVE: publish scoped website settings ('+keys.join(', ')+')',
      content:utf8B64(contents),sha:file.sha,branch
    })
  });
  const saved=await response.json().catch(()=>({}));
  if(!response.ok||!saved.commit?.sha){
    if([409,422].includes(response.status))return json({ok:false,error:'GitHub changed during save. Reload and retry.'},409,cors);
    throw Error('GitHub rejected website save (HTTP '+response.status+'): '+String(saved.message||'Unknown error'));
  }
  const written={};for(const key of keys)written[key]=gePublicValue(next,key);
  return json({ok:true,commit:String(saved.commit.sha),saved:written},200,cors);
 }catch(error){return json({ok:false,error:String(error?.message||error).slice(0,260)},502,cors)}
}

const GE_UPLOAD_LIMIT=60*1024*1024;
const GE_AUDIO_TYPES={mp3:"audio/mpeg",m4a:"audio/mp4",wav:"audio/wav",ogg:"audio/ogg"};
// Owner-only PRIVATE R2 upload. Never writes to public GitHub or changes Radio.
async function handleMusicUpload(request,env,url,cors){
  if(!(await verifySession(env,bearer(request))))
    return json({ok:false,error:"Sign in through the private GE Back Room first."},401,cors);
  if(!env.GE_AUDIO_UPLOADS)
    return json({ok:false,error:"GE audio storage is not bound. Create private R2 bucket ge-audio-uploads and bind it as GE_AUDIO_UPLOADS to the Back Room publisher."},503,cors);
  if(request.method==="GET"){
    const results=[];
    let cursor;
    do{
      const items=await env.GE_AUDIO_UPLOADS.list({prefix:"staged/",limit:250,...(cursor?{cursor}:{})});
      results.push(...items.objects.map(x=>({key:x.key,bytes:x.size,uploaded:x.uploaded?.toISOString?.()||"",album:x.customMetadata?.album||"",name:x.customMetadata?.name||"",title:x.customMetadata?.title||"",status:"PRIVATE · STAGED"})));
      cursor=items.truncated?items.cursor:null;
    }while(cursor&&results.length<1000);
    return json({ok:true,items:results,total:results.length,storage:"GE AUDIO · PRIVATE R2"},200,cors);
  }
  if(request.method!=="POST")return json({ok:false,error:"Upload only supports GET or POST."},405,cors);
  const album=String(url.searchParams.get("album")||"").trim();
  const name=String(url.searchParams.get("name")||"").trim();
  const title=String(url.searchParams.get("title")||"").trim();
  const declared=Number(url.searchParams.get("bytes"));
  const ext=name.split(".").pop().toLowerCase();
  if(!/^Grand Element - (?:[0-9]{4} - [a-zA-Z0-9][a-zA-Z0-9 _().&-]{0,80}|Singles)$/.test(album)||
     name.length>180||!name||name.includes("/")||name.includes("\\")||!Object.hasOwn(GE_AUDIO_TYPES,ext)||
     !title||title.length>180||!Number.isSafeInteger(declared)||declared<1||declared>GE_UPLOAD_LIMIT)
    return json({ok:false,error:"Enter a valid album and title, then choose one audio file (MP3, M4A, WAV, OGG; maximum 60 MB)."},400,cors);
  const length=Number(request.headers.get("Content-Length")||0);
  if(length&&length!==declared)
    return json({ok:false,error:"Upload size does not match the selected file."},400,cors);
  if(!request.body)return json({ok:false,error:"Empty upload. No file was saved."},400,cors);
  // Every upload has an immutable key. This deliberately cannot overwrite an existing master.
  const uid=crypto.randomUUID();
  const key="staged/"+uid+"/"+name.replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/^\.+/,"").slice(0,155);
  const mime=GE_AUDIO_TYPES[ext];
  const stored=await env.GE_AUDIO_UPLOADS.put(key,request.body,{
    httpMetadata:{contentType:mime},
    customMetadata:{album,name,title,origin:"ge-backroom-album-upload"},
  });
  if(!stored)return json({ok:false,error:"Cloud storage did not confirm the upload."},503,cors);
  if(stored.size!==declared){
    await env.GE_AUDIO_UPLOADS.delete(key);
    return json({ok:false,error:"Uploaded file length was incomplete; discarded the incomplete private copy."},422,cors);
  }
  const receipt={id:"music-"+uid,album_folder:album,track_title:title,original_filename:name,storage_key:key,media_type:mime,bytes:stored.size};
  const saved=await geVaultBridge(env,"/v1/admin/music-assets","POST",{asset:receipt});
  // Never delete a successfully uploaded original if Vault indexing is down.
  // The authenticated R2 listing retains the receipt for safe reconciliation.
  return json({ok:true,stored:true,private:true,storage_key:key,bytes:stored.size,
    vault_saved:saved.status===200&&saved.data?.ok===true,
    warning:saved.status===200&&saved.data?.ok===true?"":"Private audio saved; Vault catalog receipt is still pending. Do not re-upload.",
    asset_id:receipt.id},saved.status===200&&saved.data?.ok===true?200:202,cors);
}
// Finance diagnostics use the existing private bridge, with a strict
// allowlist. No raw upstream body, error, URL, token or customer record is exported.
const FINANCE_DIAGNOSTIC_KEYS=["database_binding","database_read","orders_schema","journal_schema","journal_guards","recovery_schema","backup_schema","backup_agent_secret","backup_proof","recovery_enabled","email_api_key","email_sender","recovery_rate_secret","btcpay_url","btcpay_store","btcpay_api_key","btcpay_webhook_secret","aqua_receiving_verified","financial_records_audited","delivery_audited","digital_delivery_ready","radio_access_ready","gear_fulfillment_ready","cover_license_verified","payments_enabled","payment_gate","customer_details_schema","aqua_balance_read"];
const FINANCE_DIAGNOSTIC_STATES=new Set(["pass","missing","disabled","unverified","failed","not_checked","stale"]);
async function financeBridgeDiagnostic(env){
 const checks={
  publisher_finance_binding:env.GE_FINANCE?.fetch?'pass':'missing',
  publisher_finance_secret:env.FINANCE_ADMIN_TOKEN?'pass':'missing',
  payment_worker_reachable:'not_checked',
  payment_worker_auth:'not_checked',
  payment_worker_diagnostic:'not_checked'
 };
 let upstreamHttp=null;
 if(checks.publisher_finance_binding==='pass'&&checks.publisher_finance_secret==='pass'){
  try{
   const response=await env.GE_FINANCE.fetch('https://ge-finance.internal/internal/finance?diagnostic=1',{headers:{Authorization:'Bearer '+env.FINANCE_ADMIN_TOKEN}});
   upstreamHttp=response.status;checks.payment_worker_reachable='pass';
   checks.payment_worker_auth=response.status===401||response.status===403?'failed':response.ok?'pass':'unverified';
   const data=await response.json().catch(()=>null);
   if(response.ok&&data?.diagnosticVersion===1&&data?.checks){
    checks.payment_worker_diagnostic='pass';
    for(const key of FINANCE_DIAGNOSTIC_KEYS){const value=data.checks[key];checks[key]=FINANCE_DIAGNOSTIC_STATES.has(value)?value:'not_checked';}
   }else checks.payment_worker_diagnostic='failed';
  }catch(_e){checks.payment_worker_reachable='failed';}
 }
 for(const key of FINANCE_DIAGNOSTIC_KEYS)if(!Object.hasOwn(checks,key))checks[key]='not_checked';
 return {ok:true,diagnosticVersion:1,upstreamHttp,checks};
}

const sampleLink=(()=>{
// Owner-only, fixed Meta hosts. The caller must authenticate before invoking this route.
// No downloading of other sites or authenticated music. Do not log credentials or source URLs.
const MAX_BYTES=24*1024*1024;
const pageHosts=new Set(['facebook.com','www.facebook.com','m.facebook.com','fb.watch']);
function allowed(raw,kind){
  try{const u=new URL(raw),h=u.hostname;
    if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
    return kind==='page'?pageHosts.has(h):kind==='graph'?h==='graph.facebook.com':h==='fbcdn.net'||h.endsWith('.fbcdn.net')||h.endsWith('.fbsbx.com');
  }catch{return false}
}
function videoId(raw){
  const u=new URL(raw),m=u.pathname.match(/\/(?:videos|reel|reels)\/(\d{1,30})(?:\/|$)/),q=u.searchParams.get('v')||'';
  return m?.[1]||(/^\d{1,30}$/.test(q)?q:null);
}
class LinkError extends Error{constructor(message,status=422){super(message);this.status=status}}
async function safeFetch(url,kind,fetcher,headers={}){
  for(let i=0;i<5;i++){
    if(!allowed(url,kind))throw new LinkError('Facebook redirected outside its authorized service.');
    const response=await fetcher(url,{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(25000)});
    if(![301,302,303,307,308].includes(response.status))return {response,url};
    const location=response.headers.get('Location');await response.body?.cancel();
    if(!location)throw new LinkError('Facebook returned an incomplete redirect.');
    url=new URL(location,url).href;
  }
  throw new LinkError('Facebook redirected too many times.');
}
const clean=(v,n)=>String(v??'').slice(0,n);
function bounded(body,cap){
  let total=0;
  return body.pipeThrough(new TransformStream({transform(chunk,controller){
    total+=chunk.byteLength;if(total>cap)throw new Error('Video exceeds import limit');
    controller.enqueue(chunk);
  }}));
}
return async function sampleLink(request,env,cors,json,fetcher=fetch){
 try{
   const length=Number(request.headers.get('Content-Length')||0);
   if(length>8192)throw new LinkError('Request too large.',413);
   const reader=request.body?.getReader();if(!reader)throw new LinkError('Missing request body.',400);
   const chunks=[];let size=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new LinkError('Request too large.',413)}chunks.push(value)}}finally{reader.releaseLock()}
   let data;try{data=JSON.parse(await new Blob(chunks).text())}catch{throw new LinkError('Invalid request.',400)}
   if(data?.authorized!==true||typeof data.url!=='string'||data.url.length>2048||!allowed(data.url,'page'))throw new LinkError('Confirm authorized non-music video and enter an HTTPS Facebook link.',400);
   // A session-only token is optional; prefer the configured server-side secret.
   const token=env.GE_META_ACCESS_TOKEN||data.metaToken;
   if(typeof token!=='string'||!token||token.length>4096)throw new LinkError('Meta access not configured. Open Advanced to connect an authorized Meta token.',428);
   if(!/^[A-Za-z0-9._|\-]+$/.test(token))throw new LinkError('Invalid Meta access token.',400);
   let id=videoId(data.url);
   if(!id){
     const page=await safeFetch(data.url,'page',fetcher);await page.response.body?.cancel();
     id=videoId(page.url);
     if(!id)throw new LinkError('Facebook share link did not resolve to a video ID. Open the video and copy its canonical /reel/, /videos/ or /watch?v= link.');
   }
   const version=env.GE_META_GRAPH_VERSION||'v23.0';
   if(!/^v\d+\.\d+$/.test(version))throw new LinkError('Meta API configuration unavailable.',503);
   const endpoint='https://graph.facebook.com/'+version+'/'+id+'?fields=id,name,description,created_time,source,from';
   const {response:graph}=await safeFetch(endpoint,'graph',fetcher,{Authorization:'Bearer '+token});
   if(!graph.ok){await graph.body?.cancel();throw new LinkError('Meta denied access to the video (HTTP '+graph.status+'). Confirm the token can access this specific video.',422)}
   const meta=await new Response(bounded(graph.body,1024*1024)).json();
   if(!allowed(meta?.source,'media'))throw new LinkError('Meta did not provide a downloadable video for this link.');
   const {response:media}=await safeFetch(meta.source,'media',fetcher);
   if(!media.ok||!media.body){await media.body?.cancel();throw new LinkError('Facebook media download failed (HTTP '+media.status+').',502)}
   const type=(media.headers.get('Content-Type')||'').split(';')[0].toLowerCase();
   const bytes=Number(media.headers.get('Content-Length')||0);
   if(!['video/mp4','application/octet-stream'].includes(type)){await media.body.cancel();throw new LinkError('Facebook returned a webpage or unsupported video, not MP4.')}
   if(bytes>MAX_BYTES){await media.body.cancel();throw new LinkError('Video exceeds the 24 MB mobile import limit.',413)}
   const metadata={title:clean(meta.name||'Facebook video '+id,220),creator:clean(meta.from?.name,180),description:clean(meta.description,1000),createdAt:clean(meta.created_time,80),videoId:id};
   const encoded=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(metadata))));
   const headers={'Content-Type':'video/mp4','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-GE-Sample-Metadata':encoded,'Access-Control-Expose-Headers':'X-GE-Sample-Metadata','Vary':'Origin'};
   if(cors)headers['Access-Control-Allow-Origin']=cors;
   if(bytes>0)headers['Content-Length']=String(bytes);
   return new Response(bounded(media.body,MAX_BYTES),{status:200,headers});
 }catch(e){return json({ok:false,error:e instanceof LinkError?e.message:'Facebook media retrieval failed or timed out.'},e instanceof LinkError?e.status:502,cors)}
}

})();

// Owner-only ephemeral control relay. WebSocket hibernation means idle clients
// do not need HTTP polling or a continuously running Worker.
const SAMPLE_REMOTE_PROTOCOL='ge-samples-v1';
const remoteCommandTypes=new Set(['select','play','pause','stop','previous','next','level','fx','voiceEQ','comp']);
function validRemoteCommand(m){
  if(!m||m.type!=='command'||typeof m.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(m.id)||!remoteCommandTypes.has(m.action))return false;
  if(m.action==='select')return Number.isSafeInteger(m.value)&&m.value>0;
  if(m.action==='level'||m.action==='comp')return typeof m.value==='number'&&Number.isFinite(m.value)&&m.value>=0&&m.value<=(m.action==='level'?150:100);
  if(m.action==='fx'||m.action==='voiceEQ')return typeof m.value==='boolean';
  return true;
}
export class SampleRemoteRelay {
  constructor(ctx){this.ctx=ctx}
  send(ws,message){try{ws.send(JSON.stringify(message))}catch(_){}}
  active(role){return this.ctx.getWebSockets(role).filter(ws=>{
    const a=ws.deserializeAttachment();if(a?.expires>Date.now()&&ws.readyState===1)return true;
    try{ws.close(1000,'Session expired')}catch(_){}return false;
  })}
  tellControllers(message){for(const ws of this.active('remote'))this.send(ws,message)}
  async fetch(request){
    const role=request.headers.get('X-GE-Remote-Role'),expires=Number(request.headers.get('X-GE-Remote-Expires'));
    if(!['host','remote'].includes(role)||!(expires>Date.now())||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Unauthorized',{status:401});
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];
    if((role==='host'&&this.active('host').length)||this.active('remote').length>=8&&role==='remote'){
      this.ctx.acceptWebSocket(server,['rejected']);
      this.send(server,{type:'error',error:role==='host'?'Another host is already connected.':'Too many remote controllers.'});server.close(1000,'Connection limit');
    }else{
      this.ctx.acceptWebSocket(server,[role]);
      server.serializeAttachment({role,expires,client:crypto.randomUUID()});
      this.send(server,{type:'connected',role});
      if(role==='remote'){
        const host=this.active('host')[0];this.send(server,{type:'host',online:!!host});
        if(host)this.send(host,{type:'snapshot'});
      }else{
        this.tellControllers({type:'host',online:true});this.send(server,{type:'snapshot'});
      }
    }
    return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':SAMPLE_REMOTE_PROTOCOL}});
  }
  webSocketMessage(ws,raw){
    const a=ws.deserializeAttachment();
    if(!a||a.expires<=Date.now()){ws.close(1000,'Session expired');return}
    if(typeof raw!=='string'||raw.length>(a.role==='host'?524288:1024)){ws.close(1009,'Message too large');return}
    let m;try{m=JSON.parse(raw)}catch(_){return}
    if(a.role==='remote'){
      if(m?.type==='snapshot'){const host=this.active('host')[0];if(host)this.send(host,m);else this.send(ws,{type:'host',online:false});return}
      if(!validRemoteCommand(m)){this.send(ws,{type:'error',error:'Invalid sample command'});return}
      const host=this.active('host')[0];
      if(!host){this.send(ws,{type:'ack',id:m.id,ok:false,error:'Playback host offline'});return}
      this.send(host,{type:'command',id:m.id,action:m.action,value:m.value,client:a.client,expires:Date.now()+10000});
    }else if(a.role==='host'){
      if(m?.type==='state'||m?.type==='catalog'){
        this.tellControllers(m);
      }else if(m?.type==='ack'&&typeof m.id==='string'&&typeof m.client==='string'){
        const target=this.active('remote').find(s=>s.deserializeAttachment()?.client===m.client);
        if(target)this.send(target,{type:'ack',id:m.id,ok:m.ok===true,error:String(m.error||'').slice(0,200)});
      }
    }
  }
  webSocketClose(ws){if(ws.deserializeAttachment()?.role==='host'&&!this.active('host').some(s=>s!==ws))this.tellControllers({type:'host',online:false})}
  webSocketError(ws){try{ws.close(1011,'Connection lost')}catch(_){};this.webSocketClose(ws)}
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const origin=request.headers.get('Origin')||'';
    if(request.method==='OPTIONS'){
      if(!allowedOrigin(origin))return new Response(null,{status:403});
      return new Response(null,{status:204,headers:{
        'Access-Control-Allow-Origin':origin,'Vary':'Origin',
        'Access-Control-Allow-Headers':'Content-Type, Authorization',
        'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
        'Access-Control-Max-Age':'600'
      }});
    }
    if(origin&&!allowedOrigin(origin))return json({ok:false,error:'Origin not allowed.'},403,'');
    const cors=allowedOrigin(origin)?origin:'';
    const appReady=!!(env.GITHUB_APP_ID&&env.GITHUB_APP_INSTALLATION_ID&&env.GITHUB_APP_PRIVATE_KEY);
    const configured=!!(env.BACKROOM_PASSWORD&&env.SESSION_SECRET&&(appReady||env.GITHUB_TOKEN));

    if(url.pathname==='/health'&&request.method==='GET'){
      // Controlled live end-to-end diagnostic. No records, code names or secrets
      // ever leave the Publisher. This tests the ACTUAL authenticated list
      // handler rather than merely checking whether a Worker responds.
      if(url.searchParams.get('diagnose')==='access-codes'){
        const upstream=await geVaultBridge(env,'/v1/admin/access-codes');
        const readable=upstream.status===200&&upstream.data?.ok===true&&
          Array.isArray(upstream.data?.items);
        return json({
          ok:readable,access_codes_readable:readable,
          upstream_http_status:upstream.status,
          publisher_configured:configured,
          vault_service_bound:!!env.GE_VAULT?.fetch
        },readable?200:503,cors);
      }
      let vaultProbe={bound:!!env.GE_VAULT?.fetch,reachable:false,access_codes_ready:false};
      if(vaultProbe.bound){
        try{
          const health=await env.GE_VAULT.fetch(new Request('https://vault.grandelement.com/health'));
          const report=await health.json();
          vaultProbe.reachable=health.ok&&report?.ok===true;
          vaultProbe.access_codes_ready=vaultProbe.reachable&&report?.access_codes_ready===true;
        }catch(error){console.error('GE Vault health probe failed',String(error?.name||'Error'))}
      }
      return json({ok:true,configured,playlist_storage:'GITHUB',github_playlists_endpoint:true,
        catalog_routing_api:2,sample_link_api:1,sample_remote_api:env.SAMPLE_REMOTE?1:0,manifest_rebuild_available:true,
        access_codes_bridge_configured:!!(env.VAULT_ACCESS_CODES_TOKEN||env.VAULT_ADMIN_TOKEN),
        vault_service_bound:vaultProbe.bound,
        vault_reachable:vaultProbe.reachable,
        vault_access_codes_ready:vaultProbe.access_codes_ready},200,cors);
    }
    const arrivalFields={"stars":[1800,0,10000],"sunFade":[1800,100,10000],"sunEnd":[18000,1000,60000],"approach":[20400,1000,90000],"enter":[2500,100,15000],"sunScale":[0.76,0.1,3],"sunTravel":[0.64,0.1,2],"bank":[0.72,0.1,0.95],"planetScale":[0.85,0.1,3],"planetFade":[700,100,10000],"panelFade":[1200,100,10000],"panelOut":[500,100,10000]};
function arrivalSettings(input={}){const out={};for(const [k,[d,min,max]] of Object.entries(arrivalFields)){const v=input[k]??d;if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid '+k);out[k]=v;}if(out.sunEnd<=out.stars+out.sunFade||out.approach<out.sunEnd)throw Error('Sun movement must finish before approach ends');return out;}

    if(url.pathname==='/public/arrival-settings'&&request.method==='GET'||url.pathname==='/manage/arrival-settings'&&['GET','POST'].includes(request.method)){
      const owner=url.pathname.startsWith('/manage/');
      if(owner&&!(await verifySession(env,bearer(request))))return json({ok:false,error:'Owner sign-in required'},401,cors);
      const read=await geVaultBridge(env,'/v1/effect-presets?surface=album-arrival');
      if(read.status!==200)return json({ok:false,error:'Vault unavailable'},503,cors);
      const albumKey=(url.searchParams.get('album')||'').toLowerCase().replace(/[^a-z0-9]/g,'');
      if(!['fundamentalgroove','trio','live','sessionsi','sessionsii','intergy','love','soul','spirit','fire','aether','singles'].includes(albumKey))return json({ok:false,error:'Invalid album'},400,cors);
      const presetName='Published arrival '+albumKey;
      const item=read.data.items?.find(x=>x.name===presetName);
      let current;try{current=arrivalSettings(item?.settings?.current)}catch(_){current=arrivalSettings()}
      if(request.method==='GET')return json({ok:true,settings:current,...(owner?{previous:item?.settings?.previous||current}:{})},200,{...cors,'Cache-Control':'no-store'});
      try{const body=await request.json();const settings=arrivalSettings(body.settings);const result=await geVaultBridge(env,'/v1/effect-presets','POST',{surface:'album-arrival',name:presetName,settings:{current:settings,previous:current}});if(result.status!==200&&result.status!==201)return json({ok:false,error:'Vault save failed'},502,cors);return json({ok:true,settings,previous:current},200,cors)}catch(e){return json({ok:false,error:String(e.message)},400,cors)}
    }
    if(!configured)return json({ok:false,error:'Publisher secrets are not configured.'},503,cors);
    if(url.pathname==='/manage/sample-remote'){
      if(!allowedOrigin(origin))return json({ok:false,error:'Studio origin required'},403,cors);
      const protocols=(request.headers.get('Sec-WebSocket-Protocol')||'').split(',').map(p=>p.trim());
      const tok=protocols[1]||bearer(request);
      if(!(await verifySession(env,tok)))return json({ok:false,error:'Owner sign-in required'},401,cors);
      if(!env.SAMPLE_REMOTE)return json({ok:false,error:'Remote relay not deployed'},503,cors);
      const role=url.searchParams.get('role');
      if(request.method!=='GET'||request.headers.get('Upgrade')?.toLowerCase()!=='websocket'||protocols[0]!==SAMPLE_REMOTE_PROTOCOL||!['host','remote'].includes(role))return json({ok:false,error:'WebSocket role required'},400,cors);
      const expires=JSON.parse(dec.decode(fromB64url(tok.split('.')[0]))).exp;
      const headers=new Headers({'Upgrade':'websocket','X-GE-Remote-Role':role,'X-GE-Remote-Expires':String(expires)});
      const id=env.SAMPLE_REMOTE.idFromName('studio-owner');
      return env.SAMPLE_REMOTE.get(id).fetch(new Request('https://sample-remote.internal/connect',{headers}));
    }
    if(url.pathname==='/manage/sample-link'&&request.method==='POST'){
      if(!(await verifySession(env,bearer(request))))return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      return sampleLink(request,env,cors,json);
    }


    if(url.pathname==='/manage/music/uploads'&&['GET','POST'].includes(request.method)){
      try{return await handleMusicUpload(request,env,url,cors)}
      catch(error){return json({ok:false,error:"Private audio transfer failed: "+String(error?.message||error).slice(0,170)},503,cors)}
    }

    if(url.pathname==='/login'&&request.method==='POST'){
      let body={};try{body=await request.json()}catch(_e){}
      const a=await sha256(String(body.password||'')),b=await sha256(env.BACKROOM_PASSWORD);
      if(!sameBytes(a,b)){
        await new Promise(r=>setTimeout(r,650));
        return json({ok:false,error:'Incorrect password.'},401,cors);
      }
      return json({ok:true,token:await makeSession(env),expiresHours:12},200,cors);
    }


    if(url.pathname==='/manage/public-config'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      try{
        const branch=env.GITHUB_BRANCH||'main';
        const response=await github(env,'config/site-live.json?ref='+encodeURIComponent(branch),{method:'GET'});
        if(!response.ok)throw Error('GitHub settings read refused (HTTP '+response.status+').');
        const file=await response.json();
        const config=JSON.parse(decodeGithubText(file.content||''));
        if(!validConfig(config))throw Error('Published GitHub configuration is incomplete.');
        return json({ok:true,config},200,cors);
      }catch(error){
        return json({ok:false,error:String(error?.message||error).slice(0,180)},503,cors);
      }
    }

    if(url.pathname==='/manage/github-health'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      // Test a real GitHub API read, not only the presence of Worker secrets.
      // Do not expose credentials, user account data, or repository contents.
      try{
        const hasApp=!!(env.GITHUB_APP_ID&&env.GITHUB_APP_INSTALLATION_ID&&env.GITHUB_APP_PRIVATE_KEY);
        const hasFallback=!!env.GITHUB_TOKEN;
        const path='config/site-live.json?ref='+encodeURIComponent(env.GITHUB_BRANCH||'main');
        const test=await github(env,path,{method:'GET'});
        const ok=test.ok;
        // A successful generic read can be rescued by the expiring legacy PAT.
        // Explicitly verify the App using an isolated environment without it.
        let appReadVerified=false,appReadHttp=null,appReadError='';
        if(hasApp){
          try{
            const appOnly=await github({...env,GITHUB_TOKEN:undefined},path,{method:'GET'});
            appReadVerified=appOnly.ok;
            appReadHttp=appOnly.status;
          }catch(error){
            // Credential errors from our own code contain no secrets or tokens.
            appReadVerified=false;
            appReadError=String(error?.message||'GitHub App authorization failed').slice(0,160);
          }
        }
        return json({ok,github_ready:ok,github_http:test.status,
          server_credential_configured:hasApp||hasFallback,
          credential_mode:hasApp?'github_app'+(hasFallback?'+fallback':''):hasFallback?'server_token':'missing',
          app_read_verified:appReadVerified,app_read_http:appReadHttp,app_read_error:appReadError,
          legacy_token_configured:hasFallback,
          action:!ok?'repair GitHub publisher authorization':
            !appReadVerified?'install or repair GitHub App; legacy token is not a permanent solution':
            hasFallback?'test a real App-only write/readback before removing the legacy token':
            'renewable GitHub App read verified; verify a real write/readback'},ok?200:503,cors);
      }catch(error){
        return json({ok:false,github_ready:false,server_credential_configured:!!(env.GITHUB_TOKEN||
          (env.GITHUB_APP_ID&&env.GITHUB_APP_INSTALLATION_ID&&env.GITHUB_APP_PRIVATE_KEY)),
          error:String(error?.message||error).slice(0,180)},503,cors);
      }
    }

    // Authenticated, App-only end-to-end write and readback proof.
    // Uses an isolated canary file, never live settings, playlists, or Vault.
    if(url.pathname==='/manage/github-write-verify'&&request.method==='POST'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      const appEnv={...env,GITHUB_TOKEN:undefined};
      const branch=appEnv.GITHUB_BRANCH||'main';
      const path='config/backroom-github-connection-check.json';
      const refPath=path+'?ref='+encodeURIComponent(branch);
      let stage='canary_read';
      try{
        const existing=await github(appEnv,refPath,{method:'GET'});
        if(!existing.ok&&existing.status!==404)
          return json({ok:false,stage:'canary_read',github_http:existing.status,
            error:'GitHub App cannot read its verification file.'},503,cors);
        let oldSha='';
        if(existing.ok){
          const file=await existing.json();
          oldSha=String(file.sha||'');
          const previous=JSON.parse(decodeGithubText(file.content||'')); 
          const checkedAt=String(previous.checkedAt||'');
          const age=Date.now()-Date.parse(checkedAt);
          // One real write per day is enough; don't launch an entire website
          // deployment on every owner login. Readback still runs each login.
          if(previous.version===1&&Number.isFinite(age)&&age>=0&&age<86400000)
            return json({ok:true,app_only:true,readback_verified:true,
              previous:true,checkedAt,file_sha:oldSha},200,cors);
        }
        stage='canary_write';
        const marker=crypto.randomUUID();
        const checkedAt=new Date().toISOString();
        const payload=JSON.stringify({version:1,checkedAt,marker},null,2)+'\n';
        const body={message:'Verify Back Room GitHub App write and readback',
          content:utf8B64(payload),branch};
        if(oldSha)body.sha=oldSha;
        const update=await github(appEnv,path,{
          method:'PUT',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(body)
        });
        if(!update.ok)
          return json({ok:false,stage,github_http:update.status,
            error:'GitHub App could not create or update verification file.'},503,cors);
        const saved=await update.json().catch(()=>({}));
        stage='canary_readback';
        const readback=await github(appEnv,refPath,{method:'GET'});
        if(!readback.ok)
          return json({ok:false,stage,github_http:readback.status,
            error:'Write completed, but GitHub could not confirm readback.'},503,cors);
        const file=await readback.json().catch(()=>({}));
        if(decodeGithubText(file.content||'')!==payload)
          return json({ok:false,stage,error:'GitHub readback differs from written verification.'},503,cors);
        return json({ok:true,app_only:true,readback_verified:true,
          commit:String(saved.commit?.sha||''),checkedAt},200,cors);
      }catch(error){
        return json({ok:false,stage,
          error:String(error?.message||'GitHub App write verification failed').slice(0,160)},503,cors);
      }
    }

    if(url.pathname==='/session'&&request.method==='GET'){
      const ok=await verifySession(env,bearer(request));
      return json({ok},ok?200:401,cors);
    }

    if(url.pathname==='/presets'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))return json({ok:false,error:'Sign in again.'},401,cors);
      try{
        const {store}=await readPresetStore(env);
        return json({ok:true,presets:store.presets||[]},200,cors);
      }catch(error){
        return json({ok:false,error:String(error?.message||error)},502,cors);
      }
    }

    if(url.pathname==='/presets'&&request.method==='POST'){
      if(!(await verifySession(env,bearer(request))))return json({ok:false,error:'Sign in again.'},401,cors);
      let body={};try{body=await request.json()}catch(_e){return json({ok:false,error:'Invalid JSON.'},400,cors)}
      try{
        if(body?.action==='save'){
          const result=await savePreset(env,body.preset);
          return json({ok:true,presets:result.presets,commit:result.commit,saved:result.preset},200,cors);
        }
        if(body?.action==='delete'){
          const id=String(body.id||'');
          if(!id)return json({ok:false,error:'Choose a preset.'},400,cors);
          const result=await deletePreset(env,id);
          return json({ok:true,presets:result.presets,commit:result.commit},200,cors);
        }
        return json({ok:false,error:'Unknown preset action.'},400,cors);
      }catch(error){
        return json({ok:false,error:String(error?.message||error)},502,cors);
      }
    }


    if(url.pathname==='/manage/player-profile'&&['GET','POST'].includes(request.method)){
      return handlePlayerProfile(request,env,cors);
    }

    if(url.pathname==='/manage/github-playlists'&&['GET','POST'].includes(request.method)){
      return handleGithubPlaylists(request,env,cors);
    }

    // Fan identities require the FULL Vault admin credential, not the
    // narrower Access Codes bridge token. Only the owner may link records.
    if(url.pathname==='/manage/vault-reconnect'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Owner sign-in expired. Sign in again.'},401,cors);
      const checks={publisher_configured:configured,service_binding:!!env.GE_VAULT?.fetch,
        admin_token_configured:!!String(env.VAULT_ADMIN_TOKEN||'').trim()};
      try{
        const health=env.GE_VAULT?.fetch
          ?await env.GE_VAULT.fetch('https://vault.grandelement.com/health')
          :await fetch('https://vault.grandelement.com/health');
        const h=await health.json().catch(()=>({}));
        checks.vault_http=health.status;
        checks.vault_ready=health.ok&&h.ok===true&&h.storage==='READY';
        checks.access_tables_ready=h.access_codes_ready===true;
      }catch(_){checks.vault_ready=false;checks.vault_http=0}
      checks.scoped_bridge_configured=!!String(env.VAULT_ACCESS_CODES_TOKEN||env.VAULT_ADMIN_TOKEN||'').trim();
      if(checks.scoped_bridge_configured){
        const fan=await geVaultBridge(env,'/v1/admin/fan-geography?period=24h&country=ALL');
        checks.fan_analytics_http=fan.status;
        checks.fan_analytics_readable=fan.status===200&&fan.data?.ok===true;
        const codes=await geVaultBridge(env,'/v1/admin/access-codes');
        checks.access_codes_http=codes.status;
        checks.access_codes_readable=codes.status===200&&codes.data?.ok===true&&Array.isArray(codes.data.items);
        const playlists=await geVaultBridge(env,'/v1/admin/fan-playlists');
        checks.fan_playlists_http=playlists.status;
        checks.fan_playlists_readable=playlists.status===200&&playlists.data?.ok===true&&Array.isArray(playlists.data.items);
      }else{
        checks.fan_analytics_readable=false;checks.access_codes_readable=false;
        checks.fan_playlists_readable=false;
      }
      const ok=checks.publisher_configured&&checks.service_binding&&checks.vault_ready&&
        checks.scoped_bridge_configured&&checks.fan_analytics_readable&&
        checks.access_codes_readable&&checks.fan_playlists_readable;
      return json({ok,checks,read_only:true,
        advice:ok?'Private Vault connection verified. No configuration changes needed.':
        'A failed check needs configuration, deployment, or permission repair. No secrets or data were changed.'},200,cors);
    }
    if(url.pathname==='/manage/fan-geography'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Back Room sign-in required.'},401,cors);
      if(!String(env.VAULT_ACCESS_CODES_TOKEN||env.VAULT_ADMIN_TOKEN||'').trim())
        return json({ok:false,error:'Scoped Vault bridge is not configured.'},503,cors);
      const allowed=new URLSearchParams();
      for(const name of ['period','country','state','event','page']){
        const value=url.searchParams.get(name);
        if(value)allowed.set(name,value.slice(0,100));
      }
      const upstream=await geVaultBridge(env,'/v1/admin/fan-geography?'+allowed.toString());
      return json(upstream.data,upstream.status,cors);
    }
    if(url.pathname==='/manage/fan-visitors'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      if(!String(env.VAULT_ACCESS_CODES_TOKEN||env.VAULT_ADMIN_TOKEN||'').trim())
        return json({ok:false,error:'Scoped Fan Vault credential missing.'},503,cors);
      const allowed=new URLSearchParams();
      for(const name of ['period','country','state','event','page','anon_id']){
        const value=url.searchParams.get(name);
        if(value)allowed.set(name,value.slice(0,name==='anon_id'?160:100));
      }
      const upstream=await geVaultBridge(env,'/v1/admin/fan-visitors?'+allowed.toString());
      return json(upstream.data,upstream.status,cors);
    }
    if(url.pathname==='/manage/fan-playlists'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      if(!String(env.VAULT_ACCESS_CODES_TOKEN||env.VAULT_ADMIN_TOKEN||'').trim())
        return json({ok:false,error:'Scoped Vault bridge is not configured on Publisher.'},503,cors);
      const upstream=await geVaultBridge(env,'/v1/admin/fan-playlists');
      return json(upstream.data,upstream.status,cors);
    }
    if(url.pathname==='/manage/fan-access'&&['GET','POST'].includes(request.method)){
      if(!(await verifySession(env,bearer(request))))
        return json({ok:false,error:'Sign in to the Back Room again.'},401,cors);
      if(!String(env.VAULT_ACCESS_CODES_TOKEN||env.VAULT_ADMIN_TOKEN||'').trim())
        return json({ok:false,error:'Fan directory bridge credentials are not configured.'},503,cors);
      let body=null;
      if(request.method==='POST'){
        try{body=await request.json()}catch(_){return json({ok:false,error:'Invalid fan assignment request.'},400,cors)}
        if(!['assign','label','create'].includes(body?.action))return json({ok:false,error:'Unknown fan assignment action.'},400,cors);
      }
      const period=url.searchParams.get('period')||'24h';
      if(request.method==='GET'&&!['1h','24h','7d'].includes(period))
        return json({ok:false,error:'Invalid fan activity period.'},400,cors);
      const path='/v1/admin/fan-access'+(request.method==='GET'?'?period='+period:'');
      const upstream=await geVaultBridge(env,path,request.method,body);
      return json(upstream.data,upstream.status,cors);
    }
    if((url.pathname==='/manage/playlists'||url.pathname==='/manage/access-codes')&&['GET','POST'].includes(request.method)){
      if(!(await verifySession(env,bearer(request))))return json({ok:false,error:'Sign in to the Back Room again.'},401,cors);
      const isPlaylists=url.pathname==='/manage/playlists';
      if(request.method==='GET'){
        const upstream=await geVaultBridge(env,isPlaylists?'/v1/playlists':'/v1/admin/access-codes');
        return json(upstream.data,upstream.status,cors);
      }
      let body={};try{body=await request.json()}catch(_e){return json({ok:false,error:'Invalid request.'},400,cors)}
      if(isPlaylists){
        const action=String(body.action||'');
        if(action==='save'){
          const p=body.playlist||{};
          const name=String(p.name||'').trim().slice(0,100);
          if(!name)return json({ok:false,error:'Enter a playlist name.'},400,cors);
          const tracks=Array.isArray(p.tracks)?p.tracks.slice(0,500):[];
          if(!tracks.length)return json({ok:false,error:'Choose at least one track.'},400,cors);
          const validated=tracks.map(x=>({track_path:String(x.track_path||'').slice(0,600),track_title:String(x.track_title||'').slice(0,300),album:String(x.album||'').slice(0,160)}));
          if(validated.some(x=>!x.track_path.startsWith('ge-music/music/')))return json({ok:false,error:'Only GE Music tracks can be used.'},400,cors);
          // GE Vault owns playlist visibility. Only authenticated Back Room
          // sessions can set this flag; a public browser cannot publish lists.
          const payload={id:String(p.id||'').slice(0,100),name,tracks:validated,
            active:!!p.active,locked:!!p.locked,notes:String(p.notes||'').slice(0,500),
            metadata:{source:'ge-vault',public:!!p.public}};
          const upstream=await geVaultBridge(env,'/v1/playlists','PUT',payload);
          return json(upstream.data,upstream.status,cors);
        }
        if(action==='delete'){
          const id=String(body.id||'');
          if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))return json({ok:false,error:'Invalid playlist identifier.'},400,cors);
          const upstream=await geVaultBridge(env,'/v1/playlists/'+encodeURIComponent(id),'DELETE');
          return json(upstream.data,upstream.status,cors);
        }
        return json({ok:false,error:'Unknown playlist action.'},400,cors);
      }
      // The Vault validates scope, limits, entropy, HMAC hashes and authorization.
      if(!['issue','restore','edit','reveal','rotate','activate','suspend','revoke','delete','master'].includes(String(body.action||''))){
        return json({ok:false,error:'Unknown access-code action.'},400,cors);
      }
      const upstream=await geVaultBridge(env,'/v1/admin/access-codes','POST',body);
      return json(upstream.data,upstream.status,cors);
    }

    if(url.pathname==='/manage/public-settings'&&['GET','POST'].includes(request.method))
      return geManagePublicSettings(request,env,cors);

    if(url.pathname==='/manage/finance'&&request.method==='GET'){
      if(!(await verifySession(env,bearer(request))))return json({ok:false,error:'Back Room owner sign-in required.'},401,cors);
      if(url.searchParams.get('diagnostic')==='1')return json(await financeBridgeDiagnostic(env),200,cors);
      if(!env.GE_FINANCE||!env.FINANCE_ADMIN_TOKEN)return json({ok:false,error:'Private financial service binding or credential is not configured. No records have been read.'},503,cors);
      try{
        const target=new URL('https://ge-finance.internal/internal/finance');
        if(url.searchParams.get('view')==='orders'){
          target.searchParams.set('view','orders');
          for(const key of ['from','q','status','before','category','product'])if(url.searchParams.has(key))target.searchParams.set(key,url.searchParams.get(key));
        }
        const response=await env.GE_FINANCE.fetch(target.toString(),{headers:{Authorization:'Bearer '+env.FINANCE_ADMIN_TOKEN}});
        const body=await response.json();
        return json(body,response.status,cors);
      }catch(_e){return json({ok:false,error:'Private financial service unavailable. No records have been read.'},503,cors);}
    }

    if(url.pathname==='/manage/merchandise'&&['GET','POST'].includes(request.method))
      return geHandleMerchandise(request,env,cors);

    if(url.pathname==='/publish'&&request.method==='POST'){
      if(!(await verifySession(env,bearer(request))))return json({ok:false,error:'Sign in again.'},401,cors);
      let body={};try{body=await request.json()}catch(_e){return json({ok:false,error:'Invalid JSON.'},400,cors)}
      const cfg=body?.config;
      if(!validConfig(cfg))return json({ok:false,error:'Configuration is incomplete.'},400,cors);
      try{
        const result=await publishLive(env,cfg);
        return json({ok:true,commit:result.commit,contentSha:result.contentSha,publishedAt:result.config.publishedAt},200,cors);
      }catch(error){
        return json({ok:false,error:String(error?.message||error)},502,cors);
      }
    }

    return json({ok:false,error:'Not found.'},404,cors);
  }
};

