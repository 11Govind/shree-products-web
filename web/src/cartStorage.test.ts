import { describe, expect, it } from "vitest";
import { parseCart } from "./cartStorage";

describe("parseCart", () => {
  it("reads a saved cart", () => {
    expect(parseCart('{"banana-100g":2,"chikku-50g":1}')).toEqual({ "banana-100g": 2, "chikku-50g": 1 });
  });
  it("returns an empty cart for nothing, bad JSON or the wrong shape", () => {
    expect(parseCart(null)).toEqual({});
    expect(parseCart("{oops")).toEqual({});
    expect(parseCart("[1,2]")).toEqual({});
    expect(parseCart('"text"')).toEqual({});
  });
  it("drops invalid entries and caps quantities at 20", () => {
    expect(parseCart('{"banana-100g":99,"BAD SKU":1,"papaya-100g":-1,"chikku-50g":1.5,"pineapple-100g":"3"}')).toEqual({
      "banana-100g": 20,
    });
  });
});
