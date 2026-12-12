import fs from 'fs-extra';
import esbuild from 'esbuild';

/** 构建期轻量压缩内嵌 .css 与 .html 文本资产（保留 <script>/<pre>/<textarea> 内容不改动） */
function minifyHtml(raw) {
    const preserved = [];
    let out = raw.replace(/<(script|pre|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => {
        const idx = preserved.push(m) - 1;
        return `<!--__PRESERVE_${idx}__-->`;
    });
    out = out.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_, attrs, css) => {
        try {
            const minCss = esbuild.transformSync(css, { loader: 'css', minify: true }).code.trim();
            return `<style${attrs}>${minCss}</style>`;
        } catch {
            return `<style${attrs}>${css}</style>`;
        }
    });
    out = out
        .replace(/<!--(?!__PRESERVE_\d+__)[\s\S]*?-->/g, '')
        .replace(/>\s+</g, '><')
        .replace(/\r?\n\s*/g, ' ')
        .trim();
    return out.replace(/<!--__PRESERVE_(\d+)__-->/g, (_, i) => preserved[Number(i)]);
}

const textMinifyPlugin = {
    name: 'text-minify',
    setup(build) {
        build.onLoad({ filter: /\.css$/ }, async (args) => {
            const raw = await fs.readFile(args.path, 'utf8');
            const min = esbuild.transformSync(raw, { loader: 'css', minify: true }).code.trim();
            return { contents: min, loader: 'text' };
        });
        build.onLoad({ filter: /\.html$/ }, async (args) => {
            const raw = await fs.readFile(args.path, 'utf8');
            return { contents: minifyHtml(raw), loader: 'text' };
        });
    }
};

// 随机互斥标记
const _MUTEX_ = Math.random().toString(36).substring(2);

// 清空输出目录并复制资源
await fs.emptyDir('./dist');
await Promise.all([
    fs.copy("./chrome/_locales", "./dist/_locales"),
    fs.copy("./chrome/images", "./dist/images"),
    fs.copy("./chrome/player", "./dist/player"),
    fs.copy("./chrome/rules", "./dist/rules"),
    fs.copy("./chrome/manifest.json", "./dist/manifest.json"),
    // 打包后台脚本和内容脚本
    esbuild.build({
        entryPoints: [
            'chrome/background.ts',
            'chrome/content.ts',
        ],
        target: "chrome76",
        bundle: true,
        // sourcemap: true,
        minify: true,
        outdir: 'dist',
        outbase: "chrome",
        format: 'iife',
        treeShaking: true,
        charset: 'utf8',
        define: {
            _MUTEX_: `'${_MUTEX_}'`
        }
    }),
    // 打包MAIN脚本
    esbuild.build({
        entryPoints: [
            'src/index.ts'
        ],
        target: "chrome76",
        bundle: true,
        // sourcemap: true,
        minify: true,
        outdir: 'dist',
        outbase: "src",
        format: 'iife',
        treeShaking: true,
        charset: 'utf8',
        loader: {
            '.html': 'text',
            '.svg': 'text',
            ".css": 'text'
        },
        plugins: [textMinifyPlugin],
        define: {
            _MUTEX_: `'${_MUTEX_}'`,
            _UserScript_: 'false', // 用户脚本标记
        },
        inject: ['@jsc/chrome'], // 替换环境变量
    })
]);