# Bilibili-Old 状态交接档案 (STATE)

> 最后更新：`2026-12-13T12:23:00+09:00` | 当前分支：`dev-update` / `master`（直线同步，当前版本 `v10.13.20`）

---

## 【1. 全局目标与当前总进度（Overview & Progress）】

- **全局目标**：维护并修复 `Bilibili-Old`（恢复旧版 B 站网页端与旧版播放器的油猴脚本 & Chrome 扩展），持续适配 B 站前端架构升级，并在不回退历史稳定性修复的前提下持续压缩产物体积与提升运行性能；并通过多根工作区与纯 MV3 插件仓 `d:\Desktop\bilibili_old_ext` 单会话同步维护。
- **当前进度**：
  1. `v10.13.9`–`v10.13.19` 历史主线均已合入并直线推送（视频页 CSR 白屏、`ugc_season` 合集、空间迷你顶栏、注册时间恢复、下载视频在线预览、顶栏消失与动态页双顶栏、标签页空标题、新版独立 `video.js` 破版三层阻断、全链路代码与包体瘦身、旧版 jQuery CDN 超时白屏修复）。
  2. **修复视频页播放量 / 弹幕量 / 硬币数 / 收藏数全显示 `--` 回归（`v10.13.20`，已完成双仓同步修复、双端构建、内层 `MODULES` 语法校验并直线推送至 `dev-update` & `master`）**：
     - `src/page/av.ts`：`handleDetailData()` 中将 `const stat = res.data.View.stat || {}` 改为浅拷贝快照 `const stat = res.data.View.stat ? { ...res.data.View.stat } : {}`，避免 `v10.13.18` 延迟序列化读到被旧版 `video.js` `loadVideoData` 原地覆写为 `"--"` 的 `View.stat` 字段（同时覆盖 `/video/*` 与继承 `PageAV` 的 `/list/*` 页面）。
     - `tampermonkey/manifest.json` 升级至 `10.13.20`，通过 `npx tsc --noEmit -p chrome/tsconfig.json`、`npm run tampermonkey`、`npm run chrome`、`node --check` 与 `MODULES` 内层 `new Function("GM", MODULES)` 校验。

---

## 【2. 踩坑挑战与死胡同（Challenges & Failed Attempts）】

1. **死胡同 1（本轮新坑）：旧版 `video.b1b7706abd590dd295794f540f7669a5d8d978b3.js` 会原地篡改 `View.stat` 为 `"--"`**
   - **真相**：旧版 `loadVideoData` 拿到 `view/detail` 返回值后会原地执行 `for (var f in ["view","danmaku","coin","favorite","share"]) c.stat[d[f]] = "--"`，随后再请求 `/x/web-interface/archive/stat?aid=...`。若在 `handleDetailData()` 中只保存 `res.data.View.stat` 引用并在 `xhrHook.async` 内按需 `JSON.stringify(stat)`，序列化时会拿到已经被覆写为 `"--"` 的对象。
   - **红线**：凡在返回给旧版页面脚本后才异步/延迟读取的详情子对象（如 `View.stat`），必须先做浅拷贝快照。
2. **死胡同 2：修复旧版 jQuery CDN 超时不能只改 `URLS.JQUERY`，且编辑 `vdomtool.ts` 时切勿误伤 `createSVG()`**
   - **真相**：旧版 HTML 模板中硬编码了 `<script src="//static.hdslb.com/js/jquery.min.js">`，经 `VdomTool.createElement()` 设为 `async = false` 后会超时阻塞整页；必须在 `createElement()` 中定向重定向至 `URLS.JQUERY`，且文本替换时注意区分 `createSVG()`。
3. **死胡同 3：校验 `tampermonkey/main.user.js` 内层 `MODULES` 语法不可按双引号 JSON 字符串解析**
   - **真相**：`tampermonkey/build.mjs` 使用反引号模板字面量包裹 `const MODULES = \`...\`;`，需在 `vm.createContext({})` 中安全求值提取后再用 `new Function("GM", MODULES)` 校验语法。
4. **死胡同 4（构建与 TS 红线）**：
   - 严禁移除 `tampermonkey/build.mjs` 中的 `new Function("GM", MODULES)(GM)` 包装；
   - 严禁将 `src/json/toview.json` 的 `list` 清空为 `[]`（`resolveJsonModule` 推导为 `never[]` 会编译报错）；
   - `index-icon.json` 含 `https://activity.hdslb.com/...` 等非 `i[012].hdslb.com/bfs/` 域名，还原逻辑必须保留原 URL 兜底分支。
5. **死胡同 5（核心运行时与仓库红线）**：
   - 保持 `node.ts` 门禁 + `player.ts` `await disconnect()` 前同步劫持 `loadScript` + `page.ts` 打标中和 & `guardModernVue` 三层防破版防御；
   - 调用新版 Vue `vm.$destroy()` 前必须同时解除 `$router`、`vue-meta`（含原型 `$meta`）与 `$mount`；
   - 旧版顶栏存活检测必须以 `#bili-header-m, .bili-header-m` 为准；
   - 仓库开启直线历史约束（`merge.ff=only` & `pull.rebase=true`），同步 `dev-update` 与 `master` 禁止产生 merge commit。

