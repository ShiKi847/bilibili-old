## [2026-10-31 13:15 +09:00] 修复视频页 CSR 改版与延迟注入（新版切旧版）白屏问题（v10.13.9 / 81925c97）
- **根因**：① B 站视频页转 CSR 后无 `__INITIAL_STATE__` 且 `view/detail` JSONP 失效，原 `apiViewDetail` `Promise.all` 脆弱易触发兜底超时；② Chrome MV3 偶发延迟注入导致新版 `video.js` 先运行并污染 `window.Vue`（含不可配置 `$router`）与 `window.UserStatus`，切旧版时 `old_vendor.js` 自动执行 `window.Vue.use(VueRouter)` 抛 `Cannot redefine property: $router` 崩溃，且 `readyState === "complete"` 导致 `load` 事件 0ms 提前派发丢失底栏、`player.disconnect()` 异步误清空旧版 `#bofqi`。
- **改动**：更新 `src/index.ts`（提取 `#app.__vue__.$store.state`）、`src/page/page.ts`（`cleanupModernRuntime` + 等待 `vdom.scriptsReady` 后派发 `load`）、`src/page/av.ts`、`src/page/list.ts`、`src/io/api-view-detail.ts`、`src/core/player.ts`、`src/utils/vdomtool.ts`、`src/utils/hook/node.ts`，并构建发布 `v10.13.9`（commit `81925c97`）。

## [2026-10-31 15:38 +09:00] 适配新版 B 站视频合集 (ugc_season) 功能并支持多视频与多P分集联动 (v10.13.10)
- **根因**：B 站合集改版后由单一视频多 P 转为多个独立视频聚合，且部分视频自身仍带有多 P。旧版插件原先强制隐藏顶部 `#v_multipage` 且未将右侧默认激活为合集 Tab，造成选集入口丢失；且播放器切集切 P 重建 DOM 时会将「合集」回退为「播单」，切 P 触发路由更新时存在 `asyncData` 报错。
- **改动**：更新 `src/page/av.ts`、`src/page/list.ts`、`src/core/player.ts`、`src/core/bilibili-old.ts`、`src/index.ts`、`tampermonkey/manifest.json`，支持右侧合集面板自动展开、保持「合集」标签与空间跳转、顶部与右侧选集联动、修复切 P 异常，重新构建并发布 `v10.13.10`。

## [2026-11-01 15:58 +09:00] 修正个人空间 (space.bilibili.com) 为极简旧版迷你顶栏形态 (v10.13.11 / 多模型协同流水线: Magpie Gemini 4 Argon 规划与审查 + App Gemini 3.8 Flash 编码)
- **归档**：规划与审查文档归档于 `.handoff/v10.13.11/plan_space_mini_header.md` 及 `.handoff/v10.13.11/review_space_mini_header.md`。
- **根因与诉求更正**：用户反馈空间页不需要全站 2233 钓鱼大 Banner 与全站各频道二级菜单（会与空间自带的个性装扮 Banner 发生堆叠），只需要最顶部的经典半透明迷你导航条（`miniHeader`：左侧主站/直播等导航，右侧投稿/头像/动态等）。上一轮因将 `isMiniHead` 判定为 `false`，强行加上了 `has-menu` 并加载了 `banner()` 与 `primaryMenu()`。
- **改动**：
  1. `src/page/header.ts`：在 `Header.isMiniHead` 中对 `space.bilibili.com` 明确返回 `true`；在 `mountOldHeader` 中对 `primaryMenu()` 与 `banner()` 的两处调用增加 `!Header.isMiniHead(target)` 守卫；在 `old-space-header-fix` 样式中补充 `.z-top-container { position: relative; z-index: 1000; }`。
  2. `src/page/space.ts`：在 `PageSpace.rewrite` 中移除 `else` 分支中的 `Header.primaryMenu(); Header.banner();`。
  3. 执行 `npm run tampermonkey; npm run chrome` 构建通过，Reviewer (Gemini 4 Argon) 审查通过 (Approved)。

