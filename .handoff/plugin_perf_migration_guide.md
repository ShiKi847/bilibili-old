# Bilibili-Old 插件版（Chrome 扩展）性能与代码量优化迁移指南

> **来源基线**：`d:\Desktop\bilibili_old`（基于 `v10.13.17` 之上完成的精简与提速改造）
> **配套纯代码补丁**：`d:\Desktop\bilibili_old\.handoff\perf_code_only.diff`（仅含 `chrome/build.mjs` 与 12 个 `src/**/*.ts`，不含体积巨大的 JSON 与油猴产物，方便直接对照）
> **实测收益（Chrome 扩展 `dist/index.js`）**：`953.8 KB -> 685.6 KB`（**-28.1%**），核心热路径消除 3 分钟空轮询、重复网络请求、重复样式注入与高频 DOM 劫持开销。

---

## 一、迁移原则与安全边界（必读）

1. **禁止盲目 `git apply`**：请结合当前插件版仓库的实际代码逐文件核对后再修改（尤其是 `chrome/build.mjs`、`src/page/header.ts`、`src/page/list.ts`、`src/core/player.ts`）。
2. **严禁回退历史竞态修复**：必须完整保留 `v10.13.9`–`v10.13.17` 的全部稳定性逻辑：
   - 三层新版视频脚本阻断（`node.ts` 可逆门禁 + `player.ts` 在 `await disconnect()` 前同步劫持 `window.loadScript` + `page.ts` 打标中和 & `guardModernVue`）；
   - 新版 Vue `$destroy()` 前的“三解除”（`$router`、`disarmModernVueMeta`、`disarmModernVueMount`）；
   - 旧版顶栏基于 `#bili-header-m, .bili-header-m` 的三态守护；
   - `PageAV` / `PageList` 的 `syncDocumentTitle` 标题双保险；
   - 保持 `list.ts` 全分页拉取与 `comment.ts` 的 `getPageCount` 串行顺序，不擅自截断。
3. **插件版特有注意点**：
   - **不需要**修改 `tampermonkey/build.mjs` 或 `tampermonkey/main.user.js`（如果插件版仓库不含油猴部分则跳过）；
   - **版本号**位于 `chrome/manifest.json`（视插件版仓库实际路径），本指南不强行改动版本号，由用户决定是否升级；
   - **验证命令**：以 `npx tsc --noEmit -p chrome/tsconfig.json` 与 `npm run chrome`（或插件版对应构建命令）为准。

---

## 二、改造清单（按文件分组）

### 模块 A：构建与静态资源瘦身（`dist/index.js` 体积直降 ~268 KB）

1. **`chrome/build.mjs`**
   - 增加构建期轻量文本压缩插件 `textMinifyPlugin`：
     - `.css` 文件用 `esbuild.transformSync(raw, { loader: 'css', minify: true })` 压缩；
     - `.html` 文件先占位保护 `<script>` / `<pre>` / `<textarea>` 原文不变，压缩内联 `<style>`，再剔除 HTML 注释与标签间多余空白换行。
   - 补齐 `await Promise.all([...])` 等待资源复制与两次 `esbuild.build` 全部完成，并为 `src/index.ts` 补齐 `target: "chrome76"`。
   - 具体实现直接对照 `perf_code_only.diff` 中 `chrome/build.mjs` 段落。

2. **删除重复模板 `src/html/list.html`**
   - 先核对当前仓库 `src/html/list.html` 是否与 `src/html/av.html` 内容一致且仅被 `src/page/list.ts` 引用；确认后删除 `src/html/list.html`（`PageList` 继承 `PageAV` 后直接复用 `av.html`）。

