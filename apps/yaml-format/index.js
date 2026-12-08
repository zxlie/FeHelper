import { formatYaml, MAX_INPUT_SIZE } from './format.js';

const input = document.querySelector('#input');
const output = document.querySelector('#output');
const fileInput = document.querySelector('#file');
const copy = document.querySelector('#copy');
const status = document.querySelector('#status');
let revision = 0;

function reset() {
    revision++;
    output.value = '';
    copy.disabled = true;
    status.textContent = '';
    status.dataset.error = 'false';
}

function showError(error) {
    status.dataset.error = 'true';
    const position = error.linePos?.[0];
    if (position) {
        const reason = error.message.split(' at line ')[0];
        status.textContent = `第 ${position.line} 行，第 ${position.col} 列：${reason}`;
    } else {
        status.textContent = error.message;
    }
}

function format() {
    reset();
    try {
        output.value = formatYaml(input.value);
        copy.disabled = false;
        status.textContent = '校验通过，已按两空格缩进格式化';
    } catch (error) {
        showError(error);
    }
}

input.addEventListener('input', reset);
document.querySelector('#format').addEventListener('click', format);
document.querySelector('#open').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    fileInput.value = '';
    reset();
    const pending = revision;
    try {
        if (file.size > MAX_INPUT_SIZE) throw new Error('请选择 2 MiB 以内的 UTF-8 文件');
        const bytes = await file.arrayBuffer();
        if (pending !== revision) return;
        try {
            input.value = new window.TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
            throw new Error('文件编码无效，请使用 UTF-8');
        }
        format();
    } catch (error) {
        if (pending === revision) showError(error);
    }
});
copy.addEventListener('click', async () => {
    const pending = revision;
    try {
        await navigator.clipboard.writeText(output.value);
        if (pending === revision) status.textContent = '已复制结果';
    } catch {
        if (pending !== revision) return;
        output.focus();
        output.select();
        status.textContent = '已选中结果，请按 Ctrl/Cmd+C 复制';
    }
});
document.querySelector('#tools').addEventListener('click', () => chrome.runtime.openOptionsPage());
