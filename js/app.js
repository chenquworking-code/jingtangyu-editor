import { JingtangyuEngine, RULES } from "./grammar.js";
import { transcribe, toPlain, syllable, normalizePinyin, stripReadings, ARABIC_RUN, ZWNJ } from "./xiaoerjing.js";
import { parseCsv, toCsv, tidy, merge } from "./lexicon.js";

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n && k !== "lang" && k !== "dir" ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter((x) => x != null));
  return n;
};
const ar = (text, cls = "") => el("bdi", { className: ("ar " + cls).trim(), lang: "fa", dir: "rtl" }, text);

const SAMPLES = [
  "至赞归于胡大（خدا）！他使七曜（سبعهٔ سیاره）在九重天上各循其道，又把伊什格（عشق）的火种安顿在世人的心窍（دل）里头。",
  "真主让七颗行星运转，用爱情点亮心灵。国王陷入了痛苦，因为他失去了恋人。\n星期六，国王来到黑色宫殿，旅行者正在讲故事。如果你被欲望迷惑，就看不见真理的道路。",
  "巴赫拉姆国王在猎场遇见画家摩尼，看到画卷，爱上了狄拉拉姆。她弹起竖琴，国王举起酒杯，渐渐沉醉。\n星期五，花拉子模来的旅行者在白色宫殿里讲故事，国王才觉醒，明白了真理。",
  "朋友们，礼拜不可荒废。所有的信徒都祈求饶恕，直到遇见导师才明白了真理。",
];

// ---------- 存储 ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("jty." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("jty." + k, JSON.stringify(v)); } catch { /* 隐私模式下存不了，不影响使用 */ } },
};
const state = Object.assign(
  { theme: "paper", mode: "annotated", view: "text", rules: RULES.filter((r) => r.on).map((r) => r.id), groups: [], autoContext: true, sense: "本义", prefer: "sourced" },
  store.get("settings", {}));
const saveSettings = () => store.set("settings", state);

let builtin = [], mine = [], lexicon = [], engine = new JingtangyuEngine([]);
let category = "全部", history = null, sample = 0;
const editor = $("#editor"), out = $("#out");
const toPinyin = (s) => window.pinyinPro.pinyin(s, { toneType: "none", type: "array", v: true });

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2600);
}

