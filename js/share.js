// Поделиться стратегией: PDF-файл и ссылка.
// Ссылка: копия стратегии (текст и картинки) — отдельная Google-таблица в Drive пользователя с доступом
// «все, у кого есть ссылка, — чтение». Журнал и остальные данные туда не попадают.
// Открывается без входа: <сайт>/?s=<id>. «Скопировать к себе» — после входа, картинки копируются в Drive читателя.
import * as api from "./api.js";
import * as auth from "./auth.js";
import * as St from "./strategy.js";
import * as NB from "./notion.js";
import { buildStrategyPdf } from "./stpdf.js";
import { download } from "./export.js";
import { t as tr } from "./i18n.js";
import { esc, driveId, tvImage, lsGet, lsSet, lsDel } from "./util.js";

const PENDING = "tj.stcopy"; // какую стратегию скопировать после входа
const isTheme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const defTitle = () => tr("Торговая стратегия");
const cleanTitle = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 80);
const fileName = (title) => `${title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "strategy"}.pdf`;
export const shareUrl = (id) => `${auth.redirectUri()}?s=${id}`;
const isAuth = (e) => e instanceof api.AuthError;

// ---------- картинки ----------
async function ownImage(url) {
  const id = driveId(url);
  if (id) return fetch(await api.driveBlobUrl(id)).then((r) => r.blob());
  if (!/^https?:/.test(url)) return null;
  const r = await fetch(tvImage(url) || url);
  return r.ok ? r.blob() : null;
}

const MAX_BYTES = 800 * 1024; // одна строка листа Images
async function shrink(blob) {
  if (/^image\/(png|jpeg|webp)$/.test(blob.type) && blob.size < 250 * 1024) return blob;
  const bmp = await createImageBitmap(blob);
  let k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), out = null;
  for (let q = 0.86; ; q -= 0.12) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(bmp, 0, 0, c.width, c.height);
    out = await new Promise((r) => c.toBlob(r, "image/jpeg", Math.max(0.5, q)));
    if (out.size <= MAX_BYTES) break;
    k *= 0.8;
  }
  bmp.close?.();
  return out;
}

const toB64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

// Стратегия -> { data (base64 JSON), images: [[имя, тип, base64]] }; ссылки на личные файлы Drive в копию не попадают
async function pack(md, title, onStep) {
  const blocks = NB.parse(md);
  const list = [];
  (function walk(bs) { for (const b of bs) { if (b.type === "image") list.push(b); if (b.children) walk(b.children); } })(blocks);
  const done = new Map(), images = [];
  let lost = 0;
  for (let i = 0; i < list.length; i++) {
    const b = list[i], src = String(b.url || "");
    onStep?.(i + 1, list.length);
    if (!driveId(src)) { b.url = /^https?:/.test(src) ? tvImage(src) || src : ""; if (!b.url) lost++; continue; }
    if (!done.has(src)) {
      let name = "";
      try {
        const small = await shrink(await ownImage(src));
        name = `p${images.length + 1}`;
        images.push([name, small.type, toB64(new Uint8Array(await small.arrayBuffer()))]);
      } catch (e) { if (isAuth(e)) throw e; name = ""; lost++; }
      done.set(src, name);
    }
    b.url = done.get(src) ? "img:" + done.get(src) : "";
  }
  const json = JSON.stringify({ v: 1, title, at: Date.now(), md: NB.serialize(blocks) });
  return { data: toB64(new TextEncoder().encode(json)), images, lost };
}

