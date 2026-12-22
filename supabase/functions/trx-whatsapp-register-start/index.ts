import {
  buildWhatsAppFlowMessage,
  isE164Phone,
} from "../_shared/trx-whatsapp-register.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "INVALID_REQUEST" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "INVALID_REQUEST" }, 400);
  }

  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!isE164Phone(phone)) {
    return json({ error: "INVALID_PHONE" }, 400);
  }

  const accessToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") ?? "";
  const phoneNumberId = Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID") ?? "";
  const flowId = Deno.env.get("META_WHATSAPP_REGISTER_FLOW_ID") ?? "";
  const apiVersion = Deno.env.get("META_WHATSAPP_API_VERSION") ?? "v23.0";

  if (
    !accessToken ||
    !phoneNumberId ||
    !flowId ||
    !/^v[0-9]+\\.[0-9]+$/.test(apiVersion)
  ) {
    console.error("WhatsApp registration configuration is incomplete.");
    return json({ error: "SERVER_CONFIGURATION_ERROR" }, 500);
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildWhatsAppFlowMessage(phone, flowId)),
      },
    );

    const result = await response.json().catch(() => ({}));
    const messageId = result?.messages?.[0]?.id;

    if (!response.ok || typeof messageId !== "string") {
      console.error("WhatsApp Cloud API rejected the registration message.", {
        status: response.status,
        errorCode: result?.error?.code ?? null,
      });
      return json({ error: "WHATSAPP_SEND_FAILED" }, 502);
    }

    return json({
      success: true,
      status: "sent",
      message_id: messageId,
    });
  } catch (error) {
    console.error(
      "WhatsApp registration request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return json({ error: "WHATSAPP_SEND_FAILED" }, 502);
  }
});
