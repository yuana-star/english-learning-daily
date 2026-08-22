/* v2 DOM 冒烟测试：模拟浏览器环境跑完四个模块的完整学习流程 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const html = fs.readFileSync("/Users/xingzhijiyuan/english-learning-daily/index.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

/* ---------- 迷你 HTML 解析器 + DOM stub ---------- */
const VOID = new Set(["meta", "link", "input", "br", "hr", "img"]);

function elNode(tag, attrs) {
  const e = {
    tagName: tag, _attrs: attrs, _children: [], _html: "",
    textContent: "", className: attrs.class || "", type: attrs.type || "",
    value: attrs.value || "", name: attrs.name || "",
    hidden: "hidden" in attrs, disabled: "disabled" in attrs,
    style: {}, dataset: {}, listeners: {}, _textParts: "",
    classList: {
      _cls: attrs.class || "",
      add(c) { this._cls = this._cls.split(/\s+/).filter(x => x && x !== c).concat([c]).join(" "); },
      remove(c) { this._cls = this._cls.split(/\s+/).filter(x => x && x !== c).join(" "); },
      toggle(c, f) { if (f === undefined) f = !this._cls.split(/\s+/).includes(c); f ? this.add(c) : this.remove(c); },
      contains(c) { return this._cls.split(/\s+/).includes(c); }
    },
    setAttribute(k, v) { this._attrs[k] = String(v); if (k === "class") this.className = String(v); if (k === "hidden") this.hidden = v !== undefined; },
    getAttribute(k) { return this._attrs[k] !== undefined ? this._attrs[k] : (k === "class" ? this.className : undefined); },
    appendChild(c) { c.parentElement = this; this._children.push(c); },
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    click() { (this.listeners["click"] || []).forEach(f => f({ stopPropagation() {}, target: this })); },
    getBoundingClientRect() { return { left: 10, top: 100, width: 60, height: 20, bottom: 120, right: 70 }; },
    offsetWidth: 260, offsetHeight: 120,
    focus() {},
    querySelector(sel) { return find(this, sel, false); },
    querySelectorAll(sel) { return find(this, sel, true); },
    remove() {}
  };
  Object.defineProperty(e, "innerHTML", {
    get() { return e._html; },
    set(v) { e._html = v; e._children = []; e._textParts = ""; parseHTML(v, e); refreshText(e); }
  });
  return e;
}
function refreshText(e) {
  let s = e._textParts;
  e._children.forEach(c => { if (c.type === "text") s += c.textContent; });
  e.textContent = s;
}
function parseHTML(htmlStr, into) {
  const stack = [into];
  const tokenRe = /<([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*?)\s*(\/?)>|<\/([a-zA-Z][a-zA-Z0-9]*)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(htmlStr))) {
    if (m[1]) {
      const tag = m[1].toLowerCase();
      const attrs = {};
      const attrRe = /([a-zA-Z-]+)(?:="([^"]*)")?/g;
      let am;
      const as = m[2] || "";
      while ((am = attrRe.exec(as))) attrs[am[1]] = am[2] !== undefined ? am[2] : "";
      const e = elNode(tag, attrs);
      stack[stack.length - 1].appendChild(e);
      if (m[3] !== "/" && !VOID.has(tag)) stack.push(e);
    } else if (m[4]) {
      const tag = m[4].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) { if (stack[i].tagName === tag) { stack.length = i; break; } }
    } else if (m[5]) {
      const top = stack[stack.length - 1];
      top._textParts += m[5];
      top._children.push({ type: "text", textContent: m[5] });
    }
  }
}
function match(e, sel) {
  sel = sel.trim();
  if (sel.startsWith(".")) return (e.className || "").split(/\s+/).includes(sel.slice(1));
  if (sel.startsWith("[")) {
    const mm = sel.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (!mm) return false;
    if (mm[2] === undefined) return e._attrs[mm[1]] !== undefined;
    return String(e._attrs[mm[1]] === undefined ? "" : e._attrs[mm[1]]) === mm[2];
  }
  return e.tagName === sel.toLowerCase();
}
function find(node, sel, all) {
  const out = [];
  (function walk(n) {
    for (const c of n._children) {
      if (c.type === "text") continue;
      if (match(c, sel)) { out.push(c); if (!all) return; }
      walk(c);
    }
  })(node);
  return all ? out : (out[0] || null);
}

