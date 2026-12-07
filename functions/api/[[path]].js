// 0930 Coffee Co. - shop API as a Cloudflare Pages Function. Orders are stored in Cloudflare D1 (one small table, no setup beyond binding it as DB).
//
// Cloudflare > Pages project > Settings > Variables and Secrets:
//   TOKEN_SECRET (any long random text), ADMIN_PASSWORD, STAFF_PASSWORD,
//   RECOVERY_CODE (secret code the owner uses on the "Forgot password" screen)
// Cloudflare > Pages project > Settings > Bindings: D1 database, variable name  DB

const ORDER_START = 1001;
const STATUSES = ["Pending", "Preparing", "Ready", "Completed"];
const PAYMENT_STATUSES = ["Unpaid", "Paid", "Refunded"];
const QUEUE_STATUSES = ["Pending", "Preparing"];   // orders still waiting to be made

// ---- menu (0930 Coffee Co. printed menu; keep in sync with public/script.js) ----
const same = (price, ...opts) => (opts.length ? opts : [""]).map((o) => [o, price]);
const grp = (c, list) => list.map(([n, o]) => [c, n, o]);
const MENU = [
  ...grp("COFFEE BASED", [
    ["Americano", same(110, "Hot", "Iced")],
    ["Latte", same(130, "Hot", "Iced")],
    ["Flavored Latte", same(150, "Vanilla, Hot", "Vanilla, Iced", "Caramel, Hot", "Caramel, Iced", "Salted Caramel, Hot", "Salted Caramel, Iced", "Butterscotch, Hot", "Butterscotch, Iced")],
    ["Spanish Latte", same(150, "Hot", "Iced")],
    ["Seasalt Spanish Latte", same(160, "Iced")],
    ["Caramel Macchiato", same(150, "Hot", "Iced")]]),
  ...grp("0930 SIGNATURE DRINKS", [
    ["Matcha Ube Latte", same(150)],
    ["Butterscotch Latte", same(150)],
    ["Seasalt Latte", same(160)],
    ["Barista Drink", same(170)],
    ["Biscoff Latte", same(170)],
    ["Einspanner Latte", same(160)],
    ["Salted Honey Latte", same(150)]]),
  ...grp("MATCHA SERIES", [
    ["Matcha Latte", same(150)],
    ["Dirty Matcha", same(160)],
    ["Seasalt Matcha Latte", same(160)],
    ["Strawberry Matcha Latte", same(160)]]),
  ...grp("UBE SERIES", [
    ["Ube Latte", same(150)],
    ["Seasalt Ube Latte", same(160)],
    ["Dirty Ube", same(160)]]),
  ...grp("FRAPPE", [
    ["Caramel Frappe", [["Without Coffee", 150], ["With Coffee", 160]]],
    ["Mocha Frappe", same(160)],
    ["Matcha Frappe", same(160)],
    ["Ube Frappe", same(160)],
    ["Chocolate Frappe", same(160)],
    ["Java Chip Frappe", same(160)],
    ["Strawberries & Cream Frappe", same(170)]]),
  ...grp("NON-COFFEE", [
    ["Oreo Milk", same(140)],
    ["Biscoff Milk", same(160)],
    ["Strawberry Milk", same(160)],
    ["Chocolate", same(150, "Hot", "Iced")],
    ["Milo Dinosaur", same(150)],
    ["Hot Tea", same(100)],
    ["Lemonade", same(120)],
    ["Soda in Can", same(65)],
    ["Water", same(30)]]),
  ...grp("PICA-PICA", [
    ["Potato Chips", same(55, "Cheese", "Garlic")],
    ["Flavored Fries", same(90, "BBQ", "Cheese", "Sour Cream")],
    ["Cheesy Fries", same(95)],
    ["Cheesy Nachos", same(120)],
    ["Cheesy Nachos w/ Pico de Gallo", same(140)],
    ["Chicken Nuggets with Fries", same(175)]]),
  ...grp("CROFFLES", [
    ["Chocolate Croffle", same(130)],
    ["Caramel Croffle", same(130)],
    ["Strawberry Croffle", same(130)],
    ["Oreo Croffle", same(140)],
    ["Biscoff Croffle", same(150)]]),
  ...grp("SANDWICH", [
    ["Grilled Cheese", same(110)],
    ["Tuna", same(120)],
    ["Cheesy Tuna", same(130)],
    ["Ham", same(120)],
    ["Ham & Cheese", same(130)],
    ["Ham & Egg", same(140)],
    ["Cheesy Corned Beef Sandwich", same(175)],
    ["Spam", same(170)],
    ["Spam & Cheese", same(180)],
    ["Spam & Egg", same(190)]]),
  ...grp("PASTA", [
    ["Mac & Cheese", same(110)],
    ["Baked Mac", same(110)],
    ["Aglio Olio", same(130)],
    ["Carbonara", same(160)],
    ["Pesto", same(170)]])
];
const ITEMS = MENU.flatMap(([, name, opts]) => opts.map(([option, price]) => ({
  key: option ? `${name} (${option})` : name, name, option, price })));
