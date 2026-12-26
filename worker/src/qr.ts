// The code to scan, as a PNG: WhatsApp does not show SVG pictures in a preview.
import { encode } from "uqr";
import { upiLink, type Payment } from "../../shared/payment";
import type { Env } from "./http";
import { isAwaitingPayment } from "./orders";

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of out.subarray(4, data.length + 8)) crc = CRC[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  view.setUint32(data.length + 8, ~crc);
  return out;
}

export async function qrPng(payment: Payment): Promise<Uint8Array> {
  const { data, size } = encode(upiLink(payment), { ecc: "M", border: 4 });
  // One bit per pixel and 16 pixels per square, so each square is two bytes.
  const row = 1 + size * 2;
  const pixels = new Uint8Array(row * size * 16);
  for (let y = 0; y < size * 16; y++) for (let x = 0; x < size; x++) if (!data[y >> 4]![x]) pixels.fill(0xff, y * row + 1 + x * 2, y * row + 3 + x * 2);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size * 16);
  view.setUint32(4, size * 16);
  header[8] = 1; // one bit per pixel, black and white
  const packed = await new Response(new Blob([pixels]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer();
  const parts = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), chunk("IHDR", header), chunk("IDAT", new Uint8Array(packed)), chunk("IEND", new Uint8Array())];
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function qrResponse(env: Env, payment: Payment): Promise<Response> {
  if (!(await isAwaitingPayment(env, payment))) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  // Never kept: a code from before the order was paid, or with an old UPI ID, must not come back.
  return new Response(await qrPng(payment), { headers: { "content-type": "image/png", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
