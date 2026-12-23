# Changelog

## [Unreleased]

### Removed
- 移除随包的个人库数据 `data/notes.json`：模板不再包含任何真实个人卡片。首次打开与「导入示例数据」改用 `space/demo/demo-notes.json` 的 8 条示例；测试与 `verify:data` 改用合成夹具 `tests/fixtures/library.json`（58 张合成卡、74 条双链）；`.gitignore` 忽略 `data/notes.json` 防误提交。

## [0.9.0] — 2026-12-21

知识图谱按 Obsidian 原码口径对齐：链接数据、路径解析、局部节点大小、双向边绘制、孤立节点过滤和增量更新全部改齐。58 张真实卡与数据模型不动。

### Changed
- `core.graphData()` 的图谱边只来自正文 `[[ ]]` 与嵌入（含 frontmatter 里的 `[[ ]]`），不再把 `typedLinks` 关系卡当图谱边；所有边 `type` 统一为 `wiki`。
- 链接按 vault 路径解析：新增可选 `note.path`，未填时退回标题；大小写不敏感、省略 `.md`、支持 `./` 与 `../` 相对路径、路径后缀和同名消歧（同目录优先，再取较短路径）；未解析链接去掉 `.md` 后缀。
- 自链保留在图谱数据里并给节点权重 +2，但孤立判定不计自链；`showOrphans:false` 对局部焦点与缺失笔记 stub 一视同仁，没有连到其他保留节点就移除；返回边会过滤掉已移除节点。
- `graph.js` 节点半径改用 Obsidian 同一函数 `max(8, min(3 * sqrt(weight + 1), 30))`：局部图谱按跳数权重（焦点 30、逐跳递减），全局图谱按出入度；A↔B 双向边按 id 规则只画一条；去掉关系类型配色。
- `Graph` 新增 `setData()`：保留同名节点的坐标、速度、钉住状态、悬停与拖拽引用；新节点围绕已存在的邻居落点；Worker 新增 `data` 消息复用旧节点并重建连线，画布与视口不重建。
- 图谱页局部与全局的「孤立笔记」「未解析链接」拆成独立状态（`graphLocalShowOrphans` / `graphLocalHideUnresolved` 与全局开关互不串）；局部视图补齐五个开关：前向链接、后向链接、邻居互链、孤立笔记、未解析链接；筛选、跳数、领域切换只调用 `graph.setData()`，不再重建页面。
- 文案口径：摘要行改为 `N个节点（M个未解析）· K条链接（P对节点）`（无双向对时省略括号），节点悬停改为 `N条链接`；空图（0个节点）正常显示。

### Added
- `tests/v12.test.js` 8 项：图谱边排除 typedLinks、路径/大小写/相对路径/同名消歧解析、自链权重与孤立判定、孤立焦点与 stub 移除、真实库 74 条链接=71 对节点、渲染器尺寸/单向绘制/setData 静态断言、Worker 增量 data 消息保位、页面局部开关隔离与增量刷新接线。
- `tests/v08.test.js`、`tests/v10.test.js` 同步新口径。

### Verified
- `npm test` 84 项全过；`npm run verify:data` 58 张卡 / 74 条有向链接 / 0 断链 / 1 孤立；`npm run check:css` 通过。
- 内置浏览器实测：全局图谱摘要 `58个节点 · 74条链接（71对节点）`；关孤立笔记后 57 个节点，再开恢复 58；领域切 Linux 为 23 个节点 / 26 条链接；进入局部图谱后全局孤立开关不影响局部，五个开关独立；局部中心 `数据结构 · 老师点名补漏考点` 为 4 个节点 / 4 条链接（3对节点），前向/后向关掉只剩中心，再关孤立笔记变 0 个节点空图，重新打开恢复；全程 `#graph-canvas` 为同一 DOM 节点，控制台 0 报错。

## [0.8.3] — 2026-12-21

导航再重排：去掉与知识图谱重复的独立「双链」页，把「待整理」「知识体检」升为主导航一级页，导航稳定为四项。58 张真实卡与数据模型不动。

