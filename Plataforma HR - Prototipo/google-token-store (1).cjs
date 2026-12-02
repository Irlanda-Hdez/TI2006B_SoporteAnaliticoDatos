'use strict';
const crypto=require('node:crypto');
const err=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
function createTokenStore(getEnv,fetchImpl=globalThis.fetch){
 const enabled=getEnv('GOOGLE_SHARED_MODE');
 if(!enabled||enabled==='false')return null;
 if(enabled!=='true')throw err(503,'GOOGLE_SHARED_MODE debe ser true o false.');
 const account=getEnv('GOOGLE_SHARED_ACCOUNT_EMAIL').trim().toLowerCase();
 const url=getEnv('SUPABASE_URL').trim().replace(/\/$/,'');
 const secret=getEnv('SUPABASE_SECRET_KEY').trim();
 const encoded=getEnv('GOOGLE_TOKEN_ENCRYPTION_KEY').trim();
 const key=Buffer.from(encoded,'base64url');
 if(!/^[^\s@]+@gmail\.com$/.test(account)||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!secret||!/^[A-Za-z0-9_-]{43}$/.test(encoded)||key.length!==32||!getEnv('GOOGLE_CLIENT_ID')||!getEnv('GOOGLE_REDIRECT_URI'))throw err(503,'Configura la cuenta Gmail de demostración y las variables de almacenamiento seguro.');
 const namespace=crypto.createHash('sha256').update(JSON.stringify([account,getEnv('GOOGLE_CLIENT_ID'),getEnv('GOOGLE_REDIRECT_URI')])).digest('hex');
 const endpoint=url+'/rest/v1/otc_google_connections';
 function encrypt(value){const iv=crypto.randomBytes(12);const c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(namespace));const body=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return [iv,c.getAuthTag(),body].map(x=>x.toString('base64url')).join('.');}
 function decrypt(value){try{const [iv,tag,body]=value.split('.').map(x=>Buffer.from(x,'base64url'));const d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAAD(Buffer.from(namespace));d.setAuthTag(tag);const result=JSON.parse(Buffer.concat([d.update(body),d.final()]).toString('utf8'));if(!result||typeof result!=='object'||Array.isArray(result))throw Error();return result;}catch{throw err(503,'No se pudo descifrar la conexión de Google. Revisa la clave de cifrado original.');}}
 async function request(method,query='',body){let res;try{res=await fetchImpl(endpoint+query,{method,headers:{apikey:secret,...(secret.startsWith('eyJ')?{Authorization:`Bearer ${secret}`} : {}),'Content-Type':'application/json',Prefer:'return=representation'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000),redirect:'error'});}catch{throw err(503,'Almacenamiento de Google no disponible. Revisa Supabase.');}if(res.status===409)throw err(409,'La conexión cambió en otra sesión. Actualiza e intenta nuevamente.');if(!res.ok)throw err(503,'Almacenamiento de Google no disponible. Revisa Supabase y su configuración.');try{return await res.json();}catch{throw err(503,'Respuesta de almacenamiento inválida.');}}
 async function load(){const rows=await request('GET',`?namespace=eq.${namespace}&select=revision,ciphertext`);if(!Array.isArray(rows)||rows.length>1)throw err(503,'Almacenamiento de Google inválido.');return rows.length?{revision:rows[0].revision,connections:decrypt(rows[0].ciphertext)}:{revision:null,connections:{}};}
 async function save(snapshot,connections){const revision=crypto.randomUUID();const body={revision,ciphertext:encrypt(connections)};const rows=snapshot.revision===null?await request('POST','',{namespace,...body}):await request('PATCH',`?namespace=eq.${namespace}&revision=eq.${snapshot.revision}`,body);if(!Array.isArray(rows)||rows.length!==1)throw err(409,'La conexión cambió en otra sesión. Actualiza e intenta nuevamente.');return {revision,connections};}
 return {account,load,save};
}
module.exports={createTokenStore};
