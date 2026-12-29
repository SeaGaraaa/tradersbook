// Экономический календарь (Forex Factory + факт TradingView). Данные — calendar.json рядом с приложением: его каждые
// 10 минут обновляет GitHub Actions (scripts/ff_calendar.py). Здесь: загрузка, фильтр, «опасное окно» вокруг новостей.
import { lsGet, lsSet, msToSerial, serialToMs } from "./util.js";

export const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF", "CNY", "All"];
export const IMPACTS = ["High", "Medium", "Low", "Holiday"];
export const RANGES = ["today", "tomorrow", "next", "week", "nextweek", "past"];

export const DEFAULT = { cur: CURRENCIES.slice(), impact: ["High", "Medium", "Low", "Holiday"], types: null, range: "week", q: "", assets: [], window: 15, notify: false };
export const METALS = ["XAU", "XAG"];
export const INDICES = ["US30", "NAS100", "SPX500", "GER40"];
const ALL_ASSETS = [...METALS, ...INDICES];
let F = { ...DEFAULT };
let DATA = { events: [], fetched: "" };
let loadedAt_ = 0;

export const filter = () => F;
export function setFilter(json) {
  try {
    const d = typeof json === "string" ? JSON.parse(json || "null") : json;
    if (d && typeof d === "object") {
      const { metals, ...rest } = d; // v84 хранила только «Металлы»
      F = { ...DEFAULT, ...(metals ? { assets: ["metals"] } : {}), ...rest };
      const OLD = { metals: ["XAU", "XAG"], usidx: ["US30", "NAS100", "SPX500"], ger40: ["GER40"] }; // группы из v85
      F.assets = [...new Set((F.assets || []).flatMap((a) => OLD[a] || [a]))].filter((a) => ALL_ASSETS.includes(a));
    }
  } catch { /* испорченный фильтр — по умолчанию */ }
  lsSet("tj.news", JSON.stringify(F));
  return F;
}
setFilter(lsGet("tj.news")); // до загрузки таблицы — последний фильтр с этого устройства

export const data = () => DATA;
const MULT = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
export function num(s) {
  const t = String(s || "").replace(/[%,\s]/g, "");
  const m = t.match(/^([^0-9.-]*)(-?[0-9]*\.?[0-9]+)([KMBT]?)/i);
  return m ? parseFloat(m[2]) * (MULT[m[3].toUpperCase()] || 1) : null;
}
export const loadedAt = () => loadedAt_;
export async function load(force = false) {
  if (!force && Date.now() - loadedAt_ < 4 * 60e3 && DATA.events.length) return DATA;
  const r = await fetch("calendar.json?t=" + Math.floor(Date.now() / 60e3), { cache: "no-store" });
  if (!r.ok) throw new Error("calendar.json: " + r.status);
  const d = await r.json();
  DATA = { ...d, events: (d.events || []).map((e) => ({ ...e, ms: Date.parse(e.t) })) };
  loadedAt_ = Date.now();
  return DATA;
}

// Валюты, которые двигают активы пользователя (для кнопки «Мои активы»).
const IDX = { GER40: "EUR", DAX40: "EUR", DE40: "EUR", EU50: "EUR", STOXX50: "EUR", FRA40: "EUR", UK100: "GBP", FTSE100: "GBP",
  US30: "USD", NAS100: "USD", US100: "USD", SPX500: "USD", US500: "USD", USTEC: "USD", US2000: "USD", JP225: "JPY", NIKKEI: "JPY",
  AUS200: "AUD", HK50: "CNY", CHINA50: "CNY", USOIL: "USD", UKOIL: "USD", WTI: "USD", BRENT: "USD", GOLD: "USD", SILVER: "USD" };
export function currenciesOf(pairs) {
  const set = new Set();
  for (const raw of pairs || []) {
    const p = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (IDX[p]) { set.add(IDX[p]); continue; }
    if (/USDT$|USDC$/.test(p)) set.add("USD"); // крипта к доллару
    const a = p.slice(0, 3), b = p.slice(3, 6);
    for (const c of [a, b]) if (CURRENCIES.includes(c)) set.add(c);
    if (/^X(AU|AG|PT|PD)/.test(p)) set.add("USD");
  }
  return [...set];
}

// Границы периода в локальном времени устройства.
function bounds(range, now = Date.now()) {
  const day = 864e5, t0 = serialToMs(Math.floor(msToSerial(now))); // полночь в поясе журнала
  if (range === "today") return [t0, t0 + day];
  if (range === "tomorrow") return [t0 + day, t0 + 2 * day];
  if (range === "next") return [now - 60 * 60e3, now + day]; // ближайшие 24 часа (и последний час)
  if (range === "past") return [now - 8 * 7 * day, now];
  if (range === "ahead") return [now, Infinity];
  if (range === "nextweek") { // следующая неделя с воскресенья, как на Forex Factory
    const today = Math.floor(msToSerial(now)), wd = new Date((today - 25569) * 864e5).getUTCDay();
    const s = serialToMs(today - wd + 7);
    return [s, s + 7 * day];
  }
  return [t0, t0 + 7 * day]; // «7 дней»: с начала сегодняшнего дня, прошедшие дни не показываются
}

