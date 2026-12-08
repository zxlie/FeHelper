import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import toolMap from '../apps/background/tools.js';
import { buildToolUrl } from '../apps/background/open-mode.js';

describe('#693 YAML formatting and validation', () => {
    it('discovers and opens a packaged manual tool for both file extensions', () => {
        const key = Object.keys(toolMap).find(key => /YAML/i.test(toolMap[key].name));
        expect(key).toBe('yaml-format');
        expect(toolMap[key].tips).toMatch(/\.yml/i);
        expect(toolMap[key].contentScriptJs).toBeFalsy();
        const page = fs.readFileSync(new URL('../apps' + buildToolUrl(key), import.meta.url), 'utf8');
        expect(page).toContain('accept=".yaml,.yml"');
    });

    async function format(source) {
        const { formatYaml } = await import('../apps/yaml-format/format.js');
        return formatYaml(source);
    }

    it('formats nested collections, comments, anchors, aliases and multiple documents', async () => {
        const source = '# config\nservice: &web {ports: [80, 443]}\ncopy: *web\n---\nid: 9007199254740993\nrate: 1.234567890123456789\n';
        const result = await format(source);
        expect(result).toBe('# config\nservice: &web\n  ports:\n    - 80\n    - 443\ncopy: *web\n---\nid: 9007199254740993\nrate: 1.234567890123456789\n');
        expect(await format(result)).toBe(result);
    });

    it('retains quoted strings and literal block contents', async () => {
        const source = 'code: |-\n    line 1\n      line 2\nport: "0042"\n';
        expect(await format(source)).toBe('code: |-\n  line 1\n    line 2\nport: "0042"\n');
    });

    it.each([['a: [1, 2', /line|行/i], ['a: 1\na: 2', /line 2|第 2 行/i],
        ['v: *missing', /alias/i], ['   \n', /输入/]])('reports invalid input %j', async (source, error) => {
        await expect(format(source)).rejects.toThrow(error);
    });
});

it('opens a local file and invalidates the copyable result after an edit', async () => {
    const nodes = new Map();
    const html = fs.readFileSync(new URL('../apps/yaml-format/index.html', import.meta.url), 'utf8');
    for (const [, id] of html.matchAll(/id="([^"]+)"/g)) {
        nodes.set('#' + id, { dataset: {}, value: '', addEventListener(event, fn) { this[event] = fn; } });
    }
    vi.stubGlobal('document', { querySelector: selector => nodes.get(selector) });
    vi.stubGlobal('window', { TextDecoder });
    try {
        await import('../apps/yaml-format/index.js');
        const fileInput = nodes.get('#file');
        const input = nodes.get('#input');
        const output = nodes.get('#output');
        const copy = nodes.get('#copy');
        const source = 'service: {ports: [80, 443]}';
        fileInput.files = [new File([source], 'config.yml')];
        await fileInput.change();
        expect(input.value).toBe(source);
        expect(output.value).toBe('service:\n  ports:\n    - 80\n    - 443\n');
        expect(copy.disabled).toBe(false);

        input.value = 'a: 1\na: 2';
        input.input();
        expect(output.value).toBe('');
        expect(copy.disabled).toBe(true);
        nodes.get('#format').click();
        expect(nodes.get('#status').textContent).toMatch(/第 2 行，第 1 列/);
        expect(input.value).toBe('a: 1\na: 2');

        fileInput.files = [new File([new Uint8Array([255])], 'broken.yaml')];
        await fileInput.change();
        expect(nodes.get('#status').textContent).toMatch(/UTF-8/);
        expect(input.value).toBe('a: 1\na: 2');
    } finally {
        vi.unstubAllGlobals();
    }
});
