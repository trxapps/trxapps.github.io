import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const enc=new TextEncoder();
async function validSignature(raw:string,header:string|null,secret:string){if(!secret||!header?.startsWith("sha256="))return false;const hex=header.slice(7);if(!/^[0-9a-f]{64}$/i.test(hex))return false;const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);return crypto.subtle.verify("HMAC",key,Uint8Array.from(hex.match(/.{2}/g)!,x=>parseInt(x,16)),enc.encode(raw));}
const digits=(v:unknown)=>typeof v==="string"?v.replace(/\D/g,""):"";
const b64=(bytes:Uint8Array)=>{let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replaceAll("=","").replaceAll("+","-").replaceAll("/","_");};
async function sha256(v:string){const d=await crypto.subtle.digest("SHA-256",enc.encode(v));return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function graph(to:string,payload:unknown){const token=Deno.env.get("WHATSAPP_ACCESS_TOKEN")??Deno.env.get("META_WHATSAPP_ACCESS_TOKEN")??"",phoneId=Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")??Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID")??"",version=Deno.env.get("WHATSAPP_API_VERSION")??Deno.env.get("META_GRAPH_API_VERSION")??"v23.0";if(!token||!phoneId)throw Error("WHATSAPP_NOT_CONFIGURED");const response=await fetch("https://graph.facebook.com/"+version+"/"+phoneId+"/messages",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",to,...payload})});const result=await response.json().catch(()=>({}));if(!response.ok)throw Error("WHATSAPP_GRAPH_SEND_FAILED:"+response.status);return {response,result};}
const sendText=(to:string,body:string)=>graph(to,{type:"text",text:{preview_url:false,body}});
const sendButtons=(to:string,body:string,yes:string,no:string)=>graph(to,{type:"interactive",interactive:{type:"button",body:{text:body},footer:{text:"TRXApps"},action:{buttons:[{type:"reply",reply:{id:yes,title:"Konfirmasi"}},{type:"reply",reply:{id:no,title:"Batal"}}]}}});
const replyId=(m:any)=>m?.interactive?.button_reply?.id??m?.button?.payload??m?.interactive?.list_reply?.id??"";
const site=()=> (Deno.env.get("APP_URL")??"https://trxapps.github.io").replace(/\/$/,"");
async function handleMessage(db:any,m:any):Promise<boolean>{
 const from=digits(m.from),phone="+"+from,text=typeof m.text?.body==="string"?m.text.body.trim().toUpperCase():"",button=replyId(m),now=new Date().toISOString();
 if(!from)return true;
 // Durable inbox: claim a new message once; allow a previously failed message to retry.
 let inboxId:string|null=null,alreadyClaimed=false;
 if(m.id){
  const inserted=await db.from("trx_whatsapp_messages").insert({wamid:m.id,direction:"inbound",message_type:typeof m.type==="string"?m.type:"unknown",from_phone:phone,status:"queued",payload:m}).select("id").maybeSingle();
  if(!inserted.error){inboxId=inserted.data?.id??null;}
  else if(inserted.error.code==="23505"){
   const prior=await db.from("trx_whatsapp_messages").select("id,status,updated_at").eq("wamid",m.id).maybeSingle();
   if(prior.error||!prior.data)return false;
   if(prior.data.status==="failed"||prior.data.status==="queued"){inboxId=prior.data.id;}
   else if(prior.data.status==="processing"&&Date.parse(prior.data.updated_at)<Date.now()-5*60*1000){
    const staleBefore=new Date(Date.now()-5*60*1000).toISOString();
    const reclaimed=await db.from("trx_whatsapp_messages").update({status:"processing",error_details:null,updated_at:now}).eq("id",prior.data.id).eq("status","processing").lt("updated_at",staleBefore).select("id").maybeSingle();
    if(reclaimed.error)throw Error("INBOUND_STALE_RECLAIM_FAILED");
    if(!reclaimed.data)return false;
    inboxId=prior.data.id;alreadyClaimed=true;
   }else{return false;}
  }else{console.error("inbound message persistence failed",inserted.error.code);throw Error("INBOUND_DEDUPE_FAILED");}
  if(inboxId&&!alreadyClaimed){
   const claimed=await db.from("trx_whatsapp_messages").update({status:"processing",error_details:null,updated_at:now}).eq("id",inboxId).in("status",["queued","failed"]).select("id").maybeSingle();
   if(claimed.error)throw Error("INBOUND_CLAIM_FAILED");
   if(!claimed.data)return false;
  }
 }
 const loginReply=button==="TRX_AUTH_LOGIN_CONFIRM"||button==="TRX_AUTH_LOGIN_CANCEL";
 const registerReply=button==="TRX_AUTH_REGISTER_CONFIRM"||button==="TRX_AUTH_REGISTER_CANCEL";
 if(text==="LOGIN"){
  const {data:customer}=await db.from("trx_customers").select("id").eq("phone",phone).maybeSingle();
  const {data:session}=await db.from("trx_whatsapp_login_sessions").select("id,phone,wa_id,status,expires_at").eq("phone",phone).eq("status","pending").gt("expires_at",now).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(!customer||!session){await sendText(from,"Permintaan login tidak dapat diproses. Silakan mulai kembali dari halaman login TRX.");return true;}
  await sendButtons(from,"Konfirmasi login akun TRX ini?", "TRX_AUTH_LOGIN_CONFIRM","TRX_AUTH_LOGIN_CANCEL");return true;
 }
 if(text==="DAFTAR"){
  const {data:session}=await db.from("trx_whatsapp_registration_sessions").select("id,name,phone,status,expires_at,wa_id").eq("phone",phone).eq("status","pending").gt("expires_at",now).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(!session){await sendText(from,"Sesi pendaftaran tidak ditemukan atau telah kedaluwarsa. Silakan mulai kembali dari website.");return true;}
  if(session.wa_id && session.wa_id !== from){await sendText(from,"Sesi pendaftaran ini sudah terhubung ke nomor WhatsApp lain.");return true;}
  const {error:bindError}=await db.from("trx_whatsapp_registration_sessions").update({wa_id:from,updated_at:now}).eq("id",session.id).eq("status","pending").or("wa_id.is.null,wa_id.eq."+from);
  if(bindError){await sendText(from,"Sesi pendaftaran tidak dapat diverifikasi. Silakan mulai kembali.");return true;}
  await sendButtons(from,"Halo "+session.name+", konfirmasi pembuatan akun TRX?", "TRX_AUTH_REGISTER_CONFIRM","TRX_AUTH_REGISTER_CANCEL");return true;
 }
 if(loginReply){
  const {data:session}=await db.from("trx_whatsapp_login_sessions").select("id,phone,status,expires_at,customer_id").eq("phone",phone).eq("status","pending").gt("expires_at",now).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(button==="TRX_AUTH_LOGIN_CANCEL"){if(session)await db.from("trx_whatsapp_login_sessions").update({status:"cancelled",updated_at:now}).eq("id",session.id);await sendText(from,"Login WhatsApp dibatalkan.");return true;}
  if(!session){await sendText(from,"Sesi login tidak ditemukan atau telah kedaluwarsa. Silakan mulai lagi dari website.");return true;}
  const {data:customer}=await db.from("trx_customers").select("id").eq("phone",phone).maybeSingle();
  if(!customer){await db.from("trx_whatsapp_login_sessions").update({status:"cancelled",updated_at:now}).eq("id",session.id);await sendText(from,"Akun tidak ditemukan. Silakan periksa nomor atau daftar melalui WhatsApp.");return true;}
  const token=b64(crypto.getRandomValues(new Uint8Array(32))),tokenHash=await sha256(token);
  const {data:confirmed,error}=await db.from("trx_whatsapp_login_sessions").update({status:"confirmed",customer_id:customer.id,wa_id:from,session_token_hash:tokenHash,confirmed_at:now,updated_at:now}).eq("id",session.id).eq("status","pending").select("id").maybeSingle();
  if(error){console.error("login session confirmation failed",error.code);throw Error("LOGIN_SESSION_CONFIRM_FAILED");}
  if(!confirmed){await sendText(from,"Sesi login sudah digunakan atau kedaluwarsa. Silakan mulai kembali dari halaman login TRX.");return true;}
  const link=site()+"/auth/whatsapp#token="+encodeURIComponent(token);
  const sent=await graph(from,{type:"interactive",interactive:{type:"cta_url",body:{text:"Login berhasil dikonfirmasi. Buka tautan ini untuk menyelesaikan login ke TRX."},footer:{text:"TRXApps"},action:{name:"cta_url",parameters:{display_text:"Lanjutkan Login",url:link}}}});
  if(!sent.response.ok)console.error("WhatsApp login link delivery failed",sent.result);return true;
 }
 if(registerReply){
  const {data:session}=await db.from("trx_whatsapp_registration_sessions").select("id,phone,status,expires_at,wa_id").eq("phone",phone).eq("wa_id",from).eq("status","pending").gt("expires_at",now).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(button==="TRX_AUTH_REGISTER_CANCEL"){if(session)await db.from("trx_whatsapp_registration_sessions").update({status:"cancelled",wa_id:from,updated_at:now}).eq("id",session.id);await sendText(from,"Pendaftaran dibatalkan. Anda dapat memulai kembali dari website.");return true;}
  if(!session){await sendText(from,"Sesi pendaftaran tidak ditemukan atau telah kedaluwarsa. Silakan mulai kembali dari website.");return true;}
  const {data:result,error}=await db.rpc("trx_confirm_whatsapp_registration",{p_session_id:session.id,p_phone:phone,p_wa_id:from});
  if(error){console.error("registration confirmation RPC failed",error.code);await sendText(from,"Pendaftaran belum dapat diproses. Silakan coba kembali.");return true;}
  if(result?.status==="confirmed"){await sendText(from,"Pendaftaran TRX berhasil dikonfirmasi. Akun Anda telah dibuat. Silakan login menggunakan nomor WhatsApp dan password yang didaftarkan.");return true;}
  await sendText(from,result?.status==="duplicate"?"Nomor telepon atau email sudah terdaftar. Silakan login ke akun Anda.":"Sesi pendaftaran tidak valid atau telah kedaluwarsa. Silakan mulai kembali.");return true;
 }
 // Preserve the existing order UUID -> WhatsApp Flow confirmation entry point.
 const orderId=text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
 if(orderId){const {data:order}=await db.from("trx_orders").select("id,customer_phone").eq("id",orderId).maybeSingle();if(order&&digits(order.customer_phone)===from){const flowId=Deno.env.get("META_WHATSAPP_CONFIRMATION_FLOW_ID")??"";if(!flowId){await sendText(from,"Konfirmasi pesanan belum tersedia saat ini.");return true;}const sent=await graph(from,{type:"interactive",interactive:{type:"flow",header:{type:"text",text:"Konfirmasi pesanan"},body:{text:"Pesanan "+order.id+" siap dikonfirmasi."},footer:{text:"TRXApps"},action:{name:"flow",parameters:{flow_message_version:"3",flow_token:order.id,flow_id:flowId,flow_cta:"Konfirmasi",flow_action:"navigate",flow_action_payload:{screen:"WELCOME",data:{order_id:order.id}}}}}});if(!sent.response.ok)console.error("order Flow send failed",sent.result);return true;}}
 return true;
}
Deno.serve(async req=>{const url=new URL(req.url),verify=Deno.env.get("WHATSAPP_VERIFY_TOKEN")??"";
 if(req.method==="GET"){if(url.searchParams.get("hub.verify_token")===verify)return new Response(url.searchParams.get("hub.challenge")??"",{headers:{"Content-Type":"text/plain"}});return json({error:"WEBHOOK_VERIFICATION_FAILED"},403);}
 if(req.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
 const raw=await req.text();if(!await validSignature(raw,req.headers.get("x-hub-signature-256"),Deno.env.get("META_APP_SECRET")??""))return json({error:"INVALID_SIGNATURE"},401);
 let payload:any;try{payload=JSON.parse(raw)}catch{return json({error:"INVALID_JSON"},400);}
 const supabaseUrl=Deno.env.get("SUPABASE_URL")??"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SUPABASE_SECRET_KEY")??"";if(!supabaseUrl||!service)return json({error:"SERVER_CONFIGURATION_ERROR"},500);
 const db=createClient(supabaseUrl,service,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  for(const entry of payload?.entry??[])for(const change of entry?.changes??[])for(const message of change?.value?.messages??[]){
   let inboxId:string|null=null;
   try{
    const claimed=await handleMessage(db,message);
    if(message?.id&&claimed){const {data,error:lookupError}=await db.from("trx_whatsapp_messages").select("id").eq("wamid",message.id).eq("status","processing").maybeSingle();if(lookupError)throw Error("INBOUND_FINALIZE_LOOKUP_FAILED");inboxId=data?.id??null;if(inboxId){const {error:finalizeError}=await db.from("trx_whatsapp_messages").update({status:"processed",error_details:null,updated_at:new Date().toISOString()}).eq("id",inboxId).eq("status","processing");if(finalizeError)throw Error("INBOUND_FINALIZE_FAILED");}}
   }catch(error){
    if(message?.id){const {data,error:lookupError}=await db.from("trx_whatsapp_messages").select("id").eq("wamid",message.id).eq("status","processing").maybeSingle();if(lookupError)console.error("inbound failure lookup failed",lookupError.code);inboxId=data?.id??null;}
    if(inboxId){const {error:failureUpdateError}=await db.from("trx_whatsapp_messages").update({status:"failed",error_details:{message:error instanceof Error?error.message:"unknown"},updated_at:new Date().toISOString()}).eq("id",inboxId).eq("status","processing");if(failureUpdateError)console.error("inbound failure status update failed",failureUpdateError.code);}
    throw error;
   }
  }
  return json({received:true});
 }catch(e){console.error("WhatsApp webhook processing failed",e instanceof Error?e.message:"unknown");return json({error:"WEBHOOK_PROCESSING_FAILED"},500);}
});