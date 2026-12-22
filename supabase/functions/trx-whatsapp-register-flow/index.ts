import { Buffer } from "node:buffer";
import crypto from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { extractPhoneFromFlow } from "../_shared/trx-whatsapp-register.ts";

const TAG_LENGTH = 16;

interface EncryptedFlowRequest {
  encrypted_flow_data?: unknown;
  encrypted_aes_key?: unknown;
  initial_vector?: unknown;
}

interface DecryptedFlowBody {
  version?: string;
  action?: string;
  screen?: string;
  data?: Record<string, unknown>;
  flow_token?: string;
}

class FlowDecryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FlowDecryptionError";
  }
}

function normalizePem(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

function verifySignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const receivedHex = signatureHeader.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) return false;

  const expectedHex = crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const receivedBuf = Buffer.from(receivedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  return receivedBuf.length === expectedBuf.length && crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

function decryptRequest(
  payload: EncryptedFlowRequest,
  privateKeyPem: string,
  passphrase?: string,
): {
  decryptedBody: DecryptedFlowBody;
  aesKeyBuffer: Buffer;
  initialVectorBuffer: Buffer;
} {
  if (
    typeof payload.encrypted_aes_key !== "string" ||
    typeof payload.encrypted_flow_data !== "string" ||
    typeof payload.initial_vector !== "string"
  ) {
    throw new FlowDecryptionError("Missing required encrypted payload fields");
  }

  try {
    const privateKey = crypto.createPrivateKey({
      key: privateKeyPem,
      ...(passphrase ? { passphrase } : {}),
    });
    const encryptedAesKey = Buffer.from(payload.encrypted_aes_key, "base64");
    const aesKeyBuffer = crypto.privateDecrypt({
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    }, encryptedAesKey);

    const initialVectorBuffer = Buffer.from(payload.initial_vector, "base64");
    const flowDataBuffer = Buffer.from(payload.encrypted_flow_data, "base64");
    if (flowDataBuffer.length <= TAG_LENGTH) throw new Error("Encrypted flow data is too short");

    const encryptedData = flowDataBuffer.subarray(0, flowDataBuffer.length - TAG_LENGTH);
    const authTag = flowDataBuffer.subarray(flowDataBuffer.length - TAG_LENGTH);
    const cipherAlgorithm = aesKeyBuffer.length === 32 ? "aes-256-gcm" : "aes-128-gcm";
    const decipher = crypto.createDecipheriv(cipherAlgorithm, aesKeyBuffer, initialVectorBuffer);
    decipher.setAuthTag(authTag);
    const decryptedText = Buffer.concat([decipher.update(encryptedData), decipher.final()]).toString("utf8");
    return {
      decryptedBody: JSON.parse(decryptedText) as DecryptedFlowBody,
      aesKeyBuffer,
      initialVectorBuffer,
    };
  } catch (err) {
    throw new FlowDecryptionError(err instanceof Error ? err.message : "Failed to decrypt request");
  }
}

function encryptResponse(
  response: Record<string, unknown>,
  aesKeyBuffer: Buffer,
  initialVectorBuffer: Buffer,
): string {
  const flippedIv = Buffer.from(initialVectorBuffer.map((byte) => byte ^ 0xff));
  const cipherAlgorithm = aesKeyBuffer.length === 32 ? "aes-256-gcm" : "aes-128-gcm";
  const cipher = crypto.createCipheriv(cipherAlgorithm, aesKeyBuffer, flippedIv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(response), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return encrypted.toString("base64");
}

function buildSuccessResponse(): Record<string, unknown> {
  return { screen: "REGISTER_SUCCESS", data: {} };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const appSecret = Deno.env.get("META_APP_SECRET") ?? "";
  const privateKeyRaw = Deno.env.get("WHATSAPP_FLOW_PRIVATE_KEY") ?? "";
  const passphrase = Deno.env.get("WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE") || undefined;
  if (!appSecret || !privateKeyRaw) {
    console.error("Missing META_APP_SECRET or WHATSAPP_FLOW_PRIVATE_KEY");
    return new Response("Server configuration error", { status: 500 });
  }

  const rawBody = await req.text();
  if (!verifySignature(rawBody, req.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response("Invalid signature", { status: 432 });
  }

  let parsedBody: EncryptedFlowRequest;
  try {
    parsedBody = JSON.parse(rawBody) as EncryptedFlowRequest;
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  let decryptedBody: DecryptedFlowBody;
  let aesKeyBuffer: Buffer;
  let initialVectorBuffer: Buffer;
  try {
    const result = decryptRequest(parsedBody, normalizePem(privateKeyRaw), passphrase);
    decryptedBody = result.decryptedBody;
    aesKeyBuffer = result.aesKeyBuffer;
    initialVectorBuffer = result.initialVectorBuffer;
  } catch (err) {
    console.error("Flow decryption failed:", err);
    return new Response("Failed to decrypt flow request", { status: 421 });
  }

  let responsePayload: Record<string, unknown>;
  if (decryptedBody.action === "ping") {
    responsePayload = { data: { status: "active" } };
  } else if (decryptedBody.action === "INIT") {
    responsePayload = { screen: "REGISTER", data: {} };
  } else if (decryptedBody.data?.error) {
    console.warn("WhatsApp Flow client error notification received.");
    responsePayload = { data: { acknowledged: true } };
  } else if (decryptedBody.action === "data_exchange" && decryptedBody.screen === "REGISTER") {
    const fullName = typeof decryptedBody.data?.full_name === "string"
      ? decryptedBody.data.full_name.trim().slice(0, 120)
      : "";

    if (!fullName) {
      responsePayload = { screen: "REGISTER", data: { error_message: "Nama lengkap wajib diisi." } };
    } else {
      const phone = extractPhoneFromFlow(decryptedBody);
      if (!phone) {
        responsePayload = {
          screen: "REGISTER",
          data: { error_message: "Nomor telepon tidak ditemukan pada sesi registrasi." },
        };
      } else {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
          ?? Deno.env.get("SUPABASE_SECRET_KEY")
          ?? "";

        if (!supabaseUrl || !serviceKey) {
          console.error("Missing SUPABASE_URL or service role key");
          return new Response("Server configuration error", { status: 500 });
        }

        const db = createClient(supabaseUrl, serviceKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        // Update first; the unique phone index resolves concurrent first-time registrations.
        const { data: existing, error: updateError } = await db
          .from("trx_customers")
          .update({ name: fullName })
          .eq("phone", phone)
          .select("id")
          .maybeSingle();

        if (updateError) {
          console.error("trx_customers profile update failed:", updateError.code);
          responsePayload = {
            screen: "REGISTER",
            data: { error_message: "Gagal menyimpan data pelanggan. Silakan coba lagi." },
          };
        } else if (existing?.id) {
          responsePayload = buildSuccessResponse();
        } else {
          const { error: insertError } = await db
            .from("trx_customers")
            .insert({ name: fullName, phone });

          if (!insertError) {
            responsePayload = buildSuccessResponse();
          } else if (insertError.code === "23505") {
            // Another request may have inserted this phone after the update check.
            const { data: racedCustomer, error: retryError } = await db
              .from("trx_customers")
              .update({ name: fullName })
              .eq("phone", phone)
              .select("id")
              .maybeSingle();

            if (retryError || !racedCustomer?.id) {
              console.error("trx_customers concurrent registration recovery failed:", retryError?.code ?? insertError.code);
              responsePayload = {
                screen: "REGISTER",
                data: { error_message: "Gagal menyimpan data pelanggan. Silakan coba lagi." },
              };
            } else {
              responsePayload = buildSuccessResponse();
            }
          } else {
            console.error("trx_customers profile insert failed:", insertError.code);
            responsePayload = {
              screen: "REGISTER",
              data: { error_message: "Gagal menyimpan registrasi baru. Silakan coba lagi." },
            };
          }
        }
      }
    }
  } else {
    responsePayload = {
      screen: decryptedBody.screen ?? "REGISTER",
      data: { error_message: "Aksi flow tidak dikenali." },
    };
  }

  const encryptedResponse = encryptResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
  return new Response(encryptedResponse, {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
});
