# Bilibili-Old 状态交接档案 (STATE)

> 最后更新：`2026-12-23T22:38:21+09:00` | 当前分支：`dev-update` / `master`（直线同步 `v10.13.22` 并推送至 `origin/dev-update` 与 `origin/master`）

---

## 【1. 全局目标与当前总进度（Overview & Progress）】

- **全局目标**：维护并修复 `Bilibili-Old`（恢复旧版 B 站网页端与旧版播放器的油猴脚本 & Chrome 扩展），持续适配 B 站前端架构升级，并在不回退历史稳定性修复的前提下持续压缩产物体积与提升运行性能；并通过多根工作区与纯 MV3 插件仓 `d:\Desktop\bilibili_old_ext` 单会话同步维护。
- **当前进度**：
  1. `v10.13.9`–`v10.13.21` 历史主线均已合入并直线推送（视频页 CSR 白屏、`ugc_season` 合集、空间迷你顶栏、注册时间恢复、下载视频在线预览、顶栏消失与动态页双顶栏、标签页空标题、新版独立 `video.js` 破版三层阻断、全链路代码与包体瘦身、旧版 jQuery CDN 超时白屏修复、`View.stat` `--` 回归修复、历史记录页白屏加载卡死修复）。
  2. **本轮已同步修复搜索页（`search.bilibili.com`）首屏先闪现“顶栏 + 页脚顶到上方”再显示搜索结果的问题并发布 `v10.13.22`（双仓同步并直线推送）**：
     - **根因**：`v10.13.21` 在 `vdomtool.ts` 中将失效的 `static.hdslb.com/common/js/footer.js` 重定向为 `s1.hdslb.com/bfs/seed/jinkela/footer-v2/footer.js`；旧版搜索包 `search.873ddf42c10f89041580a7464cc60c78d86b8329.js` 在 `window.__INITIAL_STATE__` 为空时需先异步等待 `x/web-interface/search/all/v2` 返回才执行 `app.$mount('#search-app')`，期间 `#search-app` 高度为 `0`；而 `footer-v2/footer.js` 立即把 `.footer.bili-footer` 替换为 `.international-footer`（使 `search.0.css` 原有 `.bili-footer { display: none }` 失效），导致页脚直接顶在顶栏下方闪现约 600ms。
     - `src/html/search.html`：`<head>` 内联 0ms 样式隐藏 `#search-app` 尚未替换（或 `#server-search-app:empty`）期间的 `.international-footer`/`.bili-footer`，挂载后自动恢复底部页脚；`favicon.ico` 与 `jquery`/`footer.js` 直指 `//www.bilibili.com/favicon.ico` 与 `s1.hdslb.com`。
     - `src/page/search.ts` & `src/index.ts`：新增搜索页 `isInitialSearchPage` 早期门禁（统一 `earlyGateKept` 放行）与 `neutralizeScriptPatterns`（拦 `laputa-search`/`laputa-header`/`laputa-footer`/`b-mirror`）；`this.style()` 移至 `this.updateDom()` 之后避免被替换清除；`location()` 同步剥离 `/zh-[a-z]+` 海外前缀避免旧版 VueRouter 失配白屏。
     - 已通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome`、`node --check tampermonkey/main.user.js`、`node --check dist/index.js` 及内层 `MODULES` `new Function("GM", MODULES)` 语法校验；并在扩展仓完成无头 Edge CDP 与 `cua-driver` 实机登录态复测通过。

---

## 【2. 踩坑挑战与死胡同（Challenges & Failed Attempts）】

1. **死胡同 1（本轮新坑）：`footer-v2/footer.js` 替换 `.bili-footer` 类名破坏旧版搜索页隐藏规则**
   - `footer-v2/footer.js` 执行 Vue `$mount('.bili-footer')` 会直接替换为 `<div class="international-footer">`，使旧版 `search.0.css` 的 `.bili-footer { display: none }` 失效；在 `search.js` 异步拉取 `asyncData` 尚未挂载 `#search-app` 期间会把 456px 页脚直接顶到顶栏下方。
   - **红线**：必须通过 `<head>` 内联 0ms CSS 基于未挂载占位节点 `#search-app ~ .international-footer` 隐藏，且 `PageSearch.style()` 严禁置于 `updateDom()` 之前（会被替换清除）。
2. **死胡同 2（本轮新坑）：`search.bilibili.com` 海外 `/zh-Hans/all` 重定向导致旧版路由失配空白**
   - 必须在 `PageSearch.location()` 于 `updateDom()` 之前同步 `history.replaceState` 去除 `/^\/zh-[a-z]+(?=\/|$)/i`。
