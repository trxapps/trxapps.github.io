// No-cost contract/simulation tests. These tests never contact Supabase or Meta.
import { assert, assertEquals, assertRejects, assertStringIncludes } from "jsr:@std/assert@1";

type Status = "pending" | "processing" | "sent" | "dead" | "uncertain";
type Item = {
  id: string; key: string; event: string; to: string; payload: Record<string, unknown>;
  status: Status; attempts: number; max: number; worker: string | null;
  leaseUntil: number | null; ciphertext: string | null; providerId: string | null;
  nextAt: number;
};
class FakeOutbox {
  items = new Map<string, Item>();
  sequence = 0;
  enqueue(input: Omit<Item, "id" | "status" | "attempts" | "worker" | "leaseUntil" | "providerId" | "nextAt">) {
    const existing = this.items.get(input.key);
    if (existing) {
      if (existing.event !== input.event || existing.to !== input.to ||
          JSON.stringify(existing.payload) !== JSON.stringify(input.payload) ||
          existing.ciphertext !== input.ciphertext) throw new Error("OUTBOX_IDEMPOTENCY_CONFLICT");
      return existing.id;
    }
    const id = String(++this.sequence);
    this.items.set(input.key, { ...input, id, status: "pending", attempts: 0,
      worker: null, leaseUntil: null, providerId: null, nextAt: 0 });
    return id;
  }
  claim(worker: string, now: number, limit = 5, leaseMs = 180_000) {
    for (const item of this.items.values()) {
      if (item.status === "processing" && (item.leaseUntil ?? 0) <= now) {
        item.status = "uncertain";
        item.ciphertext = null;
        item.worker = null; item.leaseUntil = null;
      }
    }
    return [...this.items.values()].filter(x => x.status === "pending" &&
      x.nextAt <= now && x.attempts < x.max).slice(0, limit).map(item => {
        item.status = "processing"; item.worker = worker;
        item.leaseUntil = now + leaseMs; item.attempts++;
        return item;
      });
  }
  complete(id: string, worker: string, providerId: string) {
    const item = [...this.items.values()].find(x => x.id === id);
    if (!item || item.status !== "processing" || item.worker !== worker) return false;
    item.status = "sent"; item.providerId = providerId; item.ciphertext = null;
    item.worker = null; item.leaseUntil = null; return true;
  }
  fail(id: string, worker: string, retryable: boolean, now: number, outcomeUnknown = false) {
    const item = [...this.items.values()].find(x => x.id === id);
    if (!item || item.status !== "processing" || item.worker !== worker) return false;
    item.status = outcomeUnknown ? "uncertain" : retryable && item.attempts < item.max ? "pending" : "dead";
    if (item.status === "dead" || item.status === "uncertain") item.ciphertext = null;
    item.nextAt = now + 60_000; item.worker = null; item.leaseUntil = null; return true;
  }
}
const read = (path: string) => Deno.readTextFile(new URL(path, import.meta.url));

Deno.test("webhook and worker use the same outbox RPC contract", async () => {
  const [webhook, worker, migration] = await Promise.all([
    read("../functions/trx-whatsapp-webhook/index.ts"),
    read("../functions/trx-whatsapp-outbox-worker/index.ts"),
    read("../migrations/20261219170000_create_trx_whatsapp_outbox.sql"),
  ]);
  for (const name of ["trx_whatsapp_outbox_enqueue", "trx_confirm_whatsapp_login",
    "trx_confirm_whatsapp_registration"]) assertStringIncludes(webhook, name);
  for (const name of ["trx_whatsapp_outbox_claim", "trx_whatsapp_outbox_complete",
    "trx_whatsapp_outbox_fail"]) assertStringIncludes(worker, name);
  for (const name of ["trx_whatsapp_outbox_enqueue", "trx_whatsapp_outbox_claim",
    "trx_whatsapp_outbox_complete", "trx_whatsapp_outbox_fail"]) assertStringIncludes(migration, name);
  assertStringIncludes(migration, "for update skip locked");
  assertStringIncludes(migration, "on conflict (idempotency_key) do nothing");
  assertStringIncludes(migration, "trx_whatsapp_outbox_reconcile");
  assertStringIncludes(migration, "status = 'uncertain'");
  assertStringIncludes(migration, "secret_payload_ciphertext = null");
  assertStringIncludes(webhook, "processing_token");
  assertStringIncludes(webhook, "trx_whatsapp_outbox_reconcile");
});

