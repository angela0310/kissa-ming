/* 預約與外帶表單：送到 Google Apps Script（Code.gs），寫入店家的 Google 日曆和試算表。
   菜單、加購、營業時間、公休日都從 Google 試算表讀（網址 ?action=site）；讀不到時用下面的備用資料。
   欄位檢查由 assets/system.js 處理；這支在它之後執行，檢查通過才送出。 */

/* ===== 設定區：部署 Apps Script 後，把網址貼在這裡 ===== */
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzMOEWmFsjLgCiUecHiK3SMHqGi0RAQIy1IdxRHc7cOVtDXusiXmNaVWfdjUwVHsi5NQQ/exec";
/* ======================================================== */

// 備用資料：試算表讀不到時才會用（例如網路很慢）。平常改菜單請改試算表，不用改這裡。
const FALLBACK = {
  menu: [
    { name: "漂浮泡泡", items: [
      { name: "哈密瓜茉莉泡泡", price: 160, temp: "冰" }, { name: "彈珠汽水", price: 160, temp: "冰" },
      { name: "蜜桃泡泡", price: 130, temp: "冰" }, { name: "玫瑰泡泡", price: 130, temp: "冰" } ] },
    { name: "有點餓ㄟ", items: [
      { name: "滿滿的蛋沙拉吐司", price: 120, adds: ["加蝦"] }, { name: "四季豆豬肉水餃", price: 100 },
      { name: "剝皮辣椒豬肉水餃", price: 120 }, { name: "辣辣波浪乾拌麵", price: 120, adds: ["加蝦"] },
      { name: "脆脆蔥油乾拌麵", price: 120, adds: ["加蝦"] } ] },
    { name: "消暑椰子糖", items: [
      { name: "開心椰子糖", price: 130, temp: "冰" }, { name: "抹茶椰子糖", price: 120, temp: "冰" } ] },
    { name: "喝拿鐵", items: ["I's 拿鐵:90", "黑糖拿鐵:130", "榛果拿鐵:130", "焦糖拿鐵:130", "卡布奇諾:90",
      "開心拿鐵:150", "芝麻拿鐵:135", "摩卡奇諾:135"].map(s => ({ name: s.split(":")[0], price: +s.split(":")[1], temp: "冰熱", adds: ["換燕麥奶"] })) },
    { name: "歐蕾系列", items: ["伯爵鮮奶茶:100", "黑糖伯爵鮮奶茶:120", "榛果伯爵鮮奶茶:130", "焦糖伯爵鮮奶茶:130",
      "抹茶歐蕾:130", "焙茶歐蕾:130", "抹茶草莓歐蕾:150", "桑椹歐蕾:110", "可可歐蕾:110"].map(s => ({ name: s.split(":")[0], price: +s.split(":")[1], temp: "冰熱", adds: ["換燕麥奶"] })) },
    { name: "喝咖啡", items: [
      { name: "I's 美式", price: 90, temp: "冰熱" }, { name: "蜜桃冰美式 ★", price: 120, temp: "冰", adds: ["換氣泡水"] },
      { name: "桑椹冰美式 ★", price: 120, temp: "冰", adds: ["換氣泡水"] }, { name: "玫瑰冰美式 ★", price: 120, temp: "冰", adds: ["換氣泡水"] },
      { name: "生椰冰美式", price: 120, temp: "冰" }, { name: "西西里檸檬冰美式 ★", price: 120, temp: "冰", adds: ["換氣泡水"] } ] },
  ],
  adds: { "換燕麥奶": 15, "加蝦": 20, "換氣泡水": 10 },
  hours: [
    { day: 0, open: "09:00", close: "19:00", last: "18:00" }, { day: 1, closed: true },
    { day: 2, open: "10:00", close: "19:00", last: "18:00" }, { day: 3, open: "10:00", close: "19:00", last: "18:00" },
    { day: 4, open: "10:00", close: "19:00", last: "18:00" }, { day: 5, open: "10:00", close: "19:00", last: "18:00" },
    { day: 6, open: "09:00", close: "19:00", last: "18:00" },
  ],
  closed: [],
  slotMinutes: 30,
  leadMinutes: 30,
  daysAhead: 14,
};

