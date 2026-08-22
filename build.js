#!/usr/bin/env node
/* 构建脚本：src/ → 单文件 index.html */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const SRC = path.join(ROOT, "src");

function read(p) { return fs.readFileSync(path.join(SRC, p), "utf8"); }
function readJSON(p) { return JSON.parse(read(p)); }

/* ---------- 数据校验 ---------- */
const errors = [];
const vocab = readJSON("vocab.json");
const passages = readJSON("passages.json");
const sentences = readJSON("sentences.json");
const prompts = readJSON("prompts.json");

const seen = new Set();
vocab.forEach((x, i) => {
  if (!x.w || !x.p || !x.m || !x.e) errors.push(`vocab[${i}] 缺字段`);
  if (seen.has(x.w)) errors.push(`vocab 重复单词: ${x.w}`);
  seen.add(x.w);
});
passages.forEach((p, i) => {
  if (!p.id || !p.level || !p.title || !p.text || !Array.isArray(p.questions)) {
    errors.push(`passages[${i}] 结构不完整`);
  }
  if (p.questions && p.questions.length !== 4) errors.push(`${p.id} 题目数应为 4`);
  p.questions && p.questions.forEach((q, qi) => {
    if (!q.q || !Array.isArray(q.options) || q.options.length !== 3 ||
        typeof q.answer !== "number" || q.answer < 0 || q.answer > 2) {
      errors.push(`${p.id} 第${qi + 1}题结构错误`);
    }
  });
});
if (sentences.length === 0) errors.push("sentences 为空");
sentences.forEach((s, i) => { if (!s.e || !s.c) errors.push(`sentences[${i}] 缺字段`); });
if (prompts.length === 0) errors.push("prompts 为空");

if (errors.length) {
  console.error("数据校验失败：\n" + errors.join("\n"));
  process.exit(1);
}
console.log(`数据校验通过：${vocab.length} 词 / ${passages.length} 篇短文 / ${sentences.length} 句 / ${prompts.length} 条提示`);

/* ---------- 组装 ---------- */
let html = read("template.html");
const css = read("style.css");
const js = read("app.js");

const data = JSON.stringify({ vocab, passages, sentences, prompts });
html = html.replace("/*__CSS__*/", css);
html = html.replace("/*__DATA__*/", data);
html = html.replace("/*__JS__*/", js);

const out = path.join(ROOT, "index.html");
fs.writeFileSync(out, html);
console.log(`已生成 ${out}（${(fs.statSync(out).size / 1024).toFixed(1)} KB）`);