const ITEM = new Map(ITEMS.map((i) => [i.key, i]));

// ---- helpers ----
const fail = (status, error) => Object.assign(new Error(error), { status });
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sameBytes = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
};

async function sign(text, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
async function makeToken(env, user, role) {
  const body = b64url(enc.encode(JSON.stringify({ user, role, exp: Date.now() + 12 * 3600e3 })));
  return body + "." + (await sign(body, secretOf(env)));
}
async function readToken(env, req) {
  const [body, sig] = (req.headers.get("x-token") || "").split(".");
  if (!body || !sig) return null;
  const good = enc.encode(await sign(body, secretOf(env)));
  if (!sameBytes(good, enc.encode(sig))) return null;
  try {
    const t = JSON.parse(new TextDecoder().decode(unb64url(body)));
    return t.exp > Date.now() ? t : null;
  } catch (e) { return null; }
}
async function auth(env, req, admin = false) {
  const t = await readToken(env, req);
  if (!t) throw fail(401, "Please log in again.");
  if (admin && t.role !== "Admin") throw fail(403, "Only an admin can do this.");
  return t;
}
const secretOf = (env) => env.TOKEN_SECRET || "change-this-secret-0930";
const accountsOf = (env) => ({
  admin: { password: env.ADMIN_PASSWORD || "1234", role: "Admin" },
  staff: { password: env.STAFF_PASSWORD || "staff123", role: "Staff" }
});
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// ---- storage: JSON documents in D1, saved only if nobody else changed them meanwhile ----
let ready = false;
async function init(env) {
  if (ready) return;
  if (!env.DB) throw fail(500, "The D1 database is not connected. Bind it as DB in the Cloudflare project settings.");
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, version INTEGER NOT NULL)").run();
  ready = true;
}
async function getDoc(env, key) {
  await init(env);
  const row = await env.DB.prepare("SELECT v, version FROM kv WHERE k = ?").bind(key).first();
  return row ? { data: JSON.parse(row.v), version: row.version } : null;
}
// true if saved; false if somebody else saved first
async function putDoc(env, key, data, cur) {
  const text = JSON.stringify(data);
  const res = cur
    ? await env.DB.prepare("UPDATE kv SET v = ?, version = version + 1 WHERE k = ? AND version = ?").bind(text, key, cur.version).run()
    : await env.DB.prepare("INSERT OR IGNORE INTO kv (k, v, version) VALUES (?, ?, 1)").bind(key, text).run();
  return (res.meta && res.meta.changes) > 0;
}
async function setDoc(env, key, data) {   // plain overwrite
  await init(env);
  await env.DB.prepare("INSERT INTO kv (k, v, version) VALUES (?, ?, 1) ON CONFLICT(k) DO UPDATE SET v = excluded.v, version = version + 1")
    .bind(key, JSON.stringify(data)).run();
}
const blank = () => ({ nextOrder: ORDER_START, orders: [], menu: {} });
async function readDb(env) {
  const cur = await getDoc(env, "db");
  return cur ? cur.data : blank();
}
async function mutate(env, change) {
  for (let i = 0; i < 8; i++) {
    const cur = await getDoc(env, "db");
    const db = cur ? cur.data : blank();
    const out = change(db);
    if (await putDoc(env, "db", db, cur)) return out;
  }
  throw fail(503, "The shop is busy. Please try again.");
}

