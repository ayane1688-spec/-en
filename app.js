"use strict";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const PAGE_SIZE = 20;
const GOODS_PAGE_SIZE = 20;

let DATA = { updatedAt: null, channels: [], videos: [], failedChannels: [] };
let GOODS = [];
let GOODS_UPDATED_AT = null;
const state = {
  page: "live",
  tab: "all", wave: "all", liveQuery: "", memberChannel: null,
  oshiOnly: false, showShorts: false, liveShown: PAGE_SIZE,
  gtab: "new", gfilter: "all", goodsQuery: "", goodsShown: GOODS_PAGE_SIZE,
  store: localStorage.getItem("store") || "jp",
  memberWave: "all", member: null,
  calCursor: null, calSelected: null,
};
let oshi = new Set(JSON.parse(localStorage.getItem("oshi") || "[]"));

const WAVE_COLORS = {
  "LazuLight": "#4db8e8", "OBSYDIA": "#7b61e8", "Ethyria": "#f5a623",
  "Luxiem": "#e8b34b", "Noctyx": "#6f7fd8", "ILUNA": "#5fc9a7",
  "XSOLEIL": "#f28c5f", "Krisis": "#9a6fd8", "TTT": "#6fb8d8",
  "Denauth": "#d86f9a", "BY THE BEAT": "#5f8fd8", "Official": "#e8437f",
};
const waveColor = (w) => WAVE_COLORS[w] || "#ff6fa5";
const waveLabel = (w) => (w === "Official" ? "公式" : w);

/* ---------- 日時表記 ---------- */
const pad2 = (n) => String(n).padStart(2, "0");
function fmtUpdated(iso) { // YYYY/MM/DD H:MM
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${d.getHours()}:${pad2(d.getMinutes())}`;
}
function fmtMDHM(iso) { // M/D HH:MM
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function fmtHM(iso) {
  const d = new Date(iso);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function relativePast(iso) {
  if (!iso) return "";
  const m = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "たった今";
  if (m < 60) return `${m}分前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}時間前`;
  return `${Math.floor(h / 24)}日前`;
}
function untilText(iso) {
  const m = Math.round((new Date(iso) - Date.now()) / 60000);
  if (m <= 0) return "まもなく";
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}時間${m % 60 ? (m % 60) + "分" : ""}`;
  return `${Math.floor(h / 24)}日`;
}
function scheduledText(iso) {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((day(d) - day(now)) / 86400000);
  const when = diff === 0 ? `今日 ${fmtHM(iso)}` : diff === 1 ? `明日 ${fmtHM(iso)}`
    : `${d.getMonth() + 1}/${d.getDate()} ${fmtHM(iso)}`;
  return `${when} 開始予定（あと${untilText(iso)}）`;
}
function elapsedText(iso) {
  if (!iso) return "";
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000));
  if (m < 60) return `開始から${m}分`;
  return `開始から${Math.floor(m / 60)}時間${m % 60}分`;
}
const fmtCount = (n) => Number(n).toLocaleString("ja-JP");

/* ---------- 共通 ---------- */
function channelOf(v) { return DATA.channels.find((c) => c.channelId === v.channelId) || {}; }
function firstName(name) { return String(name || "").split(/\s+/)[0]; }
function avatarHTML(ch, cls = "") {
  const initial = esc(firstName(ch.name).charAt(0) || "?");
  if (ch.avatar) return `<img class="avatar ${cls}" src="${esc(ch.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-initial="${initial}" data-wave="${esc(ch.wave || "")}">`;
  return `<span class="avatar avatar-initial ${cls}" style="background:${waveColor(ch.wave)}" aria-hidden="true">${initial}</span>`;
}
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img.classList || !img.classList.contains("avatar") || img.tagName !== "IMG") return;
  const span = document.createElement("span");
  span.className = img.className + " avatar-initial";
  span.style.background = waveColor(img.dataset.wave);
  span.setAttribute("aria-hidden", "true");
  span.textContent = img.dataset.initial || "?";
  img.replaceWith(span);
}, true);
function wavesInOrder() {
  const seen = [];
  for (const c of DATA.channels) if (c.wave && !seen.includes(c.wave)) seen.push(c.wave);
  return seen;
}
function waveChipsHTML(current, attr) {
  const chip = (value, label, dot) =>
    `<button type="button" class="chip${current === value ? " active" : ""}" ${attr}="${esc(value)}">${dot ? `<span class="wave-dot" style="background:${dot}"></span>` : ""}${esc(label)}</button>`;
  return chip("all", "すべて") + wavesInOrder().map((w) => chip(w, waveLabel(w), waveColor(w))).join("");
}
function renderHeader() {
  const liveTotal = DATA.videos.filter((v) => v.status === "live").length;
  const badge = $("#liveCount");
  badge.hidden = false;
  badge.textContent = `LIVE ${liveTotal}`;
  const navBadge = $("#navLiveBadge");
  navBadge.hidden = liveTotal === 0;
  navBadge.textContent = liveTotal;
  $("#tabLive").textContent = `ライブ中 (${liveTotal})`;
  $("#refreshBtn").hidden = state.page !== "live";
  if (state.page === "goods") {
    $("#updatedAt").textContent = GOODS_UPDATED_AT ? `${fmtMDHM(GOODS_UPDATED_AT)} 更新` : "";
  } else {
    const failed = DATA.failedChannels && DATA.failedChannels.length;
    $("#updatedAt").textContent = DATA.updatedAt
      ? `${failed ? "一部取得できませんでした・" : ""}${fmtUpdated(DATA.updatedAt)}に更新` : "";
  }
}