### Changed
- 主导航 `TABS` 改为「笔记 / 知识图谱 / 待整理 / 知识体检」四项；桌面侧栏「第二大脑」组与移动端底栏同源，移动端底栏给「待整理」加数量徽标。
- 侧栏「工具」组改为「数据与备份 / 回收站」，两者仍是带「返回笔记」条的二级页（`state.sub`）。
- 删除独立双链页（`renderLinks` / `renderLinksNote` / `lk*` 及 `linksPick` / `linksQ` / `linksSort` 状态），全库双链看「知识图谱」，断链处理看「知识体检」，单篇双链仍留在笔记详情弹层；`core.linkReport` 保留。
- 图谱未解析节点提示改为「可在知识体检的断链里创建」；命令面板去掉「双链」命令，待整理 / 知识体检 / 知识图谱统一走 `goTab()`。
- 笔记页操作行收敛为「新建 / 问答 / 导出 / 回收站」，不再重复放待整理与体检入口。
- 清理双链页专用 CSS（`.sb-lk-*`、`.sb-summary*`、`.sb-stat`、`.sb-links-panel`）与「筛选双链」占位符；新增 `.sb-tab-badge`。

### Added
- `tests/v11.test.js` 4 项：四项主导航与双链页清理、待整理/知识体检为无返回条的一级页、导航/工具组/笔记操作行/命令面板接线、断链提示与死样式清理。
- `tests/v09.test.js`、`tests/v10.test.js`、`tests/v07.test.js` 同步新导航口径。
- `README.md` / `README.zh-CN.md` 更新导航说明与测试计数（76 项）。

### Verified
- `npm test` 76 项全过；`npm run verify:data` 58 张卡 / 74 双链 / 0 断链 / 1 孤立；`npm run check:css` 通过。
- 内置浏览器实测：桌面侧栏四项主导航与工具两项高亮正确；知识图谱、待整理、知识体检均为无返回条一级页；数据与备份、回收站、问答子页返回条正常；命令面板无「双链」；局部图谱跳转正常；390px 宽度下底部四页签无横向溢出；控制台 0 报错。

## [0.8.2] — 2026-12-21

界面去注释：删掉各页面非必要的说明性小字、教程式提示和脚注，只留功能标签、计数、元数据、图例与操作结果。58 张真实卡与数据模型不动。

### Changed
- 待整理 / 回收站 / 知识体检 / 问答页去掉顶部说明段；空状态只留一句结论。
- 双链页去掉「点任意一篇…」操作说明，列表只留「N 篇」计数；空库提示缩短为「还没有笔记。」。
- 知识图谱去掉画布下方常驻操作教程、力学面板脚注「参数与 Obsidian 一致…」和节点摘要里的孤立圈/局部跳数说明；`#graph-tip` 默认留空并由 `.sb-graph-tip:empty` 隐藏，只在悬停节点时显示标题、领域、双链数与「未解析链接」。
- 数据与备份去掉导入行为说明与快照规则说明；保留库报告、本地占用、快照列表与「还没有快照。」。
- 编辑器去掉 `[[` 补全底部语法提示条；字数统计只留「字数 N」，不再附带快捷键说明。
- 搜索、双链筛选、问答输入框占位符改为「搜索笔记」「筛选双链」「输入问题」；链接面板空状态去掉操作教学。

### Added
- `tests/v10.test.js` 4 项：扫描禁止残留的说明文案、只允许双链指标行使用 `sb-summary`、图谱提示 hover-only、占位符短标签。
- `README.md` / `README.zh-CN.md` 测试计数更新为 72 项。

### Verified
- `npm test` 72 项全过；`npm run verify:data` 58 张卡 / 74 双链 / 0 断链 / 1 孤立；`npm run check:css` 通过。
- 内置浏览器逐页截图：笔记、双链、知识图谱、待整理、知识体检、数据与备份、回收站、问答不再出现说明性小字段落；图谱页悬停前后布局不跳动；控制台 0 报错。

## [0.8.1] — 2026-12-21

导航重排：把「知识图谱」升为一级页，「问答」降为笔记页的查证子页。58 张真实卡与数据模型不动。

### Changed
- 主导航 `TABS` 改为「笔记 / 双链 / 知识图谱」三项，底部移动端 tabbar 与桌面侧栏同步；
  「知识图谱」从侧栏工具组移出，点击导航始终回到全局图谱（清空 `graphCenter`）。
- 「问答」不再占一级页签：`state.sub === "ask"`，入口保留在笔记页操作行「问答」按钮
  （`#btn-qa`）与命令面板「查证问答」；问答页顶部有「返回笔记」返回条，`state.tab`
  仍为 `notes`，侧栏「笔记」保持高亮，页面标题显示「问答」。
