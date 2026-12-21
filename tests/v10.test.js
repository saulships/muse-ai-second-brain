"use strict";
/* v0.8.2 acceptance tests: strip non-essential helper copy.
   说明性小字、教程式提示与脚注不再出现在主界面；计数、元数据、图例、
   悬停信息和错误提示保留。 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "space", "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "space", "css", "app.css"), "utf8");

ok("explanatory helper copy is gone from every page", () => {
  const banned = [
    "Muse 新生成的卡片会出现在这里",
    "确认后进笔记库，删除的进回收站",
    "拖动节点或空白处，滚轮缩放",
    "双击空白处适应窗口",
    "点任意一篇，看它的出链",
    "彻底删除不可撤销，执行前会自动留一份快照",
    "体检只报事实，不自动改你的库",
    "查证：只引用知识库原文段落并标注出处",
    "空心圈是没有双链的孤立笔记",
    "局部图谱只看 ",
    "参数与 Obsidian 一致，改动后实时重新布局",
    "导入不会覆盖同名笔记",
    "导入、彻底删除、清空示例前会自动留快照",
    "链接到标题",
    "正文里输入 [[ 就能补全别的笔记",
    "还没有笔记。到「笔记」新建或导入后再看双链",
    "正文里没有提到别的笔记标题",
    "库是干净的"
  ];
  banned.forEach((s) => assert.ok(!app.includes(s), "leftover helper copy: " + s));
});

ok("page-level summary paragraphs are gone", () => {
  const matches = app.match(/class="sb-summary\b/g) || [];
  assert.strictEqual(matches.length, 0, "no page-level summary line may remain");
  assert.ok(!app.includes("sb-summary-stats"));
});

ok("graph tip is hover-only and hidden when empty; meta line keeps only counts", () => {
  assert.ok(app.includes('<div class="sb-graph-tip" id="graph-tip"></div>'));
  assert.ok(app.includes('if (!n) return "";'));
  assert.ok(app.includes('return n.title + " · 未解析链接";'));
  assert.ok(css.includes(".sb-graph-tip:empty { display: none; }"));
  assert.ok(!/HINT\s*=/.test(app));
  assert.ok(app.includes('" · " + data.edges.length + "条链接"'));
  assert.ok(app.includes('"（" + pairN + "对节点）"'));
  assert.ok(!app.includes("条双链</p>"));
});

ok("placeholders are short labels instead of syntax cheatsheets", () => {
  assert.ok(app.includes('placeholder="搜索笔记"'));
  assert.ok(app.includes('placeholder="输入问题"'));
  assert.ok(!app.includes('placeholder="筛选双链"'));
  assert.ok(!app.includes("placeholder=\"搜索：关键词"));
  assert.ok(!app.includes("placeholder=\"筛选：笔记标题"));
});

console.log("\n" + passed + " tests passed");