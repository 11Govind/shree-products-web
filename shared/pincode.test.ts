import { describe, expect, it } from "vitest";
import { INDIAN_STATES } from "./orders";
import { stateForPincode } from "./pincode";

describe("state from PIN code", () => {
  it("knows well-known codes", () => {
    const known: Record<string, string> = {
      "581334": "Karnataka", "560001": "Karnataka", "110001": "Delhi", "400001": "Maharashtra", "403001": "Goa", "600001": "Tamil Nadu",
      "500001": "Telangana", "530001": "Andhra Pradesh", "695001": "Kerala", "700001": "West Bengal", "737101": "Sikkim", "744101": "Andaman and Nicobar Islands",
      "194101": "Ladakh", "160017": "Chandigarh", "800001": "Bihar", "834001": "Jharkhand", "781001": "Assam", "492001": "Chhattisgarh",
    };
    for (const [pin, state] of Object.entries(known)) {
      expect(stateForPincode(pin), pin).toBe(state);
      expect(INDIAN_STATES).toContain(state);
    }
  });
  it("suggests nothing when a range is shared or the code is not valid", () => {
    for (const pin of ["605001", "682555", "816107", "5813", "", "abcdef", "012345"]) expect(stateForPincode(pin), pin).toBe("");
  });
});
