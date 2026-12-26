import { describe, expect, it } from "vitest";
import { csvCell, exportOrders } from "./admin";
import { visitorNetwork, type Env } from "./http";

describe("visitorNetwork", () => {
  it("counts IPv4 by address and IPv6 by /64", () => {
    expect(visitorNetwork("203.0.113.9")).toBe("203.0.113.9");
    expect(visitorNetwork("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(visitorNetwork("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2");
    expect(visitorNetwork("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2");
    expect(visitorNetwork("2001:db8::1")).toBe("2001:db8:0:0");
    expect(visitorNetwork("2001:db8:1:3::1")).not.toBe(visitorNetwork("2001:db8:1:2::1"));
  });
});

describe("order export", () => {
  // Stands in for D1 with `total` orders, answering "rows below N, newest first".
  const fake = (total: number) =>
    ({
      DB: {
        prepare: () => ({
          bind: (before: number) => ({
            all: async () => {
              const top = Math.min(before - 1, total);
              return { results: Array.from({ length: Math.min(1000, Math.max(0, top)) }, (_, i) => ({ row: top - i, code: `C${top - i}` })) };
            },
          }),
        }),
      },
    }) as unknown as Env;
  const rows = async (total: number) => (await (await exportOrders(new Request("https://x.test"), fake(total))).text()).trim().split("\r\n");

  it("includes every order past 5,000, once", async () => {
    const lines = await rows(6001);
    expect(new Set(lines).size).toBe(6002); // heading + 6,001 orders
    expect(lines.at(-1)).toMatch(/^"C1"/);
  });
  it("says so when it has to stop", async () => {
    expect((await rows(40_500)).at(-1)).toContain("Only the newest 40000 orders");
  });
  it("does not let a name run as a formula", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });
});
