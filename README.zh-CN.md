<div align="center">

# muse-ai-second-brain

**给 Muse 的第二大脑空间模板——把这个仓库发给你的 Muse，它把空间建好，再按你的记忆灌装内容。**

[English](README.md) · [在线预览](https://saulships.github.io/muse-ai-second-brain/) · [安装说明](INSTALL.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/saulships/muse-ai-second-brain)](https://github.com/saulships/muse-ai-second-brain/releases)
[![CI](https://github.com/saulships/muse-ai-second-brain/actions/workflows/ci.yml/badge.svg)](https://github.com/saulships/muse-ai-second-brain/actions/workflows/ci.yml)
[![Pages](https://github.com/saulships/muse-ai-second-brain/actions/workflows/pages.yml/badge.svg)](https://saulships.github.io/muse-ai-second-brain/)

<img src="assets/screenshot-notes.png" width="200" alt="笔记">
<img src="assets/screenshot-graph.png" width="200" alt="知识图谱">
<img src="assets/screenshot-inbox.png" width="200" alt="待整理">
<img src="assets/screenshot-ask.png" width="200" alt="问答查证">

</div>

多数知识库模板只给空文件夹，等你自己填。这个仓库给的是一个能用的空间，加上你的 Muse 在你的账号里一比一重建它所需的全部说明——然后按它已经了解的你来灌装：目标、项目、材料和偏好，切成证据卡，可以按症状搜、顺着双链找到相关卡片、在真实工作里复用。

## 快速开始

把这一句发给你的 Muse：

> 读 https://github.com/saulships/muse-ai-second-brain，按它给我建这个第二大脑空间，再按 SEED-FROM-MEMORY.md 用我的记忆灌装。

你的 Muse 会先审查代码（无网络请求、无密钥、无依赖），按 `SPEC.md` + `space/` 建全栈空间、跑完 `INSTALL.md` 的验收清单，最后才问你可以从记忆里导入什么。敏感内容未经你确认绝不导入。

手边没有 Muse？[打开在线预览](https://saulships.github.io/muse-ai-second-brain/)，或本地运行：

```bash
node scripts/serve.js   # 然后打开 http://127.0.0.1:4173/space/
npm test                # 核心与 actions 测试
```

## 功能

| | |
| --- | --- |
| **知识图谱** | 按 Obsidian 对齐的力导向图谱（Canvas2D + Web Worker，零依赖）：双链连线、未解析虚线节点、1–5 跳局部图谱、领域配色、力学面板实时调参 |
| **双链与反链** | `[[目标]]`、别名、标题、块引用、嵌入；反链分组、未链接提及、改名同步更新链接、点断链直接建笔记 |
| **待整理** | Muse 新写的卡先等你确认，确认后才进笔记库、图谱和计数 |
| **问答查证** | 只用你自己的笔记回答，带编号摘录和可点出处；没有依据就明说没有 |
| **知识体检** | 孤立、断链、无标签、过期、近重复——每项都有一键修复 |
| **搜索** | BM25 检索含别名扩展、命中原因与片段；`tag:` / `topic:` / `is:` 过滤语法 |
| **数据与备份** | JSON/Markdown 导入导出、快照恢复、回收站恢复 |
| **按记忆灌装** | `SEED-FROM-MEMORY.md` 把 Muse 了解的你切成证据卡，敏感内容先经你确认 |

## 设计理念

当场捕获 → 证据卡（原文 + 来源）→ 按症状找、不按文件夹找 → 核对原文 → 顺双链扩展 → 确认复用。北极星指标：最近十件真实交付里，有几件用到了七天前的证据？

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `SPEC.md` | 空间完整规格：数据模型、actions、页面、界面数字、验收清单 |
| `INSTALL.md` | 给接收方 Muse 的逐步搭建说明 |
| `SEED-FROM-MEMORY.md` | 如何把记忆切成证据卡——含确认关口 |
| `space/` | 参考实现：前端界面、核心逻辑、服务端 actions、数据结构 |
| `space/demo/` | 8 条通用示例笔记，明确标记、一键清空 |
| `scripts/` · `tests/` | 本地预览、数据校验、核心与 actions 测试 |

<details>
<summary><b>功能细节与版本记录</b></summary>

## 怎么安装

把这一句发给你的 Muse：

> 读 https://github.com/saulships/muse-ai-second-brain，按它给我建这个第二大脑空间，再按 SEED-FROM-MEMORY.md 用我的记忆灌装。

你的 Muse 会先审查代码（无网络请求、无密钥、无依赖），按 `SPEC.md` + `space/` 建全栈空间、发布 actions、跑完 `INSTALL.md` 的验收清单，最后才问你可以从记忆里导入什么。敏感内容未经你确认绝不导入。

## 功能

- **知识图谱（v0.9，按 Obsidian 原码对齐）**：仍只用 Canvas2D + Web Worker，不引入 PIXI/WebGL2/WASM。图谱边只来自正文 `[[ ]]` 与嵌入；链接按 vault 路径解析（大小写不敏感、可省略 `.md`、支持 `./` 与 `../` 相对路径、同目录优先再取较短路径）；节点半径用 Obsidian 的 `max(8, min(3 * sqrt(weight + 1), 30))`，局部按跳数权重、全局按出入度；A↔B 双向只画一条线；`showOrphans:false` 对孤立局部焦点同样移除；筛选、跳数、领域切换走 `setData()` 增量更新，不重建画布、不重置位置。局部图谱有五个独立开关（前向链接、后向链接、邻居互链、孤立笔记、未解析链接），与全局的孤立/未解析开关互不串；力导向参数、缩放平移拖拽与力学面板保留。
- **待整理（v0.8.3）**：Muse 新生成的卡片用 `addnote({..., status: "inbox"})` 写入，单独出现在主导航「待整理」页（侧栏、「笔记」旁的一级页签、底部页签带数量徽标，命令面板也可直达），不会混进笔记库、图谱、体检和领域计数。每张卡显示摘要、领域标签、来源与「引用 N 篇已有笔记」；可单张或批量「入库 / 删除」，删掉的进回收站，恢复时回到待整理。新建改为先开空白草稿、保存才写库，默认领域「未分类」，头部重复的加号入口已去掉；标签排不再重复领域，也不显示全员都有的标签。
- **界面统一（v0.6.1）**：按钮 / 输入框 / 下拉 / 芯片统一高度，下拉自绘箭头；`[[` 补全、悬停预览、更新链接弹窗、命令面板等二级菜单全部重做；自绘滚动条（含深色）；子页顶部统一返回条；知识图谱标签避让不再叠字，手机上也不挤成一团。
- **双链（v0.8.3 收敛）**：全库双链视图并入「知识图谱」（连线与未解析节点）与「知识体检」（断链一键创建）；单篇双链视图留在笔记详情弹层——出链、按来源分组的反链、未链接提及、潜在链接、关联建议都可在弹层里直接操作。
- **双链（v0.4，按桌面 Obsidian 实机对照对齐）**：`[[目标]]`、`[[目标|显示文本]]`、
  `[[目标#标题]]`、`[[目标#^块ID]]`、`![[嵌入]]` 全支持；出链面板带目标领域与上下文；
  反链面板按来源笔记分组、每条提及一张卡片并高亮提及处，可筛选、排序、显示更多上下文；
  「提到当前文件名」「当前笔记中潜在的链接」两个分区可逐条一键转双链；悬停链接弹出预览；
  `[[` 下拉模糊补全（键盘上下选择、`[[笔记#` 列出标题）；改名弹出「更新链接」对话框
  （总是更新 / 仅此一次 / 不做更新）；点断链直接建笔记。
- **笔记**：BM25 检索含别名扩展、命中原因、片段与高亮；`tag:` `topic:` `is:star|orphan|stale|empty` 过滤语法；领域/标签/收藏筛选；`[[双链]]`、反链、未链接提及一键转双链、类型关联与关联建议；Markdown 渲染；可编辑全文；回收站可恢复。
- **知识图谱**：可拖拽、平移、缩放，按领域着色，孤立空心，未解析链接虚线空心；全局图谱按领域筛选、显示/隐藏孤立与未解析节点；局部图谱支持 1–5 跳与五个独立开关，焦点节点加外环。
- **知识体检**：孤立、断链、无标签、空正文、未核对、疑似重复，每条一键处理。
- **问答**：只根据你自己的笔记回答，带可点击的编号原文摘录和出处；没有依据就明说。不依赖外部 API Key。
- **数据与备份**：导入 JSON/Markdown、导出、快照与恢复、库报告；旧版字段自动映射，未知字段原样保留。
- **示例数据**：8 篇通用示例，手动导入、明确标注、一键清空。空库就是真实空状态。

主导航为「笔记」「知识图谱」「待整理」「知识体检」四个页签，打开即进笔记列表；「问答」仍是笔记页的查证子页（笔记操作行「问答」按钮、命令面板入口，子页顶部可返回笔记）。侧栏「工具」组放「数据与备份」「回收站」，两者均为带返回条的二级页。

## 设计理念：证据卡链路

现场捕获 → 证据卡（原文照录 + 来源）→ 按症状找回，而不是按文件夹 → 原文核对 → 顺着双链关联与复用。北极星指标：最近十次真实交付里，有几次用上了七天前的证据？只有你确认用过才算。

## 仓库结构

| 路径 | 内容 |
|---|---|
| `SPEC.md` | 空间完整规格：数据模型、全部 actions 入参出参、页面、UI 数字、验收清单 |
| `INSTALL.md` | 给接收方 Muse 的安装流程 |
| `SEED-FROM-MEMORY.md` | 如何把你的记忆变成证据卡，含同意关口 |
| `space/` | 参考实现：客户端 UI、核心逻辑、server actions、数据模型 |
| `space/js/graph.js` | 交互式知识图谱（Canvas2D + Worker，无依赖） |
| `space/js/graph-worker.js` | 图谱力导向模拟 Worker（与 Obsidian sim.js 同参数） |
| `space/demo/` | 8 篇通用示例 |
| `scripts/` | `serve.js` 本地预览、`verify-data.js` 数据校验、`check-css-sync.js` |
| `tests/` | 核心逻辑与 actions 测试（`npm test`，84 项） |

## 不用 Muse 先预览

```
node scripts/serve.js      # 然后打开 http://127.0.0.1:4173/space/
npm run verify:data        # 校验 data/notes.json 导入后不丢任何字段
npm test                   # 84 项测试
```

参考版数据存在浏览器本地；正式空间走 server actions 存服务端。仓库根目录的
`data/notes.json` 可在「数据与备份」页一键导入。

## 界面

按 [muse-ai-ui](https://github.com/saulships/muse-ai-ui) 设计系统（MIT）的 Muse 风格：移动端路由页大标题页头、图标底栏、桌面侧栏、底部弹层、深色模式、36/44px 单行按钮。

## 许可与声明

MIT © saulships。非官方社区项目，与 Meta 无隶属或背书关系；仓库不含 Meta 品牌素材。见 `NOTICE.md`。

</details>

## 参与贡献

欢迎提 Issue 和 PR，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

MIT © saulships。非官方社区项目，与 Meta 无关联、未获其背书。见 [NOTICE.md](NOTICE.md)。
