import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const read = path => fs.readFileSync(path, 'utf8');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const pngUrl = 'data:image/png;base64,' + png;

// Exercise the bundled Vue compiler and the actual template handlers. Only the
// DOM, image load events and extension messaging are supplied by the harness.
function openTool() {
    const sendMessage = vi.fn(() => Promise.resolve(null));
    const context = vm.createContext({
        atob, console, setTimeout, clearTimeout,
        document: {
            createElement: () => ({ set innerHTML(text) { this.textContent = text; } }),
            addEventListener() {}
        },
        location: { protocol: 'chrome-extension:' },
        chrome: { tabs: { query: (_, callback) => callback([{ id: 692, active: true }]) }, runtime: { sendMessage } }
    }, { codeGeneration: { strings: false, wasm: false } });
    const run = code => vm.runInContext(code, context);
    run(read('apps/static/vendor/vue/vue.js'));
    run('window = globalThis');
    run(read('apps/static/vendor/evalCore.min.js'));
    context.template = read('apps/image-base64/index.html').match(/<div class="wrapper"[\s\S]*?<\/div>\s*(?=<script)/)[0];
    run(read('apps/image-base64/index.js').replace('new Vue({', 'var options = ({'));
    run('delete options.el; var page = new Vue(Object.assign(options, Vue.compile(template))); options.mounted.call(page)');
    const page = context.page;
    const nodes = root => [root, ...(root.children || []).flatMap(nodes)];
    const find = predicate => nodes(page._render()).find(predicate);
    const switchMode = () => find(node => node.data?.staticClass === 'x-switch').data.on.click({});
    const input = async value => {
        find(node => node.data?.attrs?.id === 'base64Input').data.on.input({ target: { value } });
        await page.$nextTick();
    };
    const preview = () => find(node => node.data?.attrs?.id === 'base64Image');
    const download = () => find(node => node.tag === 'a' && node.data?.attrs?.download);
    const imageEvent = (node, type) => node.data.on[type]({ type, target: { getAttribute: name => node.data.attrs[name] } });
    return { page, sendMessage, switchMode, input, preview, download, imageEvent };
}

describe('Base64 转图片', () => {
    it('switches from the default mode and offers the original PNG bytes after preview loads', async () => {
        const tool = openTool();
        expect(tool.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ thing: 'request-page-content', tabId: 692 }));
        expect(tool.page.curType).toBe('image');
        tool.switchMode();
        expect(tool.page.curType).toBe('base64');
        await tool.input(png.slice(0, 20) + '\n' + png.slice(20));
        expect(tool.preview().data.attrs.src).toBe(pngUrl);
        expect(tool.download()).toBeUndefined();
        tool.imageEvent(tool.preview(), 'load');
        expect(tool.download().data.attrs).toMatchObject({ href: pngUrl, download: 'image.png' });
        tool.switchMode();
        expect(tool.page.curType).toBe('image');
    });

    it('recognizes a raw GIF and keeps the charset of an SVG Data URI', async () => {
        const gif = 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
        const svg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
        const tool = openTool();
        tool.switchMode();
        for (const [input, src, name] of [
            [gif, 'data:image/gif;base64,' + gif, 'image.gif'],
            [svg, svg, 'image.svg']
        ]) {
            await tool.input(input);
            expect(tool.preview().data.attrs.src).toBe(src);
            expect(tool.download()).toBeUndefined();
            tool.imageEvent(tool.preview(), 'load');
            expect(tool.download().data.attrs).toMatchObject({ href: src, download: name });
        }
    });

    it('clears stale previews and downloads after bad input, decode errors and clearing', async () => {
        const tool = openTool();
        tool.switchMode();
        await tool.input(pngUrl);
        const previous = tool.preview();
        tool.imageEvent(previous, 'load');
        for (const text of ['%%%', 'data:text/plain;base64,SGVsbG8=', 'https://example.invalid/?data:']) {
            await tool.input(text);
            expect(tool.page.error).toBeTruthy();
            expect(tool.preview()).toBeUndefined();
            expect(tool.download()).toBeUndefined();
        }
        await tool.input('data:image/png;base64,AAAA');
        tool.imageEvent(previous, 'load');
        expect(tool.download()).toBeUndefined();
        tool.imageEvent(tool.preview(), 'error');
        expect(tool.page.error).toBeTruthy();
        expect(tool.download()).toBeUndefined();
        await tool.input('  ');
        expect(tool.page.error).toBe('');
        expect(tool.preview()).toBeUndefined();
        await tool.input(pngUrl);
        tool.imageEvent(tool.preview(), 'load');
        expect(tool.download().data.attrs.href).toBe(pngUrl);
    });
});
