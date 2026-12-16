// 经堂语转换引擎：句法规则 + 词汇替换。改规则只需要动 RULES 这张表。

const ARC = "\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF";
const ANNOT = `（[${ARC} \\u200c\\u00a0\\u0020]+）`;
const STOP = "。！？；\\n“”\"「」"; // 句子边界
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// 带前后字限制的替换。没有用正则后行断言，旧版 Safari 也能运行。
const word = (re, to, { notBefore = "", notAfter = "" } = {}) => (text, log) =>
  text.replace(re, (...a) => {
    const off = a.findIndex((x) => typeof x === "number");
    const m = a[0], all = a[off + 1], i = a[off];
    if (notBefore && i > 0 && notBefore.includes(all[i - 1])) return m;
    if (notAfter && i + m.length < all.length && notAfter.includes(all[i + m.length])) return m;
    const r = typeof to === "function" ? to(...a) : to.replace(/\$(\d)/g, (_, d) => a[d] ?? "");
    if (r !== m) log(m, r);
    return r;
  });

const REVERSED = { 饶恕: "恕饶", 恼怒: "怒恼", 迎接: "接迎", 印迹: "迹印", 祈求: "求祈", 健康: "康健" };
const PROPHETS = "阿丹|努哈|易卜拉欣|伊布拉欣|优素福|穆萨|达伍德|苏莱曼|尔撒";

/** attested: 有文献例句可依；styled: 仿古修辞，按设计稿的要求而设 */
export const RULES = [
  {
    id: "order", name: "因果条件顺读", basis: "styled", on: true,
    example: ["他痛苦，因为他失去了爱人", "盖因他失去了爱人，故此他痛苦"],
    steps: [
      word(new RegExp(`因为([^${STOP}]+?)[，,]\\s*所以`, "g"), "盖因$1，故此", { notBefore: "是" }),
      word(new RegExp(`(^|[${STOP}，,])([^${STOP}，,]+)[，,]\\s*因为([^${STOP}]+)`, "g"), (_, lead, a, b) => {
        const c = /^(但是|可是|不过|然而|而且|但)(.+)$/.exec(a);
        return `${lead}${c ? c[1] : ""}盖因${b}，故此${c ? c[2] : a}`;
      }),
      word(/因为/g, "盖因", { notBefore: "是" }),
      word(/所以/g, "故此", { notBefore: "之", notAfter: "然" }),
      word(new RegExp(`虽然([^${STOP}，,]+)[，,]\\s*(?:但是|但|可是|却)`, "g"), "虽则$1，然而"),
      word(new RegExp(`直到([^${STOP}，,]+?)[，,]?\\s*才`, "g"), "直等到$1，方才", {}),
      word(new RegExp(`如果([^${STOP}，,]+)[，,]([^${STOP}，,就]{0,6})就`, "g"), "倘若$1，$2便", { notAfter: "是业读职餐算地" }),
      word(/如果/g, "倘若"),
    ],
  },
  {
    id: "causative", name: "使役与被动", basis: "styled", on: true,
    example: ["真主让星辰运转", "胡大使星辰运转"],
    steps: [
      word(/让/g, "使", { notBefore: "谦忍转礼退避出割辞推", notAfter: "步位座开路渡利我" }),
      word(new RegExp(`被([^${STOP}，,被]{1,10})(?:所)?迷惑`, "g"), "遭$1所迷"),
    ],
  },
  {
    id: "plural", name: "复数用“众”", basis: "styled", on: true,
    example: ["所有的旅人", "众旅人"],
    steps: [word(/所有的?(学生|信徒|人|旅人|旅行者|天使|星辰|朋友|学者|先知)们?/g, "众$1")],
  },
  {
    id: "particle", name: "虚词古雅化", basis: "styled", on: true,
    example: ["他刚才非常痛苦", "他方才甚是痛苦"],
    steps: [
      word(/刚才/g, "方才"),
      word(/正在/g, "正自"),
      word(/非常|极其|特别/g, "甚是", { notAfter: "的地时是行" }),
      word(/全部|全都|统统|完全/g, "尽皆", { notAfter: "的" }),
      word(/开始/g, "起首", { notBefore: "一刚新重", notAfter: "的" }),
      word(/(?:明白|理解|懂得)了/g, "参透了"),
      word(/理解/g, "领悟", { notAfter: "力" }),
      word(/(们|人人|个个|众[^，,。！？；\n们都]{1,4})都/g, "$1尽皆", { notAfter: "市城" }),
      word(/里面/g, "里头"),
    ],
  },
  {
    id: "more", name: "更多讲经连词", basis: "styled", on: true,
    example: ["他已经走了，仍然没有回来", "他业已走了，依旧没有回来"],
    steps: [
      word(/因此/g, "故此"),
      word(/假如/g, "倘若"),
      word(/即使/g, "纵使"),
      word(/已经/g, "业已"),
      word(/仍然|依然/g, "依旧"),
      word(/终于|最终/g, "终归", { notAfter: "的" }),
      word(/突然|猛然/g, "骤然"),
      word(/立刻|马上/g, "即刻", { notAfter: "的" }),
      word(/随后|接着/g, "继而"),
      word(/互相/g, "交相"),
      word(/仿佛/g, "宛如"),
      word(/从前/g, "往昔"),
    ],
  },
  {
    id: "izafa", name: "定语搭配", basis: "styled", on: true,
    example: ["爱情的火焰，真理的道路", "伊什格的火种，哈格的正道"],
    steps: [
      word(new RegExp(`(爱情|爱恋|伊什格(?:${ANNOT})?)的火焰`, "g"), "$1的火种"),
      word(new RegExp(`(真理|信仰|哈格(?:${ANNOT})?|伊玛尼(?:${ANNOT})?)的道路`, "g"), "$1的正道"),
      word(/永恒的(忠诚|忠贞)/g, "永恒不灭的$1"),
    ],
  },
  {
    id: "reversed", name: "倒序合词", basis: "attested", on: true,
    example: ["祈求饶恕", "求祈恕饶"],
    steps: [word(new RegExp(Object.keys(REVERSED).join("|"), "g"), (m) => REVERSED[m])],
  },
  {
    id: "fronting", name: "问句宾语前置", basis: "attested", on: true,
    example: ["你读经了没有", "你经读了没有"],
    steps: [word(/(读|念|做|吃|喝)(经|礼拜|乃玛孜|饭|茶)了(没有|吗|么)/g, "$2$1了$3")],
  },
  {
    id: "zhi", name: "“的”换成“之”", basis: "styled", on: false, after: true,
    example: ["真理的奥秘", "哈格之奥秘"],
    steps: [],
  },
  {
    id: "blessing", name: "圣名后加祝词", basis: "attested", on: false, after: true,
    example: ["尔撒说", "尔撒（愿主赐他平安 عليه السلام）说"],
    steps: [],
  },
];