## [2026-11-01 16:04 +09:00] 发布 v10.13.11 并合并推送至远程仓库
- **提交信息**：`v10.13.11: 修复个人主页(space)旧版迷你顶栏显示与DOM重构挂载`（commit `f0041334`）。
- **合并与推送**：已合并至 `master`（merge commit `1fef26ce`），并全量推送至 `origin/dev-update` 与 `origin/master`。工作区已恢复 Clean 状态。

## [2026-11-07 16:49 +09:00] 个人空间 (space.bilibili.com) 恢复账户注册时间显示（方式 B）与全局三角色隔离规则加固 (v10.13.12)
- **归档**：由主代理（Gemini 4 Argon）亲自编写并归档 `.handoff/v10.13.12/plan_space_jointime.md` 与 `.handoff/v10.13.12/review_space_jointime.md`（Round 1 驳回并拦截 3 项实质缺陷，Round 2 复审通过 Approved）。
- **根因**：① 原 `account.bilibili.com/api/member/getCardByMid` 已 404 下线，且所有公开接口对他人 `regtime`/`jointime` 均已服务端脱敏置 0；② `src/page/space.ts` 中 `jointime()` 被写在 `status.space` 的 `else` 分支导致开启旧版个人空间时互斥跳过；③ 原选择器仅适配新版 `.section.user-info`，未适配旧版空间 `.user .info .meta .row`。
- **改动**：
  1. `src/io/urls.ts`：新增 `CARD` 与 `MEMBER_CALENDAR_EVENT` 接口常量。
  2. `src/io/account-getcardbymid.ts`：实现 `getSpaceJointime(mid)`（本人空间调用创作中心日历接口获取精确到秒注册时间，支持 `fetch` 与 `GM.fetch` 容灾及内存缓存）与 `estimateJointimeByMid(mid)`（采用 Gemini 4 Argon 校准的 15 个真实 B 站历史发号里程碑锚点对 `< 7 亿` 老号分段线性插值估算年月，`>= 7 亿` 返回 `null`）。
  3. `src/page/space.ts`：解除 `user.addCallback` 分支互斥；实现 `resolveMid()` 仅在根路径 `/` 回退登录 `uid`；在 `tryMount()` 中结合 `.item.uid` DOM 文本二次实锤校准 `mid`、状态锁防并发竞态、使用 `createElement` + `textContent` 安全组装 `.item.jointime` 并注入 `-209px -84px` 日历图标样式；执行 `npm run tampermonkey` 与 `npm run chrome` 零报错构建完成。
  4. 全局配置 `C:\Users\shiki847\.gemini\config\GEMINI.md`：写入 Planner/Reviewer 与 Coder 的目录写权限物理隔离铁律，严禁 Coder 子代理触碰 `.handoff/` 下任何文档。


## [2026-11-08 00:52 +09:00] 修复下载视频点击链接 0:00 黑屏无视频问题，恢复新标签页在线播放预览 (v10.13.13 / 多模型协同流水线: Gemini 4 Argon 规划与审查 + Gemini 3.8 Flash 编码)
- **归档**：由主代理（Gemini 4 Argon）亲自编写并归档 `.handoff/v10.13.13/plan_download_video_preview.md` 与 `.handoff/v10.13.13/review_download_video_preview.md`（审查通过 Approved）。
- **根因**：① `src/core/download.ts` 中 `getMp4()` -> `flv()` 请求 `playurl` 时未传 `platform=html5`，B 站下发 `platform=pc` 直链；在新标签页打开时，内置 `<video>` 发起 `Range` 请求的 `Referer` 变为 CDN 链接自身（Self Referer），被 `upos-sz-mirrorcosov.bilivideo.com` 拦截返回 `403 Forbidden` 导致 `0:00` 黑屏；② Chrome 扩展版 `GM.modifyRequestheader` 传入含非 ASCII 中文字符的 `Content-Disposition: attachment; filename="..."` 导致整条 `declarativeNetRequest` 规则被 Chrome 报错拒绝，且强加 `attachment` 阻止在线预览；③ `chrome/background.ts` 的 `updateSessionRules` 等 4 个异步消息分支漏写 `return true;` 导致消息通道提前关闭。
- **改动**：
  1. `src/io/api-playurl.ts`：在 `IApiPlayurl` 接口中新增可选字段 `platform?: string;` 与 `high_quality?: number;`。
  2. `src/core/download.ts`：`flv()` 显式传入 `{ avid, cid, platform: 'html5', high_quality: 1 }` 获取免 Referer 签名的 HTML5 MP4 直链；`getMp4()` 增加 `hasHtml5Mp4` 检查与 `BLOD.pgc` 降级回退；`pushDownload()` 移除含非 ASCII 字符的 `Content-Disposition` 响应头并将 `urlFilter` 规范化为 `${targetUrl.origin}${targetUrl.pathname}`。
  3. `chrome/background.ts`：在 `executeScript`、`insertCSS`、`updateRulesetOptions`、`updateSessionRules` 四个异步分支补齐 `return true;`。
  4. 执行 `npm run tampermonkey` 与 `npm run chrome` 双端零报错构建完成。


