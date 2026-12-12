# Bilibili-Old 状态交接档案 (STATE)

> 最后更新：`2026-12-12T23:08:00+09:00` | 当前分支：`dev-update` / `master`（直线同步）

---

## 【1. 全局目标与当前总进度（Overview & Progress）】

- **全局目标**：维护并修复 `Bilibili-Old`（恢复旧版 B 站网页端与旧版播放器的油猴脚本 & Chrome 扩展），持续适配 B 站前端架构升级，并在不回退历史稳定性修复的前提下持续压缩产物体积与提升运行性能。
- **当前进度**：
  1. `v10.13.9`–`v10.13.17` 历史主线修复均已合入并直线推送（视频页 CSR 白屏、`ugc_season` 合集、空间迷你顶栏、注册时间恢复、下载视频在线预览、顶栏消失与动态页双顶栏、标签页空标题、新版独立 `video.js` 破版三层阻断）。
  2. **全链路体积瘦身、核心去重与运行时性能优化（`v10.13.18`，已完成修复、7 项自动化验证、双端构建与直线提交推送）**：
     - **产物实测对比**：
       - `tampermonkey/main.user.js`：`1,676.2 KB -> 688.6 KB`（**-987.6 KB / -58.9%**）
       - `dist/index.js`（Chrome 扩展）：`953.8 KB -> 685.6 KB`（**-268.2 KB / -28.1%**）
       - 整个 `src/` 目录：`45,137 -> 28,582` 行（**-36.7%**）；本次改动的 12 个核心 `.ts` 文件：`5,101 -> 4,659` 行（**-8.7%**，其中 `src/page/list.ts` 从 `1,006 -> 358` 行，**-64.4%**）。
     - **构建与静态资产**：
       - `tampermonkey/build.mjs` 开启 `minify: true`；双端构建加入 `textMinifyPlugin`（`esbuild` 压缩 `.css` 及 `.html` 空白/注释/内联样式，保留 `<script>`/`<pre>`/`<textarea>` 原文）；`chrome/build.mjs` 补齐 `await Promise.all` 与 `target: "chrome76"`。
       - 无损压缩 `src/json/index-icon.json`（`183.1 KB -> 49.3 KB`，全部 559 条动图保留并修复 12 条 `https:https://` 错链），并在 `Header.indexIcon()` 按需还原；精简 `src/json/toview.json`（`117.1 KB -> 3.8 KB`，保留 1 条完整模板项维持 TS 类型结构）；删除与 `av.html` 100% 重复的 `src/html/list.html`。
     - **核心去重**：`PageList extends PageAV` 消除 ~648 行重复代码及生产 `console.log`；`webpack.ts` 导出公共 `isScriptBlockedByPatterns()` 合并三处重复脚本来源拦截；`Comment` 增加单例守卫消除视频/列表页重复实例化。
     - **首屏与热路径提速**：
       - `node.ts` / `xhr.ts`：改用 `Map` 替代稀疏数组；`node.ts` 增加 `scriptGateMode`/`jsonp.size` 与 `nodeType === 1 && SCRIPT` 快速短路；`xhr.ts` 删除 `xhrHook.async` 同步创建又立即销毁的死 50ms 定时器，并修复 `once = false` 导致的 `rules` 无限膨胀与注销复活问题。
       - `webpack.ts` / `page.ts` / `vdomtool.ts` / `element.ts`：缓存 `webpackJsonp` `wrapper`；`disarmModernVueMeta` 用 `Set` 去重原型链遍历；移除 `guardWebpackJsonp` 10 秒 50ms 空轮询；`loadedCallback` 改用 `load` 事件替代 100ms 轮询；清理 `VdomTool` 脚本 10 秒超时定时器泄漏与热循环 `Object.entries`；修复 `addCss` 在 `#id` 已存在时仍追加匿名 `<style>` 的 bug。
       - `url.ts` / `header.ts` / `player.ts` / `av.ts`：`url.ts` 增加无 `?` 且无 `BV1` 快速短路并将 `DOMContentLoaded` 全页 `<a>` 扫描延后至 `requestIdleCallback`；`header.ts` 合并 `findHeaderTarget` 6 次查询为 1 次、复用 `fetchEntrance()` 消除重复网络请求、`.z_top_container` 轮询在新顶栏就绪或 `complete` 后立刻停止、`styleFix()` 合并为单次注入、惰性创建 `FetchHook` 并先判 `.js`；`player.ts` 并行预取 `jQuery` 与播放器组件/样式、`playerSettings()` 会话去重写盘；`av.ts` 延迟 `JSON.stringify` 并注销旧 `stat`/`playtag` hook。
     - **跨仓库插件版迁移资料**：已生成 `.handoff/plugin_perf_migration_guide.md` 与纯代码补丁 `.handoff/perf_code_only.diff`。
     - **校验**：`npx tsc --noEmit -p chrome/tsconfig.json` 0 报错、`npm run tampermonkey` & `npm run chrome` 通过、7 项自动化回归检查全过（559 条动图展开、JSON schema、双端产物语法、`node`/`xhr`/`webpack` 核心行为）。

