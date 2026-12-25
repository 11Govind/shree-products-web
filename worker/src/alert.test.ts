import { afterEach, describe, expect, it, vi } from "vitest";
import type { Receipt } from "../../shared/orders";
import { alertOwner } from "./alert";
import type { Env } from "./http";

const order: Receipt = {
  code: "SP-1225-ABCD", status: "pending", createdAt: "", subtotalPaise: 24000, deliveryPaise: 8000, totalPaise: 32000,
  lines: [{ sku: "banana-100g", name: "Dried Banana (Sukeli)", packLabel: "100 g", unitPricePaise: 12000, quantity: 2 }],
};
const setup = (status: number, key: string | undefined = "test-key") => {
  const notes: unknown[][] = [];
  const send = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status }));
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