let SITE = FALLBACK;
let MENU = [];      // 攤平的品項：{ gi, group, name, price, temp, adds }
let cart = [];      // 已點的餐點：{ i, group, name, temp, adds, label, unit, qty }
let tab = 0;        // 目前打開的分類

const form = document.getElementById("reserveForm");
const status = form.querySelector("[data-form-status]");
const dateSel = form.elements.date;
const timeSel = form.elements.time;
const takeout = document.getElementById("takeout");
const peopleField = document.getElementById("peopleField");
const submitBtn = document.getElementById("submitBtn");
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = s => { const [h, m] = String(s).split(":").map(Number); return h * 60 + m; };
const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function buildMenu() {
  MENU = SITE.menu.flatMap((g, gi) => g.items.map(m => ({
    gi, group: g.name, name: m.name, price: Number(m.price) || 0,
    temp: m.temp || "", adds: (m.adds || []).filter(a => a in SITE.adds),
  })));
  if (tab >= SITE.menu.length) tab = 0;
}

// ===== 日期與時段（跟著試算表的營業時間、公休日） =====
function slotsFor(day) {
  if (SITE.closed.some(c => c.date === day)) return [];
  const d = new Date(day + "T00:00:00");
  const h = SITE.hours.find(x => x.day === d.getDay());
  if (!h || h.closed) return [];
  const out = [];
  for (let t = toMin(h.open); t <= toMin(h.last); t += SITE.slotMinutes) out.push(hhmm(t));
  if (day !== ymd(new Date())) return out;
  const now = new Date();
  const earliest = now.getHours() * 60 + now.getMinutes() + SITE.leadMinutes;
  return out.filter(t => toMin(t) >= earliest);
}

function fillDates() {
  const keep = dateSel.value;
  const opts = [];
  for (let i = 0; i <= SITE.daysAhead; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    if (!slotsFor(ymd(d)).length) continue;
    const label = `${d.getMonth() + 1}/${d.getDate()} 週${WEEK[d.getDay()]}${i === 0 ? "（今天）" : ""}`;
    opts.push(`<option value="${ymd(d)}">${label}</option>`);
  }
  dateSel.innerHTML = opts.length ? opts.join("") : `<option value="">近期沒有可預約的日期</option>`;
  if (keep && [...dateSel.options].some(o => o.value === keep)) dateSel.value = keep;
  fillTimes();
}

function fillTimes() {
  const keep = timeSel.value;
  const ok = dateSel.value ? slotsFor(dateSel.value) : [];
  timeSel.innerHTML = ok.length
    ? ok.map(t => `<option value="${t}">${t.replace(/^0/, "")}</option>`).join("")
    : `<option value="">這天已沒有時段</option>`;
  if (keep && ok.includes(keep)) timeSel.value = keep;
}

// ===== 外帶：分類按鈕、品項、跳出來的選項選單、已點清單 =====
function renderTabs() {
  document.getElementById("takeoutTabs").innerHTML = SITE.menu.map((g, gi) =>
    `<button type="button" data-tab="${gi}" aria-pressed="${gi === tab}">${esc(g.name)}</button>`).join("");
}

const hasOptions = m => m.temp === "冰熱" || m.adds.length > 0;
const countOf = i => cart.filter(c => c.i === i).reduce((s, c) => s + c.qty, 0);
function renderRows() {
  document.getElementById("takeoutRows").innerHTML = MENU.map((m, i) => {
    if (m.gi !== tab) return "";
    const tag = m.temp === "冰" || m.temp === "熱" ? `<small>（${m.temp}）</small>` : "";
    return `
    <div class="takeout__row">
      <span class="takeout__name">${esc(m.name)}${tag}</span>
      <span class="takeout__price">${m.price}</span>
      <span class="stepper">
        <button type="button" data-i="${i}" data-d="-1" aria-label="${esc(m.name)} 少一份">−</button>
        <output aria-live="polite">${countOf(i)}</output>
        <button type="button" data-i="${i}" data-d="1" aria-label="${esc(m.name)} 多一份">＋</button>
      </span>
    </div>`;
  }).join("");
}