---

## 【2. 踩坑挑战与死胡同（Challenges & Failed Attempts）】

1. **死胡同 1（本轮新坑）：严禁移除 `tampermonkey/build.mjs` 中的 `new Function("GM", MODULES)(GM)` 包装**
   - **真相**：油猴脚本声明了 `@grant GM.*`，Tampermonkey 会将顶层脚本包在 `with (sandbox)` Proxy 中；保留 `new Function("GM", MODULES)(GM)` 才能确保 `window` 全局劫持正常且避开 `with` 去优化。只需开启 `minify: true` 即可直降 42%+ 体积与编译耗时。
2. **死胡同 2（本轮新坑）：严禁将 `src/json/toview.json` 的 `list` 清空为 `[]`**
   - **真相**：`tsconfig.json` 开启 `resolveJsonModule: true`，空数组会被推导为 `never[]`，导致 `av.ts`/`list.ts`/`playlist.ts`/`playlist-detail.ts` 编译失败。必须保留第 1 条模板元素维持原 TypeScript 结构。
3. **死胡同 3（本轮新坑）：`index-icon.json` 含 `https://activity.hdslb.com/...` 等非 `i[012].hdslb.com/bfs/` 历史域名**
   - **真相**：压缩和还原图标前缀时必须保留原 URL 兜底分支（`: rawIcon`），切勿假设所有图标均在 `i0/i1/i2.hdslb.com/bfs/` 下。
4. **死胡同 4（高危必读，历史经验）**：
   - 新版 `video.<hash>.js` 为独立单包（不走 `webpackJsonp`），删已在途下载的 `<script>` 无法阻止执行，须保持 `node.ts` 门禁 + `player.ts` `await disconnect()` 前同步劫持 `loadScript` + `page.ts` 打标中和 & `guardModernVue` 三层防御。
   - 调用新版 Vue `vm.$destroy()` 前必须同时解除 `$router`、`vue-meta`（含原型 `$meta`）与 `$mount`，防止 50ms 定时器清空 `document.title` 或挂起 `asyncData` 覆写 `#app`。
   - 旧版顶栏存活检测必须以 `#bili-header-m, .bili-header-m` 为准，不可用 `document.body.contains(this.oldHeader)`。
   - 仓库开启直线历史约束（`merge.ff=only` & `pull.rebase=true`），同步 `dev-update` 与 `master` 禁止产生 merge commit。
5. **死胡同 5（跨仓交接坑）**：向插件版仓库同步改动时严禁直接投喂全量 `git diff`（夹带 17,000+ 行 JSON 变动与 688 KB 压缩产物会撑爆上下文），应提供 `.handoff/perf_code_only.diff` + `.handoff/plugin_perf_migration_guide.md`。

---

## 【3. 跑通的成功经验（Successes & Key Patterns）】