const ZHI_NOUNS = "光辉|光亮|光|火种|正道|奥秘|恩典|慈悯|大能|大门|门|海洋|旨意|约言|花园";
// 含有现代词、但不能动的词组
const PROTECT = ["礼拜寺", "礼拜天", "礼拜日", "清真寺", "北斗七星", "七星级", "七星岩", "七星瓢虫", "深情地", "深情的", "老天爷爷", "明白", "经典", "太阳穴", "太阳能", "月亮门", "太阳镜", "故事片", "朋友圈", "金星奖", "心灵手巧", "内心深处",
  "酒店", "酒精", "酒吧", "酒席", "啤酒", "白酒", "红酒", "摩尼教", "德里克", "玫瑰花茶", "皇冠", "白宫发言人", "塔吉克", "巴格达", "希尔顿", "太阳系",
  "城市化", "国家级", "苹果手机", "苹果公司", "历史性", "火花塞", "地毯式", "门外汉", "痛苦地", "愤怒地", "自由地", "黄金周", "面包车"];

export class JingtangyuEngine {
  /** prefer："sourced" 用有出处的译名，"list" 用 600 词表的译名（词条 alt 栏） */
  constructor(lexicon, prefer = "sourced") { this.setLexicon(lexicon, prefer); }

  setLexicon(lexicon, prefer = "sourced") {
    this.lexicon = lexicon = lexicon.map((e) => (prefer === "list" && e.alt ? { ...e, ...e.alt, source: [], alt: { jingtangyu: e.jingtangyu } } : e));
    this.modern = new Map();
    this.terms = new Map();
    for (const e of lexicon) {
      if (!this.terms.has(e.jingtangyu)) this.terms.set(e.jingtangyu, e);
      // 另一种译名也认得，转换时统一成选定的写法
      const other = e.alt?.jingtangyu;
      if (other?.length > 1 && !this.terms.has(other) && !lexicon.some((x) => x.jingtangyu === other || x.modern.includes(other))) this.terms.set(other, e);
      // 同一个现代词可以有“本义”“喻义”两种译法，如 酒：酒浆、圣酿
      for (const m of e.modern) if (m) this.modern.set(m, [...(this.modern.get(m) ?? []), e]);
    }
    // 所有词放进同一条正则，长词在前，一次扫完。换出来的词不会再被别的词条改写。
    const all = new Set([...PROTECT, ...this.modern.keys(), ...this.terms.keys()]);
    const alt = [...all].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
    this.termRe = new RegExp(`(${alt})(${ANNOT})?`, "g");
  }

