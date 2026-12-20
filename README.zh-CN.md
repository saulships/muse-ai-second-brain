# muse-ai-second-brain

**给 Muse 的第二大脑空间模板——把这个仓库发给你的 Muse，它会把空间建好，并按你的记忆灌装内容。**

[English](README.md)

<p><img src="assets/screenshot-today.png" width="240" alt="Today"> <img src="assets/screenshot-note.png" width="240" alt="Note detail"> <img src="assets/screenshot-review.png" width="240" alt="Review"></p>
多数知识库模板只给空文件夹，等你自己填。这个仓库给的是一个能用的空间，加上你的 Muse 在你的账号里一比一重建它所需的全部说明——然后按它已经了解的你来灌装：你的目标、项目、材料和偏好，切成证据卡，可以按症状搜、赶在遗忘前复习、在真实工作里复用。

## 怎么安装

把这一句发给你的 Muse：

> 读 https://github.com/saulships/muse-ai-second-brain，按它给我建这个第二大脑空间，再按 SEED-FROM-MEMORY.md 用我的记忆灌装。

你的 Muse 会先审查代码（无网络请求、无密钥、无依赖），按 `SPEC.md` + `space/` 建全栈空间、发布 actions、跑完 `INSTALL.md` 的验收清单，最后才问你可以从记忆里导入什么。敏感内容未经你确认绝不导入。

## 功能

- **今日**：真实计数（待复习、收件箱、待核对、近 7 天复用）、症状搜索、快速捕获。
- **收件箱**：粘贴任何材料，规则建议标题/领域/标签/关联，确认后才入库。
- **笔记**：症状检索含别名扩展、命中原因和高亮；领域/标签/收藏筛选；`[[双链]]`、反链、图谱；回收站可恢复；Markdown 与 JSON 导入导出往返。
- **复习**：先回忆后揭晓，三档评分改期（1 天/3 天/7 天+），错题列表。
- **问答**：只根据你自己的笔记回答，带编号原文摘录和出处；没有依据就明说。不依赖外部 API Key。
- **示例数据**：8 篇通用示例，手动导入、明确标注、一键清空。空库就是真实空状态。

## 设计理念：证据卡链路

现场捕获 → 证据卡（原文照录 + 来源 + 回忆题）→ 按症状找回，而不是按文件夹 → 原文核对 → 错因复习 → 确认复用。北极星指标：最近十次真实交付里，有几次用上了七天前的证据？只有你确认用过才算。

## 仓库结构

| 路径 | 内容 |
|---|---|
| `SPEC.md` | 空间完整规格：数据模型、全部 actions 入参出参、页面、UI 数字、验收清单 |
| `INSTALL.md` | 给接收方 Muse 的安装流程 |
| `SEED-FROM-MEMORY.md` | 如何把你的记忆变成证据卡，含同意关口 |
| `space/` | 参考实现：客户端 UI、核心逻辑、server actions、数据模型 |
| `space/demo/` | 8 篇通用示例 |
| `tests/` | 核心逻辑与 actions 测试（`npm test`） |

## 不用 Muse 先预览

在仓库根目录起静态服务（如 `python3 -m http.server`）后打开 `space/index.html`。参考版数据存在浏览器本地；正式空间走 server actions 存服务端。

## 界面

按 [muse-ai-ui](https://github.com/saulships/muse-ai-ui) 设计系统（MIT）的 Muse 风格：移动端路由页大标题页头、图标底栏、桌面侧栏、底部弹层、深色模式、36/44px 单行按钮。

## 许可与声明

MIT © saulships。非官方社区项目，与 Meta 无隶属或背书关系；仓库不含 Meta 品牌素材。见 `NOTICE.md`。
