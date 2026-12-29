// Торговая стратегия -> PDF (A4). Страницы рисуются на canvas по одной (память телефона не переполняется),
// в PDF кладутся картинками; оглавление и ссылки в тексте нажимаются. Внешних библиотек нет.
//   buildStrategyPdf({ title, md, theme, date, image(url) -> Blob|null, onStep(i, n) }) -> { blob, pages }
import * as NB from "./notion.js";
import { inline } from "./strategy.js";
import { buildPdf, FONT, W, PAGE_H, logo, roundRect } from "./export.js";
import { t as tr } from "./i18n.js";

const M = 84, TOP = 84, BOTTOM = PAGE_H - 110;
const MONO = 'Consolas, Menlo, "Courier New", monospace';
const THEMES = {
  dark: { bg: "#0c0c0f", panel: "#1a1e26", line: "#2f3542", text: "#e9ebef", muted: "#8f98a8", accent: "#4adaa3", code: "#f07178" },
  light: { bg: "#ffffff", panel: "#f1f4f6", line: "#d5dbe2", text: "#14171c", muted: "#5f6b7a", accent: "#0b8059", code: "#c0392b" },
};

const loadImg = (blob) => new Promise((res) => {
  const url = URL.createObjectURL(blob), img = new Image();
  const done = (v) => { setTimeout(() => URL.revokeObjectURL(url), 1000); res(v); };
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = url;
});

const plain = (s) => { const t = document.createElement("template"); t.innerHTML = inline(s || ""); return t.content.textContent; };