- 侧栏「工具」组保留「待整理 / 知识体检 / 数据与备份」；「回收站」仍是笔记页入口的二级页。
- 知识图谱页去掉「返回笔记」返回条（`renderGraph()` 不再调用 `backBar()` / `bindBack()`）；
  笔记弹层「局部图谱」与命令面板「知识图谱」改为切到 `state.tab = "graph"`，局部图谱入口
  进入图谱页并按中心笔记展示局部图谱，侧栏高亮「知识图谱」。
- `render()` 路由：离开 `graph` 页签即停止并释放 `Graph` 实例；先匹配 `sub` 子页
  （inbox / ask / trash / health / data），再匹配 `tab`（graph / links / notes）。

### Added
- `tests/v09.test.js` 3 项：一级页签与工具组、问答子页入口与返回条、图谱一级页与局部图谱跳转。
- `README.md` / `README.zh-CN.md` 更新页面口径与测试计数（68 项）。

### Verified
- `npm test` 68 项全过；`npm run verify:data` 58 张卡 / 74 双链 / 0 断链 / 1 孤立；
  `npm run check:css` 通过。
- 内置浏览器实测：侧栏显示笔记 / 双链 / 知识图谱 + 工具组；知识图谱页无返回条、侧栏高亮；
  笔记页「问答」→ 问答子页（返回笔记、侧栏笔记高亮、输入与查证按钮俱在）→ 返回笔记；
  笔记弹层「局部图谱」→ 知识图谱页 1 跳局部图谱、侧栏高亮 → 点侧栏知识图谱回全局；
  命令面板「查证问答」→ 问答子页；控制台 0 报错。

## [0.8.0] — 2026-12-21

「关系图谱」：以较低的性能代价对齐 Obsidian 1.13.7 的图谱语义与手感，仍用
Canvas2D + Web Worker，不引入 PIXI / WebGL2 / WASM。58 张真实卡与数据模型不动。

### Added
- `space/js/graph-worker.js`：力导向模拟搬到 Worker（斥力 `−1000`、连线距离
  `250`、连线强度 `1 / min(度)`、中心力 `0.1`、碰撞半径 `60`、速度衰减 `0.6`、
  alpha 300 帧冷却到 `0.001`）；`init / forces / pin / unpin / reheat` 协议，
  位置用 `Float32Array` 转移回主线程；Worker 不可用时自动回退到同构的
  主线程内联模拟。
- `space/js/graph.js` 重写：自由世界坐标 + 首次 tick 后自动适应窗口（缩放范围
  `1/128–8`，滚轮平滑缩放、保持光标下世界点不动）；拖节点固定/释放、拖空白
  平移、双击空白适应；悬停高亮邻居、标签按 悬停→焦点→度数 排序避让；
  未解析链接节点画成虚线空心环；局部中心节点加 accent 外环并按 `weight` 渲染；
  标签在屏幕空间固定 12px，全局截断 15 字、局部图谱放宽到 26 字（区分
  「第1组/第2组…」）；构造时先黄金角螺旋铺点避免初始团聚。
- 图谱数据层 `core.graphData`：未解析 `[[目标]]` 变成虚拟节点
  （`id="unresolved:标题"`、`type:"unresolved"`，同标题合并、自链/重名跳过）；
  默认 `hideUnresolved:false`、`showTags` 不适用；领域/标签筛选时不混入未解析
  节点；局部图谱支持 `depth` 1–5、`localForelinks`、`localBacklinks`、
  `localInterlinks`；每跳扫描全部有向边并按层扩散，只保留遍历树边（开
  `localInterlinks` 才保留被保留节点间的全部边）；焦点权重 30，第 `hop` 层权重
  `30 - (30 / jumps) * hop`；中心不在 active 池时补一个空标题 stub 焦点。
- 图谱页 UI：全局模式有「全局图谱」胶囊、领域下拉、「适应」「力学」按钮、
  「孤立笔记 / 未解析链接」芯片；局部模式有「全局」按钮、中心标题胶囊、
  1–5 跳下拉、「前向链接 / 后向链接 / 邻居互链」芯片；可折叠「力学」面板含
  中心力 / 斥力 / 连线强度 / 连线距离四个滑块（实时 `setForces`、输出值、
  恢复默认、偏好写入 `prefs.graphForces`）；摘要行显示节点/双链数与未解析数；
  图例补充孤立空心圈与未解析虚线环。
