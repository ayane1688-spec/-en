"use strict";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let DATA = { updatedAt: null, channels: [], videos: [], failedChannels: [] };
let GOODS = [];
const state = {
  tab: "all", wave: "all", liveQuery: "",
  oshiOnly: false, showShorts: true,
  gtab: "new", gfilter: "all", goodsQuery: "",
  store: localStorage.getItem("store") || "jp",
  memberWave: "all", member: null,
  calCursor: null,
};
let oshi = new Set(JSON.parse(localStorage.getItem("oshi") || "[]"));

function fmtDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function ago(iso) {
  if (!iso) return "";
  const m = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "たった今";
  if (m < 60) return `${m}分前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}時間前`;
  return `${Math.floor(h / 24)}日前`;
}
function until(iso) {
  const m = Math.round((new Date(iso) - Date.now()) / 60000);
  if (m <= 0) return "まもなく開始";
  if (m < 60) return `あと${m}分`;
  const h = Math.floor(m / 60);
  if (h < 24) return `あと${h}時間${m % 60 ? (m % 60) + "分" : ""}`;
  return `あと${Math.floor(h / 24)}日`;
}
function fmtViewers(n) {
  if (n == null) return "";
  return n >= 10000 ? `${(n / 10000).toFixed(1)}万人` : `${n.toLocaleString()}人`;
}

/* ---------- ライブ ---------- */
function channelOf(v) { return DATA.channels.find((c) => c.channelId === v.channelId) || {}; }

function renderWaves() {
  const waves = ["all", ...new Set(DATA.channels.map((c) => c.wave).filter(Boolean))];
  $("#waveChips").innerHTML = waves.map((w) =>
    `<button type="button" class="chip${state.wave === w ? " active" : ""}" data-wave="${esc(w)}">${w === "all" ? "全ウェーブ" : esc(w)}</button>`).join("");
  $("#memberWaveChips").innerHTML = waves.map((w) =>
    `<button type="button" class="chip${state.memberWave === w ? " active" : ""}" data-mwave="${esc(w)}">${w === "all" ? "全ウェーブ" : esc(w)}</button>`).join("");
}

function videoCard(v) {
  const ch = channelOf(v);
  const isOshi = oshi.has(v.channelId);
  let badge = "", sub = "";
  if (v.status === "live") {
    badge = `<span class="badge">LIVE</span>`;
    sub = `配信中${v.viewers != null ? "・" + fmtViewers(v.viewers) + "視聴中" : ""}${v.actualStart ? "・" + fmtDateTime(v.actualStart) + "開始" : ""}`;
  } else if (v.status === "upcoming") {
    badge = `<span class="badge upcoming">待機枠</span>`;
    sub = `${fmtDateTime(v.scheduledStart)} 開始予定・${until(v.scheduledStart)}`;
  } else {
    if (v.isShort) badge = `<span class="badge short">ショート</span>`;
    sub = `${ago(v.publishedAt || v.actualStart)}${v.viewers != null ? "・" + fmtViewers(v.viewers) + "回再生" : ""}`;
  }
  const tags = [
    v.isCover ? `<span class="tag cover">カバー・新曲</span>` : "",
    v.isCollab ? `<span class="tag collab">コラボ${v.collabWith && v.collabWith.length ? "：" + esc(v.collabWith.join("、")) : ""}</span>` : "",
  ].join("");
  return `<a class="video-card${v.status === "live" ? " live" : ""}" href="https://www.youtube.com/watch?v=${esc(v.videoId)}" target="_blank" rel="noopener">
    <div class="thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy">${badge}</div>
    <div class="video-meta">
      <p class="video-title">${esc(v.title)}</p>
      <div class="video-sub">${esc(v.channelName || ch.name || "")}<br>${esc(sub)}</div>
      ${tags ? `<div class="tags">${tags}</div>` : ""}
    </div>
    <button type="button" class="oshi-btn${isOshi ? " on" : ""}" data-oshi="${esc(v.channelId)}" title="推し登録" aria-label="推し登録">${isOshi ? "♥" : "♡"}</button>
  </a>`;
}

