/* 預約與外帶表單：送到 Google Apps Script（Code.gs），寫入店家的 Google 日曆和試算表。
   欄位檢查由 assets/system.js 處理；這支在它之後執行，檢查通過才送出。 */

/* ===== 設定區：部署 Apps Script 後，把網址貼在這裡 ===== */
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzMOEWmFsjLgCiUecHiK3SMHqGi0RAQIy1IdxRHc7cOVtDXusiXmNaVWfdjUwVHsi5NQQ/exec";

// 加價選項的價格（請跟店家確認）
const OAT_PRICE = 20;      // 換燕麥奶
const SHRIMP_PRICE = 40;   // 加蝦子

// 外帶品項：依分類分組（和首頁菜單一致；改價格時兩邊都要改）
// 每一類可以設定：
//   temp: "both" = 讓客人選冰／熱、"ice" = 只有冰的、不寫 = 不用選（例如餐點）
//   oat: true = 可以換燕麥奶；shrimp: true = 可以加蝦子
// 單一品項也可以寫自己的 temp / oat / shrimp，會蓋過分類的設定
const MENU_GROUPS = [
  { group: "漂浮泡泡", temp: "ice", items: [
    { name: "哈密瓜茉莉泡泡", price: 160 }, { name: "彈珠汽水", price: 160 },
    { name: "蜜桃泡泡", price: 130 }, { name: "玫瑰泡泡", price: 130 } ] },
  { group: "有點餓ㄟ", shrimp: true, items: [
    { name: "滿滿的蛋沙拉吐司", price: 120 }, { name: "四季豆豬肉水餃", price: 100 },
    { name: "剝皮辣椒豬肉水餃", price: 120 }, { name: "辣辣波浪乾拌麵", price: 120 },
    { name: "脆脆蔥油乾拌麵", price: 120 } ] },
  { group: "消暑椰子糖", temp: "ice", items: [
    { name: "開心椰子糖", price: 130 }, { name: "抹茶椰子糖", price: 120 } ] },
  { group: "喝拿鐵", temp: "both", oat: true, items: [
    { name: "I's 拿鐵", price: 90 }, { name: "黑糖拿鐵", price: 130 }, { name: "榛果拿鐵", price: 130 },
    { name: "焦糖拿鐵", price: 130 }, { name: "卡布奇諾", price: 90 }, { name: "開心拿鐵", price: 150 },
    { name: "芝麻拿鐵", price: 135 }, { name: "摩卡奇諾", price: 135 } ] },
  { group: "歐蕾系列", temp: "both", items: [
    { name: "伯爵鮮奶茶", price: 100 }, { name: "黑糖伯爵鮮奶茶", price: 120 }, { name: "榛果伯爵鮮奶茶", price: 130 },
    { name: "焦糖伯爵鮮奶茶", price: 130 }, { name: "抹茶歐蕾", price: 130 }, { name: "焙茶歐蕾", price: 130 },
    { name: "抹茶草莓歐蕾", price: 150 }, { name: "桑椹歐蕾", price: 110 }, { name: "可可歐蕾", price: 110 } ] },
  { group: "喝咖啡", temp: "ice", items: [
    { name: "I's 美式", price: 90, temp: "both" }, { name: "蜜桃冰美式", price: 120 }, { name: "桑椹冰美式", price: 120 },
    { name: "玫瑰冰美式", price: 120 }, { name: "生椰冰美式", price: 120 }, { name: "西西里檸檬冰美式", price: 120 } ] },
];
// 把分類的設定帶到每個品項上
const MENU = MENU_GROUPS.flatMap((g, gi) => g.items.map(m => ({
  ...m, gi,
  temp: m.temp ?? g.temp ?? null,
  oat: m.oat ?? g.oat ?? false,
  shrimp: m.shrimp ?? g.shrimp ?? false,
})));
const SLOTS = {
  weekday: ["10:00","10:30","11:00","11:30","12:00","12:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00"],
  weekend: ["9:00","9:30","10:00","10:30","11:00","11:30","12:00","12:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00"],
};
const CLOSED_WEEKDAY = 1;   // 週一公休
const DAYS_AHEAD = 14;
/* ======================================================== */

