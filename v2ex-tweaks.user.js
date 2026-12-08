// ==UserScript==
// @name         v2ex-tweaks
// @namespace    https://github.com/hunya-ops/V2EX-Tweaks
// @version      0.5.0
// @description  V2EX 体验增强脚本集合（每日自动签到、粘贴图片自动上传、屏蔽 PRO 推广广告、Gmail 界面模式、帖子页快捷屏蔽用户）
// @author       hunya-ops
// @license      MIT
// @homepageURL  https://github.com/hunya-ops/V2EX-Tweaks
// @supportURL   https://github.com/hunya-ops/V2EX-Tweaks/issues
// @match        https://v2ex.com/*
// @match        https://www.v2ex.com/*
// @match        https://fast.v2ex.com/*
// @match        https://global.v2ex.com/*
// @match        https://cn.v2ex.com/*
// @match        https://edge.v2ex.com/*
// @exclude      https://v2ex.com/api/*
// @exclude      https://*.v2ex.com/api/*
// @icon         https://www.v2ex.com/static/favicon.ico
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      api.imgur.com
// @connect      catbox.moe
// @connect      imgurl.org
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_NAME = 'v2ex-tweaks';

    /* =========================================================================
     * 工具模块 (Core Utilities)
     * ========================================================================= */

    const log = {
        info: (...args) => console.info(`[${SCRIPT_NAME}]`, ...args),
        warn: (...args) => console.warn(`[${SCRIPT_NAME}]`, ...args),
        error: (...args) => console.error(`[${SCRIPT_NAME}]`, ...args),
    };

    const storage = {
        get(key, defaultValue) {
            try {
                return GM_getValue(key, defaultValue);
            } catch {
                const raw = localStorage.getItem(`${SCRIPT_NAME}:${key}`);
                if (raw === null) return defaultValue;
                try {
                    return JSON.parse(raw);
                } catch {
                    return defaultValue;
                }
            }
        },
        set(key, value) {
            try {
                GM_setValue(key, value);
            } catch {
                localStorage.setItem(`${SCRIPT_NAME}:${key}`, JSON.stringify(value));
            }
        },
    };

    /* =========================================================================
     * 首屏防闪烁遮罩 (Early Boot Cloak for Gmail Mode)
     * 仅在用户显式开启 Gmail 界面模式时于 document-start 生效
     * ========================================================================= */

    const BOOT_CLOAK_CLASS = 'v2t-gmail-booting';
    const BOOT_CLOAK_STYLE_ID = 'v2t-gmail-boot-style';
    let bootCloakTimer = null;

    function clearBootCloak() {
        if (bootCloakTimer !== null) {
            clearTimeout(bootCloakTimer);
            bootCloakTimer = null;
        }
        document.documentElement?.classList.remove(BOOT_CLOAK_CLASS);
        document.getElementById(BOOT_CLOAK_STYLE_ID)?.remove();
    }

    if (
        document.documentElement?.tagName === 'HTML' &&
        storage.get('feature:gmailMode:enabled', false)
    ) {
        document.documentElement.classList.add(BOOT_CLOAK_CLASS);
        const bootStyle = document.createElement('style');
        bootStyle.id = BOOT_CLOAK_STYLE_ID;
        bootStyle.textContent =
            `html.${BOOT_CLOAK_CLASS}{background:#f6f8fc!important}` +
            `html.${BOOT_CLOAK_CLASS} body{visibility:hidden!important;background:#f6f8fc!important}`;
        (document.head || document.documentElement).appendChild(bootStyle);
        bootCloakTimer = setTimeout(clearBootCloak, 3000);
    }

    /**
     * 获取当前 UTC 日期字符串（YYYY-MM-DD）
     * V2EX 每日签到按 UTC 00:00（北京时间 08:00）刷新
     */
    function getUtcDateString() {
        return new Date().toISOString().slice(0, 10);
    }

    /**
     * 获取当前已登录的用户名；未登录时返回 null
     */
    function getCurrentUser() {
        const memberLink = document.querySelector(
            '#Top a[href^="/member/"], #menu-body a[href^="/member/"]'
        );
        if (!memberLink) return null;
        const match = memberLink.getAttribute('href')?.match(/^\/member\/([^/?#]+)/);
        return match ? match[1] : null;
    }

    function isDarkTheme() {
        return (
            document.documentElement.classList.contains('Night') ||
            document.body?.classList.contains('Night') ||
            Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
        );
    }

    /**
     * 在页面右上角展示轻量提示条
     * @param {string} message
     * @param {'info'|'success'|'error'} type
     * @param {number} durationMs
     * @param {{ action?: { label: string, onClick: () => void } }} options
     */
    function showToast(message, type = 'info', durationMs = 4000, options = {}) {
        const siteTheme = document.documentElement?.dataset?.siteTheme;
        const isDark =
            document.documentElement?.classList.contains('v2t-gmail-dark') ||
            document.getElementById('Wrapper')?.classList.contains('Night') ||
            (siteTheme === 'dark'
                ? true
                : siteTheme === 'light'
                  ? false
                  : isDarkTheme());

        const accentColors = {
            info: '#3b82f6',
            success: '#22c55e',
            error: '#ef4444',
        };

        let container = document.getElementById('v2ex-tweaks-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'v2ex-tweaks-toast-container';
            Object.assign(container.style, {
                position: 'fixed',
                top: '16px',
                right: '16px',
                zIndex: '99999',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                pointerEvents: 'none',
            });
            document.body.appendChild(container);
        }

        const actionLabel = options?.action?.label;
        const actionHandler = options?.action?.onClick;
        const hasAction = Boolean(actionLabel && typeof actionHandler === 'function');

        const toast = document.createElement('div');
        Object.assign(toast.style, {
            padding: '10px 14px',
            borderRadius: '6px',
            fontSize: '13px',
            lineHeight: '1.4',
            color: isDark ? '#e5e7eb' : '#1f2937',
            backgroundColor: isDark ? '#1f2937' : '#ffffff',
            borderLeft: `4px solid ${accentColors[type] || accentColors.info}`,
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
            opacity: '0',
            transform: 'translateY(-6px)',
            transition: 'opacity 0.2s ease, transform 0.2s ease',
            pointerEvents: 'auto',
            cursor: 'pointer',
            maxWidth: hasAction ? '380px' : '320px',
            wordBreak: 'break-word',
            ...(hasAction
                ? {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                  }
                : {}),
        });

        let dismissed = false;
        let timerId = null;
        const dismiss = () => {
            if (dismissed) return;
            dismissed = true;
            if (timerId !== null) {
                clearTimeout(timerId);
                timerId = null;
            }
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(-6px)';
            setTimeout(() => toast.remove(), 220);
        };

        if (hasAction) {
            const textSpan = document.createElement('span');
            textSpan.textContent = message;

            const actionBtn = document.createElement('button');
            actionBtn.type = 'button';
            actionBtn.className = 'v2t-toast-action';
            actionBtn.textContent = actionLabel;
            Object.assign(actionBtn.style, {
                appearance: 'none',
                background: 'transparent',
                border: 'none',
                padding: '2px 4px',
                margin: '0',
                fontSize: '13px',
                fontWeight: '600',
                color: isDark ? '#60a5fa' : '#2563eb',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: '0',
            });
            actionBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                dismiss();
                actionHandler();
            });

            toast.append(textSpan, actionBtn);
        } else {
            toast.textContent = message;
        }

        toast.addEventListener('click', dismiss);
        container.appendChild(toast);

        requestAnimationFrame(() => {
            toast.style.opacity = '1';
            toast.style.transform = 'translateY(0)';
        });

        if (durationMs > 0) {
            timerId = setTimeout(dismiss, durationMs);
        }
    }

    /* =========================================================================
     * 功能注册管理 (Feature Registry)
     * 后续新增功能时，只需按同样结构添加到 features 数组中即可
     * ========================================================================= */

    const features = [];

    function isFeatureEnabled(feature) {
        return storage.get(`feature:${feature.id}:enabled`, feature.defaultEnabled);
    }

    function registerFeature(feature) {
        features.push(feature);
    }

    function bootstrapFeatures() {
        for (const feature of features) {
            const enabled = isFeatureEnabled(feature);

            if (typeof GM_registerMenuCommand === 'function') {
                GM_registerMenuCommand(
                    `${enabled ? '✅' : '⬜'} ${feature.name}`,
                    () => {
                        const currentEnabled = isFeatureEnabled(feature);
                        const nextEnabled = !currentEnabled;
                        storage.set(`feature:${feature.id}:enabled`, nextEnabled);
                        showToast(
                            `已${nextEnabled ? '开启' : '关闭'}「${feature.name}」，刷新页面后生效`,
                            'info',
                            2500
                        );
                        setTimeout(() => location.reload(), 600);
                    }
                );
            }

            if (enabled) {
                try {
                    feature.init();
                } catch (err) {
                    log.error(`功能 [${feature.id}] 初始化失败:`, err);
                }
            }
        }
    }

    /* =========================================================================
     * 功能 1：每日自动签到 (autoCheckin)
     * ========================================================================= */

    const autoCheckinFeature = {
        id: 'autoCheckin',
        name: '每日自动签到',
        defaultEnabled: true,

        LOCK_KEY: `${SCRIPT_NAME}:checkin_lock`,
        LOCK_TTL_MS: 15_000,

        getDateStorageKey(username) {
            return `autoCheckin:lastDate:${username}`;
        },

        acquireLock() {
            const now = Date.now();
            const existing = Number(localStorage.getItem(this.LOCK_KEY) || 0);
            if (existing && now - existing < this.LOCK_TTL_MS) {
                return false;
            }
            localStorage.setItem(this.LOCK_KEY, String(now));
            return true;
        },

        releaseLock() {
            localStorage.removeItem(this.LOCK_KEY);
        },

        /**
         * 签到完成后，同步隐藏侧边栏的“领取今日的登录奖励”提示
         */
        updateSidebarPrompt() {
            const link = document.querySelector('#Rightbar a[href="/mission/daily"]');
            if (!link) return;
            const box = link.closest('.box');
            if (box && box.querySelectorAll('.cell, .inner').length === 1) {
                if (box.nextElementSibling?.classList.contains('sep20')) {
                    box.nextElementSibling.style.display = 'none';
                }
                box.style.display = 'none';
            } else {
                link.closest('.inner, .cell')?.style.setProperty('display', 'none');
            }
        },

        /**
         * 判断 /mission/daily 响应是否已领取今日奖励（兼容中英文界面）
         */
        isAlreadyClaimed(html) {
            return (
                html.includes('每日登录奖励已领取') ||
                html.includes('已成功领取每日登录奖励') ||
                (!html.includes('/mission/daily/redeem?once=') &&
                    html.includes("location.href = '/balance'"))
            );
        },

        /**
         * 从响应文本中解析连续登录天数
         */
        extractStreakText(html) {
            const match = html.match(/已连续登录\s*\d+\s*天/);
            return match ? match[0] : '';
        },

        /**
         * 执行签到流程
         * @param {{ force?: boolean }} options
         */
        async runCheckin({ force = false } = {}) {
            const username = getCurrentUser();
            if (!username) {
                if (force) {
                    showToast('当前未登录 V2EX，无法签到', 'error');
                }
                return;
            }

            const todayUtc = getUtcDateString();
            const storageKey = this.getDateStorageKey(username);

            if (!force && storage.get(storageKey, '') === todayUtc) {
                return;
            }

            if (!this.acquireLock()) {
                return;
            }

            const missionUrl = `${location.origin}/mission/daily`;

            try {
                // 1. 获取每日任务页，检查状态并提取 once 参数
                const missionResp = await fetch(missionUrl, {
                    method: 'GET',
                    credentials: 'same-origin',
                });

                if (!missionResp.ok) {
                    throw new Error(`请求 /mission/daily 失败 (HTTP ${missionResp.status})`);
                }

                // 如果会话失效被重定向到登录页
                if (missionResp.url.includes('/signin')) {
                    log.warn('登录状态已失效，跳过自动签到');
                    return;
                }

                const missionHtml = await missionResp.text();

                // 已经领取过今日奖励
                if (this.isAlreadyClaimed(missionHtml)) {
                    storage.set(storageKey, todayUtc);
                    this.updateSidebarPrompt();
                    log.info(`用户 ${username} 今日（UTC ${todayUtc}）已签到`);
                    if (force) {
                        const streak = this.extractStreakText(missionHtml);
                        showToast(
                            streak ? `今日已签到（${streak}）` : '今日已签到',
                            'info'
                        );
                    }
                    return;
                }

                // 提取动态签到路径：/mission/daily/redeem?once=XXXXX
                const redeemMatch = missionHtml.match(/\/mission\/daily\/redeem\?once=\d+/);
                if (!redeemMatch) {
                    log.warn('未在 /mission/daily 页面中找到 once 参数，可能页面结构变化或账号受限');
                    if (force) {
                        showToast('未找到签到入口，请手动前往每日任务页查看', 'error');
                    }
                    return;
                }

                const redeemUrl = `${location.origin}${redeemMatch[0]}`;

                // 2. 携带同源 Referer 发起领取请求
                const redeemResp = await fetch(redeemUrl, {
                    method: 'GET',
                    credentials: 'same-origin',
                    referrer: missionUrl,
                });

                if (!redeemResp.ok) {
                    throw new Error(`请求签到接口失败 (HTTP ${redeemResp.status})`);
                }

                const redeemHtml = await redeemResp.text();
                const isSuccess = this.isAlreadyClaimed(redeemHtml);

                if (isSuccess) {
                    storage.set(storageKey, todayUtc);
                    this.updateSidebarPrompt();
                    const streak = this.extractStreakText(redeemHtml);
                    const msg = streak
                        ? `V2EX 自动签到成功（${streak}）`
                        : 'V2EX 自动签到成功';
                    log.info(msg);
                    showToast(msg, 'success');

                    // 如果当前正停留在每日任务页，刷新展示最新状态
                    if (location.pathname === '/mission/daily') {
                        setTimeout(() => location.reload(), 1000);
                    }
                } else {
                    log.warn('签到请求已返回，但未确认成功状态');
                    if (force) {
                        showToast('签到结果未确认，请前往每日任务页检查', 'error');
                    }
                }
            } catch (err) {
                log.error('自动签到出错:', err);
                if (force) {
                    showToast(`签到失败：${err.message}`, 'error');
                }
            } finally {
                this.releaseLock();
            }
        },

        init() {
            if (typeof GM_registerMenuCommand === 'function') {
                GM_registerMenuCommand('🎯 立即检查 / 手动签到', () => {
                    this.runCheckin({ force: true });
                });
            }

            // 页面空闲时执行，避免阻塞页面首屏渲染
            const trigger = () => this.runCheckin({ force: false });
            if (typeof requestIdleCallback === 'function') {
                requestIdleCallback(trigger, { timeout: 3000 });
            } else {
                setTimeout(trigger, 500);
            }
        },
    };

    registerFeature(autoCheckinFeature);

    /* =========================================================================
     * 功能 2：粘贴图片自动上传并插入 Markdown (pasteImageUpload)
     * 支持：Imgur（默认匿名免登录）、Catbox.moe（完全免注册）、ImgURL（自填 Token）
     * ========================================================================= */

    const pasteImageUploadFeature = {
        id: 'pasteImageUpload',
        name: '粘贴图片自动上传',
        defaultEnabled: true,

        IMGUR_UPLOAD_URL: 'https://api.imgur.com/3/image',
        IMGUR_DEFAULT_CLIENT_ID: '546c25a59c58ad7',
        CATBOX_UPLOAD_URL: 'https://catbox.moe/user/api.php',

        PROVIDER_LABELS: {
            imgur: 'Imgur',
            catbox: 'Catbox.moe',
            imgurl: 'ImgURL',
        },

        CONFIG_KEY: 'pasteImageUpload:config',
        DEFAULT_CONFIG: {
            provider: 'imgur',
            imgurClientId: '',
            catboxUserHash: '',
            imgurlApiVersion: 'v3',
            imgurlBaseUrl: 'https://www.imgurl.org',
            imgurlUid: '',
            imgurlToken: '',
            imgurlAlbumId: '',
        },

        uploadSeq: 0,

        getConfig() {
            const saved = storage.get(this.CONFIG_KEY, null);
            const merged = {
                ...this.DEFAULT_CONFIG,
                ...(saved && typeof saved === 'object' ? saved : {}),
            };
            if (!this.PROVIDER_LABELS[merged.provider]) {
                merged.provider = this.DEFAULT_CONFIG.provider;
            }
            return merged;
        },

        saveConfig(config) {
            const provider = this.PROVIDER_LABELS[config.provider]
                ? config.provider
                : this.DEFAULT_CONFIG.provider;
            storage.set(this.CONFIG_KEY, {
                provider,
                imgurClientId: String(config.imgurClientId || '')
                    .trim()
                    .replace(/^Client-ID\s+/i, ''),
                catboxUserHash: String(config.catboxUserHash || '').trim(),
                imgurlApiVersion: config.imgurlApiVersion === 'v2' ? 'v2' : 'v3',
                imgurlBaseUrl: String(
                    config.imgurlBaseUrl || this.DEFAULT_CONFIG.imgurlBaseUrl
                ).trim(),
                imgurlUid: String(config.imgurlUid || '').trim(),
                imgurlToken: String(config.imgurlToken || '')
                    .trim()
                    .replace(/^Bearer\s+/i, ''),
                imgurlAlbumId: String(config.imgurlAlbumId || '').trim(),
            });
        },

        isConfigReady(config) {
            if (config.provider === 'imgurl') {
                if (!config.imgurlToken) return false;
                if (config.imgurlApiVersion === 'v2' && !config.imgurlUid) return false;
            }
            return true;
        },

        resolveImgurlUploadUrl(config) {
            let base = (config.imgurlBaseUrl || this.DEFAULT_CONFIG.imgurlBaseUrl).trim();
            if (!/^https?:\/\//i.test(base)) {
                base = `https://${base}`;
            }
            base = base.replace(/\/+$/, '');
            if (/\/api\/v[23]\/upload$/i.test(base)) {
                return base;
            }
            const versionPath =
                config.imgurlApiVersion === 'v2' ? '/api/v2/upload' : '/api/v3/upload';
            return `${base}${versionPath}`;
        },

        getCodeMirrorInstance(cmEl) {
            if (!cmEl) return null;
            if (cmEl.CodeMirror && typeof cmEl.CodeMirror.getValue === 'function') {
                return cmEl.CodeMirror;
            }
            if (
                cmEl.wrappedJSObject?.CodeMirror &&
                typeof cmEl.wrappedJSObject.CodeMirror.getValue === 'function'
            ) {
                return cmEl.wrappedJSObject.CodeMirror;
            }
            try {
                const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                const editor = pageWin?.editor;
                if (editor && typeof editor.getValue === 'function') {
                    const wrapper = editor.getWrapperElement?.();
                    if (!wrapper || wrapper === cmEl) {
                        return editor;
                    }
                }
            } catch {
                // ignore sandbox access errors
            }
            return null;
        },

        /**
         * 判断粘贴目标是否为 V2EX 发布主题 / 回复 / 附言 / 编辑输入框
         */
        resolveTargetEditor(target) {
            if (!target || target.nodeType !== 1) return null;

            // 1. CodeMirror 编辑器（如 /write、/new/*、/append/topic/* 等）
            const cmEl = target.closest('.CodeMirror');
            if (cmEl && cmEl.closest('#Main, form')) {
                const cm = this.getCodeMirrorInstance(cmEl);
                if (cm) {
                    return {
                        type: 'codemirror',
                        el: cmEl,
                        insertText(text) {
                            cm.replaceSelection(text);
                            cm.focus();
                        },
                        replaceText(search, replacement) {
                            const value = cm.getValue();
                            const idx = value.indexOf(search);
                            if (idx === -1) return false;
                            if (
                                typeof cm.posFromIndex === 'function' &&
                                typeof cm.replaceRange === 'function'
                            ) {
                                const from = cm.posFromIndex(idx);
                                const to = cm.posFromIndex(idx + search.length);
                                cm.replaceRange(replacement, from, to);
                            } else {
                                cm.setValue(
                                    value.slice(0, idx) +
                                        replacement +
                                        value.slice(idx + search.length)
                                );
                            }
                            return true;
                        },
                    };
                }
            }

            // 2. 原生 textarea（回复框 #reply_content、发帖/编辑/附言框等）
            if (target.tagName === 'TEXTAREA') {
                const id = target.id || '';
                const name = target.getAttribute('name') || '';
                const path = location.pathname;
                const isKnownEditorId =
                    id === 'reply_content' || id === 'topic_content' || id === 'editor';
                const isKnownContentField =
                    name === 'content' &&
                    /^\/(t\/|write\b|new\b|append\/topic\/|edit\/(topic|reply)\/)/.test(path);

                if (isKnownEditorId || isKnownContentField) {
                    return {
                        type: 'textarea',
                        el: target,
                        insertText(text) {
                            const start = target.selectionStart ?? target.value.length;
                            const end = target.selectionEnd ?? target.value.length;
                            const scrollTop = target.scrollTop;
                            if (typeof target.setRangeText === 'function') {
                                target.setRangeText(text, start, end, 'end');
                            } else {
                                target.value =
                                    target.value.slice(0, start) +
                                    text +
                                    target.value.slice(end);
                                target.selectionStart = start + text.length;
                                target.selectionEnd = start + text.length;
                            }
                            target.scrollTop = scrollTop;
                            target.focus?.();
                            target.dispatchEvent(new Event('input', { bubbles: true }));
                        },
                        replaceText(search, replacement) {
                            const idx = target.value.indexOf(search);
                            if (idx === -1) return false;
                            const scrollTop = target.scrollTop;
                            if (typeof target.setRangeText === 'function') {
                                target.setRangeText(
                                    replacement,
                                    idx,
                                    idx + search.length,
                                    'preserve'
                                );
                            } else {
                                const selStart = target.selectionStart ?? 0;
                                const selEnd = target.selectionEnd ?? 0;
                                const delta = replacement.length - search.length;
                                target.value =
                                    target.value.slice(0, idx) +
                                    replacement +
                                    target.value.slice(idx + search.length);
                                target.selectionStart =
                                    selStart > idx ? Math.max(idx, selStart + delta) : selStart;
                                target.selectionEnd =
                                    selEnd > idx ? Math.max(idx, selEnd + delta) : selEnd;
                            }
                            target.scrollTop = scrollTop;
                            target.dispatchEvent(new Event('input', { bubbles: true }));
                            return true;
                        },
                    };
                }
            }

            return null;
        },

        /**
         * 从粘贴事件中提取图片文件；若为富文本表格等携带文本的剪贴板内容则放行原粘贴
         */
        extractImageFiles(clipboardData) {
            if (!clipboardData) return [];

            const files = [];
            const items = clipboardData.items ? Array.from(clipboardData.items) : [];
            for (const item of items) {
                if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) files.push(file);
                }
            }

            if (files.length === 0 && clipboardData.files?.length) {
                for (const file of Array.from(clipboardData.files)) {
                    if (file.type && file.type.startsWith('image/')) {
                        files.push(file);
                    }
                }
            }

            if (files.length === 0) return [];

            // 兼容 Excel / Word 等同时写入 text/plain、text/html 和预览图的场景
            const plainText = (clipboardData.getData('text/plain') || '').trim();
            const htmlText = (clipboardData.getData('text/html') || '').trim();
            const isFilenameText = files.some((f) => f.name && f.name.trim() === plainText);
            const isSingleImgHtml =
                htmlText &&
                /^(\s*<!--[\s\S]*?-->\s*)*<img\b[^>]*>(\s*<!--[\s\S]*?-->\s*)*$/i.test(htmlText);

            if (plainText && htmlText && !isFilenameText && !isSingleImgHtml) {
                return [];
            }

            return files;
        },

        buildUploadFilename(file) {
            const mimeExtMap = {
                'image/jpeg': 'jpg',
                'image/jpg': 'jpg',
                'image/png': 'png',
                'image/gif': 'gif',
                'image/webp': 'webp',
                'image/bmp': 'bmp',
                'image/x-icon': 'ico',
                'image/vnd.microsoft.icon': 'ico',
            };
            const ext = mimeExtMap[file.type?.toLowerCase()] || 'png';
            const rawName = (file.name || '').trim();
            if (rawName && /\.[a-z0-9]{2,5}$/i.test(rawName)) {
                return rawName;
            }
            const base = rawName || `paste-${Date.now()}`;
            return `${base}.${ext}`;
        },

        buildMarkdownAlt(filename) {
            const stripped = filename
                .replace(/\.[^.]+$/, '')
                .replace(/[\[\]\r\n]/g, '')
                .trim();
            return stripped || 'image';
        },

        requestUpload({ url, headers = {}, formData, anonymous = false }) {
            return new Promise((resolve, reject) => {
                if (typeof GM_xmlhttpRequest !== 'function') {
                    reject(new Error('当前脚本管理器不支持 GM_xmlhttpRequest'));
                    return;
                }

                GM_xmlhttpRequest({
                    method: 'POST',
                    url,
                    anonymous,
                    headers,
                    data: formData,
                    timeout: 30_000,
                    onload: resolve,
                    onerror() {
                        reject(new Error('网络请求失败，请检查网络或图床连通性'));
                    },
                    ontimeout() {
                        reject(new Error('上传超时，请重试'));
                    },
                    onabort() {
                        reject(new Error('上传已取消'));
                    },
                });
            });
        },

        async uploadToImgur(file, config) {
            const filename = this.buildUploadFilename(file);
            const formData = new FormData();
            formData.append('image', file, filename);

            const clientId = config.imgurClientId || this.IMGUR_DEFAULT_CLIENT_ID;
            const resp = await this.requestUpload({
                url: this.IMGUR_UPLOAD_URL,
                anonymous: true,
                headers: { Authorization: `Client-ID ${clientId}` },
                formData,
            });

            let json = null;
            try {
                json = JSON.parse(resp.responseText || '{}');
            } catch {
                throw new Error(`接口返回异常 (HTTP ${resp.status})`);
            }

            const rawLink = json?.data?.link || '';
            if (resp.status >= 200 && resp.status < 300 && json.success && rawLink) {
                return { url: rawLink.replace(/^http:\/\//i, 'https://'), filename };
            }

            if (resp.status === 429) {
                throw new Error('Imgur 限流，可在图床设置切换图床或填写 Client-ID');
            }

            const rawErr = json?.data?.error;
            const errMsg =
                (typeof rawErr === 'string' ? rawErr : rawErr?.message) ||
                `上传失败 (HTTP ${resp.status})`;
            throw new Error(errMsg);
        },

        async uploadToCatbox(file, config) {
            const filename = this.buildUploadFilename(file);
            const formData = new FormData();
            formData.append('reqtype', 'fileupload');
            if (config.catboxUserHash) {
                formData.append('userhash', config.catboxUserHash);
            }
            formData.append('fileToUpload', file, filename);

            const resp = await this.requestUpload({
                url: this.CATBOX_UPLOAD_URL,
                anonymous: true,
                formData,
            });

            const text = (resp.responseText || '').trim();
            if (resp.status >= 200 && resp.status < 300 && /^https?:\/\/\S+$/i.test(text)) {
                return { url: text, filename };
            }

            throw new Error(text || `上传失败 (HTTP ${resp.status})`);
        },

        async uploadToImgurl(file, config) {
            const url = this.resolveImgurlUploadUrl(config);
            const filename = this.buildUploadFilename(file);
            const formData = new FormData();
            formData.append('file', file, filename);

            const headers = {};
            if (config.imgurlApiVersion === 'v2') {
                formData.append('uid', config.imgurlUid);
                formData.append('token', config.imgurlToken);
                if (config.imgurlAlbumId) {
                    formData.append('album_id', config.imgurlAlbumId);
                }
            } else {
                headers.Authorization = `Bearer ${config.imgurlToken}`;
                if (config.imgurlAlbumId && /^\d+$/.test(config.imgurlAlbumId)) {
                    formData.append(
                        'params',
                        JSON.stringify({ album_id: Number(config.imgurlAlbumId) })
                    );
                }
            }

            const resp = await this.requestUpload({ url, headers, formData });

            let json = null;
            try {
                json = JSON.parse(resp.responseText || '{}');
            } catch {
                throw new Error(`接口返回异常 (HTTP ${resp.status})`);
            }

            const codeOk =
                json.code === 200 || String(json.code) === '200' || json.success === true;
            const imageUrl = json?.data?.url || json?.data?.links?.url || json?.url || '';

            if (resp.status >= 200 && resp.status < 300 && codeOk && imageUrl) {
                return { url: imageUrl, filename };
            }

            throw new Error(json?.msg || json?.message || `上传失败 (HTTP ${resp.status})`);
        },

        uploadImage(file, config) {
            if (config.provider === 'catbox') {
                return this.uploadToCatbox(file, config);
            }
            if (config.provider === 'imgurl') {
                return this.uploadToImgurl(file, config);
            }
            return this.uploadToImgur(file, config);
        },

        async uploadFilesToEditor(files, editor) {
            const config = this.getConfig();
            if (!this.isConfigReady(config)) {
                showToast('请先填写 ImgURL Token，或切换为匿名图床', 'info');
                this.openConfigModal(() => {
                    this.uploadFilesToEditor(files, editor);
                });
                return;
            }

            const providerName = this.PROVIDER_LABELS[config.provider] || 'Imgur';
            const tasks = files.map((file) => {
                const seq = ++this.uploadSeq;
                const filename = this.buildUploadFilename(file);
                const placeholder = `![Uploading ${filename}...](#v2ex-tweaks-upload-${seq})`;
                return { file, filename, placeholder };
            });

            editor.insertText(tasks.map((t) => t.placeholder).join('\n'));
            showToast(
                tasks.length > 1
                    ? `正在上传 ${tasks.length} 张图片到 ${providerName}...`
                    : `正在上传图片到 ${providerName}...`,
                'info',
                2500
            );

            await Promise.all(
                tasks.map(async ({ file, filename, placeholder }) => {
                    try {
                        const result = await this.uploadImage(file, config);
                        const alt = this.buildMarkdownAlt(result.filename || filename);
                        const markdown = `![${alt}](${result.url})`;
                        const replaced = editor.replaceText(placeholder, markdown);
                        if (!replaced) {
                            editor.insertText(markdown);
                        }
                        log.info(`${providerName} 上传成功:`, result.url);
                        showToast('图片上传成功', 'success', 2500);
                    } catch (err) {
                        editor.replaceText(placeholder, '');
                        log.error(`${providerName} 上传失败:`, err);
                        showToast(`图片上传失败：${err.message}`, 'error', 5000);
                    }
                })
            );
        },

        openConfigModal(onSaved) {
            const existing = document.getElementById('v2ex-tweaks-upload-modal');
            if (existing) existing.remove();

            const isDark = isDarkTheme();
            const config = this.getConfig();

            const overlay = document.createElement('div');
            overlay.id = 'v2ex-tweaks-upload-modal';
            Object.assign(overlay.style, {
                position: 'fixed',
                inset: '0',
                zIndex: '100000',
                backgroundColor: 'rgba(0, 0, 0, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
            });

            const dialog = document.createElement('div');
            Object.assign(dialog.style, {
                width: '100%',
                maxWidth: '380px',
                borderRadius: '8px',
                padding: '18px 20px',
                backgroundColor: isDark ? '#1f2937' : '#ffffff',
                color: isDark ? '#e5e7eb' : '#111827',
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.25)',
                fontSize: '13px',
                lineHeight: '1.5',
            });

            const title = document.createElement('div');
            title.textContent = '图床设置';
            Object.assign(title.style, {
                fontSize: '15px',
                fontWeight: '600',
                marginBottom: '14px',
            });

            const form = document.createElement('form');
            Object.assign(form.style, {
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
            });

            const inputStyle = {
                width: '100%',
                boxSizing: 'border-box',
                padding: '7px 10px',
                borderRadius: '5px',
                border: `1px solid ${isDark ? '#374151' : '#d1d5db'}`,
                backgroundColor: isDark ? '#111827' : '#ffffff',
                color: isDark ? '#f3f4f6' : '#111827',
                fontSize: '13px',
                outline: 'none',
            };

            const createField = (labelText, control) => {
                const wrapper = document.createElement('label');
                Object.assign(wrapper.style, {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                });
                const label = document.createElement('span');
                label.textContent = labelText;
                Object.assign(label.style, {
                    fontSize: '12px',
                    color: isDark ? '#9ca3af' : '#4b5563',
                });
                wrapper.append(label, control);
                return wrapper;
            };

            const createSection = () => {
                const section = document.createElement('div');
                Object.assign(section.style, {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                });
                return section;
            };

            // 图床选择
            const providerSelect = document.createElement('select');
            Object.assign(providerSelect.style, inputStyle);
            providerSelect.add(new Option('Imgur（匿名免登录）', 'imgur'));
            providerSelect.add(new Option('Catbox.moe（完全免注册）', 'catbox'));
            providerSelect.add(new Option('ImgURL（自填 Token）', 'imgurl'));
            providerSelect.value = config.provider;

            // Imgur 配置区
            const imgurSection = createSection();
            const imgurClientIdInput = document.createElement('input');
            imgurClientIdInput.type = 'text';
            imgurClientIdInput.value = config.imgurClientId;
            imgurClientIdInput.placeholder = '可选，留空使用默认匿名';
            Object.assign(imgurClientIdInput.style, inputStyle);
            imgurSection.append(createField('Client-ID', imgurClientIdInput));

            // Catbox 配置区
            const catboxSection = createSection();
            const catboxUserHashInput = document.createElement('input');
            catboxUserHashInput.type = 'text';
            catboxUserHashInput.value = config.catboxUserHash;
            catboxUserHashInput.placeholder = '可选，留空匿名上传';
            Object.assign(catboxUserHashInput.style, inputStyle);
            catboxSection.append(createField('User Hash', catboxUserHashInput));

            // ImgURL 配置区
            const imgurlSection = createSection();
            const imgurlVersionSelect = document.createElement('select');
            Object.assign(imgurlVersionSelect.style, inputStyle);
            imgurlVersionSelect.add(new Option('API v3（Bearer Token）', 'v3'));
            imgurlVersionSelect.add(new Option('API v2（UID + Token）', 'v2'));
            imgurlVersionSelect.value = config.imgurlApiVersion;

            const imgurlBaseUrlInput = document.createElement('input');
            imgurlBaseUrlInput.type = 'text';
            imgurlBaseUrlInput.value = config.imgurlBaseUrl;
            imgurlBaseUrlInput.placeholder = this.DEFAULT_CONFIG.imgurlBaseUrl;
            Object.assign(imgurlBaseUrlInput.style, inputStyle);

            const imgurlUidInput = document.createElement('input');
            imgurlUidInput.type = 'text';
            imgurlUidInput.value = config.imgurlUid;
            imgurlUidInput.placeholder = 'ImgURL UID';
            Object.assign(imgurlUidInput.style, inputStyle);
            const imgurlUidField = createField('UID', imgurlUidInput);

            const imgurlTokenInput = document.createElement('input');
            imgurlTokenInput.type = 'password';
            imgurlTokenInput.value = config.imgurlToken;
            Object.assign(imgurlTokenInput.style, inputStyle);

            const imgurlAlbumInput = document.createElement('input');
            imgurlAlbumInput.type = 'text';
            imgurlAlbumInput.value = config.imgurlAlbumId;
            imgurlAlbumInput.placeholder = '可选，默认 0';
            Object.assign(imgurlAlbumInput.style, inputStyle);

            imgurlSection.append(
                createField('接口版本', imgurlVersionSelect),
                createField('服务地址', imgurlBaseUrlInput),
                imgurlUidField,
                createField('API Token', imgurlTokenInput),
                createField('相册 ID', imgurlAlbumInput)
            );

            const syncUI = () => {
                const p = providerSelect.value;
                imgurSection.style.display = p === 'imgur' ? 'flex' : 'none';
                catboxSection.style.display = p === 'catbox' ? 'flex' : 'none';
                imgurlSection.style.display = p === 'imgurl' ? 'flex' : 'none';

                const isV2 = imgurlVersionSelect.value === 'v2';
                imgurlUidField.style.display = isV2 ? 'flex' : 'none';
                imgurlTokenInput.placeholder = isV2 ? 'API Token' : 'sk-...';
            };
            providerSelect.addEventListener('change', syncUI);
            imgurlVersionSelect.addEventListener('change', syncUI);
            syncUI();

            const actions = document.createElement('div');
            Object.assign(actions.style, {
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                marginTop: '6px',
            });

            const btnBase = {
                padding: '6px 14px',
                borderRadius: '5px',
                fontSize: '13px',
                cursor: 'pointer',
                border: 'none',
            };

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.textContent = '取消';
            Object.assign(cancelBtn.style, btnBase, {
                backgroundColor: isDark ? '#374151' : '#e5e7eb',
                color: isDark ? '#e5e7eb' : '#374151',
            });

            const saveBtn = document.createElement('button');
            saveBtn.type = 'submit';
            saveBtn.textContent = '保存';
            Object.assign(saveBtn.style, btnBase, {
                backgroundColor: '#3b82f6',
                color: '#ffffff',
            });

            const close = () => {
                document.removeEventListener('keydown', onKeyDown);
                overlay.remove();
            };
            const onKeyDown = (e) => {
                if (e.key === 'Escape') close();
            };
            document.addEventListener('keydown', onKeyDown);

            cancelBtn.addEventListener('click', close);
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) close();
            });

            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const nextConfig = {
                    provider: providerSelect.value,
                    imgurClientId: imgurClientIdInput.value
                        .trim()
                        .replace(/^Client-ID\s+/i, ''),
                    catboxUserHash: catboxUserHashInput.value.trim(),
                    imgurlApiVersion: imgurlVersionSelect.value,
                    imgurlBaseUrl:
                        imgurlBaseUrlInput.value.trim() || this.DEFAULT_CONFIG.imgurlBaseUrl,
                    imgurlUid: imgurlUidInput.value.trim(),
                    imgurlToken: imgurlTokenInput.value.trim().replace(/^Bearer\s+/i, ''),
                    imgurlAlbumId: imgurlAlbumInput.value.trim(),
                };

                if (!this.isConfigReady(nextConfig)) {
                    showToast(
                        nextConfig.imgurlApiVersion === 'v2'
                            ? '请填写 UID 和 Token'
                            : '请填写 Token',
                        'error'
                    );
                    return;
                }

                this.saveConfig(nextConfig);
                close();
                showToast(
                    `图床已保存（${this.PROVIDER_LABELS[nextConfig.provider]}）`,
                    'success',
                    2000
                );
                if (typeof onSaved === 'function') {
                    onSaved();
                }
            });

            actions.append(cancelBtn, saveBtn);
            form.append(
                createField('图床', providerSelect),
                imgurSection,
                catboxSection,
                imgurlSection,
                actions
            );
            dialog.append(title, form);
            overlay.append(dialog);
            document.body.appendChild(overlay);
            providerSelect.focus();
        },

        handlePaste(e) {
            const editor = this.resolveTargetEditor(e.target);
            if (!editor) return;

            const files = this.extractImageFiles(e.clipboardData);
            if (files.length === 0) return;

            e.preventDefault();
            e.stopPropagation();
            this.uploadFilesToEditor(files, editor);
        },

        init() {
            if (typeof GM_registerMenuCommand === 'function') {
                GM_registerMenuCommand('🖼️ 图床设置', () => {
                    this.openConfigModal();
                });
            }

            document.addEventListener('paste', (e) => this.handlePaste(e), true);
        },
    };

    registerFeature(pasteImageUploadFeature);

    /* =========================================================================
     * 功能 3：屏蔽 PRO 推广广告 (hideProCampaign)
     * 隐藏 #pro-campaign-container 及其独占的外层卡片和相邻间距
     * ========================================================================= */

    const hideProCampaignFeature = {
        id: 'hideProCampaign',
        name: '屏蔽 PRO 推广广告',
        defaultEnabled: true,

        TARGET_ID: 'pro-campaign-container',
        STYLE_ID: 'v2ex-tweaks-hide-pro-campaign-style',
        HIDDEN_ATTR: 'data-v2ex-tweaks-hidden',
        HIDDEN_VALUE: 'pro-campaign',
        NON_VISUAL_TAGS: new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT']),

        observer: null,

        injectStyle() {
            if (document.getElementById(this.STYLE_ID)) return;

            const style = document.createElement('style');
            style.id = this.STYLE_ID;
            style.textContent = [
                `#${this.TARGET_ID},`,
                `#${this.TARGET_ID} + .sep20,`,
                `[${this.HIDDEN_ATTR}="${this.HIDDEN_VALUE}"],`,
                `[${this.HIDDEN_ATTR}="${this.HIDDEN_VALUE}"] + .sep20 {`,
                '    display: none !important;',
                '}',
            ].join('\n');

            (document.head || document.documentElement)?.appendChild(style);
        },

        isExclusiveWrapper(target, ancestor) {
            let node = target;
            while (node && node !== ancestor) {
                const parent = node.parentElement;
                if (!parent) return false;

                for (const child of parent.childNodes) {
                    if (child === node) continue;
                    if (child.nodeType === 1 && !this.NON_VISUAL_TAGS.has(child.tagName)) {
                        return false;
                    }
                    if (child.nodeType === 3 && child.textContent.trim() !== '') {
                        return false;
                    }
                }
                node = parent;
            }
            return node === ancestor;
        },

        hideElement(el) {
            if (!el) return;
            if (el.getAttribute(this.HIDDEN_ATTR) !== this.HIDDEN_VALUE) {
                el.setAttribute(this.HIDDEN_ATTR, this.HIDDEN_VALUE);
            }
            if (
                el.style.getPropertyValue('display') !== 'none' ||
                el.style.getPropertyPriority('display') !== 'important'
            ) {
                el.style.setProperty('display', 'none', 'important');
            }
        },

        containsTarget(node) {
            if (!node || node.nodeType !== 1) return false;
            return (
                node.id === this.TARGET_ID ||
                Boolean(node.querySelector?.(`[id="${this.TARGET_ID}"]`))
            );
        },

        hideProCampaign() {
            if (!document.getElementById(this.TARGET_ID)) return false;

            const containers = document.querySelectorAll(`[id="${this.TARGET_ID}"]`);
            for (const container of containers) {
                const box = container.closest('.box');
                const targetBlock =
                    box && box !== container && this.isExclusiveWrapper(container, box)
                        ? box
                        : container;

                this.hideElement(container);
                if (targetBlock !== container) {
                    this.hideElement(targetBlock);
                }

                if (targetBlock.nextElementSibling?.classList.contains('sep20')) {
                    this.hideElement(targetBlock.nextElementSibling);
                }
            }

            return true;
        },

        observeDom() {
            if (this.observer || typeof MutationObserver !== 'function') return;

            const root = document.body || document.documentElement;
            if (!root) return;

            this.observer = new MutationObserver((mutations) => {
                for (const mutation of mutations) {
                    for (const added of mutation.addedNodes) {
                        if (this.containsTarget(added)) {
                            this.hideProCampaign();
                            return;
                        }
                    }
                }
            });

            this.observer.observe(root, { childList: true, subtree: true });
        },

        init() {
            this.injectStyle();
            this.hideProCampaign();
            this.observeDom();
        },
    };

    registerFeature(hideProCampaignFeature);

    /* =========================================================================
     * 功能 4：Gmail 界面模式 (gmailMode)
     * 保留原始 DOM 与脚本功能不变，以 Material Design 3 Gmail 风格重构视觉外壳
     * ========================================================================= */

    const gmailModeFeature = {
        id: 'gmailMode',
        name: 'Gmail 界面模式',
        defaultEnabled: false,

        STYLE_ID: 'v2t-gmail-style',
        FAVICON_ID: 'v2t-gmail-favicon',
        ACTIVE_CLASS: 'v2t-gmail-active',
        DARK_CLASS: 'v2t-gmail-dark',
        COLLAPSED_CLASS: 'v2t-gmail-sidebar-collapsed',
        TOPIC_PAGE_CLASS: 'v2t-gmail-topic-page',
        MEMBER_PAGE_CLASS: 'v2t-gmail-member-page',

        SIDEBAR_COLLAPSED_KEY: 'gmailMode:sidebarCollapsed',
        CACHED_TABS_KEY: 'gmailMode:cachedTabs',
        READ_TOPICS_KEY: 'gmailMode:readTopics',
        STARRED_TOPICS_KEY: 'gmailMode:starredTopics',
        MAX_LRU_ITEMS: 500,

        SVG_NS: 'http://www.w3.org/2000/svg',
        GMAIL_FAVICON_DATA_URI:
            'data:image/svg+xml,' +
            encodeURIComponent(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
                    '<path fill="#4285F4" d="M1.5 7.2V18c0 .83.67 1.5 1.5 1.5h3V10.6L1.5 7.2z"/>' +
                    '<path fill="#34A853" d="M18 10.6v8.9h3c.83 0 1.5-.67 1.5-1.5V7.2L18 10.6z"/>' +
                    '<path fill="#C5221F" d="M1.5 6.3v.9L6 10.6V6.1L4.4 4.9C3.2 4 1.5 4.85 1.5 6.3z"/>' +
                    '<path fill="#EA4335" d="M6 10.6V6.1l6 4.5 6-4.5v4.5l-6 4.5-6-4.5z"/>' +
                    '<path fill="#FBBC04" d="M18 6.1v4.5l4.5-3.4v-.9c0-1.45-1.7-2.3-2.9-1.4L18 6.1z"/>' +
                    '</svg>'
            ),

        DEFAULT_TABS: [
            { label: '技术', href: '/?tab=tech' },
            { label: '创意', href: '/?tab=creative' },
            { label: '好玩', href: '/?tab=play' },
            { label: 'Apple', href: '/?tab=apple' },
            { label: '酷工作', href: '/?tab=jobs' },
            { label: '交易', href: '/?tab=deals' },
            { label: '城市', href: '/?tab=city' },
            { label: '问与答', href: '/?tab=qna' },
            { label: '最热', href: '/?tab=hot' },
            { label: '全部', href: '/?tab=all' },
            { label: 'R2', href: '/?tab=r2' },
        ],

        ICON_PATHS: {
            menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
            compose:
                'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
            search:
                'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
            close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
            inbox:
                'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5v-3h3.56c.69 1.19 1.97 2 3.45 2s2.75-.81 3.45-2H19v3zm0-5h-4.99c0 1.1-.9 2-2 2s-2-.9-2-2H5V5h14v9z',
            starOutline:
                'M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z',
            starFilled:
                'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
            clock:
                'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
            bell:
                'M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
            send: 'M2.01 21 23 12 2.01 3 2 10l15 2-15 2z',
            folder:
                'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
            label:
                'M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16z',
            back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
            refresh:
                'M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
            chevronLeft: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
            chevronRight: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
            checkboxEmpty:
                'M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z',
            checkboxChecked:
                'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 14-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
            markRead:
                'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
            reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
            hot:
                'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z',
            gift:
                'M20 6h-2.18c.11-.31.18-.65.18-1a2.996 2.996 0 0 0-5.5-1.65l-.5.67-.5-.68C10.96 2.54 10.05 2 9 2 7.34 2 6 3.34 6 5c0 .35.07.69.18 1H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-5-2c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM9 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm11 15H4v-2h16v2zm0-5H4V8h5.08L7 10.83 8.62 12 11 8.76l1-1.36 1 1.36L15.38 12 17 10.83 14.92 8H20v6z',
            restore:
                'M10.09 15.59 11.5 17l5-5-5-5-1.41 1.41L12.67 11H3v2h9.67l-2.58 2.59zM19 3H5a2 2 0 0 0-2 2v4h2V5h14v14H5v-4H3v4a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z',
        },

        active: false,
        observer: null,
        nightObserver: null,
        cleanups: [],
        originalTitle: null,
        savedIcons: [],
        activePopover: null,
        activeDrawer: null,
        toolbarSelectBtn: null,
        toolbarMarkReadBtn: null,

        el(tag, attrs = null, ...children) {
            const node = document.createElement(tag);
            if (attrs) {
                for (const [key, val] of Object.entries(attrs)) {
                    if (val === undefined || val === null || val === false) continue;
                    if (key === 'className') {
                        node.className = val;
                    } else if (key === 'textContent') {
                        node.textContent = val;
                    } else if (key === 'dataset' && typeof val === 'object') {
                        for (const [dk, dv] of Object.entries(val)) {
                            node.dataset[dk] = String(dv);
                        }
                    } else if (key.startsWith('on') && typeof val === 'function') {
                        node.addEventListener(key.slice(2).toLowerCase(), val);
                    } else if (val === true) {
                        node.setAttribute(key, '');
                    } else {
                        node.setAttribute(key, String(val));
                    }
                }
            }
            for (const child of children) {
                if (child === undefined || child === null || child === false) continue;
                node.append(typeof child === 'string' ? document.createTextNode(child) : child);
            }
            return node;
        },

        createSvgIcon(name, size = 20, className = '') {
            const svg = document.createElementNS(this.SVG_NS, 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('width', String(size));
            svg.setAttribute('height', String(size));
            svg.setAttribute('aria-hidden', 'true');
            if (className) svg.setAttribute('class', className);
            const path = document.createElementNS(this.SVG_NS, 'path');
            path.setAttribute('fill', 'currentColor');
            path.setAttribute('d', this.ICON_PATHS[name] || '');
            svg.appendChild(path);
            return svg;
        },

        createGmailLogoElement() {
            const svg = document.createElementNS(this.SVG_NS, 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('width', '28');
            svg.setAttribute('height', '28');
            svg.setAttribute('aria-hidden', 'true');
            const specs = [
                ['#4285F4', 'M1.5 7.2V18c0 .83.67 1.5 1.5 1.5h3V10.6L1.5 7.2z'],
                ['#34A853', 'M18 10.6v8.9h3c.83 0 1.5-.67 1.5-1.5V7.2L18 10.6z'],
                ['#C5221F', 'M1.5 6.3v.9L6 10.6V6.1L4.4 4.9C3.2 4 1.5 4.85 1.5 6.3z'],
                ['#EA4335', 'M6 10.6V6.1l6 4.5 6-4.5v4.5l-6 4.5-6-4.5z'],
                ['#FBBC04', 'M18 6.1v4.5l4.5-3.4v-.9c0-1.45-1.7-2.3-2.9-1.4L18 6.1z'],
            ];
            for (const [fill, d] of specs) {
                const path = document.createElementNS(this.SVG_NS, 'path');
                path.setAttribute('fill', fill);
                path.setAttribute('d', d);
                svg.appendChild(path);
            }
            return svg;
        },

        getLruList(key) {
            const list = storage.get(key, []);
            return Array.isArray(list) ? list.map(String) : [];
        },

        getLruSet(key) {
            return new Set(this.getLruList(key));
        },

        addLruItem(key, id) {
            const idStr = String(id || '');
            if (!idStr) return;
            const filtered = this.getLruList(key).filter((item) => item !== idStr);
            filtered.push(idStr);
            if (filtered.length > this.MAX_LRU_ITEMS) {
                filtered.splice(0, filtered.length - this.MAX_LRU_ITEMS);
            }
            storage.set(key, filtered);
        },

        toggleLruItem(key, id) {
            const idStr = String(id || '');
            if (!idStr) return false;
            const list = this.getLruList(key);
            const exists = list.includes(idStr);
            const next = list.filter((item) => item !== idStr);
            if (!exists) {
                next.push(idStr);
                if (next.length > this.MAX_LRU_ITEMS) {
                    next.splice(0, next.length - this.MAX_LRU_ITEMS);
                }
            }
            storage.set(key, next);
            return !exists;
        },

        isNightMode() {
            return Boolean(
                document.getElementById('Wrapper')?.classList.contains('Night') ||
                    document.documentElement.classList.contains('Night') ||
                    document.body?.classList.contains('Night')
            );
        },

        syncDarkClass() {
            document.documentElement.classList.toggle(this.DARK_CLASS, this.isNightMode());
        },

        extractNodeInfo() {
            const match = location.pathname.match(/^\/go\/([^/?#]+)/);
            if (!match) return null;
            const slug = match[1];

            let name = '';
            const nodeTitleEl = document.querySelector('#Main .node-header .node-title');
            if (nodeTitleEl) {
                name = nodeTitleEl.textContent.trim();
            } else {
                const headerEl = document.querySelector('#Main .header');
                if (headerEl) {
                    const clone = headerEl.cloneNode(true);
                    clone.querySelectorAll('.fr, a, .chevron, .fade, .sep10, .sep5').forEach((n) =>
                        n.remove()
                    );
                    name = clone.textContent.replace(/\s+/g, ' ').trim();
                }
            }
            if (!name) {
                name = document.title
                    .replace(/^V2EX\s*[›>]\s*/i, '')
                    .replace(/\s*[-–]\s*V2EX\s*$/i, '')
                    .trim();
            }

            const favoriteLink = document.querySelector(
                '#Main a[href*="/favorite/node/"], #Main a[href*="/unfavorite/node/"]'
            );

            return {
                slug,
                name: name || slug,
                favoriteLink,
                newTopicHref: `/new/${slug}`,
            };
        },

        extractPageContext() {
            const username = getCurrentUser();
            const avatarEl =
                document.querySelector(`#Rightbar a[href="/member/${username}"] img.avatar`) ||
                document.querySelector('#Rightbar a[href^="/member/"] img.avatar') ||
                document.querySelector('#Rightbar img.avatar');
            const avatarSrc = avatarEl?.getAttribute('src') || '';

            const notifLink = document.querySelector('#Rightbar a[href="/notifications"]');
            const notifMatch = notifLink?.textContent?.match(/(\d+)/);
            const unreadCount = notifMatch ? Number.parseInt(notifMatch[1], 10) : 0;

            const balanceEl = document.querySelector('#Rightbar a[href="/balance"]');
            const balanceText = balanceEl
                ? balanceEl.textContent.replace(/\s+/g, ' ').trim()
                : '';

            const signoutLink = document.querySelector(
                '#Top a[href^="/signout"], #Top a[onclick*="signout"]'
            );
            const nightToggleLink = document.querySelector(
                '#Top a[href*="/settings/night/toggle"], #Rightbar a[href*="/settings/night/toggle"]'
            );
            const missionLink = document.querySelector('#Rightbar a[href="/mission/daily"]');
            const dailyMissionLink =
                missionLink && getComputedStyle(missionLink).display !== 'none'
                    ? missionLink
                    : null;

            const rawTabLinks = Array.from(document.querySelectorAll('#Tabs a[href]'));
            let tabs = [];
            if (rawTabLinks.length > 0) {
                tabs = rawTabLinks
                    .map((a) => ({
                        label: a.textContent.trim(),
                        href: a.getAttribute('href') || '/',
                        active: a.classList.contains('tab_current'),
                    }))
                    .filter((t) => t.label && t.href);
                if (tabs.length > 0) {
                    storage.set(
                        this.CACHED_TABS_KEY,
                        tabs.map(({ label, href }) => ({ label, href }))
                    );
                }
            } else {
                const cached = storage.get(this.CACHED_TABS_KEY, null);
                const source = Array.isArray(cached) && cached.length > 0 ? cached : this.DEFAULT_TABS;
                const currentTab = new URLSearchParams(location.search).get('tab');
                tabs = source.map((t) => {
                    let tabParam = null;
                    try {
                        tabParam = new URL(t.href, location.origin).searchParams.get('tab');
                    } catch {
                        tabParam = null;
                    }
                    return {
                        label: t.label,
                        href: t.href,
                        active: Boolean(
                            location.pathname === '/' && currentTab && tabParam === currentTab
                        ),
                    };
                });
            }

            const hotTopics = Array.from(
                document.querySelectorAll('#TopicsHot .cell a[href^="/t/"]')
            )
                .map((a) => ({
                    title: a.textContent.trim(),
                    href: a.getAttribute('href') || '',
                }))
                .filter((item) => item.title && item.href);

            const nodeInfo = this.extractNodeInfo();
            const topicTitle = /^\/t\/\d+/.test(location.pathname)
                ? document.querySelector('#Main .header h1')?.textContent?.trim() || ''
                : '';

            return {
                username,
                avatarSrc,
                unreadCount,
                balanceText,
                signoutLink,
                nightToggleHref: nightToggleLink?.getAttribute('href') || '',
                dailyMissionLink,
                tabs,
                hotTopics,
                nodeInfo,
                topicTitle,
            };
        },

        applyTabDisguise(ctx) {
            if (this.originalTitle === null) {
                this.originalTitle = document.title;
            }

            const cleaned = this.originalTitle
                .replace(/^V2EX\s*[›>]\s*/i, '')
                .replace(/\s*[-–]\s*V2EX\s*$/i, '')
                .trim();

            const path = location.pathname;
            const searchParams = new URLSearchParams(location.search);
            const activeTab = ctx.tabs.find((t) => t.active);
            const unreadSuffix = ctx.unreadCount > 0 ? ` (${ctx.unreadCount})` : '';

            let nextTitle = '';
            if (path === '/') {
                if (searchParams.get('tab') && activeTab) {
                    nextTitle = `${activeTab.label} - Gmail`;
                } else {
                    nextTitle = `收件箱${unreadSuffix} - Gmail`;
                }
            } else if (path === '/notifications') {
                nextTitle = `收件箱${unreadSuffix} - Gmail`;
            } else if (/^\/go\//.test(path)) {
                nextTitle = `${ctx.nodeInfo?.name || cleaned || '标签'} - Gmail`;
            } else if (/^\/t\/\d+/.test(path)) {
                nextTitle = `${ctx.topicTitle || cleaned || '主题'} - Gmail`;
            } else if (path === '/write' || /^\/new\//.test(path)) {
                nextTitle = '撰写新邮件 - Gmail';
            } else if (path === '/recent') {
                nextTitle = '最近主题 - Gmail';
            } else if (path === '/my/topics') {
                nextTitle = '已加星标 - Gmail';
            } else if (path === '/my/nodes') {
                nextTitle = '节点分类 - Gmail';
            } else if (path === '/planes') {
                nextTitle = '全部节点 - Gmail';
            } else if (path === '/signin') {
                nextTitle = '登录 - Gmail';
            } else {
                nextTitle = `${cleaned || '收件箱'} - Gmail`;
            }

            document.title = nextTitle;

            const existingIcons = Array.from(document.querySelectorAll('link[rel*="icon"]')).filter(
                (link) => link.id !== this.FAVICON_ID
            );
            this.savedIcons = existingIcons.map((el) => ({
                el,
                rel: el.getAttribute('rel') || 'icon',
            }));
            for (const { el } of this.savedIcons) {
                el.setAttribute('rel', 'v2t-orig-icon');
            }

            if (!document.getElementById(this.FAVICON_ID)) {
                const favicon = this.el('link', {
                    id: this.FAVICON_ID,
                    rel: 'icon',
                    type: 'image/svg+xml',
                    href: this.GMAIL_FAVICON_DATA_URI,
                });
                (document.head || document.documentElement).appendChild(favicon);
            }
        },

        restoreTabDisguise() {
            document.getElementById(this.FAVICON_ID)?.remove();
            for (const { el, rel } of this.savedIcons) {
                if (el.isConnected) {
                    el.setAttribute('rel', rel);
                }
            }
            this.savedIcons = [];
            if (this.originalTitle !== null) {
                document.title = this.originalTitle;
                this.originalTitle = null;
            }
        },

        closeOverlays() {
            if (this.activePopover) {
                this.activePopover.hidden = true;
                this.activePopover = null;
            }
            if (this.activeDrawer) {
                this.activeDrawer.hidden = true;
                this.activeDrawer = null;
            }
        },

        buildAccountPopover(ctx) {
            const menuItems = [];
            const addLinkItem = (label, href) => {
                menuItems.push(
                    this.el('a', { className: 'v2t-gm-popover-item', href }, label)
                );
            };

            addLinkItem('个人主页', `/member/${encodeURIComponent(ctx.username)}`);
            addLinkItem('收藏节点', '/my/nodes');
            addLinkItem('收藏主题', '/my/topics');
            addLinkItem('账户余额', '/balance');
            addLinkItem('账号设置', '/settings');
            if (ctx.dailyMissionLink) {
                addLinkItem('每日奖励', '/mission/daily');
            }
            if (ctx.nightToggleHref) {
                addLinkItem(
                    this.isNightMode() ? '切换浅色模式' : '切换夜间模式',
                    ctx.nightToggleHref
                );
            }

            const signoutBtn = this.el(
                'button',
                {
                    type: 'button',
                    className: 'v2t-gm-popover-item v2t-gm-popover-danger',
                    onClick: () => {
                        this.closeOverlays();
                        if (ctx.signoutLink) {
                            ctx.signoutLink.click();
                        } else {
                            location.assign('/signout');
                        }
                    },
                },
                '退出登录'
            );

            const avatarNode = ctx.avatarSrc
                ? this.el('img', {
                      className: 'v2t-gm-popover-avatar',
                      src: ctx.avatarSrc,
                      alt: ctx.username,
                  })
                : this.el(
                      'span',
                      { className: 'v2t-gm-avatar-fallback v2t-gm-popover-avatar' },
                      ctx.username.slice(0, 1).toUpperCase()
                  );

            return this.el(
                'div',
                { id: 'v2t-gmail-account-popover', className: 'v2t-gm-popover', hidden: true },
                this.el(
                    'div',
                    { className: 'v2t-gm-popover-header' },
                    avatarNode,
                    this.el(
                        'div',
                        { className: 'v2t-gm-popover-user' },
                        this.el('div', { className: 'v2t-gm-popover-name' }, ctx.username),
                        ctx.balanceText
                            ? this.el('div', { className: 'v2t-gm-popover-sub' }, ctx.balanceText)
                            : null
                    )
                ),
                this.el('div', { className: 'v2t-gm-popover-divider' }),
                this.el('div', { className: 'v2t-gm-popover-list' }, ...menuItems),
                this.el('div', { className: 'v2t-gm-popover-divider' }),
                signoutBtn
            );
        },

        buildHotDrawer(ctx) {
            const list = this.el(
                'div',
                { className: 'v2t-gm-drawer-list' },
                ...ctx.hotTopics.map((topic, idx) =>
                    this.el(
                        'a',
                        { className: 'v2t-gm-drawer-item', href: topic.href },
                        this.el('span', { className: 'v2t-gm-drawer-rank' }, String(idx + 1)),
                        this.el('span', { className: 'v2t-gm-drawer-title' }, topic.title)
                    )
                )
            );

            return this.el(
                'aside',
                { id: 'v2t-gmail-drawer', className: 'v2t-gm-drawer', hidden: true },
                this.el(
                    'div',
                    { className: 'v2t-gm-drawer-head' },
                    this.el('span', { className: 'v2t-gm-drawer-heading' }, '今日热议'),
                    this.el(
                        'button',
                        {
                            type: 'button',
                            className: 'v2t-gm-icon-btn',
                            title: '关闭',
                            onClick: () => this.closeOverlays(),
                        },
                        this.createSvgIcon('close', 18)
                    )
                ),
                list
            );
        },

        buildShell(ctx) {
            const toggleSidebar = () => {
                const next = !document.documentElement.classList.contains(this.COLLAPSED_CLASS);
                document.documentElement.classList.toggle(this.COLLAPSED_CLASS, next);
                storage.set(this.SIDEBAR_COLLAPSED_KEY, next);
                this.refreshReplyLines();
            };

            const searchInput = this.el('input', {
                id: 'v2t-gmail-search-input',
                type: 'search',
                placeholder: '在邮件中搜索',
                autocomplete: 'off',
            });

            const clearBtn = this.el(
                'button',
                {
                    type: 'button',
                    className: 'v2t-gm-icon-btn v2t-gm-search-clear',
                    title: '清除搜索',
                    hidden: true,
                    onClick: () => {
                        searchInput.value = '';
                        clearBtn.hidden = true;
                        searchInput.focus();
                    },
                },
                this.createSvgIcon('close', 18)
            );

            searchInput.addEventListener('input', () => {
                clearBtn.hidden = searchInput.value.trim() === '';
            });

            const searchForm = this.el(
                'form',
                {
                    className: 'v2t-gm-search-box',
                    role: 'search',
                    onSubmit: (e) => {
                        e.preventDefault();
                        const q = searchInput.value.trim();
                        if (!q) return;
                        window.open(
                            `https://www.google.com/search?q=${encodeURIComponent(`site:v2ex.com/t ${q}`)}`,
                            '_blank',
                            'noopener,noreferrer'
                        );
                    },
                },
                this.el(
                    'button',
                    { type: 'submit', className: 'v2t-gm-icon-btn', title: '搜索' },
                    this.createSvgIcon('search', 20)
                ),
                searchInput,
                clearBtn
            );

            let popover = null;
            let accountNode = null;
            if (ctx.username) {
                popover = this.buildAccountPopover(ctx);
                document.body.appendChild(popover);

                const avatarContent = ctx.avatarSrc
                    ? this.el('img', {
                          className: 'v2t-gm-avatar-img',
                          src: ctx.avatarSrc,
                          alt: ctx.username,
                      })
                    : this.el(
                          'span',
                          { className: 'v2t-gm-avatar-fallback' },
                          ctx.username.slice(0, 1).toUpperCase()
                      );

                accountNode = this.el(
                    'button',
                    {
                        id: 'v2t-gmail-avatar-btn',
                        type: 'button',
                        className: 'v2t-gm-avatar-btn',
                        title: ctx.username,
                        onClick: (e) => {
                            e.stopPropagation();
                            const willOpen = popover.hidden;
                            this.closeOverlays();
                            if (willOpen) {
                                popover.hidden = false;
                                this.activePopover = popover;
                            }
                        },
                    },
                    avatarContent
                );
            } else {
                accountNode = this.el(
                    'a',
                    { className: 'v2t-gm-signin-pill', href: '/signin' },
                    '登录'
                );
            }

            const notifBtn = ctx.username
                ? this.el(
                      'a',
                      {
                          className: 'v2t-gm-icon-btn v2t-gm-notif-btn',
                          href: '/notifications',
                          title: ctx.unreadCount > 0 ? `${ctx.unreadCount} 条未读提醒` : '提醒',
                      },
                      this.createSvgIcon('bell', 20),
                      ctx.unreadCount > 0
                          ? this.el(
                                'span',
                                { className: 'v2t-gm-notif-badge' },
                                ctx.unreadCount > 99 ? '99+' : String(ctx.unreadCount)
                            )
                          : null
                  )
                : null;

            const exitBtn = this.el(
                'button',
                {
                    id: 'v2t-gmail-exit-btn',
                    type: 'button',
                    className: 'v2t-gm-icon-btn',
                    title: '切换回原版 V2EX',
                    'aria-label': '切换回原版 V2EX',
                    onClick: () => {
                        storage.set(`feature:${this.id}:enabled`, false);
                        this.disable();
                        showToast('已关闭「Gmail 界面模式」', 'info', 2500);
                    },
                },
                this.createSvgIcon('restore', 20)
            );

            const header = this.el(
                'header',
                { id: 'v2t-gmail-header' },
                this.el(
                    'div',
                    { className: 'v2t-gm-header-left' },
                    this.el(
                        'button',
                        {
                            id: 'v2t-gmail-menu-btn',
                            type: 'button',
                            className: 'v2t-gm-icon-btn',
                            title: '收起/展开侧栏',
                            onClick: toggleSidebar,
                        },
                        this.createSvgIcon('menu', 22)
                    ),
                    this.el(
                        'a',
                        { className: 'v2t-gm-brand', href: '/' },
                        this.createGmailLogoElement(),
                        this.el('span', { className: 'v2t-gm-brand-text' }, 'Gmail')
                    )
                ),
                this.el('div', { className: 'v2t-gm-header-center' }, searchForm),
                this.el('div', { className: 'v2t-gm-header-right' }, notifBtn, exitBtn, accountNode)
            );

            // 左侧导航栏
            const currentPath = location.pathname;
            const hasTabParam = new URLSearchParams(location.search).has('tab');
            if (currentPath === '/' && !hasTabParam) {
                for (const t of ctx.tabs) {
                    t.active = false;
                }
            }
            const makeNavItem = ({ label, href, icon, active, badge }) =>
                this.el(
                    'a',
                    {
                        className: `v2t-gm-nav-item${active ? ' v2t-gm-nav-active' : ''}`,
                        href,
                        title: label,
                    },
                    this.createSvgIcon(icon, 20, 'v2t-gm-nav-icon'),
                    this.el('span', { className: 'v2t-gm-nav-label' }, label),
                    badge > 0
                        ? this.el('span', { className: 'v2t-gm-nav-badge' }, String(badge))
                        : null
                );

            const primaryNavItems = [
                makeNavItem({
                    label: '收件箱',
                    href: '/',
                    icon: 'inbox',
                    active: currentPath === '/' && !hasTabParam,
                    badge: ctx.unreadCount,
                }),
                makeNavItem({
                    label: '已加星标',
                    href: ctx.username ? '/my/topics' : '/?tab=hot',
                    icon: 'starOutline',
                    active: currentPath === '/my/topics',
                }),
                makeNavItem({
                    label: '最近主题',
                    href: '/recent',
                    icon: 'clock',
                    active: currentPath === '/recent',
                }),
            ];

            if (ctx.username) {
                primaryNavItems.push(
                    makeNavItem({
                        label: '提醒',
                        href: '/notifications',
                        icon: 'bell',
                        active: currentPath === '/notifications',
                        badge: ctx.unreadCount,
                    }),
                    makeNavItem({
                        label: '已发送',
                        href: `/member/${encodeURIComponent(ctx.username)}/topics`,
                        icon: 'send',
                        active: currentPath === `/member/${ctx.username}/topics`,
                    })
                );
            }

            primaryNavItems.push(
                makeNavItem({
                    label: '全部节点',
                    href: '/planes',
                    icon: 'folder',
                    active: currentPath === '/planes' || currentPath === '/my/nodes',
                })
            );

            const labelItems = [];
            if (ctx.nodeInfo) {
                labelItems.push(
                    makeNavItem({
                        label: ctx.nodeInfo.name,
                        href: `/go/${encodeURIComponent(ctx.nodeInfo.slug)}`,
                        icon: 'label',
                        active: true,
                    })
                );
            }
            for (const tab of ctx.tabs) {
                labelItems.push(
                    makeNavItem({
                        label: tab.label,
                        href: tab.href,
                        icon: 'label',
                        active: tab.active,
                    })
                );
            }

            const sidebar = this.el(
                'aside',
                { id: 'v2t-gmail-sidebar' },
                this.el(
                    'a',
                    {
                        className: 'v2t-gm-compose-btn',
                        href: ctx.nodeInfo ? ctx.nodeInfo.newTopicHref : '/write',
                        title: '写邮件',
                    },
                    this.createSvgIcon('compose', 20),
                    this.el('span', { className: 'v2t-gm-compose-text' }, '写邮件')
                ),
                this.el('nav', { className: 'v2t-gm-nav-group' }, ...primaryNavItems),
                this.el(
                    'div',
                    { className: 'v2t-gm-nav-section' },
                    this.el('div', { className: 'v2t-gm-section-title' }, '标签'),
                    this.el('nav', { className: 'v2t-gm-nav-group' }, ...labelItems)
                )
            );

            // 右侧工具栏
            let drawer = null;
            let hotControl = null;
            if (ctx.hotTopics.length > 0) {
                drawer = this.buildHotDrawer(ctx);
                document.body.appendChild(drawer);
                hotControl = this.el(
                    'button',
                    {
                        type: 'button',
                        className: 'v2t-gm-icon-btn v2t-gm-rail-btn',
                        title: '今日热议',
                        onClick: (e) => {
                            e.stopPropagation();
                            const willOpen = drawer.hidden;
                            this.closeOverlays();
                            if (willOpen) {
                                drawer.hidden = false;
                                this.activeDrawer = drawer;
                            }
                        },
                    },
                    this.createSvgIcon('hot', 20)
                );
            } else {
                hotControl = this.el(
                    'a',
                    {
                        className: 'v2t-gm-icon-btn v2t-gm-rail-btn',
                        href: '/?tab=hot',
                        title: '今日热议',
                    },
                    this.createSvgIcon('hot', 20)
                );
            }

            const nodesControl = this.el(
                'a',
                {
                    className: 'v2t-gm-icon-btn v2t-gm-rail-btn',
                    href: ctx.username ? '/my/nodes' : '/planes',
                    title: ctx.username ? '收藏节点' : '全部节点',
                },
                this.createSvgIcon('folder', 20)
            );

            const missionControl = ctx.dailyMissionLink
                ? this.el(
                      'a',
                      {
                          className: 'v2t-gm-icon-btn v2t-gm-rail-btn',
                          href: '/mission/daily',
                          title: '每日奖励',
                      },
                      this.createSvgIcon('gift', 20)
                  )
                : null;

            const rightRail = this.el(
                'aside',
                { id: 'v2t-gmail-right-rail' },
                hotControl,
                nodesControl,
                missionControl
            );

            document.body.append(header, sidebar, rightRail);

            const onDocClick = (e) => {
                if (this.activePopover && !this.activePopover.contains(e.target)) {
                    this.activePopover.hidden = true;
                    this.activePopover = null;
                }
                if (this.activeDrawer && !this.activeDrawer.contains(e.target)) {
                    this.activeDrawer.hidden = true;
                    this.activeDrawer = null;
                }
            };
            const onKeyDown = (e) => {
                if (e.key === 'Escape') {
                    this.closeOverlays();
                }
            };
            document.addEventListener('click', onDocClick);
            document.addEventListener('keydown', onKeyDown);
            this.cleanups.push(
                () => document.removeEventListener('click', onDocClick),
                () => document.removeEventListener('keydown', onKeyDown)
            );
        },

        extractPaginationInfo(mainEl) {
            const pageCurrent = mainEl.querySelector('.page_current');
            if (pageCurrent) {
                const current = Number.parseInt(pageCurrent.textContent.trim(), 10);
                const container = pageCurrent.parentElement;
                const pageLinks = container
                    ? Array.from(container.querySelectorAll('a.page_normal'))
                    : [];
                const prevLink =
                    pageLinks.find((a) => Number.parseInt(a.textContent.trim(), 10) === current - 1) ||
                    mainEl.querySelector('a[href*="?p="][title*="上一页"]');
                const nextLink =
                    pageLinks.find((a) => Number.parseInt(a.textContent.trim(), 10) === current + 1) ||
                    mainEl.querySelector('a[href*="?p="][title*="下一页"]');

                return {
                    label: Number.isFinite(current) ? `第 ${current} 页` : '',
                    prevHref: prevLink?.getAttribute('href') || '',
                    nextHref: nextLink?.getAttribute('href') || '',
                };
            }

            if (location.pathname === '/') {
                const recentLink = mainEl.querySelector('a[href="/recent"]');
                if (recentLink) {
                    return {
                        label: '首页主题',
                        prevHref: '',
                        nextHref: '/recent',
                    };
                }
            }

            return { label: '', prevHref: '', nextHref: '' };
        },

        makeToolbarNavButton(icon, href, title) {
            if (href) {
                return this.el(
                    'a',
                    { className: 'v2t-gm-icon-btn', href, title },
                    this.createSvgIcon(icon, 18)
                );
            }
            return this.el(
                'button',
                {
                    type: 'button',
                    className: 'v2t-gm-icon-btn v2t-gm-disabled',
                    disabled: true,
                    title,
                },
                this.createSvgIcon(icon, 18)
            );
        },

        parseTopicRow(cell) {
            const titleLink = cell.querySelector(':scope > table .item_title a[href^="/t/"]');
            if (!titleLink) return null;

            const href = titleLink.getAttribute('href') || '';
            const idMatch = href.match(/\/t\/(\d+)/);
            const topicId = idMatch ? idMatch[1] : '';
            const title = titleLink.textContent.trim();

            const nodeEl = cell.querySelector('a.node[href^="/go/"]');
            const node = nodeEl
                ? {
                      label: nodeEl.textContent.trim(),
                      href: nodeEl.getAttribute('href') || '',
                  }
                : null;

            const metaContainer = cell.querySelector('.topic_info, .small.fade');
            const memberLinks = metaContainer
                ? Array.from(metaContainer.querySelectorAll('strong a[href^="/member/"]'))
                : [];
            let author = memberLinks[0]?.textContent?.trim() || '';
            if (!author) {
                const avatarMember = cell.querySelector('td:first-child a[href^="/member/"]');
                author =
                    avatarMember?.getAttribute('href')?.match(/^\/member\/([^/?#]+)/)?.[1] || '';
            }

            const lastReplier =
                memberLinks.length >= 2 ? memberLinks[1].textContent.trim() : '';

            let timeText = '';
            const titleSpan = metaContainer?.querySelector('span[title]');
            if (titleSpan) {
                timeText = titleSpan.textContent.trim();
            } else if (metaContainer) {
                const parts = metaContainer.textContent
                    .split('•')
                    .map((s) => s.trim())
                    .filter(Boolean);
                timeText =
                    parts.find((p) =>
                        /(前|ago|刚刚|just now|\d{4}-\d{2}-\d{2})/i.test(p)
                    ) || '';
            }

            const replyEl = cell.querySelector('a.count_livid, a.count_orange');
            const replyCount = replyEl ? replyEl.textContent.trim() : '';

            return {
                topicId,
                href,
                title,
                node,
                author: author || '匿名',
                lastReplier,
                timeText,
                replyCount,
            };
        },

        syncToolbarSelectionState() {
            const rows = Array.from(document.querySelectorAll('#Main .v2t-gm-mail-row'));
            const selectedCount = rows.filter((r) =>
                r.classList.contains('v2t-gm-selected')
            ).length;
            const allSelected = rows.length > 0 && selectedCount === rows.length;

            if (this.toolbarSelectBtn) {
                this.toolbarSelectBtn.replaceChildren(
                    this.createSvgIcon(allSelected ? 'checkboxChecked' : 'checkboxEmpty', 18)
                );
                this.toolbarSelectBtn.classList.toggle('v2t-gm-btn-checked', allSelected);
            }
            if (this.toolbarMarkReadBtn) {
                this.toolbarMarkReadBtn.hidden = selectedCount === 0;
            }
        },

        enhanceTopicRow(cell, readSet, starSet) {
            if (!cell || cell.classList.contains('v2t-gm-row-enhanced')) return false;
            const info = this.parseTopicRow(cell);
            if (!info) return false;

            const isRead = info.topicId ? readSet.has(info.topicId) : false;
            const isStarred = info.topicId ? starSet.has(info.topicId) : false;

            let rowEl = null;

            const checkBtn = this.el(
                'button',
                {
                    type: 'button',
                    className: 'v2t-gm-row-btn v2t-gm-check-btn',
                    title: '选择',
                    onClick: (e) => {
                        e.stopPropagation();
                        const selected = rowEl.classList.toggle('v2t-gm-selected');
                        checkBtn.replaceChildren(
                            this.createSvgIcon(
                                selected ? 'checkboxChecked' : 'checkboxEmpty',
                                18
                            )
                        );
                        checkBtn.classList.toggle('v2t-gm-btn-checked', selected);
                        this.syncToolbarSelectionState();
                    },
                },
                this.createSvgIcon('checkboxEmpty', 18)
            );

            const starBtn = this.el(
                'button',
                {
                    type: 'button',
                    className: `v2t-gm-row-btn v2t-gm-star-btn${isStarred ? ' v2t-gm-starred' : ''}`,
                    title: isStarred ? '取消星标' : '加星标',
                    onClick: (e) => {
                        e.stopPropagation();
                        if (!info.topicId) return;
                        const nextStar = this.toggleLruItem(
                            this.STARRED_TOPICS_KEY,
                            info.topicId
                        );
                        starBtn.classList.toggle('v2t-gm-starred', nextStar);
                        starBtn.title = nextStar ? '取消星标' : '加星标';
                        starBtn.replaceChildren(
                            this.createSvgIcon(nextStar ? 'starFilled' : 'starOutline', 18)
                        );
                    },
                },
                this.createSvgIcon(isStarred ? 'starFilled' : 'starOutline', 18)
            );

            const markRead = () => {
                if (info.topicId) {
                    this.addLruItem(this.READ_TOPICS_KEY, info.topicId);
                    readSet.add(info.topicId);
                }
                rowEl.classList.add('v2t-gm-read');
            };

            const senderCol = this.el(
                'div',
                { className: 'v2t-gm-sender-col' },
                this.el('span', { className: 'v2t-gm-sender' }, info.author),
                info.replyCount
                    ? this.el('span', { className: 'v2t-gm-reply-badge' }, info.replyCount)
                    : null
            );

            const labelEl = info.node
                ? this.el(
                      'a',
                      {
                          className: 'v2t-gm-label',
                          href: info.node.href,
                          onClick: (e) => e.stopPropagation(),
                      },
                      info.node.label
                  )
                : null;

            const subjectLink = this.el(
                'a',
                {
                    className: 'v2t-gm-subject',
                    href: info.href,
                    onClick: () => markRead(),
                    onAuxclick: (e) => {
                        if (e.button === 1) markRead();
                    },
                },
                info.title
            );

            const snippetEl = info.lastReplier
                ? this.el(
                      'span',
                      { className: 'v2t-gm-snippet' },
                      ` — 最后回复 ${info.lastReplier}`
                  )
                : null;

            const subjectCol = this.el(
                'div',
                { className: 'v2t-gm-subject-col' },
                labelEl,
                subjectLink,
                snippetEl
            );

            const timeEl = this.el('span', { className: 'v2t-gm-time' }, info.timeText);

            rowEl = this.el(
                'div',
                {
                    className: `v2t-gm-mail-row${isRead ? ' v2t-gm-read' : ''}`,
                    dataset: info.topicId ? { topicId: info.topicId } : null,
                    onClick: (e) => {
                        if (e.target.closest('a, button')) return;
                        if (window.getSelection()?.toString()) return;
                        markRead();
                        if (e.ctrlKey || e.metaKey || e.shiftKey) {
                            window.open(info.href, '_blank', 'noopener');
                        } else {
                            location.assign(info.href);
                        }
                    },
                    onAuxclick: (e) => {
                        if (e.button === 1 && !e.target.closest('a, button')) {
                            e.preventDefault();
                            markRead();
                            window.open(info.href, '_blank', 'noopener');
                        }
                    },
                },
                checkBtn,
                starBtn,
                senderCol,
                subjectCol,
                timeEl
            );

            cell.classList.add('v2t-gm-row-enhanced');
            cell.appendChild(rowEl);
            return true;
        },

        enhanceTopicList(mainEl, ctx) {
            const topicCells = Array.from(mainEl.querySelectorAll('.cell')).filter(
                (c) =>
                    !c.closest('#TopicsHot') &&
                    c.querySelector(':scope > table .item_title a[href^="/t/"]')
            );
            if (topicCells.length === 0) return;

            const primaryBox =
                document.getElementById('TopicsNode')?.closest('.box') ||
                topicCells[0].closest('.box');

            const readSet = this.getLruSet(this.READ_TOPICS_KEY);
            const starSet = this.getLruSet(this.STARRED_TOPICS_KEY);

            if (primaryBox && !primaryBox.querySelector('.v2t-gm-toolbar')) {
                const selectAllBtn = this.el(
                    'button',
                    {
                        type: 'button',
                        className: 'v2t-gm-icon-btn',
                        title: '全选',
                        onClick: () => {
                            const rows = Array.from(
                                mainEl.querySelectorAll('.v2t-gm-mail-row')
                            );
                            const allSelected =
                                rows.length > 0 &&
                                rows.every((r) => r.classList.contains('v2t-gm-selected'));
                            const targetState = !allSelected;
                            for (const row of rows) {
                                row.classList.toggle('v2t-gm-selected', targetState);
                                const cb = row.querySelector('.v2t-gm-check-btn');
                                if (cb) {
                                    cb.replaceChildren(
                                        this.createSvgIcon(
                                            targetState ? 'checkboxChecked' : 'checkboxEmpty',
                                            18
                                        )
                                    );
                                    cb.classList.toggle('v2t-gm-btn-checked', targetState);
                                }
                            }
                            this.syncToolbarSelectionState();
                        },
                    },
                    this.createSvgIcon('checkboxEmpty', 18)
                );
                this.toolbarSelectBtn = selectAllBtn;

                const refreshBtn = this.el(
                    'button',
                    {
                        type: 'button',
                        className: 'v2t-gm-icon-btn',
                        title: '刷新',
                        onClick: () => location.reload(),
                    },
                    this.createSvgIcon('refresh', 18)
                );

                const markReadBtn = this.el(
                    'button',
                    {
                        type: 'button',
                        className: 'v2t-gm-icon-btn',
                        title: '标为已读',
                        hidden: true,
                        onClick: () => {
                            const rows = Array.from(
                                mainEl.querySelectorAll('.v2t-gm-mail-row.v2t-gm-selected')
                            );
                            for (const row of rows) {
                                const tid = row.dataset.topicId;
                                if (tid) this.addLruItem(this.READ_TOPICS_KEY, tid);
                                row.classList.add('v2t-gm-read');
                                row.classList.remove('v2t-gm-selected');
                                const cb = row.querySelector('.v2t-gm-check-btn');
                                if (cb) {
                                    cb.replaceChildren(this.createSvgIcon('checkboxEmpty', 18));
                                    cb.classList.remove('v2t-gm-btn-checked');
                                }
                            }
                            this.syncToolbarSelectionState();
                        },
                    },
                    this.createSvgIcon('markRead', 18)
                );
                this.toolbarMarkReadBtn = markReadBtn;

                const leftExtras = [];
                if (ctx.nodeInfo) {
                    leftExtras.push(
                        this.el('span', { className: 'v2t-gm-toolbar-badge' }, ctx.nodeInfo.name),
                        this.el(
                            'a',
                            {
                                className: 'v2t-gm-toolbar-chip v2t-gm-toolbar-chip-primary',
                                href: ctx.nodeInfo.newTopicHref,
                            },
                            '写邮件'
                        )
                    );
                }

                const pageInfo = this.extractPaginationInfo(mainEl);
                const toolbar = this.el(
                    'div',
                    { className: 'v2t-gm-toolbar' },
                    this.el(
                        'div',
                        { className: 'v2t-gm-toolbar-left' },
                        selectAllBtn,
                        refreshBtn,
                        markReadBtn,
                        ...leftExtras
                    ),
                    this.el(
                        'div',
                        { className: 'v2t-gm-toolbar-right' },
                        pageInfo.label
                            ? this.el('span', { className: 'v2t-gm-page-info' }, pageInfo.label)
                            : null,
                        this.makeToolbarNavButton('chevronLeft', pageInfo.prevHref, '上一页'),
                        this.makeToolbarNavButton('chevronRight', pageInfo.nextHref, '下一页')
                    )
                );

                primaryBox.prepend(toolbar);
            }

            for (const cell of topicCells) {
                this.enhanceTopicRow(cell, readSet, starSet);
            }
        },

        enhanceTopicDetail(mainEl) {
            const match = location.pathname.match(/^\/t\/(\d+)/);
            if (!match) return false;
            const topicId = match[1];
            document.documentElement.classList.add(this.TOPIC_PAGE_CLASS);
            this.addLruItem(this.READ_TOPICS_KEY, topicId);

            const topicBox =
                mainEl.querySelector('.header h1')?.closest('.box') ||
                mainEl.querySelector('.box:not([data-v2ex-tweaks-hidden])');
            if (!topicBox) return true;

            topicBox.classList.add('v2t-gm-topic-box');
            if (topicBox.querySelector('.v2t-gm-toolbar')) return true;

            const backLink = topicBox.querySelector('.header a[href^="/go/"]');
            const fallbackHref = backLink?.getAttribute('href') || '/';

            const backBtn = this.el(
                'button',
                {
                    type: 'button',
                    className: 'v2t-gm-icon-btn',
                    title: '返回列表',
                    onClick: () => {
                        let canGoBack = false;
                        try {
                            if (document.referrer) {
                                const refUrl = new URL(document.referrer);
                                canGoBack =
                                    refUrl.origin === location.origin &&
                                    document.referrer !== location.href;
                            }
                        } catch {
                            canGoBack = false;
                        }
                        if (canGoBack) {
                            history.back();
                        } else {
                            location.assign(fallbackHref);
                        }
                    },
                },
                this.createSvgIcon('back', 18)
            );

            const replyBox = document.getElementById('reply-box');
            const replyJumpBtn = replyBox
                ? this.el(
                      'button',
                      {
                          type: 'button',
                          className: 'v2t-gm-toolbar-chip',
                          title: '跳转到回复框',
                          onClick: () => {
                              replyBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              document.getElementById('reply_content')?.focus();
                          },
                      },
                      this.createSvgIcon('reply', 16),
                      '回复'
                  )
                : null;

            const repliesBox =
                document.querySelector('#topic-replies .box, #Main .box.reply-threads') ||
                mainEl.querySelector('.cell[id^="r_"]')?.closest('.box');
            const pageInfo = this.extractPaginationInfo(repliesBox || mainEl);
            const replyCountEl = repliesBox?.querySelector('.cell .gray');
            const replyMatch = replyCountEl?.textContent?.match(/(\d+)\s*(?:条回复|repl(?:y|ies))/i);
            const replySummary = replyMatch
                ? `${replyMatch[1]} 封回信`
                : pageInfo.label || '';

            const toolbar = this.el(
                'div',
                { className: 'v2t-gm-toolbar' },
                this.el('div', { className: 'v2t-gm-toolbar-left' }, backBtn, replyJumpBtn),
                this.el(
                    'div',
                    { className: 'v2t-gm-toolbar-right' },
                    replySummary
                        ? this.el('span', { className: 'v2t-gm-page-info' }, replySummary)
                        : null,
                    pageInfo.prevHref || pageInfo.nextHref
                        ? this.makeToolbarNavButton('chevronLeft', pageInfo.prevHref, '上一页')
                        : null,
                    pageInfo.prevHref || pageInfo.nextHref
                        ? this.makeToolbarNavButton('chevronRight', pageInfo.nextHref, '下一页')
                        : null
                )
            );

            topicBox.prepend(toolbar);
            return true;
        },

        enhanceMainContent(ctx) {
            const mainEl = document.getElementById('Main');
            if (!mainEl) return;

            if (!this.enhanceTopicDetail(mainEl)) {
                this.enhanceTopicList(mainEl, ctx);
            }
        },

        observeMutations() {
            if (typeof MutationObserver !== 'function') return;

            const mainEl = document.getElementById('Main');
            if (mainEl && !this.observer) {
                this.observer = new MutationObserver((mutations) => {
                    if (!this.active) return;
                    const readSet = this.getLruSet(this.READ_TOPICS_KEY);
                    const starSet = this.getLruSet(this.STARRED_TOPICS_KEY);
                    let touched = false;

                    for (const mutation of mutations) {
                        for (const added of mutation.addedNodes) {
                            if (added.nodeType !== 1) continue;
                            if (
                                added.classList.contains('v2t-gm-mail-row') ||
                                added.classList.contains('v2t-gm-toolbar') ||
                                added.closest?.('.v2t-gm-mail-row, .v2t-gm-toolbar')
                            ) {
                                continue;
                            }
                            const candidates = added.matches?.('.cell')
                                ? [added]
                                : Array.from(added.querySelectorAll?.('.cell') || []);
                            for (const cell of candidates) {
                                if (
                                    !cell.closest('#TopicsHot') &&
                                    !cell.classList.contains('v2t-gm-row-enhanced') &&
                                    this.enhanceTopicRow(cell, readSet, starSet)
                                ) {
                                    touched = true;
                                }
                            }
                        }
                    }

                    if (touched) {
                        this.syncToolbarSelectionState();
                    }
                });
                this.observer.observe(mainEl, { childList: true, subtree: true });
            }

            const wrapperEl = document.getElementById('Wrapper');
            if (wrapperEl && !this.nightObserver) {
                this.nightObserver = new MutationObserver(() => {
                    if (this.active) this.syncDarkClass();
                });
                this.nightObserver.observe(wrapperEl, {
                    attributes: true,
                    attributeFilter: ['class'],
                });
            }
        },

        buildCss() {
            return `
html.${this.ACTIVE_CLASS} {
    --v2t-gm-header-h: 64px;
    --v2t-gm-sidebar-w: 256px;
    --v2t-gm-rail-w: 56px;
    --v2t-gm-bg: #f6f8fc;
    --v2t-gm-surface: #ffffff;
    --v2t-gm-surface-read: #f2f6fc;
    --v2t-gm-search-bg: #eaf1fb;
    --v2t-gm-compose-bg: #c2e7ff;
    --v2t-gm-compose-fg: #001d35;
    --v2t-gm-nav-hover-bg: rgba(32, 33, 36, 0.06);
    --v2t-gm-nav-active-bg: #d3e3fd;
    --v2t-gm-nav-active-fg: #001d35;
    --v2t-gm-row-hover: #f5f7fb;
    --v2t-gm-row-selected: #c2dbff;
    --v2t-gm-text: #1f1f1f;
    --v2t-gm-text-secondary: #444746;
    --v2t-gm-text-muted: #5f6368;
    --v2t-gm-border: #eceff1;
    --v2t-gm-border-strong: #dadce0;
    --v2t-gm-accent: #0b57d0;
    --v2t-gm-link: #1a73e8;
    --v2t-gm-label-bg: #e8eaed;
    --v2t-gm-label-fg: #3c4043;
    --v2t-gm-btn-primary-bg: #0b57d0;
    --v2t-gm-btn-primary-fg: #ffffff;
    --v2t-gm-tonal-btn-bg: #d3e3fd;
    --v2t-gm-tonal-btn-fg: #001d35;
    --v2t-gm-tonal-btn-hover: #c2d9fc;
    --v2t-gm-danger: #d93025;
    --v2t-gm-danger-hover-bg: rgba(217, 48, 37, 0.08);
    --v2t-gm-code-bg: #f1f3f4;
    --v2t-gm-shadow: 0 2px 10px rgba(0, 0, 0, 0.14);
    --box-background-color: var(--v2t-gm-surface);
    --box-background-alt-color: var(--v2t-gm-surface-read);
    --box-background-hover-color: var(--v2t-gm-row-hover);
    --box-foreground-color: var(--v2t-gm-text);
    --box-border-color: var(--v2t-gm-border);
    --box-border-radius: 8px;
    --color-graphite: var(--v2t-gm-text);
    --color-gray: var(--v2t-gm-text-muted);
    --color-fade: #bdc1c6;
    --link-color: var(--v2t-gm-text-secondary);
    --link-hover-color: var(--v2t-gm-text);
    --color-blue: var(--v2t-gm-accent);
    --subtle-blue-background-color: rgba(11, 87, 208, 0.08);
    --reply-posted-background-color: rgba(11, 87, 208, 0.14);
    --menu-shadow-color: rgba(0, 0, 0, 0.16);
}
html.${this.ACTIVE_CLASS}.${this.DARK_CLASS} {
    --v2t-gm-bg: #111111;
    --v2t-gm-surface: #1f2023;
    --v2t-gm-surface-read: #151618;
    --v2t-gm-search-bg: #2c2c2c;
    --v2t-gm-compose-bg: #c2e7ff;
    --v2t-gm-compose-fg: #001d35;
    --v2t-gm-nav-hover-bg: rgba(255, 255, 255, 0.08);
    --v2t-gm-nav-active-bg: #303134;
    --v2t-gm-nav-active-fg: #ffffff;
    --v2t-gm-row-hover: #28292d;
    --v2t-gm-row-selected: #004a77;
    --v2t-gm-text: #e3e3e3;
    --v2t-gm-text-secondary: #c4c7c5;
    --v2t-gm-text-muted: #9aa0a6;
    --v2t-gm-border: #2c2c2c;
    --v2t-gm-border-strong: #444746;
    --v2t-gm-accent: #8ab4f8;
    --v2t-gm-link: #8ab4f8;
    --v2t-gm-label-bg: #303134;
    --v2t-gm-label-fg: #e3e3e3;
    --v2t-gm-btn-primary-bg: #8ab4f8;
    --v2t-gm-btn-primary-fg: #001d35;
    --v2t-gm-tonal-btn-bg: rgba(138, 180, 248, 0.18);
    --v2t-gm-tonal-btn-fg: #d2e3fc;
    --v2t-gm-tonal-btn-hover: rgba(138, 180, 248, 0.28);
    --v2t-gm-danger: #f28b82;
    --v2t-gm-danger-hover-bg: rgba(242, 139, 130, 0.14);
    --v2t-gm-code-bg: #242528;
    --v2t-gm-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    --box-background-color: var(--v2t-gm-surface);
    --box-background-alt-color: var(--v2t-gm-surface-read);
    --box-background-hover-color: var(--v2t-gm-row-hover);
    --box-foreground-color: var(--v2t-gm-text);
    --box-border-color: var(--v2t-gm-border);
    --color-graphite: var(--v2t-gm-text);
    --color-gray: var(--v2t-gm-text-muted);
    --color-fade: #5f6368;
    --link-color: var(--v2t-gm-text-secondary);
    --link-hover-color: var(--v2t-gm-text);
    --color-blue: var(--v2t-gm-accent);
    --subtle-blue-background-color: rgba(138, 180, 248, 0.14);
    --reply-posted-background-color: rgba(138, 180, 248, 0.22);
    --menu-shadow-color: rgba(0, 0, 0, 0.45);
}
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} {
    --v2t-gm-sidebar-w: 72px;
}
@media (max-width: 900px) {
    html.${this.ACTIVE_CLASS} {
        --v2t-gm-sidebar-w: 72px;
        --v2t-gm-rail-w: 0px;
    }
    html.${this.ACTIVE_CLASS} #v2t-gmail-right-rail {
        display: none !important;
    }
    html.${this.ACTIVE_CLASS} .v2t-gm-header-left {
        width: auto;
        min-width: 0;
        padding-right: 12px;
    }
    html.${this.ACTIVE_CLASS} .v2t-gm-sender-col {
        width: 120px;
    }
}

html.${this.ACTIVE_CLASS},
html.${this.ACTIVE_CLASS} body {
    background: var(--v2t-gm-bg) !important;
    background-image: none !important;
    color: var(--v2t-gm-text) !important;
    min-width: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    font-family: "Google Sans", Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif !important;
}

/* 隐藏 V2EX 原生外框（保留 DOM 结构以兼容原生及脚本逻辑） */
html.${this.ACTIVE_CLASS} #Top,
html.${this.ACTIVE_CLASS} #Rightbar,
html.${this.ACTIVE_CLASS} #Bottom,
html.${this.ACTIVE_CLASS} #Leftbar,
html.${this.ACTIVE_CLASS} #Main #Tabs {
    display: none !important;
}

/* 主内容区布局 */
html.${this.ACTIVE_CLASS} #Wrapper {
    background: transparent !important;
    background-image: none !important;
    min-width: 0 !important;
    width: 100% !important;
    min-height: 100vh !important;
    padding: var(--v2t-gm-header-h) var(--v2t-gm-rail-w) 16px var(--v2t-gm-sidebar-w) !important;
    box-sizing: border-box !important;
}
html.${this.ACTIVE_CLASS} #Wrapper > .content {
    width: 100% !important;
    max-width: none !important;
    min-width: 0 !important;
    margin: 0 !important;
    padding: 0 8px 0 0 !important;
    box-sizing: border-box !important;
}
@media (max-width: 900px) {
    html.${this.ACTIVE_CLASS} #Wrapper > .content {
        padding-right: 12px !important;
    }
}
html.${this.ACTIVE_CLASS} #Main {
    width: 100% !important;
    max-width: none !important;
    margin: 0 !important;
    float: none !important;
}
html.${this.ACTIVE_CLASS} #Main > .sep20 {
    height: 12px !important;
    background: transparent !important;
}
html.${this.ACTIVE_CLASS} #Main > .sep20:first-child,
html.${this.ACTIVE_CLASS} #Main > .sep20:last-child {
    height: 0 !important;
}

/* Header */
#v2t-gmail-header {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: var(--v2t-gm-header-h);
    background: var(--v2t-gm-bg);
    display: flex;
    align-items: center;
    padding: 8px 16px 8px 12px;
    box-sizing: border-box;
    z-index: 1000;
    gap: 8px;
}
.v2t-gm-header-left {
    width: calc(var(--v2t-gm-sidebar-w) - 12px);
    min-width: 180px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 8px;
}
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-header-left {
    width: auto;
    min-width: 0;
    padding-right: 16px;
}
.v2t-gm-brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    text-decoration: none !important;
    color: var(--v2t-gm-text-secondary) !important;
    padding: 4px 6px;
    border-radius: 8px;
}
.v2t-gm-brand-text {
    font-size: 21px;
    font-weight: 400;
    letter-spacing: -0.2px;
    line-height: 1;
}
.v2t-gm-header-center {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
}
.v2t-gm-search-box {
    width: 100%;
    max-width: 720px;
    height: 46px;
    border-radius: 24px;
    background: var(--v2t-gm-search-bg);
    display: flex;
    align-items: center;
    padding: 0 8px;
    gap: 4px;
    box-sizing: border-box;
    transition: background-color 0.15s ease, box-shadow 0.15s ease;
}
.v2t-gm-search-box:focus-within {
    background: var(--v2t-gm-surface);
    box-shadow: 0 1px 4px rgba(60, 64, 67, 0.28);
}
#v2t-gmail-search-input {
    flex: 1;
    min-width: 0;
    border: none !important;
    outline: none !important;
    background: transparent !important;
    color: var(--v2t-gm-text) !important;
    font-size: 15px !important;
    line-height: 1.4;
    padding: 0 4px !important;
}
#v2t-gmail-search-input::placeholder {
    color: var(--v2t-gm-text-muted);
}
#v2t-gmail-search-input::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
}
.v2t-gm-header-right {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    flex-shrink: 0;
}
.v2t-gm-icon-btn {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: var(--v2t-gm-text-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    text-decoration: none !important;
    position: relative;
    transition: background-color 0.12s ease;
    flex-shrink: 0;
}
.v2t-gm-icon-btn:hover:not(:disabled) {
    background: var(--v2t-gm-nav-hover-bg);
    color: var(--v2t-gm-text);
}
.v2t-gm-icon-btn.v2t-gm-disabled,
.v2t-gm-icon-btn:disabled {
    opacity: 0.35;
    cursor: default;
}
.v2t-gm-notif-badge {
    position: absolute;
    top: 3px;
    right: 2px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: #d93025;
    color: #ffffff;
    font-size: 10px;
    font-weight: 600;
    line-height: 16px;
    text-align: center;
    box-sizing: border-box;
}
.v2t-gm-avatar-btn {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    border: none;
    background: transparent;
    padding: 3px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}
.v2t-gm-avatar-btn:hover {
    background: var(--v2t-gm-nav-hover-bg);
}
.v2t-gm-avatar-img {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
    display: block;
}
.v2t-gm-avatar-fallback {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #1a73e8;
    color: #ffffff;
    font-size: 14px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}
.v2t-gm-signin-pill {
    height: 34px;
    padding: 0 16px;
    border-radius: 17px;
    background: var(--v2t-gm-btn-primary-bg);
    color: var(--v2t-gm-btn-primary-fg) !important;
    font-size: 13px;
    font-weight: 500;
    text-decoration: none !important;
    display: inline-flex;
    align-items: center;
}

/* 左侧边栏 */
#v2t-gmail-sidebar {
    position: fixed;
    top: var(--v2t-gm-header-h);
    left: 0;
    bottom: 0;
    width: var(--v2t-gm-sidebar-w);
    background: var(--v2t-gm-bg);
    padding: 8px 12px 16px 12px;
    box-sizing: border-box;
    overflow-y: auto;
    overflow-x: hidden;
    z-index: 990;
    display: flex;
    flex-direction: column;
    gap: 12px;
}
.v2t-gm-compose-btn {
    height: 56px;
    padding: 0 22px 0 16px;
    border-radius: 16px;
    background: var(--v2t-gm-compose-bg);
    color: var(--v2t-gm-compose-fg) !important;
    display: inline-flex;
    align-items: center;
    gap: 12px;
    width: fit-content;
    font-size: 14px;
    font-weight: 500;
    text-decoration: none !important;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
    transition: box-shadow 0.15s ease, filter 0.15s ease;
    box-sizing: border-box;
    flex-shrink: 0;
}
.v2t-gm-compose-btn:hover {
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.2);
    filter: brightness(0.97);
}
.v2t-gm-nav-group {
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.v2t-gm-nav-item {
    height: 32px;
    padding: 0 12px 0 16px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    gap: 14px;
    color: var(--v2t-gm-text-secondary) !important;
    font-size: 14px;
    text-decoration: none !important;
    transition: background-color 0.12s ease;
    box-sizing: border-box;
}
.v2t-gm-nav-item:hover {
    background: var(--v2t-gm-nav-hover-bg);
}
.v2t-gm-nav-item.v2t-gm-nav-active {
    background: var(--v2t-gm-nav-active-bg);
    color: var(--v2t-gm-nav-active-fg) !important;
    font-weight: 600;
}
.v2t-gm-nav-icon {
    flex-shrink: 0;
}
.v2t-gm-nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
}
.v2t-gm-nav-badge {
    font-size: 12px;
    font-weight: 600;
    margin-left: auto;
    flex-shrink: 0;
}
.v2t-gm-nav-section {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
    border-top: 1px solid var(--v2t-gm-border);
}
.v2t-gm-section-title {
    font-size: 13px;
    font-weight: 500;
    color: var(--v2t-gm-text-secondary);
    padding: 4px 16px;
}

/* 侧栏收起态 */
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} #v2t-gmail-sidebar {
    padding: 8px 8px 16px 8px;
    align-items: center;
}
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-compose-btn {
    width: 56px;
    padding: 0;
    justify-content: center;
}
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-compose-text,
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-nav-label,
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-nav-badge,
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-section-title {
    display: none;
}
html.${this.ACTIVE_CLASS}.${this.COLLAPSED_CLASS} .v2t-gm-nav-item {
    width: 44px;
    height: 36px;
    padding: 0;
    justify-content: center;
    border-radius: 18px;
}
@media (max-width: 900px) {
    html.${this.ACTIVE_CLASS} #v2t-gmail-sidebar {
        padding: 8px 8px 16px 8px;
        align-items: center;
    }
    html.${this.ACTIVE_CLASS} .v2t-gm-compose-btn {
        width: 56px;
        padding: 0;
        justify-content: center;
    }
    html.${this.ACTIVE_CLASS} .v2t-gm-compose-text,
    html.${this.ACTIVE_CLASS} .v2t-gm-nav-label,
    html.${this.ACTIVE_CLASS} .v2t-gm-nav-badge,
    html.${this.ACTIVE_CLASS} .v2t-gm-section-title {
        display: none;
    }
    html.${this.ACTIVE_CLASS} .v2t-gm-nav-item {
        width: 44px;
        height: 36px;
        padding: 0;
        justify-content: center;
        border-radius: 18px;
    }
}

/* 右侧工具轨 */
#v2t-gmail-right-rail {
    position: fixed;
    top: var(--v2t-gm-header-h);
    right: 0;
    bottom: 0;
    width: var(--v2t-gm-rail-w);
    background: var(--v2t-gm-bg);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: 10px;
    gap: 10px;
    z-index: 990;
}

/* 账号弹层 & 热议抽屉 */
.v2t-gm-popover {
    position: fixed;
    top: 58px;
    right: 18px;
    width: 260px;
    background: var(--v2t-gm-surface);
    color: var(--v2t-gm-text);
    border: 1px solid var(--v2t-gm-border-strong);
    border-radius: 16px;
    box-shadow: var(--v2t-gm-shadow);
    z-index: 1100;
    padding: 8px 0;
}
.v2t-gm-popover[hidden],
.v2t-gm-drawer[hidden] {
    display: none !important;
}
.v2t-gm-popover-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
}
.v2t-gm-popover-avatar {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
}
.v2t-gm-popover-user {
    min-width: 0;
}
.v2t-gm-popover-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--v2t-gm-text);
}
.v2t-gm-popover-sub {
    font-size: 12px;
    color: var(--v2t-gm-text-muted);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.v2t-gm-popover-divider {
    height: 1px;
    background: var(--v2t-gm-border);
    margin: 6px 0;
}
.v2t-gm-popover-list {
    display: flex;
    flex-direction: column;
}
.v2t-gm-popover-item {
    display: block;
    width: 100%;
    text-align: left;
    padding: 9px 16px;
    font-size: 13px;
    color: var(--v2t-gm-text) !important;
    text-decoration: none !important;
    background: transparent;
    border: none;
    cursor: pointer;
    box-sizing: border-box;
}
.v2t-gm-popover-item:hover {
    background: var(--v2t-gm-nav-hover-bg);
}
.v2t-gm-popover-danger {
    color: #d93025 !important;
}
html.${this.ACTIVE_CLASS}.${this.DARK_CLASS} .v2t-gm-popover-danger {
    color: #f28b82 !important;
}

.v2t-gm-drawer {
    position: fixed;
    top: calc(var(--v2t-gm-header-h) + 4px);
    right: calc(var(--v2t-gm-rail-w) + 6px);
    bottom: 16px;
    width: 300px;
    background: var(--v2t-gm-surface);
    color: var(--v2t-gm-text);
    border: 1px solid var(--v2t-gm-border-strong);
    border-radius: 16px;
    box-shadow: var(--v2t-gm-shadow);
    z-index: 1050;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}
.v2t-gm-drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px 10px 18px;
    border-bottom: 1px solid var(--v2t-gm-border);
}
.v2t-gm-drawer-heading {
    font-size: 14px;
    font-weight: 600;
}
.v2t-gm-drawer-list {
    overflow-y: auto;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.v2t-gm-drawer-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 10px;
    color: var(--v2t-gm-text) !important;
    text-decoration: none !important;
    font-size: 13px;
    line-height: 1.45;
}
.v2t-gm-drawer-item:hover {
    background: var(--v2t-gm-nav-hover-bg);
}
.v2t-gm-drawer-rank {
    min-width: 18px;
    color: var(--v2t-gm-text-muted);
    font-weight: 600;
    font-size: 12px;
}
.v2t-gm-drawer-title {
    flex: 1;
}

/* 卡片容器与顶部粘性工具栏 */
html.${this.ACTIVE_CLASS} #Main .box {
    background: var(--v2t-gm-surface) !important;
    color: var(--v2t-gm-text) !important;
    border: 1px solid var(--v2t-gm-border) !important;
    border-radius: 16px !important;
    box-shadow: none !important;
}
html.${this.ACTIVE_CLASS} #Main .box > .v2t-gm-toolbar:first-child,
html.${this.ACTIVE_CLASS} #Main .box > .cell:first-child,
html.${this.ACTIVE_CLASS} #Main .box > .header:first-child,
html.${this.ACTIVE_CLASS} #Main .box > .node-header:first-child {
    border-top-left-radius: 16px !important;
    border-top-right-radius: 16px !important;
}
html.${this.ACTIVE_CLASS} #Main .box > .cell:last-child,
html.${this.ACTIVE_CLASS} #Main .box > .inner:last-child {
    border-bottom-left-radius: 16px !important;
    border-bottom-right-radius: 16px !important;
}
html.${this.ACTIVE_CLASS} #Main .cell {
    box-sizing: border-box;
    border-bottom-color: var(--v2t-gm-border);
    color: var(--v2t-gm-text);
}
html.${this.ACTIVE_CLASS} #Main .cell:not(:target):not(.reply-posted) {
    background-color: transparent;
}
html.${this.ACTIVE_CLASS} #Main .header,
html.${this.ACTIVE_CLASS} #Main .inner {
    background: transparent !important;
    border-bottom-color: var(--v2t-gm-border) !important;
    color: var(--v2t-gm-text) !important;
}
html.${this.ACTIVE_CLASS} #Main .box > .inner {
    padding: 12px 20px !important;
}
html.${this.ACTIVE_CLASS} #Main .node-header {
    background: var(--v2t-gm-surface-read) !important;
    color: var(--v2t-gm-text) !important;
    border-bottom: 1px solid var(--v2t-gm-border) !important;
    padding: 16px 20px !important;
}
html.${this.ACTIVE_CLASS} #Main .node-header a {
    color: var(--v2t-gm-link) !important;
}
html.${this.ACTIVE_CLASS} #Main #SecondaryTabs {
    background: var(--v2t-gm-surface) !important;
    border-bottom: 1px solid var(--v2t-gm-border) !important;
    padding: 8px 16px !important;
    display: flex !important;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    font-size: 0 !important;
}
html.${this.ACTIVE_CLASS} #Main #SecondaryTabs > a {
    display: inline-flex;
    align-items: center;
    height: 28px;
    padding: 0 10px !important;
    border-radius: 14px;
    font-size: 13px !important;
    line-height: 1;
    color: var(--v2t-gm-text-secondary) !important;
    text-decoration: none !important;
    margin: 0 !important;
    box-sizing: border-box;
}
html.${this.ACTIVE_CLASS} #Main #SecondaryTabs > a:hover {
    background: var(--v2t-gm-search-bg) !important;
    color: var(--v2t-gm-text) !important;
}
html.${this.ACTIVE_CLASS} #Main #SecondaryTabs > .fr {
    float: none !important;
    order: 99;
    margin-left: auto;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    font-size: 0 !important;
}
html.${this.ACTIVE_CLASS} #Main #SecondaryTabs > .fr a {
    display: inline-flex;
    align-items: center;
    height: 28px;
    padding: 0 12px !important;
    border-radius: 14px;
    border: 1px solid var(--v2t-gm-border-strong) !important;
    background: var(--v2t-gm-surface) !important;
    color: var(--v2t-gm-accent) !important;
    font-size: 12px !important;
    font-weight: 500 !important;
    line-height: 1;
    text-decoration: none !important;
    margin: 0 !important;
    box-sizing: border-box;
    transition: background-color 0.12s ease, border-color 0.12s ease;
}
html.${this.ACTIVE_CLASS} #Main #SecondaryTabs > .fr a:hover {
    background: var(--v2t-gm-search-bg) !important;
    border-color: var(--v2t-gm-accent) !important;
    color: var(--v2t-gm-accent) !important;
}

.v2t-gm-toolbar {
    position: sticky;
    top: var(--v2t-gm-header-h);
    z-index: 20;
    height: 48px;
    padding: 0 16px 0 12px;
    background: var(--v2t-gm-surface);
    border-bottom: 1px solid var(--v2t-gm-border);
    border-radius: 16px 16px 0 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    box-sizing: border-box;
}
.v2t-gm-toolbar-left,
.v2t-gm-toolbar-right {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
}
.v2t-gm-toolbar-badge {
    font-size: 13px;
    font-weight: 600;
    color: var(--v2t-gm-text);
    margin-left: 6px;
}
.v2t-gm-toolbar-chip {
    height: 28px;
    padding: 0 12px;
    border-radius: 14px;
    border: 1px solid var(--v2t-gm-border-strong);
    background: transparent;
    color: var(--v2t-gm-text-secondary) !important;
    font-size: 12px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    text-decoration: none !important;
    margin-left: 4px;
}
.v2t-gm-toolbar-chip:hover {
    background: var(--v2t-gm-nav-hover-bg);
}
.v2t-gm-toolbar-chip-primary {
    border-color: transparent;
    background: var(--v2t-gm-compose-bg);
    color: var(--v2t-gm-compose-fg) !important;
}
.v2t-gm-page-info {
    font-size: 12px;
    color: var(--v2t-gm-text-muted);
    margin-right: 4px;
    white-space: nowrap;
}

/* 主题列表行 */
html.${this.ACTIVE_CLASS} #Main .cell.v2t-gm-row-enhanced {
    padding: 0 !important;
    border-bottom: 1px solid var(--v2t-gm-border) !important;
}
html.${this.ACTIVE_CLASS} #Main .cell.v2t-gm-row-enhanced > table {
    display: none !important;
}
.v2t-gm-mail-row {
    display: flex;
    align-items: center;
    height: 42px;
    padding: 0 16px 0 12px;
    gap: 4px;
    background: var(--v2t-gm-surface);
    color: var(--v2t-gm-text);
    font-size: 14px;
    cursor: pointer;
    box-sizing: border-box;
    transition: background-color 0.1s ease, box-shadow 0.1s ease;
}
.v2t-gm-mail-row.v2t-gm-read {
    background: var(--v2t-gm-surface-read);
}
.v2t-gm-mail-row:hover {
    background: var(--v2t-gm-row-hover);
    box-shadow: inset 1px 0 0 var(--v2t-gm-border-strong), inset -1px 0 0 var(--v2t-gm-border-strong), 0 1px 2px rgba(60, 64, 67, 0.24), 0 1px 3px 1px rgba(60, 64, 67, 0.12);
    position: relative;
    z-index: 2;
}
.v2t-gm-mail-row.v2t-gm-selected {
    background: var(--v2t-gm-row-selected) !important;
}
.v2t-gm-row-btn {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: var(--v2t-gm-text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    flex-shrink: 0;
    opacity: 0.72;
}
.v2t-gm-mail-row:hover .v2t-gm-row-btn,
.v2t-gm-row-btn.v2t-gm-starred,
.v2t-gm-row-btn.v2t-gm-btn-checked {
    opacity: 1;
}
.v2t-gm-row-btn:hover {
    background: var(--v2t-gm-nav-hover-bg);
}
.v2t-gm-star-btn.v2t-gm-starred {
    color: #f4b400;
}
.v2t-gm-btn-checked {
    color: var(--v2t-gm-accent) !important;
}
.v2t-gm-sender-col {
    width: 176px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 12px 0 4px;
    overflow: hidden;
    box-sizing: border-box;
}
.v2t-gm-sender {
    font-weight: 600;
    color: var(--v2t-gm-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.v2t-gm-mail-row.v2t-gm-read .v2t-gm-sender {
    font-weight: 400;
    color: var(--v2t-gm-text-secondary);
}
.v2t-gm-reply-badge {
    font-size: 12px;
    color: var(--v2t-gm-text-muted);
    font-weight: 400;
    flex-shrink: 0;
}
.v2t-gm-subject-col {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
}
.v2t-gm-label {
    background: var(--v2t-gm-label-bg);
    color: var(--v2t-gm-label-fg) !important;
    font-size: 11px;
    line-height: 18px;
    padding: 0 6px;
    border-radius: 4px;
    font-weight: 500;
    flex-shrink: 0;
    text-decoration: none !important;
}
.v2t-gm-subject {
    font-weight: 600;
    color: var(--v2t-gm-text) !important;
    text-decoration: none !important;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 0 1 auto;
    min-width: 0;
}
.v2t-gm-mail-row.v2t-gm-read .v2t-gm-subject {
    font-weight: 400;
    color: var(--v2t-gm-text-secondary) !important;
}
.v2t-gm-snippet {
    color: var(--v2t-gm-text-muted);
    font-weight: 400;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1 1 0;
    min-width: 0;
}
@media (max-width: 900px) {
    .v2t-gm-snippet {
        display: none;
    }
}
.v2t-gm-time {
    margin-left: auto;
    padding-left: 16px;
    flex-shrink: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--v2t-gm-text);
    white-space: nowrap;
}
.v2t-gm-mail-row.v2t-gm-read .v2t-gm-time {
    font-weight: 400;
    color: var(--v2t-gm-text-muted);
}

/* 主题详情页与 6 种官方楼中楼样式兼容 */
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .v2t-gm-topic-box > .header {
    padding: 20px 24px 16px 24px !important;
    border-bottom: 1px solid var(--v2t-gm-border) !important;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .box > .cell:not([data-depth]):not([data-reply-id]):not(.tight):not(.reply-tabs) {
    padding: 14px 24px;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .box:not(.reply-threads-d):not(.reply-threads-f) > .cell[data-reply-id],
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .box:not(.reply-threads-d):not(.reply-threads-f) > .cell[id^="r_"],
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .reply-threads-f:not(.reply-lines-on) > .cell[data-reply-id] {
    padding: 14px 24px;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-d {
    --tree-pad: 24px;
    --tree-bottom: 12px;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-d > .cell[data-depth] {
    padding-right: 24px;
    box-sizing: border-box;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-d > .cell[data-depth="0"] > table td:first-child {
    width: 48px;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-d > .cell[data-depth]:not([data-depth="0"]) > table td:first-child {
    width: 24px;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-d > .cell[data-depth]:not([data-depth="0"]) > table td:first-child img.avatar {
    width: 24px !important;
    height: 24px !important;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-f {
    --reply-lane-edge: 16px;
    position: relative;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads-f.reply-lines-on > .cell[data-reply-id] {
    padding-top: 14px;
    padding-bottom: 14px;
    padding-right: 24px;
    box-sizing: border-box;
}
html.${this.ACTIVE_CLASS} #Main .reply-threads > .reply-group {
    margin: 0 24px 12px 82px;
    padding: 2px 14px;
    border-radius: 12px;
    border: 1px solid var(--v2t-gm-border);
}
html.${this.ACTIVE_CLASS} #Main .reply-group > .reply-group-item {
    padding: 10px 0;
    border-bottom: 0;
}
html.${this.ACTIVE_CLASS} .reply-card {
    z-index: 1080 !important;
    border-radius: 12px !important;
}
html.${this.ACTIVE_CLASS} #Main a.reply-strip {
    border-radius: 0 8px 8px 0;
    color: var(--v2t-gm-text-secondary) !important;
}
html.${this.ACTIVE_CLASS} #Main .reply-strip-who {
    color: var(--v2t-gm-text) !important;
}
html.${this.ACTIVE_CLASS} #Main a.reply-chip {
    color: var(--v2t-gm-accent) !important;
    border-radius: 10px;
}
html.${this.ACTIVE_CLASS} #Main .reply-quote {
    border-radius: 10px;
    padding: 8px 12px;
}
html.${this.ACTIVE_CLASS} #Main .reply-parent {
    border-radius: 8px;
    padding: 6px 10px;
    background: var(--v2t-gm-surface-read);
}
html.${this.ACTIVE_CLASS} #Main .cell[data-reply-id] > table,
html.${this.ACTIVE_CLASS} #Main .cell[id^="r_"] > table {
    table-layout: fixed;
    width: 100%;
    max-width: 100%;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .header h1 {
    font-size: 22px !important;
    font-weight: 400 !important;
    line-height: 1.35 !important;
    color: var(--v2t-gm-text) !important;
    margin: 8px 0 !important;
}
html.${this.ACTIVE_CLASS} #Main img.avatar {
    border-radius: 50% !important;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .cell .topic_content,
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .cell .reply_content {
    font-size: 14px !important;
    line-height: 1.7 !important;
    color: var(--v2t-gm-text) !important;
    overflow-wrap: anywhere;
    word-break: break-word;
}
html.${this.ACTIVE_CLASS} #Main .markdown_body {
    overflow-wrap: anywhere;
    word-break: break-word;
}
html.${this.ACTIVE_CLASS} #Main .topic_content img,
html.${this.ACTIVE_CLASS} #Main .reply_content img {
    max-width: 100% !important;
    height: auto !important;
    border-radius: 8px;
}
html.${this.ACTIVE_CLASS} #Main pre,
html.${this.ACTIVE_CLASS} #Main code {
    background: var(--v2t-gm-code-bg) !important;
    color: var(--v2t-gm-text) !important;
    border-radius: 6px;
}
html.${this.ACTIVE_CLASS} #Main pre {
    padding: 12px !important;
    overflow-x: auto;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .subtle {
    background: var(--v2t-gm-surface-read) !important;
    border-left: 3px solid var(--v2t-gm-accent) !important;
    border-bottom: 1px solid var(--v2t-gm-border) !important;
    padding: 12px 24px !important;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .topic_buttons {
    background: var(--v2t-gm-surface) !important;
    padding: 10px 24px !important;
    border-top: 1px solid var(--v2t-gm-border) !important;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .topic_buttons .tb {
    border: 1px solid var(--v2t-gm-border-strong) !important;
    border-radius: 16px !important;
    padding: 4px 12px !important;
    color: var(--v2t-gm-text-secondary) !important;
    background: transparent !important;
    text-decoration: none !important;
}
html.${this.ACTIVE_CLASS}.${this.TOPIC_PAGE_CLASS} #Main .topic_buttons .tb:hover {
    background: var(--v2t-gm-nav-hover-bg) !important;
}
html.${this.ACTIVE_CLASS} #Main #reply-box.reply-box-sticky {
    position: static !important;
    width: auto !important;
    box-shadow: none !important;
}
html.${this.ACTIVE_CLASS} #Main #reply_content {
    width: 100% !important;
    min-height: 110px !important;
}

/* 通用表单、链接与分页适配 */
html.${this.ACTIVE_CLASS} #Main a:not(.v2t-gm-label):not(.v2t-gm-subject):not(.v2t-gm-icon-btn):not(.v2t-gm-toolbar-chip):not(.dark):not(.reply-strip):not(.reply-chip):not(.reply-line-to):not(.reply-quote-up):not(.tag):not(.node):not(.cell_tab):not(.cell_tab_current) {
    color: var(--v2t-gm-link);
}
html.${this.ACTIVE_CLASS}.${this.MEMBER_PAGE_CLASS} #Main .box > .cell:not(.v2t-gm-row-enhanced) {
    padding: 16px 24px;
}
html.${this.ACTIVE_CLASS}.${this.MEMBER_PAGE_CLASS} #Main .box > .cell > table td > .fr {
    display: inline-flex !important;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
html.${this.ACTIVE_CLASS}.${this.MEMBER_PAGE_CLASS} #Main .box > .cell > table td > .fr > .sep5,
html.${this.ACTIVE_CLASS}.${this.MEMBER_PAGE_CLASS} #Main .box > .cell > table td > .fr > .sep10 {
    display: none !important;
}
html.${this.ACTIVE_CLASS} #Main .cell_tabs {
    padding: 10px 24px 0 24px !important;
    border-bottom: 1px solid var(--v2t-gm-border) !important;
}
html.${this.ACTIVE_CLASS} #Main .cell_tab {
    color: var(--v2t-gm-text-muted) !important;
    border-bottom: 3px solid transparent !important;
}
html.${this.ACTIVE_CLASS} #Main .cell_tab:hover {
    color: var(--v2t-gm-text) !important;
    border-bottom-color: var(--v2t-gm-border-strong) !important;
}
html.${this.ACTIVE_CLASS} #Main .cell_tab_current {
    color: var(--v2t-gm-accent) !important;
    font-weight: 500;
    border-bottom: 3px solid var(--v2t-gm-accent) !important;
}
html.${this.ACTIVE_CLASS} #Main .dock_area {
    background: var(--v2t-gm-surface-read) !important;
    background-image: none !important;
    border-bottom: 1px solid var(--v2t-gm-border);
    padding: 4px 10px !important;
}
html.${this.ACTIVE_CLASS} #Main a.dark {
    color: var(--v2t-gm-text) !important;
    font-weight: 600;
    text-decoration: none;
}
html.${this.ACTIVE_CLASS} #Main a.dark:hover {
    text-decoration: underline;
}
html.${this.ACTIVE_CLASS} #Main .tag {
    border-radius: 12px !important;
    border: 1px solid var(--v2t-gm-border-strong) !important;
    background: var(--v2t-gm-surface-read) !important;
    color: var(--v2t-gm-text-secondary) !important;
    padding: 2px 8px !important;
    font-size: 12px !important;
}
html.${this.ACTIVE_CLASS} #Main .gray,
html.${this.ACTIVE_CLASS} #Main .fade,
html.${this.ACTIVE_CLASS} #Main .ago {
    color: var(--v2t-gm-text-muted) !important;
}
html.${this.ACTIVE_CLASS} #Main .no {
    background: var(--v2t-gm-label-bg) !important;
    color: var(--v2t-gm-label-fg) !important;
    border-radius: 10px !important;
    padding: 2px 7px !important;
}
html.${this.ACTIVE_CLASS} #Main .page_current {
    background: var(--v2t-gm-btn-primary-bg) !important;
    color: var(--v2t-gm-btn-primary-fg) !important;
    border: none !important;
    border-radius: 14px !important;
    padding: 4px 10px !important;
}
html.${this.ACTIVE_CLASS} #Main .page_normal {
    background: transparent !important;
    color: var(--v2t-gm-text-secondary) !important;
    border: 1px solid var(--v2t-gm-border-strong) !important;
    border-radius: 14px !important;
    padding: 4px 10px !important;
}
html.${this.ACTIVE_CLASS} #Main .page_normal:hover {
    background: var(--v2t-gm-nav-hover-bg) !important;
}
html.${this.ACTIVE_CLASS} #Main textarea,
html.${this.ACTIVE_CLASS} #Main input[type="text"],
html.${this.ACTIVE_CLASS} #Main input[type="password"],
html.${this.ACTIVE_CLASS} #Main select {
    background: var(--v2t-gm-surface) !important;
    color: var(--v2t-gm-text) !important;
    border: 1px solid var(--v2t-gm-border-strong) !important;
    border-radius: 10px !important;
    padding: 8px 12px !important;
    box-sizing: border-box;
}
html.${this.ACTIVE_CLASS} #Main .super.button {
    background-image: none !important;
    text-shadow: none !important;
    box-shadow: none !important;
    height: 32px !important;
    line-height: 30px !important;
    padding: 0 16px !important;
    border-radius: 16px !important;
    font-size: 13px !important;
    font-weight: 500 !important;
    font-family: inherit !important;
    display: inline-flex !important;
    align-items: center;
    justify-content: center;
    box-sizing: border-box !important;
    text-decoration: none !important;
    cursor: pointer !important;
    transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
html.${this.ACTIVE_CLASS} #Main .super.button.small {
    height: 26px !important;
    line-height: 24px !important;
    padding: 0 10px !important;
    border-radius: 13px !important;
    font-size: 12px !important;
}
html.${this.ACTIVE_CLASS} #Main input[type="button"].super.normal.button,
html.${this.ACTIVE_CLASS} #Main button[type="button"].super.normal.button,
html.${this.ACTIVE_CLASS} #Main a.super.normal.button,
html.${this.ACTIVE_CLASS} #Main .super.normal_page_right.button {
    background: transparent !important;
    color: var(--v2t-gm-text-secondary) !important;
    border: 1px solid var(--v2t-gm-border-strong) !important;
}
html.${this.ACTIVE_CLASS} #Main input[type="button"].super.normal.button:hover:enabled,
html.${this.ACTIVE_CLASS} #Main button[type="button"].super.normal.button:hover:enabled,
html.${this.ACTIVE_CLASS} #Main a.super.normal.button:hover,
html.${this.ACTIVE_CLASS} #Main .super.normal_page_right.button:hover:enabled {
    background: var(--v2t-gm-nav-hover-bg) !important;
    color: var(--v2t-gm-text) !important;
    border-color: var(--v2t-gm-border-strong) !important;
}
html.${this.ACTIVE_CLASS} #Main .super.normal.button:disabled,
html.${this.ACTIVE_CLASS} #Main .super.normal_page_right.button:disabled {
    opacity: 0.4 !important;
    cursor: default !important;
}
html.${this.ACTIVE_CLASS} #Main input.super.normal.button[onclick*="/block/"]:hover:enabled {
    color: var(--v2t-gm-danger) !important;
    border-color: var(--v2t-gm-danger) !important;
    background: var(--v2t-gm-danger-hover-bg) !important;
}
html.${this.ACTIVE_CLASS} #Main .super.special.button {
    background: var(--v2t-gm-tonal-btn-bg) !important;
    color: var(--v2t-gm-tonal-btn-fg) !important;
    border: 1px solid transparent !important;
}
html.${this.ACTIVE_CLASS} #Main .super.special.button:hover {
    background: var(--v2t-gm-tonal-btn-hover) !important;
    color: var(--v2t-gm-tonal-btn-fg) !important;
    border-color: transparent !important;
}
html.${this.ACTIVE_CLASS} #Main .super.inverse.button {
    background: var(--v2t-gm-label-bg) !important;
    color: var(--v2t-gm-text-secondary) !important;
    border: 1px solid var(--v2t-gm-border-strong) !important;
}
html.${this.ACTIVE_CLASS} #Main .super.inverse.button:hover {
    background: var(--v2t-gm-nav-hover-bg) !important;
    color: var(--v2t-gm-text) !important;
}
html.${this.ACTIVE_CLASS} #Main input[type="submit"].super.normal.button,
html.${this.ACTIVE_CLASS} #Main button[type="submit"].super.normal.button,
html.${this.ACTIVE_CLASS} #Main button.super.normal.button:not([type="button"]) {
    background: var(--v2t-gm-btn-primary-bg) !important;
    color: var(--v2t-gm-btn-primary-fg) !important;
    border: 1px solid transparent !important;
    height: 36px !important;
    line-height: 34px !important;
    border-radius: 18px !important;
    padding: 0 20px !important;
}
html.${this.ACTIVE_CLASS} #Main input[type="submit"].super.normal.button:hover:enabled,
html.${this.ACTIVE_CLASS} #Main button[type="submit"].super.normal.button:hover:enabled,
html.${this.ACTIVE_CLASS} #Main button.super.normal.button:not([type="button"]):hover:enabled {
    filter: brightness(0.95);
}
`;
        },

        injectStyle() {
            if (document.getElementById(this.STYLE_ID)) return;
            const style = this.el('style', { id: this.STYLE_ID }, this.buildCss());
            (document.head || document.documentElement).appendChild(style);
        },

        init() {
            if (!document.getElementById('Wrapper') && !document.getElementById('Main')) {
                return;
            }

            this.disable();
            this.active = true;

            document.documentElement.classList.add(this.ACTIVE_CLASS);
            document.documentElement.classList.toggle(
                this.MEMBER_PAGE_CLASS,
                /^\/member\/[^/?#]+/.test(location.pathname)
            );
            this.syncDarkClass();
            if (storage.get(this.SIDEBAR_COLLAPSED_KEY, false)) {
                document.documentElement.classList.add(this.COLLAPSED_CLASS);
            }

            this.injectStyle();
            const ctx = this.extractPageContext();
            this.applyTabDisguise(ctx);
            this.buildShell(ctx);
            this.enhanceMainContent(ctx);
            this.observeMutations();
            this.refreshReplyLines();
        },

        refreshReplyLines() {
            if (typeof requestAnimationFrame !== 'function') return;
            requestAnimationFrame(() => {
                try {
                    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                    const container = document.getElementById('topic-replies');
                    if (container && typeof pageWin?.drawReplyLines === 'function') {
                        pageWin.drawReplyLines(container);
                    }
                } catch {
                    // ignore sandbox access errors
                }
            });
        },

        disable() {
            this.active = false;
            this.closeOverlays();

            if (this.observer) {
                this.observer.disconnect();
                this.observer = null;
            }
            if (this.nightObserver) {
                this.nightObserver.disconnect();
                this.nightObserver = null;
            }

            while (this.cleanups.length > 0) {
                const fn = this.cleanups.pop();
                try {
                    fn();
                } catch {
                    // ignore cleanup errors
                }
            }

            const idsToRemove = [
                'v2t-gmail-header',
                'v2t-gmail-sidebar',
                'v2t-gmail-right-rail',
                'v2t-gmail-account-popover',
                'v2t-gmail-drawer',
                this.STYLE_ID,
                BOOT_CLOAK_STYLE_ID,
            ];
            for (const id of idsToRemove) {
                document.getElementById(id)?.remove();
            }

            document
                .querySelectorAll('.v2t-gm-toolbar, .v2t-gm-mail-row')
                .forEach((node) => node.remove());
            document
                .querySelectorAll('.v2t-gm-row-enhanced, .v2t-gm-topic-box')
                .forEach((node) =>
                    node.classList.remove('v2t-gm-row-enhanced', 'v2t-gm-topic-box')
                );

            this.toolbarSelectBtn = null;
            this.toolbarMarkReadBtn = null;

            document.documentElement.classList.remove(
                this.ACTIVE_CLASS,
                this.DARK_CLASS,
                this.COLLAPSED_CLASS,
                this.TOPIC_PAGE_CLASS,
                this.MEMBER_PAGE_CLASS,
                BOOT_CLOAK_CLASS
            );

            this.restoreTabDisguise();
            this.refreshReplyLines();
        },
    };

    registerFeature(gmailModeFeature);

    /* =========================================================================
     * 功能 5：帖子页快捷屏蔽用户 (quickBlockUser)
     * 在帖子详情页的发帖人与回帖人用户名旁添加「屏蔽」按钮，支持一键屏蔽与撤销
     * ========================================================================= */

    const quickBlockUserFeature = {
        id: 'quickBlockUser',
        name: '帖子页快捷屏蔽用户',
        defaultEnabled: true,

        STYLE_ID: 'v2t-quick-block-style',
        HIDDEN_ATTR: 'data-v2t-blocked-hidden',
        REPLY_SELECTOR:
            '.cell[id^="r_"], .cell[data-reply-id], .reply-group-item[id^="r_"], .reply-group-item[data-reply-id]',

        currentUserLower: '',
        topicAuthorLower: '',
        pendingUsers: new Set(),
        blockedUsers: new Set(),
        unblockPaths: new Map(),
        movedGroups: new WeakMap(),
        observer: null,
        enhanceScheduled: false,

        injectStyle() {
            if (document.getElementById(this.STYLE_ID)) return;

            const style = document.createElement('style');
            style.id = this.STYLE_ID;
            style.textContent = `
[${this.HIDDEN_ATTR}="true"] {
    display: none !important;
}
.reply-group > .reply-group-item.v2t-block-group-first {
    border-top: 0 !important;
}
.v2t-block-btn {
    appearance: none;
    background: transparent;
    border: none;
    padding: 1px 5px;
    margin: 0;
    border-radius: 4px;
    font-family: inherit;
    font-size: 12px;
    line-height: 1.25;
    color: #999;
    cursor: pointer;
    vertical-align: middle;
    white-space: nowrap;
    transition: color 0.15s ease, background-color 0.15s ease;
}
.v2t-block-btn-topic {
    margin-left: 4px;
}
.flex-one-row.gap10 > .v2t-block-btn-reply {
    margin-left: -6px;
}
:not(.flex-one-row) > .v2t-block-btn-reply {
    margin-left: 4px;
    margin-right: 4px;
}
.v2t-block-btn:hover:not(:disabled) {
    color: #dc2626;
    background-color: rgba(220, 38, 38, 0.08);
}
.v2t-block-btn:focus-visible {
    outline: 2px solid rgba(220, 38, 38, 0.35);
    outline-offset: 1px;
}
.v2t-block-btn.is-loading {
    opacity: 0.65;
    cursor: wait;
}
.v2t-block-btn.is-blocked {
    color: #b91c1c;
    background-color: rgba(220, 38, 38, 0.1);
    padding: 1px 6px;
    font-weight: 500;
    cursor: pointer;
}
.v2t-block-btn.is-blocked:hover:not(:disabled) {
    color: #991b1b;
    background-color: rgba(220, 38, 38, 0.16);
}
#Wrapper.Night .v2t-block-btn,
html.Night .v2t-block-btn,
body.Night .v2t-block-btn,
html[data-site-theme="dark"] .v2t-block-btn,
html.v2t-gmail-dark .v2t-block-btn {
    color: #8b949e;
}
#Wrapper.Night .v2t-block-btn:hover:not(:disabled),
html.Night .v2t-block-btn:hover:not(:disabled),
body.Night .v2t-block-btn:hover:not(:disabled),
html[data-site-theme="dark"] .v2t-block-btn:hover:not(:disabled),
html.v2t-gmail-dark .v2t-block-btn:hover:not(:disabled) {
    color: #f87171;
    background-color: rgba(248, 113, 113, 0.14);
}
#Wrapper.Night .v2t-block-btn.is-blocked,
html.Night .v2t-block-btn.is-blocked,
body.Night .v2t-block-btn.is-blocked,
html[data-site-theme="dark"] .v2t-block-btn.is-blocked,
html.v2t-gmail-dark .v2t-block-btn.is-blocked {
    color: #fca5a5;
    background-color: rgba(248, 113, 113, 0.16);
}
#Wrapper.Night .v2t-block-btn.is-blocked:hover:not(:disabled),
html.Night .v2t-block-btn.is-blocked:hover:not(:disabled),
body.Night .v2t-block-btn.is-blocked:hover:not(:disabled),
html[data-site-theme="dark"] .v2t-block-btn.is-blocked:hover:not(:disabled),
html.v2t-gmail-dark .v2t-block-btn.is-blocked:hover:not(:disabled) {
    color: #fecaca;
    background-color: rgba(248, 113, 113, 0.24);
}
html.v2t-gmail-active:not(.v2t-gmail-dark) .v2t-block-btn {
    color: var(--v2t-gm-text-muted, #5f6368);
}
html.v2t-gmail-active:not(.v2t-gmail-dark) .v2t-block-btn:hover:not(:disabled) {
    color: var(--v2t-gm-danger, #c5221f);
    background-color: var(--v2t-gm-danger-hover-bg, rgba(197, 34, 31, 0.08));
}
html.v2t-gmail-active:not(.v2t-gmail-dark) .v2t-block-btn.is-blocked {
    color: var(--v2t-gm-danger, #c5221f);
    background-color: rgba(197, 34, 31, 0.1);
}
html.v2t-gmail-active:not(.v2t-gmail-dark) .v2t-block-btn.is-blocked:hover:not(:disabled) {
    color: var(--v2t-gm-danger, #c5221f);
    background-color: rgba(197, 34, 31, 0.16);
}
            `.trim();

            (document.head || document.documentElement)?.appendChild(style);
        },

        extractUsernameFromHref(href) {
            if (!href) return '';
            const match = String(href).match(/^\/member\/([^/?#]+)/);
            if (!match) return '';
            let username = match[1];
            try {
                username = decodeURIComponent(username);
            } catch {
                // 保留原始片段，由下方字符集校验兜底
            }
            username = username.trim();
            return /^[A-Za-z0-9_-]+$/.test(username) ? username : '';
        },

        /**
         * 仅返回归属于 replyEl 自身的子节点，避免穿透到嵌套的 .reply-group-item
         */
        findOwnElement(replyEl, selector) {
            const nodes = replyEl.querySelectorAll(selector);
            for (const node of nodes) {
                if (node.closest('[id^="r_"], [data-reply-id]') === replyEl) {
                    return node;
                }
            }
            return null;
        },

        findReplyAuthorLink(replyEl) {
            const strongLink = this.findOwnElement(replyEl, 'strong a[href^="/member/"]');
            if (strongLink && !strongLink.closest('.reply_content')) {
                return strongLink;
            }
            const links = replyEl.querySelectorAll('a[href^="/member/"]');
            for (const link of links) {
                if (
                    link.closest('[id^="r_"], [data-reply-id]') === replyEl &&
                    !link.closest('.reply_content')
                ) {
                    return link;
                }
            }
            return null;
        },

        extractReplyAuthor(replyEl) {
            const authorLink = this.findReplyAuthorLink(replyEl);
            return this.extractUsernameFromHref(authorLink?.getAttribute('href'));
        },

        setButtonState(btn, state) {
            if (!btn) return;
            const username = btn.dataset.v2tBlockUser || '';
            const role = btn.dataset.v2tBlockRole || 'reply';
            btn.classList.remove('is-loading', 'is-blocked');

            if (state === 'blocked') {
                btn.textContent = '已屏蔽';
                btn.disabled = false;
                btn.classList.add('is-blocked');
                btn.title =
                    role === 'topic'
                        ? `已屏蔽发帖人 @${username}，点击撤销`
                        : `已屏蔽 @${username}，点击撤销`;
            } else if (state === 'unblocking') {
                btn.textContent = '撤销中...';
                btn.disabled = true;
                btn.classList.add('is-loading');
                btn.title = `正在撤销屏蔽 @${username}`;
            } else if (state === 'loading') {
                btn.textContent = '屏蔽中...';
                btn.disabled = true;
                btn.classList.add('is-loading');
                btn.title = `正在屏蔽 @${username}`;
            } else {
                btn.textContent = '屏蔽';
                btn.disabled = false;
                btn.title =
                    role === 'topic' ? `屏蔽发帖人 @${username}` : `屏蔽 @${username}`;
            }
        },

        syncUserButtons(userKey, state) {
            const buttons = document.querySelectorAll('#Main .v2t-block-btn');
            for (const btn of buttons) {
                if (btn.dataset.v2tBlockUserLower === userKey) {
                    this.setButtonState(btn, state);
                }
            }
        },

        createBlockButton(username, role) {
            const userKey = username.toLowerCase();
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `v2t-block-btn v2t-block-btn-${role}`;
            btn.dataset.v2tBlockUser = username;
            btn.dataset.v2tBlockUserLower = userKey;
            btn.dataset.v2tBlockRole = role;

            const isPending = this.pendingUsers.has(userKey);
            const isBlocked = this.blockedUsers.has(userKey);
            const initialState = isPending
                ? isBlocked
                    ? 'unblocking'
                    : 'loading'
                : isBlocked
                  ? 'blocked'
                  : 'idle';
            this.setButtonState(btn, initialState);

            btn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (this.blockedUsers.has(userKey)) {
                    this.unblockUser(username);
                } else {
                    this.blockUser(username);
                }
            });

            return btn;
        },

        enhanceTopicAuthor(mainEl) {
            const topicBox =
                mainEl.querySelector('.header h1')?.closest('.box') ||
                mainEl.querySelector('.box > .header')?.closest('.box');
            if (!topicBox) return;

            const header =
                Array.from(topicBox.children || []).find((child) =>
                    child.classList?.contains('header')
                ) || topicBox.querySelector('.header');
            if (!header) return;

            const metaEl = header.querySelector('small.gray, .gray');
            const metaAuthorLink = metaEl?.querySelector('a[href^="/member/"]');
            const authorLink =
                metaAuthorLink || header.querySelector('.fr a[href^="/member/"]');
            const author = this.extractUsernameFromHref(authorLink?.getAttribute('href'));
            if (!author) return;

            const userKey = author.toLowerCase();
            this.topicAuthorLower = userKey;

            if (userKey === this.currentUserLower) return;
            if (header.querySelector('.v2t-block-btn-topic')) return;

            const btn = this.createBlockButton(author, 'topic');
            if (metaAuthorLink) {
                const anchor = metaAuthorLink.closest('strong') || metaAuthorLink;
                anchor.insertAdjacentElement('afterend', btn);
            } else {
                (metaEl || header).appendChild(btn);
            }
        },

        enhanceReplies(mainEl) {
            const replyNodes = mainEl.querySelectorAll(this.REPLY_SELECTOR);
            let newlyHidden = false;

            for (const replyEl of replyNodes) {
                const authorLink = this.findReplyAuthorLink(replyEl);
                const username = this.extractUsernameFromHref(authorLink?.getAttribute('href'));
                if (!username) continue;

                const userKey = username.toLowerCase();
                replyEl.dataset.v2tReplyAuthor = userKey;

                if (userKey === this.currentUserLower) continue;

                if (this.blockedUsers.has(userKey)) {
                    if (this.hideReplyElement(replyEl)) {
                        newlyHidden = true;
                    }
                    continue;
                }

                if (this.findOwnElement(replyEl, '.v2t-block-btn-reply')) continue;

                const btn = this.createBlockButton(username, 'reply');
                const anchor = authorLink.closest('strong') || authorLink;
                anchor.insertAdjacentElement('afterend', btn);
            }

            if (newlyHidden) {
                this.cleanupReplyGroups(mainEl);
                this.refreshReplyLines();
            }
        },

        enhancePage() {
            const mainEl = document.getElementById('Main');
            if (!mainEl) return;
            this.enhanceTopicAuthor(mainEl);
            this.enhanceReplies(mainEl);
        },

        observeDom() {
            if (this.observer || typeof MutationObserver !== 'function') return;
            const mainEl = document.getElementById('Main');
            if (!mainEl) return;

            this.observer = new MutationObserver((mutations) => {
                let hasRelevantAddition = false;
                for (const mutation of mutations) {
                    for (const added of mutation.addedNodes) {
                        if (added.nodeType !== 1) continue;
                        if (
                            added.matches?.('.v2t-block-btn') ||
                            added.closest?.('.v2t-block-btn')
                        ) {
                            continue;
                        }
                        hasRelevantAddition = true;
                        break;
                    }
                    if (hasRelevantAddition) break;
                }

                if (!hasRelevantAddition || this.enhanceScheduled) return;
                this.enhanceScheduled = true;
                const schedule =
                    typeof requestAnimationFrame === 'function'
                        ? requestAnimationFrame
                        : (cb) => setTimeout(cb, 0);
                schedule(() => {
                    this.enhanceScheduled = false;
                    this.enhancePage();
                });
            });

            this.observer.observe(mainEl, { childList: true, subtree: true });
        },

        /**
         * 仅从用户主页操作控件（onclick / .fr 操作按钮）提取原生屏蔽状态，避免被用户签名或简介文本伪造干扰
         * @returns {{ status: 'can_block', blockPath: string } | { status: 'already_blocked', unblockPath: string } | { status: 'unavailable' }}
         */
        parseMemberBlockState(html) {
            const source = String(html || '');
            const blockRe = /\/block\/\d+(?:\?[^'"\s)]+)?/;
            const unblockRe = /\/unblock\/\d+(?:\?[^'"\s)]+)?/;
            const strictBlockRe = /^\/block\/\d+(?:\?[^'"\s)]+)?$/;
            const strictUnblockRe = /^\/unblock\/\d+(?:\?[^'"\s)]+)?$/;

            let blockPath = '';
            let unblockPath = '';

            const inspectCandidate = (raw) => {
                if (!raw) return;
                const text = String(raw).replace(/&amp;/g, '&');
                if (!unblockPath) {
                    const uMatch = text.match(unblockRe);
                    if (uMatch && strictUnblockRe.test(uMatch[0])) {
                        unblockPath = uMatch[0];
                    }
                }
                if (!blockPath) {
                    const bMatch = text.match(blockRe);
                    if (bMatch && strictBlockRe.test(bMatch[0])) {
                        blockPath = bMatch[0];
                    }
                }
            };

            if (typeof DOMParser === 'function') {
                try {
                    const doc = new DOMParser().parseFromString(source, 'text/html');
                    const root = doc.querySelector('#Main .box') || doc;
                    const actionControls = root.querySelectorAll('input[onclick], button[onclick]');
                    for (const el of actionControls) {
                        inspectCandidate(el.getAttribute('onclick'));
                    }
                    if (!blockPath && !unblockPath) {
                        const mainBox = doc.querySelector('#Main .box');
                        if (mainBox) {
                            const fallbackLinks = mainBox.querySelectorAll(
                                '.fr a.super.button[href], .fr a.super.button[onclick]'
                            );
                            for (const link of fallbackLinks) {
                                inspectCandidate(link.getAttribute('onclick'));
                                inspectCandidate(link.getAttribute('href'));
                            }
                        }
                    }
                } catch {
                    // 回退到下方正则仅匹配 <input onclick="...">
                }
            }

            if (!blockPath && !unblockPath) {
                const inputOnclickRe = /<input\b[^>]*\bonclick=(["'])([\s\S]*?)\1/gi;
                let match;
                while ((match = inputOnclickRe.exec(source)) !== null) {
                    const decoded = match[2]
                        .replace(/&amp;/g, '&')
                        .replace(/&quot;/g, '"')
                        .replace(/&#39;/g, "'");
                    inspectCandidate(decoded);
                }
            }

            if (unblockPath) {
                return { status: 'already_blocked', unblockPath };
            }
            if (blockPath) {
                return { status: 'can_block', blockPath };
            }
            return { status: 'unavailable' };
        },

        extractProblemMessage(html) {
            const source = String(html || '');
            let rawText = '';
            if (typeof DOMParser === 'function') {
                try {
                    const doc = new DOMParser().parseFromString(source, 'text/html');
                    rawText = doc.querySelector('.problem')?.textContent || '';
                } catch {
                    // ignore parse errors
                }
            }
            if (!rawText) {
                const match = source.match(
                    /<div[^>]*class=["'][^"']*\bproblem\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
                );
                if (match) {
                    rawText = match[1].replace(/<[^>]+>/g, ' ');
                }
            }
            const cleaned = rawText.replace(/\s+/g, ' ').trim();
            if (!cleaned) return '';
            return cleaned.length > 120 ? `${cleaned.slice(0, 117)}...` : cleaned;
        },

        hideReplyElement(replyEl) {
            if (!replyEl || replyEl.getAttribute(this.HIDDEN_ATTR) === 'true') {
                return false;
            }

            // 样式 c（.reply-group）：隐藏父回复前先把归属该楼层的回复组移出，同时记录原始位置以便撤销时还原
            const groups = replyEl.querySelectorAll('.reply-group');
            const recorded = [];
            for (const group of groups) {
                if (group.closest('[id^="r_"], [data-reply-id]') === replyEl) {
                    recorded.push({
                        group,
                        parent: group.parentNode,
                        nextSibling: group.nextSibling,
                    });
                    replyEl.after(group);
                }
            }
            if (recorded.length > 0) {
                this.movedGroups.set(replyEl, recorded);
            }

            // 样式 d（折叠子树）：若当前父回复处于折叠态，先展开以免未屏蔽子回复被永久困在隐藏态
            if (replyEl.classList.contains('reply-tree-folded')) {
                const toggle = Array.from(replyEl.children || []).find((child) =>
                    child.classList?.contains('reply-toggle')
                );
                toggle?.click();
            }

            replyEl.setAttribute(this.HIDDEN_ATTR, 'true');
            return true;
        },

        cleanupReplyGroups(mainEl) {
            const groups = mainEl.querySelectorAll('.reply-group');
            for (const group of groups) {
                const items = Array.from(group.children || []).filter((child) =>
                    child.classList?.contains('reply-group-item')
                );
                if (items.length === 0) continue;

                let firstVisible = null;
                for (const item of items) {
                    item.classList.remove('v2t-block-group-first');
                    if (!firstVisible && item.getAttribute(this.HIDDEN_ATTR) !== 'true') {
                        firstVisible = item;
                    }
                }

                if (!firstVisible) {
                    group.setAttribute(this.HIDDEN_ATTR, 'true');
                } else {
                    group.removeAttribute(this.HIDDEN_ATTR);
                    firstVisible.classList.add('v2t-block-group-first');
                }
            }
        },

        refreshReplyLines() {
            if (typeof requestAnimationFrame !== 'function') return;
            requestAnimationFrame(() => {
                try {
                    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                    const container = document.getElementById('topic-replies');
                    if (container && typeof pageWin?.drawReplyLines === 'function') {
                        pageWin.drawReplyLines(container);
                    }
                } catch {
                    // ignore sandbox access errors
                }
            });
        },

        applyBlockedState(username) {
            const userKey = username.toLowerCase();
            this.pendingUsers.delete(userKey);
            this.blockedUsers.add(userKey);
            this.syncUserButtons(userKey, 'blocked');

            const mainEl = document.getElementById('Main');
            if (!mainEl) return 0;

            let hiddenCount = 0;
            const replyNodes = mainEl.querySelectorAll(this.REPLY_SELECTOR);
            for (const replyEl of replyNodes) {
                const replyAuthorKey =
                    replyEl.dataset.v2tReplyAuthor ||
                    this.extractReplyAuthor(replyEl).toLowerCase();
                if (replyAuthorKey === userKey && this.hideReplyElement(replyEl)) {
                    hiddenCount += 1;
                }
            }

            this.cleanupReplyGroups(mainEl);
            this.refreshReplyLines();
            return hiddenCount;
        },

        revertBlockedState(username) {
            const userKey = username.toLowerCase();
            this.pendingUsers.delete(userKey);
            this.blockedUsers.delete(userKey);
            this.unblockPaths.delete(userKey);

            const mainEl = document.getElementById('Main');
            if (!mainEl) return 0;

            let restoredCount = 0;
            const replyNodes = mainEl.querySelectorAll(this.REPLY_SELECTOR);
            for (const replyEl of replyNodes) {
                const replyAuthorKey =
                    replyEl.dataset.v2tReplyAuthor ||
                    this.extractReplyAuthor(replyEl).toLowerCase();
                if (
                    replyAuthorKey === userKey &&
                    replyEl.getAttribute(this.HIDDEN_ATTR) === 'true'
                ) {
                    replyEl.removeAttribute(this.HIDDEN_ATTR);
                    const recorded = this.movedGroups.get(replyEl);
                    if (recorded) {
                        for (const { group, parent, nextSibling } of recorded) {
                            if (!parent) continue;
                            if (nextSibling && nextSibling.parentNode === parent) {
                                parent.insertBefore(group, nextSibling);
                            } else {
                                parent.appendChild(group);
                            }
                        }
                        this.movedGroups.delete(replyEl);
                    }
                    restoredCount += 1;
                }
            }

            this.syncUserButtons(userKey, 'idle');
            this.enhanceReplies(mainEl);
            this.cleanupReplyGroups(mainEl);
            this.refreshReplyLines();
            return restoredCount;
        },

        async fetchPageHtml(url, { referrer, allow404 = false } = {}) {
            const init = {
                method: 'GET',
                credentials: 'same-origin',
            };
            if (referrer) {
                init.referrer = referrer;
            }
            const resp = await fetch(url, init);
            if (resp.url?.includes('/signin')) {
                throw new Error('登录状态已失效，请重新登录后重试');
            }
            if (allow404 && resp.status === 404) {
                throw new Error('用户不存在或主页不可访问');
            }
            if (!resp.ok) {
                return { ok: false, status: resp.status, html: '' };
            }
            return { ok: true, status: resp.status, html: await resp.text() };
        },

        async blockUser(username) {
            if (!username) return;
            const userKey = username.toLowerCase();
            if (this.blockedUsers.has(userKey) || this.pendingUsers.has(userKey)) return;

            const isTopicAuthor = this.topicAuthorLower === userKey;
            this.pendingUsers.add(userKey);
            this.syncUserButtons(userKey, 'loading');

            const memberUrl = `${location.origin}/member/${encodeURIComponent(username)}`;

            try {
                const memberRes = await this.fetchPageHtml(memberUrl, { allow404: true });
                if (!memberRes.ok) {
                    throw new Error(`请求用户主页失败 (HTTP ${memberRes.status})`);
                }

                const state = this.parseMemberBlockState(memberRes.html);

                if (state.status === 'already_blocked') {
                    this.unblockPaths.set(userKey, state.unblockPath);
                    this.applyBlockedState(username);
                    showToast(`@${username} 已在黑名单中`, 'info', 8000, {
                        action: {
                            label: '撤销',
                            onClick: () => this.unblockUser(username),
                        },
                    });
                    return;
                }

                if (state.status !== 'can_block') {
                    throw new Error('未在用户主页找到屏蔽入口，请前往主页操作');
                }

                const blockUrl = `${location.origin}${state.blockPath}`;
                const blockRes = await this.fetchPageHtml(blockUrl, { referrer: memberUrl });
                if (!blockRes.ok) {
                    throw new Error(`屏蔽请求失败 (HTTP ${blockRes.status})`);
                }

                const resultHtml = blockRes.html;
                let verifyState = this.parseMemberBlockState(resultHtml);

                if (verifyState.status === 'unavailable') {
                    const verifyRes = await this.fetchPageHtml(memberUrl);
                    if (verifyRes.ok) {
                        verifyState = this.parseMemberBlockState(verifyRes.html);
                    }
                }

                if (verifyState.status === 'already_blocked') {
                    this.unblockPaths.set(userKey, verifyState.unblockPath);
                    const hiddenCount = this.applyBlockedState(username);
                    let msg;
                    if (isTopicAuthor && hiddenCount > 0) {
                        msg = `已屏蔽发帖人 @${username}，已隐藏其在本页的 ${hiddenCount} 条回复`;
                    } else if (isTopicAuthor) {
                        msg = `已屏蔽发帖人 @${username}`;
                    } else if (hiddenCount > 0) {
                        msg = `已屏蔽 @${username}，已隐藏其在本页的 ${hiddenCount} 条回复`;
                    } else {
                        msg = `已屏蔽 @${username}`;
                    }
                    showToast(msg, 'success', 8000, {
                        action: {
                            label: '撤销',
                            onClick: () => this.unblockUser(username),
                        },
                    });
                } else {
                    const problem = this.extractProblemMessage(resultHtml);
                    throw new Error(problem || '屏蔽未生效，请前往用户主页检查');
                }
            } catch (err) {
                log.error('屏蔽用户失败:', username, err);
                if (!this.blockedUsers.has(userKey)) {
                    this.syncUserButtons(userKey, 'idle');
                }
                showToast(`屏蔽 @${username} 失败：${err.message}`, 'error', 5000);
            } finally {
                this.pendingUsers.delete(userKey);
            }
        },

        async unblockUser(username) {
            if (!username) return;
            const userKey = username.toLowerCase();
            if (this.pendingUsers.has(userKey) || !this.blockedUsers.has(userKey)) return;

            this.pendingUsers.add(userKey);
            this.syncUserButtons(userKey, 'unblocking');

            const memberUrl = `${location.origin}/member/${encodeURIComponent(username)}`;

            try {
                let unblockPath = this.unblockPaths.get(userKey) || '';
                if (!unblockPath) {
                    const memberRes = await this.fetchPageHtml(memberUrl, { allow404: true });
                    if (!memberRes.ok) {
                        throw new Error(`请求用户主页失败 (HTTP ${memberRes.status})`);
                    }
                    const state = this.parseMemberBlockState(memberRes.html);
                    if (state.status === 'can_block') {
                        this.revertBlockedState(username);
                        showToast(`已撤销屏蔽 @${username}`, 'info');
                        return;
                    }
                    if (state.status !== 'already_blocked') {
                        throw new Error('未在用户主页找到取消屏蔽入口，请前往主页操作');
                    }
                    unblockPath = state.unblockPath;
                }

                const unblockRes = await this.fetchPageHtml(`${location.origin}${unblockPath}`, {
                    referrer: memberUrl,
                });
                if (!unblockRes.ok) {
                    throw new Error(`撤销屏蔽请求失败 (HTTP ${unblockRes.status})`);
                }

                let resultHtml = unblockRes.html;
                let verifyState = this.parseMemberBlockState(resultHtml);

                // 若缓存的 unblock token 已过期，使用响应中的最新路径重试一次
                if (
                    verifyState.status === 'already_blocked' &&
                    verifyState.unblockPath &&
                    verifyState.unblockPath !== unblockPath
                ) {
                    this.unblockPaths.set(userKey, verifyState.unblockPath);
                    const retryRes = await this.fetchPageHtml(
                        `${location.origin}${verifyState.unblockPath}`,
                        { referrer: memberUrl }
                    );
                    if (!retryRes.ok) {
                        throw new Error(`撤销屏蔽请求失败 (HTTP ${retryRes.status})`);
                    }
                    resultHtml = retryRes.html;
                    verifyState = this.parseMemberBlockState(resultHtml);
                }

                if (verifyState.status === 'unavailable') {
                    const verifyRes = await this.fetchPageHtml(memberUrl);
                    if (verifyRes.ok) {
                        verifyState = this.parseMemberBlockState(verifyRes.html);
                    }
                }

                if (verifyState.status === 'can_block') {
                    const restoredCount = this.revertBlockedState(username);
                    const msg =
                        restoredCount > 0
                            ? `已撤销屏蔽 @${username}，已恢复 ${restoredCount} 条回复`
                            : `已撤销屏蔽 @${username}`;
                    showToast(msg, 'success');
                } else {
                    if (verifyState.status === 'already_blocked' && verifyState.unblockPath) {
                        this.unblockPaths.set(userKey, verifyState.unblockPath);
                    }
                    const problem = this.extractProblemMessage(resultHtml);
                    throw new Error(problem || '撤销屏蔽未生效，请前往用户主页检查');
                }
            } catch (err) {
                log.error('撤销屏蔽失败:', username, err);
                if (this.blockedUsers.has(userKey)) {
                    this.syncUserButtons(userKey, 'blocked');
                }
                showToast(`撤销屏蔽 @${username} 失败：${err.message}`, 'error', 5000);
            } finally {
                this.pendingUsers.delete(userKey);
            }
        },

        init() {
            if (!/^\/t\/\d+\/?$/.test(location.pathname)) return;
            const currentUser = getCurrentUser();
            if (!currentUser) return;

            this.currentUserLower = currentUser.toLowerCase();
            this.injectStyle();
            this.enhancePage();
            this.observeDom();
        },
    };

    registerFeature(quickBlockUserFeature);

    /* =========================================================================
     * 启动脚本 (Bootstrap)
     * ========================================================================= */

    function startApp() {
        try {
            if (document.contentType && !document.contentType.includes('html')) {
                return;
            }
            bootstrapFeatures();
        } finally {
            clearBootCloak();
        }
    }

    if (document.readyState !== 'loading') {
        startApp();
    } else {
        document.addEventListener('DOMContentLoaded', startApp, { once: true });
    }
})();
