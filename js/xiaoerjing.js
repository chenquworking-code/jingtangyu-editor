// 小儿经正字法：汉语拼音 → 阿拉伯字母
// 规则依据维基百科 Xiao'erjing 条目的声韵对照表；表中没有的音节返回 null，不猜写。

export const ZWNJ = "\u200c"; // 同一个词内，音节之间用零宽不连字符隔开

const INITIALS = {
  b: "ب", p: "پ", m: "م", f: "ف", d: "د", t: "ت", n: "ن", l: "ل",
  g: "ق", k: "ک", h: "خ", j: "ݣ", q: "ک", x: "ث",
  zh: "ج", ch: "چ", sh: "ش", r: "ژ", z: "ز", c: "ڞ", s: "س",
};

// 某些声母遇到特定韵母时换用另一个字母
const VARIANTS = {
  t: ["ط", ["ong", "uan", "ui", "un", "uo"]],
  h: ["ح", ["e", "ei", "en", "eng"]],
  s: ["ص", ["ua", "ui", "un", "uo"]],
  r: ["ر", ["eng", "un", "uo"]],
  z: ["ظ", ["ong", "ui", "un", "uo"]],
};

// 零声母音节整体书写
const WHOLE = {
  a: "اَ", ai: "اَیْ", an: "اً", ang: "اَنْ", ao: "اَوْ",
  e: "عَ", en: "عٍ", er: "عَر", o: "عِو", ou: "عِوْ",
  yi: "ءِ", yin: "ءٍ", yun: "ءٌ", ying: "یٍ", ya: "یَا", yan: "یًا", yang: "یَانْ",
  yao: "یَوْ", ye: "یَ", yong: "یٌ", you: "یُوْ", yu: "یُوِ", yue: "یُوَ", yuan: "یُوًا",
  wa: "وَا", wai: "وَیْ", wan: "وًا", wang: "وَانْ", wei: "وِ", wen: "وٌ",
  weng: "وٍْ", wo: "وَ", wu: "وُ", r: "ر",
};

const FINALS = {
  a: "َا", ai: "َیْ", an: "ًا", ang: "َانْ", ao: "َوْ", ou: "ِوْ", o: "ُوَ",
  ia: "ِیَا", ie: "ِیَ", iao: "ِیَوْ", iu: "ِیُوْ", ian: "ِیًا", in: "ٍ", iang: "ِیَانْ", iong: "ِیٌ",
  ua: "ُوَا", uo: "ُوَ", uai: "ُوَیْ", ui: "ُوِ", uan: "ُوًا", un: "ٌ", uang: "ُوَانْ",
  v: "ِیُوِ", ve: "ِیُوَ", van: "ِیُوًا", vn: "ٌ",
};

const isOneOf = (list, x) => list.split(" ").includes(x);

function finalFor(ini, fin) {
  switch (fin) {
    case "e":   return isOneOf("d g k t", ini) ? "ْ" : "َ";
    case "i":   return ini === "s" ? "ِْ" : "ِ";
    case "u":   return isOneOf("d r z", ini) ? "ُو" : "ُ"; // 不与后字连写的字母要补 و
    case "ei":  return isOneOf("b l m n p", ini) ? "ُوِ" : "ِ";
    case "en":  return isOneOf("b f m n p", ini) ? "ٌ" : "ٍ";
    case "eng": return ini === "r" ? "ٍ" : "ٍْ";
    case "ong": return isOneOf("s r", ini) ? "ٌ" : "ْو";
    case "ing":
      if (isOneOf("d t", ini)) return "ٍ";
      if (isOneOf("j q x", ini)) return "ٍْ";
      return "ِیٍٔ";
    default:    return FINALS[fin];
  }
}

/** 规范拼音：去声调、统一 ü/u:/v */
export function normalizePinyin(py) {
  return py.trim().toLowerCase()
    .replace(/u:|ü|[ǖǘǚǜ]/g, "v")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[1-5]$/, "");
}

/** 拆成 [声母, 韵母]；j q x 后的 u 还原为 ü */
export function splitPinyin(py) {
  const m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])([a-z]+)$/.exec(py);
  if (!m) return null;
  let [, ini, fin] = m;
  if (isOneOf("j q x", ini) && fin[0] === "u") fin = "v" + fin.slice(1);
  if (isOneOf("n l", ini) && fin === "ue") fin = "ve";
  return [ini, fin];
}

/** 单个音节 → 小儿经。repeat 为真时加叠音符 ّ，表示同字重叠（人人、天天） */
export function syllable(pinyin, { repeat = false } = {}) {
  const py = normalizePinyin(pinyin);
  if (WHOLE[py]) return WHOLE[py];
  const parts = splitPinyin(py);
  if (!parts) return null;
  const [ini, fin] = parts;
  const tail = finalFor(ini, fin);
  if (tail === undefined) return null;
  const v = VARIANTS[ini];
  const letter = v && v[1].includes(fin) ? v[0] : INITIALS[ini];
  return (letter + (repeat ? "ّ" : "") + tail).normalize("NFC");
}

const PUNCT = { "，": "،", "、": "،", ",": "،", "；": "؛", ";": "؛", "？": "؟", "?": "؟", "。": ".",
  "“": "«", "”": "»", "「": "«", "」": "»", "《": "«", "》": "»", "（": "(", "）": ")" };

