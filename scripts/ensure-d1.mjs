#!/usr/bin/env node
// Finds the D1 database named in wrangler.jsonc, creating it on the first
// deploy, and writes its id into wrangler.jsonc for this run only (CI does not
// commit the change). Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
//
// WRANGLER can override the command (used by tests).

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const CONFIG = process.argv[2] ?? "wrangler.jsonc";
const PLACEHOLDER = "00000000-0000-0000-0000-000000000000";
const [cmd, ...baseArgs] = (process.env.WRANGLER ?? "npx wrangler").split(" ");

const config = readFileSync(CONFIG, "utf8");
const name = config.match(/"database_name"\s*:\s*"([^"]+)"/)?.[1];
if (!name) throw new Error(`No database_name in ${CONFIG}`);

function wrangler(...args) {
  return execFileSync(cmd, [...baseArgs, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

function findId() {
  const out = wrangler("d1", "list", "--json");
  const list = JSON.parse(out.slice(out.indexOf("[")));
  return list.find((db) => db.name === name)?.uuid ?? null;
}

let id = findId();
if (id) {
  console.log(`Using existing D1 database "${name}".`);
} else {
  console.log(`Creating D1 database "${name}" (first deploy).`);
  // --update-config=false: never let Wrangler add bindings to the config.
  wrangler("d1", "create", name, "--location", "apac", "--update-config=false");
  id = findId();
  if (!id) throw new Error(`Created "${name}" but could not find its id.`);
}

if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(`Unexpected database id: ${id}`);
writeFileSync(CONFIG, config.replace(PLACEHOLDER, id));
console.log(`Wrote database id into ${CONFIG} for this deploy.`);