function renderLive() {
  const q = state.liveQuery.trim().toLowerCase();
  let list = DATA.videos.filter((v) => {
    if (!state.showShorts && v.isShort) return false;
    if (state.tab === "live" && v.status !== "live") return false;
    if (state.tab === "new" && v.status === "live") return false;
    if (state.tab === "cover" && !v.isCover) return false;
    if (state.tab === "collab" && !v.isCollab) return false;
    if (state.wave !== "all" && channelOf(v).wave !== state.wave) return false;
    if (state.oshiOnly && !oshi.has(v.channelId)) return false;
    if (q && !(v.title + " " + (v.channelName || "")).toLowerCase().includes(q)) return false;
    return true;
  });
  const rank = { live: 0, upcoming: 1, ended: 2, video: 2 };
  list.sort((a, b) => {
    const oa = oshi.has(a.channelId) ? 0 : 1, ob = oshi.has(b.channelId) ? 0 : 1;
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    if (a.status === "live" && oa !== ob) return oa - ob;
    const ta = new Date(a.scheduledStart || a.actualStart || a.publishedAt || 0);
    const tb = new Date(b.scheduledStart || b.actualStart || b.publishedAt || 0);
    return a.status === "upcoming" ? ta - tb : tb - ta;
  });
  const live = list.filter((v) => v.status === "live");
  const upcoming = list.filter((v) => v.status === "upcoming");
  const rest = list.filter((v) => v.status !== "live" && v.status !== "upcoming");
  let html = "";
  if (state.tab === "all" || state.tab === "live") {
    if (live.length) html += `<h2 class="section-title">いまライブ中</h2>` + live.map(videoCard).join("");
    if (upcoming.length && state.tab === "all") html += `<h2 class="section-title">待機枠</h2>` + upcoming.map(videoCard).join("");
    if (rest.length && state.tab === "all") html += `<h2 class="section-title">新着</h2>` + rest.map(videoCard).join("");
  } else {
    html = list.map(videoCard).join("");
  }
  $("#liveList").innerHTML = html;
  $("#liveEmpty").hidden = list.length > 0;
  const liveTotal = DATA.videos.filter((v) => v.status === "live").length;
  const badge = $("#liveCount");
  badge.hidden = liveTotal === 0;
  badge.textContent = `LIVE ${liveTotal}`;
}