- 笔记弹层底部新增「局部图谱」按钮：直接进入以该笔记为中心的局部图谱。
- `space/server/actions.js` 与 `app.js` 本地适配器 `actions.graph` 同步透传
  `localForelinks / localBacklinks / localInterlinks / hideUnresolved /
  showOrphans`。

### Fixed
- 本地适配器 `actions.graph` 原来只转发 `center/depth/topic/tag`，导致图谱页
  切换芯片后数据不联动；现已全量转发（v08 测试加断言防回归）。
- 关闭所有链接开关后局部图谱不应变成空画布：`showOrphans:false` 现在始终保留
  局部中心节点（即使 `deg=0`）。
- 图谱页切换深浅色时画布不重读主题：`Graph.refreshPalette()` 随主题切换刷新
  `colors` 并重绘；深色模式标签使用更亮的 `label` 色，保留实色 surface 光晕
  （`--sb-fill` 是半透明变量，不能直接当 `strokeStyle`）。
- 离开图谱页时主动 `graph.stop()` 释放 Worker / RAF / resize 监听。
- 主题按钮无障碍标签随主题切换（「切换到深色 / 切换到浅色」）；初始化时与
  深色偏好同步。

### Tests
- 新增 `tests/v08.test.js`（10 项）：未解析虚拟节点与 `hideUnresolved`、
  领域筛选不漏未解析、`showOrphans:false`、局部默认 1 跳与 2 跳权重、
  三个局部开关、焦点 stub、`actions.graph` 透传、Worker 在 Node 沙箱里的
  初值/分离/alpha 衰减/reheat 行为、Canvas2D+Worker 轻量栈断言、58 张真实卡
  全局 58 节点 74 边与局部中心。
- `v03.test.js`、`v07.test.js` 更新默认图谱期望（默认含未解析虚拟节点）。
- `npm test` 65 项全过（core 12、actions 8、v03 14、v04 12、v06 4、v07 5、
  v08 10）；`npm run verify:data`（58 张卡与 74 双链无丢失）与
  `npm run check:css` 照旧通过；内置浏览器实测全局 / 局部 1–2 跳 / 开关联动 /
  力学滑块与恢复默认 / 深浅色切换，控制台 0 报错。

## [0.7.0] — 2026-12-21

「待整理」：Muse 新生成的卡片写进 `status: "inbox"`，在独立页面里逐条或批量
确认入库、删除进回收站；同时修掉重复的新建入口、重复的标签排和点「+」直接
写库产生「未命名笔记」的问题。58 张真实卡与数据模型不动。

### Added
- 「待整理」子页（`state.sub === "inbox"`，`renderInbox()`）：只读
  `searchnotes({ query: "", status: "inbox" })`，按创建时间倒序。每张卡显示
  标题、两行摘要、领域 / 标签、来源与日期、「引用 N 篇已有笔记」（正文
  `[[...]]` 对照当前 active 标题去重计数），按钮「整理」与「删除」。
- 整理面板：点标题或「整理」打开编辑弹层（预填标题 / 领域 / 标签 / 来源 /
  正文，领域带已有领域下拉建议），主按钮「确认入库」= `updatenote({ status:
  "active" })` 并关闭弹层；标题改动时照常走 `linkrefs` →「更新链接」。
- 批量操作：卡片复选框 + 底部吸附批量条「已选 N 条 · 入库 / 删除」，
  顶部「全选 / 取消全选」。
- 入口：侧栏「工具」组「待整理」（带数量徽标）、笔记页操作行「待整理 N」、
  命令面板「待整理」；底栏仍只有 笔记 / 双链 / 问答 三个页签。
- 动作与字段：`deletenote` 记 `prevStatus`（inbox 或 active），`restorenote`
  按 `prevStatus` 恢复（缺省 active），`updatenote` 把状态改成 inbox / active
  时清掉 `prevStatus`，并拒绝未知状态值；确认入库时领域为空自动归「未分类」；
  `libraryreport` 增加 `inbox` 计数（「数据与备份」库报告同步显示待整理数）。