// ---- accounts: first the env/default password; once changed, a salted hash is kept in storage ----
const sha = async (x) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(String(x))));
const safeEq = async (a, b) => sameBytes(await sha(a), await sha(b));
async function hashPw(pw, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, key, 256));
}
const okPw = (p) => typeof p === "string" && p.length >= 6 && p.length <= 100;
async function checkPassword(env, user, pw) {
  const ACCOUNTS = accountsOf(env);
  const acct = has(ACCOUNTS, user) ? ACCOUNTS[user] : null;
  if (!acct) return false;
  const cur = await getDoc(env, "accounts");
  const stored = ((cur && cur.data) || {})[user];
  if (stored) return safeEq(await hashPw(pw, stored.salt), stored.hash);
  return safeEq(pw, acct.password);
}
async function setPassword(env, user, pw) {
  if (!okPw(pw)) throw fail(400, "The new password must be at least 6 characters.");
  for (let i = 0; i < 8; i++) {
    const cur = await getDoc(env, "accounts");
    const all = cur ? cur.data : {};
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    all[user] = { salt, hash: await hashPw(pw, salt) };
    if (await putDoc(env, "accounts", all, cur)) return;
  }
  throw fail(503, "The shop is busy. Please try again.");
}

const priceOf = (db, i) => (db.menu[i.key] && db.menu[i.key].price) || i.price;
const offOf = (db, i) => !!(db.menu[i.key] && db.menu[i.key].off);

// ---- queue: orders still Pending or Preparing wait in the order they were placed ----
function queueOf(db, order) {
  if (!QUEUE_STATUSES.includes(order.status)) return null;
  const waiting = db.orders.filter((o) => QUEUE_STATUSES.includes(o.status) && o.id < order.id).length;
  return { position: waiting + 1, ahead: waiting };
}

