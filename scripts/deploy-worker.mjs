#!/usr/bin/env node
/* Deploy the Meera Foodi auth gateway Worker (services/cloudflare-worker) through the Cloudflare API
 * without wrangler (which does not run on this Android shell).
 *
 * Usage:
 *   node scripts/deploy-worker.mjs                 # deploy with current environment / saved config
 *   node scripts/deploy-worker.mjs --check         # only show capabilities of the deployed worker
 *
 * Required env (or ~/.config/opencode/secrets/cloudflare.env):
 *   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
 * Optional env (or services/cloudflare-worker/.env, gitignored):
 *   SMSGATE_USERNAME, SMSGATE_PASSWORD, SMSGATE_BASE_URL, SMSGATE_DEVICE_ID, SMSGATE_SIM_NUMBER,
 *   RESEND_API_KEY, EMAIL_FROM, EMAIL_REPLY_TO,
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, ORS_API_KEY,
 *   ALLOWED_ORIGINS, APP_SCHEME, TOKEN_SECRET,
 *   FIREBASE_SERVICE_ACCOUNT (single-line Firebase service-account JSON for FCM push),
 *   ADMIN_HOST (private admin console host), ADMIN_ORIGIN, ADMIN_BOOTSTRAP_TOKEN (single-use first-run secret),
 *   ADMIN_TRUST_TTL (default 259200 = 72 h), ADMIN_SESSION_TTL (default 43200 = 12 h)
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKER_DIR = path.join(ROOT, "services/cloudflare-worker");
const WORKER_NAME = "meera-foodi-api";
const CUSTOM_HOST = "api.meerafoodi.xyz";
const CF_BASE = "https://api.cloudflare.com/client/v4";

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const cfEnv = parseEnvFile(path.join(os.homedir(), ".config/opencode/secrets/cloudflare.env"));
const localEnv = parseEnvFile(path.join(WORKER_DIR, ".env"));
const savedSecretsFile = path.join(os.homedir(), ".config/opencode/secrets/meera-worker.env");
const savedSecrets = parseEnvFile(savedSecretsFile);
const env = Object.assign({}, localEnv, savedSecrets, cfEnv, process.env);

const TOKEN = env.CLOUDFLARE_API_TOKEN;
const ACCOUNT = env.CLOUDFLARE_ACCOUNT_ID;
if (!TOKEN || !ACCOUNT) {
  console.error("Missing CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID");
  process.exit(1);
}

async function api(method, url, body, isForm) {
  const res = await fetch(CF_BASE + url, {
    method,
    headers: Object.assign({ Authorization: "Bearer " + TOKEN }, isForm ? {} : (body ? { "Content-Type": "application/json" } : {})),
    body: isForm ? body : (body ? JSON.stringify(body) : undefined)
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) {}
  return { status: res.status, ok: res.ok && data && data.success !== false, data, text };
}

async function ensureKv() {
  const list = await api("GET", `/accounts/${ACCOUNT}/storage/kv/namespaces?per_page=100`);
  if (!list.ok) throw new Error("KV list failed: " + list.text.slice(0, 300));
  const found = (list.data.result || []).find(n => n.title === WORKER_NAME);
  if (found) return found.id;
  const created = await api("POST", `/accounts/${ACCOUNT}/storage/kv/namespaces`, { title: WORKER_NAME });
  if (!created.ok) throw new Error("KV create failed: " + created.text.slice(0, 300));
  return created.data.result.id;
}

async function checkHealth(url) {
  try {
    const res = await fetch(url.replace(/\/$/, "") + "/v1/health", { headers: { Accept: "application/json" } });
    const data = await res.json();
    return { status: res.status, data };
  } catch (e) { return { status: 0, error: e.message }; }
}

if (process.argv.includes("--check")) {
  const r = await checkHealth("https://" + CUSTOM_HOST);
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.status === 200 ? 0 : 1);
}

/* 1. KV namespace */
const kvId = await ensureKv();
console.log("KV namespace:", kvId);

/* 2. Token secret (generated once, stored locally only) */
let tokenSecret = env.TOKEN_SECRET;
if (!tokenSecret) {
  tokenSecret = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(savedSecretsFile), { recursive: true });
  fs.appendFileSync(savedSecretsFile, `TOKEN_SECRET=${tokenSecret}\n`);
  console.log("Generated TOKEN_SECRET and saved it to", savedSecretsFile);
}

