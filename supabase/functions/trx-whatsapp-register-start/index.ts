import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const normalize=(v:string)=>{const d=v.replace(/\D/g,"");return v.trim().startsWith("+")?"+"+d:d.startsWith("60")?"+"+d:d.startsWith("0")?"+60"+d:"+60"+d};
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
 let b:any;try{b=await req.json()}catch{return json({error:"INVALID_JSON"},400)}
 const phone=normalize(typeof b.phone==="string"?b.phone:"");
 if(!/^\+[1-9][0-9]{7,14}$/.test(phone))return json({error:"INVALID_PHONE"},400);
 const url=Deno.env.get("SUPABASE_URL")??"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
 if(!url||!key)return json({error:"SERVER_CONFIGURATION_ERROR"},500);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:existing}=await db.from("trx_customers").select("id").eq("phone",phone).limit(1);
 if(existing?.length)return json({error:"ACCOUNT_ALREADY_EXISTS"},409);
 await db.from("trx_whatsapp_login_sessions").update({status:"expired",updated_at:new Date().toISOString()}).eq("phone",phone).eq("status","pending");
 const {data,error}=await db.from("trx_whatsapp_login_sessions").insert({phone,status:"pending",expires_at:new Date(Date.now()+5*60*1000).toISOString()}).select("id,expires_at").single();
 if(error||!data)return json({error:"LOGIN_SESSION_FAILED"},500);
 const business=(Deno.env.get("WHATSAPP_DISPLAY_PHONE_NUMBER")??"").replace(/\D/g,"");
 return json({success:true,session_id:data.id,expires_at:data.expires_at,whatsapp_url:business?"https://wa.me/"+business+"?text=REGISTER":null},201);
});