### Changed
- 统计口径：`core.js` 里双链、反链、未链接提及、潜在链接、`linkRefs`、
  `degreeMap`、`suggestLinkTargets`（`[[` 补全）、`graphData`、`linkReport`、
  `healthCheck`、`listTopics`、`listTags` 以及 `notedetail` / `linkpreview` 的
  目标解析全部只认 `status === "active"`；`searchAdvanced` 不传 `status` 时
  默认只搜 active（传 `"all"` 仍可取全部非回收站）；`exportJSON` 与
  Markdown 导出仍包含待整理卡片，不丢数据。
- 领域默认值：`core.createNote`、新建面板、断链建卡、`[[` 建卡默认领域从
  `"Inbox"` 改为 `"未分类"`（显式传入的 `"Inbox"` 等旧值仍兼容保留）。
- 新建流程：去掉头部重复的 `#btn-new`，只留笔记页操作行「＋ 新建」；点击后
  打开空白编辑面板，不写库，保存时才创建（标题与正文都空会提示「写点标题或
  正文再保存」），已存在的笔记编辑态不再带占位标题。
- 笔记页标签排去重：过滤掉与领域同名的标签，以及覆盖全部笔记的标签（如
  `#期末` 58/58）；笔记弹层与待整理卡片的标签同理不再重复领域名。

### Tests
- 新增 `tests/v07.test.js`（5 项）：待整理卡不进入 active 口径的搜索 / 双链 /
  图谱 / 体检 / 领域标签 / 预览，整理入库后出现；删除进回收站且恢复到待整理；
  未知状态被拒；空领域确认入库归「未分类」；58 张真实卡 58 active / 74 双链 /
  0 断链不变；UI 接线断言（待整理页、单一新建入口、空白草稿不预写库、标签排
  去重、样式类）。`v03.test.js` 两处按新默认领域改断言（显式 `"Inbox"` 保持）。
- `npm test` 55 项全过（core 12、actions 8、v03 14、v04 12、v06 4、v07 5）；
  `npm run verify:data` 与 `npm run check:css` 照旧通过。

## [0.6.1] — 2026-12-21

全站 UI 统一与双链体验收尾：不改数据模型、动作与页面结构，只修控件尺寸、
二级菜单、滚动条、图谱标签和列表换行。

### Changed
- 控件统一尺寸：普通 / 主按钮 40px（小号 32px、图标按钮 36px、芯片 28px），
  输入框 44px，下拉 40px（小号 32px）并改为自绘箭头；问答页、关联建议卡、
  数据与备份页、编辑页脚、更新链接弹窗里同排按钮不再高低不一。
- 「数据与备份」：「选择本地文件」改为真正的按钮（带上传图标），快照列表改为
  两行式条目（时间 + 原因/条数 + 恢复按钮）。
- 二级菜单重做：`[[` 补全下拉按编辑框可见区域定位、限高并加样式；悬停预览
  标题与字数改为上下排列；更新链接弹窗加说明行与模糊遮罩；命令面板加分组头、
  空结果态，方向键跳过分组头并自动滚动到选中项，英文提示换成中文；反链排序
  改为分段控件并同步选中态；图谱工具条去掉重复的「返回」。
- 自绘滚动条：Chromium 与 Firefox 双实现，含深色模式配色；标签行改为横向
  滚动并隐藏滚动条；全站补齐 focus-visible 焦点环和侧栏 / 卡片悬停态。
- 子页（图谱 / 体检 / 数据 / 回收站）顶部加「← 返回笔记」，侧栏正确高亮；
  笔记页操作行加图标；编辑态头部「取消编辑」改为「返回查看」小按钮，不再与
  关闭按钮出现两个 X；收藏星标有已收藏态；问答徽章改用独立的状态色。
- 列表行允许换行：标题与摘要最多 2 行并带省略号（原来被按钮的 nowrap 硬截断），
  双链页的目标 / 来源行同样正常换行。
- 知识图谱：节点限制在画布内并按画布面积缩放斥力（手机尺寸不再挤成一团）；
  标签按度数优先、四个方位尝试避让并加底色描边，不再叠字；悬停邻域强制显示。

### Tests
- 没有新增功能逻辑，仍是 50 项测试（core 12、actions 8、v03 14、v04 12、v06 4）；
  `npm run verify:data` 与 `npm run check:css` 照旧通过。

## [0.6.0] — 2026-12-21

