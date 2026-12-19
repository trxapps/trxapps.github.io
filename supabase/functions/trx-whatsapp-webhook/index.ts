import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const enc = new TextEncoder();

async function validSignature(raw: string, header: string | null, secret: string) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const hex = header.slice(7);
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(hex.match(/.{2}/g)!, (x) => parseInt(x, 16)),
    enc.encode(raw),
  );
}

const digits = (value: unknown) =>
  typeof value === "string" ? value.replace(/\D/g, "") : "";

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
}

function decodeBase64Url(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function encryptPayload(payload: Record<string, unknown>) {
  const configured = Deno.env.get("WHATSAPP_OUTBOX_ENCRYPTION_KEY") ?? "";
  if (!configured) throw new Error("OUTBOX_ENCRYPTION_KEY_NOT_CONFIGURED");
  const rawKey = decodeBase64Url(configured);
  if (rawKey.length !== 32) throw new Error("OUTBOX_ENCRYPTION_KEY_INVALID");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const clear = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(JSON.stringify(payload)),
  );
  const combined = new Uint8Array(iv.length + clear.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(clear), iv.length);
  return base64Url(combined);
}

const replyId = (message: any) =>
  message?.interactive?.button_reply?.id ??
  message?.button?.payload ??
  message?.interactive?.list_reply?.id ??
  "";

const site = () =>
  (Deno.env.get("APP_URL") ?? "https://trxapps.github.io").replace(/\/$/, "");

function idempotencyKey(message: any, suffix: string) {
  const source = typeof message?.id === "string" && message.id
    ? message.id
    : crypto.randomUUID();
  const safe = source.replace(/[^A-Za-z0-9._:-]/g, "_").slice(0, 140);
  return "wa:" + safe + ":" + suffix;
}

async function enqueue(
  db: any,
  message: any,
  suffix: string,
  eventType: string,
  to: string,
  payload: Record<string, unknown>,
  secretCiphertext: string | null = null,
) {
  const { data, error } = await db.rpc("trx_whatsapp_outbox_enqueue", {
    p_idempotency_key: idempotencyKey(message, suffix),
    p_event_type: eventType,
    p_to_phone: "+" + digits(to),
    p_payload: payload,
    p_secret_payload_ciphertext: secretCiphertext,
    p_max_attempts: 12,
  });
  if (error || !data) {
    console.error("WhatsApp outbox enqueue failed", error?.code ?? "NO_OUTBOX_ID");
    throw new Error("WHATSAPP_OUTBOX_ENQUEUE_FAILED");
  }
  return data as string;
}

const textPayload = (body: string) => ({
  type: "text",
  text: { preview_url: false, body },
});

async function enqueueText(db: any, message: any, suffix: string, to: string, body: string) {
  return enqueue(
    db,
    message,
    suffix,
    suffix.startsWith("order")
      ? "order.flow_prompt"
      : suffix.includes("cancelled")
      ? "auth.challenge_cancelled"
      : "auth.challenge_prompt",
    to,
    textPayload(body),
  );
}

async function enqueueButtons(
  db: any,
  message: any,
  suffix: string,
  to: string,
  body: string,
  yes: string,
  no: string,
) {
  return enqueue(db, message, suffix, "auth.challenge_prompt", to, {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      footer: { text: "TRXApps" },
      action: {
        buttons: [
          { type: "reply", reply: { id: yes, title: "Konfirmasi" } },
          { type: "reply", reply: { id: no, title: "Batal" } },
        ],
      },
    },
  });
}