export async function buildStrategyPdf({ title, md, theme = "dark", date = new Date(), image, onStep }) {
  const C = THEMES[theme] || THEMES.dark;
  const ctx = document.createElement("canvas").getContext("2d"); // только измерения
  const blocks = NB.parse(md);
  const icon = await logo();

  // картинки: заранее нужны только размеры, сами файлы раскодируются при отрисовке своей страницы
  const pics = new Map();
  const urls = [];
  (function walk(list) { for (const b of list) { if (b.type === "image" && b.url && !urls.includes(b.url)) urls.push(b.url); if (b.children) walk(b.children); } })(blocks);
  for (let i = 0; i < urls.length; i++) {
    onStep?.(i, urls.length, "img");
    const blob = await Promise.resolve(image(urls[i])).catch((e) => { if (e?.name === "AuthError" || e?.auth) throw e; return null; });
    const img = blob && await loadImg(blob);
    if (img?.naturalWidth) pics.set(urls[i], { blob, w: img.naturalWidth, h: img.naturalHeight });
  }

  const pages = [];
  let page, y, L = M, R = W - M;
  const boxes = []; // открытые рамки (подсказка, сворачиваемый блок): на новой странице продолжаются
  const segment = (b) => { const s = { y, h: 0 }; b.seg = s; page.bg.push((c) => b.paint(c, s.y, s.h)); };
  function newPage() {
    boxes.forEach((b) => { b.seg.h = Math.max(0, y - b.seg.y); });
    page = { bg: [], fg: [], links: [] };
    pages.push(page);
    y = TOP;
    boxes.forEach(segment);
  }
  const need = (h) => { if (y + h > BOTTOM && y > TOP + 1) newPage(); };
  const openBox = (paint) => { const b = { paint }; segment(b); boxes.push(b); return b; };
  const closeBox = (b) => { b.seg.h = y - b.seg.y; boxes.splice(boxes.indexOf(b), 1); };
  newPage();

  // ---------- текст с разметкой ----------
  function tokens(text, o) {
    const root = document.createElement("template");
    root.innerHTML = inline(text);
    const out = [];
    const walk = (n, st) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) {
          const font = st.code ? `400 ${Math.round(o.size * 0.92)}px ${MONO}` : `${st.i ? "italic " : ""}${st.b ? 700 : o.weight || 400} ${o.size}px ${FONT}`;
          const color = st.url ? C.accent : st.code ? C.code : o.color || C.text;
          for (const t of c.nodeValue.split(/(\s+)/)) if (t) out.push({ t: /^\s+$/.test(t) ? " " : t, font, color, url: st.url });
        } else if (c.nodeType === 1) {
          const g = c.tagName;
          walk(c, { ...st, b: st.b || g === "B", i: st.i || g === "I", code: st.code || g === "CODE", url: g === "A" ? c.getAttribute("href") : st.url });
        }
      }
    };
    walk(root.content, {});
    return out;
  }
  function lines(text, o, maxW) {
    const res = [];
    let cur = [], w = 0;
    const flush = () => { while (cur.length && cur[cur.length - 1].t === " ") cur.pop(); if (cur.length) res.push(cur); cur = []; w = 0; };
    for (const k of tokens(text, o)) {
      ctx.font = k.font;
      let part = k.t, pw = ctx.measureText(part).width;
      if (part === " " && !cur.length) continue;
      if (w + pw > maxW && part !== " ") {
        if (cur.length) flush();
        while (pw > maxW && part.length > 1) { // слово длиннее строки (ссылка) — режем
          let n = part.length;
          while (n > 1 && ctx.measureText(part.slice(0, n)).width > maxW) n--;
          res.push([{ ...k, t: part.slice(0, n), w: ctx.measureText(part.slice(0, n)).width }]);
          part = part.slice(n); pw = ctx.measureText(part).width;
        }
      }
      cur.push({ ...k, t: part, w: pw }); w += pw;
    }
    flush();
    return res;
  }
  // o: { size, weight, color, lh, keep — сколько места оставить под текстом, first(yy) — значок у первой строки }
  function text(s, o, x = L, right = R) {
    const lh = Math.round(o.size * (o.lh || 1.5));
    const ls = lines(s, o, right - x);
    if (!ls.length && o.first) ls.push([]);
    if (o.keep) need(ls.length * lh + o.keep);
    ls.forEach((ln, i) => {
      need(lh);
      const yy = y, p = page;
      if (!i) o.first?.(yy, lh);
      const base = yy + Math.round((lh + o.size * 0.7) / 2);
      p.fg.push((c) => { let xx = x; c.textAlign = "left"; c.textBaseline = "alphabetic"; for (const k of ln) { c.font = k.font; c.fillStyle = k.color; c.fillText(k.t, xx, base); xx += k.w; } });
      let xx = x;
      for (const k of ln) { if (k.url) p.links.push({ x: xx, y: yy, w: k.w, h: lh, url: k.url }); xx += k.w; }
      y += lh;
    });
  }
  const put = (yy, lh, s, x, o) => page.fg.push((c) => {
    c.font = `${o.weight || 400} ${o.size}px ${FONT}`; c.fillStyle = o.color || C.text; c.textAlign = o.align || "left"; c.textBaseline = "alphabetic";
    c.fillText(s, x, yy + Math.round((lh + o.size * 0.7) / 2));
  });
  const line = (c, x, yy, w, h, col) => { c.fillStyle = col; c.fillRect(x, yy, w, h); };

  // ---------- блоки ----------
  const H = { h1: { size: 40, weight: 700, lh: 1.25, before: 44, after: 12 }, h2: { size: 31, weight: 700, lh: 1.3, before: 32, after: 8 }, h3: { size: 26, weight: 700, lh: 1.35, before: 24, after: 6 } };
  const picSize = (b) => {
    const p = pics.get(b.url);
    if (!p) return null;
    const k = Math.min((R - L) / p.w, 820 / p.h, 1.7);
    return { ...p, dw: Math.round(p.w * k), dh: Math.round(p.h * k) };
  };
  // сколько места держать под заголовком, чтобы он не остался один внизу листа
  const keepAfter = (list, i) => {
    const n = list[i + 1];
    if (!n) return 0;
    if (n.type === "image") return (picSize(n)?.dh || 40) * 0.66 + 70;
    if (H[n.type]) return Math.min(1100, 90 + keepAfter(list, i + 1));
    return 90;
  };
  const toc = [];

  function draw(list) {
    const cnt = [];
    list.forEach((b, i) => {
      const prev = list[i - 1], next = list[i + 1], ind = b.indent || 0;
      let n = 0;
      if (b.type === "num") { cnt.length = ind + 1; cnt[ind] = (cnt[ind] || 0) + 1; n = cnt[ind]; }
      else if (b.type === "bullet" || b.type === "todo") { cnt.length = ind + 1; cnt[ind] = 0; }
      else cnt.length = 0;

      if (H[b.type]) {
        if (!b.text?.trim()) return;
        const h = H[b.type];
        if (y > TOP + 1 && i) y += h.before;
        const entry = list === blocks ? toc.find((x) => x.b === b) : null;
        text(b.text, { ...h, keep: keepAfter(list, i), first: () => { if (entry) entry.page = pages.length; } });
        y += h.after;
      } else if (b.type === "p") {
        if (!b.text?.trim()) return;
        if (prev?.type === "image") { // подпись картинки
          const x0 = L;
          const bar = openBox((c, yy, hh) => line(c, x0, yy, 4, hh, C.line));
          text(b.text, { size: 20, color: C.muted, lh: 1.45 }, L + 18);
          closeBox(bar);
          y += 26;
        } else { text(b.text, { size: 24 }); y += 10; }
      } else if (["bullet", "num", "todo"].includes(b.type)) {
        if (!b.text?.trim()) return;
        const x0 = L + ind * 34, tx = x0 + (b.type === "todo" ? 42 : b.type === "num" ? 44 : 30);
        text(b.text, {
          size: 24, color: b.checked ? C.muted : C.text,
          first: (yy, lh) => {
            if (b.type === "bullet") put(yy, lh, ["•", "◦", "▪"][ind % 3], x0 + 4, { size: 26, color: C.accent });
            else if (b.type === "num") put(yy, lh, `${n}.`, x0 + 34, { size: 24, color: C.accent, weight: 600, align: "right" });
            else page.fg.push((c) => {
              const s = 24, bx = x0 + 2, by = yy + (lh - s) / 2;
              c.lineWidth = 2.5; c.strokeStyle = b.checked ? C.accent : C.muted; roundRect(c, bx, by, s, s, 5); c.stroke();
              if (b.checked) { c.lineCap = "round"; c.beginPath(); c.moveTo(bx + 6, by + 13); c.lineTo(bx + 10.5, by + 17.5); c.lineTo(bx + 18, by + 7.5); c.stroke(); }
            });
          },
        }, tx);
        y += 6;
        if (!["bullet", "num", "todo"].includes(next?.type)) y += 8;
      } else if (b.type === "divider") {
        if (y <= TOP + 1 || !next) return;
        y += 22; need(30);
        if (y <= TOP + 1) return;
        { const yy = y, x0 = L, w = R - L; page.fg.push((c) => line(c, x0, yy, w, 2, C.line)); }
        y += 10;
      } else if (b.type === "image") {
        const p = picSize(b);
        if (!p) {
          const u = String(b.url || "").replace(/^img:/, "");
          text("🖼 " + (/^https?:/.test(u) ? `[${tr("картинка по ссылке")}](${u})` : tr("картинка не загружена")), { size: 20, color: C.muted });
          y += 10; return;
        }
        y += 12;
        // чуть не влезает — уменьшить (не сильнее чем до 65%), иначе с новой страницы
        const tail = next?.type === "p" ? 50 : 8, k = (BOTTOM - y - tail) / p.dh;
        if (k < 1 && k >= 0.65) { p.dw = Math.floor(p.dw * k); p.dh = Math.floor(p.dh * k); }
        need(p.dh + tail);
        const yy = y, x0 = L;
        page.fg.push(async (c) => {
          const img = await loadImg(p.blob);
          if (!img) return;
          c.save(); roundRect(c, x0, yy, p.dw, p.dh, 10); c.clip(); c.drawImage(img, x0, yy, p.dw, p.dh); c.restore();
          c.strokeStyle = C.line; c.lineWidth = 1.5; roundRect(c, x0, yy, p.dw, p.dh, 10); c.stroke();
        });
        y += p.dh + 14;
      } else if (b.type === "callout") {
        y += 12; need(90);
        const x0 = L, w = R - L, saveL = L, saveR = R;
        const box = openBox((c, yy, hh) => { if (hh < 4) return; c.fillStyle = C.panel; roundRect(c, x0, yy, w, hh, Math.min(14, hh / 2)); c.fill(); });
        y += 16;
        put(y, 36, b.icon || "💡", x0 + 18, { size: 28 });
        L += 68; R -= 22;
        draw(b.children || []);
        L = saveL; R = saveR;
        y += 10;
        closeBox(box);
        y += 18;
      } else if (b.type === "toggle" || b.type === "page") {
        const pg = b.type === "page";
        y += pg ? 30 : 10;
        text((pg ? "📄 " : "▾ ") + (b.text || (pg ? tr("Без названия") : "…")), { size: pg ? 31 : 25, weight: 700, color: C.accent, lh: 1.35, keep: 100 });
        y += 6;
        const x0 = L, saveL = L;
        const box = openBox((c, yy, hh) => line(c, x0 + 4, yy, 3, hh, C.line));
        L += 30;
        draw(b.children || []);
        L = saveL;
        closeBox(box);
        y += 14;
      }
    });
  }

  // ---------- шапка первой страницы и содержание ----------
  if (icon) page.fg.push((c) => c.drawImage(icon, M, TOP, 88, 88));
  put(TOP + 4, 40, "Trader'sBook", M + 110, { size: 28, weight: 700 });
  put(TOP + 44, 36, date.toLocaleDateString(tr("ru-RU"), { day: "numeric", month: "long", year: "numeric" }), M + 110, { size: 21, color: C.muted });
  y += 88 + 34;
  text(title.replace(/([\\*`_[\]])/g, "\\$1"), { size: 56, weight: 800, lh: 1.15 });
  y += 16;
  blocks.forEach((b) => { if (/^h[12]$/.test(b.type) && b.text?.trim()) toc.push({ b, page: 0, sub: b.type === "h2" }); });
  if (toc.length > 2) {
    y += 6;
    text(tr("Содержание"), { size: 21, color: C.muted, weight: 700 });
    y += 4;
    for (const e of toc) {
      need(40);
      const dx = e.sub ? 28 : 0, o = { size: e.sub ? 21 : 23, weight: e.sub ? 400 : 700, color: e.sub ? C.muted : C.text };
      let s = plain(e.b.text);
      ctx.font = `${o.weight} ${o.size}px ${FONT}`;
      while (ctx.measureText(s).width > R - L - 80 - dx && s.length > 4) s = s.slice(0, -2) + "…";
      const yy = y, w = R - L;
      put(yy, 40, s, L + dx, o);
      page.fg.push((c) => { c.font = `400 23px ${FONT}`; c.fillStyle = C.muted; c.textAlign = "right"; c.textBaseline = "alphabetic"; c.fillText(String(e.page), R, yy + 28); });
      page.bg.push((c) => line(c, M, yy + 39, w, 1, C.line));
      page.links.push({ x: L, y: yy, w, h: 40, entry: e });
      y += 40;
    }
    y += 34;
  } else y += 20;
  draw(blocks);

  // ---------- отрисовка по одной странице ----------
  const out = [];
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = PAGE_H;
  const c = canvas.getContext("2d");
  for (let i = 0; i < pages.length; i++) {
    onStep?.(i, pages.length, "page");
    c.fillStyle = C.bg; c.fillRect(0, 0, W, PAGE_H);
    for (const f of pages[i].bg) f(c);
    for (const f of pages[i].fg) await f(c);
    line(c, M, PAGE_H - 78, W - M * 2, 1, C.line);
    c.font = `400 18px ${FONT}`; c.fillStyle = C.muted; c.textBaseline = "alphabetic";
    c.textAlign = "left"; c.fillText("Trader'sBook · seagaraaa.github.io/tradersbook", M, PAGE_H - 46);
    c.textAlign = "right"; c.fillText(`${i + 1} / ${pages.length}`, W - M, PAGE_H - 46);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    out.push({
      bytes: new Uint8Array(await blob.arrayBuffer()), w: W, h: PAGE_H,
      links: pages[i].links.map((l) => ({ ...l, page: l.entry ? l.entry.page - 1 : undefined })),
    });
  }
  canvas.width = canvas.height = 0;
  return { blob: new Blob([buildPdf(out)], { type: "application/pdf" }), pages: out.length };
}