/* ---------- ライブ ---------- */
function renderMemberStrip() {
const liveIds = new Set(DATA.videos.filter((v) => v.status === "live").map((v) => v.channelId));
$("#memberStrip").innerHTML = DATA.channels.map((c) => {
const live = liveIds.has(c.channelId);
const label = c.wave === "Official"? "公式": firstName(c.name);
return `<div class="member-item${state.memberChannel === c.channelId? " selected": ""}">
<button type="button" class="member-avatar-btn${live? " live": ""}" data-member-channel="${esc(c.channelId)}" aria-label="${esc(c.name)}で絞り込み">
${avatarHTML(c, "avatar-lg")}
${live? `<span class="member-live-badge">LIVE</span>`: ""}
</button>
<button type="button" class="member-oshi${oshi.has(c.channelId)? " on": ""}" data-oshi="${esc(c.channelId)}" aria-label="${esc(c.name)}を推し登録">${oshi.has(c.channelId)? "♥": "♡"}</button>
<span class="member-name">${esc(label)}</span>
</div>`;
}).join("");
}
function songKinds(v) {
const t = v.title || "";
const cover = /cover|歌ってみた/i.test(t);
const original = /original song|オリジナル曲|music video|official mv|\bmv\b|new song|debut song/i.test(t);
if (cover || original) return { cover, original};
return v.isCover? { cover: true, original: false}: { cover: false, original: false};
}
function videoCard(v) {
const ch = channelOf(v);
let badges = "", overlayLeft = "", overlayRight = "", sub = "";
if (v.status === "live") {
badges += `<span class="badge badge-live">LIVE</span>`;
if (v.actualStart) overlayLeft = elapsedText(v.actualStart);
if (v.viewers!= null) overlayRight = `${fmtCount(v.viewers)}人が視聴中`;
sub = v.actualStart? `${fmtHM(v.actualStart)} 開始`: "";
} else if (v.status === "upcoming") {
badges += `<span class="badge badge-upcoming">待機枠</span>`;
if (v.viewers!= null && v.viewers > 0) overlayRight = `${fmtCount(v.viewers)}人が待機中`;
sub = scheduledText(v.scheduledStart);
} else {
const kinds = songKinds(v);
if (kinds.cover) badges += `<span class="badge badge-cover">カバー</span>`;
if (kinds.original) badges += `<span class="badge badge-original">新曲</span>`;
if (v.isCollab) badges += `<span class="badge badge-collab">コラボ</span>`;
if (v.isShort) badges += `<span class="badge badge-short">ショート</span>`;
if (v.duration) overlayRight = v.duration;
if (v.status === "ended") {
const rel = relativePast(v.publishedAt || v.actualStart);
sub = rel === "たった今"? "たった今終了": rel? `${rel}に終了`: "";
} else {
sub = relativePast(v.publishedAt);
}
}
const collabChips = (v.collabWith && v.collabWith.length)
? `<div class="collab-chips">${v.collabWith.map((n) => `<span class="collab-chip">${esc(n)}</span>`).join("")}</div>`: "";
return `<a class="video-card${v.status === "live"? " live": ""}" href="https://www.youtube.com/watch?v=${esc(v.videoId)}" target="_blank" rel="noopener">
<div class="thumb">
<img src="${esc(v.thumbnail)}" alt="" loading="lazy">
${badges? `<span class="thumb-badges">${badges}</span>`: ""}
${overlayLeft? `<span class="thumb-overlay left">${esc(overlayLeft)}</span>`: ""}
${overlayRight? `<span class="thumb-overlay right">${esc(overlayRight)}</span>`: ""}
</div>
<div class="video-meta">
<p class="video-title">${esc(v.title)}</p>
<div class="video-channel">${avatarHTML(ch)}<span class="video-channel-name">${esc(v.channelName || ch.name || "")}</span>${ch.wave? `<span class="video-wave">${esc(waveLabel(ch.wave))}</span>`: ""}</div>
${sub? `<div class="video-sub">${esc(sub)}</div>`: ""}
${collabChips}
</div>
</a>`;
}
function filteredVideos() {
const q = state.liveQuery.trim().toLowerCase();
const list = DATA.videos.filter((v) => {
if (!state.showShorts && v.isShort) return false;
if (state.tab === "live" && v.status!== "live") return false;
if (state.tab === "new" && (v.status === "live" || v.status === "upcoming")) return false;
if (state.tab === "cover" &&!v.isCover) return false;
if (state.tab === "collab" &&!v.isCollab) return false;
if (state.wave!== "all" && channelOf(v).wave!== state.wave) return false;
if (state.memberChannel && v.channelId!== state.memberChannel) return false;
if (state.oshiOnly &&!oshi.has(v.channelId)) return false;
if (q &&!(v.channelName || "").toLowerCase().includes(q)) return false;
return true;
});
const rank = { live: 0, upcoming: 1, ended: 2, video: 2};
list.sort((a, b) => {
if (rank[a.status]!== rank[b.status]) return rank[a.status] - rank[b.status];
const oa = oshi.has(a.channelId)? 0: 1, ob = oshi.has(b.channelId)? 0: 1;
if (oa!== ob) return oa - ob;
const ta = new Date(a.scheduledStart || a.actualStart || a.publishedAt || 0);
const tb = new Date(b.scheduledStart || b.actualStart || b.publishedAt || 0);
return a.status === "upcoming"? ta - tb: tb - ta;
});
return list;
}
function moreButtonHTML(remaining, id) {
return remaining > 0
? `<button type="button" class="more-btn" id="${id}">もっと見る（残り${remaining}件）</button>`: "";
}
function renderLive() {
renderHeader();
$("#waveChips").innerHTML = waveChipsHTML(state.wave, "data-wave");
renderMemberStrip();
const failed = DATA.failedChannels? DATA.failedChannels.length: 0;
const note = $("#failedNote");
note.hidden = failed === 0;
note.textContent = failed? `${failed}チャンネルは前回の情報を表示中`: "";
$("#liveFooter").textContent =
`チャンネルIDリスト（${DATA.channels.length}件）を保持して、10分ごとに配信・動画・ショートを取得して保存してるよ。取得はYouTubeのWeb版API（非公式）なので、たまに失敗することがあるよ。`;

const list = filteredVideos();
let html = "";
if (state.tab === "all") {
const live = list.filter((v) => v.status === "live");
const upcoming = list.filter((v) => v.status === "upcoming");
const rest = list.filter((v) => v.status!== "live" && v.status!== "upcoming");
html += `<h2 class="section-title"><span class="section-dot"></span>今ライブ中 <span class="section-count">${live.length}人</span></h2>`;
html += live.length? live.map(videoCard).join("")
: `<p class="empty">いま配信中のメンバーはいないよ。待機枠をチェックしてね</p>`;
if (upcoming.length) html += `<h2 class="section-title">まもなく／予定</h2>` + upcoming.map(videoCard).join("");
if (rest.length) {
html += `<h2 class="section-title">新着</h2>` + rest.slice(0, state.liveShown).map(videoCard).join("");
html += moreButtonHTML(rest.length - state.liveShown, "liveMoreBtn");
}
} else if (state.tab === "live") {
html += `<h2 class="section-title"><span class="section-dot"></span>今ライブ中 <span class="section-count">${list.length}人</span></h2>`;
html += list.length? list.map(videoCard).join("")
: `<p class="empty">いま配信中のメンバーはいないよ。待機枠をチェックしてね</p>`;
} else {
const heading = state.tab === "cover"? "カバー・新曲": state.tab === "collab"? "コラボ": "新着";
html += `<h2 class="section-title">${heading}</h2>`;
html += list.length? list.slice(0, state.liveShown).map(videoCard).join("")
: `<p class="empty">条件に合う動画がないよ</p>`;
html += moreButtonHTML(list.length - state.liveShown, "liveMoreBtn");
}
$("#liveList").innerHTML = html;
const more = $("#liveMoreBtn");
if (more) more.addEventListener("click", () => { state.liveShown += PAGE_SIZE; renderLive();});
}
function resetLivePaging() { state.liveShown = PAGE_SIZE;}