新增独立的「双链」页签（排在「笔记」与「问答」之间，图标为链环）：一页看全库
链接结构，点进任意一篇看它的出链、反链、未链接提及和潜在链接。数据模型与
58 张卡一字未动，v0.5 的全部能力照旧。

### Added
- 「双链」页签（底栏与侧栏）。
- 全库总览：摘要行（全库篇数、双链处数、覆盖率、类型关联、断链、孤立）、筛选框
  （按笔记标题、链接目标或来源实时过滤）、排序芯片（反链最多 / 出链最多 /
  按标题）、全库 58 行列表——每行显示领域、出链数与反链数、前三个链接目标
  （`→`）和前三篇来源笔记（`←`）及总数，另有孤立、断链标记。
- 单篇双链视图：点任意一行进入。顶部是「← 全部双链」「打开笔记」、笔记标题、
  领域 / 出链 / 反链 / 未链接提及 / 潜在链接芯片；下面复用 v0.4 的双链面板
  （当前笔记中的链接、链接当前文件、提到当前文件名、当前笔记中潜在的链接、
  关联建议）。页内点链接目标直接切到那一篇的双链视图，不弹层。
- 双链页与笔记弹层共用同一套面板行为：分区折叠、反链筛选 / 排序 / 显示更多
  上下文 / 全部折叠、逐条转双链、悬停预览、关联建议确认 / 忽略 / 稍后。
- `core.linkReport(notes)` 与动作 `linkreport`（无入参）：返回全库链接报告
  `{notes, links, typed, covered, orphans, broken, per}`。
- 命令面板新增「双链」命令。

### Changed
- `openNote` 里的链接面板绑定抽成共用的 `bindLinkPanel(root, ctx)`，弹层与
  双链页共用；`linkPanelHtml(d, n, opts)` 第三参 `opts.outline === false` 时
  不渲染大纲（双链页不需要，弹层照旧）。
- 反链筛选框与宿主 id 改为 `data-bl-filter` / `data-bl-host`，避免双链页与
  弹层同时在 DOM 时 id 冲突。
- 样式：`.sb-lk-row` 截断长文本，双链总览不再横向溢出；摘要行按统计项不拆行。

### Tests
- 新增 `tests/v06.test.js`（4 项）：空库全零、计数与孤立 / 断链目标、真实
  58 卡库的核对值、`linkreport` 与 `notedetail` 一致并剔除回收站。
- 测试 46 → 50 项（core 12、actions 8、v03 14、v04 12、v06 4）。

## [0.5.0] — 2026-12-21

只留「笔记」和「问答」两个页签：去掉「今日」「收件箱」「复习」三个模块及其
直接牵连的动作、过滤器、体检项和样式。双链能力（v0.4 全部内容）与 58 张卡
的数据模型一字未动，旧数据导入后 `question`、`nextReviewAt` 等字段照常保留。

### Removed
- 页面：今日（统计卡、每日目标、连续天数、最近保存/搜索）、收件箱（粘贴
  材料、生成建议、待处理列表）、复习（复习队列、三档评分、错题本、推迟）。
  导航只剩「笔记」「问答」，默认页签改为笔记。
- 动作：`suggestcapture`、`gradeReview`、`reviewQueue`、`stats`、`snoozeReview`、
  `reviewStats`（core）；`suggestcapture`、`reviewqueue`、`gradereview`、
  `snoozereview`、`reviewstats`、`processinbox`、`stats`（server actions）。
- 搜索过滤器：`is:due`、`is:noreview`、`is:inbox`。
- 体检项：`noreview`、`overdue`、`inbox`；孤立提示文案改为「没有任何双链，
  很难被其他笔记找到」。
- 详情页编辑表单的「回忆题 / 答案」字段与只读态的「复习题」卡片；列表行与
  标题旁的「待复习 / 收件箱」标记；命令面板的「快速捕获」「今日复习」。
- 数据页的「有复习题 / 复习记录 / 每日复习目标」；图谱的「待复习」图例与
  外环；`libraryreport` 的 `withQuestion`、`reviewAttempts` 字段。

### Changed
- 搜索框占位符改为 `tag:期末 topic:Linux is:star is:orphan is:stale`。
- 体检提示：孤立项仍可一键「创建双链 / 打开」；未保留「去复习」「去处理」。
- 测试 51 → 46 项（core 12、actions 8、v03 14、v04 12）。