## [2026-11-16 23:16 +09:00] 修复最上方顶部导航栏偶发消失问题 (v10.13.14 / 多模型协同流水线: Gemini 4 Carbon 规划与审查 + Gemini 4 Hydrogen 编码)
- **归档**：由主代理（Gemini 4 Carbon）亲自编写并归档 `.handoff/v10.13.14/plan_header_disappear_fix.md` 与 `.handoff/v10.13.14/review_header_disappear_fix.md`（Round 1 拦截 3 项并发轮询与动态弹窗 iframe 边界缺陷，Round 2 复审通过 Approved）。
- **根因**：① `src/index.ts` 中 `new Header()` 所在的 `user.addCallback` 先于 `new PageDynamic()` 注册；当 `GM.getValue` 返回稍慢、原网页已解析出 `#biliMainHeader` 或 `.bili-header__bar` 时，`hookHeadV2` 的一次性 `poll` 立即同步命中原网页并终止，将 `this.oldHeader` 与 `<script src="jquery.min.js">` 插进即将废弃的原网页 `body`，随后 0ms 后 `PageDynamic.rewrite()` 调用 `this.updateDom()` 替换整棵 `document.documentElement` 将其连根冲掉且未调用 `Header.remount()`；② `dynamic.html` 中 `#bili-header-container` 同时带有 `z-top-container` 类名但被 CSS `display: none !important` 隐藏，存在双容器冲突；③ 新版脚本或模板内 `bili-header.umd.js` 可能在 `jquery.min.js` 加载期间写入缺少 `loadLoginStatus` 的 `window.UserStatus` 导致 `header.js` 跳过初始化，且 CSR 页面水合缺乏 `body` 子节点脱离守护。
- **改动**：
  1. `src/page/header.ts`：增加 `Header` 单例防重入守卫与 `isDynamicNavPage()` 守卫；`isMiniHead()` 显式适配 `t.bilibili.com`；抽离 `findHeaderTarget()` 并为 `hookHeadV2()` 增加防重轮询锁；新增 `onDomReplaced()` / `reconcileAfterDomReplace()`（自动区分现代占位模板与原生 `.z-top-container` 模板避免双顶栏）、幂等 `remount()`、`mountToken` 代数隔离、`loadScriptWithTimeout()`、双阶段 `cleanIncompatibleUserStatus()`、剥离 `#bili-header-container` 的 `z-top-container` 类名、空渲染单次自愈重试及 `observeBodyForHeader()` 存活守护。
  2. `src/page/page.ts`：在 `updateDom()` 完成 `this.vdom.replace(document.documentElement)` 后统一调用 `Header.onDomReplaced()`。
  3. `src/page/dynamic.ts`：对齐 `space.ts` 规范，移除冗余的 `Header.primaryMenu()` / `Header.banner()`，在 `rewrite(status.header)` 中幂等调用 `Header.remount()`。
  4. `tampermonkey/manifest.json`：版本号升级至 `10.13.14`，并执行 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 双端零报错构建完成。