const optDialog = document.createElement("dialog");
optDialog.className = "opt-dialog";
document.body.appendChild(optDialog);
let optFor = null;
function openOptions(i) {
  const m = MENU[i];
  optFor = i;
  const parts = [];
  if (m.temp === "冰熱") parts.push(`
    <fieldset class="opt-dialog__group"><legend>冰或熱</legend>
      <label><input type="radio" name="opt-temp" value="冰" checked> 冰</label>
      <label><input type="radio" name="opt-temp" value="熱"> 熱</label>
    </fieldset>`);
  if (m.adds.length) parts.push(`<fieldset class="opt-dialog__group"><legend>加購</legend>${m.adds.map(a =>
    `<label><input type="checkbox" name="opt-add" value="${esc(a)}"> ${esc(a)}（+${SITE.adds[a]}）</label>`).join("")}</fieldset>`);
  optDialog.innerHTML = `
    <form method="dialog">
      <p class="opt-dialog__title">${esc(m.name)}<span>NT$ ${m.price}</span></p>
      ${parts.join("")}
      <div class="opt-dialog__btns">
        <button type="button" class="opt-dialog__cancel">取消</button>
        <button type="submit" class="opt-dialog__ok">加入 1 份</button>
      </div>
    </form>`;
  optDialog.showModal();
}
optDialog.addEventListener("click", e => {
  if (e.target === optDialog || e.target.closest(".opt-dialog__cancel")) optDialog.close();
});
optDialog.addEventListener("submit", e => {
  e.preventDefault();
  const f = optDialog.querySelector("form");
  addToCart(optFor, f.querySelector('input[name="opt-temp"]:checked')?.value,
    [...f.querySelectorAll('input[name="opt-add"]:checked')].map(x => x.value));
  optDialog.close();
});
optDialog.addEventListener("close", () => {
  document.querySelector(`#takeoutRows button[data-i="${optFor}"][data-d="1"]`)?.focus();
});

// 算出顯示名稱和單價（後端會用試算表的價格再算一次）
function priced(m, temp, adds) {
  const t = m.temp === "冰熱" ? temp : m.temp;
  const extras = (t ? [t] : []).concat(adds);
  return {
    label: extras.length ? `${m.name}（${extras.join("・")}）` : m.name,
    unit: m.price + adds.reduce((s, a) => s + (SITE.adds[a] || 0), 0),
  };
}

function addToCart(i, temp = "", adds = []) {
  const m = MENU[i];
  const p = priced(m, temp, adds);
  const same = cart.find(c => c.i === i && c.label === p.label);
  if (same) { same.qty = Math.min(20, same.qty + 1); cart = cart.filter(c => c !== same).concat(same); }
  else cart.push({ i, group: m.group, name: m.name, temp: m.temp === "冰熱" ? temp : "", adds, ...p, qty: 1 });
  renderRows(); renderCart();
  document.getElementById("takeout-err").hidden = true;
}

function renderCart() {
  const list = document.getElementById("takeoutCart");
  list.innerHTML = cart.length
    ? cart.map((c, k) => `
      <li class="takeout__line">
        <span class="takeout__name">${esc(c.label)}</span>
        <span class="takeout__price">${c.unit * c.qty}</span>
        <span class="stepper">
          <button type="button" data-k="${k}" data-d="-1" aria-label="${esc(c.label)} 少一份">−</button>
          <output aria-live="polite">${c.qty}</output>
          <button type="button" data-k="${k}" data-d="1" aria-label="${esc(c.label)} 多一份">＋</button>
        </span>
      </li>`).join("")
    : `<li class="takeout__empty">還沒有選餐點，請從上面的分類加入。</li>`;
  document.getElementById("takeoutTotal").textContent = cart.reduce((s, c) => s + c.unit * c.qty, 0);
}