3. **无损压缩 `src/json/index-icon.json`（183 KB -> 49 KB，全量保留 559 条动图）与精简 `src/json/toview.json`（117 KB -> 3.8 KB）**
   - **不要手动改 JSON**，确认 `src/json/index-icon.json` 与 `src/json/toview.json` 存在后，在插件版仓库根目录直接运行以下 Node 脚本完成无损转换（会保留全部 559 条顶栏动图并顺带修复原数据中 `https:https://` 错链；`toview.json` 保留第 1 条元素以确保 TypeScript `resolveJsonModule` 推导类型 100% 兼容）：

```js
// 在插件版仓库根目录通过 node 执行
const fs = require('fs');

// 1. 无损压缩 src/json/index-icon.json
const icon = JSON.parse(fs.readFileSync('src/json/index-icon.json', 'utf8'));
const fix = icon.fix.map(x => {
  const iconShort = (x.icon || '')
    .replace(/^https:\/\/i0\.hdslb\.com\/bfs\/active\//, '0/')
    .replace(/^https:\/\/i1\.hdslb\.com\/bfs\/active\//, '1/')
    .replace(/^https:\/\/i2\.hdslb\.com\/bfs\/active\//, '2/')
    .replace(/^https:\/\/i0\.hdslb\.com\/bfs\/activity-plat\//, 'p/');
  const rawLinks = (x.links || []).map(u => u.replace(/^https:https:\/\//, 'https://'));
  const def1 = `https://search.bilibili.com/all?keyword=${encodeURIComponent(x.title || '')}`;
  const def2 = `https://search.bilibili.com/all?keyword=${x.title || ''}`;
  if (rawLinks.length === 1 && (rawLinks[0] === def1 || rawLinks[0] === def2)) {
    return [x.id, x.title, iconShort];
  }
  const compactLink = u => u.replace(/^https:\/\/search\.bilibili\.com\/all\?keyword=/, '?');
  const packed = rawLinks.length === 1 ? compactLink(rawLinks[0]) : rawLinks.map(compactLink);
  return [x.id, x.title, iconShort, packed];
});
fs.writeFileSync('src/json/index-icon.json', JSON.stringify({ fix }), 'utf8');