async function handleMessage(db: any, message: any, claimToken: string): Promise<boolean> {
  const from = digits(message.from);
  const phone = "+" + from;
  const text = typeof message.text?.body === "string"
    ? message.text.body.trim().toUpperCase()
    : "";
  const button = replyId(message);
  const now = new Date().toISOString();
  if (!from) return true;

  // Persist and claim inbound messages before creating outbound intents.
  let inboxId: string | null = null;
  let alreadyClaimed = false;
  if (message.id) {
    const inserted = await db.from("trx_whatsapp_messages").insert({
      wamid: message.id,
      direction: "inbound",
      message_type: typeof message.type === "string" ? message.type : "unknown",
      from_phone: phone,
      status: "processing",
      processing_token: claimToken,
      payload: message,
    }).select("id").maybeSingle();

    if (!inserted.error) {
      inboxId = inserted.data?.id ?? null;
      alreadyClaimed = Boolean(inboxId);
    } else if (inserted.error.code === "23505") {
      const prior = await db.from("trx_whatsapp_messages")
        .select("id,status,updated_at")
        .eq("wamid", message.id)
        .maybeSingle();
      if (prior.error || !prior.data) {
        throw new Error("INBOUND_DEDUPE_LOOKUP_FAILED");
      }
      if (["processed", "sent", "delivered", "read"].includes(prior.data.status)) {
        // A completed duplicate is safe to acknowledge without replaying effects.
        return false;
      }
      if (prior.data.status === "failed" || prior.data.status === "queued") {
        inboxId = prior.data.id;
      } else if (prior.data.status === "processing") {
        const updatedAt = Date.parse(prior.data.updated_at);
        const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        if (!Number.isFinite(updatedAt) || updatedAt >= Date.now() - 5 * 60 * 1000) {
          // Do not ACK an in-flight delivery: Meta must retry if the owner crashes.
          throw new Error("INBOUND_DUPLICATE_STILL_PROCESSING");
        }
        const reclaimed = await db.from("trx_whatsapp_messages")
          .update({ status: "processing", processing_token: claimToken, error_details: null, updated_at: now })
          .eq("id", prior.data.id)
          .eq("status", "processing")
          .lt("updated_at", staleBefore)
          .select("id")
          .maybeSingle();
        if (reclaimed.error) throw new Error("INBOUND_STALE_RECLAIM_FAILED");
        if (!reclaimed.data) {
          // A concurrent worker may have completed/reclaimed it. Re-read before deciding.
          const latest = await db.from("trx_whatsapp_messages")
            .select("status")
            .eq("id", prior.data.id)
            .maybeSingle();
          if (latest.error) throw new Error("INBOUND_RECLAIM_VERIFY_FAILED");
          if (["processed", "sent", "delivered", "read"].includes(latest.data?.status)) return false;
          throw new Error("INBOUND_STALE_RECLAIM_RACE");
        }
        inboxId = prior.data.id;
        alreadyClaimed = true;
      } else {
        // Unknown/nonterminal states are not safe to acknowledge as completed.
        throw new Error("INBOUND_DUPLICATE_NOT_TERMINAL");
      }
    } else {
      console.error("inbound message persistence failed", inserted.error.code);
      throw new Error("INBOUND_DEDUPE_FAILED");
    }

    if (inboxId && !alreadyClaimed) {
      const claimed = await db.from("trx_whatsapp_messages")
        .update({ status: "processing", processing_token: claimToken, error_details: null, updated_at: now })
        .eq("id", inboxId)
        .in("status", ["queued", "failed"])
        .select("id")
        .maybeSingle();
      if (claimed.error) throw new Error("INBOUND_CLAIM_FAILED");
      if (!claimed.data) return false;
    }
  }

  const loginReply = button === "TRX_AUTH_LOGIN_CONFIRM" ||
    button === "TRX_AUTH_LOGIN_CANCEL";
  const registerReply = button === "TRX_AUTH_REGISTER_CONFIRM" ||
    button === "TRX_AUTH_REGISTER_CANCEL";

  if (text === "LOGIN") {
    const { data: customer, error: customerError } = await db.from("trx_customers")
      .select("id").eq("phone", phone).maybeSingle();
    const { data: session, error: sessionError } = await db.from("trx_whatsapp_login_sessions")
      .select("id,phone,wa_id,status,expires_at")
      .eq("phone", phone).eq("status", "pending").gt("expires_at", now)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (customerError || sessionError) throw new Error("LOGIN_CHALLENGE_LOOKUP_FAILED");
    if (!customer || !session) {
      await enqueueText(
        db, message, "login-unavailable", from,
        "Permintaan login tidak dapat diproses. Silakan mulai kembali dari halaman login TRX.",
      );
      return true;
    }
    await enqueueButtons(
      db, message, "login-prompt", from,
      "Konfirmasi login akun TRX ini?",
      "TRX_AUTH_LOGIN_CONFIRM", "TRX_AUTH_LOGIN_CANCEL",
    );
    return true;
  }

  if (text === "DAFTAR") {
    const { data: session, error: sessionError } = await db.from("trx_whatsapp_registration_sessions")
      .select("id,name,phone,status,expires_at,wa_id")
      .eq("phone", phone).eq("status", "pending").gt("expires_at", now)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (sessionError) throw new Error("REGISTRATION_CHALLENGE_LOOKUP_FAILED");
    if (!session) {
      await enqueueText(
        db, message, "register-unavailable", from,
        "Sesi pendaftaran tidak ditemukan atau telah kedaluwarsa. Silakan mulai kembali dari website.",
      );
      return true;
    }
    if (session.wa_id && session.wa_id !== from) {
      await enqueueText(
        db, message, "register-wrong-sender", from,
        "Sesi pendaftaran ini sudah terhubung ke nomor WhatsApp lain.",
      );
      return true;
    }
    const { error: bindError } = await db.from("trx_whatsapp_registration_sessions")
      .update({ wa_id: from, updated_at: now })
      .eq("id", session.id)
      .eq("status", "pending")
      .or("wa_id.is.null,wa_id.eq." + from);
    if (bindError) throw new Error("REGISTRATION_SENDER_BIND_FAILED");
    await enqueueButtons(
      db, message, "register-prompt", from,
      "Halo " + session.name + ", konfirmasi pembuatan akun TRX?",
      "TRX_AUTH_REGISTER_CONFIRM", "TRX_AUTH_REGISTER_CANCEL",
    );
    return true;
  }

  if (loginReply) {
    const { data: session, error: sessionError } = await db.from("trx_whatsapp_login_sessions")
      .select("id,phone,status,expires_at,customer_id")
      .eq("phone", phone).eq("status", "pending").gt("expires_at", now)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (sessionError) throw new Error("LOGIN_SESSION_LOOKUP_FAILED");

    if (button === "TRX_AUTH_LOGIN_CANCEL") {
      if (session) {
        const { error } = await db.from("trx_whatsapp_login_sessions")
          .update({ status: "cancelled", updated_at: now })
          .eq("id", session.id).eq("status", "pending");
        if (error) throw new Error("LOGIN_CANCEL_FAILED");
      }
      await enqueueText(db, message, "login-cancelled", from, "Login WhatsApp dibatalkan.");
      return true;
    }

    if (!session) {
      await enqueueText(
        db, message, "login-expired", from,
        "Sesi login tidak ditemukan atau telah kedaluwarsa. Silakan mulai lagi dari website.",
      );
      return true;
    }
    const { data: customer, error: customerError } = await db.from("trx_customers")
      .select("id").eq("phone", phone).maybeSingle();
    if (customerError) throw new Error("LOGIN_CUSTOMER_LOOKUP_FAILED");
    if (!customer) {
      const { error } = await db.from("trx_whatsapp_login_sessions")
        .update({ status: "cancelled", updated_at: now })
        .eq("id", session.id).eq("status", "pending");
      if (error) throw new Error("LOGIN_CANCEL_FAILED");
      await enqueueText(
        db, message, "login-no-customer", from,
        "Akun tidak ditemukan. Silakan periksa nomor atau daftar melalui WhatsApp.",
      );
      return true;
    }

    const token = base64Url(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = await sha256(token);
    const link = site() + "/auth/whatsapp#token=" + encodeURIComponent(token);
    const loginPayload = {
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: "Login berhasil dikonfirmasi. Buka tautan ini untuk menyelesaikan login ke TRX." },
        footer: { text: "TRXApps" },
        action: {
          name: "cta_url",
          parameters: { display_text: "Lanjutkan Login", url: link },
        },
      },
    };
    const ciphertext = await encryptPayload(loginPayload);
    const { data: confirmation, error: confirmationError } = await db.rpc(
      "trx_confirm_whatsapp_login",
      {
        p_session_id: session.id,
        p_customer_id: customer.id,
        p_wa_id: from,
        p_token_hash: tokenHash,
        p_to_phone: phone,
        p_payload: {},
        p_secret_payload_ciphertext: ciphertext,
      },
    );
    if (confirmationError) {
      console.error("login confirmation/outbox RPC failed", confirmationError.code);
      throw new Error("LOGIN_CONFIRMATION_FAILED");
    }
    if (confirmation?.status !== "confirmed") {
      await enqueueText(
        db, message, "login-already-used", from,
        "Sesi login sudah digunakan atau kedaluwarsa. Silakan mulai kembali dari halaman login TRX.",
      );
    }
    return true;
  }

  if (registerReply) {
    const { data: session, error: sessionError } = await db.from("trx_whatsapp_registration_sessions")
      .select("id,phone,status,expires_at,wa_id")
      .eq("phone", phone).eq("wa_id", from).eq("status", "pending").gt("expires_at", now)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (sessionError) throw new Error("REGISTRATION_SESSION_LOOKUP_FAILED");

    if (button === "TRX_AUTH_REGISTER_CANCEL") {
      if (session) {
        const { error } = await db.from("trx_whatsapp_registration_sessions")
          .update({ status: "cancelled", wa_id: from, updated_at: now })
          .eq("id", session.id).eq("status", "pending");
        if (error) throw new Error("REGISTRATION_CANCEL_FAILED");
      }
      await enqueueText(
        db, message, "register-cancelled", from,
        "Pendaftaran dibatalkan. Anda dapat memulai kembali dari website.",
      );
      return true;
    }

    if (!session) {
      await enqueueText(
        db, message, "register-expired", from,
        "Sesi pendaftaran tidak ditemukan atau telah kedaluwarsa. Silakan mulai kembali dari website.",
      );
      return true;
    }

    const { data: result, error } = await db.rpc("trx_confirm_whatsapp_registration", {
      p_session_id: session.id,
      p_phone: phone,
      p_wa_id: from,
    });
    if (error) {
      console.error("registration confirmation RPC failed", error.code);
      throw new Error("REGISTRATION_CONFIRMATION_FAILED");
    }
    if (result?.status === "confirmed") return true;
    await enqueueText(
      db,
      message,
      "register-" + (result?.status === "duplicate" ? "duplicate" : "invalid"),
      from,
      result?.status === "duplicate"
        ? "Nomor telepon atau email sudah terdaftar. Silakan login ke akun Anda."
        : "Sesi pendaftaran tidak valid atau telah kedaluwarsa. Silakan mulai kembali.",
    );
    return true;
  }

  // Preserve the existing order UUID -> WhatsApp Flow confirmation entry point.
  const orderId = text.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  )?.[0];
  if (orderId) {
    const { data: order, error } = await db.from("trx_orders")
      .select("id,customer_phone").eq("id", orderId).maybeSingle();
    if (error) throw new Error("ORDER_LOOKUP_FAILED");
    if (order && digits(order.customer_phone) === from) {
      const flowId = Deno.env.get("META_WHATSAPP_CONFIRMATION_FLOW_ID") ?? "";
      if (!flowId) {
        await enqueueText(
          db, message, "order-flow-unavailable", from,
          "Konfirmasi pesanan belum tersedia saat ini.",
        );
        return true;
      }
      await enqueue(
        db,
        message,
        "order-flow:" + order.id,
        "order.flow_prompt",
        from,
        {
          type: "interactive",
          interactive: {
            type: "flow",
            header: { type: "text", text: "Konfirmasi pesanan" },
            body: { text: "Pesanan " + order.id + " siap dikonfirmasi." },
            footer: { text: "TRXApps" },
            action: {
              name: "flow",
              parameters: {
                flow_message_version: "3",
                flow_token: order.id,
                flow_id: flowId,
                flow_cta: "Konfirmasi",
                flow_action: "navigate",
                flow_action_payload: {
                  screen: "WELCOME",
                  data: { order_id: order.id },
                },
              },
            },
          },
        },
      );
      return true;
    }
  }
  return true;
}

