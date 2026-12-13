#!/usr/bin/env node
// Saves a copy of the current public website into legacy/site/ so the rebuild
// starts from exactly what is live: HTML, CSS, JS, fonts, photos and SEO files.
//
// Usage:  node scripts/snapshot-live-site.mjs [base-url]
// Default base URL: https://shree-products.com
//
// Only public files are fetched. Nothing on the live site is changed.

import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";

const base = new URL(process.argv[2] ?? "https://shree-products.com");
const outDir = join(process.cwd(), "legacy", "site");

// Files that are not linked from the HTML or CSS but are part of the site.
const fixed = ["/", "/favicon.svg", "/robots.txt", "/sitemap.xml"];

// Same-origin paths referenced from HTML or CSS (src, href, srcset, url(), JSON-LD).
const pathPattern = /(?:https?:\/\/[^/"'\s]+)?(\/(?:assets|fonts|images)\/[A-Za-z0-9._\-/]+)/g;

function pathsIn(text) {
  const found = new Set();
  for (const match of text.matchAll(pathPattern)) found.add(match[1]);
  return found;
}

function localPath(path) {
  if (path === "/") return join(outDir, "index.html");
  const clean = path.split("?")[0].replace(/^\/+/, "");
  if (clean.includes("..")) throw new Error(`Refusing unsafe path: ${path}`);
  return join(outDir, clean);
}

async function download(path) {
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error(`Not same-origin: ${url}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const file = localPath(path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return {
    path,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    contentType: res.headers.get("content-type") ?? "",
    text: /text|javascript|json|xml|svg|css/.test(res.headers.get("content-type") ?? "")
      ? new TextDecoder().decode(bytes)
      : null,
  };
}

const queue = [...fixed];
const seen = new Set();
const manifest = [];
const failures = [];

while (queue.length > 0) {
  const path = queue.shift();
  if (seen.has(path)) continue;
  seen.add(path);
  try {
    const file = await download(path);
    manifest.push({ path: file.path, bytes: file.bytes, sha256: file.sha256, contentType: file.contentType });
    console.log(`saved ${path} (${file.bytes} bytes)`);
    if (file.text && /html|css/.test(file.contentType)) {
      for (const next of pathsIn(file.text)) if (!seen.has(next)) queue.push(next);
    }
  } catch (error) {
    failures.push({ path, error: String(error.message ?? error) });
    console.warn(`skipped ${path}: ${error.message ?? error}`);
  }
}

manifest.sort((a, b) => a.path.localeCompare(b.path));
await writeFile(
  join(process.cwd(), "legacy", "manifest.json"),
  JSON.stringify({ source: base.origin, takenAt: new Date().toISOString(), files: manifest, failures }, null, 2) + "\n",
);

console.log(`\n${manifest.length} files saved to legacy/site, ${failures.length} skipped.`);
if (failures.length > 0) process.exitCode = 1;
