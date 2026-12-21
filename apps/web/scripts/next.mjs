// Runs Next.js with telemetry off. `build` builds twice for the CSP:
//
//   1. a first build, read only to collect the SHA-256 of every inline script
//      in the prerendered pages;
//   2. the real build, with those hashes in the Content-Security-Policy header
//      (next.config.ts), then a check that its pages contain no other inline
//      script. If they do (or no hashes could be collected), it rebuilds with
//      the fallback policy (scripts: 'self' 'unsafe-inline') and says so in the
//      log, so a deploy can never ship a page its own CSP would block.
//
// Both builds share one build id, so their pages are byte-identical.
//
// Usage: node scripts/next.mjs build | dev [args] | start [args]

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next");
const [command = "build", ...rest] = process.argv.slice(2);
const baseEnv = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };

function next(args, env) {
  const r = spawnSync(process.execPath, [nextBin, ...args], { stdio: "inherit", env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

/**
 * sha256-… of every inline script in the prerendered HTML, by page. Pages are
 * in .next/server/app for a plain build; Vercel's Next.js adapter writes the
 * ones it serves to .next/output (functions/*.prerender-fallback.html and
 * static/*.html), so both are read. Missing folders are skipped.
 */
function inlineScriptHashes(dirs) {
  const out = new Map();
  for (const dir of dirs) {
    let entries;
    try {
      entries = readdirSync(dir, { recursive: true, withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
      const file = path.join(entry.parentPath, entry.name);
      const html = readFileSync(file, "utf8");
      for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        if (/\bsrc\s*=/i.test(attrs)) continue;
        out.set(`sha256-${createHash("sha256").update(body, "utf8").digest("base64")}`, path.relative(".next", file));
      }
    }
  }
  return out;
}

/**
 * Where the build put its pages, for the log only: some hosts (Vercel's
 * Next.js adapter) write them somewhere other than .next/server/app. Prints
 * file names and counts, never file contents. Changes nothing.
 */
function describeOutput() {
  const roots = [".next", ".vercel/output", "../../.vercel/output"];
  for (const root of roots) {
    let entries;
    try {
      entries = readdirSync(root, { recursive: true, withFileTypes: true });
    } catch {
      console.warn(`[csp]   ${root}: not present`);
      continue;
    }
    const files = entries.filter((e) => e.isFile() && !path.join(e.parentPath, e.name).includes(`${path.sep}cache${path.sep}`));
    const byExt = new Map();
    for (const e of files) byExt.set(path.extname(e.name) || "(none)", (byExt.get(path.extname(e.name) || "(none)") ?? 0) + 1);
    console.warn(`[csp]   ${root}: ${files.length} files; ${[...byExt].map(([x, n]) => `${x} ${n}`).join(", ")}`);
    const pages = files.filter((e) => /\.(html|body|rsc|meta|prerender-config\.json)$/.test(e.name)).slice(0, 25);
    for (const e of pages) console.warn(`[csp]     ${path.relative(root, path.join(e.parentPath, e.name))}`);
  }
}

if (command !== "build") {
  next([command, ...rest], baseEnv);
} else {
  const env = { ...baseEnv, AIL_BUILD_ID: randomBytes(9).toString("base64url") };
  const pages = [path.join(".next", "server", "app"), path.join(".next", "output")];

  // A build whose scripts fall back to 'self' + inline (see next.config.ts):
  // the pages always work under it.
  const collect = { ...env, AIL_CSP_PASS: "collect" };

  console.log(`\n[csp] build 1 of 2: collecting inline script hashes (node ${process.version})`);
  next(["build", ...rest], collect);
  const first = inlineScriptHashes(pages);
  if (first.size === 0) {
    console.warn("[csp] WARNING: no inline scripts found in prerendered pages; keeping build 1 (scripts: 'self' 'unsafe-inline')");
    describeOutput();
    process.exit(0);
  }
  for (const [h, page] of first) console.log(`[csp]   ${page}: ${h}`);

  console.log(`\n[csp] build 2 of 2: serving ${first.size} script hashes in the CSP`);
  next(["build", ...rest], { ...env, AIL_CSP_SCRIPT_HASHES: [...first.keys()].join(" ") });
  const unknown = [...inlineScriptHashes(pages)].filter(([h]) => !first.has(h));
  if (unknown.length > 0) {
    for (const [h, page] of unknown) console.warn(`[csp] ${page}: inline script ${h} is not in the CSP`);
    console.warn("[csp] WARNING: the two builds differ; rebuilding with scripts: 'self' 'unsafe-inline' so no page is blocked");
    next(["build", ...rest], collect);
    process.exit(0);
  }
  console.log(`[csp] ok: every inline script is allowed by its hash`);
}