Deno.test("SQL RPC signatures retain the parameters used by webhook and worker", async () => {
  const [webhook, worker, migration] = await Promise.all([
    read("../functions/trx-whatsapp-webhook/index.ts"),
    read("../functions/trx-whatsapp-outbox-worker/index.ts"),
    read("../migrations/20261219170000_create_trx_whatsapp_outbox.sql"),
  ]);
  for (const parameter of [
    "p_idempotency_key", "p_event_type", "p_to_phone", "p_payload",
    "p_secret_payload_ciphertext", "p_max_attempts",
    "p_session_id", "p_customer_id", "p_wa_id", "p_token_hash",
  ]) assertStringIncludes(webhook, parameter);
  for (const parameter of [
    "p_worker_id", "p_limit", "p_lease_seconds", "p_outbox_id",
    "p_provider_message_id", "p_retryable", "p_next_attempt_at", "p_error",
  ]) assertStringIncludes(worker, parameter);
  assertStringIncludes(migration, "trx_whatsapp_outbox_claim(\n  p_worker_id uuid,\n  p_limit integer default 10,\n  p_lease_seconds integer default 120");
  assertStringIncludes(migration, "trx_whatsapp_outbox_reconcile(\n  p_outbox_id uuid,\n  p_provider_message_id text,\n  p_delivery_status text");
  assertStringIncludes(migration, "trx_whatsapp_outbox_fail(\n  p_outbox_id uuid,\n  p_worker_id uuid,\n  p_retryable boolean,\n  p_next_attempt_at timestamptz,\n  p_error jsonb");
});

Deno.test("webhook enqueues outbound messages; worker owns Graph API delivery", async () => {
  const webhook = await read("../functions/trx-whatsapp-webhook/index.ts");
  const worker = await read("../functions/trx-whatsapp-outbox-worker/index.ts");
  assertStringIncludes(webhook, 'db.rpc("trx_whatsapp_outbox_enqueue"');
  assertEquals(webhook.includes("graph.facebook.com"), false);
  assertStringIncludes(worker, "https://graph.facebook.com/");
});

Deno.test("idempotent webhook replay does not create a second logical outbox item", () => {
  const queue = new FakeOutbox();
  const input = { key: "wa:wamid.123:login-prompt", event: "auth.challenge_prompt",
    to: "+60123456789", payload: { type: "text", text: { body: "Confirm" } },
    max: 12, ciphertext: null };
  const first = queue.enqueue(input);
  const replay = queue.enqueue(input);
  assertEquals(first, replay);
  assertEquals(queue.items.size, 1);
  assertRejects(() => Promise.resolve().then(() => queue.enqueue({
    ...input, payload: { type: "text", text: { body: "Different" } },
  })), Error, "OUTBOX_IDEMPOTENCY_CONFLICT");
});

Deno.test("worker claims bounded batch and fences completion to lease owner", () => {
  const queue = new FakeOutbox();
  for (let i = 0; i < 7; i++) queue.enqueue({
    key: `wa:msg-${i}:reply`, event: "auth.challenge_prompt", to: "+60123456789",
    payload: { type: "text" }, max: 12, ciphertext: null,
  });
  const claimed = queue.claim("worker-A", 1_000, 5);
  assertEquals(claimed.length, 5);
  assertEquals(queue.complete(claimed[0].id, "worker-B", "wamid.fake"), false);
  assertEquals(queue.complete(claimed[0].id, "worker-A", "wamid.fake"), true);
  assertEquals(claimed[0].status, "sent");
});

Deno.test("retryable failure returns item to pending; permanent failure dead-letters", () => {
  const queue = new FakeOutbox();
  const retryId = queue.enqueue({ key: "wa:retry:reply", event: "auth.challenge_prompt",
    to: "+60123456789", payload: {}, max: 3, ciphertext: null });
  const deadId = queue.enqueue({ key: "wa:permanent:reply", event: "auth.challenge_prompt",
    to: "+60123456789", payload: {}, max: 3, ciphertext: null });
  queue.claim("worker-A", 1_000);
  assertEquals(queue.fail(retryId, "worker-A", true, 1_000), true);
  assertEquals(queue.fail(deadId, "worker-A", false, 1_000), true);
  assertEquals(queue.items.get("wa:retry:reply")?.status, "pending");
  assertEquals(queue.items.get("wa:permanent:reply")?.status, "dead");
});

