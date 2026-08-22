(function () {
  "use strict";

  /* ================= 数据 ================= */
  var DATA = window.__DATA__ || {};
  var VOCAB = DATA.vocab || [];
  var PASSAGES = DATA.passages || [];
  var SENTENCES = DATA.sentences || [];
  var PROMPTS = DATA.prompts || [];

  var VOCAB_INDEX = {};
  VOCAB.forEach(function (w) { VOCAB_INDEX[w.w] = w; });

  /* ================= 配置 ================= */
  var STORAGE_KEY = "enl-learning-v2";
  var THEME_KEY = "enl-theme";
  var SETTINGS = { newPerDay: 15, shadowTarget: 5, journalTarget: 50, cardMode: "learn" };

  /* ================= 工具 ================= */
  function keyOf(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function todayKey() { return keyOf(new Date()); }
  function addDays(dateStr, n) {
    var p = dateStr.split("-").map(Number);
    var d = new Date(p[0], p[1] - 1, p[2] + n);
    return keyOf(d);
  }
  function wordCount(text) {
    var m = (text || "").match(/[A-Za-z']+/g);
    return m ? m.length : 0;
  }

  function calcStreak(days, now) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!days[keyOf(d)]) d.setDate(d.getDate() - 1);
    var n = 0;
    while (days[keyOf(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function calcTotal(days) {
    var n = 0;
    for (var k in days) if (days[k] && days[k].done) n++;
    return n;
  }
  function calcWeek(days, now) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var dow = (d.getDay() + 6) % 7;
    var start = new Date(d); start.setDate(start.getDate() - dow);
    var n = 0;
    for (var i = 0; i <= dow; i++) {
      var k = keyOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      if (days[k] && days[k].done) n++;
    }
    return n;
  }
  function calcBest(days) {
    var arr = [];
    for (var k in days) if (days[k] && days[k].done) arr.push(k);
    arr.sort();
    var best = 0, run = 0, prev = null;
    for (var i = 0; i < arr.length; i++) {
      var p = arr[i].split("-").map(Number);
      var d = new Date(p[0], p[1] - 1, p[2]);
      if (prev) run = (Math.round((d - prev) / 86400000) === 1) ? run + 1 : 1;
      else run = 1;
      if (run > best) best = run;
      prev = d;
    }
    return best;
  }

  /* 简单词形还原：查词时尝试去掉常见后缀 */
  function lookupWord(raw) {
    if (VOCAB_INDEX[raw]) return VOCAB_INDEX[raw];
    var w = raw.toLowerCase();
    if (VOCAB_INDEX[w]) return VOCAB_INDEX[w];
    var candidates = [];
    if (w.length > 3) {
      if (w.endsWith("ies")) candidates.push(w.slice(0, -3) + "y");
      if (w.endsWith("es")) candidates.push(w.slice(0, -2));
      if (w.endsWith("s")) candidates.push(w.slice(0, -1));
      if (w.endsWith("ed")) candidates.push(w.slice(0, -2));
      if (w.endsWith("ing")) {
        candidates.push(w.slice(0, -3));
        if (w.length > 4) candidates.push(w.slice(0, -4) + "e");
      }
      if (w.endsWith("ly")) candidates.push(w.slice(0, -2));
      if (w.endsWith("er")) candidates.push(w.slice(0, -2));
    }
    for (var i = 0; i < candidates.length; i++) {
      if (VOCAB_INDEX[candidates[i]]) return VOCAB_INDEX[candidates[i]];
    }
    return null;
  }

  /* ================= 存储 ================= */
  var store = {
    load: function () {
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          var s = JSON.parse(raw);
          if (s && s.v === 2) return s;
        }
      } catch (e) {}
      return { v: 2, vocab: {}, vocabDaily: {}, reading: {}, shadow: {}, journal: {}, days: {}, settings: {} };
    },
    save: function () {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
    }
  };
  var state = store.load();
  if (state.settings) SETTINGS.newPerDay = state.settings.newPerDay || SETTINGS.newPerDay;
  if (state.settings) SETTINGS.shadowTarget = state.settings.shadowTarget || SETTINGS.shadowTarget;
  if (state.settings) SETTINGS.journalTarget = state.settings.journalTarget || SETTINGS.journalTarget;
  if (state.settings && state.settings.cardMode) SETTINGS.cardMode = state.settings.cardMode;

  var themeStore = (function () {
    try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; }
  })();

  /* ================= DOM ================= */
  function $(id) { return document.getElementById(id); }
  var el = {
    headerDate: $("headerDate"), todayDate: $("todayDate"),
    track: $("progressTrack"), bar: $("progressBar"), text: $("progressText"),
    moduleList: $("moduleList"),
    streak: $("statStreak"), total: $("statTotal"), week: $("statWeek"), best: $("statBest"),
    heatmap: $("heatmap"),
    theme: $("themeToggle"), reset: $("resetBtn"), toast: $("toast"),
    // vocab
    vocabNew: $("vocabNew"), vocabReview: $("vocabReview"), vocabTotal: $("vocabTotal"), vocabMastered: $("vocabMastered"),
    vocabHint: $("vocabHint"), flashcard: $("flashcard"),
    fcWord: $("fcWord"), fcFrontMeaning: $("fcFrontMeaning"), fcPos: $("fcPos"), fcWord2: $("fcWord2"), fcMeaning: $("fcMeaning"), fcExample: $("fcExample"),
    fcButtons: $("fcButtons"), fcDone: $("fcDone"), fcMore: $("fcMore"),
    rateBad: $("rateBad"), rateMid: $("rateMid"), rateGood: $("rateGood"),
    // reading
    readingList: $("readingList"), readingView: $("readingView"), readingQuiz: $("readingQuiz"),
    rdTitle: $("rdTitle"), rdLevel: $("rdLevel"), rdText: $("rdText"),
    rdBack: $("rdBack"), rdStartQuiz: $("rdStartQuiz"),
    qzTitle: $("qzTitle"), qzBack: $("qzBack"), qzQuestions: $("qzQuestions"), qzSubmit: $("qzSubmit"),
    // shadow
    shadowProgress: $("shadowProgress"), ttsWarning: $("ttsWarning"), sentenceList: $("sentenceList"),
    // writing
    journalPrompt: $("journalPrompt"), journalNewPrompt: $("journalNewPrompt"),
    journalInput: $("journalInput"), journalCount: $("journalCount"), journalStatus: $("journalStatus"),
    journalHistory: $("journalHistory"),
    // 查词气泡
    wordTip: $("wordTip"), wtWord: $("wtWord"), wtMeaning: $("wtMeaning"), wtExample: $("wtExample")
  };

  /* ================= 视图切换 ================= */
  var currentView = "today";
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () { switchView(tab.getAttribute("data-view")); });
  });
  function switchView(name) {
    currentView = name;
    document.querySelectorAll(".view").forEach(function (v) { v.hidden = v.id !== "view-" + name; });
    tabs.forEach(function (t) { t.classList.toggle("active", t.getAttribute("data-view") === name); });
    if (name === "today") renderToday();
    else if (name === "vocab") renderVocab();
    else if (name === "reading") renderReadingList();
    else if (name === "shadow") renderShadow();
    else if (name === "writing") renderWriting();
    window.scrollTo(0, 0);
  }

  /* ================= 今日 ================= */
  var MODULES = [
    { key: "vocab", icon: "📚", title: "背单词", desc: "间隔重复 · 每天 " + SETTINGS.newPerDay + " 个新词 + 到期复习", view: "vocab" },
    { key: "reading", icon: "📖", title: "阅读", desc: "分级短文 · 点击生词查释义 · 读完答题", view: "reading" },
    { key: "shadow", icon: "🎙️", title: "跟读", desc: "听原音 + 跟读录音 + 自评 · " + SETTINGS.shadowTarget + " 句", view: "shadow" },
    { key: "journal", icon: "✍️", title: "写作", desc: "英文日记 · " + SETTINGS.journalTarget + " 词以上", view: "writing" }
  ];

  function todayRecord() {
    var t = todayKey();
    if (!state.days[t]) state.days[t] = { vocab: false, reading: false, shadow: false, journal: false, done: false };
    return state.days[t];
  }
  function isVocabDone() {
    var t = todayKey();
    var daily = state.vocabDaily[t] || { n: 0 };
    var allLearned = Object.keys(state.vocab).length >= VOCAB.length;
    return daily.n >= SETTINGS.newPerDay || allLearned;
  }
  function isReadingDone() { return !!todayRecord().reading; }
  function isShadowDone() { return !!todayRecord().shadow; }
  function isJournalDone() { return !!todayRecord().journal; }
  function moduleDone(key) {
    if (key === "vocab") return isVocabDone();
    if (key === "reading") return isReadingDone();
    if (key === "shadow") return isShadowDone();
    if (key === "journal") return isJournalDone();
    return false;
  }
  function updateDayRecord() {
    var rec = todayRecord();
    rec.vocab = isVocabDone();
    rec.reading = isReadingDone();
    rec.shadow = isShadowDone();
    rec.journal = isJournalDone();
    rec.done = rec.vocab && rec.reading && rec.shadow && rec.journal;
    store.save();
  }

  function renderToday() {
    el.headerDate.textContent = new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
    el.todayDate.textContent = new Date().toLocaleDateString("zh-CN", { weekday: "long" });
    var rec = todayRecord();

    var doneCount = MODULES.filter(function (m) { return moduleDone(m.key); }).length;
    var pct = Math.round(doneCount / MODULES.length * 100);
    el.bar.style.width = pct + "%";
    el.track.setAttribute("aria-valuenow", String(doneCount));
    el.text.textContent = doneCount + " / " + MODULES.length + " 项完成" +
      (doneCount === MODULES.length ? "，今日学习完成！🎉" : "，继续加油 💪");

    el.moduleList.innerHTML = "";
    MODULES.forEach(function (m) {
      var done = moduleDone(m.key);
      var li = document.createElement("div");
      li.className = "module-item" + (done ? " done" : "");
      li.setAttribute("role", "button");
      li.setAttribute("tabindex", "0");
      li.innerHTML =
        '<span class="mi-icon" aria-hidden="true">' + m.icon + '</span>' +
        '<div class="mi-body"><div class="mi-title">' + m.title + '</div><div class="mi-desc">' + m.desc + '</div></div>' +
        '<span class="mi-status" aria-hidden="true">' + (done ? "✅" : "➡️") + '</span>';
      li.addEventListener("click", function () { switchView(m.view); });
      li.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); switchView(m.view); } });
      el.moduleList.appendChild(li);
    });

    var now = new Date();
    el.streak.textContent = String(calcStreak(state.days, now));
    el.total.textContent = String(calcTotal(state.days));
    el.week.textContent = String(calcWeek(state.days, now));
    el.best.textContent = String(calcBest(state.days));
    renderHeatmap(now);
  }

  function renderHeatmap(now) {
    var dow = (now.getDay() + 6) % 7;
    var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
    var start = new Date(monday); start.setDate(start.getDate() - 42);
    var todayK = todayKey();
    var html = "";
    for (var i = 0; i < 49; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var k = keyOf(d);
      var rec = state.days[k];
      var cls = "hm-cell";
      if (k > todayK) cls += " future";
      else if (rec && rec.done) cls += " done";
      else if (k === todayK) cls += " today";
      var label = d.toLocaleDateString("zh-CN", { month: "long", day: "numeric" }) + (rec && rec.done ? " · 已完成" : " · 未完成");
      html += '<div class="' + cls + '" role="img" aria-label="' + label + '" title="' + label + '"></div>';
    }
    el.heatmap.innerHTML = html;
  }

  /* ================= 单词（间隔重复） ================= */
  var cardQueue = [];   // 当前会话队列（复习 + 新词）
  var cardIsNew = false;
  var cardWord = null;

  function dueReviews() {
    var t = todayKey();
    var out = [];
    for (var w in state.vocab) {
      var r = state.vocab[w];
      if (r.due <= t) out.push(w);
    }
    out.sort(function (a, b) { return state.vocab[a].due < state.vocab[b].due ? -1 : 1; });
    return out;
  }
  function nextNewWords() {
    var t = todayKey();
    var daily = state.vocabDaily[t] || { n: 0 };
    var need = Math.max(0, SETTINGS.newPerDay - daily.n);
    if (need === 0) return [];
    var out = [];
    for (var i = 0; i < VOCAB.length && out.length < need; i++) {
      if (!state.vocab[VOCAB[i].w]) out.push(VOCAB[i].w);
    }
    return out;
  }
  function vocabProgress() {
    var t = todayKey();
    var daily = state.vocabDaily[t] || { n: 0, r: 0 };
    return daily;
  }
  function masteredCount() {
    var n = 0;
    for (var w in state.vocab) if (state.vocab[w].interval >= 21) n++;
    return n;
  }

  function buildCardQueue() {
    cardQueue = dueReviews().concat(nextNewWords());
    if (cardQueue.length === 0) {
      // 全部完成：无复习、无新词
      showCardDone();
      return;
    }
    cardIsNew = !state.vocab[cardQueue[0]];
    cardWord = cardQueue[0];
    showCard(cardWord);
  }

  function showCard(word) {
    var entry = VOCAB_INDEX[word];
    if (!entry) { cardQueue.shift(); buildCardQueue(); return; }
    cardIsNew = !state.vocab[word];
    var mode = SETTINGS.cardMode || "learn";
    var zh = entry.m || "";
    var en = entry.w;
    /* 正面：学习模式中英对照；英→中只显英文；中→英只显中文 */
    el.fcWord.textContent = (mode === "zh2en") ? zh : en;
    el.fcFrontMeaning.textContent = (mode === "learn") ? zh : "";
    el.fcPos.textContent = entry.p || "";
    /* 背面：统一为英文 + 中文 + 例句 */
    el.fcWord2.textContent = en;
    el.fcMeaning.textContent = zh;
    el.fcExample.textContent = entry.e ? "“" + entry.e + "”" : "";
    el.flashcard.classList.remove("flipped");
    el.fcButtons.hidden = true;
    el.fcDone.hidden = true;
  }

  function showCardDone() {
    el.flashcard.classList.remove("flipped");
    el.fcButtons.hidden = true;
    el.fcDone.hidden = false;
  }

  function gradeCard(grade) {
    var t = todayKey();
    var w = cardWord;
    if (!w) return;
    var rec = state.vocab[w] || { stage: 0, interval: 0, ease: 2.5, due: t, lapses: 0 };
    if (grade === 0) {            // 不认识
      rec.interval = 1;
      rec.ease = Math.max(1.3, (rec.ease || 2.5) - 0.2);
      rec.stage = Math.max(rec.stage, 1);
      rec.lapses = (rec.lapses || 0) + 1;
      rec.due = addDays(t, 1);
    } else if (grade === 1) {     // 模糊
      rec.interval = Math.max(1, Math.ceil((rec.interval || 0) * 0.5));
      rec.ease = Math.max(1.3, (rec.ease || 2.5) - 0.15);
      rec.stage = 2;
      rec.due = addDays(t, rec.interval);
    } else {                      // 认识
      rec.interval = rec.stage === 0 ? 1 : Math.max(1, Math.ceil((rec.interval || 0) * (rec.ease || 2.5)));
      rec.ease = Math.min(3.0, (rec.ease || 2.5) + 0.1);
      rec.stage = 2;
      rec.due = addDays(t, rec.interval);
    }
    state.vocab[w] = rec;

    var daily = state.vocabDaily[t] || { n: 0, r: 0 };
    if (cardIsNew) daily.n++; else daily.r++;
    state.vocabDaily[t] = daily;
    updateDayRecord();

    cardQueue.shift();
    if (cardQueue.length === 0) { showCardDone(); renderVocabStats(); }
    else {
      cardIsNew = !state.vocab[cardQueue[0]];
      cardWord = cardQueue[0];
      showCard(cardWord);
      renderVocabStats();
    }
  }

  function renderVocabStats() {
    var t = todayKey();
    var daily = state.vocabDaily[t] || { n: 0, r: 0 };
    el.vocabNew.textContent = String(daily.n);
    el.vocabReview.textContent = String(dueReviews().length);
    el.vocabTotal.textContent = String(Object.keys(state.vocab).length);
    el.vocabMastered.textContent = String(masteredCount());

    if (isVocabDone()) {
      el.vocabHint.textContent = "🎉 今日单词任务已完成（新词 " + daily.n + "/" + SETTINGS.newPerDay + "，复习 " + daily.r + " 个）。明天继续！";
    } else if (dueReviews().length > 0) {
      el.vocabHint.textContent = "有 " + dueReviews().length + " 个单词到期需要复习，先复习再学新词。";
    } else {
      el.vocabHint.textContent = "复习队列已清空，开始学习新词（今日 " + daily.n + "/" + SETTINGS.newPerDay + "）。";
    }
  }

  function renderVocab() {
    renderVocabStats();
    /* 高亮当前卡片模式按钮 */
    document.querySelectorAll(".mode-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-mode") === SETTINGS.cardMode);
    });
    buildCardQueue();
  }

  /* 卡片显示模式切换（学习 / 英→中 / 中→英），模式存进设置 */
  document.querySelectorAll(".mode-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      SETTINGS.cardMode = b.getAttribute("data-mode");
      state.settings = state.settings || {};
      state.settings.cardMode = SETTINGS.cardMode;
      store.save();
      document.querySelectorAll(".mode-btn").forEach(function (x) {
        x.classList.toggle("active", x === b);
      });
      if (cardWord && VOCAB_INDEX[cardWord]) showCard(cardWord);
    });
  });

  el.flashcard.addEventListener("click", function () {
    if (el.fcDone.hidden === false) return;
    el.flashcard.classList.add("flipped");
    el.fcButtons.hidden = false;
  });
  el.flashcard.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.flashcard.click(); }
  });
  el.rateBad.addEventListener("click", function () { gradeCard(0); });
  el.rateMid.addEventListener("click", function () { gradeCard(1); });
  el.rateGood.addEventListener("click", function () { gradeCard(2); });
  el.fcMore.addEventListener("click", function () { renderVocab(); });

  /* ================= 阅读 ================= */
  var currentPassage = null;
  var quizAnswers = {};

  function renderReadingList() {
    currentPassage = null;
    el.readingList.hidden = false;
    el.readingView.hidden = true;
    el.readingQuiz.hidden = true;
    el.readingList.innerHTML = "";
    PASSAGES.forEach(function (p) {
      var rec = state.reading[p.id];
      var item = document.createElement("div");
      item.className = "reading-item";
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.innerHTML =
        '<span class="ri-level">' + p.level + '</span>' +
        '<div class="ri-body"><div class="ri-title">' + p.title + '</div>' +
        '<div class="ri-meta">' + p.text.length + " 词 · " + (rec ? "已读，得分 " + rec.score + "/4" : "未读") + '</div></div>' +
        '<span class="ri-status" aria-hidden="true">' + (rec ? "✅" : "📖") + '</span>';
      item.addEventListener("click", function () { openPassage(p); });
      item.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); openPassage(p); } });
      el.readingList.appendChild(item);
    });
  }

  function openPassage(p) {
    currentPassage = p;
    el.readingList.hidden = true;
    el.readingView.hidden = false;
    el.readingQuiz.hidden = true;
    el.rdTitle.textContent = p.title;
    el.rdLevel.textContent = "难度：" + p.level + " · " + p.text.length + " 词 · 点击单词可查释义";
    el.rdText.innerHTML = "";
    var words = p.text.split(/(\s+)/);
    var para = document.createElement("p");
    words.forEach(function (token) {
      if (/^\s+$/.test(token) || token === "") { para.appendChild(document.createTextNode(token)); return; }
      var clean = token.replace(/[^A-Za-z']/g, "");
      if (clean && (lookupWord(clean))) {
        var span = document.createElement("span");
        span.className = "word";
        span.textContent = token;
        span.addEventListener("click", function (e) { showWordTip(e, clean); });
        para.appendChild(span);
      } else {
        para.appendChild(document.createTextNode(token));
      }
    });
    el.rdText.appendChild(para);
  }

  /* 查词气泡：点击单词在原位显示释义，点别处关闭 */
  function showWordTip(ev, word) {
    ev.stopPropagation();
    var entry = lookupWord(word);
    el.wtWord.textContent = entry ? entry.w : word;
    if (entry) {
      el.wtMeaning.textContent = (entry.p || "") + " " + (entry.m || "");
      el.wtExample.textContent = entry.e ? "例句：" + entry.e : "";
    } else {
      el.wtMeaning.textContent = "词表未收录该词";
      el.wtExample.textContent = "词形可能是变体，稍后再试。";
    }
    el.wordTip.hidden = false;
    var tip = el.wordTip;
    /* 先显示以测量尺寸，再定位 */
    var rect = ev.target.getBoundingClientRect();
    var tw = tip.offsetWidth || 260;
    var th = tip.offsetHeight || 120;
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var left = Math.min(Math.max(8, rect.left + rect.width / 2 - tw / 2), vw - tw - 8);
    var top;
    if (rect.bottom + th + 10 <= vh) top = rect.bottom + 8;
    else top = Math.max(8, rect.top - th - 8);
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }
  /* 点击页面任意位置关闭气泡（点单词时已 stopPropagation，不会立即关闭） */
  document.addEventListener("click", function () { el.wordTip.hidden = true; });

  el.rdBack.addEventListener("click", renderReadingList);
  el.rdStartQuiz.addEventListener("click", function () {
    if (!currentPassage) return;
    quizAnswers = {};
    el.readingView.hidden = true;
    el.readingQuiz.hidden = false;
    el.qzTitle.textContent = currentPassage.title + " · 理解题";
    el.qzQuestions.innerHTML = "";
    currentPassage.questions.forEach(function (q, qi) {
      var box = document.createElement("div");
      box.className = "qz-item";
      var html = '<div class="qz-q">' + (qi + 1) + '. ' + q.q + '</div>';
      q.options.forEach(function (opt, oi) {
        html += '<label><input type="radio" name="qz' + qi + '" value="' + oi + '"> <span>' + opt + '</span></label>';
      });
      html += '<div class="qz-feedback" data-fb="' + qi + '"></div>';
      box.innerHTML = html;
      box.querySelectorAll("input").forEach(function (inp) {
        inp.addEventListener("change", function () {
          quizAnswers[qi] = Number(inp.value);
        });
      });
      el.qzQuestions.appendChild(box);
    });
  });
  el.qzBack.addEventListener("click", function () { if (currentPassage) openPassage(currentPassage); });
  el.qzSubmit.addEventListener("click", function () {
    if (!currentPassage) return;
    var qs = currentPassage.questions;
    if (Object.keys(quizAnswers).length < qs.length) {
      showToast("还有题目没答完哦");
      return;
    }
    var score = 0;
    qs.forEach(function (q, qi) {
      var correct = quizAnswers[qi] === q.answer;
      if (correct) score++;
      var fb = el.qzQuestions.querySelector('[data-fb="' + qi + '"]');
      if (fb) {
        fb.textContent = correct ? "✅ 正确" : "❌ 错误，正确答案：" + q.options[q.answer];
        fb.className = "qz-feedback " + (correct ? "correct" : "wrong");
      }
    });
    state.reading[currentPassage.id] = { done: true, score: score, date: todayKey() };
    todayRecord().reading = true;
    updateDayRecord();
    showToast("得分 " + score + "/" + qs.length + (score >= 3 ? "，很棒！" : "，再读一遍巩固一下"));
    store.save();
  });

  /* ================= 跟读 ================= */
  var voicesReady = false;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return null;
    var voices = window.speechSynthesis.getVoices();
    var en = voices.filter(function (v) { return /^en/i.test(v.lang); });
    if (en.length === 0) return null;
    var preferred = en.filter(function (v) { return /google|samantha|daniel|alex|aria|jenny|guy|zira/i.test(v.name); });
    return (preferred[0] || en[0]);
  }
  function ttsSupported() {
    return "speechSynthesis" in window && pickVoice() !== null;
  }
  function speak(text) {
    if (!("speechSynthesis" in window)) return false;
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    var v = pickVoice();
    if (v) u.voice = v;
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
    return true;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.onvoiceschanged = function () { voicesReady = true; };
    pickVoice();
  }

  var shadowDoneToday = {};
  var recorder = null, recStream = null, recChunks = [];
  function shadowCountToday() {
    var t = todayKey();
    var s = state.shadow[t];
    return s ? s.count : 0;
  }

  function renderShadow() {
    el.shadowProgress.textContent = "今日已完成 " + shadowCountToday() + " / " + SETTINGS.shadowTarget + " 句";
    var warn = [];
    if (!("speechSynthesis" in window)) warn.push("此浏览器不支持语音合成，只能做无声跟读。");
    else if (!ttsSupported()) warn.push("未找到英文语音包（在系统设置中安装英文语音后可朗读）。");
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) || !window.MediaRecorder) {
      warn.push("此浏览器不支持录音，可先听原音默读跟读。");
    }
    if (warn.length) { el.ttsWarning.hidden = false; el.ttsWarning.textContent = "⚠️ " + warn.join(" "); }
    else el.ttsWarning.hidden = true;

    el.sentenceList.innerHTML = "";
    var t = todayKey();
    var doneIds = (state.shadow[t] && state.shadow[t].ids) || [];
    SENTENCES.forEach(function (s, idx) {
      var done = doneIds.indexOf(idx) >= 0;
      var item = document.createElement("div");
      item.className = "sentence-item" + (done ? " done" : "");
      item.innerHTML =
        '<div class="si-text"><div class="si-en">' + (idx + 1) + '. ' + s.e + '</div>' +
        '<div class="si-cn">' + s.c + '</div></div>' +
        '<div class="si-actions">' +
        '<button class="mini-btn" data-act="play" type="button">▶ 听</button>' +
        '<button class="mini-btn" data-act="rec" type="button">🎙️ 录</button>' +
        '<button class="mini-btn" data-act="replay" type="button" hidden>🔊 回放</button>' +
        '<span class="rate-row" data-rate hidden>' +
        '<button class="mini-btn" data-grade="2" type="button">😍 好</button>' +
        '<button class="mini-btn" data-grade="1" type="button">😐 一般</button>' +
        '<button class="mini-btn" data-grade="0" type="button">😣 差</button></span>' +
        '</div>';
      var actions = item.querySelector(".si-actions");
      var playBtn = item.querySelector('[data-act="play"]');
      var recBtn = item.querySelector('[data-act="rec"]');
      var replayBtn = item.querySelector('[data-act="replay"]');
      var rateRow = item.querySelector('[data-rate]');

      playBtn.addEventListener("click", function () {
        var ok = speak(s.e);
        if (!ok) showToast("当前浏览器无法朗读（建议使用 Chrome / Edge / Safari）");
      });
      recBtn.addEventListener("click", async function () {
        if (recorder && recorder.state === "recording") {
          recorder.stop();
          recBtn.textContent = "🎙️ 录";
          return;
        }
        try {
          recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          recChunks = [];
          recorder = new MediaRecorder(recStream);
          recorder.ondataavailable = function (e) { if (e.data.size) recChunks.push(e.data); };
          recorder.onstop = function () {
            var blob = new Blob(recChunks, { type: recorder.mimeType });
            if (replayBtn._url) URL.revokeObjectURL(replayBtn._url);
            replayBtn._url = URL.createObjectURL(blob);
            replayBtn.hidden = false;
            recStream.getTracks().forEach(function (tr) { tr.stop(); });
            recStream = null;
            showToast("录音完成，点 🔊 回放对比，然后自评");
          };
          recorder.start();
          recBtn.textContent = "⏹ 停止";
        } catch (err) {
          showToast("无法录音（需要麦克风权限）");
        }
      });
      replayBtn.addEventListener("click", function () {
        if (replayBtn._url) {
          var a = new Audio(replayBtn._url);
          a.play();
        }
      });
      rateRow.querySelectorAll("button").forEach(function (b) {
        b.addEventListener("click", function () {
          var t2 = todayKey();
          var s2 = state.shadow[t2] || { count: 0, ids: [] };
          if (s2.ids.indexOf(idx) < 0) { s2.ids.push(idx); s2.count++; }
          state.shadow[t2] = s2;
          todayRecord().shadow = shadowCountToday() >= SETTINGS.shadowTarget;
          updateDayRecord();
          showToast(s2.count >= SETTINGS.shadowTarget ? "🎉 今日跟读任务完成！" : "已记录，" + (SETTINGS.shadowTarget - s2.count) + " 句完成目标");
          renderShadow();
        });
      });
      el.sentenceList.appendChild(item);
    });
  }

  /* ================= 写作 ================= */
  var editDate = null;   // null = 今天
  function todayPrompt() {
    var d = new Date();
    var seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    return PROMPTS[seed % PROMPTS.length];
  }
  function renderWriting() {
    var t = todayKey();
    if (editDate === null) editDate = t;
    var text = state.journal[editDate] || "";
    el.journalInput.value = text;
    el.journalPrompt.textContent = "💡 今日话题：" + todayPrompt();
    el.journalStatus.textContent = editDate === t ? "正在写今天的日记" : "正在编辑 " + editDate + " 的日记";
    updateJournalCount(text);
    renderJournalHistory();
  }
  function updateJournalCount(text) {
    var n = wordCount(text);
    el.journalCount.textContent = "字数：" + n + " / " + SETTINGS.journalTarget +
      (n >= SETTINGS.journalTarget ? " ✅ 已达标" : "");
    var t = todayKey();
    if (editDate === t) {
      todayRecord().journal = n >= SETTINGS.journalTarget;
      updateDayRecord();
    }
  }
  var journalTimer = null;
  el.journalInput.addEventListener("input", function () {
    var text = el.journalInput.value;
    clearTimeout(journalTimer);
    journalTimer = setTimeout(function () {
      state.journal[editDate] = text;
      store.save();
    }, 400);
    updateJournalCount(text);
  });
  el.journalNewPrompt.addEventListener("click", function () {
    var list = PROMPTS.slice();
    var cur = el.journalPrompt.textContent.replace("💡 今日话题：", "");
    var others = list.filter(function (p) { return p !== cur; });
    var next = others[Math.floor(Math.random() * others.length)];
    el.journalPrompt.textContent = "💡 换个话题：" + next;
  });
  function renderJournalHistory() {
    el.journalHistory.innerHTML = "";
    var keys = Object.keys(state.journal).sort().reverse();
    if (keys.length === 0) {
      el.journalHistory.innerHTML = '<div class="jh-empty">还没有日记，写下第一篇吧 ✍️</div>';
      return;
    }
    keys.forEach(function (k) {
      var text = state.journal[k];
      var item = document.createElement("div");
      item.className = "jh-item";
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.innerHTML =
        '<span class="jh-date">' + k + '</span>' +
        '<span class="jh-preview">' + (text.replace(/\s+/g, " ").slice(0, 40) || "(空)") + '</span>' +
        '<span class="jh-count">' + wordCount(text) + ' 词</span>';
      item.addEventListener("click", function () {
        editDate = k;
        renderWriting();
        el.journalInput.focus();
      });
      item.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); editDate = k; renderWriting(); el.journalInput.focus(); }
      });
      el.journalHistory.appendChild(item);
    });
  }

  /* ================= 主题 ================= */
  function applyTheme() {
    var root = document.documentElement;
    root.setAttribute("data-theme", themeStore);
    var isDark = themeStore === "dark" ||
      (themeStore === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    el.theme.textContent = isDark ? "☀️" : "🌙";
    el.theme.setAttribute("aria-label", isDark ? "切换到浅色模式" : "切换到深色模式");
  }
  el.theme.addEventListener("click", function () {
    var isDark = document.documentElement.getAttribute("data-theme") === "dark" ||
      (themeStore === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    themeStore = isDark ? "light" : "dark";
    try { localStorage.setItem(THEME_KEY, themeStore); } catch (e) {}
    applyTheme();
  });
  if (window.matchMedia) {
    try { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme); } catch (e) {}
  }

  /* ================= Toast ================= */
  var toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove("show"); }, 2600);
  }

  /* ================= 重置 ================= */
  el.reset.addEventListener("click", function () {
    if (!window.confirm("确定要清空全部学习进度吗？此操作无法撤销。")) return;
    state = { v: 2, vocab: {}, vocabDaily: {}, reading: {}, shadow: {}, journal: {}, days: {}, settings: {} };
    store.save();
    switchView("today");
    showToast("已重置全部进度，从今天重新开始吧！");
  });

  /* ================= 跨天 ================= */
  setInterval(function () {
    if (document.hidden) return;
    var last = el.headerDate.dataset.day;
    var now = todayKey();
    if (!last) { el.headerDate.dataset.day = now; return; }
    if (last !== now) {
      el.headerDate.dataset.day = now;
      editDate = null;
      switchView(currentView);
    }
  }, 30000);

  /* ================= 启动 ================= */
  el.headerDate.dataset.day = todayKey();
  applyTheme();
  switchView("today");
})();