## [2026-11-16 23:41 +09:00] 修复动态页出现上下双层重复顶栏问题并对齐 Git 直线历史 (v10.13.15)
- **根因**：经拆解 `jinkela/header/header.js` 源码确认，其内部调用 Vue 2 `Le.$mount(".z-top-container")` 会将 `this.oldHeader` 占位节点直接替换为 `<div id="bili-header-m" class="bili-header-m">`，导致挂载成功后 `document.body.contains(this.oldHeader)` 变为 `false` 且 `this.oldHeader.children.length` 恒为 `0`。`v10.13.14` 的 `observeBodyForHeader` 因此误将空 `this.oldHeader` 重新插回 `body` 顶部，并在 `2500ms` 自检时误触发 `resetAndMount` 二次加载 `header.js` 渲染出第二条 `#bili-header-m`。
- **改动**：
  1. `src/page/header.ts`：新增 `getRenderedOldHeader()`（识别 `#bili-header-m, .bili-header-m` 并自动剔除重复节点）与 `isOldHeaderPresentInDom()`；更新 `observeBodyForHeader()` 缓存 `renderedHeaderEl`，在 `#bili-header-m` 在位时不再插回 `oldHeader`；将 `2500ms` 重试条件修正为 `!this.getRenderedOldHeader()`；`resetAndMount()` 重建干净 `oldHeader` 并清理残留 `.bili-header-m`。
  2. `tampermonkey/manifest.json`：升级至 `10.13.15`，完成 `npm run tampermonkey` 与 `npm run chrome` 双端零报错构建，并按 `merge.ff=only` 直线历史提交同步 `dev-update` 与 `master`。


## [2026-11-26 23:40 +09:00] 修复打开视频页标签标题变成 URL（空标题）与占位标题残留问题 (v10.13.16)
- **根因**：延迟注入时新版视频页 Vue 2 `#app.__vue__` 已提前挂载并安装 `vue-meta`。`Page.cleanupModernRuntime()` 调用新版 `vm.$destroy()` 触发了新版 `vue-meta` 的 `destroyed` 钩子（注册 50ms `setInterval` 检测 `t.$el.offsetParent === null`）；DOM 替换后该定时器触发新版残留 `vm.$meta().refresh()`，按已销毁的空组件树计算出 `{ title: "" }`，直接将 `document.title` 清空成 `""`（标签页回退显示 `bilibili.com/video/av...`）并删除全部 `[data-vue-meta]` 标签。此外旧版 `vue-meta` 依赖 `requestAnimationFrame` 在后台标签页不触发，且 `updateDom()` 会还原 CSR 占位标题 `"视频去哪了呢"`。
- **改动**：
  1. `src/page/page.ts`：新增 `disarmModernVueMeta()`，在 `cleanupModernRuntime()` 调用 `vm.$destroy()` 前递归解除新版 Vue 组件树（`$root`/`$children`）及原型链 / `window.Vue.prototype` 上的 `vue-meta`（置空 `_hasMetaInfo`/`_vueMeta` 并覆写 `$meta` 为空操作）；在 `updateDom()` 标题还原逻辑中过滤 `"视频去哪了呢"`。
  2. `src/page/av.ts`、`src/page/list.ts`：新增带 `titleSyncToken` 与 `!this.destroy` 守卫的 `syncDocumentTitle()`，在 `handleDetailData()`、`getVideoInfo()` 及 `callAppointPart()` 中同步写入 `document.title` 并在挂载后做轻量兜底校正。
  3. `tampermonkey/manifest.json`：版本号升级至 `10.13.16`，完成 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 零报错构建，并按 `merge.ff=only` 直线历史提交推送至 `dev-update` 与 `master`。


