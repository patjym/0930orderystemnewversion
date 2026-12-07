/* 0930 Coffee Co. - web version. Talks to server.js, which stores everything in MySQL (coffee_db). */

// ---------- MENU (0930 Coffee Co. printed menu; the same list is in netlify/functions/api.mjs) ----------
// [section, category, name, [[option, price], ...]]   "" = no option.
const same = (price, ...opts) => (opts.length ? opts : [""]).map((o) => [o, price]);
const grp = (s, c, list) => list.map(([n, o]) => [s, c, n, o]);
const MENU = [
  ...grp("BEVERAGE", "COFFEE BASED", [
    ["Americano", same(110, "Hot", "Iced")],
    ["Latte", same(130, "Hot", "Iced")],
    ["Flavored Latte", same(150, "Vanilla, Hot", "Vanilla, Iced", "Caramel, Hot", "Caramel, Iced", "Salted Caramel, Hot", "Salted Caramel, Iced", "Butterscotch, Hot", "Butterscotch, Iced")],
    ["Spanish Latte", same(150, "Hot", "Iced")],
    ["Seasalt Spanish Latte", same(160, "Iced")],
    ["Caramel Macchiato", same(150, "Hot", "Iced")]]),
  ...grp("BEVERAGE", "0930 SIGNATURE DRINKS", [
    ["Matcha Ube Latte", same(150)],
    ["Butterscotch Latte", same(150)],
    ["Seasalt Latte", same(160)],
    ["Barista Drink", same(170)],
    ["Biscoff Latte", same(170)],
    ["Einspanner Latte", same(160)],
    ["Salted Honey Latte", same(150)]]),
  ...grp("BEVERAGE", "MATCHA SERIES", [
    ["Matcha Latte", same(150)],
    ["Dirty Matcha", same(160)],
    ["Seasalt Matcha Latte", same(160)],
    ["Strawberry Matcha Latte", same(160)]]),
  ...grp("BEVERAGE", "UBE SERIES", [
    ["Ube Latte", same(150)],
    ["Seasalt Ube Latte", same(160)],
    ["Dirty Ube", same(160)]]),
  ...grp("BEVERAGE", "FRAPPE", [
    ["Caramel Frappe", [["Without Coffee", 150], ["With Coffee", 160]]],
    ["Mocha Frappe", same(160)],
    ["Matcha Frappe", same(160)],
    ["Ube Frappe", same(160)],
    ["Chocolate Frappe", same(160)],
    ["Java Chip Frappe", same(160)],
    ["Strawberries & Cream Frappe", same(170)]]),
  ...grp("BEVERAGE", "NON-COFFEE", [
    ["Oreo Milk", same(140)],
    ["Biscoff Milk", same(160)],
    ["Strawberry Milk", same(160)],
    ["Chocolate", same(150, "Hot", "Iced")],
    ["Milo Dinosaur", same(150)],
    ["Hot Tea", same(100)],
    ["Lemonade", same(120)],
    ["Soda in Can", same(65)],
    ["Water", same(30)]]),
  ...grp("FOOD", "PICA-PICA", [
    ["Potato Chips", same(55, "Cheese", "Garlic")],
    ["Flavored Fries", same(90, "BBQ", "Cheese", "Sour Cream")],
    ["Cheesy Fries", same(95)],
    ["Cheesy Nachos", same(120)],
    ["Cheesy Nachos w/ Pico de Gallo", same(140)],
    ["Chicken Nuggets with Fries", same(175)]]),
  ...grp("FOOD", "CROFFLES", [
    ["Chocolate Croffle", same(130)],
    ["Caramel Croffle", same(130)],
    ["Strawberry Croffle", same(130)],
    ["Oreo Croffle", same(140)],
    ["Biscoff Croffle", same(150)]]),
  ...grp("FOOD", "SANDWICH", [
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
  ...grp("FOOD", "PASTA", [
    ["Mac & Cheese", same(110)],
    ["Baked Mac", same(110)],
    ["Aglio Olio", same(130)],
    ["Carbonara", same(160)],
    ["Pesto", same(170)]])
];
const NEW_ITEMS = new Set(["Seasalt Spanish Latte", "Einspanner Latte", "Salted Honey Latte", "Strawberry Milk", "Cheesy Tuna", "Cheesy Corned Beef Sandwich"]);

const ORDER_START = 1001;
const STATUSES = ["Pending", "Preparing", "Ready", "Completed"];
const PAYMENT_STATUSES = ["Unpaid", "Paid", "Refunded"];
const BEST_SELLERS = ["Americano", "Latte", "Spanish Latte", "Caramel Macchiato"];

// ---------- helpers ----------
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
const money = (v) => "₱" + v.toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const badge = (s) => `<span class="badge s-${esc(s)}">${esc(s)}</span>`;
const paymentId = (n) => "P-" + String(n).padStart(3, "0");

// ---------- storage (falls back to memory if the browser blocks it) ----------
const memory = {};
function load(key, fallback) {
  try {
    const raw = localStorage.getItem("0930:" + key);
    if (raw !== null) return JSON.parse(raw);
  } catch (e) { /* storage blocked */ }
  return key in memory ? memory[key] : fallback;
}
function save(key, value) {
  memory[key] = value;
  try { localStorage.setItem("0930:" + key, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
}
let DB = { orders: [] };                   // staff dashboard cache, filled from the server
const getDb = () => DB;

async function api(path, method = "GET", body) {
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      headers: { "Content-Type": "application/json", "X-Token": (session && session.token) || "" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) {
    throw new Error(location.protocol === "file:"
      ? "Open the site from the shop server (for example http://localhost:3000), not from the file."
      : "Cannot reach the shop server. Is it running?");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session) {
    session = null;
    loggedIn = false;
    try { sessionStorage.removeItem("0930:session"); } catch (e) { /* blocked */ }
    location.hash = "login";
  }
  if (!res.ok) throw new Error(data.error || "Server error");
  return data;
}

// ---------- menu lookup ----------
const keyFor = (name, option) => (option ? `${name} (${option})` : name);
const BASE = {};
const KEYS = {};
MENU.forEach(([, , name, options]) =>
  options.forEach(([option, price]) => { BASE[keyFor(name, option)] = price; KEYS[keyFor(name, option)] = [name, option]; }));
let menuState = {};                        // { item: { price, off } } loaded from the database
const PRICES = {};
const isOff = (k) => !!(menuState[k] && menuState[k].off);
function applyMenu() {
  Object.keys(BASE).forEach((k) => {
    PRICES[k] = menuState[k] && menuState[k].price ? menuState[k].price : BASE[k];
  });
}
applyMenu();

async function loadMenu() {
  const { items } = await api("/menu");
  menuState = {};
  items.forEach((r) => {
    const k = keyFor(r.name, r.option_name || "");
    if (k in BASE) menuState[k] = { price: r.price === BASE[k] ? 0 : r.price, off: !r.is_available };
  });
  applyMenu();
}
async function refreshMenu() {
  const before = JSON.stringify(menuState);
  try { await loadMenu(); } catch (e) { return; }
  if (JSON.stringify(menuState) === before) return;
  renderBestSellers();
  if (location.hash === "#menu") renderMenu();
}

// ---------- state ----------
let cart = load("cart", {});
Object.keys(cart).forEach((k) => { if (!(k in PRICES)) delete cart[k]; });
let myOrders = load("mine", []);
let session = null;
try { session = JSON.parse(sessionStorage.getItem("0930:session")); } catch (e) { /* blocked */ }
let loggedIn = !!session;
const isAdmin = () => !!session && session.role === "Admin";
let cat = "All";
let section = "BEVERAGE";
let query = "";
const picked = {};                 // chosen option per menu item
let trackId = null;
let filter = "All";
let selectedOrder = null;
let selectedPayment = null;
let timer = null;
let period = "day";

// ---------- pop-up ----------
// Returns the value of the button pressed ("" if closed with Escape).
function ask(title, bodyHtml, buttons = [["ok", "OK", "primary"]]) {
  const dialog = $("#dialog");
  $("#dialogTitle").textContent = title;
  $("#dialogBody").innerHTML = bodyHtml;
  $("#dialogButtons").innerHTML = buttons.map(([value, text, style]) =>
    `<button class="btn btn-${style}" value="${esc(value)}">${esc(text)}</button>`).join("");
  dialog.returnValue = "";
  $("#dialogBody").onkeydown = (e) => {      // Enter in a box = press the main button
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    e.preventDefault();
    const main = $("#dialogButtons .btn-primary");
    if (main) main.click();
  };
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true }));
}
const info = (title, text) => ask(title, `<p>${esc(text)}</p>`);
const confirmBox = async (title, text, yes = "Yes", no = "No") =>
  (await ask(title, `<p>${esc(text)}</p>`, [["no", no, "quiet"], ["yes", yes, "primary"]])) === "yes";

async function chooseStatus(title, list, current) {
  const options = list.map((s) => `<option${s === current ? " selected" : ""}>${s}</option>`).join("");
  const answer = await ask(title, `<select id="choice" aria-label="New status">${options}</select>`,
    [["cancel", "Cancel", "quiet"], ["ok", "Save status", "primary"]]);
  return answer === "ok" ? $("#choice").value : null;
}

// ---------- drink drawing ----------
function drinkArt(name) {
  const n = name.toLowerCase();
  let layers = [["#d9b48c", .58], ["#9c6a45", .24], ["#fbf3e6", .18]];
  if (n.includes("americano")) layers = [["#3a2015", .9], ["#c08a55", .1]];
  else if (n.includes("spanish")) layers = [["#f3e3c3", .22], ["#d3a874", .5], ["#7a4a2b", .28]];
  else if (n.includes("macchiato")) layers = [["#e0a04a", .14], ["#f4e6d0", .58], ["#6b3e22", .28]];
  const id = "glass-" + n.replace(/\W+/g, "-");
  const shape = "M44 18H116L107 114Q106 122 98 122H62Q54 122 53 114Z";
  let y = 122;
  const rects = layers.map(([color, part]) => {
    const h = 92 * part;
    y -= h;
    return `<rect x="40" y="${y}" width="80" height="${h + 1}" fill="${color}"/>`;
  }).join("");
  return `<svg viewBox="0 0 160 140" aria-hidden="true">
    <clipPath id="${id}"><path d="${shape}"/></clipPath>
    <path d="${shape}" fill="#fff"/>
    <g clip-path="url(#${id})">${rects}</g>
    <path d="${shape}" fill="none" stroke="#15110d" stroke-width="2.5" stroke-linejoin="round"/>
  </svg>`;
}

// ---------- menu card pictures ----------
const INK = "#15110d";
const TONES = { "COFFEE BASED": "#e6d2ae", "0930 SIGNATURE DRINKS": "#efd6bd", "MATCHA SERIES": "#d5e3c1", "UBE SERIES": "#dfd2ea",
  "FRAPPE": "#ecd8c6", "NON-COFFEE": "#d3e2ea", "PICA-PICA": "#f1dea6", "CROFFLES": "#f1dcbf", "SANDWICH": "#e9d8b8", "PASTA": "#f0dab5" };
const svg64 = (inner, box = "0 0 64 64") => `<svg viewBox="${box}" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
const ART = {
  hot: (c) => svg64(`<path d="M17 26h28v13a12 12 0 0 1-12 12h-4a12 12 0 0 1-12-12z" fill="#fff"/><path d="M19 28h24v4H19z" fill="${c}" stroke="none"/><path d="M19 28h24v11a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10z" fill="${c}" stroke="none"/><path d="M45 29h3a6 6 0 0 1 0 12h-4"/><path d="M26 8q-4 5 0 9M34 6q-4 6 0 11" opacity=".5"/>`, "9 3 46 52"),
  iced: (c) => svg64(`<path d="M19 14h26l-3 38q-.3 4-4 4H26q-3.7 0-4-4z" fill="#fff"/><path d="M21.4 26h21.2l-1.6 26q-.3 3-3.4 3H26.4q-3.1 0-3.4-3z" fill="${c}" stroke="none"/><rect x="25" y="19" width="9" height="9" rx="2" fill="#fff" opacity=".7" stroke="none"/><rect x="33" y="23" width="8" height="8" rx="2" fill="#fff" opacity=".6" stroke="none"/><path d="M38 4l-4 24"/>`),
  frappe: (c) => svg64(`<path d="M19 22h26l-3 30q-.3 4-4 4H26q-3.7 0-4-4z" fill="#fff"/><path d="M21 30h22l-1.4 22q-.3 3-3.4 3H26q-3.1 0-3.4-3z" fill="${c}" stroke="none"/><path d="M18 22q0-11 14-11t14 11z" fill="#fff"/><path d="M26 15q6 3 12 0" opacity=".45"/><path d="M36 3l-3 12"/>`),
  bottle: () => svg64(`<rect x="26" y="6" width="12" height="8" rx="2" fill="#7fb3d5"/><path d="M24 14h16l3 8v30a4 4 0 0 1-4 4H25a4 4 0 0 1-4-4V22z" fill="#e6f3fb"/><path d="M22 32h20v14H22z" fill="#7fb3d5" stroke="none"/>`),
  can: () => svg64(`<rect x="20" y="9" width="24" height="46" rx="5" fill="#d8392b"/><path d="M20 20h24M20 44h24" stroke="#fff"/><circle cx="32" cy="32" r="5" fill="#fff" stroke="none"/>`),
  fries: () => svg64(`<path d="M20 16v22M26 10v28M32 14v24M38 8v30M44 16v22" stroke="#e8b930" stroke-width="5"/><path d="M16 32h32l-4 24H20z" fill="#d8392b"/><path d="M28 40h8" stroke="#fff"/>`),
  chips: () => svg64(`<path d="M18 8h28l-2 48H20z" fill="#e8a33a"/><circle cx="32" cy="30" r="9" fill="#fff5d6"/><path d="M18 14h28" opacity=".5"/>`),
  nachos: () => svg64(`<path d="M10 40h44l-6 14H16z" fill="#fff"/><path d="M14 40l10-22 10 22zM28 40l12-24 12 24z" fill="#e8b930"/><path d="M20 38q4 6 8 0t8 0" stroke="#d98a1e"/>`),
  croffle: () => svg64(`<circle cx="32" cy="32" r="22" fill="#e6b36c"/><path d="M18 18l28 28M18 46l28-28M32 10v44M10 32h44" opacity=".45"/><path d="M22 24q6-4 10 2t10 0" stroke="#fff" stroke-width="3"/>`),
  sandwich: () => svg64(`<path d="M10 28q0-14 22-14t22 14z" fill="#e6b36c"/><path d="M9 32q5-4 10 0t10 0 10 0 10 0" stroke="#4f9a3a" stroke-width="3.5"/><rect x="10" y="35" width="44" height="6" rx="2" fill="#f2c94c"/><rect x="10" y="41" width="44" height="5" rx="2" fill="#e58aa0"/><path d="M10 48h44q0 8-8 8H18q-8 0-8-8z" fill="#e6b36c"/>`),
  pasta: () => svg64(`<path d="M8 34h48q0 18-24 18T8 34z" fill="#fff"/><path d="M14 33q4-14 18-14t18 14z" fill="#f2c94c" stroke-width="2"/><path d="M20 31q4-8 12-8M27 31q3-5 9-5M34 32q4-4 9-3" opacity=".6"/><circle cx="26" cy="22" r="3" fill="#d8392b" stroke="none"/><circle cx="38" cy="24" r="3" fill="#d8392b" stroke="none"/>`),
  tea: () => svg64(`<path d="M16 28h28v10a12 12 0 0 1-12 12h-4a12 12 0 0 1-12-12z" fill="#fff"/><path d="M18 31h24v7a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10z" fill="#c8793a" stroke="none"/><path d="M44 31h3a5 5 0 0 1 0 10h-3"/><path d="M32 10v12M32 22l6-2v6z" fill="#fff"/>`)
};
function menuArt(category, name, option) {
  const n = name.toLowerCase(), hot = /hot/i.test(option || "");
  let kind = "iced", c = "#b98a5e";
  if (n === "water") kind = "bottle";
  else if (n.includes("soda")) kind = "can";
  else if (n.includes("tea")) kind = "tea";
  else if (/fries/.test(n)) kind = "fries";
  else if (n.includes("chips")) kind = "chips";
  else if (n.includes("nachos") || n.includes("nuggets")) kind = "nachos";
  else if (category === "CROFFLES") kind = "croffle";
  else if (category === "SANDWICH") kind = "sandwich";
  else if (category === "PASTA") kind = "pasta";
  else if (category === "FRAPPE") kind = "frappe";
  else if (hot) kind = "hot";
  if (n.includes("americano")) c = "#3a2015";
  else if (n.includes("matcha")) c = n.includes("strawberry") ? "#e9a0b4" : "#8fb35a";
  else if (n.includes("ube")) c = "#9b7bc2";
  else if (n.includes("strawberr")) c = "#f1a3b3";
  else if (n.includes("mocha") || n.includes("java") || n.includes("chocolate")) c = "#6b3e22";
  else if (n.includes("oreo")) c = "#cfc6bd";
  else if (n.includes("lemonade")) c = "#f2d64b";
  else if (n.includes("milo")) c = "#7a5a3a";
  else if (n.includes("caramel") || n.includes("honey") || n.includes("butterscotch") || n.includes("biscoff")) c = "#d19a55";
  else if (n.includes("spanish")) c = "#d3a874";
  const tone = TONES[category] || "#eadfc8";
  return `<div class="art" style="background:linear-gradient(135deg, ${tone}, color-mix(in srgb, ${tone} 55%, #fff))">${ART[kind](c)}</div>`;
}

// ---------- cart ----------
const cartTotal = () => Object.entries(cart).reduce((sum, [k, q]) => sum + PRICES[k] * q, 0);
const cartCount = () => Object.values(cart).reduce((a, b) => a + b, 0);

function changeQty(key, delta) {
  const q = (cart[key] || 0) + delta;
  if (q <= 0) delete cart[key];
  else cart[key] = q;
  cartChanged();
}

function cartChanged() {
  save("cart", cart);
  renderCart();
}

function renderCart() {
  const rows = Object.entries(cart).map(([key, qty]) => `
    <div class="cart-row">
      <div class="cart-line"><span>${esc(key)}</span><span>${money(PRICES[key] * qty)}</span></div>
      <div class="cart-line">
        <div class="stepper">
          <button type="button" data-qty="-1" data-key="${esc(key)}" aria-label="Remove one ${esc(key)}">&minus;</button>
          <output>${qty}</output>
          <button type="button" data-qty="1" data-key="${esc(key)}" aria-label="Add one ${esc(key)}">+</button>
          <small>${money(PRICES[key])} each</small>
        </div>
        <button type="button" class="btn btn-quiet btn-small" data-qty="${-qty}" data-key="${esc(key)}">Remove</button>
      </div>
    </div>`).join("");
  $$(".cart-rows").forEach((el) => {
    el.innerHTML = rows || '<p class="cart-empty">Your cart is empty. Add a drink to start.</p>';
  });
  $$(".cart-sum").forEach((el) => { el.textContent = money(cartTotal()); });
  $("#cartCount").textContent = cartCount();
  const empty = cartCount() === 0;
  $("#checkoutEmpty").hidden = !empty;
  $("#checkoutForm").hidden = empty;
}

// ---------- home ----------
function renderBestSellers() {
  $("#bestSellers").innerHTML = BEST_SELLERS.map((name) => {
    const item = MENU.find((m) => m[2] === name);
    const prices = item ? [...new Set(item[3].map((o) => money(PRICES[keyFor(name, o[0])])))].join(" / ") : "";
    return `<article class="card best-card">
      ${drinkArt(name)}
      <h3>${esc(name)}${NEW_ITEMS.has(name) ? ' <span class="badge new">New</span>' : ""}</h3>
      <p class="price">${prices}</p>
      <button type="button" class="btn btn-primary" data-best="${esc(name)}">${item ? "Add to cart" : "View menu"}</button>
    </article>`;
  }).join("");
}

async function addBestSeller(name) {
  const item = MENU.find((m) => m[2] === name);
  if (!item) { location.hash = "menu"; return; }
  const options = item[3].filter(([o]) => !isOff(keyFor(name, o)));
  if (!options.length) { info("Sold out", `${name} is sold out right now.`); return; }
  let option = options[0][0];
  if (options.length > 1) {
    const choice = await ask(`Choose an option for ${name}`, "",
      options.map(([o], i) => [String(i), `${o || name}, ${money(PRICES[keyFor(name, o)])}`, "secondary"]));
    if (choice === "") return;
    option = options[Number(choice)][0];
  }
  changeQty(keyFor(name, option), 1);
}

// ---------- menu ----------
function renderMenu() {
  $$("[data-section]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.section === section));
  const cats = [...new Set(MENU.filter((m) => m[0] === section).map((m) => m[1]))];
  if (cat !== "All" && !cats.includes(cat)) cat = "All";
  $("#catChips").innerHTML = ["All", ...cats].map((c) =>
    `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join("");
  const groups = {};
  MENU.forEach((item, index) => {
    const [sec, category, name] = item;
    if (sec !== section) return;
    if (cat !== "All" && category !== cat) return;
    if (query && !(name + " " + category).toLowerCase().includes(query)) return;
    (groups[category] = groups[category] || []).push(index);
  });

  const html = Object.entries(groups).map(([category, list]) => `
    <h2 class="category">${esc(category)}</h2>
    <div class="item-grid">${list.map(itemCard).join("")}</div>`).join("");

  $("#menuItems").innerHTML = html || '<p class="none">No items match your search. Try another name.</p>';
}

