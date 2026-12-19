import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const enc = new TextEncoder();

async function validSignature(raw: string, header: string | null, secret: string) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = header.slice(7);
  if (!/^[0-9a-f]{64}$/i.test(expected)) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, Uint8Array.from(expected.match(/.{2}/g)!, x => parseInt(x, 16)), enc.encode(raw));
}
const normalize = (v: unknown) => typeof v === "string" ? v.replace(/[^0-9]/g, "") : "";
function b64(bytes: Uint8Array) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
}
const graph = async (to: string, payload: unknown) => {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN") ?? Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") ?? "";
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID") ?? "";
  const version = Deno.env.get("WHATSAPP_API_VERSION") ?? Deno.env.get("META_GRAPH_API_VERSION") ?? "v23.0";
  if (!token || !phoneId) throw new Error("WHATSAPP_NOT_CONFIGURED");
  const response = await fetch("https://graph.facebook.com/" + version + "/" + phoneId + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, ...payload })
  });
  const result = await response.json().catch(() => ({}));
  return { response, result };
};
const sendText = (to: string, body: string) => graph(to, { type: "text", text: { preview_url: false, body } });
const sendRegisterButtons = (to: string, name: string) => graph(to, {
  type: "interactive",
  interactive: {
    type: "button",
    body: { text: "Halo " + name + ", konfirmasi pembuatan akun pelanggan?" },
    footer: { text: "TRXApps" },
    action: { buttons: [
      { type: "reply", reply: { id: "CONFIRM_REGISTER", title: "Konfirmasi" } },
      { type: "reply", reply: { id: "CANCEL_REGISTER", title: "Batal" } }
    ] }
  }
});

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";
  if (req.method === "GET") {
    if (url.searchParams.get("hub.verify_token") === verifyToken) return new Response(url.searchParams.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
    return json({ error: "WEBHOOK_VERIFICATION_FAILED" }, 403);
  }
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const raw = await req.text();
  if (!await validSignature(raw, req.headers.get("x-hub-signature-256"), Deno.env.get("META_APP_SECRET") ?? "")) return json({ error: "INVALID_SIGNATURE" }, 401);

  let payload: any;
  try { payload = JSON.parse(raw); } catch { return json({ error: "INVALID_JSON" }, 400); }
  const value = payload?.entry?.[0]?.changes?.[0]?.value;
  const message = value?.messages?.[0];
  if (!message?.from) return json({ received: true });

  const from = normalize(message.from);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return json({ error: "SERVER_CONFIGURATION_ERROR" }, 500);
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const text = typeof message.text?.body === "string" ? message.text.body.trim().toUpperCase() : "";
  const buttonId = message.interactive?.type === "button_reply" ? message.interactive.button_reply?.id : "";

  const { data: session } = await db.from("trx_whatsapp_login_sessions")
    .select("id,phone,status,expires_at")
    .eq("phone", "+" + from).eq("status", "pending").gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false }).limit(1).maybeSingle();

  if (text === "REGISTER") {
    if (!session) {
      await sendText(from, "Sesi registrasi tidak ditemukan atau sudah kedaluwarsa. Silakan mulai lagi dari website.");
      return json({ received: true });
    }
    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = b64(tokenBytes);
    const tokenHash = await crypto.subtle.digest("SHA-256", enc.encode(token));
    const tokenHashHex = Array.from(new Uint8Array(tokenHash)).map(x => x.toString(16).padStart(2, "0")).join("");
    await db.from("trx_whatsapp_login_sessions").update({ session_token_hash: tokenHashHex, wa_id: from, updated_at: new Date().toISOString() }).eq("id", session.id);
    const site = Deno.env.get("APP_URL") ?? "https://trxapps.github.io";
    const sent = await graph(from, {
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: "Klik tombol Login untuk menyelesaikan registrasi dan masuk ke website." },
        footer: { text: "TRXApps" },
        action: { name: "cta_url", parameters: { display_text: "Login", url: site + "/auth/whatsapp?token=" + encodeURIComponent(token) } }
      }
    });
    return json({ received: true, login_button_sent: sent.response.ok });
  }

  if (buttonId === "CANCEL_REGISTER") {
    if (session) await db.from("trx_whatsapp_login_sessions").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", session.id);
    await sendText(from, "Registrasi dibatalkan. Anda dapat memulai kembali dari website.");
    return json({ received: true, registration: "cancelled" });
  }

  if (buttonId === "CONFIRM_REGISTER") {
    if (!session) {
      await sendText(from, "Sesi registrasi sudah kedaluwarsa. Silakan mulai kembali dari website.");
      return json({ received: true });
    }
    const { data: existing } = await db.from("trx_customers").select("id").or("phone.eq.+" + from + (session.email ? ",email.eq." + session.email : "")).limit(1);
    if (existing?.length) {
      await db.from("trx_whatsapp_login_sessions").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", session.id);
      await sendText(from, "Nomor atau email tersebut sudah terdaftar.");
      return json({ received: true, registration: "duplicate" });
    }
    const { data: customer, error } = await db.from("trx_customers").insert({ name: session.name, phone: "+" + from, email: session.email, password_hash: session.password_hash }).select("id").single();
    if (error || !customer) {
      await sendText(from, "Registrasi gagal. Silakan coba lagi.");
      return json({ received: true, registration: "failed" }, 500);
    }
    await db.from("trx_whatsapp_login_sessions").update({ wa_id: from, status: "confirmed", confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", session.id);
    await sendText(from, "Registrasi berhasil. Akun pelanggan Anda sudah dibuat. Silakan kembali ke website untuk login.");
    return json({ received: true, registration: "confirmed", customer_id: customer.id });
  }

  const orderId = text.match(/[0-9a-f]{8}-[0-9a-f-]{27,36}/i)?.[0];
  if (orderId) {
    const { data: order } = await db.from("trx_orders").select("id,customer_phone").eq("id", orderId).maybeSingle();
    if (order && normalize(order.customer_phone) === from) {
      const flowId = Deno.env.get("META_WHATSAPP_CONFIRMATION_FLOW_ID") ?? "";
      if (!flowId) return json({ received: true, order_confirmation: "not_configured" });
      const sent = await graph(from, {
        type: "interactive",
        interactive: {
          type: "flow",
          header: { type: "text", text: "Konfirmasi pesanan" },
          body: { text: "Pesanan " + order.id + " siap dikonfirmasi." },
          footer: { text: "TRXApps" },
          action: { name: "flow", parameters: {
            flow_message_version: "3", flow_token: order.id, flow_id: flowId,
            flow_cta: "Konfirmasi", flow_action: "navigate",
            flow_action_payload: { screen: "WELCOME", data: { order_id: order.id } }
          }}
        }
      });
      return json({ received: true, order_confirmation_sent: sent.response.ok });
    }
  }
  return json({ received: true });
});