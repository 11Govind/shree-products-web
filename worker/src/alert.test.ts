import { afterEach, describe, expect, it, vi } from "vitest";
import type { Receipt } from "../../shared/orders";
import { alertOwner, alertState, sendTest } from "./alert";
import type { Env } from "./http";

const order: Receipt = {
  code: "SP-1225-ABCD", status: "pending", createdAt: "", subtotalPaise: 24000, deliveryPaise: 8000, totalPaise: 32000,
  lines: [{ sku: "banana-100g", name: "Dried Banana (Sukeli)", packLabel: "100 g", unitPricePaise: 12000, quantity: 2 }],
};
const setup = (status: number, key: string | undefined = "test-key", answer = "{}") => {
  const notes: unknown[][] = [];
  const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(answer, { status }));
  vi.stubGlobal("fetch", send);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const env = {
    RESEND_API_KEY: key, ALERT_EMAIL: "owner@example.com",
    DB: {
      prepare: () => ({ bind: (...b: unknown[]) => ({ b, run: async () => void notes.push(b) }) }),
      batch: async (all: Array<{ b: unknown[] }>) => void notes.push(...all.map((s) => s.b)),
    },
  } as unknown as Env;
  return { env, send, notes };
};
afterEach(() => vi.unstubAllGlobals());

describe("order alert", () => {
  it("emails the owner the order, total and admin link", async () => {
    const { env, send, notes } = setup(200);
    await alertOwner(env, order, "New", "https://shop.test");
    const body = JSON.parse(send.mock.calls[0]![1].body as string);
    expect(body.to).toEqual(["owner@example.com"]);
    expect(body.subject).toBe("New order SP-1225-ABCD: 2 packs, ₹320");
    expect(body.text).toContain("https://shop.test/admin/orders/SP-1225-ABCD");
    expect(notes).toEqual([["sent", "SP-1225-ABCD"]]);
  });
  it("records a failed email, with the reason, instead of throwing", async () => {
    const { env, notes } = setup(500);
    await expect(alertOwner(env, order, "New", "https://shop.test")).resolves.toBeUndefined();
    expect(notes[0]).toEqual(["failed", "SP-1225-ABCD"]);
    expect(notes[1]?.[1]).toBe("Email alert could not be sent (status 500)");
  });
  it("does nothing until the key is set", async () => {
    const { env, send } = setup(200, "");
    await alertOwner(env, order, "New", "https://shop.test");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("test email from the admin", () => {
  const test = (status: number, message = "") => sendTest(setup(status, "test-key", JSON.stringify({ message })).env, "https://shop.test");
  it("says nothing is wrong when it was sent", async () => {
    expect(await test(200)).toBeNull();
  });
  it("explains the usual refusals in plain words", async () => {
    expect(await test(403, "You can only send testing emails to your own email address (a@b.c).")).toContain("the address you signed up to Resend with");
    expect(await test(401, "API key is invalid")).toContain("Make a new API key");
    expect(await test(422, "Invalid `to` field.")).toContain("spelling mistake");
    expect(await test(429)).toContain("free limit");
    expect(await test(500, "Boom")).toBe("Resend answered: Boom");
    expect(await sendTest(setup(502, "test-key", "<html>").env, "")).toBe("Resend answered: error 502");
  });
  it("names the secret that is missing, and ignores spaces pasted around one", async () => {
    expect(await sendTest(setup(200, " ").env, "")).toBe("RESEND_API_KEY is not set in Cloudflare.");
    expect(await alertState(setup(200, "").env)).toEqual({ state: "off", missing: ["RESEND_API_KEY"] });
    const { env, send } = setup(200, " test-key\n");
    await sendTest(env, "");
    expect((send.mock.calls[0]![1].headers as Record<string, string>).authorization).toBe("Bearer test-key");
  });
});
