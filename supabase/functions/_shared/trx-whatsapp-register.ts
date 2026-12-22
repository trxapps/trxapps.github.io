export const E164_PHONE_PATTERN = /^\\+[1-9][0-9]{7,14}$/;

export interface FlowRegistrationBody {
  data?: Record<string, unknown>;
  flow_token?: unknown;
}

export function isE164Phone(value: unknown): value is string {
  return typeof value === "string" && E164_PHONE_PATTERN.test(value);
}

export function extractPhoneFromFlow(body: FlowRegistrationBody): string | null {
  if (isE164Phone(body.data?.phone)) return body.data.phone;

  if (typeof body.flow_token !== "string") return null;
  const match = /^register:(\\+[1-9][0-9]{7,14})$/.exec(body.flow_token.trim());
  return match?.[1] ?? null;
}

export function buildWhatsAppFlowMessage(phone: string, flowId: string) {
  if (!isE164Phone(phone)) throw new Error("INVALID_PHONE");
  if (!flowId.trim()) throw new Error("FLOW_ID_NOT_CONFIGURED");

  return {
    messaging_product: "whatsapp",
    to: phone,
    type: "interactive",
    interactive: {
      type: "flow",
      header: { type: "text", text: "Apple The Exchange TRX" },
      body: { text: "Klik tombol di bawah untuk melengkapi registrasi akun Anda." },
      footer: { text: "Proses cepat & aman" },
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3",
          flow_action: "navigate",
          flow_token: `register:${phone}`,
          flow_id: flowId,
          mode: "published",
          flow_action_payload: { screen: "REGISTER" },
        },
      },
    },
  };
}