function itemCard(index) {
  const [, category, name, options] = MENU[index];
  const chosen = picked[index] || 0;
  const choices = options.length > 1
    ? options.map(([o], i) =>
        `<button type="button" class="chip" data-item="${index}" data-option="${i}" aria-pressed="${i === chosen}">${esc(o)}</button>`).join("")
    : `<span class="muted small">${esc(options[0][0])}</span>`;
  const key = keyFor(name, options[chosen][0]);
  const off = isOff(key);
  return `<article class="card item${off ? " off" : ""}">
    ${menuArt(category, name, options[chosen][0])}
    <h3>${esc(name)}</h3>
    <div class="choices${options.length > 3 ? " many" : ""}">${choices}</div>
    <footer>
      <strong>${money(PRICES[key])}</strong>
      <button type="button" class="btn btn-primary btn-small" data-add="${index}"${off ? " disabled" : ""}>${off ? "Sold out" : "Add to cart"}</button>
    </footer>
  </article>`;
}

// ---------- checkout ----------
async function placeOrder(event) {
  event.preventDefault();
  if (cartCount() === 0) return;
  const gone = Object.keys(cart).filter(isOff);
  if (gone.length) {
    gone.forEach((k) => delete cart[k]);
    cartChanged();
    await info("Sold out", `Sorry, these just sold out and were removed: ${gone.join(", ")}.`);
    return;
  }
  const method = $("input[name=pay]:checked").value;
  let id, queue;
  try {
    ({ id, queue } = await api("/orders", "POST", {
      customer: $("#customerName").value.trim(), method,
      items: Object.entries(cart).map(([name, qty]) => ({ name, qty }))
    }));
  } catch (e) {
    await info("Could not place order", e.message);
    return;
  }
  myOrders.push(id);
  save("mine", myOrders);
  cart = {};
  $("#orderForm").reset();
  cartChanged();

  await ask("Order placed",
    `<p>Your order number is <b>#${id}</b>.</p>${queueText(queue)}<p>Next, you can follow it on Track order.</p>`,
    [["ok", "Track my order", "primary"]]);
  trackId = id;
  if (location.hash === "#track") renderTrack();
  else location.hash = "track";
}