/* ---------- グッズ ---------- */
const STATUS_LABEL = { onsale: "販売中", upcoming: "販売予定", soldout: "在庫なし" };
function priceText(g) {
  if (g.priceMinJPY != null && g.priceMaxJPY != null && g.priceMaxJPY > g.priceMinJPY)
    return `¥${fmtCount(g.priceMinJPY)}〜¥${fmtCount(g.priceMaxJPY)}`;
  if (g.priceJPY != null) return `¥${fmtCount(g.priceJPY)}`;
  return "価格未定／要確認";
}
function mdText(dateStr) {
  if (!dateStr) return "";
  const [, m, d] = dateStr.split("-").map(Number);
  return `${m}/${d}`;
}
function periodText(g) {
  if (!g.releaseDate) return "発売日未定／要確認";
  if (!g.deadline) return `${mdText(g.releaseDate)}〜終了未定`;
  return `${mdText(g.releaseDate)}〜${mdText(g.deadline)}`;
}
function goodsCard(g) {
  const memberChips = (g.members || []).slice(0, 3)
    .map((m) => `<span class="member-chip">${esc(m)}</span>`).join("")
    + ((g.members || []).length > 3 ? `<span class="member-chip">他${g.members.length - 3}人</span>` : "");
  let links = "";
  if (g.isCollab) {
    if (g.urlJP) links += `<a href="${esc(g.urlJP)}" target="_blank" rel="noopener">販売ページ</a>`;
    if (g.infoUrl) links += `<a class="sub" href="${esc(g.infoUrl)}" target="_blank" rel="noopener">情報源</a>`;
  } else {
    if (g.urlJP) links += `<a class="${state.store === "jp" ? "" : "sub"}" href="${esc(g.urlJP)}" target="_blank" rel="noopener">日本版で見る</a>`;
    if (g.urlGlobal) links += `<a class="${state.store === "global" ? "" : "sub"}" href="${esc(g.urlGlobal)}" target="_blank" rel="noopener">海外版で見る</a>`;
  }
  return `<div class="goods-card">
    <div class="goods-image">
      ${g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : `<span class="no-image"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.6H8a1.8 1.8 0 0 1-1.8-1.6L5 8Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>画像なし</span>`}
      <span class="goods-badge ${g.isCollab ? "collab" : "official"}">${g.isCollab ? "コラボ" : "公式"}</span>
    </div>
    <div class="goods-title">${esc(g.title)}</div>
    <div class="goods-price">${esc(priceText(g))}</div>
    ${g.seller ? `<div class="goods-sub">販売：${esc(g.seller)}</div>` : ""}
    <div class="goods-period">期間：${esc(periodText(g))}
      <span class="status ${esc(g.status)}">${STATUS_LABEL[g.status] || esc(g.status)}</span>
    </div>
    ${g.note ? `<div class="goods-note">${esc(g.note)}</div>` : ""}
    ${memberChips ? `<div class="member-chips">${memberChips}</div>` : ""}
    <div class="goods-links">${links}</div>
  </div>`;
}
function goodsQueryMatch(g, q) {
  return !q || (g.title + " " + (g.members || []).join(" ")).toLowerCase().includes(q);
}
function filteredGoods() {
  const q = state.goodsQuery.trim().toLowerCase();
  return GOODS.filter((g) => {
    if (state.gfilter === "official" && g.isCollab) return false;
    if (state.gfilter === "collab" && !g.isCollab) return false;
    return goodsQueryMatch(g, q);
  });
}
function renderGoodsChrome() {
  const official = GOODS.filter((g) => !g.isCollab).length;
  const collab = GOODS.length - official;
  $("#goodsSummary").textContent =
    `公式${official}件＋コラボ${collab}件${GOODS_UPDATED_AT ? `・${fmtMDHM(GOODS_UPDATED_AT)} 更新` : ""}`;
  $("#storeJP").classList.toggle("active", state.store === "jp");
  $("#storeGlobal").classList.toggle("active", state.store === "global");
  $("#storeNote").textContent = state.store === "global"
    ? "公式グッズは海外版ストア（英語）へ・価格は円表示"
    : "公式グッズは日本のオフィシャルストアへ";
  document.querySelectorAll("#goodsChips .chip").forEach((c) => {
    const f = c.dataset.gfilter;
    const n = f === "all" ? GOODS.length : f === "official" ? official : collab;
    c.textContent = `${f === "all" ? "すべて" : f === "official" ? "公式" : "コラボ"} (${n})`;
    c.classList.toggle("active", state.gfilter === f);
  });
  $("#goodsSearchRow").hidden = state.gtab === "calendar";
  $("#goodsChips").hidden = state.gtab !== "new";
  $("#goodsSearch").placeholder = state.gtab === "member" ? "メンバー名で検索" : "グッズ名・メンバー名で検索";
  $("#goodsFooter").innerHTML =
    `公式グッズは日本版・海外版どちらのストアでも見られるよ。価格は円表示で、海外版では表示通貨が変わる場合があるよ。在庫や販売期間は各販売ページで確認してね。`
    + (GOODS_UPDATED_AT ? `<br>最終更新: ${fmtUpdated(GOODS_UPDATED_AT)}（日本時間）。約20時間以上経つと自動で最新化するよ。` : "");
}
function renderGoods() {
  renderGoodsChrome();
  const list = filteredGoods();
  $("#goodsNewTitle").innerHTML = `しんちゃく <span class="section-count">${list.length}件</span>`;
  $("#goodsList").innerHTML = list.length
    ? list.slice(0, state.goodsShown).map(goodsCard).join("")
    : `<p class="empty goods-empty">条件に合うグッズがないよ</p>`;
  $("#goodsMore").innerHTML = moreButtonHTML(list.length - state.goodsShown, "goodsMoreBtn");
  const more = $("#goodsMoreBtn");
  if (more) more.addEventListener("click", () => { state.goodsShown += GOODS_PAGE_SIZE; renderGoods(); });
}

