import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const enc=new TextEncoder();
function b64(b:Uint8Array){let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s).replaceAll("=","").replaceAll("+","-").replaceAll("/","_")}
function unb64(s:string){s=s.replaceAll("-","+").replaceAll("_","/");return Uint8Array.from(atob(s.padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0))}
async function secret(){const url=Deno.env.get("SUPABASE_URL")??"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";const r=await fetch(url+"/rest/v1/rpc/trx_get_jwt_secret",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:"{}"});const s=await r.json();if(!r.ok||typeof s!=="string")throw Error("JWT_SECRET_NOT_CONFIGURED");return s}
async function issue(sub:string){const now=Math.floor(Date.now()/1000),h=b64(enc.encode(JSON.stringify({alg:"HS256",typ:"JWT"}))),p=b64(enc.encode(JSON.stringify({iss:"trx-custom-auth",aud:"trx-store",sub,iat:now,exp:now+604800}))),input=h+"."+p,key=await crypto.subtle.importKey("raw",enc.encode(await secret()),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return input+"."+b64(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(input))))}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 const u=new URL(req.url),token=u.searchParams.get("token")??"";
 if(!token||token.length<32)return json({error:"TOKEN_REQUIRED"},400);
 const url=Deno.env.get("SUPABASE_URL")??"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
 if(!url||!key)return json({error:"SERVER_CONFIGURATION_ERROR"},500);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const hash=await crypto.subtle.digest("SHA-256",enc.encode(token));
 const hashHex=Array.from(new Uint8Array(hash)).map(x=>x.toString(16).padStart(2,"0")).join("");
 const {data:s}=await db.from("trx_whatsapp_login_sessions").select("id,phone,status,expires_at,customer_id").eq("session_token_hash",hashHex).eq("status","pending").gt("expires_at",new Date().toISOString()).maybeSingle();
 if(!s)return json({error:"TOKEN_INVALID_OR_EXPIRED"},401);
 let customerId=s.customer_id;
 if(!customerId){const {data:existing}=await db.from("trx_customers").select("id,name,phone,email").eq("phone",s.phone).maybeSingle();if(existing)customerId=existing.id;else{const {data:newCustomer,error}=await db.from("trx_customers").insert({name:"WhatsApp Customer",phone:s.phone,password_hash:"whatsapp-login$"+crypto.randomUUID()}).select("id,name,phone,email").single();if(error||!newCustomer)return json({error:"CUSTOMER_CREATE_FAILED"},500);customerId=newCustomer.id}}
 await db.from("trx_whatsapp_login_sessions").update({status:"consumed",customer_id:customerId,confirmed_at:new Date().toISOString(),consumed_at:new Date().toISOString(),updated_at:new Date().toISOString(),session_token_hash:null}).eq("id",s.id);
 const customer=await db.from("trx_customers").select("id,name,phone,email").eq("id",customerId).single();
 return json({success:true,token:await issue(customerId),customer:customer.data});
});