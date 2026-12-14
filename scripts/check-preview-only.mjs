#!/usr/bin/env node
// Safety check run before every deploy: the Worker must stay preview-only.
// Fails if wrangler.jsonc gains routes, a custom domain or a zone, or if
// workers.dev is switched off, so a deploy can never take over
// shree-products.com or change the live site.

import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "wrangler.jsonc";
const text = readFileSync(file, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

const problems = [];
if (/"routes?"\s*:/.test(text)) problems.push('has "route" or "routes"');
if (/"custom_domain"\s*:/.test(text)) problems.push('has "custom_domain"');
if (/"zone_(id|name)"\s*:/.test(text)) problems.push('has "zone_id" or "zone_name"');
if (/shree-products\.com/i.test(text)) problems.push("mentions shree-products.com");
if (!/"workers_dev"\s*:\s*true/.test(text)) problems.push('"workers_dev" is not true');
if (!/"name"\s*:\s*"[^"]*preview[^"]*"/.test(text)) problems.push('Worker name does not contain "preview"');

if (problems.length > 0) {
  console.error(`Refusing to deploy: ${file} is not preview-only:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`${file} is preview-only (workers.dev, no routes or custom domains).`);