/* ---------- 発売日カレンダー ---------- */
function goodsEvents() {
  const events = [];
  for (const g of GOODS) {
    if (g.releaseDate) events.push({ date: g.releaseDate, kind: "release", g });
    if (g.deadline) events.push({ date: g.deadline, kind: "deadline", g });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function eventRow(e) {
  const d = new Date(e.date + "T00:00:00");
  const dow = "日月火水木金土"[d.getDay()];
  return `<div class="cal-item">
    <div class="cal-item-date"><span class="cal-md">${d.getMonth() + 1}/${d.getDate()}</span>
      <span class="cal-yd">${d.getFullYear()}年・${dow}曜</span>
      <span class="cal-pill ${e.kind}">${e.kind === "release" ? "発売／販売開始" : "予約締切／販売終了"}</span></div>
    <div class="cal-item-title">${esc(e.g.title)}</div>
    <div class="cal-item-sub">${e.g.isCollab ? "コラボ" : "公式"}${e.g.seller ? `・販売：${esc(e.g.seller)}` : ""}・${esc(priceText(e.g))}</div>
  </div>`;
}
function renderCalendar() {
  renderGoodsChrome();
  const now = new Date();
  if (!state.calCursor) state.calCursor = new Date(now.getFullYear(), now.getMonth(), 1);
  if (!state.calSelected) state.calSelected = dateKey(now);
  const cur = state.calCursor;
  $("#calTitle").textContent = `${cur.getFullYear()}年${cur.getMonth() + 1}月`;
  $("#calThisMonth").hidden =
    cur.getFullYear() === now.getFullYear() && cur.getMonth() === now.getMonth();
  const events = goodsEvents();
  const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - first.getDay());
  let html = ["日","月","火","水","木","金","土"].map((d) => `<div class="cal-cell dow">${d}</div>`).join("");
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const key = dateKey(d);
    const hasRelease = events.some((e) => e.date === key && e.kind === "release");
    const hasDeadline = events.some((e) => e.date === key && e.kind === "deadline");
    html += `<button type="button" data-cal-date="${key}" class="cal-cell${d.getMonth() !== cur.getMonth() ? " other" : ""}${key === dateKey(now) ? " today" : ""}${key === state.calSelected ? " selected" : ""}">
      <span class="cal-day">${d.getDate()}</span>
      <span class="cal-dots">${hasRelease ? `<span class="legend-release">●</span>` : ""}${hasDeadline ? `<span class="legend-deadline">●</span>` : ""}</span>
    </button>`;
  }
  $("#calGrid").innerHTML = html;
  const sel = new Date(state.calSelected + "T00:00:00");
  const dayEvents = events.filter((e) => e.date === state.calSelected);
  $("#calDayTitle").textContent =
    `${sel.getFullYear()}年${sel.getMonth() + 1}月${sel.getDate()}日の予定 ${dayEvents.length}件`;
  $("#calDayList").innerHTML = dayEvents.length
    ? dayEvents.map(eventRow).join("")
    : `<p class="empty">この日の発売・締切はないよ</p>`;
  const upcoming = events.filter((e) => e.date >= dateKey(now));
  $("#calUpcomingTitle").textContent = `これからの発売・締切 ${upcoming.length}件`;
  $("#calUpcoming").innerHTML = upcoming.map(eventRow).join("");
}