function renderTakeout() { renderTabs(); renderRows(); renderCart(); }

function setKind(kind) {
  const isOrder = kind === "order";
  takeout.hidden = !isOrder;
  peopleField.hidden = isOrder;
  form.elements.people.required = !isOrder;
  form.elements.people.disabled = isOrder;
  document.getElementById("f-date-label").textContent = isOrder ? "取餐日期" : "日期";
  document.getElementById("f-time-label").textContent = isOrder ? "取餐時段" : "時段";
  submitBtn.textContent = isOrder ? "送出外帶訂單" : "預約座位";
}

document.getElementById("takeoutTabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  tab = Number(b.dataset.tab);
  renderTabs(); renderRows();
});
document.getElementById("takeoutRows").addEventListener("click", e => {
  const b = e.target.closest("button[data-i]");
  if (!b) return;
  const i = Number(b.dataset.i);
  if (b.dataset.d === "1") {
    if (hasOptions(MENU[i])) openOptions(i);
    else addToCart(i);
  } else {
    const last = [...cart].reverse().find(c => c.i === i); // − 先減掉最後加入的那一種
    if (!last) return;
    last.qty -= 1;
    if (last.qty <= 0) cart = cart.filter(c => c !== last);
    renderRows(); renderCart();
  }
});
document.getElementById("takeoutCart").addEventListener("click", e => {
  const b = e.target.closest("button[data-k]");
  if (!b) return;
  const c = cart[Number(b.dataset.k)];
  c.qty = Math.min(20, c.qty + Number(b.dataset.d));
  if (c.qty <= 0) cart = cart.filter(x => x !== c);
  renderRows(); renderCart();
});
form.querySelectorAll('input[name="kind"]').forEach(r => r.addEventListener("change", () => setKind(r.value)));
dateSel.addEventListener("change", fillTimes);

// ===== 從試算表讀最新的菜單和營業時間 =====
async function loadSite() {
  if (!SCRIPT_URL) return;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(SCRIPT_URL + "?action=site", { signal: ctrl.signal });
    clearTimeout(timer);
    const data = await res.json();
    if (!data.ok || !Array.isArray(data.menu) || !data.menu.length || !Array.isArray(data.hours)) throw new Error(data.message || "資料不完整");
    SITE = data;
    buildMenu();
    // 已經點的餐點，換成新菜單的價格；下架的就拿掉
    cart = cart.map(c => {
      const i = MENU.findIndex(m => m.group === c.group && m.name === c.name);
      if (i < 0) return null;
      const adds = c.adds.filter(a => MENU[i].adds.includes(a));
      return { ...c, i, adds, ...priced(MENU[i], c.temp, adds) };
    }).filter(Boolean);
    renderTakeout();
    fillDates();
  } catch (err) {
    console.warn("讀不到試算表的菜單和營業時間，先用網頁內建的資料", err);
  }
}

// ===== 欄位檢查 =====
// 台灣手機：09 開頭共 10 碼；接受 0912-345-678、0912 345 678、+886 912 345 678 等寫法，整理成 0912345678
function normalizeTwMobile(raw) {
  let v = String(raw || "").replace(/[\s\-().]/g, "");
  if (v.startsWith("+886")) v = "0" + v.slice(4);
  else if (v.startsWith("886") && v.length === 12) v = "0" + v.slice(3);
  return /^09\d{8}$/.test(v) ? v : null;
}
function setFieldError(input, errId, message) {
  const err = document.getElementById(errId);
  if (message) {
    input.setAttribute("aria-invalid", "true");
    if (err) { err.textContent = message; err.hidden = false; }
  } else {
    input.removeAttribute("aria-invalid");
    if (err) err.hidden = true;
  }
}
form.elements.name.addEventListener("input", () => setFieldError(form.elements.name, "f-name-err", ""));
form.elements.phone.addEventListener("input", () => setFieldError(form.elements.phone, "f-phone-err", ""));