## [2026-11-27 00:10 +09:00] 修复打开视频页偶发退化为“旧版顶栏 + 无样式新版视频 DOM / 无播放器”竞态问题 (v10.13.17)
- **根因**：① 新版视频页主包 `/bfs/static/jinkela/video/video.<hash>.js` 为独立单包（不使用 `window.webpackJsonp`），原 `webpackBlock` 对其无效；② 新版内联脚本注册了 `2500ms setTimeout` 与 `Player_Initialized` 回调调用 `window.loadScript` 延迟注入 `video.<hash>.js`，而 `src/core/player.ts` 中对 `window.loadScript` 的拦截写在 `await oldPlayer.disconnect()` 之后，彼时 `new PageAV()` 已同步将 `window.__INITIAL_STATE__` 锁死为 `undefined`，导致 `blockedUrl` 为空、拦截彻底失效；③ `node.ts` 未对动态注入的新版视频脚本设防，且后台标签页/延迟注入时已启动下载的 `<script>` 即使被 `neutralizeOriginalScripts()` 移除仍会在下载完成后执行，其入口 `bj.$mount("#app")` / `bj.$mount("#video-page-app")` 会直接覆盖旧版 `av.html` 的 `#app`，因旧版 `<head>` 无新版 CSS 且新版播放器已被阻断，形成截图中的“旧顶栏 + 无样式新版 DOM”破版画面。
- **改动**：
  1. `src/utils/hook/node.ts`、`src/index.ts`：新增可逆动态脚本门禁 `deferScripts` / `blockScripts` / `releaseScripts`（覆盖 `appendChild`/`insertBefore`/`append`/`prepend`），配置未就绪前暂缓新版 `video/` 与 `playlist/` 脚本，启用旧版后永久拦截丢弃，未启用则原样重放。
  2. `src/core/player.ts`：抽离 `blockModernLoadScript()`（结合 `insertScripts` 与正则匹配），提前至 `EmbedPlayer()` 中 `await oldPlayer.disconnect()` 之前同步执行，并在 `disconnect` 完成后仅清理仍在当前文档中的原新版播放器容器。
  3. `src/page/page.ts`、`src/utils/hook/webpack.ts`、`src/page/av.ts`、`src/page/list.ts`：`neutralizeOriginalScripts()` 剥离 `src` 前打标 `__BLOD_NEUTRALIZED__` / `__BLOD_ORIGINAL_SRC__`；`cleanupModernRuntime()` 扩展 `#playlist-video-app` 并解除实例与原型链 `$mount`；新增 `guardModernVue()` 精准拦截延迟到达的新版 `video.js` 写 `window.Vue = r.default`（废除 `$mount`/`$meta` 并抛错中止，不影响第三方扩展）；`Webpack` 适配中和标记、栈回溯并忽略现代 webpack 4 数组残留；补齐 `list.ts` 对 `/bfs/static/jinkela/playlist/` 与 `/bfs/seed/jinkela/short/player/` 的模式匹配。
  4. `tampermonkey/manifest.json` 升级至 `10.13.17`，通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 零报错构建及 6 项竞态场景自动化验证，并按 `merge.ff=only` 直线历史提交推送至 `dev-update` 与 `master`。


## [2026-12-12 23:08 +09:00] 全链路代码量精简、静态资产瘦身与运行热路径性能优化（v10.13.18）
- **实测效果**：油猴产物 `tampermonkey/main.user.js` 由 `1,676.2 KB` 降至 `688.6 KB`（**-58.9%**）；Chrome 扩展 `dist/index.js` 由 `953.8 KB` 降至 `685.6 KB`（**-28.1%**）；`src/` 净减 `16,555` 行（**-36.7%**），12 个核心 `.ts` 文件净减 `442` 行（**-8.7%**，其中 `list.ts` 单文件 `-64.4%`）。
- **改动**：
  1. **构建与静态资产**：`tampermonkey/build.mjs` 开启 `minify: true`；双端构建加入 `esbuild` `.css`/`.html` 轻量压缩插件，`chrome/build.mjs` 补齐 `await Promise.all` 与 `target: "chrome76"`；无损压缩 `src/json/index-icon.json`（`183.1 KB -> 49.3 KB`，559 条全保留并修复 12 条 `https:https://` 错链）与 `src/json/toview.json`（`117.1 KB -> 3.8 KB`，保留 1 条维持 TS schema）；删除冗余 `src/html/list.html`。
  2. **代码去重**：重构 `PageList extends PageAV`（`src/page/av.ts`、`src/page/list.ts`）；抽取 `webpack.ts` 公共 `isScriptBlockedByPatterns()` 合并三处脚本拦截判断；`src/core/comment.ts` 增加单例守卫防止双份初始化。
  3. **热路径与起播提速**：`node.ts`/`xhr.ts` 改用 `Map` + 非脚本/无规则 O(1) 快速短路并移除 `xhrHook.async` 死定时器与 `rules` 无限膨胀；`webpack.ts` 缓存 `wrapper`；`page.ts` 去重 Vue 原型链遍历、移除 10 秒 50ms 轮询、`loadedCallback` 改用 `load` 事件；`vdomtool.ts` 清理脚本超时定时器并减少热循环数组分配；`element.ts` 修复 `addCss` 重复追加匿名 `<style>` 的 bug；`url.ts` 增加快速短路并将全页 `<a>` 扫描延后至 `requestIdleCallback`；`header.ts` 合并选择器、复用 `fetchEntrance()`、提前终止 `.z_top_container` 3 分钟空轮询、合并 `styleFix` 并按需还原 `indexIcon`；`player.ts` 并行预取 `jQuery` 与播放器组件/样式并去重 `playerSettings` 写盘。
  4. **验证与发布**：`tampermonkey/manifest.json` 升级至 `10.13.18`，通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 及 7 项自动化回归检查；生成插件版迁移指南 `.handoff/plugin_perf_migration_guide.md` 与纯代码补丁 `.handoff/perf_code_only.diff`，并按 `merge.ff=only` 直线历史提交推送至 `dev-update` 与 `master`。