/* ---------- ひとべつ ---------- */
function memberGoods(name) {
  return GOODS.filter((g) => (g.members || []).some((m) => m.toLowerCase() === name.toLowerCase()));
}
function renderMembers() {
  renderGoodsChrome();
  $("#memberWaveChips").innerHTML = waveChipsHTML(state.memberWave, "data-mwave");
  const q = state.goodsQuery.trim().toLowerCase();
  const members = DATA.channels.filter((c) => c.wave !== "Official"
    && (state.memberWave === "all" || c.wave === state.memberWave)
    && (!q || c.name.toLowerCase().includes(q)));
  $("#memberPickTitle").innerHTML = `メンバーを選んでね <span class="section-count">${members.length}人</span>`;
  $("#memberList").innerHTML = members.map((c) =>
    `<button type="button" class="member-card${state.member === c.name ? " active" : ""}" data-member="${esc(c.name)}">
      ${avatarHTML(c, "avatar-lg")}
      <span class="member-card-name">${esc(c.name)}</span>
      <span class="member-card-sub">${esc(c.wave)}・グッズ${memberGoods(c.name).length}件</span>
    </button>`).join("");
  const area = $("#memberGoodsArea");
  if (!state.member) {
    area.innerHTML = `<p class="empty">推しを選ぶと、その人のグッズだけ表示されるよ</p>`;
    return;
  }
  const list = memberGoods(state.member);
  area.innerHTML = `<h3 class="section-title">${esc(state.member)}のグッズ ${list.length}件</h3>`
    + (list.length ? `<div class="goods-grid">${list.map(goodsCard).join("")}</div>`
      : `<p class="empty">このメンバーのグッズはまだ登録されていないよ</p>`);
}
function renderGoodsPage() {
  if (state.gtab === "calendar") renderCalendar();
  else if (state.gtab === "member") renderMembers();
  else renderGoods();
}

