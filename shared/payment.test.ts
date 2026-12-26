import { describe, expect, it } from "vitest";
import { payPath, readPayPath, UPI_ID, upiLink } from "./payment";

describe("UPI payment link", () => {
  it("carries the order and amount there and back", () => {
    for (const amountPaise of [100, 20000, 124950, 105, 999999900]) {
      const payment = { code: "SP-1226-Q7Y9", amountPaise };
      expect(readPayPath(payPath(payment))).toEqual(payment);
    }
    expect(payPath({ code: "SP-1226-Q7Y9", amountPaise: 20000 })).toBe("/pay/SP-1226-Q7Y9/200");
  });
  it("always pays the shop, whatever the address says", () => {
    expect(upiLink({ code: "SP-1226-Q7Y9", amountPaise: 124950 })).toBe(`upi://pay?pa=${UPI_ID}&pn=Shree%20Products&am=1249.50&cu=INR&tn=SP-1226-Q7Y9`);
    for (const path of ["/pay/SP-1226-Q7Y9/0", "/pay/SP-1226-Q7Y9/-5", "/pay/SP-1226-Q7Y9/1e5", "/pay/SP-1226-Q7Y9/200&pa=x@y", "/pay/SP-1226-Q7Y9&pa=x@y/200", "/pay/SP-1226-Q7Y9/12345678", "/pay/SP-1226-Q7Y9"]) {
      expect(readPayPath(path), path).toBeNull();
    }
  });
});