// ---------- 词库 ----------
async function loadLexicon() {
  if (window.__JTY__) return window.__JTY__.lexicon;
  const res = await fetch("data/lexicon.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(res.status);
  const base = await res.json();
  let extra = [];
  try {
    const r = await fetch("data/custom.csv", { cache: "no-cache" });
    if (r.ok) extra = parseCsv(await r.text()).map((x) => tidy(x, toPinyin)).filter(Boolean);
  } catch { /* 没有 custom.csv 也能用 */ }
  return merge(base, extra);
}
function refreshLexicon() {
  engine.setLexicon(merge(builtin, mine), state.prefer);
  lexicon = engine.lexicon;
  renderCats(); renderChips(); renderRules(); render();
}
const CORE = "《七星》150 词", LIST = "600 词表";
function renderCats() {
  const cats = ["全部", CORE, LIST, ...new Set(lexicon.map((e) => e.category))];
  if (!cats.includes(category)) category = "全部";
  $("#cats").replaceChildren(...cats.map((c) => el("button", {
    type: "button", textContent: c, "aria-pressed": String(c === category),
    onclick: () => { category = c; renderCats(); renderChips(); },
  })));
}
function renderChips() {
  const q = $("#search").value.trim().toLowerCase();
  const fold = (s) => s.normalize("NFD").replace(/[̀-ͯʿʾ]/g, "").toLowerCase();
  const hits = lexicon.filter((e) => (q || category === "全部" || (category === CORE ? e.module : category === LIST ? e.ref : e.category === category)) &&
    (!q || [e.jingtangyu, e.original ?? "", fold(e.translit), e.alt?.jingtangyu ?? "", ...e.modern, ...(e.aka ?? [])].some((x) => x.includes(q))));
  const own = new Set(mine.map((e) => e.jingtangyu));
  $("#found").textContent = `${hits.length} 条。点词条插入草稿。虚线框的词条还没有查到文献出处，引用前请核对。`;
  $("#chips").replaceChildren(...hits.map((e) => {
    const about = [[...e.modern, ...(e.aka ?? [])].join("、"), e.alt ? "又作" + e.alt.jingtangyu : "", [e.origin, e.translit].filter(Boolean).join(" "), e.note,
      e.source.length ? "出处：" + e.source.join("；") : "待核"].filter(Boolean).join("\n");
    const b = el("button", { type: "button", className: "chip" + (e.source.length || own.has(e.jingtangyu) ? "" : " draft"), title: about,
      onclick: () => insert(e) }, e.jingtangyu, e.original ? ar(e.original) : null);
    b.addEventListener("pointerdown", (ev) => ev.preventDefault()); // 点词条时不抢编辑区的焦点
    if (!own.has(e.jingtangyu)) return b;
    return el("span", { className: "group" }, b, el("button", { type: "button", className: "del", textContent: "删", "aria-label": `删除词条 ${e.jingtangyu}`,
      onclick: () => { mine = mine.filter((x) => x.jingtangyu !== e.jingtangyu); store.set("mine", mine); refreshLexicon(); toast(`已删除“${e.jingtangyu}”`); } }));
  }));
  if (!hits.length) $("#chips").append(el("p", { className: "hint" }, "没有这个词。可以点“加词条”自己补上。"));
}
function insert(e) {
  const script = state.mode === "clean" ? "" : state.mode === "xiaoerjing" ? e.xiaoerjing : state.mode === "vocalized" ? e.vocalized || e.original : e.original;
  const text = e.jingtangyu + (script ? `（${script}）` : "");
  editor.setRangeText(text, editor.selectionStart, editor.selectionEnd, "end");
  changed();
  const gloss = [e.modern[0] ?? e.aka?.[0], e.alt ? "又作" + e.alt.jingtangyu : "", [e.origin, e.translit].filter(Boolean).join(" "), e.note].filter(Boolean).join("；");
  toast(`已插入“${e.jingtangyu}”${gloss ? "：" + gloss : ""}`);
}

// ---------- 规则开关 ----------
function renderRules() {
  const toggle = (list, id, on) => { const s = new Set(state[list]); on ? s.add(id) : s.delete(id); state[list] = [...s]; saveSettings(); };
  const row = (list, id, name, note) => el("label", { className: "rule" },
    el("input", { type: "checkbox", checked: state[list].includes(id), onchange: (e) => toggle(list, id, e.target.checked) }),
    el("span", {}, name), el("small", {}, note));
  const groups = [...new Set(lexicon.filter((e) => e.mode === "context" || e.mode === "optional").map((e) => e.category))];
  $("#rules").replaceChildren(
    el("label", { className: "rule" },
      el("input", { type: "checkbox", checked: state.autoContext, onchange: (e) => { state.autoContext = e.target.checked; saveSettings(); } }),
      el("span", {}, "按语境替换文学和七曜专名"), el("small", {}, "文中提到《七星》，或出现两个以上这类词才替换，例如“周六土星黑色宫殿”。只说“国王”或“太阳”时不动。")),
    el("label", { className: "pick rule-pick" }, "译名冲突时用",
      el("select", { onchange: (e) => { state.prefer = e.target.value; saveSettings(); refreshLexicon(); } },
        ...[["sourced", "原词库写法（出处较多）"], ["list", "600 词表写法"]].map(([v, t]) => el("option", { value: v, selected: state.prefer === v }, t)))),
    el("label", { className: "pick rule-pick" }, "酒、醉、酒杯、酒馆按",
      el("select", { onchange: (e) => { state.sense = e.target.value; saveSettings(); } },
        ...[["本义", "本义：酒浆、沉酣"], ["喻义", "苏菲喻义：圣酿、迷狂"]].map(([v, t]) => el("option", { value: v, selected: state.sense === v }, t)))),
    ...groups.map((g) => row("groups", g, `替换全部“${g}”词`, lexicon.filter((e) => e.category === g && (e.mode === "context" || e.mode === "optional")).slice(0, 3).map((e) => `${e.modern[0]}换成${e.jingtangyu}`).join("，"))),
    ...RULES.map((r) => row("rules", r.id, r.name + (r.basis === "attested" ? "" : "（仿古修辞）"), `“${r.example[0]}”变成“${r.example[1]}”`)));
}

// ---------- 排版 ----------
function withArabic(text) {
  const nodes = []; let pos = 0;
  for (const m of text.matchAll(ARABIC_RUN)) {
    if (m.index > pos) nodes.push(text.slice(pos, m.index));
    nodes.push(ar(m[0])); pos = m.index + m[0].length;
  }
  if (pos < text.length) nodes.push(text.slice(pos));
  return nodes;
}
const transcribed = () => transcribe(editor.value, { toPinyin, lexicon });
const TIPS = {
  text: "",
  xej: "红字是阿拉伯语、波斯语借词，按小儿经的惯例直接写原文。",
  pair: "从右往左读。点一个词可以改读音。",
};

function render() {
  const text = editor.value;
  $("#count").textContent = `${[...stripReadings(text).replace(/\s/g, "")].length} 字`;
  document.querySelectorAll(".tabs button").forEach((b) => {
    const on = b.dataset.view === state.view;
    b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1;
  });
  out.className = "v-" + state.view;
  $("#tip").textContent = text.trim() ? TIPS[state.view] : "";
  $("#copy-iso").hidden = state.view !== "text";
  if (!text.trim()) { out.className = ""; out.replaceChildren(el("p", { className: "hint" }, "左右混排的结果会显示在这里。")); return; }
  if (state.view === "text") {
    out.replaceChildren(...stripReadings(text).split("\n").map((l) => el("p", { dir: "auto" }, ...withArabic(l))));
    return;
  }
  if (!window.pinyinPro) { out.className = ""; out.replaceChildren(el("p", { className: "hint" }, "拼音库没有载入。请检查 js/vendor/pinyin-pro.js 是否已上传，然后刷新。")); return; }
  const lines = transcribed();
  out.replaceChildren(...lines.map(state.view === "xej" ? lineXej : linePair));
}
function lineXej(tokens) {
  const p = el("p", { lang: "zh-Arab" });
  for (const t of tokens) {
    const last = p.lastChild?.textContent ?? "";
    if (p.childNodes.length && !(t.type === "punct" && !/[«(]/.test(t.xej)) && !/[«(]$/.test(last)) p.append(" ");
    if (t.type !== "word") { p.append(el("bdi", { className: t.type === "loan" || t.type === "arabic" ? "loan" : "" }, t.xej)); if (t.type === "punct") p.lastChild.replaceWith(t.xej); continue; }
    const w = el("span");
    t.syllables.forEach((s, i) => { if (i) w.append(ZWNJ); w.append(s.xej ?? el("span", { className: "gap", title: "对照表里没有这个音节" }, `[${s.pinyin || s.han}]`)); });
    p.append(w);
  }
  return p;
}
function linePair(tokens) {
  const line = el("div", { className: "line" });
  for (const t of tokens) {
    if (t.type === "word") {
      line.append(el("button", { type: "button", className: "w" + (t.syllables.some((s) => s.forced) ? " forced" : ""), onclick: () => editReading(t) },
        el("span", { className: "x", lang: "zh-Arab" }, t.syllables.map((s) => s.xej ?? `[${s.pinyin}]`).join(ZWNJ)),
        el("span", { className: "p" }, t.syllables.map((s) => s.pinyin.replace(/v/g, "ü")).join(" ")),
        el("span", { className: "h" }, t.syllables.map((s) => s.han).join(""))));
    } else if (t.type === "punct" && !/[«(]/.test(t.xej) && line.lastChild) {
      line.lastChild.firstChild.append(t.xej); // 标点跟着前一个词走，不会单独落到行首
    } else {
      const loan = t.type === "loan", note = t.type === "arabic";
      line.append(el("span", { className: "w" + (loan || note ? " loan" : "") },
        el("span", { className: "x" }, t.xej), el("span", { className: "p" }, loan ? "原文" : note ? "原文注" : "\u00a0"), el("span", { className: "h" }, loan ? t.han : "\u00a0")));
    }
  }
  return line;
}

// ---------- 改读音：写回草稿，形如 行[hang] ----------
function editReading(token) {
  const dlg = $("#reading");
  const rows = token.syllables.map((s) => {
    const first = s.pinyin.split(" ")[0];
    const input = el("input", { value: first.replace(/v/g, "ü"), autocapitalize: "off", autocomplete: "off", spellcheck: false, "aria-label": `${s.han} 的拼音` });
    const shown = ar(s.xej ?? "");
    const sync = () => { const x = syllable(input.value); shown.textContent = x ?? "没有这个音节"; input.setCustomValidity(x ? "" : "请填一个普通话音节，例如 hang"); };
    input.addEventListener("input", sync); sync();
    const han = [...s.han][0];
    const opts = [...new Set(window.pinyinPro.pinyin(han, { multiple: true, toneType: "none", type: "array", v: true }))];
    const picks = opts.length > 1 ? opts.map((p) => el("button", { type: "button", textContent: p.replace(/v/g, "ü"), onclick: () => { input.value = p.replace(/v/g, "ü"); sync(); } })) : [];
    return { s, first, han, input, node: el("div", { className: "ry" }, el("b", {}, s.han), input, ...picks, shown) };
  });
  $("#reading-rows").replaceChildren(...rows.map((r) => r.node));
  dlg.returnValue = "cancel";
  dlg.onclose = () => {
    if (dlg.returnValue !== "ok") return;
    let text = editor.value, n = 0;
    for (const r of rows.reverse()) {
      const py = normalizePinyin(r.input.value);
      if (py === r.first) continue;
      text = text.slice(0, r.s.start) + `${r.han}[${py.replace(/v/g, "ü")}]` + text.slice(r.s.end); n++;
    }
    if (n) { editor.value = text; changed(); toast("读音已改，草稿里用方括号标出"); }
  };
  dlg.showModal();
}

// ---------- 转换 ----------
function convert() {
  if (!editor.value.trim()) { toast("先在草稿里写点内容"); editor.focus(); return; }
  const before = editor.value;
  const r = engine.transform(before, { mode: state.mode, rules: new Set(state.rules), groups: new Set(state.groups), autoContext: state.autoContext, sense: state.sense });
  if (r.text === before) { toast("没有需要改的地方"); return; }
  history = before; $("#undo").disabled = false;
  editor.value = r.text; changed(true);
  const d = $("#changes");
  d.hidden = !r.changes.length;
  d.querySelector("summary").textContent = `改了 ${r.changes.length} 处，查看明细`;
  d.querySelector("ul").replaceChildren(...r.changes.map((c) => el("li", {}, `${c.rule}：`, el("del", {}, ...withArabic(c.from)), " 改为 ", el("ins", {}, ...withArabic(c.to)))));
  toast(r.changes.length ? `改了 ${r.changes.length} 处` : "注记已更新");
}
function changed(keepUndo) {
  if (!keepUndo) { $("#changes").hidden = true; }
  store.set("draft", editor.value); render();
}

// ---------- 复制与下载 ----------
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = el("textarea", { value: text, style: "position:fixed;opacity:0" });
    document.body.append(t); t.select();
    const ok = document.execCommand("copy"); t.remove();
    if (!ok) { toast("浏览器不允许复制，请长按文字手动复制"); return; }
  }
  toast(msg);
}
function plainText() {
  if (state.view === "text") return stripReadings(editor.value);
  const lines = transcribed();
  if (state.view === "xej") return toPlain(lines);
  return lines.map((l) => l.map((t) => [t.type === "word" ? t.syllables.map((s) => s.xej ?? "?").join(ZWNJ) : t.xej,
    t.type === "word" ? t.syllables.map((s) => s.pinyin.replace(/v/g, "ü")).join(" ") : "", t.han ?? ""].join("\t")).join("\n")).join("\n\n");
}
function download(name, data, type) {
  const a = el("a", { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function fontData() {
  if (window.__JTY__) return window.__JTY__.font;
  try {
    const b = await (await fetch("fonts/amiri-arabic.woff2")).blob();
    return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
  } catch { return null; }
}
async function card() {
  if (!editor.value.trim()) { toast("先在草稿里写点内容"); return; }
  const font = await fontData();
  const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
    .filter((r) => r.selectorText && /^(:root|\[data-theme|\*$|\.ar$|\.page$|#out$|\.v-|ruby)/.test(r.selectorText)).map((r) => r.cssText).join("\n");
  const body = out.cloneNode(true);
  body.querySelectorAll("button").forEach((b) => b.replaceWith(el("span", { className: b.className }, ...b.childNodes)));
  body.removeAttribute("tabindex"); body.removeAttribute("role");
  const face = font ? `@font-face{font-family:"Amiri";src:url(${font}) format("woff2");unicode-range:U+0600-06FF,U+0750-077F,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF}` : "";
  download("经堂语讲稿.html", `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${state.theme === "night" ? "night" : "paper"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>经堂语讲稿</title>
<style>${face}\n${css}\nbody{margin:0;padding:1.5rem 1rem;background:var(--desk);color:var(--ink)}.page{max-width:44rem;margin:auto}#out{max-height:none;min-height:0}</style></head>
<body><div class="page">${body.outerHTML}</div></body></html>`, "text/html");
  toast("已下载网页卡片");
}

// ---------- 事件 ----------
function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $("#theme").textContent = state.theme === "night" ? "宣纸" : "夜间";
}
$("#theme").onclick = () => { state.theme = state.theme === "night" ? "paper" : "night"; saveSettings(); applyTheme(); };
$("#mode").onchange = (e) => { state.mode = e.target.value; saveSettings(); };
$("#convert").onclick = convert;
$("#undo").onclick = () => { if (history == null) return; editor.value = history; history = null; $("#undo").disabled = true; changed(); toast("已撤销转换"); };
$("#sample").onclick = () => {
  const now = editor.value;
  if (now.trim() && !SAMPLES.includes(now)) { history = now; $("#undo").disabled = false; }
  sample = (sample + 1) % SAMPLES.length; editor.value = SAMPLES[sample];
  changed(); toast("已换示例，点“转成讲经体”试试");
};
let timer;
editor.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => changed(), 120); });
document.querySelectorAll(".tabs button").forEach((b, i, all) => {
  b.onclick = () => { state.view = b.dataset.view; saveSettings(); render(); };
  b.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { const n = all[(i + d + all.length) % all.length]; n.click(); n.focus(); }
  };
});
$("#copy").onclick = () => editor.value.trim() ? copy(plainText(), "已复制") : toast("先在草稿里写点内容");
// U+2068/2069 是看不见的方向隔离符，贴进微信、Word 后阿文不会和标点错位
$("#copy-iso").onclick = () => copy(stripReadings(editor.value).replace(ARABIC_RUN, "⁨$&⁩"), "已复制，阿文两侧带隔离符");
$("#card").onclick = card;
$("#search").oninput = renderChips;

$("#add").onclick = () => {
  const dlg = $("#entry"), f = dlg.querySelector("form");
  f.reset(); f.elements.jingtangyu.value = $("#search").value.trim(); dlg.returnValue = "cancel";
  dlg.onclose = () => {
    if (dlg.returnValue !== "ok") return;
    const e = tidy(Object.fromEntries(new FormData(f)), toPinyin);
    if (!e) return;
    mine = merge(mine, [e]); store.set("mine", mine); refreshLexicon(); toast(`已保存“${e.jingtangyu}”`);
  };
  dlg.showModal();
};
$("#import").onclick = () => $("#file").click();
$("#file").onchange = async (ev) => {
  const file = ev.target.files[0]; ev.target.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    const raw = /\.csv$/i.test(file.name) ? parseCsv(text) : JSON.parse(text);
    if (!Array.isArray(raw)) throw 0;
    const good = raw.map((x) => tidy(x, toPinyin)).filter(Boolean);
    if (!good.length) throw 0;
    const same = new Map(builtin.map((e) => [e.jingtangyu, JSON.stringify(e)]));
    const fresh = good.filter((e) => same.get(e.jingtangyu) !== JSON.stringify(e)); // 原样导出的内置词条不重复收
    mine = merge(mine, fresh); store.set("mine", mine); refreshLexicon();
    toast(`导入 ${fresh.length} 条${raw.length > good.length ? `，跳过 ${raw.length - good.length} 条缺“jingtangyu”的` : ""}`);
  } catch { toast("读不出词条。需要 JSON 数组，或首行是列名的 CSV"); }
};
$("#export-json").onclick = () => { download("lexicon.json", JSON.stringify(merge(builtin, mine), null, 2) + "\n", "application/json"); toast(`已导出 ${lexicon.length} 条`); };
$("#export-csv").onclick = () => mine.length ? (download("custom.csv", "﻿" + toCsv(mine), "text/csv"), toast(`已导出 ${mine.length} 条`)) : toast("还没有自己加的词条");

// ---------- 启动 ----------
applyTheme();
$("#mode").value = state.mode;
editor.value = store.get("draft", SAMPLES[0]);
mine = store.get("mine", []).map((x) => tidy(x)).filter(Boolean);
render();
loadLexicon().then((l) => { builtin = l; refreshLexicon(); }).catch(() => {
  refreshLexicon();
  $("#chips").replaceChildren(el("p", { className: "hint" }, location.protocol === "file:"
    ? "直接打开文件时浏览器不让读词库。请用 GitHub Pages 网址访问，或打开单文件版。"
    : "词库没有载入。请检查 data/lexicon.json 是否已上传，然后刷新。"));
});
