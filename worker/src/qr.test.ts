import { inflateSync } from "node:zlib";
import { encode } from "uqr";
import { expect, it } from "vitest";
import { upiLink } from "../../shared/payment";
import { qrPng } from "./qr";

it("the picture holds exactly the squares of the code, with a white edge", async () => {
  const payment = { code: "SP-1226-Q7Y9", amountPaise: 124950 };
  const png = Buffer.from(await qrPng(payment));
  const { data, size } = encode(upiLink(payment), { ecc: "M", border: 4 });
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size * 16, size * 16]);
  const start = png.indexOf("IDAT");
  const pixels = inflateSync(png.subarray(start + 4, start + 4 + png.readUInt32BE(start - 4)));
  const row = 1 + size * 2;
  expect(pixels.length).toBe(row * size * 16);
  const dark = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => pixels[(y * 16 + 8) * row + 1 + x * 2] === 0));
  expect(dark).toEqual(data);
  expect(dark.slice(0, 4).flat().some(Boolean)).toBe(false);
});