const form = document.getElementById("reserveForm");
const status = form.querySelector("[data-form-status]");
const dateSel = form.elements.date;
const timeSel = form.elements.time;
const takeout = document.getElementById("takeout");
const peopleField = document.getElementById("peopleField");
const submitBtn = document.getElementById("submitBtn");
let cart = [];      // 已點的餐點：{ i, name, price, qty }
let tab = 0;       // 目前打開的分類
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function fillDates() {
  const opts = [];
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    if (d.getDay() === CLOSED_WEEKDAY) continue;
    if (i === 0 && !slotsFor(ymd(d)).length) continue; // 今天已沒有時段就不列
    const label = `${d.getMonth() + 1}/${d.getDate()} 週${WEEK[d.getDay()]}${i === 0 ? "（今天）" : ""}`;
    opts.push(`<option value="${ymd(d)}">${label}</option>`);
  }
  dateSel.innerHTML = opts.join("");
  fillTimes();
}

function slotsFor(day) {
  const d = new Date(day + "T00:00:00");
  const list = (d.getDay() === 0 || d.getDay() === 6) ? SLOTS.weekend : SLOTS.weekday;
  const now = new Date();
  if (day !== ymd(now)) return list;
  return list.filter(t => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m > now.getHours() * 60 + now.getMinutes() + 30;
  });
}

function fillTimes() {
  const d = new Date(dateSel.value + "T00:00:00");
  const list = (d.getDay() === 0 || d.getDay() === 6) ? SLOTS.weekend : SLOTS.weekday;
  const now = new Date();
  const today = dateSel.value === ymd(now);
  const ok = list.filter(t => {
    if (!today) return true;
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m > now.getHours() * 60 + now.getMinutes() + 30;
  });
  timeSel.innerHTML = ok.length
    ? ok.map(t => `<option value="${pad(t.split(":")[0])}:${t.split(":")[1]}">${t}</option>`).join("")
    : `<option value="">今天已沒有時段</option>`;
}

// 分類按鈕：點哪一類就只顯示那一類
function renderTabs() {
  document.getElementById("takeoutTabs").innerHTML = MENU_GROUPS.map((g, gi) =>
    `<button type="button" data-tab="${gi}" aria-pressed="${gi === tab}">${g.group}</button>`).join("");
}

// 目前分類的品項：每一項有 −／＋；有選項的品項按 ＋ 會跳出選單
const hasOptions = m => m.temp === "both" || m.oat || m.shrimp;
const countOf = i => cart.filter(c => c.i === i).reduce((s, c) => s + c.qty, 0);
function renderRows() {
  document.getElementById("takeoutRows").innerHTML = MENU.map((m, i) => {
    if (m.gi !== tab) return "";
    return `
    <div class="takeout__row">
      <span class="takeout__name">${m.name}${m.temp === "ice" ? '<small>（冰）</small>' : ""}</span>
      <span class="takeout__price">${m.price}</span>
      <span class="stepper">
        <button type="button" data-i="${i}" data-d="-1" aria-label="${m.name} 少一份">−</button>
        <output aria-live="polite">${countOf(i)}</output>
        <button type="button" data-i="${i}" data-d="1" aria-label="${m.name} 多一份">＋</button>
      </span>
    </div>`;
  }).join("");
}

