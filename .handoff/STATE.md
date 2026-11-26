# Bilibili-Old 状态交接档案 (STATE)

> 最后更新：`2026-11-26T23:42:00+09:00` | 当前分支：`dev-update` / `master`（直线同步）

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
  7. **打开视频页标签标题变成 URL（空标题）与占位标题残留修复（`v10.13.16`，已完成修复、双端构建与直线提交）**：
     - **根因**：延迟注入场景下，新版视频页的 Vue 2 `#app.__vue__` 已抢先挂载并安装了 `vue-meta`。`Page.cleanupModernRuntime()` 调用新版 `vm.$destroy()` 后，触发新版 `vue-meta` 的 `destroyed` 钩子启动 **50ms `setInterval`**；紧接着 `updateDom()` 替换整棵 DOM 使旧 `t.$el.offsetParent === null`，定时器随即执行新版残留 `vm.$meta().refresh()`，按已销毁空树算出 `{ title: "" }`，将 `document.title` 强行覆写为空字符串（浏览器标签页回退显示 `bilibili.com/video/av...`）并清空 `<head>` 内所有 `[data-vue-meta]` 标签。此外，旧版 `vue-meta` 依赖 `requestAnimationFrame`，后台中键打开标签页时标题不会及时更新，且 `updateDom()` 原逻辑会还原 B 站 CSR 占位标题 `"视频去哪了呢"`。
     - **修复**：
       1. `src/page/page.ts`：新增 `disarmModernVueMeta()`，在 `cleanupModernRuntime()` 调用 `vm.$destroy()` 前递归解除新版 Vue 实例树（`$root` 与 `$children`）及原型链 / `window.Vue.prototype` 上的 `vue-meta`（置空 `_hasMetaInfo = false`、`_vueMeta = null`，将 `$meta` 覆写为空操作 `{ refresh: () => ({}), inject: () => ({}) }`）；在 `updateDom()` 过滤 `"视频去哪了呢"` 占位标题。
       2. `src/page/av.ts` & `src/page/list.ts`：新增带 `titleSyncToken` 与 `!this.destroy` 守卫的 `syncDocumentTitle()`，在 `handleDetailData()`、失效视频缓存兜底 `getVideoInfo()` 及合集/播单切视频 `callAppointPart()` 拿到 `View.title` 后立即写入 `document.title` 并在 200ms/1000ms 做一次轻量兜底校正（仅当 `vue.videoData?.title` 已就绪且 `[data-vue-meta]` 为 0 时补调旧版 `vue.$meta().refresh()`）。
       3. `tampermonkey/manifest.json` 升级至 `10.13.16`，`npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 均 0 报错通过。

---

## 【2. 踩坑挑战与死胡同（Challenges & Failed Attempts）】

1. **死胡同 1（高危必读）：误以为 `document.title` 变空是 `htmlvnode.ts` 丢弃 `<title>` 或 `video.js` 不写标题**
   - **真相**：`av.html` 本身有默认 `<title>` 且 `htmlVnode` 解析完整，旧版 `video.js` 也自带 `vue-meta` `metaInfo()`。标题变成 URL（`<title>` 文本为 `""` 且 `[data-vue-meta]` 数量为 `0`）的真正凶手是 **`cleanupModernRuntime()` 直接调用新版 `vm.$destroy()` 触发了新版 `vue-meta` 的 `destroyed` 50ms 定时器回马枪**。只解除 `_hasMetaInfo` 还不够，必须连同原型上的 `$meta` 一起覆写为空操作，才能一并拦截销毁前已排队进入 `requestAnimationFrame` 的回调。
2. **死胡同 2（高危必读）：误用 `document.body.contains(this.oldHeader)` 或 `this.oldHeader.children.length > 0` 判断旧版顶栏是否渲染成功**
   - `jinkela/header/header.js` 使用 Vue 2 `vm.$mount(".z-top-container")` 整节点替换为 `<div id="bili-header-m" class="bili-header-m">`，渲染成功后 `this.oldHeader` 必然脱离 DOM 且 `children.length === 0`。任何顶栏存活检测必须以 `#bili-header-m, .bili-header-m` 为准。
3. **死胡同 3：项目仓库已开启直线历史约束（`merge.ff=only` & `pull.rebase=true`）**
   - 合并 `dev-update` 与 `master` 时严禁制造多余 merge commit，须保持直线快进历史。

---

## 【3. 跑通的成功经验（Successes & Key Patterns）】

1. **销毁新版 Vue 实例前的“双解除”清理范式**：
   - 在 `Page.cleanupModernRuntime()` 中调用 `vm.$destroy()` 前，既要中和 `vm.$router`（防路由回写），也必须先调用 `disarmModernVueMeta(vm.$root)` / `disarmModernVueMeta(vm)` 及中和 `window.Vue.prototype.$meta`，防止新版插件在 `destroyed` 钩子或残留 `rAF` 中跨时空污染已替换的新 DOM。
2. **视频标题双保险与代数隔离**：
   - `PageAV` / `PageList` 通过 `titleSyncToken` + `!this.destroy` 在拿到 `View.title` 时立即写 `document.title`（解决后台标签页 `rAF` 节流），并在兜底回调中先检查 `vue.videoData?.title` 避免旧版 `vue-meta` 误回退到 `"视频去哪了呢？"`。
3. **旧版顶栏三态生命周期守护**：
   - 挂载前（`this.oldHeader` 占位） -> Vue `$mount` 后（`#bili-header-m` 替换上树，缓存 `renderedHeaderEl` 并去重） -> `Page.updateDom()` 替换后（`Header.onDomReplaced()` 基于 `mountedDocElement` 与 `mountToken` 重建干净占位重挂载）。

---

## 【4. 下一棒唯一待办（Next Problem to Solve）】

- `v10.13.16` 已完成视频页标题变 URL 根因修复、双端构建与直线分支提交推送。等待用户提出下一阶段新问题。

---

## 【5. 核心重要文件清单（Important Files ONLY）】

- `d:\Desktop\bilibili_old\src\page\page.ts` (`Page.updateDom`: L36-L62; `disarmModernVueMeta` / `cleanupModernRuntime`: L64-L175)
- `d:\Desktop\bilibili_old\src\page\av.ts` (`syncDocumentTitle` / `handleDetailData`: L241-L295; `getVideoInfo`: L365-L410; `callAppointPart`: L550-L610)
- `d:\Desktop\bilibili_old\src\page\list.ts` (`callAppointPart`: L525-L605; `syncDocumentTitle` / `handleDetailData`: L792-L845; `getVideoInfo`: L888-L935)
- `d:\Desktop\bilibili_old\src\page\header.ts` (`remount` / `onDomReplaced` / `resetAndMount` / `reconcileAfterDomReplace`: L255-L350)
- `d:\Desktop\bilibili_old\tampermonkey\manifest.json`
- `d:\Desktop\bilibili_old\tampermonkey\main.user.js`
- `d:\Desktop\bilibili_old\.handoff\STATE.md`
- `d:\Desktop\bilibili_old\.handoff\WORKLOG.md`