  /** 书名号里的内容和手工注音先换成占位符 */
  static shield(text) {
    const kept = [];
    const t = text.replace(/《[^》\n]*》|\p{Script=Han}\[[^\]\s]+\]/gu, (m) => {
      if (kept.length >= 6000) return m;
      kept.push(m);
      return String.fromCharCode(0xe000 + kept.length - 1);
    });
    return [t, (s) => s.replace(/[\ue000-\uf8ff]/g, (c) => kept[c.charCodeAt(0) - 0xe000] ?? c)];
  }

  applySyntaxRules(text, enabled, changes) {
    for (const r of RULES) {
      if (r.after || !enabled.has(r.id)) continue;
      for (const step of r.steps) text = step(text, (from, to) => changes.push({ rule: r.name, from, to }));
    }
    return text;
  }

  /**
   * @param {"annotated"|"first"|"clean"|"vocalized"|"xiaoerjing"} mode 每处加注 / 首次加注 / 不加注 / 注带元音的原文 / 注小儿经
   * @param {Set<string>} groups 已开启的语境词组（文学叙事、七曜七宫…）
   */
  applyLexicon(text, mode, groups, changes, sense) {
    const seen = new Set();
    return text.replace(this.termRe, (m, term, note) => {
      const own = this.terms.get(term);
      let e = own;
      if (!e) {
        e = this.pick(term, sense);
        if (!e || !this.active(e, groups)) return m;
      } else if (!note && (own.mode === "optional" || (own.mode === "context" && !this.active(own, groups)))) {
        return m; // “契丹”“围场”这类词平常也会用到，不在文学语境里就不加注
      }
      // 汉语词和现代汉语同形，没有原文可注时保持原样
      const script = mode === "xiaoerjing" ? e.xiaoerjing : mode === "vocalized" ? e.vocalized || e.original : e.original;
      let tail = "";
      if (mode !== "clean" && script) {
        const show = mode !== "first" || !seen.has(e.id);
        if (show) tail = `（${script}）`;
      }
      seen.add(e.id);
      const r = e.jingtangyu + tail;
      if (term !== e.jingtangyu) changes.push({ rule: "词汇", from: term, to: e.jingtangyu });
      return r;
    });
  }

  /** auto 总是替换；context 在文学语境里替换；optional 只在手动打开该分类时替换；manual 不自动替换 */
  active(e, groups) {
    if (e.mode === "auto") return true;
    if (e.mode === "context") return groups.literary || groups.has(e.category);
    return e.mode === "optional" && groups.has(e.category);
  }

  /** 按“本义／喻义”选词条；没有标注的词条两种语境通用 */
  pick(term, sense) {
    const list = this.modern.get(term);
    return list && (list.find((e) => e.sense === sense) ?? list.find((e) => !e.sense) ?? list[0]);
  }

  /** 语境触发：提到《七星》或纳瓦依，或出现两个以上不同的专名（词条 common 栏里的常见词不计） */
  detectContext(text) {
    if (/《七星图?》|纳瓦[依伊]/.test(text)) return true;
    const found = new Set();
    for (const [, term] of text.matchAll(this.termRe)) {
      const own = this.terms.get(term), e = own ?? this.pick(term);
      if (e?.mode !== "context") continue;
      const common = e.common ?? [];
      if (own ? common.length < e.modern.length || !e.modern.length : !common.includes(term)) found.add(e.id);
    }
    return found.size >= 2;
  }

  applyAfterRules(text, enabled, changes) {
    if (enabled.has("zhi")) {
      const t = [...this.terms.values()].filter((e) => e.pos === "名").map((e) => escapeRe(e.jingtangyu)).sort((a, b) => b.length - a.length).join("|");
      text = text.replace(new RegExp(`((?:${t})(?:${ANNOT})?)的(${ZHI_NOUNS})`, "g"), (m, a, b) => {
        changes.push({ rule: "“的”换成“之”", from: `的${b}`, to: `之${b}` });
        return `${a}之${b}`;
      });
    }
    if (enabled.has("blessing")) {
      const seen = new Set();
      text = text.replace(new RegExp(`(穆罕默德|${PROPHETS})(?!国)(（愿主)?`, "g"), (m, name, has) => {
        if (has || seen.has(name)) { seen.add(name); return m; }
        seen.add(name);
        const add = name === "穆罕默德" ? "（愿主福安之 صلى الله عليه وسلم）" : "（愿主赐他平安 عليه السلام）";
        changes.push({ rule: "圣名后加祝词", from: name, to: name + add });
        return name + add;
      });
    }
    return text;
  }

  transform(text, { mode = "annotated", rules, groups, autoContext = true, sense = "本义" } = {}) {
    const enabled = rules ?? new Set(RULES.filter((r) => r.on).map((r) => r.id));
    const changes = [];
    let [t, restore] = JingtangyuEngine.shield(text);
    t = this.applySyntaxRules(t, enabled, changes);
    const on = new Set(groups ?? []);
    on.literary = autoContext && this.detectContext(text);
    t = this.applyLexicon(t, mode, on, changes, sense);
    t = this.applyAfterRules(t, enabled, changes);
    return { text: restore(t), changes: changes.map((c) => ({ ...c, from: restore(c.from), to: restore(c.to) })) };
  }
}
