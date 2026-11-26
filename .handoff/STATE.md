# Bilibili-Old 状态交接档案 (STATE)

> 最后更新：`2026-11-27T00:32:30+09:00` | 当前分支：`dev-update` / `master`（直线同步）

---

## 【1. 全局目标与当前总进度（Overview & Progress）】

- **全局目标**：维护并修复 `Bilibili-Old`（恢复旧版 B 站网页端与旧版播放器的油猴脚本 & Chrome 扩展），持续适配 B 站前端架构升级（视频页 CSR 改版、多视频合集 `ugc_season` 联动、个人空间适配、视频下载与在线预览、全站旧版顶栏稳定性、标签页标题防清空等）。
- **当前进度**：
  1. **视频页 CSR 与延迟注入白屏修复**（已完成合入 `v10.13.9`）。
  2. **新版合集 `ugc_season` 多视频与多 P 联动适配**（已完成合入 `v10.13.10`）。
  3. **个人主页（`space.bilibili.com`）旧版迷你顶栏修复与发布**（已完成合入 `v10.13.11`）。
  4. **个人空间（`space.bilibili.com`）账户注册时间恢复（方式 B）**（已完成合入 `v10.13.12`）。
  5. **下载视频点击链接 `0:00` 黑屏无视频修复（恢复新标签页在线播放预览）**（已完成合入 `v10.13.13`）。
  6. **顶部导航栏偶发消失与动态页双顶栏重叠修复**（已完成合入 `v10.13.14` -> `v10.13.15`）。
  7. **打开视频页标签标题变成 URL（空标题）与占位标题残留修复（`v10.13.16`，已完成修复、双端构建与直线提交）**。
  8. **打开视频后有概率页面退化为“旧版顶栏 + 无样式新版视频 DOM / 无播放器”修复（`v10.13.17`，已完成修复、6 项竞态自动化验证、双端构建与直线提交推送）**：
     - **根因**：
       1. 新版 B 站视频页主包 `//s1.hdslb.com/bfs/static/jinkela/video/video.<hash>.js` 已是**独立自包含单文件包（不再使用 `window.webpackJsonp`）**，因此原有 `webpackBlock` 对其完全无效。
       2. 新版视频页内联脚本通过 `window.loadScript` 延迟注入 `video.<hash>.js`（前台标签页注册 `2500ms setTimeout` 与 `Player_Initialized` 回调，后台标签页立即注入）。原 `src/core/player.ts` 中拦截 `window.loadScript` 的逻辑写在 `await oldPlayer.disconnect()` 之后，而 `new PageAV()` 在 `await` 挂起期间已同步锁死 `window.__INITIAL_STATE__ = undefined`，导致 `blockedUrl` 恒为 `undefined`、`window.loadScript` 从未生效。
       3. `src/utils/hook/node.ts` 未拦截动态插入的新版 `video.<hash>.js`；且在后台标签页或 Chrome MV3 延迟注入场景下，即便 `neutralizeOriginalScripts()` 移除了已开始下载的 `<script>` 节点，Chromium 仍会在下载完成后执行该脚本；加之 `neutralizeOriginalScripts()` 先删除了 `src` 属性导致 `webpackBlock` 无法识别 `currentScript.src`。
       4. 晚于 `PageAV.updateDom()` 执行的新版 `video.<hash>.js` 直接调用 `bj.$mount("#app")` / `bj.$mount("#video-page-app")`，覆写了旧版 `av.html` 的 `#app`，但由于 `<head>` 已替换为旧版 `videoplay` CSS 且新版播放器已被阻断，画面退化为“旧版顶栏完好 + 下方纯无样式新版 DOM（黑底大 SVG 图标、蓝色下划线标签、撑满活动横幅、无播放器）”。
     - **修复（三层纵深防御）**：
       1. `src/utils/hook/node.ts` & `src/index.ts`：新增可逆脚本门禁 `deferScripts` / `blockScripts` / `releaseScripts`（覆盖 `appendChild`/`insertBefore`/`append`/`prepend`）；配置加载前暂缓 `/bfs/static/jinkela/video/` 与 `/bfs/static/jinkela/playlist/`，启用旧版后永久丢弃，未启用则无损重放。
       2. `src/core/player.ts`：新增 `blockModernLoadScript()`（正则 + `insertScripts` 双匹配），在 `EmbedPlayer()` 中提前至 **`await oldPlayer.disconnect()` 之前同步执行**，并修复 `disconnect` 完成后仅清理仍在当前文档中的原 `oldContainer`。
       3. `src/page/page.ts` & `src/utils/hook/webpack.ts` & `src/page/av.ts` & `src/page/list.ts`：`neutralizeOriginalScripts()` 在剥离 `src` 前打标 `__BLOD_NEUTRALIZED__` / `__BLOD_ORIGINAL_SRC__`；`cleanupModernRuntime()` 扩展 `#playlist-video-app` 并解除实例及原型链 `$mount`；新增 `guardModernVue()` 守卫 `window.Vue`（结合标记、`src` 与 `Error().stack` 兜底，精准识别已发出的延迟新版 `video.js` 在入口同步执行 `window.Vue = r.default` 的瞬间，废除其 `prototype.$mount`/`$meta` 并抛错中止，不影响第三方扩展）；`Webpack` 增加对标记与栈回溯的识别并过滤现代 webpack 4 数组残留；同步补齐 `list.ts` 对 `/bfs/static/jinkela/playlist/` 与 `/bfs/seed/jinkela/short/player/` 的拦截。
       4. `tampermonkey/manifest.json` 升级至 `10.13.17`，`npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 均 0 报错通过，6 项竞态场景自动化测试全部通过。

---

## 【2. 踩坑挑战与死胡同（Challenges & Failed Attempts）】

1. **死胡同 1（高危必读）：误以为 `webpackBlock([/\/bfs\/static\/jinkela\/video\//])` 或删除已开始下载的 `<script>` 能阻止新版 `video.<hash>.js` 执行**
   - **真相**：实测新版 `video.<hash>.js` 为自包含单包（`has webpackJsonp: false`），且按 HTML 规范，一旦 `<script src>` 插入并启动网络获取，后续 `removeAttribute('src')` / `remove()` 无法阻止 Chromium 在下载完成后执行它，反而会清空 `currentScript.src` 导致后续检查失效。同时在 `EmbedPlayer()` 中把 `window.loadScript` 拦截写在 `await oldPlayer.disconnect()` 之后会因为 `PageAV` 同步锁死 `window.__INITIAL_STATE__` 而完全失效。必须三管齐下：在 `appendChild`/`loadScript` 阶段前置同步拦截 + `neutralizeOriginalScripts()` 打标保留原 `src` + `guardModernVue()` 截获入口的 `window.Vue = r.default` 同步中止执行。
2. **死胡同 2（高危必读）：误以为 `document.title` 变空是 `htmlvnode.ts` 丢弃 `<title>` 或 `video.js` 不写标题**
   - **真相**：`av.html` 本身有默认 `<title>` 且 `htmlVnode` 解析完整，旧版 `video.js` 也自带 `vue-meta` `metaInfo()`。标题变成 URL（`<title>` 文本为 `""` 且 `[data-vue-meta]` 数量为 `0`）的真正凶手是 **`cleanupModernRuntime()` 直接调用新版 `vm.$destroy()` 触发了新版 `vue-meta` 的 `destroyed` 50ms 定时器回马枪**。只解除 `_hasMetaInfo` 还不够，必须连同原型上的 `$meta` 一起覆写为空操作，才能一并拦截销毁前已排队进入 `requestAnimationFrame` 的回调。
3. **死胡同 3（高危必读）：误用 `document.body.contains(this.oldHeader)` 或 `this.oldHeader.children.length > 0` 判断旧版顶栏是否渲染成功**
   - `jinkela/header/header.js` 使用 Vue 2 `vm.$mount(".z-top-container")` 整节点替换为 `<div id="bili-header-m" class="bili-header-m">`，渲染成功后 `this.oldHeader` 必然脱离 DOM 且 `children.length === 0`。任何顶栏存活检测必须以 `#bili-header-m, .bili-header-m` 为准。
4. **死胡同 4：项目仓库已开启直线历史约束（`merge.ff=only` & `pull.rebase=true`）**
   - 合并 `dev-update` 与 `master` 时严禁制造多余 merge commit，须保持直线快进历史。

---

## 【3. 跑通的成功经验（Successes & Key Patterns）】

1. **三层新版页面脚本纵深阻断范式（兼容禁用开关与已在途下载脚本）**：
   - 层 1（`node.ts` 可逆脚本门禁）：`index.ts` 启动时先 `deferScripts` 暂缓 `/bfs/static/jinkela/video/`（及 `/playlist/`），确认启用旧版后 `blockScripts` 永久丢弃，禁用时 `releaseScripts` 保留属性/`onload` 原样重放。
   - 层 2（`player.ts` 同步劫持 `window.loadScript`）：在 `EmbedPlayer()` 中 `await oldPlayer.disconnect()` 之前同步执行 `blockModernLoadScript()`（`insertScripts` + 正则双匹配），阻断 2500ms 定时器与 `Player_Initialized` 回马枪。
   - 层 3（`page.ts` `guardModernVue` + 打标中和）：旧版 `videoplay` / `header` / `footer` / `player` 均不写 `window.Vue`，仅新版 `video.<hash>.js` 在实例化 `bj` 和 `$mount("#app")` 之前同步写 `window.Vue = r.default`；通过 `__BLOD_NEUTRALIZED__` / `__BLOD_ORIGINAL_SRC__` / `Error().stack` 精准识别新版调用者并抛错中止，同时放行第三方扩展。
2. **销毁新版 Vue 实例前的“三解除”清理范式**：
   - 在 `Page.cleanupModernRuntime()` 中调用 `vm.$destroy()` 前，同时中和 `vm.$router`（防路由回写）、`disarmModernVueMeta`（防 50ms 定时器清空标题）与 `disarmModernVueMount`（防未暴露 `window.Vue` 的新版包挂起 `asyncData` 后二次挂载覆写 `#app` / `#playlist-video-app`）。
3. **视频标题双保险与代数隔离**：
   - `PageAV` / `PageList` 通过 `titleSyncToken` + `!this.destroy` 在拿到 `View.title` 时立即写 `document.title`（解决后台标签页 `rAF` 节流），并在兜底回调中先检查 `vue.videoData?.title` 避免旧版 `vue-meta` 误回退到 `"视频去哪了呢？"`。
4. **旧版顶栏三态生命周期守护**：
   - 挂载前（`this.oldHeader` 占位） -> Vue `$mount` 后（`#bili-header-m` 替换上树，缓存 `renderedHeaderEl` 并去重） -> `Page.updateDom()` 替换后（`Header.onDomReplaced()` 基于 `mountedDocElement` 与 `mountToken` 重建干净占位重挂载）。
5. **标准校验与双端构建命令**：
   - `npx tsc --noEmit -p chrome/tsconfig.json`（注意 `npm run tsc` 因缺少 `@types/chrome` 存在历史报错，以 `chrome/tsconfig.json` 为准）+ `npm run tampermonkey` + `npm run chrome`。

---

## 【4. 下一棒唯一待办（Next Problem to Solve）】

- `v10.13.17` 已完成视频页偶发退化为“旧顶栏 + 无样式新版 DOM”的三层纵深修复、双端构建与直线分支提交推送。等待用户提出下一阶段新问题。

---

## 【5. 核心重要文件清单（Important Files ONLY）】

- `d:\Desktop\bilibili_old\src\utils\hook\node.ts` (`deferScripts` / `blockScripts` / `releaseScripts` / `checkScriptGate`: L4-L145)
- `d:\Desktop\bilibili_old\src\utils\hook\webpack.ts` (`Webpack.isBlockedScript` / `webpackBlock`: L5-L101)
- `d:\Desktop\bilibili_old\src\core\player.ts` (`blockModernLoadScript` / `EmbedPlayer`: L70-L215)
- `d:\Desktop\bilibili_old\src\page\page.ts` (`updateDom` / `disarmVueConstructor` / `disarmModernVueMount` / `cleanupModernRuntime` / `guardModernVue` / `neutralizeOriginalScripts` / `guardWebpackJsonp`: L36-L315)
- `d:\Desktop\bilibili_old\src\index.ts` (早期 `deferScripts` / `releaseScripts`: L38-L55, L140-L162)
- `d:\Desktop\bilibili_old\src\page\av.ts` (`modernVideoScriptPatterns`: L33-L38)
- `d:\Desktop\bilibili_old\src\page\list.ts` (`modernListScriptPatterns`: L34-L40)
- `d:\Desktop\bilibili_old\tampermonkey\manifest.json`
- `d:\Desktop\bilibili_old\tampermonkey\main.user.js`
- `d:\Desktop\bilibili_old\.handoff\STATE.md`
- `d:\Desktop\bilibili_old\.handoff\WORKLOG.md`
