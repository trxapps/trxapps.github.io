import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const normalize=(v:string)=>{const d=v.replace(/\D/g,"");return v.trim().startsWith("+")?"+"+d:d.startsWith("60")?"+"+d:d.startsWith("0")?"+60"+d:"+60"+d};
const rounds=310000,enc=new TextEncoder();function b64(b:Uint8Array){let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s);}
async function passwordHash(p:string){const salt=crypto.getRandomValues(new Uint8Array(16)),k=await crypto.subtle.importKey("raw",enc.encode(p),"PBKDF2",false,["deriveBits"]),bits=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:rounds},k,256));return "pbkdf2-sha256$"+rounds+"$"+b64(salt)+"$"+b64(bits);}
Deno.serve(async req=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
 let b:any;try{b=await req.json()}catch{return json({error:"INVALID_JSON"},400)}
 const name=typeof b.name==="string"?b.name.trim():"",phone=normalize(typeof b.phone==="string"?b.phone:""),email=typeof b.email==="string"?b.email.trim().toLowerCase():"",password=typeof b.password==="string"?b.password:"";
 if(!name||name.length>120||!/^[+][1-9][0-9]{7,14}$/.test(phone)||password.length<12||password.length>128||(email.length>254||!!email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return json({error:"INVALID_REQUEST"},400);
 const url=Deno.env.get("SUPABASE_URL")??"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SUPABASE_SECRET_KEY")??"";if(!url||!key)return json({error:"SERVER_CONFIGURATION_ERROR"},500);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});const now=new Date().toISOString();
 await db.from("trx_whatsapp_registration_sessions").update({status:"expired",updated_at:now}).eq("phone",phone).eq("status","pending");
 const {data,error}=await db.from("trx_whatsapp_registration_sessions").insert({phone,name,email:email||null,password_hash:await passwordHash(password),status:"pending",expires_at:new Date(Date.now()+15*60*1000).toISOString()}).select("id,expires_at").single();
 if(error||!data){console.error("registration challenge creation failed",error?.code);return json({error:"REGISTRATION_SESSION_FAILED"},409);}
 const business=(Deno.env.get("WHATSAPP_DISPLAY_PHONE_NUMBER")??"").replace(/\D/g,"");return json({success:true,session_id:data.id,expires_at:data.expires_at,whatsapp_url:business?"https://wa.me/"+business+"?text=DAFTAR":null},201);
});