// Новости для металлов (XAU, XAG): календарь Metals Mine (пометка mm) и новости США, кроме аукционов, нефти и зерна —
// неделя Metals Mine только текущая, а доллар двигает золото и серебро всегда.
const NOISE = /auction|usda|\bapi\b|\beia\b|crude|gasoline|distillate|cushing|heating oil|refinery|natural gas|baker hughes|mortgage/i;
export const isMetal = (e) => !!e.mm || (e.cur === "USD" && !NOISE.test(e.title));
// Индексы: отдельного календаря у Forex Factory нет — новости отбираются по стране.
// США (US30, NAS100, SPX500) — новости США; GER40 — Германия, еврозона (без отдельных данных других стран) и сильные новости США.
const isUsIdx = (e) => e.src !== "mm" && (e.cur === "All" || (e.cur === "USD" && !NOISE.test(e.title)));
const OTHER_EU = /^(french|italian|spanish|belgian|greek|portuguese|dutch|austrian|irish|finnish)\b/i;
const isGer = (e) => e.src !== "mm" && (e.cur === "All" || (e.cur === "USD" && e.impact === "High")
  || (e.cur === "EUR" && !OTHER_EU.test(e.title) && !NOISE.test(e.title)));
const ASSETS = { XAU: isMetal, XAG: isMetal, US30: isUsIdx, NAS100: isUsIdx, SPX500: isUsIdx, GER40: isGer };
const inAssets = (e, f) => f.assets.some((a) => ASSETS[a]?.(e));
// Валюты фильтра или, если выбраны активы, новости этих активов. События только из Metals Mine видны лишь в «Металлах».
const fits = (e, f) => (f.assets.length ? inAssets(e, f) : e.src !== "mm" && (e.cur === "All" || f.cur.includes(e.cur)));

// Фильтр ничего не нашёл: что ближайшее вне периода и сколько новостей за период с другим влиянием.
export function nearest(f = F, now = Date.now()) {
  const next = visible(DATA.events, { ...f, range: "ahead" }, now)[0] || null;
  const other = visible(DATA.events, { ...f, impact: IMPACTS }, now).length;
  return { next, other };
}

export function visible(events = DATA.events, f = F, now = Date.now()) {
  const [a, b] = bounds(f.range, now);
  const q = f.q.trim().toLowerCase();
  const types = f.types || TYPES; // null — все типы (и новые, если появятся)
  let list = events.filter((e) => fits(e, f) && f.impact.includes(e.impact) && types.includes(typeOf(e)) && e.ms >= a && e.ms < b && (!q || e.title.toLowerCase().includes(q)));
  if (f.range === "past") list = list.reverse();
  return list;
}

// Сильные новости по валютам фильтра: ближайшая и «опасное окно» (N минут до и после выхода).
export function danger(now = Date.now(), f = F) {
  const w = (Number(f.window) || 15) * 60e3;
  const high = DATA.events.filter((e) => e.impact === "High" && e.exact && ((e.src !== "mm" && f.cur.includes(e.cur)) || inAssets(e, f)));
  const active = high.filter((e) => now >= e.ms - w && now <= e.ms + w);
  const next = high.find((e) => e.ms > now) || null;
  return { active, next, window: w };
}

// «8 мин», «1 ч 12 мин», «3 дн» (en: 8 min, 1 h 12 min, 3 d)
export function fmtLeft(ms, en = false) {
  const m = Math.max(0, Math.round(Math.abs(ms) / 60e3));
  const [mn, hh, dd] = en ? ["min", "h", "d"] : ["мин", "ч", "дн"];
  if (m < 60) return `${m} ${mn}`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 48) return r ? `${h} ${hh} ${r} ${mn}` : `${h} ${hh}`;
  return `${Math.round(h / 24)} ${dd}`;
}

// Тип события (как фильтр «Event Types» на Forex Factory). В выгрузке его нет — определяем по названию.
export const TYPES = ["growth", "inflation", "employment", "cb", "bonds", "housing", "consumer", "business", "speeches", "misc"];
export const TYPE_RU = { growth: "Рост экономики", inflation: "Инфляция", employment: "Занятость", cb: "Центробанк", bonds: "Облигации",
  housing: "Жильё", consumer: "Опросы потребителей", business: "Опросы бизнеса", speeches: "Выступления", misc: "Прочее" };
const RULES = [
  ["misc", /crude oil|natural gas|\boil\b|api weekly|bank holiday|daylight saving|imf meetings/i],
  ["speeches", /speaks|speech|testif|remarks|testimony/i],
  ["bonds", /auction|bond|gilt|bund|\bjgb|t-note|treasury|bill\b/i],
  ["cb", /interest rate|rate statement|rate decision|monetary policy|policy rate|cash rate|bank rate|\bfomc|minutes|\b(fomc|ecb|boe|boj|rba|rbnz|snb|boc|fed) press conference|loan prime rate|refinancing|deposit facility|reserve requirement|\bmpc\b.*vote|official bank rate|overnight rate/i],
  ["housing", /\bhome|housing|house|building permit|construction|mortgage|\bn?hpi\b|\bpending|building approvals|starts/i],
  ["inflation", /\bcpi|\bi?ppi\b|\bppi|\brmpi|\bpce|inflation|price index|prices|\bhicp|\brpi\b|deflator/i],
  ["employment", /employment|unemployment|jobless|claimant|payroll|non-?farm|\badp|jolts|\bjob|earnings|wage|labou?r|hours worked/i],
  ["consumer", /consumer (confidence|sentiment|climate)|michigan|\bgfk|westpac consumer|nab consumer|consumer expectations/i],
  ["business", /\bpmi|\bism\b|\bzew|\bifo\b|sentiment|confidence|survey|outlook|tankan|business|empire state|philly fed|richmond|kc fed|nfib|manufacturing index|services index|economy watchers|\bcb leading|expectations/i],
  ["growth", /\bgdp|retail sales|industrial production|trade balance|current account|durable goods|factory orders|production|capacity|output|investment|spending|sales|activity|inventor|budget|export|import|credit|money supply|\bm[234]\b|lending|borrowing|leading index|tertiary|machinery orders|core orders/i],
];
export const typeOf = (e) => (e.type ||= (RULES.find(([, re]) => re.test(e.title))?.[0] || "misc"));
