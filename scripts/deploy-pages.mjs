#!/usr/bin/env node
/**
 * Deploy a static directory (by default the Next.js export apps/web/out) to Cloudflare Pages
 * using the Cloudflare REST API directly (no Wrangler CLI required —
 * Wrangler does not run on Android/arm64).
 *
 * Usage:
 *   node scripts/deploy-pages.mjs [--skip-build] [--no-domains] [--project=meera-foodi]
 *   node scripts/deploy-pages.mjs --dir=apps/console/public --project=<private-project> --domains=<private-host> --skip-build
 *
 *   --dir=<path>       static directory to upload (default apps/web/out; build is skipped for any other dir)
 *   --domains=a,b      custom hostnames to attach (default PAGE_DOMAIN + www.PAGE_DOMAIN)
 *   --project=<name>   Pages project (default PAGES_PROJECT or meera-foodi)
 *
 * Reads credentials from (in order):
 *   1. existing process.env (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID)
 *   2. CLOUDFLARE_ENV_FILE
 *   3. ~/.config/opencode/secrets/cloudflare.env
 *
 * Optional env: CLOUDFLARE_ZONE_ID, CLOUDFLARE_ZONE_NAME (default meerafoodi.xyz),
 * PAGE_DOMAIN (default meerafoodi.xyz), PAGE_DOMAIN_WWW (default www.meerafoodi.xyz).
 */
import { execSync } from "node:child_process";
import { createHash as createBlake3 } from "blake3-wasm";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const API = "https://api.cloudflare.com/client/v4";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

// ---------- env ----------
function loadEnvFile(file) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}
loadEnvFile(process.env.CLOUDFLARE_ENV_FILE || path.join(homedir(), ".config", "opencode", "secrets", "cloudflare.env"));
// Worker local env (gitignored) may hold ADMIN_HOST / PAGES_CONSOLE_PROJECT for the private console deploy.
loadEnvFile(path.join(ROOT, "services", "cloudflare-worker", ".env"));

const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const ZONE_ID = process.env.CLOUDFLARE_ZONE_ID;
const PROJECT = opt("project", process.env.PAGES_PROJECT || "meera-foodi");
const PRODUCTION_BRANCH = process.env.PAGES_BRANCH || "main";
const ROOT_DOMAIN = process.env.PAGE_DOMAIN || process.env.CLOUDFLARE_ZONE_NAME || "meerafoodi.xyz";
const WWW_DOMAIN = process.env.PAGE_DOMAIN_WWW || `www.${ROOT_DOMAIN}`;
const DIR_OPT = opt("dir", "");
const OUT_DIR = DIR_OPT ? path.resolve(ROOT, DIR_OPT) : path.join(ROOT, "apps", "web", "out");
const IS_DEFAULT_DIR = OUT_DIR === path.join(ROOT, "apps", "web", "out");
const DOMAINS_OPT = opt("domains", "");
const DOMAINS = DOMAINS_OPT
  ? [...new Set(DOMAINS_OPT.split(",").map((d) => d.trim()).filter(Boolean))]
  : [...new Set([ROOT_DOMAIN, WWW_DOMAIN])];

if (!TOKEN || !ACCOUNT_ID) {
  console.error("Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID.");
  process.exit(1);
}
// Safety: deploying a non-website directory (e.g. apps/console/public) must name its own Pages project and
// hostnames explicitly — otherwise it would overwrite the public website project by accident.
if (!IS_DEFAULT_DIR && (!opt("project", "") || !DOMAINS_OPT)) {
  console.error("Refusing to deploy a non-default directory without explicit --project=<name> and --domains=<host> (would overwrite the main website).");
  process.exit(1);
}

