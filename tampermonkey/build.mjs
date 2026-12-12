import manifest from './manifest.json' with { type: 'json' };
import fs from 'fs-extra';
import esbuild from 'esbuild';
import { exec } from 'child_process';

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

/**
 * 获取文件的`commit`哈希值
 * @param {string} path 文件路径：相对/绝对
 * @returns {Promise<string>} `commit`哈希值
 */
function getHash(path) {
    return new Promise((resolve, reject) => {
        exec(`git log -1 ${path}`, (e, d) => {
            e && reject(e);
            d && resolve(d.match(/[a-f0-9]{40}/)[0]);
        })
    })
}

// 获取播放器脚本版本哈希
const hash = await getHash('./chrome/player/video.js');
// 写入版本号
manifest.version += `-${hash}`;
// 生成文件页眉
const banner = Object.entries(manifest).reduce((s, d) => {
    if (Array.isArray(d[1])) {
        d[1].forEach(e => {
            s += `// @${d[0].padEnd(13, " ")}${e}\n`
        });
    } else {
        s += `// @${d[0].padEnd(13, " ")}${d[1]}\n`;
    }
    return s;
}, `// ==UserScript==\n`) + '// ==/UserScript==\n\nconst MODULES = `\n';
// 生成文件页脚
const footer = '\n//@ sourceURL=bilibili-old.js`;\n\nnew Function("GM", MODULES)(GM);\n';
/** 最终处理插件 */
const userscriptPlugin = {
    name: 'userscript-wrap',
    setup(build) {
        build.onEnd(async result => {
            await Promise.all(result.outputFiles.map(d =>
                fs.promises.writeFile(
                    d.path,
                    banner + d.text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$') + footer
                )
            ));
        })
    },
};
// 打包用户脚本
await esbuild.build({
    entryPoints: [
        'src/index.ts'
    ],
    target: "chrome76",
    bundle: true,
    minify: true,
    format: 'iife',
    treeShaking: true,
    charset: 'utf8',
    loader: {
        '.html': 'text',
        '.svg': 'text',
        ".css": 'text'
    },
    plugins: [
        textMinifyPlugin,
        userscriptPlugin
    ],
    define: {
        _MUTEX_: `'${hash.slice(0, 7)}'`, // 编译时生成的唯一标记
        _UserScript_: 'true', // 用户脚本标记
    },
    write: false, // 禁用输出以进行后续处理
    inject: ['@jsc/tampermonkey'], // 替换环境变量
    outfile: 'tampermonkey/main.user.js'
});