import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

type DbClient = ReturnType<typeof createClient<any>>;

type OutboxRow = {
  id: string;
  event_type: string;
  to_phone: string;
  payload: Record<string, unknown>;
  secret_payload_ciphertext: string | null;
  attempt_count: number;
  max_attempts: number;
  locked_by: string;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function decryptPayload(ciphertext: string): Promise<Record<string, unknown>> {
  const encodedKey = Deno.env.get("WHATSAPP_OUTBOX_ENCRYPTION_KEY") ?? "";
  if (!encodedKey) throw new Error("OUTBOX_ENCRYPTION_KEY_NOT_CONFIGURED");
  const keyBytes = decodeBase64Url(encodedKey);
  if (keyBytes.length !== 32) throw new Error("OUTBOX_ENCRYPTION_KEY_INVALID");
  const packed = decodeBase64Url(ciphertext);
  if (packed.length < 29) throw new Error("OUTBOX_CIPHERTEXT_INVALID");
  const iv = packed.slice(0, 12);
  const encrypted = packed.slice(12);
  const key = await crypto.subtle.importKey("raw", toArrayBuffer(keyBytes), "AES-GCM", false, ["decrypt"]);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, encrypted);
  const parsed: unknown = JSON.parse(new TextDecoder().decode(clear));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("OUTBOX_SECRET_PAYLOAD_INVALID");
  }
  return parsed as Record<string, unknown>;
}

function graphConfig() {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN") ??
    Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") ?? "";
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ??
    Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID") ?? "";
  const version = Deno.env.get("WHATSAPP_API_VERSION") ??
    Deno.env.get("META_GRAPH_API_VERSION") ?? "v23.0";
  if (!token || !phoneId) throw new Error("WHATSAPP_NOT_CONFIGURED");
  return { token, phoneId, version };
}

function retryDelay(attempt: number): number {
  const base = Math.min(6 * 60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attempt - 1));
  const jitter = crypto.getRandomValues(new Uint32Array(1))[0] / 0xffffffff;
  return Math.floor(base * (1 + jitter * 0.2));
}

function retryAfter(response: Response): number | null {
  const raw = response.headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 24 * 60 * 60 * 1000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, Math.min(date - Date.now(), 24 * 60 * 60 * 1000)) : null;
}

async function send(row: OutboxRow, payload: Record<string, unknown>) {
  const { token, phoneId, version } = graphConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    let response: Response;
    try {
      response = await fetch(
        "https://graph.facebook.com/" + version + "/" + phoneId + "/messages",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: row.to_phone.replace(/^\+/, ""),
            biz_opaque_callback_data: row.id,
            ...payload,
          }),
          signal: controller.signal,
        },
      );
    } catch (cause) {
      const error = new Error("WHATSAPP_GRAPH_OUTCOME_UNKNOWN", { cause });
      Object.assign(error, { status: 0, outcomeUnknown: true });
      throw error;
    }
    const result = await response.json().catch(() => ({}));
    const messageId = result?.messages?.[0]?.id;
    if (!response.ok || typeof messageId !== "string" || !messageId) {
      const error = new Error("WHATSAPP_GRAPH_SEND_FAILED");
      Object.assign(error, {
        status: response.status,
        retryAfterMs: retryAfter(response),
        providerCode: result?.error?.code ?? null,
        outcomeUnknown: response.status === 408 || response.status >= 500,
      });
      throw error;
    }
    return { messageId, result };
  } finally {
    clearTimeout(timeout);
  }
}

function isRetryable(error: unknown): boolean {
  const status = Number((error as { status?: number })?.status ?? 0);
  return status === 409 || status === 425 || status === 429;
}

async function failItem(db: DbClient, row: OutboxRow, workerId: string, error: unknown) {
  const retryable = isRetryable(error);
  const attempt = row.attempt_count;
  const retryMs = Number((error as { retryAfterMs?: number })?.retryAfterMs);
  const delay = Number.isFinite(retryMs) && retryMs >= 0
    ? Math.max(1_000, retryMs)
    : retryDelay(attempt);
  const nextAttempt = retryable
    ? new Date(Date.now() + Math.max(1_000, Math.min(delay, 24 * 60 * 60 * 1000))).toISOString()
    : null;
  const safeError = {
    code: (error as { providerCode?: number })?.providerCode ?? "OUTBOX_SEND_FAILED",
    status: Number((error as { status?: number })?.status ?? 0) || null,
    retryable,
    outcome_unknown: (error as { outcomeUnknown?: boolean })?.outcomeUnknown === true,
  };
  const { data, error: rpcError } = await db.rpc("trx_whatsapp_outbox_fail", {
    p_outbox_id: row.id,
    p_worker_id: workerId,
    p_retryable: retryable,
    p_next_attempt_at: nextAttempt,
    p_error: safeError,
  });
  if (rpcError || data !== true) {
    console.error("outbox failure transition failed", row.id, rpcError?.code ?? "LEASE_LOST");
  }
}