/* ---------- 环境构建（每次重建，模拟页面刷新） ---------- */
const STATIC_IDS = ["headerDate","todayDate","progressTrack","progressBar","progressText","moduleList",
  "statStreak","statTotal","statWeek","statBest","heatmap","themeToggle","resetBtn","toast",
  "vocabNew","vocabReview","vocabTotal","vocabMastered","vocabHint","flashcard",
  "fcWord","fcFrontMeaning","fcPos","fcWord2","fcMeaning","fcExample","fcButtons","fcDone","fcMore",
  "rateBad","rateMid","rateGood","readingList","readingView","readingQuiz",
  "rdTitle","rdLevel","rdText","rdBack","rdStartQuiz","qzTitle","qzBack","qzQuestions","qzSubmit",
  "shadowProgress","ttsWarning","sentenceList","journalPrompt","journalNewPrompt",
  "journalInput","journalCount","journalStatus","journalHistory",
  "wordTip","wtWord","wtMeaning","wtExample",
  "view-today","view-vocab","view-reading","view-shadow","view-writing"];

function makeEnv(initStore) {
  const els = {};
  const store = initStore || {};
  const document = {
    hidden: false,
    _listeners: {},
    addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); },
    documentElement: elNode("html", {}),
    createElement(tag) { return elNode((tag || "div").toLowerCase(), {}); },
    createTextNode(t) { return { type: "text", textContent: t }; },
    getElementById(id) { return els[id] || (els[id] = elNode("div", {})); },
    querySelectorAll(sel) {
      const out = [];
      for (const id in els) {
        const e = els[id];
        if (sel === ".view" && id.startsWith("view-")) out.push(e);
        else if (sel === ".tab" && e._attrs["data-view"] !== undefined) out.push(e);
        else if (match(e, sel)) out.push(e);
      }
      return out;
    }
  };
  const localStorage = {
    getItem(k) { return store[k] !== undefined ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
  STATIC_IDS.forEach(id => document.getElementById(id));
  ["today","vocab","reading","shadow","writing"].forEach(v => {
    const t = elNode("button", {});
    t.setAttribute("data-view", v);
    t.className = "tab";
    els["tab-" + v] = t;
  });
  ["learn","en2zh","zh2en"].forEach(m => {
    const b = elNode("button", {});
    b.setAttribute("data-mode", m);
    b.className = "mode-btn";
    els["mode-btn-" + m] = b;
  });
  const sandbox = {
    document, localStorage, window: {}, console, navigator: { mediaDevices: null },
    setInterval() { return 0; }, setTimeout(fn) { fn(); return 0; }, clearTimeout() {}, clearInterval() {},
    Blob: function () {}, URL: { createObjectURL() { return "blob:x"; }, revokeObjectURL() {} },
    Audio: function () { return { play() {} }; },
    SpeechSynthesisUtterance: function (t) { this.text = t; }
  };
  sandbox.window.matchMedia = () => ({ matches: false, addEventListener() {} });
  sandbox.window.scrollTo = function () {};
  sandbox.window.innerWidth = 800;
  sandbox.window.innerHeight = 600;
  document.documentElement.clientWidth = 800;
  document.documentElement.clientHeight = 600;
  sandbox.window.confirm = () => true;
  vm.createContext(sandbox);
  vm.runInContext(scripts[0], sandbox);
  vm.runInContext(scripts[1], sandbox);
  return { els, store, document };
}

/* ---------- 测试 ---------- */
let pass = 0, fail = 0;
function assert(name, cond, extra) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra || ""); }
}
const today = (() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); })();
const tomorrow = (() => { const d = new Date(); d.setDate(d.getDate()+1); return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); })();

/* ---- 阶段 1：初始环境 ---- */
const env1 = makeEnv();
const els = env1.els;
const KEY = "enl-learning-v2";

assert("今日页渲染 4 个模块", els.moduleList._children.length === 4);

/* 背单词：学 15 个新词 */
els["tab-vocab"].click();
assert("单词卡显示第一个新词", els.fcWord.textContent === "ability");
assert("学习模式正面显示中文", /\S/.test(els.fcFrontMeaning.textContent));
els["mode-btn-en2zh"].click();
assert("英→中模式正面无中文", els.fcFrontMeaning.textContent === "");
assert("英→中模式正面是英文", els.fcWord.textContent === "ability");
els["mode-btn-zh2en"].click();
assert("中→英模式正面是中文", els.fcWord.textContent !== "ability");
els["mode-btn-learn"].click();
assert("切回学习模式正面有中文", /\S/.test(els.fcFrontMeaning.textContent));
let s0m = JSON.parse(env1.store[KEY]);
assert("模式选择已保存", s0m.settings && s0m.settings.cardMode === "learn");
for (let i = 0; i < 15; i++) { els.flashcard.click(); els.rateGood.click(); }
let s = JSON.parse(env1.store[KEY]);
assert("今日新词数 = 15", s.vocabDaily[today] && s.vocabDaily[today].n === 15);
assert("今日单词任务完成", s.days[today].vocab === true);
assert("ability 明天到期", s.vocab["ability"].due === tomorrow);
assert("ability ease = 2.6", s.vocab["ability"].ease === 2.6);
assert("已学词数 = 15", Object.keys(s.vocab).length === 15);

