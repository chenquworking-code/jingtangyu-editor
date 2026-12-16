// 词库读写：JSON / CSV 解析、校验、合并
import { syllable, ZWNJ } from "./xiaoerjing.js";

export const COLUMNS = ["modern", "jingtangyu", "original", "translit", "origin", "type", "category", "xiaoerjing", "vocalized", "aka", "pos", "mode", "sense", "common", "module", "note"];

export function parseCsv(text) {
  const rows = [[]];
  let cell = "", quoted = false;
  const s = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((x) => x.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function toCsv(entries) {
  const q = (v) => { const s = Array.isArray(v) ? v.join("、") : String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [COLUMNS.join(","), ...entries.map((e) => COLUMNS.map((k) => q(e[k])).join(","))].join("\n") + "\n";
}

const words = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[、，,;；|/]/) : []).map((x) => String(x).trim()).filter(Boolean);

const bare = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[ \u200c]/g, "").replace(/ك/g, "ک").replace(/[يى]/g, "ی");

/** 补全并校验一条词条；缺“经堂语”一栏则返回 null */
export function tidy(raw, toPinyin) {
  if (!raw || typeof raw !== "object") return null;
  // 也接受短字段名：jty / ar / tr / orig / cat / xej
  raw = { jingtangyu: raw.jty, original: raw.ar, translit: raw.tr, origin: raw.orig, category: raw.cat, ...raw };
  if (raw.xej && !raw.vocalized && raw.ar && bare(raw.xej) === bare(raw.ar)) raw.vocalized = raw.xej;
  const str = (k) => (typeof raw[k] === "string" ? raw[k].trim() : "");
  const jingtangyu = str("jingtangyu");
  if (!jingtangyu) return null;
  const original = str("original");
  let xiaoerjing = str("xiaoerjing");
  if (!xiaoerjing && toPinyin && /^\p{Script=Han}+$/u.test(jingtangyu)) {
    const x = toPinyin(jingtangyu).map((p) => syllable(p));
    if (!x.includes(null)) xiaoerjing = x.join(ZWNJ);
  }
  const origin = { Persian: "波斯语", Arabic: "阿拉伯语", Chinese: "汉语" }[str("origin")] ?? str("origin");
  return {
    id: str("id") || "my-" + jingtangyu, modern: words(raw.modern), jingtangyu,
    original: original || null, translit: str("translit"), origin: origin || (original ? "阿拉伯语" : "汉语"),
    type: ["音译", "意译", "汉语词"].includes(str("type")) ? str("type") : original ? "音译" : "汉语词",
    category: str("category") || "我的词条", xiaoerjing, pos: str("pos") || "名",
    mode: ["auto", "context", "optional", "manual"].includes(str("mode")) ? str("mode") : "auto",
    ...(["本义", "喻义"].includes(str("sense")) ? { sense: str("sense") } : {}),
    ...(words(raw.common).length ? { common: words(raw.common) } : {}),
    ...(str("module") ? { module: str("module") } : {}),
    ...(words(raw.aka).length ? { aka: words(raw.aka) } : {}),
    ...(str("vocalized") ? { vocalized: str("vocalized") } : {}),
    ...(raw.alt?.jingtangyu ? { alt: Object.fromEntries(Object.entries(raw.alt).map(([k, v]) => [k, String(v ?? "")])) } : {}),
    ...(str("ref") ? { ref: str("ref") } : {}),
    note: str("note"), source: Array.isArray(raw.source) ? raw.source.map(String) : [],
  };
}

/** 后面的来源覆盖前面的同名词条 */
export function merge(...lists) {
  const map = new Map();
  for (const l of lists) for (const e of l) map.set(e.jingtangyu, e);
  return [...map.values()];
}