---

## 【3. 跑通的成功经验（Successes & Key Patterns）】

1. **多根工作区单会话双仓协同**：在 IDE Project 中同时挂载 `d:\Desktop\bilibili_old` 与 `d:\Desktop\bilibili_old_ext`，一次根因分析后并行改两仓并各自校验构建，零磁盘路径变动且大幅降低 Token 消耗。
2. **旧版模板失效外链的统一兜底模式**：`src/io/urls.ts` 常量替换 + `VdomTool.createElement()` 属性层定向重定向双处收口。
3. **构建期 `esbuild` 文本资产压缩与静态 JSON 无损压缩**：`chrome/build.mjs` & `tampermonkey/build.mjs` 通过 `textMinifyPlugin` 零依赖压缩 `.css`/`.html`；大型静态字典压缩存储、运行时按需还原。
4. **全局热路径 Hook 的 O(1) 快速短路范式**：`node.ts` 与 `xhr.ts` 统一采用 `Map` + `size === 0` 短路 + `nodeType === 1 && SCRIPT` 前置判空。
5. **标准校验与双端构建命令**：
   - `npx tsc --noEmit -p chrome/tsconfig.json` + `npm run tampermonkey` + `npm run chrome`（注意 `npm run tsc` 因缺少 `@types/chrome` 存在历史报错，以 `chrome/tsconfig.json` 为准）。
   - 产物语法双校验：`node --check tampermonkey/main.user.js`、`node --check dist/index.js`，并用 `vm.runInContext` 提取模板字面量 `MODULES` 后执行 `new Function("GM", MODULES)` 验证内层编译无误。

---

## 【4. 下一棒唯一待办（Next Problem to Solve）】

- `v10.13.20`（视频页统计数据 `--` 回归修复）已验证、构建并直线推送至 `origin/dev-update` 与 `origin/master`。等待用户提出下一阶段唯一具体问题（例如双仓同步优化视频页 `jquery.qrcode.min.js` LCP 阻塞、新的 B 站页面/播放器兼容修复，或进一步依赖瘦身）。

---

## 【5. 核心重要文件清单（Important Files ONLY）】

- `d:\Desktop\bilibili_old\src\page\av.ts` (`PageAV` 可继承基类 / `handleDetailData` 浅拷贝 `stat` 与延迟序列化: L40-L689)
- `d:\Desktop\bilibili_old\src\page\list.ts` (`PageList extends PageAV`: L1-L408)
- `d:\Desktop\bilibili_old\src\io\urls.ts` (`URLS.JQUERY` 及 API/CDN 常量: L1-L91)
- `d:\Desktop\bilibili_old\src\utils\vdomtool.ts` (`createElement` jQuery CDN 重定向 / `for` 循环优化与脚本超时清理: L1-L95)
- `d:\Desktop\bilibili_old\chrome\build.mjs` (`minifyHtml` / `textMinifyPlugin` / `await Promise.all`: L1-L94)
- `d:\Desktop\bilibili_old\tampermonkey\build.mjs` (`minifyHtml` / `textMinifyPlugin` / `minify: true`: L1-L116)
- `d:\Desktop\bilibili_old\src\utils\hook\node.ts` (`Map` 化 `jsonp` / `checkJsonp` 快速短路: L4-L165)
- `d:\Desktop\bilibili_old\src\utils\hook\xhr.ts` (`Map` 化 `rules` / 移除死定时器与防复活: L14-L160)
- `d:\Desktop\bilibili_old\src\utils\hook\webpack.ts` (`isScriptBlockedByPatterns` / `ensureWrapper` 缓存: L1-L110)
- `d:\Desktop\bilibili_old\src\page\page.ts` (`disarmModernVueMeta` 原型去重 / `guardWebpackJsonp` / `loadedCallback`: L1-L325)
- `d:\Desktop\bilibili_old\src\page\header.ts` (`indexIcon` 还原 / `findHeaderTarget` / `hookHeadV2` / `styleFix` / `feedCount`: L18-L945)
- `d:\Desktop\bilibili_old\src\core\player.ts` (`playerSettings` 去重写盘 / `loadplayer` 并行预取: L435-L545)
- `d:\Desktop\bilibili_old\src\core\url.ts` (`clear` 快速短路 / `requestIdleCallback` 延后扫描: L55-L145)
- `d:\Desktop\bilibili_old\src\core\comment.ts` (`Comment` 单例守卫: L17-L42)
- `d:\Desktop\bilibili_old\src\utils\element.ts` (`addCss` ID 去重修复: L12-L90)
- `d:\Desktop\bilibili_old\src\json\index-icon.json` & `d:\Desktop\bilibili_old\src\json\toview.json`
- `d:\Desktop\bilibili_old\tampermonkey\manifest.json` & `d:\Desktop\bilibili_old\tampermonkey\main.user.js`
- `d:\Desktop\bilibili_old\.handoff\STATE.md` & `d:\Desktop\bilibili_old\.handoff\WORKLOG.md`
