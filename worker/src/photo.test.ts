import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanPhoto, decode, MAX_PHOTO_BYTES } from "./photo";

const original = readFileSync("e2e/fixtures/small-with-location.jpg");
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

describe("review photos", () => {
  it("keeps the picture and removes the phone and the place it was taken", () => {
    expect(original.toString("latin1")).toContain("TestPhoneMaker");
    expect(original.toString("latin1")).toContain("Exif");
    const clean = Buffer.from(decode(cleanPhoto(b64(original))!));
    expect(clean.toString("latin1")).not.toMatch(/TestPhoneMaker|Exif/);
    // From the start of the picture data to the end, nothing has changed.
    const picture = (b: Buffer) => b.subarray(b.indexOf(Buffer.from([0xff, 0xda])));
    expect(picture(clean).equals(picture(original))).toBe(true);
    expect(cleanPhoto(b64(clean))).toBe(b64(clean));
  });
  it("refuses anything that is not a small JPEG", () => {
    const wide = Buffer.from(original);
    const size = wide.indexOf(Buffer.from([0xff, 0xc0]));
    wide.writeUInt16BE(9000, size + 7);
    const bad: Record<string, string> = {
      empty: "", "not base64": "%%%", html: b64(Buffer.from("<script>alert(1)</script>")), png: b64(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
      "only a start": b64(Buffer.from([0xff, 0xd8])), "cut short": b64(original.subarray(0, 200)), "endless length": b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0, 0])),
      "zero length": b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])), "no size": b64(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2])),
      "too wide": b64(wide), "too large": "A".repeat(Math.ceil(MAX_PHOTO_BYTES / 3) * 4 + 4),
    };
    for (const [why, photo] of Object.entries(bad)) expect(cleanPhoto(photo), why).toBeNull();
  });
});