// ---------- чтение по ссылке (без входа) ----------
function csv(text) {
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { rows[rows.length - 1].push(cell); cell = ""; }
    else if (c === "\n") { rows[rows.length - 1].push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}
async function readCsv(id, gid) {
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`, { credentials: "omit", cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return csv(await r.text());
}
export const validId = (id) => /^[\w-]{20,80}$/.test(id || "");
async function readText(id) {
  const rows = await readCsv(id, api.SHARE_TEXT);
  const d = JSON.parse(new TextDecoder().decode(fromB64(rows.slice(1).map((r) => r[0] || "").join(""))));
  if (d?.v !== 1 || typeof d.md !== "string") throw new Error("format");
  return { title: cleanTitle(d.title) || defTitle(), md: d.md, at: Number(d.at) || 0 };
}
async function readImages(id) {
  const out = new Map();
  for (const [name, type, ...parts] of await readCsv(id, api.SHARE_IMAGES)) {
    if (!name || !/^image\/(png|jpeg|webp)$/.test(type || "")) continue;
    try { out.set(name, new Blob([fromB64(parts.join(""))], { type })); } catch { /* битая картинка */ }
  }
  return out;
}

// ---------- окно «Поделиться» ----------
// ctx: { md(), toast(text, bad), fail(e) }
export function openShare(ctx) {
  document.querySelector(".sh-ov")?.remove();
  const el = document.createElement("div");
  el.className = "sh-ov";
  document.body.append(el);
  document.body.classList.add("modal-open");
  const s = {
    title: cleanTitle(lsGet("tj.shtitle")), theme: isTheme(), pdf: null, pdfBusy: "",
    link: undefined, linkBusy: auth.hasDrive() ? tr("Проверяю…") : "", // link: undefined — ещё не знаем, null — ссылки нет
  };
  const title = () => cleanTitle(s.title) || defTitle();
  const close = () => { el.remove(); document.body.classList.remove("modal-open"); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  const fail = (e) => { if (isAuth(e)) close(); ctx.fail(e); };
  const canFile = () => { try { return !!navigator.canShare?.({ files: [new File([s.pdf.blob], fileName(title()), { type: "application/pdf" })] }); } catch { return false; } };

  const pdfHtml = () => {
    if (s.pdfBusy) return `<div class="sh-busy"><i></i>${esc(s.pdfBusy)}</div>`;
    if (!s.pdf) return `<button type="button" class="btn primary" data-sh="pdf">${tr("Сделать PDF")}</button>`;
    const mb = (s.pdf.blob.size / 1048576).toFixed(1);
    return `<div class="sh-ok">✓ ${tr("PDF готов: страниц {n}, {m} МБ", { n: s.pdf.pages, m: mb })}</div>
      <div class="sh-btns"><button type="button" class="btn primary" data-sh="save">${tr("Скачать")}</button>
      ${canFile() ? `<button type="button" class="btn" data-sh="send">${tr("Отправить")}</button>` : ""}</div>`;
  };
  const linkHtml = () => {
    if (!auth.hasDrive()) return `<div class="hint">${tr("Нет доступа к Google Drive — при входе отметь доступ к файлам")}</div>`;
    if (s.linkBusy) return `<div class="sh-busy"><i></i>${esc(s.linkBusy)}</div>`;
    if (!s.link) return `<div class="hint">${tr("Стратегию увидит любой, у кого есть ссылка, вход не нужен. Журнал и сделки не видны. Google может показать имя владельца файла.")}</div>
      <button type="button" class="btn primary" data-sh="mk">${tr("Создать ссылку")}</button>`;
    return `<input type="text" readonly class="sh-url" value="${esc(shareUrl(s.link.id))}" aria-label="${tr("Ссылка")}">
      <div class="sh-btns"><button type="button" class="btn primary" data-sh="copy">${tr("Скопировать")}</button>
        ${navigator.share ? `<button type="button" class="btn" data-sh="sendurl">${tr("Отправить")}</button>` : ""}
        <a class="btn" href="${esc(shareUrl(s.link.id))}" target="_blank" rel="noopener">${tr("Открыть")}</a></div>
      <div class="hint">${tr("По ссылке видна версия от {d}. Новые правки попадут туда после «Обновить ссылку».", { d: esc(new Date(s.link.at).toLocaleString()) })}</div>
      <div class="sh-btns"><button type="button" class="btn sm" data-sh="mk">${tr("Обновить ссылку")}</button>
        <button type="button" class="btn sm danger" data-sh="off">${tr("Закрыть доступ")}</button></div>`;
  };
  const paint = (k) => { const n = el.querySelector(`[data-shbox=${k}]`); if (n) n.innerHTML = k === "pdf" ? pdfHtml() : linkHtml(); };
  const paintTheme = () => el.querySelectorAll("[data-shtheme]").forEach((b) => b.classList.toggle("on", b.dataset.shtheme === s.theme));

  el.innerHTML = `<div class="sh-card" role="dialog" aria-modal="true" aria-label="${tr("Поделиться стратегией")}">
    <div class="sh-head"><h2>${tr("Поделиться стратегией")}</h2><button type="button" class="chip-x" data-sh="x" aria-label="${tr("Закрыть")}">×</button></div>
    <div class="sh-group"><label class="sh-l" for="shTitle">${tr("Название")}</label>
      <input type="text" id="shTitle" maxlength="80" placeholder="${esc(defTitle())}" value="${esc(s.title)}"></div>
    <div class="sh-group"><div class="sh-l">${tr("PDF-файл")}</div>
      <div class="nw-pills"><button type="button" data-shtheme="dark">${tr("Тёмный")}</button><button type="button" data-shtheme="light">${tr("Светлый, для печати")}</button></div>
      <div class="sh-box" data-shbox="pdf"></div></div>
    <div class="sh-group"><div class="sh-l">${tr("Ссылка")}</div><div class="sh-box" data-shbox="link"></div></div>
  </div>`;
  paint("pdf"); paint("link"); paintTheme();
  if (auth.hasDrive()) {
    api.shareFind().then((r) => { s.link = r; }).catch(fail).finally(() => { s.linkBusy = ""; paint("link"); });
  }

  el.addEventListener("input", (e) => {
    if (e.target.id !== "shTitle") return;
    s.title = e.target.value; lsSet("tj.shtitle", cleanTitle(s.title));
    if (s.pdf) { s.pdf = null; paint("pdf"); } // название напечатано внутри PDF
  });

  const act = {
    x: close,
    async pdf() {
      const theme = s.theme;
      s.pdfBusy = tr("Собираю PDF…"); paint("pdf");
      try {
        const r = await buildStrategyPdf({
          title: title(), md: ctx.md(), theme, image: ownImage,
          onStep: (i, n, k) => { s.pdfBusy = k === "img" ? tr("Картинки: {i} из {n}", { i: i + 1, n }) : tr("Страницы: {i} из {n}", { i: i + 1, n }); paint("pdf"); },
        });
        s.pdf = r;
      } catch (e) { fail(e); }
      s.pdfBusy = ""; paint("pdf");
    },
    save() { download(s.pdf.blob, fileName(title())); },
    async send() {
      try { await navigator.share({ files: [new File([s.pdf.blob], fileName(title()), { type: "application/pdf" })], title: title() }); }
      catch (e) { if (e.name !== "AbortError") ctx.toast(tr("Не удалось отправить — скачай файл"), true); }
    },
    async mk() {
      s.linkBusy = tr("Готовлю копию…"); paint("link");
      const step = (m) => { s.linkBusy = m; paint("link"); };
      try {
        const upd = !!s.link;
        const p = await pack(ctx.md(), title(), (i, n) => step(tr("Картинки: {i} из {n}", { i, n })));
        step(tr("Сохраняю в Google Drive…"));
        s.link = await api.sharePublish(s.link?.id, title(), p.data, p.images);
        ctx.toast((upd ? tr("Ссылка обновлена") : tr("Ссылка готова")) + (p.lost ? " · " + tr("картинок не вошло: {n}", { n: p.lost }) : ""), !!p.lost);
      } catch (e) {
        if (isAuth(e)) fail(e);
        else ctx.toast(tr("Ссылка не создана: {e}", { e: e.message || e }), true);
      }
      s.linkBusy = ""; paint("link");
    },
    async copy() {
      const inp = el.querySelector(".sh-url");
      try { await navigator.clipboard.writeText(inp.value); } catch { inp.select(); document.execCommand("copy"); }
      ctx.toast(tr("Ссылка скопирована"));
    },
    sendurl() { navigator.share({ title: title(), url: shareUrl(s.link.id) }).catch(() => {}); },
    async off() {
      if (!confirm(tr("Закрыть доступ? Ссылка перестанет открываться у всех."))) return;
      s.linkBusy = tr("Закрываю доступ…"); paint("link");
      try { await api.shareClose(s.link.id); s.link = null; ctx.toast(tr("Доступ закрыт")); }
      catch (e) { if (isAuth(e)) fail(e); else ctx.toast(tr("Доступ не закрыт: {e}", { e: e.message || e }), true); }
      s.linkBusy = ""; paint("link");
    },
  };
  let down = null;
  el.addEventListener("pointerdown", (e) => { down = e.target; });
  el.addEventListener("click", (e) => {
    if (e.target === el && down === el) return close();
    const th = e.target.closest("[data-shtheme]");
    if (th) { if (!s.pdfBusy && th.dataset.shtheme !== s.theme) { s.theme = th.dataset.shtheme; s.pdf = null; paintTheme(); paint("pdf"); } return; }
    const b = e.target.closest("[data-sh]");
    if (b) act[b.dataset.sh]?.();
  });
}

// ---------- страница по ссылке ----------
export async function showShared(id, toast) {
  const root = document.createElement("div");
  root.className = "shared";
  document.body.append(root);
  const home = auth.redirectUri();
  const frame = (body, acts = "") => {
    root.innerHTML = `<header class="shared-top"><a class="brand" href="${esc(home)}"><span class="logo sm"></span><span>Trader'sBook</span></a><span class="grow"></span>${acts}</header>${body}`;
  };
  const note = (h, p) => frame(`<div class="shared-note"><h1>${h}</h1><p class="muted">${p}</p><a class="btn" href="${esc(home)}">${tr("Открыть Trader'sBook")}</a></div>`);
  if (!validId(id)) return note(tr("Ссылка не открылась"), tr("Адрес неполный — попроси прислать ссылку ещё раз."));
  frame(`<div class="shared-note"><div class="sh-busy"><i></i>${tr("Открываю стратегию…")}</div></div>`);
  let d;
  try { d = await readText(id); }
  catch { return note(tr("Ссылка не открылась"), tr("Владелец закрыл доступ, или нет интернета.")); }

  document.title = `${d.title} — Trader'sBook`;
  const r = St.render(d.md);
  frame(`<main class="shared-main"><div class="nb-page locked">
      <header class="nb-head"><h1 class="nb-title">${esc(d.title)}</h1>
        <div class="nb-sub">${tr("Стратегия другого пользователя · версия от {d}", { d: esc(new Date(d.at).toLocaleDateString()) })}</div></header>
      <div class="nb-layout"><div class="nb-main"><article class="st-body nb-read">${r.html}</article></div>
        <nav class="nb-toc">${r.toc.length > 1 ? `<div class="nb-toc-t">${tr("Содержание")}</div>` + r.toc.map((t) => `<a href="#" data-to="${t.id}">${esc(t.title.replace(/[*`]/g, ""))}</a>`).join("") : ""}</nav>
      </div></div></main>`,
  `<button type="button" class="btn sm" data-sv="pdf">PDF</button><button type="button" class="btn sm primary" data-sv="copy">${tr("Скопировать к себе")}</button>`);

  const imgs = r.missing.length ? readImages(id) : Promise.resolve(new Map());
  imgs.then((map) => root.querySelectorAll("[data-missing]").forEach((n) => {
    const b = map.get(n.dataset.missing);
    if (!b) return;
    const u = URL.createObjectURL(b);
    n.replaceWith(Object.assign(document.createElement("img"), { className: "st-img", src: u, alt: "" }));
  })).catch(() => toast(tr("Картинки не загрузились — обнови страницу"), true));

  root.addEventListener("click", async (e) => {
    const to = e.target.closest("[data-to]");
    if (to) { e.preventDefault(); document.getElementById(to.dataset.to)?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    const im = e.target.closest("img.st-img");
    if (im) {
      const v = document.getElementById("viewer");
      v.innerHTML = `<div class="vw-img"><img src="${esc(im.src)}" alt=""></div>`;
      v.hidden = false; v.onclick = () => { v.hidden = true; };
      return;
    }
    const b = e.target.closest("[data-sv]");
    if (!b) return;
    if (b.dataset.sv === "copy") {
      lsSet(PENDING, JSON.stringify({ id, t: Date.now() }));
      if (auth.token()) location.assign(home); else auth.login();
      return;
    }
    b.disabled = true; b.textContent = "…";
    try {
      const map = await imgs;
      const pdf = await buildStrategyPdf({
        title: d.title, md: d.md, theme: isTheme(), date: new Date(d.at),
        image: (u) => (u.startsWith("img:") ? map.get(u.slice(4)) || null : ownImage(u)),
      });
      download(pdf.blob, fileName(d.title));
    } catch (err) { toast(tr("Не удалось выгрузить: {e}", { e: err.message || err }), true); }
    b.disabled = false; b.textContent = "PDF";
  });
}

// ---------- «Скопировать к себе» — после входа ----------
export function pendingCopy() {
  try { const p = JSON.parse(lsGet(PENDING) || "null"); if (p && validId(p.id) && Date.now() - p.t < 36e5) return p.id; } catch { /* битая запись */ }
  lsDel(PENDING);
  return null;
}
export const dropPending = () => lsDel(PENDING);

// Возвращает новый текст стратегии: пустая — заменяется, иначе чужая стратегия становится отдельной страницей в конце.
export async function copyShared(id, own) {
  const d = await readText(id);
  let md = NB.serialize(NB.parse(d.md)); // заодно закрывает незакрытые блоки
  const names = St.render(md).missing;
  if (names.length) {
    const map = await readImages(id);
    for (const n of names) {
      const b = map.get(n);
      if (!b) continue;
      const ext = b.type.split("/")[1].replace("jpeg", "jpg");
      md = St.replaceImage(md, n, await api.uploadImage(new File([b], `${n}.${ext}`, { type: b.type }), `strategy_shared_${n}.${ext}`));
    }
  }
  return String(own || "").trim() ? `${own.trimEnd()}\n\n:::page ${d.title}\n${md.trim()}\n:::\n` : md;
}