const AR = "\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF";
export const ARABIC_RUN = new RegExp(`[${AR}]+(?:[ \\u200c\\u00a0]+[${AR}]+)*`, "g");
const HAN = /\p{Script=Han}/u;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 去掉编辑区里的手工注音标记：行[hang] → 行 */
export const stripReadings = (t) => t.replace(/(\p{Script=Han})\[[a-zA-ZüÜ:āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+[1-5]?\]/gu, "$1");

/** 分词：词库里的词不拆开，其余交给浏览器自带的中文分词 */
function cutWords(chars, knownRe) {
  if (knownRe) {
    const out = [], s = chars.join("");
    let pos = 0;
    for (const m of s.matchAll(knownRe)) {
      out.push(...cutWords([...s.slice(pos, m.index)]), [...m[0]].length);
      pos = m.index + m[0].length;
    }
    return [...out, ...cutWords([...s.slice(pos)])];
  }
  if (!chars.length) return [];
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    const seg = new Intl.Segmenter("zh", { granularity: "word" });
    return [...seg.segment(chars.join(""))].map((s) => [...s.segment].length);
  }
  return chars.map(() => 1);
}

/**
 * 整段转写。
 * @param {string} text
 * @param {object} o
 * @param {(s:string)=>string[]} o.toPinyin  汉字串 → 每字一个拼音（不带声调）
 * @param {Array}  o.lexicon                 词库；音译借词直接写阿/波原文，这是小儿经的惯例
 * @param {boolean} o.keepLoans
 * @returns {Array<Array<object>>} 按行分组的词元
 */
export function transcribe(text, { toPinyin, lexicon = [], keepLoans = true }) {
  const loans = new Map();
  if (keepLoans) for (const e of lexicon) if (e.type === "音译" && e.original) loans.set(e.jingtangyu, e);
  const alt = [...loans.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  const note = `(?:（[${AR} \\u200c\\u00a0]+）)?`;
  const loanRe = alt ? new RegExp(`(${alt})${note}`, "gu") : null;

  const known = lexicon.filter((e) => !loans.has(e.jingtangyu)).map((e) => e.jingtangyu).filter((w) => /^\p{Script=Han}{2,}$/u.test(w))
    .sort((a, b) => b.length - a.length).join("|");
  const ctx = { toPinyin, knownRe: known ? new RegExp(known, "g") : null };

  let base = 0;
  return text.split("\n").map((line) => {
    const out = [];
    let pos = 0;
    if (loanRe) {
      loanRe.lastIndex = 0;
      for (let m; (m = loanRe.exec(line)); ) {
        plain(line.slice(pos, m.index), base + pos, out, ctx);
        out.push({ type: "loan", han: m[1], xej: loans.get(m[1]).original });
        pos = m.index + m[0].length;
      }
    }
    plain(line.slice(pos), base + pos, out, ctx);
    base += line.length + 1;
    return out;
  });
}

function plain(str, offset, out, ctx) {
  // 意译词后面的原文夹注，如“心窍（دل）”，在小儿经里保留为括注
  const re = new RegExp(`((?:\\p{Script=Han}(?:\\[[^\\]\\s]+\\])?)+)|(（?[${AR}]+(?:[ \\u200c]+[${AR}]+)*）?)|([A-Za-z0-9.'’\\-]+)|(\\s+)|(.)`, "gu");
  for (const m of str.matchAll(re)) {
    if (m[1]) han(m[1], offset + m.index, out, ctx);
    else if (m[2]) out.push({ type: "arabic", xej: m[2].replace("（", "(").replace("）", ")") });
    else if (m[3]) out.push({ type: "latin", xej: m[3] });
    else if (m[4]) continue;
    else out.push({ type: "punct", han: m[5], xej: PUNCT[m[5]] ?? m[5] });
  }
}

function han(run, offset, out, { toPinyin, knownRe }) {
  const cells = [];
  for (const m of run.matchAll(/(\p{Script=Han})(?:\[([^\]\s]+)\])?/gu))
    cells.push({ han: m[1], forced: m[2] && normalizePinyin(m[2]), start: offset + m.index, end: offset + m.index + m[0].length });
  const chars = cells.map((c) => c.han);
  const auto = toPinyin(chars.join(""));
  let i = 0;
  for (const n of cutWords(chars, knownRe)) {
    const syl = [];
    for (let k = i; k < i + n; k++) {
      const c = cells[k];
      const py = c.forced || normalizePinyin(auto[k] || "");
      const prev = syl[syl.length - 1];
      // 叠字：第二个字并入前一个音节，用 ّ 表示。零声母音节没有可承载的辅音，照写两遍
      if (prev && !prev.repeated && prev.han === c.han && prev.pinyin === py && splitPinyin(py)) {
        const x = syllable(py, { repeat: true });
        if (x) { Object.assign(prev, { han: c.han + c.han, pinyin: `${py} ${py}`, xej: x, repeated: true }); continue; }
      }
      syl.push({ han: c.han, pinyin: py, xej: syllable(py), start: c.start, end: c.end, forced: !!c.forced });
    }
    i += n;
    out.push({ type: "word", syllables: syl });
  }
}

/** 词元 → 纯文本小儿经 */
export function toPlain(lines) {
  return lines.map((tokens) => {
    let s = "";
    for (const t of tokens) {
      const w = t.type === "word" ? t.syllables.map((x) => x.xej ?? `[${x.pinyin || x.han}]`).join(ZWNJ) : t.xej;
      const closing = t.type === "punct" && !/[«（(]/.test(t.xej);
      s += (s && !closing && !/[«（(]$/.test(s) ? " " : "") + w;
    }
    return s;
  }).join("\n");
}