async function recordHistory(
  db: DbClient,
  row: OutboxRow,
  messageId: string,
) {
  // Keep message history metadata-only. Never persist the decrypted provider
  // payload: login CTA URLs contain a one-time bearer token in the URL fragment.
  const { error } = await db.from("trx_whatsapp_messages").insert({
    wamid: messageId,
    direction: "outbound",
    message_type: row.event_type,
    to_phone: row.to_phone,
    status: "sent",
    payload: { outbox_id: row.id, event_type: row.event_type },
  });
  if (error && error.code !== "23505") {
    // Meta has accepted the send. Never retry the send merely because history logging failed.
    console.error("outbound message history insert failed", row.id, error.code);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const expected = Deno.env.get("TRX_WHATSAPP_OUTBOX_WORKER_SECRET") ?? "";
  const supplied = req.headers.get("x-trx-worker-secret") ?? "";
  if (!expected || supplied.length !== expected.length) {
    return json({ error: "UNAUTHORIZED" }, 401);
  }
  const suppliedBytes = new TextEncoder().encode(supplied);
  const expectedBytes = new TextEncoder().encode(expected);
  const key = await crypto.subtle.importKey(
    "raw",
    expectedBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const a = new Uint8Array(await crypto.subtle.sign("HMAC", key, suppliedBytes));
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", key, expectedBytes));
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
  if (mismatch !== 0) return json({ error: "UNAUTHORIZED" }, 401);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!url || !service) return json({ error: "SERVER_CONFIGURATION_ERROR" }, 500);

  const db = createClient<any>(url, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    graphConfig();
    const configuredKey = Deno.env.get("WHATSAPP_OUTBOX_ENCRYPTION_KEY") ?? "";
    if (decodeBase64Url(configuredKey).length !== 32) {
      throw new Error("OUTBOX_ENCRYPTION_KEY_INVALID");
    }
  } catch (error) {
    console.error("outbox worker configuration invalid", (error as Error)?.message ?? "unknown");
    return json({ error: "WORKER_CONFIGURATION_ERROR" }, 500);
  }

  const workerId = crypto.randomUUID();
  const { data: rows, error: claimError } = await db.rpc("trx_whatsapp_outbox_claim", {
    p_worker_id: workerId,
    p_limit: 5,
    p_lease_seconds: 180,
  });
  if (claimError) {
    console.error("outbox claim failed", claimError.code);
    return json({ error: "OUTBOX_CLAIM_FAILED" }, 500);
  }

  let sent = 0;
  let failed = 0;
  for (const row of (rows ?? []) as OutboxRow[]) {
    try {
      const payload = row.secret_payload_ciphertext
        ? await decryptPayload(row.secret_payload_ciphertext)
        : row.payload;
      const result = await send(row, payload);
      const { data: completed, error: completeError } = await db.rpc(
        "trx_whatsapp_outbox_complete",
        {
          p_outbox_id: row.id,
          p_worker_id: workerId,
          p_provider_message_id: result.messageId,
        },
      );
      if (completeError || completed !== true) {
        // Provider accepted the send but ownership/finalization was lost: do not
        // attempt an unsafe second completion or conceal the possible duplicate.
        console.error("outbox completion uncertain after provider acceptance", row.id);
        failed++;
        continue;
      }
      sent++;
      try {
        await recordHistory(db, row, result.messageId);
      } catch (_historyError) {
        // A history write failure must never turn an accepted send into a retry.
        console.error("outbound history write threw", row.id);
      }
    } catch (error) {
      failed++;
      console.error("outbox item failed", row.id, (error as Error)?.name ?? "Error");
      await failItem(db, row, workerId, error);
    }
  }

  return json({ claimed: (rows ?? []).length, sent, failed });
});