/* ---------- グッズ ---------- */
const STATUS_LABEL = { onsale: "販売中", upcoming: "販売予定", soldout: "在庫なし" };
function goodsCard(g) {
  const mainUrl = state.store === "global" && g.urlGlobal ? g.urlGlobal : g.urlJP;
  const mainLabel = g.isCollab ? "販売元で見る" : (state.store === "global" && g.urlGlobal ? "海外版で見る" : "日本版で見る");
  const subUrl = g.isCollab ? null : (state.store === "global" ? g.urlJP : g.urlGlobal);
  const subLabel = state.store === "global" ? "日本版" : "海外版";
  const period = [
    g.releaseDate ? `${g.releaseDate.replaceAll("-", "/")}〜` : "",
    g.deadline ? `〜${g.deadline.replaceAll("-", "/")}まで` : "",
  ].filter(Boolean).join(" ");
  return `<div class="goods-card">
    ${g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : ""}
    <span class="status ${esc(g.status)}">${STATUS_LABEL[g.status] || esc(g.status)}</span>
    <div class="goods-title">${esc(g.title)}</div>
    <div class="goods-sub">${esc((g.members || []).join("、"))}${g.seller ? "<br>" + esc(g.seller) : ""}${period ? "<br>" + esc(period) : ""}</div>
    ${g.priceJPY != null ? `<div class="goods-price">¥${g.priceJPY.toLocaleString()}</div>` : ""}
    <div class="goods-links">
      ${mainUrl ? `<a href="${esc(mainUrl)}" target="_blank" rel="noopener">${mainLabel}</a>` : ""}
      ${subUrl ? `<a class="sub" href="${esc(subUrl)}" target="_blank" rel="noopener">${subLabel}</a>` : ""}
    </div>
  </div>`;
}
function filteredGoods() {
  const q = state.goodsQuery.trim().toLowerCase();
  return GOODS.filter((g) => {
    if (state.gfilter === "official" && g.isCollab) return false;
    if (state.gfilter === "collab" && !g.isCollab) return false;
    if (q && !(g.title + " " + (g.members || []).join(" ")).toLowerCase().includes(q)) return false;
    return true;
  });
}
function renderGoods() {
  const list = filteredGoods();
  $("#goodsList").innerHTML = list.map(goodsCard).join("");
  $("#goodsEmpty").hidden = list.length > 0;
  document.querySelectorAll("#goodsChips .chip").forEach((c) => {
    const f = c.dataset.gfilter;
    const n = f === "all" ? GOODS.length : GOODS.filter((g) => (f === "collab") === !!g.isCollab).length;
    c.textContent = `${f === "all" ? "すべて" : f === "official" ? "公式" : "コラボ"} (${n})`;
    c.classList.toggle("active", state.gfilter === f);
  });
  $("#storeJP").classList.toggle("active", state.store === "jp");
  $("#storeGlobal").classList.toggle("active", state.store === "global");
}
function renderCalendar() {
  const now = new Date();
  if (!state.calCursor) state.calCursor = new Date(now.getFullYear(), now.getMonth(), 1);
  const cur = state.calCursor;
  $("#calTitle").textContent = `${cur.getFullYear()}年${cur.getMonth() + 1}月`;
  const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - first.getDay());
  let html = ["日","月","火","水","木","金","土"].map((d) => `<div class="cal-cell dow">${d}</div>`).join("");
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const rel = GOODS.filter((g) => g.releaseDate === key);
    const dl = GOODS.filter((g) => g.deadline === key);
    html += `<div class="cal-cell${d.getMonth() !== cur.getMonth() ? " other" : ""}${d.toDateString() === now.toDateString() ? " today" : ""}">
      ${d.getDate()}
      ${rel.map((g) => `<span class="cal-dot">発売 ${esc(g.title)}</span>`).join("")}
      ${dl.map((g) => `<span class="cal-dot deadline">締切 ${esc(g.title)}</span>`).join("")}
    </div>`;
  }
  $("#calGrid").innerHTML = html;
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const events = [];
  for (const g of GOODS) {
    if (g.releaseDate && g.releaseDate >= todayKey) events.push({ date: g.releaseDate, kind: "発売", g });
    if (g.deadline && g.deadline >= todayKey) events.push({ date: g.deadline, kind: "締切", g });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  $("#calUpcoming").innerHTML = events.length
    ? events.map((e) => `<div class="cal-item"><b>${e.date.replaceAll("-", "/")}</b> ${e.kind}：${esc(e.g.title)}</div>`).join("")
    : `<p class="empty">これからの予定はないよ</p>`;
}
function renderMembers() {
  const members = DATA.channels.filter((c) => c.wave !== "Official" &&
    (state.memberWave === "all" || c.wave === state.memberWave));
  $("#memberList").innerHTML = members.map((c) =>
    `<button type="button" class="chip${state.member === c.name ? " active" : ""}" data-member="${esc(c.name)}">${esc(c.name)}</button>`).join("");
  const title = $("#memberGoodsTitle");
  if (state.member) {
    const list = GOODS.filter((g) => (g.members || []).some((m) =>
      m.toLowerCase() === state.member.toLowerCase() || state.member.toLowerCase().includes(m.toLowerCase())));
    title.hidden = false;
    title.textContent = `${state.member} のグッズ`;
    $("#memberGoods").innerHTML = list.length ? list.map(goodsCard).join("") : `<p class="empty">グッズが見つからなかったよ🥲</p>`;
  } else {
    title.hidden = true;
    $("#memberGoods").innerHTML = "";
  }
}