export async function onRequest({ request: req, env }) {
  try {
    const path = new URL(req.url).pathname.replace(/^\/api/, "").replace(/\/$/, "");
    const m = req.method;
    const ACCOUNTS = accountsOf(env);
    const RECOVERY_CODE = env.RECOVERY_CODE || "";
    const body = ["POST", "PATCH"].includes(m) ? await req.json().catch(() => ({})) : {};
    let r;

    if (m === "GET" && path === "/menu") {
      const db = await readDb(env);
      return json({ items: ITEMS.map((i) => ({ name: i.name, option_name: i.option || null,
        price: priceOf(db, i), is_available: !offOf(db, i) })) });
    }

    if (m === "POST" && path === "/login") {
      const name = String(body.username || "").trim().toLowerCase();
      if (!(await checkPassword(env, name, String(body.password || "")))) throw fail(401, "Invalid username or password.");
      return json({ token: await makeToken(env, name, ACCOUNTS[name].role), user: name, role: ACCOUNTS[name].role });
    }

    if (m === "POST" && path === "/password") {          // change your own password
      const t = await auth(env, req);
      if (!(await checkPassword(env, t.user, String(body.current || "")))) throw fail(403, "Your current password is wrong.");
      await setPassword(env, t.user, body.next);
      return json({ ok: true });
    }

    if (m === "POST" && path === "/accounts/reset") {    // admin sets a new password for staff (or admin)
      await auth(env, req, true);
      const user = String(body.user || "");
      if (!has(ACCOUNTS, user)) throw fail(400, "Unknown account.");
      await setPassword(env, user, body.next);
      return json({ ok: true });
    }

    if (m === "POST" && path === "/forgot") {            // owner recovery code from Cloudflare settings
      if (!RECOVERY_CODE) throw fail(503, "Password recovery is not set up. The owner must add RECOVERY_CODE in Cloudflare > Settings > Variables and Secrets.");
      const user = String(body.username || "").trim().toLowerCase();
      if (!has(ACCOUNTS, user)) throw fail(400, "Unknown username.");
      const lock = ((await getDoc(env, "recovery")) || {}).data || { fails: 0, until: 0 };
      if (lock.until > Date.now()) throw fail(429, `Too many wrong codes. Try again in ${Math.ceil((lock.until - Date.now()) / 60000)} minute(s).`);
      if (!(await safeEq(String(body.code || ""), RECOVERY_CODE))) {
        lock.fails += 1;
        if (lock.fails >= 5) { lock.fails = 0; lock.until = Date.now() + 15 * 60000; }
        await setDoc(env, "recovery", lock);
        throw fail(403, "Wrong recovery code.");
      }
      await setPassword(env, user, body.next);
      await setDoc(env, "recovery", { fails: 0, until: 0 });
      return json({ ok: true });
    }

    if (m === "POST" && path === "/orders") {
      const method = body.method;
      if (!["Cash", "GCash", "Card"].includes(method)) throw fail(400, "Please choose a payment method.");
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 60) throw fail(400, "Your cart is empty.");
      const placed = await mutate(env, (db) => {
        const lines = [];
        let total = 0;
        for (const it of body.items) {
          const item = ITEM.get(it.name);
          const qty = Number(it.qty);
          if (!item || !Number.isInteger(qty) || qty < 1 || qty > 99) throw fail(400, "Unknown item in your cart.");
          if (offOf(db, item)) throw fail(409, `${it.name} is sold out.`);
          lines.push({ name: item.key, qty, price: priceOf(db, item) });
          total += priceOf(db, item) * qty;
        }
        const id = db.nextOrder++;
        db.orders.push({ id, paymentId: id - ORDER_START + 1, customer: String(body.customer || "").trim().slice(0, 60) || "Walk-in",
          created: Date.now(), status: "Pending", method, payStatus: method === "GCash" ? "Paid" : "Unpaid", total, items: lines });
        return { id, queue: queueOf(db, db.orders[db.orders.length - 1]) };
      });
      return json({ id: placed.id, queue: placed.queue });
    }

    if (m === "GET" && (r = path.match(/^\/orders\/(\d+)$/))) {
      const db = await readDb(env);
      const order = db.orders.find((o) => o.id === Number(r[1]));
      if (!order) throw fail(404, "Order not found.");
      return json({ order: { ...order, queue: queueOf(db, order) } });
    }

    if (m === "GET" && path === "/orders") {
      await auth(env, req);
      return json({ orders: (await readDb(env)).orders });
    }

    if (m === "PATCH" && (r = path.match(/^\/orders\/(\d+)$/))) {
      await auth(env, req);
      if (!STATUSES.includes(body.status)) throw fail(400, "Invalid status.");
      await mutate(env, (db) => {
        const o = db.orders.find((x) => x.id === Number(r[1]));
        if (o) o.status = body.status;
      });
      return json({ ok: true });
    }

    if (m === "PATCH" && (r = path.match(/^\/orders\/(\d+)\/payment$/))) {
      const t = await auth(env, req);
      if (!PAYMENT_STATUSES.includes(body.payStatus)) throw fail(400, "Invalid payment status.");
      if (body.payStatus === "Refunded" && t.role !== "Admin") throw fail(403, "Only an admin can refund.");
      await mutate(env, (db) => {
        const o = db.orders.find((x) => x.id === Number(r[1]));
        if (o) o.payStatus = body.payStatus;
      });
      return json({ ok: true });
    }

    if (m === "PATCH" && path === "/menu") {
      const t = await auth(env, req);
      const key = body.option ? `${body.name} (${body.option})` : body.name;
      if (!ITEM.has(key)) throw fail(400, "Unknown menu item.");
      if (body.price !== undefined) {
        if (t.role !== "Admin") throw fail(403, "Only an admin can change prices.");
        const p = Math.round(Number(body.price));
        if (!(p >= 1 && p <= 9999)) throw fail(400, "Invalid price.");
      }
      await mutate(env, (db) => {
        const cur = db.menu[key] || {};
        if (body.price !== undefined) cur.price = Math.round(Number(body.price));
        if (body.off !== undefined) cur.off = !!body.off;
        db.menu[key] = cur;
      });
      return json({ ok: true });
    }

    if (m === "POST" && path === "/reset") {
      await auth(env, req, true);
      await mutate(env, (db) => { db.orders = []; db.nextOrder = ORDER_START; });
      return json({ ok: true });
    }

    throw fail(404, "Not found.");
  } catch (e) {
    if (!e.status) console.error(e);
    return json({ error: e.status ? e.message : "Server error" }, e.status || 500);
  }
}