### Kept
- 数据模型不变：`question`、`answer`、`nextReviewAt`、`reviewCount`、`lapses`、
  `lastCheckedAt`、`reuseCount` 继续随数据导入导出；`reviewAttempts`、
  `useEvents` 存储数组保留，`markreused`、`markchecked` 保留。
- 双链全部能力（v0.4）、问答查证、知识图谱、知识体检、数据备份与恢复、
  回收站、命令面板、深浅色切换、示例数据。

## [0.4.0] — 2026-12-21

只做双链，按桌面 Obsidian 1.15.1 实机对照逐条对齐。v0.3 的动作名、出入参
与既有 39 项测试全部不变；58 张卡零改动。

### Added
- 链接语法：`[[目标]]`、`[[目标|显示文本]]`、`[[目标#标题]]`、
  `[[目标#^块ID|显示文本]]`、`![[嵌入]]` 全部解析、渲染、可点。
- 出链面板「当前笔记中的链接」：每个目标一行，带目标所在领域、来源行上下文、
  重复次数、断链标记与一键「创建」。
- 反链面板「链接当前文件」：按来源笔记分组、每组可折叠、每条提及一张卡片，
  提及处高亮；工具条支持筛选、按笔记名/按提及数排序、显示更多上下文、全部折叠。
- 「提到当前文件名」（未链接提及）与「当前笔记中潜在的链接」两个分区，
  默认折叠、带计数，可逐条一键转双链。
- 悬停预览：链接上停留即弹出目标笔记的渲染预览，可直接打开。
- `[[` 补全下拉：模糊匹配、命中字符加粗、目标领域路径、键盘上下选择、
  Enter/Tab 确认、自动补 `]]`；输入 `[[笔记#` 列出该笔记的标题并带层级徽标；
  底部提示 `# 链接到标题 / ^ 链接到文本块 / | 指定显示的文本`。
- 重命名重构：改名时弹出「更新链接」对话框（"这将影响 N 个文件 中的 M 条链接。"），
  三个按钮「总是更新 / 仅此一次 / 不做更新」；"总是更新"记进偏好。
- 标题链接跳转：点 `[[笔记#标题]]` 打开后自动滚到那个标题并高亮。
- 新增动作：`linkrefs`、`linkpreview`、`potentiallinks`；`notedetail` 增加
  `potential` / `refs` 与分组反链，`backlinks` 返回每条提及，`unlinkedmentions`
  返回每处提及的 `index` / `line`。
- 测试：`tests/v04.test.js`（12 项）。

### Changed
- `extractLinks` 按目标去重（别名、标题、块引用都归到同一目标）。
- `extractLinkDetails` 增加 `heading` / `block` / `embed` / `raw` / `line` /
  `col` / `para`（所在段落，用于"显示更多上下文"）。
- `renameNote` 支持 `{ updateLinks: false }`，改写时保留别名、标题、块引用、
  嵌入与类型关联，只改精确标题（改名 A 不会动 AB），并返回文件数与链接数。
- `linkmention` 支持只链其中一处（`index`）。
- 详情页的链接事件改为每次打开重新挂载、关闭时统一卸载，不再叠加监听。

## [0.3.0] — 2026-12-21

把只读卡片库补成可写、可检索、可维护的第二大脑。v0.2 的动作名、出入参
与既有 24 项测试全部不变。

### Added
- 编辑：详情页可改标题/领域/标签/来源/复习题/答案/正文，`[[` 补全，
  `Ctrl/Cmd+S` 保存；`updatenote` 屏蔽 `id` 与 `createdAt`。
- Markdown 渲染：转义后渲染标题、列表、表格、引用、代码、任务项；
  `[[双链]]` 变按钮，缺失目标标红，`#标签` 变筛选按钮。
- 搜索：BM25 + 别名扩展 + 过滤语法（`tag:` `-tag:` `topic:` `is:*`）
  + 命中原因 + 片段；空查询的 `limit` 修复。
- 交互式知识图谱（`space/js/graph.js`）：拖拽、平移、缩放、悬停高亮、
  局部图 1–3 跳、领域与关系着色、孤立空心、到期外环、收藏金环。
- 知识体检：孤立/断链/缺复习题/无标签/空正文/未核对/逾期/未入库/疑似
  重复，每条一键修复。