/* ---------- 画面切り替え・イベント ---------- */
function showPage(page) {
  $("#page-live").hidden = page !== "live";
  $("#page-goods").hidden = page !== "goods";
  $("#navLive").classList.toggle("active", page === "live");
  $("#navGoods").classList.toggle("active", page === "goods");
  location.hash = page === "goods" ? "goods" : "";
  window.scrollTo({ top: 0 });
}
$("#navLive").addEventListener("click", () => showPage("live"));
$("#navGoods").addEventListener("click", () => showPage("goods"));
$("#liveTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]"); if (!b) return;
  state.tab = b.dataset.tab;
  document.querySelectorAll("#liveTabs .tab").forEach((t) => t.classList.toggle("active", t === b));
  renderLive();
});
$("#waveChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-wave]"); if (!b) return;
  state.wave = b.dataset.wave; renderWaves(); renderLive();
});
$("#memberWaveChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mwave]"); if (!b) return;
  state.memberWave = b.dataset.mwave; renderWaves(); renderMembers();
});
$("#liveSearch").addEventListener("input", (e) => { state.liveQuery = e.target.value; renderLive(); });
$("#goodsSearch").addEventListener("input", (e) => { state.goodsQuery = e.target.value; renderGoods(); });
$("#oshiOnlyBtn").addEventListener("click", (e) => {
  state.oshiOnly = !state.oshiOnly;
  e.currentTarget.classList.toggle("active", state.oshiOnly);
  e.currentTarget.textContent = state.oshiOnly ? "♥ 推しのみ" : "♡ 推しのみ";
  renderLive();
});
$("#shortsBtn").addEventListener("click", (e) => {
  state.showShorts = !state.showShorts;
  e.currentTarget.classList.toggle("active", state.showShorts);
  renderLive();
});
$("#liveList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-oshi]"); if (!b) return;
  e.preventDefault();
  const id = b.dataset.oshi;
  oshi.has(id) ? oshi.delete(id) : oshi.add(id);
  localStorage.setItem("oshi", JSON.stringify([...oshi]));
  renderLive();
});
$("#goodsTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gtab]"); if (!b) return;
  state.gtab = b.dataset.gtab;
  document.querySelectorAll("#goodsTabs .tab").forEach((t) => t.classList.toggle("active", t === b));
  $("#goodsNew").hidden = state.gtab !== "new";
  $("#goodsCalendar").hidden = state.gtab !== "calendar";
  $("#goodsMember").hidden = state.gtab !== "member";
  if (state.gtab === "calendar") renderCalendar();
  if (state.gtab === "member") renderMembers();
});
$("#goodsChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gfilter]"); if (!b) return;
  state.gfilter = b.dataset.gfilter; renderGoods();
});
$("#storeJP").addEventListener("click", () => { state.store = "jp"; localStorage.setItem("store", "jp"); renderGoods(); renderMembers(); });
$("#storeGlobal").addEventListener("click", () => { state.store = "global"; localStorage.setItem("store", "global"); renderGoods(); renderMembers(); });
$("#calPrev").addEventListener("click", () => { state.calCursor.setMonth(state.calCursor.getMonth() - 1); renderCalendar(); });
$("#calNext").addEventListener("click", () => { state.calCursor.setMonth(state.calCursor.getMonth() + 1); renderCalendar(); });
$("#memberList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-member]"); if (!b) return;
  state.member = state.member === b.dataset.member ? null : b.dataset.member;
  renderMembers();
});
$("#refreshBtn").addEventListener("click", () => load(true));

async function load(manual) {
  try {
    const bust = `?t=${Date.now()}`;
    const [d, g] = await Promise.all([
      fetch("data.json" + bust).then((r) => r.json()),
      fetch("goods.json" + bust).then((r) => r.json()).catch(() => []),
    ]);
    DATA = d; GOODS = Array.isArray(g) ? g : (g.goods || []);
    $("#updatedAt").textContent = DATA.updatedAt ? `最終更新 ${fmtDateTime(DATA.updatedAt)}` : "";
    $("#fetchNote").textContent = DATA.failedChannels && DATA.failedChannels.length
      ? "一部のチャンネルは前回の表示だよ" : "";
    renderWaves(); renderLive(); renderGoods(); renderMembers();
    if (state.gtab === "calendar") renderCalendar();
  } catch (err) {
    $("#updatedAt").textContent = "読み込みに失敗しちゃった🥲";
  }
}
if (location.hash === "#goods") showPage("goods");
load();
setInterval(() => load(), 5 * 60 * 1000);