/* 阅读 */
els["tab-reading"].click();
assert("阅读列表 6 篇", els.readingList._children.length === 6);
els.readingList._children[0].click();
assert("阅读视图打开", els.readingView.hidden === false);
assert("短文有高亮词", els.rdText.querySelectorAll(".word").length > 0);
els.rdText.querySelector(".word").click();
assert("查词气泡打开", els.wordTip.hidden === false);
assert("气泡显示释义", /\S/.test(els.wtMeaning.textContent));
(env1.document._listeners["click"] || []).forEach(f => f());
assert("点击别处气泡关闭", els.wordTip.hidden === true);
els.rdStartQuiz.click();
const DATA = JSON.parse(scripts[0].match(/window\.__DATA__ = ([\s\S]*);\s*$/)[1].replace(/;\s*$/, ""));
const qs = DATA.passages[0].questions;
const qzBoxes = els.qzQuestions._children.filter(c => c.tagName === "div" && c.className.includes("qz-item"));
assert("4 道题渲染", qzBoxes.length === 4);
qzBoxes.forEach((box, qi) => {
  const radios = box.querySelectorAll("input");
  assert("每题 3 个选项", radios.length === 3);
  const correct = qs[qi].answer;
  radios[correct].value = String(correct);
  (radios[correct].listeners["change"] || []).forEach(f => f());
});
els.qzSubmit.click();
s = JSON.parse(env1.store[KEY]);
assert("阅读得分 4/4", s.reading["routine"] && s.reading["routine"].score === 4);
assert("今日阅读完成", s.days[today].reading === true);

/* 跟读 */
els["tab-shadow"].click();
assert("跟读列表 40 句", els.sentenceList._children.length === 40);
assert("无麦克风显示降级提示", els.ttsWarning.hidden === false);
for (let i = 0; i < 5; i++) {
  const items = els.sentenceList._children;
  const gb = items[i].querySelector('[data-grade="2"]');
    gb.click();
  }
s = JSON.parse(env1.store[KEY]);
assert("今日跟读 5 句", s.shadow[today] && s.shadow[today].count === 5);
assert("今日跟读完成", s.days[today].shadow === true);

/* 写作 */
els["tab-writing"].click();
assert("写作提示显示", /💡/.test(els.journalPrompt.textContent));
const fiftyWords = Array.from({ length: 55 }, (_, i) => "word" + i).join(" ");
els.journalInput.value = fiftyWords;
(els.journalInput.listeners["input"] || []).forEach(f => f());
s = JSON.parse(env1.store[KEY]);
assert("日记已保存", s.journal[today] === fiftyWords);
assert("今日写作完成", s.days[today].journal === true);

/* 汇总 */
assert("今日四项全完成", s.days[today].done === true);
els["tab-today"].click();
assert("今日页 4 模块全部 done", els.moduleList._children.every(m => m.className.includes("done")));
assert("进度条 100%", els.progressBar.style.width === "100%");
assert("streak = 1", String(els.statStreak.textContent) === "1");
assert("热力图 49 格", (els.heatmap._html.match(/hm-cell/g) || []).length === 49);
assert("热力图有完成格", /hm-cell done/.test(els.heatmap._html));

/* ---- 阶段 2：刷新后复习队列（把 ability 调到今天到期） ---- */
const store2 = JSON.parse(JSON.stringify(env1.store));
const s2obj = JSON.parse(store2[KEY]);
s2obj.vocab["ability"].due = today;
store2[KEY] = JSON.stringify(s2obj);
const env2 = makeEnv(store2);
env2.els["tab-vocab"].click();
assert("刷新后到期词优先复习（ability）", env2.els.fcWord.textContent === "ability");
env2.els.flashcard.click();
env2.els.rateGood.click();
const s2 = JSON.parse(store2[KEY]);
assert("复习后 daily.r = 1", s2.vocabDaily[today] && s2.vocabDaily[today].r === 1);

/* ---- 阶段 3：刷新后恢复进度（四项已完成状态保持） ---- */
const env3 = makeEnv(JSON.parse(JSON.stringify(env1.store)));
env3.els["tab-today"].click();
assert("刷新后四项完成状态保持", env3.els.moduleList._children.every(m => m.className.includes("done")));
assert("刷新后 streak 保持", String(env3.els.statStreak.textContent) === "1");

/* ---- 阶段 4：主题 & 重置 ---- */
const env4 = makeEnv(JSON.parse(JSON.stringify(env1.store)));
env4.els.themeToggle.click();
assert("主题保存 dark", env4.store["enl-theme"] === "dark");
env4.els.resetBtn.click();
const s4 = JSON.parse(env4.store[KEY]);
assert("重置清空进度", Object.keys(s4.vocab).length === 0 && Object.keys(s4.days).length === 0);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