// 跳出來的選單：冰／熱、換燕麥奶、加蝦子
const optDialog = document.createElement("dialog");
optDialog.className = "opt-dialog";
document.body.appendChild(optDialog);
let optFor = null;
function openOptions(i) {
  const m = MENU[i];
  optFor = i;
  const parts = [];
  if (m.temp === "both") parts.push(`
    <fieldset class="opt-dialog__group"><legend>冰或熱</legend>
      <label><input type="radio" name="opt-temp" value="冰" checked> 冰</label>
      <label><input type="radio" name="opt-temp" value="熱"> 熱</label>
    </fieldset>`);
  const adds = [];
  if (m.oat) adds.push(`<label><input type="checkbox" name="opt-oat"> 換燕麥奶（+${OAT_PRICE}）</label>`);
  if (m.shrimp) adds.push(`<label><input type="checkbox" name="opt-shrimp"> 加蝦子（+${SHRIMP_PRICE}）</label>`);
  if (adds.length) parts.push(`<fieldset class="opt-dialog__group"><legend>加點</legend>${adds.join("")}</fieldset>`);
  optDialog.innerHTML = `
    <form method="dialog">
      <p class="opt-dialog__title">${m.name}<span>NT$ ${m.price}</span></p>
      ${parts.join("")}
      <div class="opt-dialog__btns">
        <button type="button" class="opt-dialog__cancel" value="cancel">取消</button>
        <button type="submit" class="opt-dialog__ok" value="ok">加入 1 份</button>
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
  addToCart(optFor, {
    temp: f.querySelector('input[name="opt-temp"]:checked')?.value,
    oat: f.querySelector('input[name="opt-oat"]')?.checked,
    shrimp: f.querySelector('input[name="opt-shrimp"]')?.checked,
  });
  optDialog.close();
});
optDialog.addEventListener("close", () => {
  // 關掉選單後，游標回到那一項的 ＋
  document.querySelector(`#takeoutRows button[data-i="${optFor}"][data-d="1"]`)?.focus();
});

function addToCart(i, o = {}) {
  const m = MENU[i];
  const extras = [];
  let price = m.price;
  if (m.temp === "ice") extras.push("冰");
  if (o.temp) extras.push(o.temp);
  if (o.oat) { extras.push("燕麥奶"); price += OAT_PRICE; }
  if (o.shrimp) { extras.push("加蝦子"); price += SHRIMP_PRICE; }
  const name = extras.length ? `${m.name}（${extras.join("・")}）` : m.name;
  const same = cart.find(c => c.name === name);
  if (same) { same.qty = Math.min(20, same.qty + 1); cart = cart.filter(c => c !== same).concat(same); }
  else cart.push({ i, name, price, qty: 1 });
  renderRows(); renderCart();
  document.getElementById("takeout-err").hidden = true;
}

// 已點的餐點清單和合計
function renderCart() {
  const list = document.getElementById("takeoutCart");
  list.innerHTML = cart.length
    ? cart.map((c, k) => `
      <li class="takeout__line">
        <span class="takeout__name">${c.name}</span>
        <span class="takeout__price">${c.price * c.qty}</span>
        <span class="stepper">
          <button type="button" data-k="${k}" data-d="-1" aria-label="${c.name} 少一份">−</button>
          <output aria-live="polite">${c.qty}</output>
          <button type="button" data-k="${k}" data-d="1" aria-label="${c.name} 多一份">＋</button>
        </span>
      </li>`).join("")
    : `<li class="takeout__empty">還沒有選餐點，請從上面的分類加入。</li>`;
  document.getElementById("takeoutTotal").textContent = cart.reduce((s, c) => s + c.price * c.qty, 0);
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
    // − 先減掉最後加入的那一種
    const last = [...cart].reverse().find(c => c.i === i);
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
// 改欄位時，錯誤提示自動消失
form.elements.name.addEventListener("input", () => setFieldError(form.elements.name, "f-name-err", ""));
form.elements.phone.addEventListener("input", () => setFieldError(form.elements.phone, "f-phone-err", ""));

// system.js 先檢查欄位（有錯會 preventDefault），這裡再送出
form.addEventListener("submit", async e => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  const kind = form.elements.kind.value;
  const items = cart.map(c => ({ name: c.name, qty: c.qty, price: c.price }));
  if (kind === "order" && !items.length) {
    document.getElementById("takeout-err").hidden = false;
    status.textContent = "還有 1 個欄位要修正。";
    takeout.querySelector("#takeoutRows button[data-d='1']").focus();
    return;
  }
  if (!timeSel.value) { status.textContent = "這天已沒有時段，請換一天。"; dateSel.focus(); return; }

  // 姓名、手機檢查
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
  else payload.items = items;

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

renderTakeout();
fillDates();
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