/* ---------- 画面切り替え・イベント ---------- */
function showPage(page) {
  state.page = page;
  $("#page-live").hidden = page !== "live";
  $("#page-goods").hidden = page !== "goods";
  $("#navLive").classList.toggle("active", page === "live");
  $("#navGoods").classList.toggle("active", page === "goods");
  history.replaceState(null, "", page === "goods" ? "#goods" : location.pathname + location.search);
  renderHeader();
  window.scrollTo({ top: 0 });
}
$("#navLive").addEventListener("click", () => showPage("live"));
$("#navGoods").addEventListener("click", () => showPage("goods"));
$("#liveTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]"); if (!b) return;
  state.tab = b.dataset.tab; resetLivePaging();
  document.querySelectorAll("#liveTabs .tab").forEach((t) => t.classList.toggle("active", t === b));
  renderLive();
});
$("#waveChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-wave]"); if (!b) return;
  state.wave = b.dataset.wave; resetLivePaging(); renderLive();
});
$("#memberWaveChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mwave]"); if (!b) return;
  state.memberWave = b.dataset.mwave; renderMembers();
});
$("#memberStrip").addEventListener("click", (e) => {
  const oshiBtn = e.target.closest("[data-oshi]");
  if (oshiBtn) {
    const id = oshiBtn.dataset.oshi;
    oshi.has(id) ? oshi.delete(id) : oshi.add(id);
    localStorage.setItem("oshi", JSON.stringify([...oshi]));
    renderLive();
    return;
  }
  const b = e.target.closest("[data-member-channel]"); if (!b) return;
  const id = b.dataset.memberChannel;
  state.memberChannel = state.memberChannel === id ? null : id;
  resetLivePaging(); renderLive();
});
$("#liveSearch").addEventListener("input", (e) => {
  state.liveQuery = e.target.value; resetLivePaging(); renderLive();
});
$("#goodsSearch").addEventListener("input", (e) => {
  state.goodsQuery = e.target.value; state.goodsShown = GOODS_PAGE_SIZE; renderGoodsPage();
});
$("#oshiOnlyBtn").addEventListener("click", (e) => {
  state.oshiOnly = !state.oshiOnly;
  e.currentTarget.classList.toggle("active", state.oshiOnly);
  e.currentTarget.setAttribute("aria-pressed", state.oshiOnly);
  e.currentTarget.textContent = state.oshiOnly ? "♥ 推しのみ" : "♡ 推しのみ";
  resetLivePaging(); renderLive();
});
$("#shortsBtn").addEventListener("click", (e) => {
  state.showShorts = !state.showShorts;
  e.currentTarget.classList.toggle("active", state.showShorts);
  e.currentTarget.setAttribute("aria-pressed", state.showShorts);
  resetLivePaging(); renderLive();
});
$("#goodsTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gtab]"); if (!b) return;
  state.gtab = b.dataset.gtab;
  document.querySelectorAll("#goodsTabs .tab").forEach((t) => t.classList.toggle("active", t === b));
  $("#goodsNew").hidden = state.gtab !== "new";
  $("#goodsCalendar").hidden = state.gtab !== "calendar";
  $("#goodsMember").hidden = state.gtab !== "member";
  renderGoodsPage();
});
$("#goodsChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gfilter]"); if (!b) return;
  state.gfilter = b.dataset.gfilter; state.goodsShown = GOODS_PAGE_SIZE; renderGoods();
});
function setStore(store) {
  state.store = store;
  localStorage.setItem("store", store);
  renderGoodsPage();
}
$("#storeJP").addEventListener("click", () => setStore("jp"));
$("#storeGlobal").addEventListener("click", () => setStore("global"));
$("#calPrev").addEventListener("click", () => {
  state.calCursor.setMonth(state.calCursor.getMonth() - 1); renderCalendar();
});
$("#calNext").addEventListener("click", () => {
  state.calCursor.setMonth(state.calCursor.getMonth() + 1); renderCalendar();
});
$("#calThisMonth").addEventListener("click", () => {
  const now = new Date();
  state.calCursor = new Date(now.getFullYear(), now.getMonth(), 1);
  renderCalendar();
});
$("#calGrid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cal-date]"); if (!b) return;
  state.calSelected = b.dataset.calDate;
  renderCalendar();
});
$("#memberList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-member]"); if (!b) return;
  state.member = state.member === b.dataset.member ? null : b.dataset.member;
  renderMembers();
});
$("#refreshBtn").addEventListener("click", () => load());
$("#goodsRefreshBtn").addEventListener("click", () => load());

async function load() {
  try {
    const bust = `?t=${Date.now()}`;
    // Cloudflare Pages版は、10分ごとに更新されるGitHub Pages側のデータを直接読む
    // （Cloudflare側を毎回再ビルドすると無料枠500回/月を数日で使い切るため）
    const base = (location.hostname.endsWith(".pages.dev") || location.hostname.endsWith(".workers.dev"))
      ? "https://ayane1688-spec.github.io/-en/"
      : "";
    const [d, g, meta] = await Promise.all([
      fetch(base + "data.json" + bust).then((r) => r.json()),
      fetch(base + "goods.json" + bust).then((r) => r.json()).catch(() => []),
      fetch(base + "goods-meta.json" + bust).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    DATA = d;
    GOODS = Array.isArray(g) ? g : (g.goods || []);
    GOODS_UPDATED_AT = (meta && meta.updatedAt) || (!Array.isArray(g) && g.updatedAt) || null;
    renderLive();
    renderGoodsPage();
    renderHeader();
  } catch (err) {
    $("#updatedAt").textContent = "読み込みに失敗しちゃった🥲";
  }
}
if (location.hash === "#goods") showPage("goods");
load();
setInterval(() => load(), 5 * 60 * 1000);