// ---------- track ----------
const MESSAGES = {
  Pending: "We've received your order and will start on it shortly.",
  Preparing: "Our baristas are making your order right now.",
  Ready: "Your order is ready! Please pick it up at the counter.",
  Completed: "All done. Thank you, and enjoy your coffee!"
};
const formatDate = (t) => new Date(t).toLocaleString("en-US",
  { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

// ---------- queue and receipt ----------
const queueText = (q) => !q ? "" : q.ahead === 0
  ? "<p>You're <b>next in line</b>.</p>"
  : `<p>You're <b>number ${q.position} in line</b> (${q.ahead} order${q.ahead === 1 ? "" : "s"} ahead of you).</p>`;

function receiptHtml(order) {
  const rows = order.items.map((i) =>
    `<div><span>${i.qty} x ${esc(i.name)}</span><b>${money(i.qty * i.price)}</b></div>`).join("");
  return `<div class="receipt-body">
    <div class="receipt-shop"><strong>0930 Coffee Co.</strong><span>Good coffee, good mood</span></div>
    <div class="receipt-no">Order #${order.id}</div>
    <div class="lines">
      <div><span>Date</span><b>${formatDate(order.created)}</b></div>
      <div><span>Customer</span><b>${esc(order.customer)}</b></div>
      <div><span>Payment ID</span><b>${paymentId(order.paymentId)}</b></div>
      <div><span>Payment</span><b>${esc(order.method)}, ${esc(order.payStatus)}</b></div>
    </div>
    <div class="lines">${rows}</div>
    <div class="cart-total"><span>Total</span><strong>${money(order.total)}</strong></div>
    <p class="receipt-thanks">Thank you! Please keep this receipt.</p>
  </div>`;
}
function printReceipt(order) {
  $("#receipt").innerHTML = receiptHtml(order);
  window.print();
}
async function showReceipt(order) {
  const answer = await ask("Receipt", receiptHtml(order),
    [["ok", "Close", "quiet"], ["print", "Print receipt", "primary"]]);
  if (answer === "print") printReceipt(order);
}
let shownOrder = null;                    // the order currently shown on Track order

let lastTrack = "";
async function renderTrack() {
  $("#recentOrders").innerHTML = myOrders.length
    ? '<span class="muted">Your orders</span>' + myOrders.slice(-6).reverse().map((id) =>
        `<button type="button" class="btn btn-secondary btn-small" data-track="${id}">#${id}</button>`).join("")
    : "";

  let order = null;
  if (trackId !== null) {
    try { order = (await api("/orders/" + trackId)).order; } catch (e) { order = null; }
  }
  const message = trackId !== null && !order
    ? `No order found for #${trackId}. Please check your order number.` : "";
  if ($("#trackMessage").textContent !== message) $("#trackMessage").textContent = message;
  if (trackId !== null) $("#orderNumber").value = "#" + trackId;

  const snapshot = JSON.stringify(order || null);
  if (snapshot === lastTrack) return;      // nothing changed
  lastTrack = snapshot;
  shownOrder = order;
  if (!order) { $("#trackResult").innerHTML = ""; return; }

  const current = STATUSES.indexOf(order.status);
  const finished = current === STATUSES.length - 1;
  const steps = STATUSES.map((s, i) => {
    const done = i < current || finished;
    const cls = done ? "done" : i === current ? "now" : "";
    return `<li class="${cls}" data-mark="${done ? "✓" : i + 1}"${i === current ? ' aria-current="step"' : ""}>${s}</li>`;
  }).join("");
  const line = (label, value, cls = "") => `<div><span>${esc(label)}</span><b class="${cls}">${esc(value)}</b></div>`;

  $("#trackResult").innerHTML = `
    <article class="ticket">
      <div class="order-head">
        <h2>Order #${order.id}</h2>
        <strong class="s-${order.status}">${order.status}</strong>
      </div>
      <p>${MESSAGES[order.status]}</p>
      ${order.queue ? `<div class="queue"><span>Your place in line</span><strong>${order.queue.ahead === 0 ? "Next" : "#" + order.queue.position}</strong><small>${order.queue.ahead === 0 ? "You're next in line" : order.queue.ahead + " order" + (order.queue.ahead === 1 ? "" : "s") + " ahead of you"}</small></div>` : ""}
      <ol class="progress${finished ? " finished" : ""}">${steps}</ol>
      <div class="lines">
        ${line("Customer", order.customer)}
        ${line("Placed", formatDate(order.created))}
        ${line("Payment", `${order.method}, ${order.payStatus}`, "s-" + order.payStatus)}
      </div>
      <div class="lines">${order.items.map((i) => line(`${i.qty} x ${i.name}`, money(i.qty * i.price))).join("")}</div>
      <div class="cart-total"><span>Total</span><strong>${money(order.total)}</strong></div>
      <button type="button" class="btn btn-secondary btn-small" data-receipt="1">View receipt</button>
    </article>`;
}

function track(event) {
  event.preventDefault();
  const text = $("#orderNumber").value.replace(/[#\s]/g, "");
  if (!/^\d+$/.test(text)) {
    $("#trackMessage").textContent = "Please enter a valid order number, for example #1001.";
    return;
  }
  trackId = Number(text);
  renderTrack();
}

// ---------- login ----------
async function login(event) {
  event.preventDefault();
  try {
    const data = await api("/login", "POST", { username: $("#username").value.trim(), password: $("#password").value });
    session = { user: data.user, role: data.role, token: data.token };
    loggedIn = true;
    try { sessionStorage.setItem("0930:session", JSON.stringify(session)); } catch (e) { /* blocked */ }
    $("#loginForm").reset();
    location.hash = "dashboard";
  } catch (e) {
    $("#loginMessage").textContent = e.message;
  }
}

// ---------- dashboard ----------
let lastDash = "";
// ---------- sales report (paid orders only) ----------
function renderReport(orders) {
  const names = { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };
  const unit = { day: "day", week: "week", month: "month", year: "year" }[period];
  const D = (y, m, d) => new Date(y, m, d);
  const startOf = (d) => period === "day" ? D(d.getFullYear(), d.getMonth(), d.getDate())
    : period === "week" ? D(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
    : period === "month" ? D(d.getFullYear(), d.getMonth(), 1) : D(d.getFullYear(), 0, 1);
  const shift = (d, n) => period === "day" ? D(d.getFullYear(), d.getMonth(), d.getDate() + n)
    : period === "week" ? D(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n)
    : period === "month" ? D(d.getFullYear(), d.getMonth() + n, 1) : D(d.getFullYear() + n, 0, 1);
  const fmt = (d, o) => d.toLocaleDateString("en-US", o);
  const label = (d) => period === "day" ? fmt(d, { weekday: "short", month: "short", day: "numeric" })
    : period === "week" ? `${fmt(d, { month: "short", day: "numeric" })} - ${fmt(D(d.getFullYear(), d.getMonth(), d.getDate() + 6), { month: "short", day: "numeric" })}`
    : period === "month" ? fmt(d, { month: "long", year: "numeric" }) : String(d.getFullYear());
  const tick = (d) => period === "day" || period === "week" ? `${d.getMonth() + 1}/${d.getDate()}`
    : period === "month" ? fmt(d, { month: "short" }) : String(d.getFullYear());
  const short = (n) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".0", "") + "k" : String(n);

  const count = { day: 14, week: 12, month: 12, year: 5 }[period];
  const list = [];
  let s = startOf(new Date());
  for (let i = 0; i < count; i++) { list.unshift({ start: s, key: s.getTime(), orders: 0, sales: 0 }); s = shift(s, -1); }
  const byKey = new Map(list.map((b) => [b.key, b]));
  orders.forEach((o) => {
    if (o.payStatus !== "Paid") return;
    const b = byKey.get(startOf(new Date(o.created)).getTime());
    if (b) { b.orders += 1; b.sales += o.total; }
  });

  const cur = list[list.length - 1], prev = list[list.length - 2];
  $("#reportTabs").innerHTML = Object.entries(names).map(([k, v]) =>
    `<button type="button" class="chip" data-period="${k}" aria-pressed="${k === period}">${v}</button>`).join("");
  $("#repSalesLabel").textContent = "Sales " + { day: "today", week: "this week", month: "this month", year: "this year" }[period];
  $("#repSales").textContent = money(cur.sales);
  $("#repOrders").textContent = cur.orders;
  $("#repAvg").textContent = cur.orders ? money(Math.round(cur.sales / cur.orders)) : "-";
  $("#repChangeLabel").textContent = `vs previous ${unit}`;
  const change = $("#repChange");
  if (prev.sales > 0) {
    const pct = Math.round((cur.sales - prev.sales) / prev.sales * 100);
    change.textContent = (pct > 0 ? "+" : "") + pct + "%";
    change.className = pct >= 0 ? "c-green" : "c-red";
  } else {
    change.textContent = cur.sales > 0 ? "New" : "-";
    change.className = "";
  }

  const max = Math.max(1, ...list.map((b) => b.sales));
  $("#repChart").innerHTML = list.map((b, i) => `
    <div class="bar-col${i === list.length - 1 ? " now" : ""}" title="${esc(label(b.start))}: ${money(b.sales)} from ${b.orders} order(s)">
      <span class="bar-val">${b.sales ? short(b.sales) : ""}</span>
      <div class="bar-area"><div class="bar" style="height:${b.sales ? Math.max(3, b.sales / max * 100) : 0}%"></div></div>
      <span class="bar-lab">${esc(tick(b.start))}</span>
    </div>`).join("");

  $("#repPeriodHead").textContent = names[period].replace("ly", "").replace("Dai", "Day");
  const total = list.reduce((t, b) => ({ orders: t.orders + b.orders, sales: t.sales + b.sales }), { orders: 0, sales: 0 });
  $("#repBody").innerHTML = list.slice().reverse().map((b) =>
    `<tr><td>${esc(label(b.start))}</td><td>${b.orders}</td><td>${money(b.sales)}</td></tr>`).join("") +
    `<tr class="total-row"><td>Total shown</td><td>${total.orders}</td><td>${money(total.sales)}</td></tr>`;
}

function renderDashboard(force = false) {
  $("#updated").textContent = "Updated " + new Date().toLocaleTimeString("en-US");
  const orders = getDb().orders.slice().reverse();
  const snapshot = JSON.stringify([orders, filter, selectedOrder, selectedPayment, menuState, session, period]);
  if (!force && snapshot === lastDash) return;
  lastDash = snapshot;

  // remember which row button had keyboard focus
  const focused = document.activeElement && document.activeElement.dataset.pick;

  const today = new Date().toDateString();
  const isToday = (o) => new Date(o.created).toDateString() === today;
  const sum = (list) => list.reduce((s, o) => s + o.total, 0);
  const paid = orders.filter((o) => o.payStatus === "Paid");
  $("#statTodayOrders").textContent = orders.filter(isToday).length;
  $("#statTodaySales").textContent = money(sum(paid.filter(isToday)));
  $("#statTotalSales").textContent = money(sum(paid));
  $("#statPending").textContent = orders.filter((o) => o.status === "Pending").length;
  $("#statUnpaid").textContent = money(sum(orders.filter((o) => o.payStatus === "Unpaid")));

  if (isAdmin()) renderReport(orders);

  $("#orderFilters").innerHTML = ["All", ...STATUSES].map((s) =>
    `<button type="button" class="chip" data-filter="${s}" data-pick="f-${s}" aria-pressed="${s === filter}">${s}</button>`).join("");

  const none = (cols, text) => `<tr><td class="none-cell" colspan="${cols}">${text}</td></tr>`;
  const shown = orders.filter((o) => filter === "All" || o.status === filter);
  $("#ordersBody").innerHTML = shown.map((o) => `
    <tr data-id="${o.id}" data-kind="order" aria-selected="${o.id === selectedOrder}">
      <td><button type="button" class="pick" data-pick="o-${o.id}">#${o.id}</button></td>
      <td>${esc(o.customer)}</td>
      <td>${esc(o.items.map((i) => `${i.name} x${i.qty}`).join(", "))}</td>
      <td>${money(o.total)}</td>
      <td>${badge(o.status)}</td>
      <td>${badge(o.payStatus)}</td>
    </tr>`).join("") || none(6, filter === "All" ? "No orders yet." : `No ${filter.toLowerCase()} orders.`);

  $("#paymentsBody").innerHTML = orders.map((o) => `
    <tr data-id="${o.id}" data-kind="payment" aria-selected="${o.id === selectedPayment}">
      <td><button type="button" class="pick" data-pick="p-${o.id}">${paymentId(o.paymentId)}</button></td>
      <td>#${o.id}</td>
      <td>${esc(o.method)}</td>
      <td>${money(o.total)}</td>
      <td>${badge(o.payStatus)}</td>
    </tr>`).join("") || none(5, "No payments yet.");

  const sold = {};
  orders.forEach((o) => o.items.forEach((i) => { sold[i.name] = (sold[i.name] || 0) + i.qty; }));
  $("#topBody").innerHTML = Object.entries(sold)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([name, qty]) => `<tr><td>${esc(name)}</td><td>${qty}</td></tr>`).join("") || none(2, "Nothing sold yet.");

  const wrap = $("#menuAdminWrap");
  const scrollTop = wrap.scrollTop;
  $("#menuAdminBody").innerHTML = MENU.map(([, category, name, options]) => options.map(([o]) => {
    const k = keyFor(name, o);
    const price = isAdmin()
      ? `<button type="button" class="pick" data-price="${esc(k)}">${money(PRICES[k])}</button>` : money(PRICES[k]);
    return `<tr><td>${esc(k)}</td><td>${price}</td>
      <td><button type="button" class="chip" data-toggle="${esc(k)}" aria-pressed="${!isOff(k)}">${isOff(k) ? "Sold out" : "Available"}</button></td></tr>`;
  }).join("")).join("");
  wrap.scrollTop = scrollTop;

  if (focused) {
    const again = document.querySelector(`[data-pick="${focused}"]`);
    if (again) again.focus();
  }
}

async function syncDash(force = false) {
  try {
    DB.orders = (await api("/orders")).orders;
    await loadMenu();
  } catch (e) {
    if (session) $("#updated").textContent = e.message;
    return;
  }
  renderDashboard(force);
}

async function updateOrder(id, changes) {
  try {
    if (changes.status) await api(`/orders/${id}`, "PATCH", { status: changes.status });
    if (changes.payStatus) await api(`/orders/${id}/payment`, "PATCH", { payStatus: changes.payStatus });
  } catch (e) {
    await info("Could not save", e.message);
  }
  await syncDash(true);
}

async function pickedOrder(id, what) {
  const order = getDb().orders.find((o) => o.id === id);
  if (!order) await info("Nothing selected", `Please select ${what} first.`);
  return order;
}

async function applyStatus(order, status) {
  await updateOrder(order.id, { status });
  if (status === "Completed" && order.payStatus === "Unpaid" &&
      await confirmBox("Payment", `Order #${order.id} is completed but its payment is still Unpaid. Mark the payment as Paid now? (This adds it to Sales.)`)) {
    updateOrder(order.id, { payStatus: "Paid" });
  }
}

async function setPayment(status) {
  if (status === "Refunded" && !adminOnly()) return;
  const order = await pickedOrder(selectedPayment, "a payment");
  if (!order) return;
  const id = paymentId(order.paymentId);
  if (order.payStatus === status) return info("No change", `Payment ${id} is already ${status}.`);
  if (status === "Refunded" &&
      !await confirmBox("Refund", `Refund payment ${id} (Order #${order.id})? It will no longer count as sales.`, "Refund", "Cancel")) return;
  updateOrder(order.id, { payStatus: status });
}

function showDetails(order) {
  const lines = order.items.map((i) =>
    `<div><span>${i.qty} x ${esc(i.name)}</span><b>${money(i.qty * i.price)}</b></div>`).join("");
  return ask(`Order #${order.id}`, `
    <p>Customer: ${esc(order.customer)}<br>
       Placed: ${formatDate(order.created)}<br>
       Status: ${order.status}<br>
       Payment: ${esc(order.method)}, ${order.payStatus}</p>
    <div class="lines">${lines}</div>
    <div class="cart-total"><span>Total</span><strong>${money(order.total)}</strong></div>`,
    [["ok", "Close", "quiet"], ["print", "Print receipt", "primary"]]).then((answer) => {
      if (answer === "print") printReceipt(order);
    });
}

async function setMenu(key, change) {
  const [name, option] = KEYS[key];
  try { await api("/menu", "PATCH", { name, option, ...change }); }
  catch (e) { await info("Could not save", e.message); }
  await syncDash(true);
}

async function editPrice(key) {
  if (!isAdmin()) return info("Admin only", "Only an admin can change prices.");
  const done = ask(`Price for ${key}`,
    `<input id="newPrice" type="number" min="1" step="1" value="${PRICES[key]}" aria-label="New price in pesos">`,
    [["cancel", "Cancel", "quiet"], ["ok", "Save price", "primary"]]);
  if (await done !== "ok") return;
  const price = Math.round(Number($("#newPrice").value));
  if (!(price >= 1 && price <= 9999)) return info("Invalid price", "Please enter a whole number of pesos.");
  await setMenu(key, { price });
}

const adminOnly = () => isAdmin() || (info("Admin only", "Only an admin can do this."), false);

const actions = {
  "forgot": async () => {
    const done = ask("Forgot password?", `
      <p class="muted small">Staff: ask your admin to set a new password for you. Admin: enter the recovery code the shop owner saved in Netlify (RECOVERY_CODE).</p>
      <label class="field">Username<input id="fUser" type="text" autocomplete="username"></label>
      <label class="field">Recovery code<input id="fCode" type="password" autocomplete="off"></label>
      <label class="field">New password (6+ characters)<input id="fNew" type="password" autocomplete="new-password"></label>`,
      [["cancel", "Cancel", "quiet"], ["ok", "Reset password", "primary"]]);
    if (await done !== "ok") return;
    try {
      await api("/forgot", "POST", { username: $("#fUser").value.trim().toLowerCase(), code: $("#fCode").value, next: $("#fNew").value });
      await info("Password changed", "You can log in with your new password now.");
    } catch (e) { await info("Could not reset", e.message); }
  },
  "change-password": async () => {
    const done = ask("Change password", `
      <label class="field">Current password<input id="pwOld" type="password" autocomplete="current-password"></label>
      <label class="field">New password (6+ characters)<input id="pwNew" type="password" autocomplete="new-password"></label>
      <label class="field">Confirm new password<input id="pwNew2" type="password" autocomplete="new-password"></label>`,
      [["cancel", "Cancel", "quiet"], ["ok", "Save password", "primary"]]);
    if (await done !== "ok") return;
    if ($("#pwNew").value !== $("#pwNew2").value) return info("Passwords do not match", "Type the new password the same way twice.");
    try {
      await api("/password", "POST", { current: $("#pwOld").value, next: $("#pwNew").value });
      await info("Password changed", "Use your new password the next time you log in.");
    } catch (e) { await info("Could not change password", e.message); }
  },
  "reset-staff-password": async () => {
    if (!adminOnly()) return;
    const done = ask("New staff password", `
      <label class="field">New password for staff (6+ characters)<input id="spNew" type="password" autocomplete="new-password"></label>
      <label class="field">Confirm password<input id="spNew2" type="password" autocomplete="new-password"></label>`,
      [["cancel", "Cancel", "quiet"], ["ok", "Save password", "primary"]]);
    if (await done !== "ok") return;
    if ($("#spNew").value !== $("#spNew2").value) return info("Passwords do not match", "Type the password the same way twice.");
    try {
      await api("/accounts/reset", "POST", { user: "staff", next: $("#spNew").value });
      await info("Staff password changed", "Tell your staff the new password.");
    } catch (e) { await info("Could not change password", e.message); }
  },
  "walkin": () => { location.hash = "menu"; },
  "go-checkout": () => {
    if (cartCount() === 0) info("Cart is empty", "Your cart is empty. Please add an item first.");
    else location.hash = "checkout";
  },
  "clear-cart": async () => {
    if (cartCount() && await confirmBox("Clear cart", "Remove everything from your cart?")) {
      cart = {};
      cartChanged();
    }
  },
  "refresh": () => syncDash(true),
  "next-status": async () => {
    const order = await pickedOrder(selectedOrder, "an order");
    if (!order) return;
    const i = STATUSES.indexOf(order.status);
    if (i >= STATUSES.length - 1) return info("No change", `Order #${order.id} is already Completed.`);
    applyStatus(order, STATUSES[i + 1]);
  },
  "set-status": async () => {
    if (!adminOnly()) return;
    const order = await pickedOrder(selectedOrder, "an order");
    if (!order) return;
    const status = await chooseStatus(`Status for order #${order.id}`, STATUSES, order.status);
    if (status) applyStatus(order, status);
  },
  "details": async () => {
    const order = await pickedOrder(selectedOrder, "an order");
    if (order) showDetails(order);
  },
  "mark-paid": () => setPayment("Paid"),
  "refund": () => setPayment("Refunded"),
  "set-payment": async () => {
    if (!adminOnly()) return;
    const order = await pickedOrder(selectedPayment, "a payment");
    if (!order) return;
    const status = await chooseStatus(`Status for payment ${paymentId(order.paymentId)}`, PAYMENT_STATUSES, order.payStatus);
    if (status) updateOrder(order.id, { payStatus: status });
  },
  "reset": async () => {
    if (!adminOnly()) return;
    const n = getDb().orders.length;
    const ok = await confirmBox("Reset orders & payments",
      `This will permanently delete ALL orders (${n}) and ALL payments. Sales will go back to ₱0 and order numbers restart at #${ORDER_START}. This cannot be undone.`,
      "Yes, reset everything", "Cancel");
    if (!ok) return;
    try { await api("/reset", "POST"); } catch (e) { return info("Could not reset", e.message); }
    DB.orders = [];
    myOrders = [];
    save("mine", myOrders);
    trackId = null;
    lastTrack = "";
    $("#trackResult").innerHTML = "";
    $("#orderNumber").value = "";
    selectedOrder = selectedPayment = null;
    renderDashboard(true);
    info("Done", "Orders and payments have been reset.");
  },
  "logout": async () => {
    if (await confirmBox("Log out", "Are you sure you want to log out?")) {
      loggedIn = false;
      session = null;
      try { sessionStorage.removeItem("0930:session"); } catch (e) { /* blocked */ }
      location.hash = "home";
    }
  }
};

// ---------- page switching ----------
function route() {
  let page = location.hash.slice(1) || "home";
  if (!document.querySelector(`[data-page="${page}"]`)) page = "home";
  if (page === "dashboard" && !loggedIn) { location.replace("#login"); return; }

  $$(".page").forEach((el) => el.classList.toggle("active", el.dataset.page === page));
  $$("[data-nav]").forEach((a) => {
    if (a.dataset.nav === page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.body.dataset.role = session ? session.role : "";
  $("#who").textContent = session ? `${session.user} (${session.role})` : "";
  const sl = document.querySelector('[data-nav="login"]');
  sl.textContent = loggedIn ? "Dashboard" : "Staff login";
  sl.setAttribute("href", loggedIn ? "#dashboard" : "#login");
  $("#navbar").hidden = page === "dashboard";   // staff mode hides customer navigation
  $("#loginMessage").textContent = "";
  $("#password").value = "";
  if ($("#dialog").open) $("#dialog").close();

  clearInterval(timer);
  if (page === "menu") { renderMenu(); refreshMenu(); timer = setInterval(refreshMenu, 10000); }
  if (page === "track") { renderTrack(); timer = setInterval(renderTrack, 5000); }
  if (page === "dashboard") { syncDash(true); timer = setInterval(syncDash, 5000); }
  window.scrollTo(0, 0);
}

// ---------- events ----------
document.addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-id]");
  if (row) {
    if (row.dataset.kind === "order") selectedOrder = Number(row.dataset.id);
    else selectedPayment = Number(row.dataset.id);
    // update the highlight without rebuilding the table, so double-click still works
    row.parentElement.querySelectorAll("tr").forEach((r) => r.setAttribute("aria-selected", r === row));
    return;
  }

  const button = event.target.closest("button");
  if (!button) return;
  const d = button.dataset;

  if (d.action) actions[d.action]();
  else if (d.qty) changeQty(d.key, Number(d.qty));
  else if (d.best) addBestSeller(d.best);
  else if (d.period) { period = d.period; renderDashboard(true); }
  else if (d.cat) { cat = d.cat; renderMenu(); }
  else if (d.price) editPrice(d.price);
  else if (d.toggle) setMenu(d.toggle, { off: !isOff(d.toggle) });
  else if (d.section) { section = d.section; renderMenu(); }
  else if (d.filter) { filter = d.filter; selectedOrder = null; renderDashboard(); }
  else if (d.track) { trackId = Number(d.track); renderTrack(); }
  else if (d.receipt) { if (shownOrder) showReceipt(shownOrder); }
  else if (d.option !== undefined) {
    picked[d.item] = Number(d.option);
    renderMenu();
  } else if (d.add !== undefined) {
    const [, , name, options] = MENU[d.add];
    changeQty(keyFor(name, options[picked[d.add] || 0][0]), 1);
    button.textContent = "Added";
    button.classList.add("added");
    setTimeout(() => { button.textContent = "Add to cart"; button.classList.remove("added"); }, 700);
  }
});

$("#ordersBody").addEventListener("dblclick", (event) => {
  const row = event.target.closest("tr[data-id]");
  const order = row && getDb().orders.find((o) => o.id === Number(row.dataset.id));
  if (order && !$("#dialog").open) showDetails(order);
});

$("#search").addEventListener("input", (event) => {
  query = event.target.value.trim().toLowerCase();
  renderMenu();
});
$("#orderForm").addEventListener("submit", placeOrder);
$("#trackForm").addEventListener("submit", track);
$("#loginForm").addEventListener("submit", login);

// keep other open tabs up to date
window.addEventListener("storage", () => {
  if (location.hash === "#track") renderTrack();
  if (location.hash === "#dashboard" && loggedIn) renderDashboard();
});
window.addEventListener("hashchange", route);

renderBestSellers();
renderCart();
route();
refreshMenu();