// ---------- helpers ----------
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(pathname, { method = "GET", body, headers = {}, raw = false, base = API } = {}) {
  const url = pathname.startsWith("http") ? pathname : `${base}${pathname}`;
  const init = { method, headers: { ...headers } };
  if (raw) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  if (!init.headers.Authorization) init.headers.Authorization = `Bearer ${TOKEN}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    let res;
    try {
      res = await fetch(url, init);
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(1500 * (attempt + 1));
      continue;
    }
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    if (res.ok && json.success !== false) return json;
    if (res.status >= 500 && attempt < 3) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    const detail = JSON.stringify(json.errors ?? json, null, 2);
    const error = new Error(`${method} ${pathname} -> HTTP ${res.status}: ${detail}`);
    error.status = res.status;
    error.payload = json;
    throw error;
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
  ".map": "application/json",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
};

const IGNORED_PAGE_FILES = new Set(["_headers", "_redirects", "_routes.json", "_worker.js"]);

function walk(dir, baseDir = dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "functions" || name === ".DS_Store") continue;
    const full = path.join(dir, name);
    const rel = path.relative(baseDir, full).split(path.sep).join("/");
    const st = statSync(full);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) walk(full, baseDir, out);
    else out.push({ name: rel, path: full, size: st.size });
  }
  return out;
}

function gitInfo() {
  try {
    const hash = execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
    const message = execSync("git log -1 --pretty=%s", { cwd: ROOT }).toString().trim().slice(0, 500);
    const dirty = execSync("git status --porcelain", { cwd: ROOT }).toString().trim().length > 0;
    return { hash, message, dirty };
  } catch {
    return { hash: undefined, message: "Meera Foodi web deploy", dirty: true };
  }
}

// ---------- 1. build ----------
if (IS_DEFAULT_DIR && !flag("skip-build")) {
  log("▶ Building web app (next build --webpack)…");
  execSync("pnpm build:web", { cwd: ROOT, stdio: "inherit" });
}
if (!existsSync(path.join(OUT_DIR, "index.html"))) {
  console.error(`Static output not found at ${OUT_DIR}.${IS_DEFAULT_DIR ? " Run pnpm build:web first." : ""}`);
  process.exit(1);
}

// ---------- 2. ensure project ----------
let project;
try {
  project = (await api(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}`)).result;
  log(`✓ Pages project exists: ${project.name} (${project.subdomain})`);
} catch (err) {
  if (err.status !== 404) throw err;
  log(`▶ Creating Pages project "${PROJECT}"…`);
  project = (await api(`/accounts/${ACCOUNT_ID}/pages/projects`, {
    method: "POST",
    body: { name: PROJECT, production_branch: PRODUCTION_BRANCH },
  })).result;
  log(`✓ Created project: ${project.name}`);
}

// ---------- 3. hash + upload assets ----------
const files = walk(OUT_DIR).filter((f) => !IGNORED_PAGE_FILES.has(f.name) && f.size <= 25 * 1024 * 1024);
if (files.length === 0) {
  console.error("No files found to upload.");
  process.exit(1);
}
log(`▶ Hashing ${files.length} files…`);
const hashFile = (file) => {
  const b64 = readFileSync(file.path).toString("base64");
  const ext = path.extname(file.path).slice(1);
  return createBlake3().update(b64).update(ext).digest("hex").slice(0, 32);
};
for (const f of files) {
  f.hash = hashFile(f);
  f.contentType = MIME[path.extname(f.name).toLowerCase()] || "application/octet-stream";
}
const uniqueHashes = [...new Set(files.map((f) => f.hash))];

