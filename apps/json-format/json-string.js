// json-bigint replaces JSON.parse later. Validate with the native parser and
// edit only string tokens so numbers keep their original precision and spelling.
const parseUnescapeInput = JSON.parse;

window.unescapeJsonInput = function (source) {
    const value = parseUnescapeInput(source);
    if (typeof value === 'string') return value;
    if (value === null || typeof value !== 'object') {
        throw new Error('请输入 JSON 字符串、对象或数组。');
    }

    // The document is valid JSON. A string followed by a colon is a key.
    // replace visits only the original tokens, so each click unwraps one layer.
    const output = source.replace(/"(?:\\.|[^"\\])*"(\s*:)?/g, (token, colon) => {
        if (colon) return token;
        const inner = parseUnescapeInput(token);
        if (!/^\s*(?:\{|\[)/.test(inner)) return token;
        try {
            parseUnescapeInput(inner);
            return inner;
        } catch {
            return token;
        }
    });
    if (output === source) throw new Error('没有可展开的 JSON 对象或数组字符串。');
    return output;
};
