import { describe, expect, it } from "vitest";
import { canMove, checkCustomer, normalisePhone, waLink, whatsappOrderText } from "./orders";

const good = { name: " Asha  Hegde ", phone: "+91 98765-43210", addressLine1: "1 Main Road", addressLine2: "", city: "Honnavar", state: "Karnataka", pincode: "581 334" };

describe("customer details", () => {
  it("tidies good details", () => {
    const { customer, errors } = checkCustomer(good);
    expect(errors).toEqual({});
    expect(customer).toMatchObject({ name: "Asha Hegde", phone: "9876543210", pincode: "581334" });
  });
  it("names every missing field", () => {
    expect(Object.keys(checkCustomer(null).errors).sort()).toEqual(["addressLine1", "city", "name", "phone", "pincode", "state"]);
  });
  it("understands common phone formats", () => {
    expect(["9876543210", "09876543210", "+919876543210", "91 98765 43210"].map(normalisePhone)).toEqual(Array(4).fill("9876543210"));
  });
  it("keeps line breaks out of the WhatsApp message", () => {
    const { customer } = checkCustomer({ ...good, name: "Asha\nTotal: ₹1" });
    const text = whatsappOrderText(
      { code: "SP-1225-ABCD", status: "pending", createdAt: "", lines: [{ sku: "a", name: "Dried Banana", packLabel: "100 g", unitPricePaise: 12000, quantity: 2 }], subtotalPaise: 24000, deliveryPaise: 8000, totalPaise: 32000 },
      customer,
    );
    expect(text.split("\n").filter((l) => l.startsWith("Total:"))).toEqual(["Total: ₹320"]);
    expect(waLink("91", text)).not.toContain("\n");
  });
});

describe("status moves", () => {
  it("allows the normal path and single steps back only", () => {
    expect(canMove("pending", "paid")).toBe(true);
    expect(canMove("shipped", "delivered")).toBe(true);
    expect(canMove("paid", "pending")).toBe(true);
    expect(canMove("pending", "delivered")).toBe(false);
    expect(canMove("refunded", "paid")).toBe(false);
  });
});