const tokenRes = await api(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/upload-token`);
const jwt = tokenRes.result.jwt;
const jwtHeaders = { Authorization: `Bearer ${jwt}` };

let missing = uniqueHashes;
try {
  const check = await api(`/pages/assets/check-missing`, { method: "POST", headers: jwtHeaders, body: { hashes: uniqueHashes } });
  if (Array.isArray(check.result)) missing = check.result;
} catch (err) {
  log(`  (check-missing unavailable, uploading everything: ${err.message.slice(0, 120)})`);
}
log(`▶ Uploading ${missing.length} new assets (${uniqueHashes.length - missing.length} already in cache)…`);

const missingFiles = files.filter((f) => missing.includes(f.hash)).sort((a, b) => b.size - a.size);
const MAX_BUCKET_SIZE = 40 * 1024 * 1024;
const MAX_BUCKET_FILES = 1500;
const buckets = [];
for (const file of missingFiles) {
  let placed = false;
  for (const bucket of buckets) {
    if (bucket.remaining >= file.size && bucket.files.length < MAX_BUCKET_FILES) {
      bucket.files.push(file);
      bucket.remaining -= file.size;
      placed = true;
      break;
    }
  }
  if (!placed) buckets.push({ files: [file], remaining: MAX_BUCKET_SIZE - file.size });
}
let uploaded = 0;
for (const bucket of buckets) {
  const payload = bucket.files.map((file) => ({
    key: file.hash,
    value: readFileSync(file.path).toString("base64"),
    metadata: { contentType: file.contentType },
    base64: true,
  }));
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await api(`/pages/assets/upload`, { method: "POST", headers: jwtHeaders, body: payload, base: API });
      break;
    } catch (err) {
      if (attempt === 3) throw err;
      log(`  upload retry ${attempt + 1}: ${err.message.slice(0, 140)}`);
      await sleep(2000 * (attempt + 1));
    }
  }
  uploaded += payload.length;
  log(`  uploaded ${uploaded}/${missingFiles.length}`);
}
try {
  await api(`/pages/assets/upsert-hashes`, { method: "POST", headers: jwtHeaders, body: { hashes: uniqueHashes } });
} catch (err) {
  log(`  (upsert-hashes warning: ${err.message.slice(0, 140)})`);
}

// ---------- 4. create deployment ----------
const manifest = Object.fromEntries(files.map((f) => [`/${f.name}`, f.hash]));
const form = new FormData();
form.append("manifest", JSON.stringify(manifest));
form.append("branch", PRODUCTION_BRANCH);
const git = gitInfo();
form.append("commit_message", git.message || "Meera Foodi web deploy");
if (git.hash) form.append("commit_hash", git.hash);
form.append("commit_dirty", String(Boolean(git.dirty)));
const headersPath = path.join(OUT_DIR, "_headers");
if (existsSync(headersPath)) {
  form.append("_headers", new Blob([readFileSync(headersPath)], { type: "text/plain" }), "_headers");
}

log("▶ Creating deployment…");
const deployment = (await api(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/deployments`, {
  method: "POST",
  body: form,
  raw: true,
})).result;
const depUrl = deployment.url || `https://${deployment.subdomain || project.subdomain}`;
log(`✓ Deployment created: ${deployment.id}`);
log(`  URL: ${depUrl}`);

// wait for deployment stage to settle (best effort)
for (let i = 0; i < 20; i++) {
  try {
    const d = (await api(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/deployments/${deployment.id}`)).result;
    const stage = d.latest_stage;
    if (stage && stage.status === "success") break;
    if (stage && stage.status === "failure") {
      console.error(`Deployment stage failed: ${stage.name} — ${stage.description || ""}`);
      break;
    }
  } catch {
    // ignore polling errors
  }
  await sleep(2500);
}

// ---------- 5. custom domains ----------
if (!flag("no-domains")) {
  for (const domain of DOMAINS) {
    try {
      await api(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/domains`, {
        method: "POST",
        body: { name: domain },
      });
      log(`✓ Domain attached: ${domain}`);
    } catch (err) {
      const text = JSON.stringify(err.payload ?? err.message);
      if (/already exists|already added|already associated|8000015|8000018|8000020|duplicate/i.test(text)) {
        log(`• Domain already attached: ${domain}`);
      } else {
        log(`! Could not attach ${domain}: ${text.slice(0, 300)}`);
      }
    }
  }

  // If Cloudflare did not create DNS records automatically, create them manually.
  if (ZONE_ID) {
    try {
      const records = (await api(`/zones/${ZONE_ID}/dns_records`)).result ?? [];
      const names = new Set(records.map((r) => r.name));
      const target = `${PROJECT}.pages.dev`;
      const ensureCname = async (name) => {
        if (names.has(name)) return;
        if (name === ROOT_DOMAIN) {
          // CNAME flattening at zone apex is supported by Cloudflare.
          await api(`/zones/${ZONE_ID}/dns_records`, {
            method: "POST",
            body: { type: "CNAME", name: "@", content: target, proxied: true, ttl: 1, comment: "Meera Foodi Pages" },
          });
        } else {
          await api(`/zones/${ZONE_ID}/dns_records`, {
            method: "POST",
            body: { type: "CNAME", name, content: target, proxied: true, ttl: 1, comment: "Meera Foodi Pages" },
          });
        }
        log(`✓ DNS CNAME created: ${name} -> ${target}`);
      };
      for (const domain of DOMAINS) await ensureCname(domain);
    } catch (err) {
      log(`! DNS check failed: ${err.message.slice(0, 300)}`);
    }
  }
}

const projectUrl = `https://${project.subdomain || `${PROJECT}.pages.dev`}`;
log("\n✨ Deploy complete");
log(`  Pages URL:  ${projectUrl}`);
for (const domain of DOMAINS) log(`  Custom URL: https://${domain}/`);
