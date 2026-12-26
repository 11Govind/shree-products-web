import { describe, expect, it } from "vitest";
import { canMove, checkCustomer, greetingName, normalisePhone, readOrderCode, waLink, whatsappOrderText } from "./orders";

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

describe("what customers really type", () => {
  it("reads a phone and PIN code in every usual form, also in Indian-language digits", () => {
    for (const phone of ["0091 98765 43210", "+91 09876543210", "(+91) 98765-43210", "೯೮೭೬೫೪೩೨೧೦", "९८७६५ ४३२१०", "௯௮௭௬௫௪௩௨௧௦"]) expect(normalisePhone(phone), phone).toBe("9876543210");
    expect(normalisePhone("9198765432")).toBe("9198765432"); // a mobile number that starts with 91
    expect(normalisePhone("98765 4321")).toBe("987654321"); // too short stays wrong
    expect(checkCustomer({ pincode: "೫೮೧ ೩೩೪" }).customer.pincode).toBe("581334");
  });
  it("finds the order number in whatever was pasted", () => {
    for (const text of ["SP-1226-Q7Y9", "sp1226q7y9", " sp 1226 q7y9 ", "SP–1226–Q7Y9", "Order number SP-1226-Q7Y9", "#SP-1226-Q7Y9.", "SP-೧೨೨೬-Q7Y9"]) expect(readOrderCode(text), text).toBe("SP-1226-Q7Y9");
    for (const text of ["", "1226-Q7Y9", "SP-1226-Q7Y", "SP-1226-Q7Y99", null]) expect(readOrderCode(text)).toBeNull();
  });
  it("greets people by the name they use", () => {
    const names = { "Asha Rao": "Asha", Govind: "Govind", "K. S. Rao": "K. S. Rao", "K Suresh": "K Suresh", "K.S.N. Murthy": "K.S.N. Murthy", "Dr. Anand Bhat": "Dr. Anand Bhat", "Smt Lakshmi": "Smt Lakshmi", "Shrinivas Hegde": "Shrinivas", "ಉಮಾ ಭಟ್": "ಉಮಾ" };
    for (const [name, greeting] of Object.entries(names)) expect(greetingName(name), name).toBe(greeting);
  });
});
