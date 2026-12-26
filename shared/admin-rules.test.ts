import { describe, expect, it } from "vitest";
import { addDays, daysBetween, dayStart, indiaDay, isDay } from "./dates";
import { pageMeta } from "./meta";
import { jobOf, parcelJob, paymentName } from "./orders";

describe("days in India", () => {
  it("begin at 18:30 UTC the evening before", () => {
    expect(indiaDay("2026-12-25T18:29:59.999Z")).toBe("2026-12-25");
    expect(indiaDay("2026-12-25T18:30:00.000Z")).toBe("2026-12-26");
    expect(dayStart("2026-12-26")).toBe("2026-12-25T18:30:00.000Z");
  });
  it("count across months and leap years, and refuse days that do not exist", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(daysBetween("2026-12-26", "2026-12-26")).toBe(1);
    expect(daysBetween("2026-11-27", "2026-12-26")).toBe(30);
    expect(["2026-02-30", "2026-13-01", "26-12-2026", "", null, "2026-12-26'"].map(isDay)).toEqual(Array(6).fill(false));
  });
});

describe("payment and parcel", () => {
  const parcel = (status: "paid" | "refunded" | "pending", shippedAt: string | null = null, deliveredAt: string | null = null) => parcelJob({ status, confirmed: false, shippedAt, deliveredAt }).name;
  it("are told apart, also after a refund", () => {
    expect(paymentName({ status: "refunded", totalPaise: 48000, refundPaise: 12000 })).toBe("Part refunded");
    expect(paymentName({ status: "refunded", totalPaise: 48000, refundPaise: 48000 })).toBe("Refunded");
    expect(paymentName({ status: "cancelled", totalPaise: 48000, refundPaise: null })).toBe("Not paid");
    expect([parcel("refunded"), parcel("refunded", "x"), parcel("refunded", "x", "x"), parcel("paid"), parcel("pending")]).toEqual(["Not sent", "Shipped", "Delivered", "To pack", "New"]);
    expect(jobOf("pending", true)).toBe("awaiting");
  });
});

describe("page details", () => {
  it("keep private pages out of search engines and unknown ones out altogether", () => {
    const origin = "https://shree-products.com";
    expect(pageMeta("/", null, origin)?.listed).toBe(true);
    expect(pageMeta("/checkout", null, origin)?.listed).toBe(false);
    expect(pageMeta("/nope", null, origin)).toBeNull();
  });
});