// 2. 精简 src/json/toview.json（保留 1 条以维持 TS 类型 schema）
const tv = JSON.parse(fs.readFileSync('src/json/toview.json', 'utf8'));
if (Array.isArray(tv.list) && tv.list.length > 1) {
  tv.list = [tv.list[0]];
  tv.count = 1;
}
fs.writeFileSync('src/json/toview.json', JSON.stringify(tv, null, 4), 'utf8');
```

   - **必须同步修改 `src/page/header.ts` 的 `Header.indexIcon()`**（见模块 C）来按需还原紧凑元组，否则顶栏动图字段格式不匹配！

---

### 模块 B：业务代码去重与重复实例化修复

1. **`src/page/av.ts` & `src/page/list.ts`（净删 ~648 行重复代码）**
   - `PageAV` 构造函数支持 `constructor(autoInit = true)`，拆出 `initBaseState()`、`resolveInitialAid()`、`prefetchDetail()`、`setupAvHooks()`、`updatePartUrl()` 及 `protected enableUgcSection = true`。
   - `PageList` 改为 `export class PageList extends PageAV`，设 `enableUgcSection = false`，构造中调用 `super(false)` -> `initBaseState()` -> `neutralizeOriginalScripts()` -> 解析列表参数 -> `prefetchDetail()` -> `setupAvHooks()` -> `initList()`，并覆写 `updatePartUrl()` 处理 `/list/` 地址栏更新。
   - 删除 `list.ts` 中复制自 `av.ts` 的 12 个通用方法、内部重复的 `updateStaff()`、未用的 `updateUpInfo()`、`apiRelation` 导入与生产 `console.log`。
   - 在 `PageAV.handleDetailData()` 中：记录 `removeStatHook` / `removePlaytagHook`，重新触发时先注销旧 hook 防切视频泄漏，并将 `JSON.stringify` 延后到拦截回调真正被请求时执行（`playtag` 首次序列化后缓存）。

2. **`src/utils/hook/webpack.ts` & `src/page/page.ts`**
   - 从 `webpack.ts` 导出公共函数 `isScriptBlockedByPatterns(patterns)`，替代 `webpack.ts`、`page.ts`（`guardModernVue`、`guardWebpackJsonp`）三处重复的脚本来源/调用栈判断逻辑。

3. **`src/core/comment.ts`**
   - 添加 `private static instance?: Comment;` 单例守卫，避免视频页/列表页在 `PageAV`/`PageList` 与 `src/index.ts` 中两次 `new Comment()` 重复注册 `jsonpHook` 和覆写全局属性。

---

### 模块 C：首屏速度与运行热路径提速

1. **`src/utils/hook/node.ts`**
   - 用 `Map<number, [string[], Function]>` + 自增 `nextJsonpId` 替代稀疏数组 `jsonp` 与 `delete jsonp[id - 1]`。
   - 在 `appendChild` / `insertBefore` / `append` / `prepend` 外层增加 `if (scriptGateMode !== 'off' || jsonp.size)` 快速跳过；`checkJsonp()` 入口先判 `node.nodeType !== 1 || (node.nodeName !== 'SCRIPT' && node.nodeName !== 'script')`；`append`/`prepend` 用 `for` 循环替代 `forEach` 闭包。

2. **`src/utils/hook/xhr.ts`**
   - 用 `Map` 替代稀疏数组 `rules`，`open` 在 `!rules.size || !rest[1]` 时直接透传 `open.apply(this, rest)`。
   - 移除 `xhrHook.async` 中同步创建又立即同步 `clearInterval` 的无效 50ms `setInterval`。
   - `xhrHook.async` 在 `once = false` 时通过原 `id` 放回 `Map`（并增加 `removed` 标记防已注销的 hook 在 `finally` 复活），消除 `rules` 无限膨胀。

3. **`src/utils/hook/webpack.ts`**
   - `Webpack` 缓存 `this.wrapper`（`ensureWrapper()`），避免每次读取 `window.webpackJsonp` 都新建闭包；`blockedPatterns` 为空时直接短路不调用 `isScriptBlockedByPatterns`。

4. **`src/page/page.ts`**
   - 将 `noopMeta` / `noopMount` 提取为模块级常量；
   - `disarmModernVueMeta()` 维护 `disarmedProtos = new Set<object>()`，避免对 `#app` 下每个子组件重复遍历并 `Object.defineProperty` 同一个 `Vue.prototype`；
   - `guardWebpackJsonp()` 移除冗余的 10 秒 `50ms setInterval`（在 `get` 与 `set` 中按需 `wrapPush()` 即可，保留 10 秒后还原属性描述符的 `setTimeout`）；
   - `loadedCallback()` 用 `readyState === 'complete'` 直接执行 + `window.addEventListener('load', () => setTimeout(dispatchLoad, 0), { once: true })` 替代 100ms `poll`。

5. **`src/utils/vdomtool.ts` & `src/utils/element.ts`**
   - `VdomTool`：`toFragment` / `createElement` / `createSVG` 用 `for...in` 和索引 `for` 替代 `Object.entries().forEach()`；`<script src>` 的 10 秒兜底定时器在 `load`/`error` 触发时立刻 `clearTimeout`。
   - `element.ts`：修复 `addCss(txt, id, parrent)` 在 `#id` 已存在时仍追加匿名 `<style>` 的 bug（存在则仅在内容变化时更新 `textContent` 并直接返回）；用 `style.textContent = txt` 替代 `appendChild(createTextNode)`；`loadScript` / `loadStyle` 监听加 `{ once: true }`。

