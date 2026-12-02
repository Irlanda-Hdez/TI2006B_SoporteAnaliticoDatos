'use strict';
const crypto = require('node:crypto');
const {createTokenStore}=require('./google-token-store.cjs');
const SCOPES = {calendar:['https://www.googleapis.com/auth/calendar.events','https://www.googleapis.com/auth/calendar.events.freebusy'],drive:['https://www.googleapis.com/auth/drive.file']};
const ZONE='America/Monterrey';
const FOLDER='application/vnd.google-apps.folder';
const FIELDS='id,name,mimeType,webViewLink,appProperties';
const TOKEN='https://oauth2.googleapis.com/token';
const CAL='https://www.googleapis.com/calendar/v3';
const DRIVE='https://www.googleapis.com/drive/v3';
function fail(statusCode,message){return Object.assign(new Error(message),{statusCode});}
function need(ok,message){if(!ok)throw fail(400,message);}
function str(v,max=180){return typeof v==='string'?v.trim().slice(0,max):'';}
function ident(v){need(typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v),'Identificador no válido.');return v;}
function confirmed(b){need(b?.confirmed===true,'Confirma la acción antes de continuar.');}
function email(v){return typeof v==='string'&&v.length<=254&&/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v);}
function dateTime(v){
  need(typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v),'Fecha y hora no válidas.');
  const naive=Date.parse(v+'Z');need(Number.isFinite(naive)&&new Date(naive).toISOString().slice(0,16)===v,'Fecha y hora no válidas.');
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  let t=naive;for(let i=0;i<3;i++){const shown=fmt.format(new Date(t)).replace(' ','T');t+=naive-Date.parse(shown+'Z');}
  need(fmt.format(new Date(t)).replace(' ','T').slice(0,16)===v,'Hora local inexistente.');return new Date(t).toISOString();
}
function interval(b){const start=dateTime(b.start),end=dateTime(b.end);need(end>start&&Date.parse(end)-Date.parse(start)<=31*86400000,'El fin debe ser posterior al inicio y el intervalo no mayor a 31 días.');return {start,end};}
function publicFile(f){return {id:f.id,name:f.name,mimeType:f.mimeType,link:f.mimeType===FOLDER?`https://drive.google.com/drive/folders/${encodeURIComponent(f.id)}`:`https://drive.google.com/open?id=${encodeURIComponent(f.id)}`,project:f.appProperties?.otcKey||null};}
function createWorkspace({getEnv,fetchImpl=globalThis.fetch,readJson,sendJson,sessionInfo,sameOrigin}){
 const records=new Map();let driveQueue=Promise.resolve();
 let store; let sharedQueue=Promise.resolve();
 function sharedStore(){return store||(store=createTokenStore(getEnv,fetchImpl));}
 function active(r){if(r.closed||r.expires<=Date.now())throw fail(401,'Inicia sesión para continuar.');}
 async function setConnection(r,service,value){active(r);const next={...r.connections};if(value)next[service]=value;else delete next[service];if(r.store){r.snapshot=await r.store.save(r.snapshot,next);}r.connections=next;}
 const config=()=>({id:getEnv('GOOGLE_CLIENT_ID'),secret:getEnv('GOOGLE_CLIENT_SECRET'),redirect:getEnv('GOOGLE_REDIRECT_URI')});
 function configured(){const c=config();try{const u=new URL(c.redirect);return Boolean(c.id&&c.secret&&u.pathname==='/api/google/callback'&&!u.search&&!u.hash&&(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))));}catch{return false;}}
 function record(req){const s=sessionInfo(req);if(!s)throw fail(401,'Inicia sesión para continuar.');for(const [k,r] of records)if(r.expires<=Date.now())records.delete(k);if(!records.has(s.token))records.set(s.token,{expires:s.expires,connections:{},pending:{}});return records.get(s.token);}
 async function upstream(url,opts={}){let res;try{res=await fetchImpl(url,{...opts,signal:AbortSignal.timeout(15000),redirect:'error'});}catch{throw fail(502,'No fue posible conectar con Google. Intenta de nuevo.');}let data;try{data=await res.json();}catch{data={};}if(!res.ok){const code=typeof data.error==='string'?data.error:'';if(code==='invalid_grant'||res.status===401)throw fail(401,'La autorización de Google expiró. Vuelve a conectar el servicio.');if(res.status===403)throw fail(403,'Google no concedió acceso a esta operación. Revisa los permisos y el calendario o archivo.');if(res.status===429)throw fail(429,'Google alcanzó un límite temporal. Intenta más tarde.');throw fail(res.status===409?409:res.status===404?404:502,'Google rechazó la operación. Revisa los permisos o vuelve a conectar.');}return data;}
 async function exchange(params){const c=config();return upstream(TOKEN,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.id,client_secret:c.secret,...params})});}
 function tokenRecord(data,previous){need(typeof data.access_token==='string','Google no devolvió autorización.');return {access:data.access_token,refresh:data.refresh_token||previous?.refresh||null,expires:Date.now()+Math.max(1,Number(data.expires_in)||3600)*1000,scopes:typeof data.scope==='string'?data.scope.split(/\s+/):previous?.scopes||[]};}
 async function access(r,service,scopes=SCOPES[service]){active(r);let c=r.connections[service];if(!c)throw fail(401,'Conecta '+(service==='calendar'?'Google Calendar':'Google Drive')+' primero.');if(c.expires<=Date.now()+60000){if(!c.refresh){await setConnection(r,service,null);throw fail(401,'La autorización expiró. Vuelve a conectar.');}try{const next=await exchange({grant_type:'refresh_token',refresh_token:c.refresh});active(r);if(r.connections[service]!==c)throw fail(401,'La conexión cambió. Intenta de nuevo.');c=tokenRecord(next,c);await setConnection(r,service,c);}catch(e){if(e.statusCode===401&&!r.closed&&r.expires>Date.now())await setConnection(r,service,null);throw e;}}if(!scopes.every(s=>c.scopes.includes(s)))throw fail(403,'Faltan permisos de Google. Vuelve a conectar y autoriza los permisos solicitados.');active(r);return c.access;}
 async function google(r,service,url,{method='GET',body,scopes,headers={}}={}){const token=await access(r,service,scopes);try{return await upstream(url,{method,headers:{Authorization:`Bearer ${token}`,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(body!==undefined?{body:typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body)}:{})});}catch(e){if(e.statusCode===401&&!r.closed&&r.expires>Date.now())await setConnection(r,service,null);throw e;}}
 const getFiles=async(r,q)=>{let pageToken,files=[];for(let i=0;i<10;i++){const params=new URLSearchParams({q,fields:`nextPageToken,files(${FIELDS})`,pageSize:'100',...(pageToken?{pageToken}:{})});const data=await google(r,'drive',`${DRIVE}/files?${params}`);files.push(...(data.files||[]));pageToken=data.nextPageToken;if(!pageToken)return files;}throw fail(502,'Hay demasiados archivos; abre la carpeta directamente en Drive.');};
 const folderQuery=(key,parent)=>`trashed = false and mimeType = '${FOLDER}' and appProperties has { key='otcKey' and value='${key}' }${parent?` and '${ident(parent)}' in parents`:''}`;
 async function folder(r,key,name,parent){const found=await getFiles(r,folderQuery(key,parent));if(found.length)return found[0];return google(r,'drive',`${DRIVE}/files?fields=${FIELDS}`,{method:'POST',body:{name,mimeType:FOLDER,appProperties:{otcKey:key},...(parent?{parents:[parent]}:{})}});}
 function serialize(fn){const next=driveQueue.then(fn,fn);driveQueue=next.catch(()=>{});return next;}
 async function projectFolder(r,b){const key=ident(b.projectId);const root=await folder(r,'otc-root-v1','OT Consulting HR Management');return folder(r,'project-'+key,`${key} · ${str(b.projectName,100)||key}`,root.id);}
 const callbackRedirect=(res,result)=>{res.writeHead(303,{Location:`/workspace?google=${encodeURIComponent(result)}`,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();};
 async function handleRequest(req,res,url){
 const p=url.pathname;if(!p.startsWith('/api/google/'))return false;
 try{
 const r=record(req);const c=config();
 r.store=sharedStore();if(r.store){r.snapshot=await r.store.load();active(r);r.connections=r.snapshot.connections;}
 if(p==='/api/google/status'&&req.method==='GET'){const connections={};for(const [s,scopes] of Object.entries(SCOPES)){if(r.store&&r.connections[s]?.expires<=Date.now()+60000&&scopes.every(x=>r.connections[s].scopes.includes(x))){try{await access(r,s);}catch(e){if(e.statusCode!==401)throw e;}}const t=r.connections[s];connections[s]={connected:!!t&&(t.expires>Date.now()||!!t.refresh)&&scopes.every(x=>t.scopes.includes(x)),granted:!!t&&t.scopes.length>0};}sendJson(res,200,{configured:configured(),shared:!!r.store,...connections});return true;}
 if(!configured())throw fail(503,'Configura las tres variables OAuth en el servidor.');
 if(p==='/api/google/callback'&&req.method==='GET'){
   const state=url.searchParams.get('state');const pending=/^[a-f0-9]{64}$/.test(state||'')?r.pending[state]:null;if(!state||!pending||pending.expires<Date.now())return callbackRedirect(res,'estado-invalido'),true;
   delete r.pending[state];if(url.searchParams.get('error')||!url.searchParams.get('code'))return callbackRedirect(res,'cancelado'),true;
   try{const data=await exchange({grant_type:'authorization_code',code:url.searchParams.get('code'),redirect_uri:c.redirect,code_verifier:pending.verifier});if(r.closed)throw fail(401,'Inicia sesión para continuar.');let t=tokenRecord(data);if(r.store){const identity=await upstream('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:`Bearer ${t.access}`}});active(r);if(identity.email_verified!==true||String(identity.email||'').toLowerCase()!==r.store.account)return callbackRedirect(res,'cuenta-no-autorizada'),true;if(!SCOPES[pending.service].every(s=>t.scopes.includes(s)))return callbackRedirect(res,'permisos-incompletos'),true;if(!t.refresh)return callbackRedirect(res,'sin-renovacion'),true;}await setConnection(r,pending.service,t);callbackRedirect(res,SCOPES[pending.service].every(s=>t.scopes.includes(s))?'conectado':'permisos-incompletos');}catch(e){console.error('Workspace callback failure:',e.statusCode||500);callbackRedirect(res,e.statusCode===503||e.statusCode===409?'error-almacenamiento':'error-conexion');}return true;
 }
 if(req.method==='POST'&&(!sameOrigin(req)||!req.headers['content-type']?.toLowerCase().startsWith('application/json')))throw fail(403,'Solicitud no permitida.');
 let b={};if(req.method==='POST')b=await readJson(req,p==='/api/google/drive/upload'?3*1024*1024:256*1024);
 let out;
 if(p==='/api/google/connect'&&req.method==='POST'){
   const service=b.service;need(Object.hasOwn(SCOPES,service),'Servicio no válido.');for(const [k,v] of Object.entries(r.pending))if(v.expires<Date.now()||v.service===service)delete r.pending[k];
   const state=crypto.randomBytes(32).toString('hex'),verifier=crypto.randomBytes(48).toString('base64url');r.pending[state]={service,verifier,expires:Date.now()+10*60000};
   const params=new URLSearchParams({client_id:c.id,redirect_uri:c.redirect,response_type:'code',scope:[...SCOPES[service],...(r.store?['openid','email']:[])].join(' '),...(r.store?{login_hint:r.store.account}:{}),access_type:'offline',prompt:'consent select_account',state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
   out={url:`https://accounts.google.com/o/oauth2/v2/auth?${params}`};
 }else if(p==='/api/google/disconnect'&&req.method==='POST'){
   need(Object.hasOwn(SCOPES,b.service),'Servicio no válido.');await setConnection(r,b.service,null);for(const [k,v] of Object.entries(r.pending))if(v.service===b.service)delete r.pending[k];out={disconnected:true};
 }else if(p==='/api/google/calendar/events'&&req.method==='GET'){
   const q=new URLSearchParams({timeMin:new Date().toISOString(),timeMax:new Date(Date.now()+30*86400000).toISOString(),singleEvents:'true',orderBy:'startTime',maxResults:'50',fields:'nextPageToken,items(id,summary,start,end,htmlLink)'});const data=await google(r,'calendar',`${CAL}/calendars/primary/events?${q}`,{scopes:[SCOPES.calendar[0]]});out={events:data.items||[],truncated:!!data.nextPageToken};
 }else if(p==='/api/google/calendar/freebusy'&&req.method==='POST'){
   const {start,end}=interval(b);const ids=Array.isArray(b.calendars)?[...new Set(b.calendars)]:[];need(ids.length>0&&ids.length<=20&&ids.every(x=>x==='primary'||email(x)),'Indica de 1 a 20 calendarios válidos.');const data=await google(r,'calendar',`${CAL}/freeBusy`,{method:'POST',scopes:[SCOPES.calendar[1]],body:{timeMin:start,timeMax:end,timeZone:ZONE,items:ids.map(id=>({id}))}});out={calendars:ids.map(id=>{const item=data.calendars?.[id];return {id,status:!item||item.errors?.length?'unknown':item.busy?.length?'busy':'free',busy:item?.errors?.length?[]:item?.busy||[]};})};
 }else if(p==='/api/google/calendar/events'&&req.method==='POST'){
   confirmed(b);const {start,end}=interval(b);const summary=str(b.title,160);need(summary,'Indica un título.');const attendees=Array.isArray(b.attendees)?[...new Set(b.attendees)]:[];need(attendees.length<=20&&attendees.every(email),'Invitados no válidos.');const requestId=ident(b.requestId);const id=crypto.createHash('sha256').update(requestId).digest('hex');const event={id,summary,description:str(b.description,1500),start:{dateTime:start,timeZone:ZONE},end:{dateTime:end,timeZone:ZONE},attendees:attendees.map(email=>({email})),extendedProperties:{private:{otcRequest:requestId}}};
   let result;try{result=await google(r,'calendar',`${CAL}/calendars/primary/events?sendUpdates=${attendees.length?'all':'none'}`,{method:'POST',scopes:[SCOPES.calendar[0]],body:event});}catch(e){if(e.statusCode!==409)throw e;result=await google(r,'calendar',`${CAL}/calendars/primary/events/${id}`,{scopes:[SCOPES.calendar[0]]});if(result.extendedProperties?.private?.otcRequest!==requestId)throw fail(409,'El identificador del evento ya existe.');}out={id:result.id,summary:result.summary,link:result.htmlLink};
 }else if(p==='/api/google/drive/folder'&&req.method==='POST'){
   confirmed(b);out={folder:publicFile(await serialize(()=>projectFolder(r,b)))};
 }else if(p==='/api/google/drive/files'&&req.method==='GET'){
   const key=ident(url.searchParams.get('projectId'));const roots=await getFiles(r,folderQuery('otc-root-v1'));const folders=roots.length?await getFiles(r,folderQuery('project-'+key,roots[0].id)):[];out={folder:folders.length?publicFile(folders[0]):null,files:folders.length?(await getFiles(r,`trashed = false and '${ident(folders[0].id)}' in parents`)).map(publicFile):[]};
 }else if(p==='/api/google/drive/evidence'&&req.method==='GET'){
   const key=ident(url.searchParams.get('evidenceId'));const roots=await getFiles(r,folderQuery('otc-root-v1'));const ev=roots.length?await getFiles(r,folderQuery('otc-evidence-v1',roots[0].id)):[];const folders=ev.length?await getFiles(r,folderQuery('evidence-'+key,ev[0].id)):[];out={folder:folders.length?publicFile(folders[0]):null,files:folders.length?(await getFiles(r,`trashed = false and '${ident(folders[0].id)}' in parents`)).map(publicFile):[]};
 }else if(p==='/api/google/drive/upload'&&req.method==='POST'){
   confirmed(b);const name=str(b.name,150);const requestId=ident(b.requestId);need(name&&!/[\/\\\x00-\x1f]/.test(name),'Nombre de archivo no válido.');need(typeof b.base64==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64),'Archivo no válido.');const bytes=Buffer.from(b.base64,'base64');need(bytes.length>0&&bytes.length<=2*1024*1024,'El archivo debe pesar hasta 2 MB.');const types={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',txt:'text/plain'};const mime=types[name.split('.').pop().toLowerCase()];need(mime,'Formato no admitido.');
   out=await serialize(async()=>{let parent;if(b.evidenceId){const key=ident(b.evidenceId);const root=await folder(r,'otc-root-v1','OT Consulting HR Management');const ev=await folder(r,'otc-evidence-v1','Evidencias de habilidades',root.id);parent=await folder(r,'evidence-'+key,key,ev.id);}else parent=await projectFolder(r,b);const existing=await getFiles(r,`trashed = false and '${ident(parent.id)}' in parents and appProperties has { key='otcUpload' and value='${requestId}' }`);if(existing.length)return {file:publicFile(existing[0]),folder:publicFile(parent)};const boundary='otc_'+crypto.randomBytes(20).toString('hex');const metadata={name,mimeType:mime,parents:[parent.id],appProperties:{otcUpload:requestId}};const payload=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),bytes,Buffer.from(`\r\n--${boundary}--\r\n`)]);const data=await google(r,'drive',`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${FIELDS}`,{method:'POST',body:payload,headers:{'Content-Type':`multipart/related; boundary=${boundary}`}});return {file:publicFile(data),folder:publicFile(parent)};});
 }else throw fail(404,'Ruta de integración no encontrada.');
 sendJson(res,200,out);
 }catch(e){const status=e.statusCode||500;if(status>=500)console.error('Workspace request failure:',status,p);sendJson(res,status,{error:e.statusCode?e.message:'Error interno de la integración.'});}return true;
 }
 async function handle(req,res,url){if(getEnv('GOOGLE_SHARED_MODE')==='true'){const next=sharedQueue.then(()=>handleRequest(req,res,url));sharedQueue=next.catch(()=>{});return next;}return handleRequest(req,res,url);}
 function clearSession(token){const r=records.get(token);if(r){r.closed=true;r.connections={};r.pending={};records.delete(token);}}
 return {handle,clearSession};
}
module.exports={createWorkspace,SCOPES,dateTime};