Deno.test("expired lease is quarantined instead of automatically resent", () => {
  const queue = new FakeOutbox();
  const id = queue.enqueue({ key: "wa:lease:reply", event: "auth.challenge_prompt",
    to: "+60123456789", payload: {}, max: 3, ciphertext: null });
  queue.claim("worker-A", 1_000, 1, 100);
  const secondClaim = queue.claim("worker-B", 1_101, 1, 100);
  assertEquals(secondClaim.length, 0);
  assertEquals(queue.items.get("wa:lease:reply")?.status, "uncertain");
  assertEquals(queue.complete(id, "worker-A", "wamid.stale"), false);
});

Deno.test("successful completion clears encrypted secret payload", () => {
  const queue = new FakeOutbox();
  const id = queue.enqueue({ key: "wa:secret:login", event: "auth.login_link",
    to: "+60123456789", payload: {}, max: 3, ciphertext: "ciphertext-only" });
  queue.claim("worker-A", 1_000);
  assertEquals(queue.complete(id, "worker-A", "wamid.login"), true);
  assertEquals(queue.items.get("wa:secret:login")?.ciphertext, null);
});


Deno.test("unknown provider outcome is quarantined and clears secret ciphertext", () => {
  const queue = new FakeOutbox();
  const id = queue.enqueue({ key: "wa:unknown:login", event: "auth.login_link",
    to: "+60123456789", payload: {}, max: 3, ciphertext: "sensitive-ciphertext" });
  queue.claim("worker-A", 1_000);
  assertEquals(queue.fail(id, "worker-A", false, 2_000, true), true);
  assertEquals(queue.items.get("wa:unknown:login")?.status, "uncertain");
  assertEquals(queue.items.get("wa:unknown:login")?.ciphertext, null);
});

Deno.test("outbound history is metadata-only and cannot persist decrypted login URL", async () => {
  const worker = await read("../functions/trx-whatsapp-outbox-worker/index.ts");
  assertStringIncludes(worker, "payload: { outbox_id: row.id, event_type: row.event_type }");
  assertStringIncludes(worker, "message_type: row.event_type");
  assertEquals(worker.includes("payload: { ...payload"), false);
  assertEquals(worker.includes("recordHistory(db, row, result.messageId, payload)"), false);
});

Deno.test("inbound duplicate processing is retried, stale claims are fenced, completed duplicates are ignored", async () => {
  const webhook = await read("../functions/trx-whatsapp-webhook/index.ts");
  assertStringIncludes(webhook, "INBOUND_DUPLICATE_STILL_PROCESSING");
  assertStringIncludes(webhook, "INBOUND_STALE_RECLAIM_RACE");
  assertStringIncludes(webhook, "INBOUND_DUPLICATE_NOT_TERMINAL");
  assertStringIncludes(webhook, '.lt("updated_at", staleBefore)');
  assertStringIncludes(webhook, '.eq("processing_token", claimToken)');
  assertStringIncludes(webhook, '["processed", "sent", "delivered", "read"].includes(prior.data.status)');
});

Deno.test("inbound webhook finalization is fenced by processing token", async () => {
  const webhook = await read("../functions/trx-whatsapp-webhook/index.ts");
  assertStringIncludes(webhook, "const claimToken = crypto.randomUUID()");
  assertStringIncludes(webhook, '.eq("processing_token", claimToken)');
});

Deno.test("AES-GCM payload encryption round-trips without external services", async () => {
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const original = new TextEncoder().encode(JSON.stringify({ type: "interactive", url: "https://example.invalid/#token=fake" }));
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt", "decrypt"]);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, original);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, encrypted);
  assertEquals(new TextDecoder().decode(clear), new TextDecoder().decode(original));
});

Deno.test("worker enforces its private trigger and required delivery configuration", async () => {
  const worker = await read("../functions/trx-whatsapp-outbox-worker/index.ts");
  for (const setting of [
    "TRX_WHATSAPP_OUTBOX_WORKER_SECRET",
    "WHATSAPP_OUTBOX_ENCRYPTION_KEY",
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]) assertStringIncludes(worker, setting);
  assertStringIncludes(worker, 'req.headers.get("x-trx-worker-secret")');
  assertStringIncludes(worker, "biz_opaque_callback_data: row.id");
  assertStringIncludes(worker, "response.status === 408 || response.status >= 500");
  assertStringIncludes(worker, "return status === 409 || status === 425 || status === 429");
  assertStringIncludes(worker, "controller.abort()");
});