// system.js 先檢查欄位（有錯會 preventDefault），這裡再送出
form.addEventListener("submit", async e => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  const kind = form.elements.kind.value;
  if (kind === "order" && !cart.length) {
    document.getElementById("takeout-err").hidden = false;
    status.textContent = "還有 1 個欄位要修正。";
    takeout.querySelector("#takeoutRows button[data-d='1']")?.focus();
    return;
  }
  if (!dateSel.value || !timeSel.value) { status.textContent = "這天已沒有時段，請換一天。"; dateSel.focus(); return; }

  const nameVal = form.elements.name.value.trim();
  const phoneVal = normalizeTwMobile(form.elements.phone.value);
  const bad = [];
  if (!nameVal) { setFieldError(form.elements.name, "f-name-err", "請寫上預約的姓名。"); bad.push(form.elements.name); }
  else setFieldError(form.elements.name, "f-name-err", "");
  if (!phoneVal) {
    setFieldError(form.elements.phone, "f-phone-err",
      form.elements.phone.value.trim() ? "手機號碼格式不對，請寫 09 開頭的 10 碼，例如 0912-345-678。" : "請寫上手機號碼。");
    bad.push(form.elements.phone);
  } else setFieldError(form.elements.phone, "f-phone-err", "");
  if (bad.length) {
    status.textContent = `還有 ${bad.length} 個欄位要修正。`;
    bad[0].focus();
    return;
  }

  const payload = {
    type: kind,
    name: nameVal,
    phone: phoneVal,
    note: (form.elements.note?.value || "").trim().slice(0, 200),
    datetime: `${dateSel.value}T${timeSel.value}:00+08:00`,
    website: form.elements.website.value,
  };
  if (kind === "reservation") payload.people = Number(form.elements.people.value);
  else payload.items = cart.map(c => ({ group: c.group, name: c.name, temp: c.temp, adds: c.adds, qty: c.qty }));

  if (!SCRIPT_URL) {
    console.log("示範模式，將送出的資料：", payload);
    status.textContent = "示範模式：還沒設定後端網址，這筆資料沒有送出。";
    return;
  }

  const wait = setTimeout(() => { status.textContent = "送出中…"; }, 300);
  submitBtn.disabled = true;
  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
    const r = await res.json();
    clearTimeout(wait);
    if (!r.ok) { status.textContent = r.message || "沒有送出，請稍後再試。"; return; }
    status.textContent = (kind === "reservation" ? "已收到您的預約：" : "已收到您的外帶訂單：") + (r.message || "");
    form.reset();
    cart = []; tab = 0; renderTakeout(); fillDates();
    form.querySelector('input[name="kind"][value="reservation"]').checked = true; setKind("reservation");
  } catch {
    clearTimeout(wait);
    status.textContent = "沒有送出：網路連線失敗，填好的內容還在，請再試一次。";
  } finally {
    submitBtn.disabled = false;
  }
});

buildMenu();
renderTakeout();
fillDates();
loadSite();

// 從首頁「外帶取餐」連過來（網址結尾是 #order）就直接切到外帶
function kindFromHash() {
  const k = location.hash === "#order" ? "order" : "reservation";
  form.querySelector(`input[name="kind"][value="${k}"]`).checked = true;
  setKind(k);
}
kindFromHash();
window.addEventListener("hashchange", kindFromHash);

// 手機底部的「預約座位」按鈕：表單已在畫面上時先藏起來，避免重複
{
  const bar = document.querySelector(".actionbar");
  const sec = document.getElementById("reserve");
  if (bar && sec && "IntersectionObserver" in window) {
    const barIO = new IntersectionObserver(([e]) => bar.classList.toggle("is-off", e.isIntersecting), { threshold: 0.15 });
    barIO.observe(sec);
  }
}