1. **构建期 `esbuild` 文本资产压缩模式**：在 `chrome/build.mjs` 与 `tampermonkey/build.mjs` 中通过自定义 `onLoad` 插件，用 `esbuild.transformSync(..., { loader: 'css', minify: true })` 压缩 `.css` 及 `.html` 内联 `<style>`，并先占位保护 `<script>/<pre>/<textarea>` 再折叠标签间空白，零第三方依赖且安全无损。
2. **静态 JSON 无损元组压缩 + 运行时按需还原**：对大型字典/列表（如 559 条 `index-icon.json`）在源文件层压缩重复键名与固定 URL 前缀，仅在命中接口时还原单条记录，可立省 70%+ 包体且零功能损失。
3. **全局热路径 Hook 的 O(1) 快速短路范式**：`Element.prototype` 插入劫持与 `XMLHttpRequest.prototype.open` 劫持统一使用 `Map` + `size === 0` 短路 + `nodeType === 1 && SCRIPT` 前置判空，将日常非目标 DOM/XHR 开销压至近似零。
4. **标准校验与双端构建命令**：
   - `npx tsc --noEmit -p chrome/tsconfig.json` + `npm run tampermonkey` + `npm run chrome`（注意 `npm run tsc` 因缺少 `@types/chrome` 存在历史报错，以 `chrome/tsconfig.json` 为准）。

---

## 【4. 下一棒唯一待办（Next Problem to Solve）】

- `v10.13.18` 已完成代码量精简、产物体积瘦身（油猴 `-58.9%` / Chrome 扩展 `-28.1%`）、热路径提速、双端构建与 `dev-update`/`master` 直线提交推送，并已备好插件版迁移文档（`.handoff/plugin_perf_migration_guide.md` 与 `.handoff/perf_code_only.diff`）。等待用户提出下一阶段新问题（若继续深度瘦身，可聚焦第三方依赖 `protobufjs`/`quill`/`lodash.isequal`、`cht2chs.ts` 或其他 `src/page/*` 去重）。

---

## 【5. 核心重要文件清单（Important Files ONLY）】

- `d:\Desktop\bilibili_old\chrome\build.mjs` (`minifyHtml` / `textMinifyPlugin` / `await Promise.all`: L1-L94)
- `d:\Desktop\bilibili_old\tampermonkey\build.mjs` (`minifyHtml` / `textMinifyPlugin` / `minify: true`: L1-L115)
- `d:\Desktop\bilibili_old\src\utils\hook\node.ts` (`Map` 化 `jsonp` / `checkJsonp` 快速短路: L4-L165)
- `d:\Desktop\bilibili_old\src\utils\hook\xhr.ts` (`Map` 化 `rules` / 移除死定时器与防复活: L14-L160)
- `d:\Desktop\bilibili_old\src\utils\hook\webpack.ts` (`isScriptBlockedByPatterns` / `ensureWrapper` 缓存: L1-L110)
- `d:\Desktop\bilibili_old\src\page\page.ts` (`disarmModernVueMeta` 原型去重 / `guardWebpackJsonp` / `loadedCallback`: L1-L325)
- `d:\Desktop\bilibili_old\src\page\av.ts` (`PageAV` 可继承基类 / `handleDetailData` 延迟序列化与注销: L40-L685)
- `d:\Desktop\bilibili_old\src\page\list.ts` (`PageList extends PageAV`: L1-L358)
- `d:\Desktop\bilibili_old\src\page\header.ts` (`indexIcon` 还原 / `findHeaderTarget` / `hookHeadV2` / `styleFix` / `feedCount`: L18-L945)
- `d:\Desktop\bilibili_old\src\core\player.ts` (`playerSettings` 去重写盘 / `loadplayer` 并行预取: L435-L545)
- `d:\Desktop\bilibili_old\src\core\url.ts` (`clear` 快速短路 / `requestIdleCallback` 延后扫描: L55-L145)
- `d:\Desktop\bilibili_old\src\core\comment.ts` (`Comment` 单例守卫: L17-L42)
- `d:\Desktop\bilibili_old\src\utils\vdomtool.ts` (`for` 循环优化与脚本超时清理: L18-L85)
- `d:\Desktop\bilibili_old\src\utils\element.ts` (`addCss` ID 去重修复: L12-L90)
- `d:\Desktop\bilibili_old\src\json\index-icon.json` & `d:\Desktop\bilibili_old\src\json\toview.json`
- `d:\Desktop\bilibili_old\tampermonkey\manifest.json` & `d:\Desktop\bilibili_old\tampermonkey\main.user.js`
- `d:\Desktop\bilibili_old\.handoff\plugin_perf_migration_guide.md` & `d:\Desktop\bilibili_old\.handoff\perf_code_only.diff`
- `d:\Desktop\bilibili_old\.handoff\STATE.md` & `d:\Desktop\bilibili_old\.handoff\WORKLOG.md`