Deno.serve(async (request) => {
  const url = new URL(request.url);
  const verify = Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";
  if (request.method === "GET") {
    if (url.searchParams.get("hub.verify_token") === verify) {
      return new Response(url.searchParams.get("hub.challenge") ?? "", {
        headers: { "Content-Type": "text/plain" },
      });
    }
    return json({ error: "WEBHOOK_VERIFICATION_FAILED" }, 403);
  }
  if (request.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const raw = await request.text();
  if (!await validSignature(
    raw,
    request.headers.get("x-hub-signature-256"),
    Deno.env.get("META_APP_SECRET") ?? "",
  )) return json({ error: "INVALID_SIGNATURE" }, 401);

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "INVALID_JSON" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!supabaseUrl || !service) return json({ error: "SERVER_CONFIGURATION_ERROR" }, 500);
  const db = createClient(supabaseUrl, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        for (const delivery of change?.value?.statuses ?? []) {
          const outboxId = delivery?.biz_opaque_callback_data;
          const providerId = delivery?.id;
          const deliveryStatus = delivery?.status;
          if (
            typeof outboxId === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(outboxId) &&
            typeof providerId === "string" &&
            ["sent", "delivered", "read"].includes(deliveryStatus)
          ) {
            const { data, error } = await db.rpc("trx_whatsapp_outbox_reconcile", {
              p_outbox_id: outboxId,
              p_provider_message_id: providerId,
              p_delivery_status: deliveryStatus,
            });
            if (error) {
              console.error("outbox delivery reconciliation failed", error.code);
              throw new Error("OUTBOX_DELIVERY_RECONCILIATION_FAILED");
            }
            if (data !== true) {
              console.warn("outbox delivery callback did not match an active record", outboxId);
            }
          }
        }
        for (const message of change?.value?.messages ?? []) {
          let inboxId: string | null = null;
          const claimToken = crypto.randomUUID();
          try {
            const claimed = await handleMessage(db, message, claimToken);
            if (message?.id && claimed) {
              const { data, error } = await db.from("trx_whatsapp_messages")
                .select("id")
                .eq("wamid", message.id)
                .eq("status", "processing")
                .eq("processing_token", claimToken)
                .maybeSingle();
              if (error) throw new Error("INBOUND_FINALIZE_LOOKUP_FAILED");
              inboxId = data?.id ?? null;
              if (inboxId) {
                const { error: finalizeError } = await db.from("trx_whatsapp_messages")
                  .update({
                    status: "processed",
                    processing_token: null,
                    error_details: null,
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", inboxId)
                  .eq("status", "processing")
                  .eq("processing_token", claimToken);
                if (finalizeError) throw new Error("INBOUND_FINALIZE_FAILED");
              }
            }
          } catch (error) {
            if (message?.id) {
              const { data, error: lookupError } = await db.from("trx_whatsapp_messages")
                .select("id")
                .eq("wamid", message.id)
                .eq("status", "processing")
                .eq("processing_token", claimToken)
                .maybeSingle();
              if (lookupError) console.error("inbound failure lookup failed", lookupError.code);
              inboxId = data?.id ?? null;
            }
            if (inboxId) {
              const { error: failureError } = await db.from("trx_whatsapp_messages")
                .update({
                  status: "failed",
                  processing_token: null,
                  error_details: { message: error instanceof Error ? error.message : "unknown" },
                  updated_at: new Date().toISOString(),
                })
                .eq("id", inboxId)
                .eq("status", "processing")
                .eq("processing_token", claimToken);
              if (failureError) {
                console.error("inbound failure status update failed", failureError.code);
              }
            }
            throw error;
          }
        }
      }
    }
    return json({ received: true });
  } catch (error) {
    console.error(
      "WhatsApp webhook processing failed",
      error instanceof Error ? error.message : "unknown",
    );
    return json({ error: "WEBHOOK_PROCESSING_FAILED" }, 500);
  }
});
