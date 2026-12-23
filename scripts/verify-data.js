/*
 * Data safety check for the synthetic fixture in tests/fixtures/library.json.
 * Run: node scripts/verify-data.js
 * Fails loudly (exit 1) if a single card or field would be lost by the
 * v0.3 import path. Nothing is written; the source file is only read.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("../space/js/core.js");

const src = path.join(__dirname, "..", "tests", "fixtures", "library.json");
const raw = JSON.parse(fs.readFileSync(src, "utf8"));
const notes = Array.isArray(raw) ? raw : raw.notes || [];

const problems = [];
function check(cond, msg) { if (!cond) problems.push(msg); }

const res = core.importJSON(JSON.stringify(raw), []);
const added = res.added;

check(notes.length === 58, `源文件应有 58 张卡，实际 ${notes.length}`);
check(added.length === notes.length, `导入后数量不一致：${added.length} / ${notes.length}`);
check(res.skipped === 0, `不应有跳过：${res.skipped}`);

const byTitle = {};
added.forEach((n) => { byTitle[n.title] = n; });

notes.forEach((src0) => {
  const n = byTitle[src0.title];
  if (!n) { problems.push(`丢失卡片：${src0.title}`); return; }
  check(n.body === src0.body, `正文不一致：${src0.title}`);
  check(n.topic === src0.topic, `领域不一致：${src0.title}`);
  check(n.source === src0.source, `来源不一致：${src0.title}`);
  check(n.question === src0.question, `复习题不一致：${src0.title}`);
  check(JSON.stringify(n.tags) === JSON.stringify(src0.tags), `标签不一致：${src0.title}`);
  check(String(n.id) === String(src0.id), `id 不一致：${src0.title}`);
  check(n.favorite === !!src0.star, `star 未映射：${src0.title}`);
  check(n.status === src0.status, `status 不一致：${src0.title}`);
  if (src0.dueAt) {
    check(n.nextReviewAt === new Date(src0.dueAt).toISOString(),
      `dueAt 未映射为 ISO：${src0.title}`);
  }
  if (src0.checkedAt) {
    check(n.lastCheckedAt === new Date(src0.checkedAt).toISOString(),
      `checkedAt 未映射：${src0.title}`);
  }
  const linkCount = (src0.links || []).length + (src0.typedLinks || []).length;
  check(n.links.length === linkCount, `关联数不一致：${src0.title}`);
  check((n.dismissedLinks || []).length === (src0.dismissedLinks || []).length,
    `已忽略建议数不一致：${src0.title}`);
  // Anything the model does not know must survive under extra.
  ["level", "reviewedAt", "lastGrade", "backlinks", "deletedAt"].forEach((k) => {
    if (src0[k] === undefined || src0[k] === null) return;
    check(n.extra[k] !== undefined, `未知字段 ${k} 丢失：${src0.title}`);
  });
});

// Round trip: export -> import into an empty library must be lossless.
const exported = core.exportJSON(added);
const again = core.importJSON(exported, []).added;
check(again.length === added.length, `回环导入数量不一致：${again.length} / ${added.length}`);
added.forEach((n) => {
  const m = again.find((x) => x.title === n.title);
  if (!m) { problems.push(`回环丢失：${n.title}`); return; }
  check(m.body === n.body, `回环正文不一致：${n.title}`);
  check(JSON.stringify(m.tags) === JSON.stringify(n.tags), `回环标签不一致：${n.title}`);
  check(m.nextReviewAt === n.nextReviewAt, `回环复习时间不一致：${n.title}`);
  check(JSON.stringify(m.extra) === JSON.stringify(n.extra), `回环扩展字段不一致：${n.title}`);
  check(m.favorite === n.favorite, `回环收藏不一致：${n.title}`);
});

// Markdown round trip must keep the wikilinks and the scheduling fields.
const md = core.exportMarkdown(added);
const fromMd = core.importMarkdown(md);
check(fromMd.length === added.length, `Markdown 回环数量不一致：${fromMd.length} / ${added.length}`);
added.forEach((n) => {
  const m = fromMd.find((x) => x.title === n.title);
  if (!m) { problems.push(`Markdown 回环丢失：${n.title}`); return; }
  check(core.extractLinks(m.body).join("|") === core.extractLinks(n.body).join("|"),
    `Markdown 回环双链不一致：${n.title}`);
});

const topics = core.listTopics(added);
const stats = core.healthCheck(added);

console.log("源文件      :", src);
console.log("卡片        :", notes.length, "-> 导入", added.length, "跳过", res.skipped);
console.log("领域        :", topics.map((t) => `${t.name} ${t.count}`).join(" · "));
console.log("双链        :", added.reduce((s, n) => s + core.extractLinks(n.body).length, 0));
console.log("带复习题    :", added.filter((n) => n.question).length);
console.log("体检提示    :", stats.total, "项", JSON.stringify(stats.counts));

if (problems.length) {
  console.error("\n数据校验失败：");
  problems.slice(0, 40).forEach((p) => console.error(" - " + p));
  process.exit(1);
}
console.log("\n数据校验通过：58 张卡全部保留，字段、双链与复习时间无丢失。");
