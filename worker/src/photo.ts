// Photos that customers add to a review. The browser makes them small before
// sending; this checks that they really are JPEGs and removes hidden data,
// such as the place where a phone took the picture.

export const MAX_PHOTO_BYTES = 300 * 1024;
/** A request with one photo as base64, and a little text. */
export const MAX_PHOTO_BODY = MAX_PHOTO_BYTES * 1.4 + 8192;
const MAX_SIDE = 2000;

export function decode(base64: string): Uint8Array {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function encode(parts: Uint8Array[]): string {
  let text = "";
  for (const part of parts) for (let i = 0; i < part.length; i += 8192) text += String.fromCharCode(...part.subarray(i, i + 8192));
  return btoa(text);
}

/** The same picture without hidden data, or null if it is not a usable JPEG. */
export function cleanPhoto(base64: string): string | null {
  if (base64.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4) return null;
  let bytes: Uint8Array;
  try {
    bytes = decode(base64);
  } catch {
    return null;
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept = [bytes.subarray(0, 2)];
  let sized = false;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    // The picture itself: everything from here on is kept.
    if (marker === 0xda) return sized ? encode([...kept, bytes.subarray(at)]) : null;
    const end = at + 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (end <= at + 3 || end > bytes.length) return null;
    if (marker >= 0xc0 && marker <= 0xc2) {
      const height = (bytes[at + 5]! << 8) | bytes[at + 6]!;
      const width = (bytes[at + 7]! << 8) | bytes[at + 8]!;
      if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) return null;
      sized = true;
    }
    // Camera details, location, previews and comments. 0xee stays: it says how colours are stored.
    const hidden = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xee);
    if (!hidden) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

export const photoResponse = (jpeg: string, cache: string): Response =>
  new Response(decode(jpeg), {
    headers: { "content-type": "image/jpeg", "cache-control": cache, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  });