/* 3. Upload worker module + bindings */
// Multi-module Worker upload: worker.mjs imports app.mjs, which imports admin, partners, bookings, orders, reviews, engagement and coupons; bookings/orders/partners also import merchant_catalog, store_state, merchant_ops, delivery, coupons + engagement.
const workerSrc = fs.readFileSync(path.join(WORKER_DIR, "src/worker.mjs"), "utf8");
const appSrc = fs.readFileSync(path.join(WORKER_DIR, "src/app.mjs"), "utf8");
const adminSrc = fs.readFileSync(path.join(WORKER_DIR, "src/admin.mjs"), "utf8");
const partnersSrc = fs.readFileSync(path.join(WORKER_DIR, "src/partners.mjs"), "utf8");
const bookingsSrc = fs.readFileSync(path.join(WORKER_DIR, "src/bookings.mjs"), "utf8");
const ordersSrc = fs.readFileSync(path.join(WORKER_DIR, "src/orders.mjs"), "utf8");
const customOrdersSrc = fs.readFileSync(path.join(WORKER_DIR, "src/custom_orders.mjs"), "utf8");
const reviewsSrc = fs.readFileSync(path.join(WORKER_DIR, "src/reviews.mjs"), "utf8");
const orderCatalogSrc = fs.readFileSync(path.join(WORKER_DIR, "src/order_catalog.mjs"), "utf8");
const merchantCatalogSrc = fs.readFileSync(path.join(WORKER_DIR, "src/merchant_catalog.mjs"), "utf8");
const engagementSrc = fs.readFileSync(path.join(WORKER_DIR, "src/engagement.mjs"), "utf8");
const pushSrc = fs.readFileSync(path.join(WORKER_DIR, "src/push.mjs"), "utf8");
const couponsSrc = fs.readFileSync(path.join(WORKER_DIR, "src/coupons.mjs"), "utf8");
const storeStateSrc = fs.readFileSync(path.join(WORKER_DIR, "src/store_state.mjs"), "utf8");
const merchantOpsSrc = fs.readFileSync(path.join(WORKER_DIR, "src/merchant_ops.mjs"), "utf8");
const profilesSrc = fs.readFileSync(path.join(WORKER_DIR, "src/profiles.mjs"), "utf8");
const platformSrc = fs.readFileSync(path.join(WORKER_DIR, "src/platform.mjs"), "utf8");
const deliverySrc = fs.readFileSync(path.join(WORKER_DIR, "src/delivery.mjs"), "utf8");
const controlSrc = fs.readFileSync(path.join(WORKER_DIR, "src/control.mjs"), "utf8");

const SECRET_KEYS = ["SMSGATE_PASSWORD", "RESEND_API_KEY", "GOOGLE_CLIENT_SECRET", "TOKEN_SECRET", "EMAIL_REPLY_TO", "ORS_API_KEY", "BARIKOI_API_KEY", "ADMIN_BOOTSTRAP_TOKEN", "GITHUB_TOKEN", "FIREBASE_SERVICE_ACCOUNT"];
const PLAIN_KEYS = ["SMSGATE_USERNAME", "SMSGATE_BASE_URL", "SMSGATE_DEVICE_ID", "SMSGATE_SIM_NUMBER", "EMAIL_FROM", "GOOGLE_CLIENT_ID", "GOOGLE_REDIRECT_URI", "ALLOWED_ORIGINS", "APP_SCHEME", "APP_RIDER_SCHEME",
  "ADMIN_HOST", "ADMIN_ORIGIN", "ADMIN_TRUST_TTL", "ADMIN_SESSION_TTL", "ADMIN_RP_NAME", "ADMIN_MAX_FAILS", "ADMIN_FAIL_WINDOW"];

const bindings = [{ type: "kv_namespace", name: "KV", namespace_id: kvId }];
for (const k of SECRET_KEYS) {
  const v = k === "TOKEN_SECRET" ? tokenSecret : env[k];
  if (v) bindings.push({ type: "secret_text", name: k, text: v });
}
for (const k of PLAIN_KEYS) {
  if (env[k]) bindings.push({ type: "plain_text", name: k, text: env[k] });
}

const metadata = {
  main_module: "worker.mjs",
  compatibility_date: "2024-11-01",
  bindings
};