- 收件箱闭环：`processinbox` 入库或丢弃。
- 复习：进度条与每日目标、连续天数、错题本、推迟、答案显示渲染正文与来源。
- 问答：可点击出处、领域范围、历史记录、复制带出处。
- 数据页：导入 JSON/Markdown（含 `data/notes.json` 一键导入）、导出
  JSON/Markdown、快照与恢复、库报告、偏好。
- 命令面板与快捷键：`Ctrl/Cmd+K`、`Ctrl/Cmd+O`、`Ctrl/Cmd+N`、`/`。
- 首次打开自动导入：浏览器里从没存过库时，自动读取随包的
  `data/notes.json`，不会再打开一个空空间；一旦存过就只认用户自己的库。
- 多标签页保护：其他标签页写入后本页自动同步；本页若落后于磁盘版本，
  拒绝覆盖，把本次改动另存成快照并提示。
- 新增动作 14 个（`importjson`、`notedetail`、`backlinks`、
  `unlinkedmentions`、`linkmention`、`graph`、`healthcheck`、`listtopics`、
  `listtags`、`snoozereview`、`reviewstats`、`processinbox`、`exportnote`、
  `libraryreport`）。
- `scripts/verify-data.js`：校验真实库导入不丢数据；`scripts/serve.js`：
  零依赖本地预览。
- 测试：`tests/v03.test.js`（15 项）。

### Fixed
- `schema.sql` 补 `links` / `dismissed_links` / `extra` / `reuse_count` 列与
  两个索引——此前类型关联与"已忽略建议"在真实 Space 上会静默丢失。
- 导入旧版数据时 `links` 与 `typedLinks` 合并而非互相覆盖；未知字段
  （`level`、`lastGrade`、`backlinks` 等）保留在 `extra` 并可回环导出。
- 彻底删除增加二次确认与自动快照；读取失败的数据不再被覆盖。

## [0.2.1] — 2026-12-20

- Why-questions require a causal passage: topic-only matches degrade
  to `related`, never evidence.
- `askquestion` returns one-hop `connections` (wikilink/typed-link
  neighbours, ambiguous titles skipped) as exploration hints.
- Reuse stats filter events to current personal notes;
  `suggestlinks` stays within the same demo/personal scope.

## [0.2.0] — 2026-12-20

Trust fixes from external product review, plus full wikilinks and
typed/AI-suggested associations.

### Changed
- CI workflow (Node 20/22, `npm test`) and GitHub Pages live preview.
- Demo notes moved to `space/demo/demo-notes.json`, so `space/` is
  self-contained: the client fetch and the server `importdemo` no longer
  reach outside the folder a receiving Muse copies. `INSTALL.md`,
  `SPEC.md`, `README.md`, `README.zh-CN.md` and `NOTICE.md` updated.
- Pages now publishes only `index.html` and `space/` instead of the whole
  repository; `tests/`, `.github/` and the docs are no longer served.
- CI gained explicit `permissions: contents: read` and a `check:css` job
  (`npm run check:css`) that fails when the vendored
  `space/css/muse-ai-ui.min.css` drifts from the pinned upstream
  `muse-ai-ui@v0.1.0` build. The comparison normalises line endings and
  `.gitattributes` pins the vendored file to LF, so a Windows checkout
  with `core.autocrlf=true` cannot report a false drift.


## [0.1.0] — 2026-12-20

First release of the muse-ai-second-brain Space template.

### Added

- `SPEC.md`: complete Space specification — data model
  (notes / review_attempts / use_events), 19 published actions with
  inputs/outputs, five pages, muse-ai-ui UI numbers, acceptance
  checklist.
- `INSTALL.md`: build instructions for the receiving Muse, including
  pre-build code review and a nine-step acceptance pass.
- `SEED-FROM-MEMORY.md`: consent-gated procedure for populating the
  Space from the owner's memory as evidence cards.
- `space/`: reference implementation — client UI (Today / Inbox /
  Notes / Review / Ask), pure core logic (symptom search with alias
  expansion, wikilinks/backlinks, three-grade review scheduling,
  grounded QA with refusal, Markdown/JSON round-trip), server actions,
  SQL schema.
- `demo/demo-notes.json`: 8 generic demo notes, importable and
  clearable without touching real data.
- `tests/`: core logic and action tests, zero dependencies.
- Bilingual README (English / 简体中文), MIT license, NOTICE with
  muse-ai-ui upstream attribution.