6. **`src/core/url.ts`**
   - `clear()` 增加快速短路：跳过 `javascript:` / `mailto:` / `#` / `passport.bilibili.com`；若既无 `?` 又无 `/[Bb][Vv]1/` 直接返回；有 `?` 时仅遍历实际存在的 `params` 键检查 `paramsSet.has(key)`。
   - `location()` 与 `anchor()` 仅在净化结果与原值不同时才调用 `replaceState` 或写 `d.href`。
   - `DOMContentLoaded` 立即执行 `this.location()`，将全页 `this.anchor(document.querySelectorAll("a"))` 推迟至 `requestIdleCallback`（降级 `setTimeout(..., 1000)`），避免阻塞首屏。

7. **`src/page/header.ts`**
   - `Header.indexIcon()` 同步适配精简后的 `index-icon.json`（按需展开 `p/`、`0/`、`1/`、`2/` 图标前缀与 `?` 搜索链接前缀，返回与原结构 100% 一致的响应对象）。
   - `dynamicNewFetchHook` 与 `iframeJSFetchHook` 改为在 `hookDynamicNew()` / `hookIframeJS()` 内惰性初始化，且 `hookIframeJS()` 先判断 `if (!res.url.includes('.js')) return;` 再 `await res.text()`。
   - `feedCount()` 中 `dynamic_num` 拦截复用 `await Header.fetchEntrance()`，消除重复请求 `dynamic/entrance`。
   - `findHeaderTarget()` 将 5–6 次 `document.querySelector` 合并为 1 次复合选择器查询。
   - `hookHeadV2()` 中 `.z_top_container` 轮询改为在 `this.oldHeadLoaded || document.readyState === 'complete'` 时立即终止（最大 15 秒，替代 180 秒空跑）。
   - `Header.constructor()` 用 `load` 事件替代 `poll(() => document.readyState === 'complete', ...)`；`styleFix()` 将 4 次 `addCss` 合并为 1 次（id: `old-header-style-fix`）。

8. **`src/core/player.ts`（重点关注 Chrome 扩展分支 `!_UserScript_`）**
   - `loadplayer()` 并行启动 `jqueryReady` 与资源加载：
     - Chrome 扩展分支（`!_UserScript_`）：同时发起 `GM.insertCSS('player/video.css', true).then(d => loadStyle(d))`、`GM.executeScript('player/video.js', true)` 与 `jqueryReady`，等 `scriptUrl` 与 `jqueryReady` 就绪立刻 `loadScript(scriptUrl)`，最后 `await Promise.all([loadScript(scriptUrl), cssDone])`；
     - 油猴分支（`_UserScript_`）同样并行预取 `GM.getValue` 与 `jqueryReady`，先注入样式再等 `jqueryReady` 后 `eval`。
   - `playerSettings()` 通过 `window.sessionStorage.getItem('__blod_ps_sync')` 比对，仅内容变更时调用 `GM.setValue`，减少扩展存储 IPC 写入。
   - `switchVideo()` 中 `.bilibili-player-video-message-panel` 的 `poll` 限制最大 15 秒（原默认 180 秒）。

---

## 三、迁移完成后必做验收

1. **类型校验**：`npx tsc --noEmit -p chrome/tsconfig.json` 必须 0 报错。
2. **扩展构建**：运行 `npm run chrome`（或插件版对应构建脚本），确认 `dist/index.js` 体积显著下降（预期降幅 ~25%–30%）且 `new Function(fs.readFileSync('dist/index.js', 'utf8'))` 语法检查通过。
3. **JSON 展开校验**：抽检或全量遍历 `src/json/index-icon.json` 全部 559 条，确认展开后所有 `icon` 与 `links` 均为合法 `https://` URL 且无 `https:https://`。
4. **核心场景回归自测**：
   - 视频页（`av`/`BV`）首屏加载速度、标题不为空、播放器正常起播、无新版破版 DOM；
   - 合集视频多 P 切换 + `/list/` 播单连续播放与 URL 更新；
   - 全站旧版顶栏（含个人空间迷你顶栏、动态页无双顶栏）及顶栏动态角标/动图显示正常。