const form = new FormData();
form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }), "metadata");
form.append("worker.mjs", new Blob([workerSrc], { type: "application/javascript+module" }), "worker.mjs");
form.append("app.mjs", new Blob([appSrc], { type: "application/javascript+module" }), "app.mjs");
form.append("admin.mjs", new Blob([adminSrc], { type: "application/javascript+module" }), "admin.mjs");
form.append("partners.mjs", new Blob([partnersSrc], { type: "application/javascript+module" }), "partners.mjs");
form.append("bookings.mjs", new Blob([bookingsSrc], { type: "application/javascript+module" }), "bookings.mjs");
form.append("orders.mjs", new Blob([ordersSrc], { type: "application/javascript+module" }), "orders.mjs");
form.append("custom_orders.mjs", new Blob([customOrdersSrc], { type: "application/javascript+module" }), "custom_orders.mjs");
form.append("reviews.mjs", new Blob([reviewsSrc], { type: "application/javascript+module" }), "reviews.mjs");
form.append("order_catalog.mjs", new Blob([orderCatalogSrc], { type: "application/javascript+module" }), "order_catalog.mjs");
form.append("merchant_catalog.mjs", new Blob([merchantCatalogSrc], { type: "application/javascript+module" }), "merchant_catalog.mjs");
form.append("engagement.mjs", new Blob([engagementSrc], { type: "application/javascript+module" }), "engagement.mjs");
form.append("push.mjs", new Blob([pushSrc], { type: "application/javascript+module" }), "push.mjs");
form.append("coupons.mjs", new Blob([couponsSrc], { type: "application/javascript+module" }), "coupons.mjs");
form.append("store_state.mjs", new Blob([storeStateSrc], { type: "application/javascript+module" }), "store_state.mjs");
form.append("merchant_ops.mjs", new Blob([merchantOpsSrc], { type: "application/javascript+module" }), "merchant_ops.mjs");
form.append("profiles.mjs", new Blob([profilesSrc], { type: "application/javascript+module" }), "profiles.mjs");
form.append("platform.mjs", new Blob([platformSrc], { type: "application/javascript+module" }), "platform.mjs");
form.append("delivery.mjs", new Blob([deliverySrc], { type: "application/javascript+module" }), "delivery.mjs");
form.append("control.mjs", new Blob([controlSrc], { type: "application/javascript+module" }), "control.mjs");

let up = await api("PUT", `/accounts/${ACCOUNT}/workers/scripts/${WORKER_NAME}`, form, true);
if (!up.ok) {
  console.error("Worker upload failed:", up.status, up.text.slice(0, 600));
  process.exit(1);
}
console.log("Worker uploaded:", WORKER_NAME);

/* 4. Custom domain (workers.dev is always enabled as a fallback) */
let customOk = false;
try {
  const dom = await api("POST", `/accounts/${ACCOUNT}/workers/domains`, {
    environment: "production", hostname: CUSTOM_HOST, service: WORKER_NAME, zone_id: env.CLOUDFLARE_ZONE_ID
  });
  customOk = dom.ok;
  if (!dom.ok) {
    const msg = dom.text.slice(0, 300);
    if (/already exists|duplicate|code.: *100/i.test(msg)) { customOk = true; console.log("Custom domain already attached:", CUSTOM_HOST); }
    else console.log("Custom domain attach failed:", dom.status, msg);
  } else console.log("Custom domain attached:", CUSTOM_HOST);
} catch (e) { console.log("Custom domain error:", e.message); }

/* 5. Verify */
await new Promise(r => setTimeout(r, 2500));
const targets = [];
if (customOk) targets.push("https://" + CUSTOM_HOST);
const sub = await api("GET", `/accounts/${ACCOUNT}/workers/subdomain`);
if (sub.ok && sub.data.result && sub.data.result.subdomain) targets.push(`https://${WORKER_NAME}.${sub.data.result.subdomain}.workers.dev`);
let healthy = false;
for (const t of targets) {
  const r = await checkHealth(t);
  console.log("Health", t, "->", r.status, JSON.stringify(r.data && r.data.capabilities || r.error || ""));
  if (r.status === 200) healthy = true;
}
if (!healthy) { console.error("Worker deployed but health check did not pass yet."); process.exit(2); }
console.log("Done. Configure provider secrets in services/cloudflare-worker/.env (see README.md) and run again.");
