import { describe, expect, test } from "bun:test";
import {
  buildWhatsAppFlowMessage,
  extractPhoneFromFlow,
  isE164Phone,
} from "../supabase/functions/_shared/trx-whatsapp-register.ts";

describe("TRX WhatsApp registration contract", () => {
  test("accepts E.164 phone numbers and rejects local or malformed numbers", () => {
    expect(isE164Phone("+60128894412")).toBe(true);
    expect(isE164Phone("+6591234567")).toBe(true);
    expect(isE164Phone("0128894412")).toBe(false);
    expect(isE164Phone("60128894412")).toBe(false);
    expect(isE164Phone("+0128894412")).toBe(false);
    expect(isE164Phone("+123")).toBe(false);
  });

  test("extracts only the documented register Flow Token format", () => {
    expect(extractPhoneFromFlow({ flow_token: "register:+60128894412" })).toBe("+60128894412");
    expect(extractPhoneFromFlow({ data: { phone: "+6591234567" } })).toBe("+6591234567");
    expect(extractPhoneFromFlow({ flow_token: "other:+60128894412" })).toBeNull();
    expect(extractPhoneFromFlow({ flow_token: "+60128894412" })).toBeNull();
  });

  test("builds the published Flow message using Message Version 3", () => {
    const message = buildWhatsAppFlowMessage("+60128894412", "flow-123");

    expect(message.messaging_product).toBe("whatsapp");
    expect(message.to).toBe("+60128894412");
    expect(message.type).toBe("interactive");
    expect(message.interactive.type).toBe("flow");
    expect(message.interactive.action.parameters).toEqual({
      flow_message_version: "3",
      flow_action: "navigate",
      flow_token: "register:+60128894412",
      flow_id: "flow-123",
      mode: "published",
      flow_action_payload: { screen: "REGISTER" },
    });
  });
});
