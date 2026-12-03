/**
 * FeHelper Image Base64 Tools
 */
function imageDataUrl(input) {
    const text = input.trim();
    // Keep image Data URIs intact, including charset and escaped SVG data.
    if (/^data:image\/[\w.+-]+(?:;[^,]*)?,/i.test(text)) return text;

    const payload = text.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload) || payload.length % 4 === 1 ||
        (payload.endsWith('=') && payload.length % 4 !== 0)) return '';

    // Only decode the signature here. The preview validates the full image.
    const head = window.atob(payload.slice(0, 16));
    let type = 'application/octet-stream';
    if (head.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png';
    else if (head.startsWith('\xff\xd8\xff')) type = 'image/jpeg';
    else if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) type = 'image/gif';
    else if (head.startsWith('RIFF') && head.slice(8) === 'WEBP') type = 'image/webp';
    else if (head.startsWith('BM')) type = 'image/bmp';
    else if (head.startsWith('\x00\x00\x01\x00')) type = 'image/x-icon';
    return 'data:' + type + ';base64,' + payload;
}

new Vue({
    el: '#pageContainer',
    data: {
        sizeOri: '暂无数据',
        sizeBase: '暂无数据',
        previewSrc: '',
        resultContent: '',
        toolName: {'image': '图片转Base64', 'base64': 'Base64转图片'},
        curType: 'image',
        nextType: 'base64',
        txtBase64Input: '',
        txtBase64Output: '',
        imageReady: false,
        error:''
    },

    watch: {
        txtBase64Input(value) {
            const url = imageDataUrl(value);
            if (url && url === this.txtBase64Output) return;
            this.imageReady = false;
            this.txtBase64Output = url;
            this.error = !url && value.trim() ? '请输入有效的图片 Base64 或图片 Data URI。' : '';
        }
    },

    computed: {
        downloadName() {
            const type = this.txtBase64Output.slice(5).split(/[;,]/, 1)[0].toLowerCase();
            const extensions = {
                'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif',
                'image/webp': 'webp', 'image/bmp': 'bmp', 'image/x-icon': 'ico',
                'image/svg+xml': 'svg', 'image/avif': 'avif'
            };
            return extensions[type] ? 'image.' + extensions[type] : 'image';
        }
    },

    mounted: function () {

        // 在tab创建或者更新时候，监听事件，看看是否有参数传递过来
        if (location.protocol === 'chrome-extension:') {
            chrome.tabs.query({currentWindow: true,active: true, }, (tabs) => {
                let activeTab = tabs.filter(tab => tab.active)[0];
                chrome.runtime.sendMessage({
                    type: 'fh-dynamic-any-thing',
                    thing: 'request-page-content',
                    tabId: activeTab.id
                }).then(resp => {
                    if(!resp || !resp.content) return ;
                    if (this.curType !== 'image') {
                        this.trans();
                    }
                    this.convertOnline(resp.content, flag => {
                        if (!flag) {
                            alert('抱歉，' + resp.content + ' 对应的图片未转码成功！');
                        }
                    });
                });
            });
        }

        //监听paste事件
        document.addEventListener('paste', (event) => {
            if (this.curType !== 'image') return;
            this.paste(event);
        }, false);

        // 监听拖拽
        document.addEventListener('drop', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (this.curType !== 'image') return;
            let files = event.dataTransfer.files;
            if (files.length) {
                if (/image\//.test(files[0].type)) {
                    this._getDataUri(files[0]);
                } else {
                    alert('请选择图片文件！');
                }
            }
        }, false);

        document.addEventListener('dragover', (event) => {
            if (this.curType !== 'image') return;
            event.preventDefault();
            event.stopPropagation();
        }, false);

        this.loadPatchHotfix();
    },
    methods: {

        loadPatchHotfix() {
            // 页面加载时自动获取并注入页面的补丁
            chrome.runtime.sendMessage({
                type: 'fh-dynamic-any-thing',
                thing: 'fh-get-tool-patch',
                toolName: 'image-base64'
            }, patch => {
                if (patch) {
                    if (patch.css) {
                        const style = document.createElement('style');
                        style.textContent = patch.css;
                        document.head.appendChild(style);
                    }
                    if (patch.js && typeof patch.js === 'string' && patch.js.length < 50000) {
                        try {
                            new Function(patch.js)();
                        } catch (e) {
                            console.error('image-base64补丁JS执行失败', e);
                        }
                    }
                }
            });
        },

        openOptionsPage(event) {
            event.preventDefault();
            event.stopPropagation();
            chrome.runtime.openOptionsPage();
        },

        _sizeFormat: function (num) {
            if (isNaN(num)) {
                return '暂无数据';
            }
            num = +num;
            if (num < 1024) {
                return num + ' B';
            } else if (num < 1024 * 1024) {
                return (num / 1024).toFixed(2) + ' KB';
            } else {
                return (num / 1024 / 1024).toFixed(2) + ' MB';
            }
        },

        _getDataUri: function (file) {
            let reader = new FileReader();
            reader.onload = (evt) => {
                this.resultContent = evt.target.result;
                this.previewSrc = evt.target.result;
                this.$refs.panelBox.style.backgroundImage = 'none';
                this.sizeOri = this._sizeFormat(file.size);
                this.sizeBase = this._sizeFormat(evt.target.result.length);
            };
            reader.readAsDataURL(file);
        },

        convertOnline: function (onlineSrc, callback) {
            let that = this;
            that.previewSrc = onlineSrc;
            let image = new Image();
            image.src = onlineSrc;
            image.onload = function () {
                let width = this.naturalWidth;
                let height = this.naturalHeight;

                // url方式解码失败，再转换成data uri后继续解码
                (function createCanvasContext(img, t, l, w, h) {
                    let canvas = document.createElement('canvas');
                    canvas.setAttribute('id', 'qr-canvas');
                    canvas.height = h + 100;
                    canvas.width = w + 100;
                    let context = canvas.getContext('2d');
                    context.fillStyle = 'rgb(255,255,255)';
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    context.drawImage(img, l, t, w, h, 50, 50, w, h);

                    that.resultContent = canvas.toDataURL();
                    that.$refs.panelBox.style.backgroundImage = 'none';
                    that.sizeOri = width + 'x' + height;
                    that.sizeBase = that._sizeFormat(that.resultContent.length);

                    callback && callback(true);
                })(image, 0, 0, width, height);
            };
            image.onerror = function () {
                callback && callback(false);
            };
        },

        convert: function () {
            if (this.$refs.fileBox.files.length) {
                this._getDataUri(this.$refs.fileBox.files[0]);
                this.$refs.fileBox.value = '';
            }
        },

        select: function () {
            this.$refs.resultBox.select();
        },

        copyResult: async function () {
            let text = String(this.resultContent || '');
            if (!text.length) return;

            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                    window.toast && window.toast('已复制到剪贴板');
                    return;
                }
            } catch (e) {
                // fallthrough
            }

            // fallback: execCommand
            try {
                let el = this.$refs.resultBox;
                if (el && el.focus) el.focus();
                if (el && el.select) el.select();
                if (el && el.setSelectionRange) el.setSelectionRange(0, text.length);
                let ok = document.execCommand('copy');
                window.toast && window.toast(ok ? '已复制到剪贴板' : '复制失败');
            } catch (e) {
                window.toast && window.toast('复制失败');
            }
        },

        upload: function (evt) {
            evt.preventDefault();
            this.$refs.fileBox.click();
        },

        paste: function (event) {
            let items = event.clipboardData.items || {};

            // 优先处理图片
            for (let index in items) {
                let item = items[index];
                if (/image\//.test(item.type)) {
                    let file = item.getAsFile();
                    return this._getDataUri(file);
                }
            }

            // 然后处理url
            try {
                // 逐个遍历
                (async () => {
                    for (let index in items) {
                        let item = items[index];
                        if (/text\/plain/.test(item.type)) {
                            let url = await new Promise(resolve => {
                                item.getAsString(url => resolve(url))
                            });
                            let flag = await new Promise(resolve => {
                                this.convertOnline(url, flag => resolve(flag));
                            });
                            if (flag) break;
                        }
                    }
                })();
            } catch (ex) {
                // 只能处理一个了
                for (let index in items) {
                    let item = items[index];
                    if (/text\/plain/.test(item.type)) {
                        return item.getAsString(url => {
                            this.convertOnline(url);
                        });
                    }
                }
            }
        },

        trans: function () {
            this.curType = {image: 'base64', base64: 'image'}[this.curType];
            this.nextType = {image: 'base64', base64: 'image'}[this.nextType];
        },

        previewFinished(event) {
            if (event.target.getAttribute('src') !== this.txtBase64Output) return;
            this.imageReady = event.type === 'load';
            this.error = this.imageReady ? '' : '无法解码图片，请检查数据是否完整、格式是否受浏览器支持。';
        },

        // 打开打赏页面
        openDonateModal: function(event){
            event.preventDefault();
            event.stopPropagation();
            chrome.runtime.sendMessage({
                type: 'fh-dynamic-any-thing',
                thing: 'open-donate-modal',
                params: { toolName: 'image-base64' }
            });
        },
    }
});