## [2026-12-12 23:54 +09:00] 修复旧版 jQuery CDN 超时导致的白屏问题（v10.13.19 / 3b9972d4）
- **根因**：`//static.hdslb.com/js/jquery.min.js` 在部分网络及无缓存环境下长期超时挂起；旧版 HTML 模板中的该外链经 `VdomTool` 设为 `async = false` 顺序执行后，会直接卡死阻塞后续脚本与整页渲染导致白屏。
- **改动**：
  1. `src/io/urls.ts`：将 `URLS.JQUERY` 改为 `URLS.P_AUTO + URLS.D_S1 + '/bfs/static/jinkela/long/js/jquery/jquery1.7.2.min.js'`。
  2. `src/utils/vdomtool.ts`：引入 `URLS`，在 `createElement()` 设置属性时对 `script[src="//static.hdslb.com/js/jquery.min.js"]` 自动重定向为 `URLS.JQUERY`。
  3. `tampermonkey/manifest.json` 升级至 `10.13.19`，通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 及外层/内层 `MODULES` 语法校验，并按 `--ff-only` 直线同步推送至 `origin/dev-update` 与 `origin/master`（commit `3b9972d4`）。


## [2026-12-13 12:23 +09:00] 修复视频页播放量/弹幕量/硬币数/收藏数显示为 `--` 问题（v10.13.20）
- **根因**：`v10.13.18` 将 `PageAV.handleDetailData()` 中的 `/x/web-interface/archive/stat?` hook 改为延迟 `JSON.stringify(stat)`，但 `const stat = res.data.View.stat || {}` 未浅拷贝；旧版 `video.b1b7706abd590dd295794f540f7669a5d8d978b3.js` 的 `loadVideoData` 收到 `view/detail` 后会原地将 `View.stat` 的 `view`/`danmaku`/`coin`/`favorite`/`share` 覆写为 `"--"`，导致 `checkoutCacheData()` 请求到的统计数据全为 `"--"`。
- **改动**：
  1. `src/page/av.ts`：`handleDetailData()` 改为 `const stat = res.data.View.stat ? { ...res.data.View.stat } : {};` 浅拷贝快照，并与插件仓 `d:\Desktop\bilibili_old_ext`（`v1.1.1`）同步修复。
  2. `tampermonkey/manifest.json` 升级至 `10.13.20`，通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 及外层/内层 `MODULES` 语法校验，并按 `--ff-only` 直线同步推送至 `origin/dev-update` 与 `origin/master`。