3. **历史红线（继续严格遵守）**：
   - 失效 `static.hdslb.com` 外链重定向必须用协议无关正则，非核心底栏脚本严禁置于主业务脚本之前；
   - `index.ts` 新增早期门禁路由必须经统一 `earlyGateKept` 在所有受保护路由判断后再释放；`xhrHook` 解析协议相对 URL 必须传 `location.href` 作为 base；
   - 提取 `tampermonkey/main.user.js` 内层 `MODULES` 必须用 `indexOf('const MODULES = \`')` 与 `indexOf('\`;\n', start)` 切片后经 `vm.runInContext` 求值并执行 `new Function("GM", MODULES)`；
   - 延迟序列化的 `View.stat` 必须先浅拷贝 `{ ...res.data.View.stat }`；
   - 严禁移除 `tampermonkey/build.mjs` 中的 `new Function("GM", MODULES)(GM)` 包装、严禁清空 `toview.json` 的 `list`、勿误伤 `vdomtool.ts` 的 `createSVG()`、保持三层防破版与 `merge.ff=only` 直线历史约束。

---

## 【3. 跑通的成功经验（Successes & Key Patterns）】

1. **多根工作区单会话双仓协同 + 0ms 内联 CSS 零开销防闪烁**：利用 Vue 2 `$mount('#search-app')` 替换占位节点的特性，`<head>` 内联 `#bili-search #search-app ~ .international-footer` 即可在 0ms 精确消除页脚抢显并在挂载瞬间自动恢复，无轮询、无 `MutationObserver`。
2. **旧版模板失效外链的统一兜底模式**：`src/io/urls.ts`（`URLS.JQUERY`、`URLS.FOOTER`）常量 + `VdomTool.createElement()` 协议无关正则重定向双处收口。
3. **构建期 `esbuild` 文本资产压缩（含 `<style>` 内部 CSS 压缩）与静态 JSON 无损压缩** + **全局热路径 Hook 的 O(1) 快速短路范式**。
4. **标准校验与双端构建命令**：
   - `npx tsc --noEmit -p chrome/tsconfig.json` + `npm run tampermonkey` + `npm run chrome`（以 `chrome/tsconfig.json` 为准）。
   - `node --check tampermonkey/main.user.js`、`node --check dist/index.js`，并按 `indexOf` 切片经 `vm.runInContext` 验证 `new Function("GM", MODULES)` 内层语法。

---

## 【4. 下一棒唯一待办（Next Problem to Solve）】

- `v10.13.22`（搜索页首屏页脚闪烁修复与新版脚本门禁加固）已双仓同步、构建、验证并直线推送至 `origin/dev-update` 与 `origin/master`。等待用户提出下一阶段唯一具体问题（如排查其余旧版模板残留 `static.hdslb.com` 外链或新的 B 站页面兼容修复）。

---

## 【5. 核心重要文件清单（Important Files ONLY）】

- `d:\Desktop\bilibili_old\src\index.ts`（早期脚本门禁 `isInitialSearchPage`/`earlyGateKept` 与路由分发: L44-L225）
- `d:\Desktop\bilibili_old\src\page\search.ts`（`PageSearch`、`neutralizeScriptPatterns`、`/zh-Hans` 归一化、`style()` 后置: L1-L127）
- `d:\Desktop\bilibili_old\src\html\search.html`（内联 0ms 页脚防闪现样式与 `s1.hdslb.com` 资源: L1-L52）
- `d:\Desktop\bilibili_old\src\page\history.ts`（`PageHistory`、`neutralizeScriptPatterns`、`archive()` URL 修复: L1-L40）
- `d:\Desktop\bilibili_old\src\html\history.html`（旧版历史记录页模板与 `s1.hdslb.com` 脚本顺序: L1-L53）
- `d:\Desktop\bilibili_old\src\io\urls.ts`（`URLS.JQUERY`、`URLS.FOOTER` 及 API/CDN 常量: L1-L92）
- `d:\Desktop\bilibili_old\src\utils\vdomtool.ts`（协议无关 `STATIC_JQUERY_RE`/`STATIC_FOOTER_RE` 重定向与脚本超时清理: L1-L105）
- `d:\Desktop\bilibili_old\src\page\av.ts`（`PageAV` / `handleDetailData` 浅拷贝 `stat`: L40-L689）
- `d:\Desktop\bilibili_old\src\page\list.ts`（`PageList extends PageAV`: L1-L408）
- `d:\Desktop\bilibili_old\src\page\page.ts`（`disarmModernVueMeta` / `guardWebpackJsonp` / `loadedCallback`: L1-L325）
- `d:\Desktop\bilibili_old\src\page\header.ts`（`indexIcon` 还原 / `hookHeadV2` / `loadOldFooter` / `styleFix`: L18-L945）
- `d:\Desktop\bilibili_old\chrome\build.mjs` & `d:\Desktop\bilibili_old\tampermonkey\build.mjs`
- `d:\Desktop\bilibili_old\src\utils\hook\node.ts`、`xhr.ts`、`webpack.ts`
- `d:\Desktop\bilibili_old\src\core\player.ts`、`url.ts`、`comment.ts`
- `d:\Desktop\bilibili_old\src\utils\element.ts`
- `d:\Desktop\bilibili_old\src\json\index-icon.json` & `src\json\toview.json`
- `d:\Desktop\bilibili_old\tampermonkey\manifest.json` & `tampermonkey\main.user.js`
- `d:\Desktop\bilibili_old\.handoff\STATE.md` & `.handoff\WORKLOG.md`
