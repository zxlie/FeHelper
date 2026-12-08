import { parseAllDocuments } from '../static/vendor/yaml/yaml.min.js';

export const MAX_INPUT_SIZE = 2 * 1024 * 1024;

export function formatYaml(source) {
    if (source.length > MAX_INPUT_SIZE) throw new Error('输入超过 2 Mi 字符上限');
    if (!source.trim()) throw new Error('请先输入 YAML 或打开文件');

    const documents = parseAllDocuments(source, {
        intAsBigInt: true,
        // Reindent the document without rounding numeric literals during serialization.
        customTags: tags => tags.map(tag => ['tag:yaml.org,2002:int', 'tag:yaml.org,2002:float'].includes(tag.tag)
            ? { ...tag, stringify: node => node.source }
            : tag)
    });
    if (!documents.length) {
        if (documents.errors.length) throw documents.errors[0];
        return source; // A stream containing only comments has no document to reindent.
    }
    return documents.map(doc => {
        if (doc.errors.length) throw doc.errors[0];
        if (doc.warnings.length) throw doc.warnings[0];
        return doc.toString({ indent: 2, collectionStyle: 'block', lineWidth: 0 });
    }).join('');
}
