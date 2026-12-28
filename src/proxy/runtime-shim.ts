/**
 * Generates the client-side runtime virtualization shim injected at the top of
 * proxied HTML documents. Runs BEFORE any page scripts so complex SPAs,
 * bundlers, dynamic imports, nested iframes, history routers, and Web APIs
 * behave as if running on their original origin.
 */

export const SYSTEM_PREFIXES = ['/__p/', '/__engine/', '/__static/'];

export function getInjectedRuntimeScript(currentUrl: string): string {
    return `<script data-gw-runtime="1">
(function () {
    'use strict';
    if (window.__gwRuntimeLoaded) return;
    window.__gwRuntimeLoaded = true;

    const initialUrl = ${JSON.stringify(currentUrl)};
    const systemPrefixes = ${JSON.stringify(SYSTEM_PREFIXES)};
    const proxyPrefix = '/__p/';

    // Capture real browser primitives BEFORE any page code can overwrite them.
    const realLocation = window.location;
    const realHistory = window.history;
    const realPushState = realHistory.pushState.bind(realHistory);
    const realReplaceState = realHistory.replaceState.bind(realHistory);
    const realParent = window.parent;
    const realTop = window.top;
    const realFrameEl = window.frameElement;
    const realFetch = window.fetch.bind(window);
    const realXHROpen = XMLHttpRequest.prototype.open;
    const realSetAttribute = Element.prototype.setAttribute;
    const realSetAttributeNS = Element.prototype.setAttributeNS;
    const realSendBeacon = navigator.sendBeacon ? navigator.sendBeacon.bind(navigator) : null;
    const realEventSource = window.EventSource;
    const realWorker = window.Worker;
    const realSharedWorker = window.SharedWorker;
    const realOpen = window.open;
    const realPostMessage = realParent && realParent !== window ? realParent.postMessage.bind(realParent) : null;

    // Detect whether this iframe is a top-level Gateway tab or a nested iframe inside a proxied site.
    const isTopTabFrame = realParent === realTop;
    let virtualTop = window.self;
    if (!isTopTabFrame) {
        try {
            let cur = realParent;
            while (cur && cur.parent && cur.parent !== realTop && cur.parent !== cur) {
                cur = cur.parent;
            }
            virtualTop = cur || window.self;
        } catch {
            virtualTop = window.self;
        }
    }
    const virtualParent = isTopTabFrame ? window.self : realParent;
    const virtualFrameEl = isTopTabFrame ? null : realFrameEl;

    function shellNotify(payload, targetOrigin) {
        if (!realPostMessage) return;
        try {
            // Walk up to the direct child of Gateway shell if nested
            let host = realParent;
            if (!isTopTabFrame) {
                let cur = window;
                while (cur.parent && cur.parent !== realTop && cur.parent !== cur) {
                    cur = cur.parent;
                }
                if (cur.parent === realTop && cur !== window) {
                    cur.parent.postMessage(payload, targetOrigin || '*');
                    return;
                }
            }
            host.postMessage(payload, targetOrigin || '*');
        } catch {}
    }

    function unwrap(value) {
        let result = String(value ?? '');
        for (let i = 0; i < 20; i++) {
            if (result.startsWith(proxyPrefix)) {
                result = result.slice(proxyPrefix.length);
            } else {
                let parsed;
                try { parsed = new URL(result); } catch { break; }
                if (parsed.origin !== realLocation.origin || !parsed.pathname.startsWith(proxyPrefix)) break;
                result = parsed.pathname.slice(proxyPrefix.length) + parsed.search + parsed.hash;
            }
            if (result.startsWith('https:/') && !result.startsWith('https://')) result = 'https://' + result.slice(7);
            if (result.startsWith('http:/') && !result.startsWith('http://')) result = 'http://' + result.slice(6);
        }
        return result;
    }

    function getCurrentUrl() {
        const target = unwrap(realLocation.href);
        if ((target.startsWith('http://') || target.startsWith('https://')) && target !== realLocation.href) {
            return target;
        }
        return initialUrl;
    }

    function getCurrentUrlObj() {
        try { return new URL(getCurrentUrl()); } catch { return new URL(initialUrl); }
    }

    function resolveUrl(value) {
        try {
            const raw = String(value ?? '').trim();
            if (!raw) return getCurrentUrl();
            const unwrapped = unwrap(raw);
            const cur = getCurrentUrl();
            const resolved = new URL(unwrapped, cur);
            if (resolved.origin === realLocation.origin && !systemPrefixes.some((p) => resolved.pathname.startsWith(p))) {
                return new URL(resolved.pathname + resolved.search + resolved.hash, new URL(cur).origin).href;
            }
            return resolved.href;
        } catch { return null; }
    }

    function isIgnored(value) {
        return typeof value !== 'string' || !value.trim() || /^(?:data:|blob:|javascript:|mailto:|tel:|about:|#)/i.test(value.trim());
    }

    function proxify(value) {
        if (typeof value !== 'string') return value;
        const trimmed = value.trim();
        if (isIgnored(trimmed)) return value;
        if (trimmed.startsWith(proxyPrefix)) return proxyPrefix + unwrap(trimmed);
        if (systemPrefixes.some((p) => trimmed.startsWith(p))) return trimmed;
        if (trimmed.startsWith('//')) return proxyPrefix + 'https:' + trimmed;
        const resolved = resolveUrl(trimmed);
        if (!resolved || !(resolved.startsWith('http://') || resolved.startsWith('https://'))) return value;
        return proxyPrefix + resolved;
    }

    function proxifySrcset(value) {
        if (typeof value !== 'string' || !value.trim()) return value;
        return value.split(',').map((entry) => {
            const part = entry.trim();
            if (!part) return part;
            const wsIdx = part.search(/\s/);
            if (wsIdx === -1) return proxify(part);
            const urlPart = part.slice(0, wsIdx);
            const desc = part.slice(wsIdx);
            return proxify(urlPart) + desc;
        }).join(', ');
    }

    function proxifyCssUrls(css) {
        if (typeof css !== 'string' || !css.includes('url(')) return css;
        return css.replace(/url\(\s*(['"]?)([^'")]+)\\1\s*\)/gi, (m, q, val) => {
            const v = val.trim();
            if (!v || isIgnored(v)) return m;
            return 'url(' + q + proxify(v) + q + ')';
        });
    }

    function navigateInFrame(value, replace) {
        const raw = String(value ?? '');
        if (/^#/.test(raw)) {
            realLocation.hash = raw;
            return;
        }
        const resolved = resolveUrl(raw);
        if (!resolved) return;
        if (/^javascript:/i.test(raw)) return;
        const target = proxify(resolved);
        if (replace) realLocation.replace(target);
        else realLocation.assign(target);
    }

    // ---- Virtual Location & Frame Globals ----
    const locProxy = new Proxy(realLocation, {
        get(_target, prop) {
            const u = getCurrentUrlObj();
            switch (prop) {
                case 'href': return u.href;
                case 'origin': return u.origin;
                case 'protocol': return u.protocol;
                case 'host': return u.host;
                case 'hostname': return u.hostname;
                case 'port': return u.port;
                case 'pathname': return u.pathname;
                case 'search': return u.search;
                case 'hash': return u.hash;
                case 'toString': return () => u.href;
                case 'valueOf': return () => u.href;
                case 'assign': return (url) => navigateInFrame(url, false);
                case 'replace': return (url) => navigateInFrame(url, true);
                case 'reload': return () => realLocation.reload();
                case 'ancestorOrigins': return { length: 0, contains: () => false, item: () => null };
                case Symbol.toPrimitive: return () => u.href;
                default: {
                    const v = realLocation[prop];
                    return typeof v === 'function' ? v.bind(realLocation) : v;
                }
            }
        },
        set(_target, prop, value) {
            const u = getCurrentUrlObj();
            if (prop === 'href') { navigateInFrame(value, false); return true; }
            if (prop === 'hash') { realLocation.hash = String(value); return true; }
            if (prop === 'search') { u.search = String(value); navigateInFrame(u.href, false); return true; }
            if (prop === 'pathname') { u.pathname = String(value); navigateInFrame(u.href, false); return true; }
            if (prop === 'host') { u.host = String(value); navigateInFrame(u.href, false); return true; }
            if (prop === 'hostname') { u.hostname = String(value); navigateInFrame(u.href, false); return true; }
            if (prop === 'protocol') { u.protocol = String(value); navigateInFrame(u.href, false); return true; }
            return true;
        },
    });

    try {
        Object.defineProperty(window, '__gwTop', { get: () => virtualTop, set: () => {}, configurable: false });
        Object.defineProperty(window, '__gwParent', { get: () => virtualParent, set: () => {}, configurable: false });
        Object.defineProperty(window, '__gwFrameEl', { get: () => virtualFrameEl, set: () => {}, configurable: false });
        Object.defineProperty(window, '__gwLoc', {
            get: () => locProxy,
            set: (v) => navigateInFrame(v, false),
            configurable: false,
        });
    } catch {}

    // Virtualize document metadata getters so SPA routers & SDKs see real origin/URL.
    function patchDocGetter(prop, getter) {
        try {
            Object.defineProperty(Document.prototype, prop, { get: getter, configurable: true });
        } catch {}
    }
    patchDocGetter('URL', () => getCurrentUrl());
    patchDocGetter('documentURI', () => getCurrentUrl());
    patchDocGetter('baseURI', () => getCurrentUrl());
    patchDocGetter('domain', () => getCurrentUrlObj().hostname);
    patchDocGetter('referrer', () => {
        try {
            const raw = Object.getOwnPropertyDescriptor(Document.prototype, 'referrer')?.get?.call(document) || '';
            return raw ? unwrap(raw) : '';
        } catch {
            return '';
        }
    });

    // Notify Gateway shell that the page started loading.
    if (isTopTabFrame && realParent !== window) {
        shellNotify({ type: 'ENGINE_PAGE_START', url: realLocation.href }, realLocation.origin);
    }

    // ---- Sync History API cleanly ----
    realHistory.pushState = function (state, unused, url) {
        let next = url;
        if (url !== undefined && url !== null && String(url) !== '') {
            next = proxify(String(url));
        }
        const res = realPushState(state, unused, next);
        if (isTopTabFrame) shellNotify({ type: 'ENGINE_URL', target: getCurrentUrl() }, '*');
        return res;
    };
    realHistory.replaceState = function (state, unused, url) {
        let next = url;
        if (url !== undefined && url !== null && String(url) !== '') {
            next = proxify(String(url));
        }
        const res = realReplaceState(state, unused, next);
        if (isTopTabFrame) shellNotify({ type: 'ENGINE_URL', target: getCurrentUrl() }, '*');
        return res;
    };
    window.addEventListener('popstate', () => {
        if (isTopTabFrame) shellNotify({ type: 'ENGINE_URL', target: getCurrentUrl() }, '*');
    });

    // Keep iframe URL normalized if server redirected transparently
    if (realLocation.pathname.startsWith(proxyPrefix) && unwrap(realLocation.href) !== initialUrl) {
        try {
            realReplaceState(realHistory.state, '', proxyPrefix + initialUrl);
        } catch {}
    }

    // ---- Window.open: allow genuine user-activated popups inside new Gateway tabs,
    // and return a harmless dummy window for blocked pop-unders so Play-button JS doesn't crash ----
    function makeDummyWindow() {
        const noop = () => {};
        const dummyDoc = { open: noop, write: noop, writeln: noop, close: noop };
        return {
            closed: false,
            opener: window,
            focus: noop,
            blur: noop,
            close: noop,
            postMessage: noop,
            document: dummyDoc,
            location: { set href(v) { navigateInFrame(v, false); }, assign: noop, replace: noop },
        };
    }

    window.open = function (url, target, _features) {
        const isActive = navigator.userActivation ? navigator.userActivation.isActive : false;
        if (!url || !isActive) return makeDummyWindow();
        const resolved = resolveUrl(String(url));
        if (!resolved || !(resolved.startsWith('http://') || resolved.startsWith('https://'))) return makeDummyWindow();
        if (target === '_self' || target === '_top' || target === '_parent') {
            navigateInFrame(resolved, false);
            return window;
        }
        shellNotify({ type: 'ENGINE_NEW_TAB', target: resolved, activate: true }, '*');
        return makeDummyWindow();
    };
    void realOpen;

    // ---- Block proxied sites from hijacking Gateway's own Service Worker ----
    if (navigator.serviceWorker) {
        try {
            Object.defineProperty(navigator.serviceWorker, 'register', {
                value: () => Promise.reject(new DOMException('Service Worker registration disabled in Gateway frame', 'SecurityError')),
                configurable: true,
            });
            Object.defineProperty(navigator.serviceWorker, 'getRegistrations', {
                value: () => Promise.resolve([]),
                configurable: true,
            });
            Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
                value: () => Promise.resolve(undefined),
                configurable: true,
            });
        } catch {}
    }

    // ---- Prototype-level DOM URL Attribute & Property Hooks ----
    const URL_ATTRS = new Set([
        'src', 'href', 'action', 'poster', 'data', 'formaction',
        'data-src', 'data-lazy-src', 'data-original', 'data-thumb', 'data-poster', 'data-bg', 'data-background', 'data-background-image', 'data-image', 'data-echo',
    ]);
    const SRCSET_ATTRS = new Set(['srcset', 'imagesrcset', 'data-srcset']);

    Element.prototype.setAttribute = function (name, value) {
        const lower = String(name).toLowerCase();
        if (typeof value === 'string') {
            if (lower === 'integrity' || lower === 'nonce' || lower === 'referrerpolicy') return;
            if (URL_ATTRS.has(lower)) {
                return realSetAttribute.call(this, name, proxify(value));
            }
            if (SRCSET_ATTRS.has(lower)) {
                return realSetAttribute.call(this, name, proxifySrcset(value));
            }
            if (lower === 'style' && value.includes('url(')) {
                return realSetAttribute.call(this, name, proxifyCssUrls(value));
            }
        }
        return realSetAttribute.call(this, name, value);
    };

    // Hook JS-assigned style.backgroundImage / style.background / style.setProperty (common for thumbnails!)
    try {
        const styleProto = CSSStyleDeclaration.prototype;
        const origSetProp = styleProto.setProperty;
        styleProto.setProperty = function (prop, value, priority) {
            const nextVal = typeof value === 'string' && value.includes('url(') ? proxifyCssUrls(value) : value;
            return origSetProp.call(this, prop, nextVal, priority);
        };
        for (const cssProp of ['backgroundImage', 'background', 'listStyleImage', 'borderImageSource', 'maskImage', 'webkitMaskImage']) {
            const d = Object.getOwnPropertyDescriptor(styleProto, cssProp);
            if (d?.set && d.configurable) {
                Object.defineProperty(styleProto, cssProp, {
                    configurable: true,
                    enumerable: d.enumerable,
                    get: d.get,
                    set(v) {
                        return d.set.call(this, typeof v === 'string' && v.includes('url(') ? proxifyCssUrls(v) : v);
                    },
                });
            }
        }
    } catch {}

    Element.prototype.setAttributeNS = function (ns, name, value) {
        const lower = String(name).toLowerCase();
        if (typeof value === 'string' && (URL_ATTRS.has(lower) || lower === 'xlink:href')) {
            return realSetAttributeNS.call(this, ns, name, proxify(value));
        }
        return realSetAttributeNS.call(this, ns, name, value);
    };

    function patchUrlProp(Proto, prop, isSrcset) {
        if (!Proto) return;
        const desc = Object.getOwnPropertyDescriptor(Proto, prop);
        if (!desc || !desc.set || !desc.configurable) return;
        Object.defineProperty(Proto, prop, {
            configurable: true,
            enumerable: desc.enumerable,
            get() {
                const raw = desc.get ? desc.get.call(this) : (this.getAttribute(prop) || '');
                if (!raw || typeof raw !== 'string') return raw;
                if (isSrcset) return raw;
                return unwrap(raw);
            },
            set(value) {
                if (typeof value !== 'string') return desc.set.call(this, value);
                const next = isSrcset ? proxifySrcset(value) : proxify(value);
                return desc.set.call(this, next);
            },
        });
    }

    patchUrlProp(window.HTMLScriptElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLImageElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLImageElement?.prototype, 'srcset', true);
    patchUrlProp(window.HTMLSourceElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLSourceElement?.prototype, 'srcset', true);
    patchUrlProp(window.HTMLIFrameElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLMediaElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLVideoElement?.prototype, 'poster', false);
    patchUrlProp(window.HTMLLinkElement?.prototype, 'href', false);
    patchUrlProp(window.HTMLAnchorElement?.prototype, 'href', false);
    patchUrlProp(window.HTMLAreaElement?.prototype, 'href', false);
    patchUrlProp(window.HTMLFormElement?.prototype, 'action', false);
    patchUrlProp(window.HTMLEmbedElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLObjectElement?.prototype, 'data', false);
    patchUrlProp(window.HTMLTrackElement?.prototype, 'src', false);
    patchUrlProp(window.HTMLButtonElement?.prototype, 'formAction', false);
    patchUrlProp(window.HTMLInputElement?.prototype, 'formAction', false);

    // Strip integrity property setter so dynamic scripts can always execute after rewriting
    if (window.HTMLScriptElement?.prototype) {
        try {
            Object.defineProperty(HTMLScriptElement.prototype, 'integrity', {
                get: () => '',
                set: () => {},
                configurable: true,
            });
        } catch {}
    }

    // ---- Network API Hooks ----
    window.fetch = function (input, init) {
        let nextInput = input;
        let nextInit = init;
        if (nextInit && typeof nextInit === 'object' && 'integrity' in nextInit) {
            nextInit = Object.assign({}, nextInit);
            delete nextInit.integrity;
        }
        if (typeof nextInput === 'string') {
            nextInput = proxify(nextInput);
        } else if (nextInput instanceof URL) {
            nextInput = proxify(nextInput.href);
        } else if (nextInput instanceof Request) {
            const targetUrl = proxify(nextInput.url);
            if (targetUrl !== nextInput.url) {
                try {
                    const reqInit = {
                        method: nextInput.method,
                        headers: nextInput.headers,
                        cache: nextInput.cache,
                        credentials: nextInput.credentials,
                        mode: 'same-origin',
                        redirect: nextInput.redirect,
                        referrer: nextInput.referrer,
                        signal: nextInput.signal,
                    };
                    if (nextInput.method !== 'GET' && nextInput.method !== 'HEAD') {
                        reqInit.body = nextInput.clone().body;
                    }
                    nextInput = new Request(targetUrl, reqInit);
                } catch {
                    try { nextInput = new Request(targetUrl, nextInput); } catch {}
                }
            }
        }
        return realFetch(nextInput, nextInit);
    };

    // Unwrap Response.prototype.url so SDK origin/path checks see upstream URL
    try {
        const resUrlDesc = Object.getOwnPropertyDescriptor(Response.prototype, 'url');
        if (resUrlDesc?.get && resUrlDesc.configurable) {
            Object.defineProperty(Response.prototype, 'url', {
                configurable: true,
                get() {
                    const raw = resUrlDesc.get.call(this);
                    return raw ? unwrap(raw) : raw;
                },
            });
        }
    } catch {}

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        let nextUrl = url;
        if (typeof url === 'string') nextUrl = proxify(url);
        else if (url instanceof URL) nextUrl = proxify(url.href);
        return realXHROpen.call(this, method, nextUrl, ...rest);
    };

    try {
        const xhrUrlDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseURL');
        if (xhrUrlDesc?.get && xhrUrlDesc.configurable) {
            Object.defineProperty(XMLHttpRequest.prototype, 'responseURL', {
                configurable: true,
                get() {
                    const raw = xhrUrlDesc.get.call(this);
                    return raw ? unwrap(raw) : raw;
                },
            });
        }
    } catch {}

    if (realSendBeacon) {
        navigator.sendBeacon = function (url, data) {
            const next = url instanceof URL ? proxify(url.href) : proxify(String(url));
            return realSendBeacon(next, data);
        };
    }

    if (typeof realEventSource === 'function') {
        window.EventSource = function (url, config) {
            const next = url instanceof URL ? proxify(url.href) : proxify(String(url));
            return new realEventSource(next, config);
        };
        window.EventSource.prototype = realEventSource.prototype;
        Object.assign(window.EventSource, realEventSource);
    }

    if (typeof realWorker === 'function') {
        window.Worker = function (url, options) {
            const raw = url instanceof URL ? url.href : String(url);
            const next = /^(?:blob:|data:)/i.test(raw) ? url : proxify(raw);
            return new realWorker(next, options);
        };
        window.Worker.prototype = realWorker.prototype;
    }

    if (typeof realSharedWorker === 'function') {
        window.SharedWorker = function (url, options) {
            const raw = url instanceof URL ? url.href : String(url);
            const next = /^(?:blob:|data:)/i.test(raw) ? url : proxify(raw);
            return new realSharedWorker(next, options);
        };
        window.SharedWorker.prototype = realSharedWorker.prototype;
    }

    // ---- MutationObserver: fix dynamically injected innerHTML / DOMParser / cloneNode markup ----
    function rewriteElementAttrs(el) {
        if (!el || el.nodeType !== 1) return;
        const tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'IMG' || tag === 'IFRAME' || tag === 'SOURCE' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'EMBED' || tag === 'TRACK') {
            const s = el.getAttribute('src');
            if (s && !isIgnored(s) && !s.startsWith(proxyPrefix) && !systemPrefixes.some((p) => s.startsWith(p))) {
                realSetAttribute.call(el, 'src', proxify(s));
            }
        }
        if (tag === 'IMG' || tag === 'SOURCE' || tag === 'LINK') {
            const ss = el.getAttribute('srcset');
            if (ss && !ss.includes(proxyPrefix)) {
                realSetAttribute.call(el, 'srcset', proxifySrcset(ss));
            }
        }
        if (tag === 'LINK' || tag === 'A' || tag === 'AREA') {
            const h = el.getAttribute('href');
            if (h && !isIgnored(h) && !h.startsWith(proxyPrefix) && !systemPrefixes.some((p) => h.startsWith(p))) {
                realSetAttribute.call(el, 'href', proxify(h));
            }
        }
        if (tag === 'VIDEO') {
            const p = el.getAttribute('poster');
            if (p && !isIgnored(p) && !p.startsWith(proxyPrefix)) {
                realSetAttribute.call(el, 'poster', proxify(p));
            }
        }
        if (tag === 'FORM') {
            const a = el.getAttribute('action');
            if (a && !isIgnored(a) && !a.startsWith(proxyPrefix)) {
                realSetAttribute.call(el, 'action', proxify(a));
            }
        }
        if (tag === 'OBJECT') {
            const d = el.getAttribute('data');
            if (d && !isIgnored(d) && !d.startsWith(proxyPrefix)) {
                realSetAttribute.call(el, 'data', proxify(d));
            }
        }
        for (const attr of ['data-src', 'data-lazy-src', 'data-original', 'data-thumb', 'data-poster', 'data-bg', 'data-background', 'data-background-image', 'data-image', 'data-echo']) {
            const dv = el.getAttribute(attr);
            if (dv && !isIgnored(dv) && !dv.startsWith(proxyPrefix) && !systemPrefixes.some((p) => dv.startsWith(p))) {
                realSetAttribute.call(el, attr, proxify(dv));
            }
        }
        const dss = el.getAttribute('data-srcset');
        if (dss && !dss.includes(proxyPrefix)) {
            realSetAttribute.call(el, 'data-srcset', proxifySrcset(dss));
        }
        const st = el.getAttribute('style');
        if (st && st.includes('url(') && !st.includes(proxyPrefix)) {
            realSetAttribute.call(el, 'style', proxifyCssUrls(st));
        }
    }

    const DYNAMIC_SEL = 'img, source, script, iframe, video, audio, link, a[href], form[action], embed, object, track, [data-src], [data-original], [data-thumb], [data-bg], [style*="url("]';
    try {
        new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'attributes') {
                    rewriteElementAttrs(m.target);
                } else {
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        rewriteElementAttrs(node);
                        if (node.querySelectorAll) {
                            node.querySelectorAll(DYNAMIC_SEL).forEach(rewriteElementAttrs);
                        }
                    }
                }
            }
        }).observe(document, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['src', 'srcset', 'href', 'action', 'poster', 'data', 'style', 'data-src', 'data-lazy-src', 'data-original', 'data-thumb', 'data-bg', 'data-srcset'],
        });
    } catch {}

    // ---- Shell Navigation, Shortcuts & Touch Long-Press ----
    window.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && ['t', 'w', 'Tab'].includes(event.key)) {
            event.preventDefault();
            shellNotify({ type: 'ENGINE_SHORTCUT', key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey }, '*');
        }
    });

    let linkPress;
    let heldLink;
    function cancelLinkPress() {
        if (linkPress) clearTimeout(linkPress.timer);
        linkPress = null;
    }
    function showLinkActions() {
        if (!linkPress) return;
        const { link, pointerId } = linkPress;
        cancelLinkPress();
        const href = link.getAttribute('href')?.trim();
        if (!link.isConnected || !href || /^(?:data:|blob:|javascript:)/i.test(href)) return;
        const target = resolveUrl(href);
        if (!target || !(target.startsWith('https://') || target.startsWith('http://'))) return;
        heldLink = { link, pointerId };
        shellNotify({ type: 'ENGINE_LINK_ACTIONS', target }, realLocation.origin);
    }

    document.addEventListener('pointerdown', (event) => {
        cancelLinkPress();
        heldLink = null;
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        const link = event.target.closest?.('a[href]:not([download])');
        if (!link) return;
        linkPress = { link, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(showLinkActions, 500) };
    }, true);
    document.addEventListener('pointermove', (event) => {
        if (linkPress?.pointerId === event.pointerId && Math.hypot(event.clientX - linkPress.x, event.clientY - linkPress.y) > 10) {
            cancelLinkPress();
        }
    }, true);
    for (const type of ['pointerup', 'pointercancel']) {
        document.addEventListener(type, (event) => {
            if (linkPress?.pointerId === event.pointerId) cancelLinkPress();
        }, true);
    }
    document.addEventListener('contextmenu', (event) => {
        const link = event.target.closest?.('a[href]');
        if (!link || (linkPress?.link !== link && heldLink?.link !== link)) return;
        if (event.pointerType && event.pointerType !== 'touch') return;
        showLinkActions();
        if (heldLink?.link === link) event.preventDefault();
    }, true);
    document.addEventListener('click', (event) => {
        if (!heldLink || !event.detail || event.target.closest?.('a') !== heldLink.link) return;
        if (event.pointerType && (event.pointerType !== 'touch' || event.pointerId !== heldLink.pointerId)) return;
        heldLink = null;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    document.addEventListener('click', (event) => {
        if (event.isTrusted) return;
        const link = event.target.closest?.('a[href]');
        if (link && (link.target.toLowerCase() === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);

    document.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.altKey) return;
        const link = event.target.closest?.('a');
        if (!link || !link.hasAttribute('href') || link.hasAttribute('download')) return;
        const href = link.getAttribute('href');
        if (isIgnored(href)) return;
        event.preventDefault();
        const target = resolveUrl(href);
        if (!target) return;
        const linkTarget = (link.getAttribute('target') || '').toLowerCase();
        if (event.ctrlKey || event.metaKey || event.shiftKey || linkTarget === '_blank') {
            shellNotify({ type: 'ENGINE_NEW_TAB', target, activate: event.shiftKey || (!event.ctrlKey && !event.metaKey) }, '*');
        } else {
            shellNotify({ type: 'ENGINE_NAV', target }, '*');
        }
    });

    document.addEventListener('auxclick', (event) => {
        if (event.defaultPrevented || event.button !== 1) return;
        const link = event.target.closest?.('a[href]');
        if (!link || link.hasAttribute('download') || isIgnored(link.getAttribute('href'))) return;
        const target = resolveUrl(link.getAttribute('href'));
        if (target) {
            event.preventDefault();
            shellNotify({ type: 'ENGINE_NEW_TAB', target, activate: event.shiftKey }, '*');
        }
    });

    document.addEventListener('submit', (event) => {
        const form = event.target.closest?.('form');
        if (!form || event.defaultPrevented) return;
        const method = (form.getAttribute('method') || 'get').toLowerCase();
        const rawAction = form.getAttribute('action') || '';
        const resolvedAction = resolveUrl(rawAction || getCurrentUrl());
        if (!resolvedAction) return;
        if (method === 'get') {
            event.preventDefault();
            try {
                const action = new URL(resolvedAction);
                const params = new URLSearchParams(new FormData(form));
                params.forEach((value, key) => action.searchParams.set(key, String(value)));
                if ((form.getAttribute('target') || '').toLowerCase() === '_blank') {
                    shellNotify({ type: 'ENGINE_NEW_TAB', target: action.href, activate: true }, '*');
                } else {
                    shellNotify({ type: 'ENGINE_NAV', target: action.href }, '*');
                }
            } catch {}
        } else {
            realSetAttribute.call(form, 'action', proxify(resolvedAction));
            if (['_top', '_parent'].includes((form.getAttribute('target') || '').toLowerCase())) {
                realSetAttribute.call(form, 'target', '_self');
            }
        }
    });
})();
</script>`;
}
