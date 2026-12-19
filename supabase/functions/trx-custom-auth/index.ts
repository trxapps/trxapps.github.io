import { createClient } from "npm:@supabase/supabase-js@2.57.4";
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"GET, POST, OPTIONS" };
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const enc=new TextEncoder(), phonePattern=/^\+[1-9][0-9]{7,14}$/, rounds=310000, ttl=604800;
let cachedJwtSecret:string|null=null;
async function getJwtSecret(){if(cachedJwtSecret)return cachedJwtSecret;const url=Deno.env.get("SUPABASE_URL")??"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SUPABASE_SECRET_KEY")??"";if(!url||!service)throw Error("JWT_SECRET_NOT_CONFIGURED");const r=await fetch(url+"/rest/v1/rpc/trx_get_jwt_secret",{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:"{}"});const s=await r.json().catch(()=>null);if(!r.ok||typeof s!=="string"||enc.encode(s).length<32)throw Error("JWT_SECRET_NOT_CONFIGURED");return cachedJwtSecret=s;}
function b64(b:Uint8Array){let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s).replaceAll("=","").replaceAll("+","-").replaceAll("/","_");}
function unb64(s:string){s=s.replaceAll("-","+").replaceAll("_","/");return Uint8Array.from(atob(s.padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));}
function toArrayBuffer(bytes:Uint8Array):ArrayBuffer{const buffer=new ArrayBuffer(bytes.byteLength);new Uint8Array(buffer).set(bytes);return buffer;}
async function key(){return crypto.subtle.importKey("raw",toArrayBuffer(enc.encode(await getJwtSecret())),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
async function issue(sub:string){const now=Math.floor(Date.now()/1000),h=b64(enc.encode(JSON.stringify({alg:"HS256",typ:"JWT"}))),p=b64(enc.encode(JSON.stringify({iss:"trx-custom-auth",aud:"trx-store",sub,iat:now,exp:now+ttl}))),v=h+"."+p;return v+"."+b64(new Uint8Array(await crypto.subtle.sign("HMAC",await key(),enc.encode(v))));}
async function verify(token:string){const a=token.split(".");if(a.length!==3)return null;try{const h=JSON.parse(new TextDecoder().decode(unb64(a[0]))),p=JSON.parse(new TextDecoder().decode(unb64(a[1])));if(h.alg!=="HS256"||p.iss!=="trx-custom-auth"||p.aud!=="trx-store"||typeof p.sub!=="string"||!Number.isInteger(p.exp)||p.exp<=Date.now()/1000)return null;return await crypto.subtle.verify("HMAC",await key(),unb64(a[2]),enc.encode(a[0]+"."+a[1]))?p as {sub:string}:null;}catch{return null;}}
function raw64(b:Uint8Array){let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s);}
function unraw(s:string){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function derive(p:string,s:Uint8Array){const k=await crypto.subtle.importKey("raw",toArrayBuffer(enc.encode(p)),"PBKDF2",false,["deriveBits"]);return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:toArrayBuffer(s),iterations:rounds},k,256));}
async function hash(p:string){const s=crypto.getRandomValues(new Uint8Array(16));return "pbkdf2-sha256$"+rounds+"$"+raw64(s)+"$"+raw64(await derive(p,s));}
async function check(p:string,v:string){try{const [alg,r,s,h]=v.split("$");if(alg!=="pbkdf2-sha256"||Number(r)!==rounds||!s||!h)return false;const x=await derive(p,unraw(s)),y=unraw(h);if(x.length!==y.length)return false;let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}catch{return false;}}
const attempts=new Map<string,{count:number;until:number}>();function limited(k:string){const now=Date.now(),v=attempts.get(k);if(!v||v.until<now){attempts.set(k,{count:1,until:now+60000});return false;}return ++v.count>8;}
const clean=(v:unknown,n:number)=>typeof v==="string"?v.trim().slice(0,n):"";
Deno.serve(async req=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});const path=new URL(req.url).pathname.split("/").filter(Boolean).at(-1)??"";
 try{await getJwtSecret();}catch{return json({error:"SERVER_CONFIGURATION_ERROR"},500);}
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SUPABASE_SECRET_KEY");if(!url||!service)return json({error:"SERVER_CONFIGURATION_ERROR"},500);
 const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
 if(req.method==="GET"&&(path==="me"||path==="orders")){const h=req.headers.get("authorization")??"",claims=h.startsWith("Bearer ")?await verify(h.slice(7)):null;if(!claims)return json({error:"UNAUTHORIZED"},401);
  if(path==="me"){const {data,error}=await db.from("trx_customers").select("id,name,phone,email,created_at").eq("id",claims.sub).maybeSingle();if(error||!data)return json({error:"CUSTOMER_NOT_FOUND"},404);return json({success:true,customer:data});}
  const {data:rows,error}=await db.from("trx_orders").select("*").eq("customer_id",claims.sub).order("created_at",{ascending:false}).limit(100);if(error)return json({error:"ORDERS_FETCH_FAILED"},500);
  const ids=(rows??[]).map((x:{id:string})=>x.id),{data:items,error:itemError}=ids.length?await db.from("trx_order_items").select("*").in("order_id",ids):{data:[],error:null};if(itemError)return json({error:"ORDERS_FETCH_FAILED"},500);
  return json({success:true,orders:(rows??[]).map(x=>({...x,items:(items??[]).filter(i=>i.order_id===x.id)}))});}
 if(req.method!=="POST"||(path!=="register"&&path!=="login"))return json({error:"NOT_FOUND"},404);
 const ip=req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()??"unknown";if(limited(path+":"+ip))return json({error:"RATE_LIMITED"},429);
 let body:Record<string,unknown>;try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))throw 0;}catch{return json({error:"INVALID_REQUEST"},400);}
 if(path==="register")return json({error:"REGISTRATION_REQUIRES_WHATSAPP"},403);
 const phone=clean(body.phone,20),password=typeof body.password==="string"?body.password:"";if(!phonePattern.test(phone)||password.length<12||password.length>128)return json({error:"INVALID_REQUEST"},400);
 const {data:customer,error}=await db.from("trx_customers").select("id,name,phone,email,password_hash").eq("phone",phone).maybeSingle();if(error)return json({error:"AUTH_OPERATION_FAILED"},500);
 if(!customer||!await check(password,customer.password_hash))return json({error:"INVALID_CREDENTIALS"},401);
 const {password_hash:_passwordHash,...profile}=customer;return json({success:true,token:await issue(customer.id),token_type:"Bearer",expires_in:ttl,customer:profile});
});