## [2026-12-22 12:54 +09:00] 修复历史记录页白屏加载卡死与失效 CDN 外链阻塞问题（v10.13.21 / bf62c5e9）
- **根因**：① 全仓 16 个旧版模板中唯独 `src/html/history.html` 写了 `https://static.hdslb.com/js/jquery.min.js`，绕过 `vdomtool.ts` 的 `=== '//static.hdslb.com/js/jquery.min.js'` 替换；`static.hdslb.com` 挂起 11.8s+ 返回 502/ORB 且 `VdomTool` 默认 `async = false`，堵死整条脚本执行队列；② 同域失效的 `footer.js` 排在主脚本之前造成二次阻塞，`favicon.ico` 持续 pending；③ `history.html` 加载 2MB `header-v2/header.js` 导致重复顶栏，`PageHistory` 缺少新版脚本门禁，且 `archive()` 中 `new URL(args[1])` 未传 base URL 导致「纯视频历史记录」静默抛错失效。
- **改动**：
  1. `src/io/urls.ts`、`src/utils/vdomtool.ts`、`src/page/header.ts`：新增 `URLS.FOOTER`（`//s1.hdslb.com/bfs/seed/jinkela/footer-v2/footer.js`），将 `vdomtool.ts` 升级为协议无关正则统一替换 `jquery.min.js` 与 `footer.js`，`Header.loadOldFooter()` 改用 `URLS.JQUERY` 与 `URLS.FOOTER`。
  2. `src/html/history.html`、`src/page/history.ts`、`src/index.ts`：替换为 `s1.hdslb.com` 有效脚本并将 `footer.js` 后置、切换经典 `header/header.js` 与 `//www.bilibili.com/favicon.ico`；补齐历史记录页早期脚本门禁（`earlyGateKept`）与 `neutralizeScriptPatterns`、修正标题与 `new URL(args[1], location.href)`；并与 `d:\Desktop\bilibili_old_ext`（`v1.1.2`）同步修复。
  3. `tampermonkey/manifest.json` 升级至 `10.13.21`，通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome` 及外层/内层 `MODULES` 语法校验，并按 `--ff-only` 直线同步推送至 `origin/dev-update` 与 `origin/master`（commit `bf62c5e9`）。


## [2026-12-23 22:36 +09:00] 修复搜索页首屏先闪现“顶栏 + 页脚顶到上方”再显示搜索结果的问题（双仓同步，待提交）
- **根因**：`v10.13.21` 将 `static.hdslb.com/common/js/footer.js` 全局重定向至高速的 `s1.hdslb.com/bfs/seed/jinkela/footer-v2/footer.js`；旧版 `search.js` 在 `window.__INITIAL_STATE__` 为空时需先异步等待 `x/web-interface/search/all/v2` 返回才执行 `app.$mount('#search-app')`，期间 `#search-app` 高度为 `0`；而 `footer-v2/footer.js` 立即把 `.footer.bili-footer` 替换为 `.international-footer`，使 `search.0.css` 原有 `.bili-footer { display: none }` 失效，导致 456px 页脚顶在顶栏下方闪现约 600ms。同时 `PageSearch` 缺少新版脚本门禁、`this.style()` 位于 `updateDom()` 之前、`favicon.ico` 仍指向 `static.hdslb.com`，且海外 `/zh-Hans/all` 路径会导致旧版路由失配空白。
- **改动**：
  1. `src/html/search.html`：`<head>` 内联 0ms CSS 在 `#search-app` 未被替换（或 `#server-search-app:empty`）时隐藏 `.international-footer`/`.bili-footer`，挂载后自动显示底部页脚；`favicon.ico` 与 `jquery`/`footer.js` 直指 `www.bilibili.com` 与 `s1.hdslb.com`。
  2. `src/page/search.ts`、`src/index.ts`：补齐 `isInitialSearchPage` 早期门禁（统一 `earlyGateKept` 放行）与 `neutralizeScriptPatterns`（拦 `laputa-search`/`laputa-header`/`laputa-footer`/`b-mirror`）；`this.style()` 移至 `updateDom()` 之后；`location()` 同步剥离 `/zh-[a-z]+` 语言前缀；与 `d:\Desktop\bilibili_old_ext` 双仓同步修复。
  3. 通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome`、`node --check` 与内层 `MODULES` `new Function("GM", MODULES)` 语法校验，并在扩展仓通过无头 Edge CDP 与 `cua-driver` 实机登录态复测。改动暂留本地工作区待用户确认提交。
