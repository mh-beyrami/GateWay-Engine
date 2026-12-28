import http from 'node:http';
import https from 'node:https';
import { Request, RequestHandler, Response } from 'express';
import { createProxyMiddleware, responseInterceptor } from 'http-proxy-middleware';
import { envConfig } from '../config/env.config.js';
import { isBlockedAdUrl } from '../utils/ad-blocker.js';
import { connectionIssue, invalidAddress, isDocumentRequest, renderGatewayError, upstreamIssue } from '../utils/gateway-error.js';
import { isJsContentType, rewriteJavaScript } from './js-rewriter.js';
import { getInjectedRuntimeScript, SYSTEM_PREFIXES } from './runtime-shim.js';

const proxiedPath = '/__p/';
const desktopUserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const interactiveErrorStatuses = new Set([401, 403, 429]);
const documentResponseTimeout = 25_000;
const maxJsRewriteBytes = 5 * 1024 * 1024;

const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30_000 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30_000, rejectUnauthorized: false });

const removedHeaders = [
    'content-security-policy',
    'content-security-policy-report-only',
    'x-content-security-policy',
    'x-webkit-csp',
    'x-frame-options',
    'x-content-type-options',
    'cross-origin-resource-policy',
    'cross-origin-embedder-policy',
    'cross-origin-opener-policy',
    'origin-agent-cluster',
    'permissions-policy',
    'feature-policy',
    'document-policy',
    'strict-transport-security',
    'clear-site-data',
    'service-worker-allowed',
    'report-to',
    'nel',
    'access-control-allow-origin',
    'access-control-allow-credentials',
    'attribution-reporting-register-source',
    'attribution-reporting-register-trigger',
    'attribution-reporting-info',
];

const vercelProxyHeaders = [
    'x-forwarded-for',
    'x-forwarded-host',
    'x-forwarded-proto',
    'x-vercel-id',
    'x-vercel-forwarded-for',
    'x-real-ip',
    'forwarded',
    'via',
];

const normalizeTargetString = (raw: string): string => {
    let clean = raw.trim();
    if (clean.startsWith('//')) clean = `https:${clean}`;
    return clean.replace(/^(https?):\/(?!\/)/i, '$1://');
};

const getTargetUrl = (req: Request): URL | null => {
    const rawPart = (req.originalUrl || req.url || '').replace(/^\/__p\//, '');
    const encodedTarget = normalizeTargetString(rawPart);
    try {
        const target = new URL(encodedTarget);
        if (target.protocol === 'http:' || target.protocol === 'https:') return target;
    } catch {}

    const referer = req.headers.referer ?? '';
    const match = referer.match(/\/__p\/(https?:\/\/[^/\s?#]+)/i);
    if (!match) return null;

    try {
        const refOrigin = new URL(match[1]);
        if (rawPart && !/^https?:/i.test(rawPart)) {
            return new URL(rawPart.startsWith('/') ? rawPart : `/${rawPart}`, refOrigin.origin);
        }
        return refOrigin;
    } catch {
        return null;
    }
};

export const validateProxyNavigation: RequestHandler = (req, res, next) => {
    if (isDocumentRequest(req) && !getTargetUrl(req)) {
        renderGatewayError(res, 400, invalidAddress);
        return;
    }
    next();
};

const proxifyResource = (value: string, base: URL): string => {
    const decoded = String(value || '')
        .replace(/&amp;/gi, '&')
        .trim();
    if (
        !decoded ||
        /^(?:data:|blob:|javascript:|mailto:|tel:|about:|#)/i.test(decoded) ||
        SYSTEM_PREFIXES.some((prefix) => decoded.startsWith(prefix))
    ) {
        return value;
    }
    try {
        const clean = decoded.startsWith('//') ? `https:${decoded}` : decoded;
        const resolved = new URL(clean, base);
        return resolved.protocol === 'http:' || resolved.protocol === 'https:'
            ? `${proxiedPath}${resolved.href}`
            : value;
    } catch {
        return value;
    }
};

const rewriteSrcset = (value: string, base: URL): string =>
    value
        .split(',')
        .map((entry) => {
            const trimmed = entry.trim();
            if (!trimmed) return trimmed;
            const wsIdx = trimmed.search(/\s/);
            if (wsIdx === -1) return proxifyResource(trimmed, base);
            return proxifyResource(trimmed.slice(0, wsIdx), base) + trimmed.slice(wsIdx);
        })
        .join(', ');

const rewriteCssUrls = (css: string, target: URL): string =>
    css
        .replace(/url\(\s*(['"]?)([^'"\)]*)\1\s*\)/gi, (match, quote: string, value: string) => {
            const path = value.trim();
            return path ? `url(${quote}${proxifyResource(path, target)}${quote})` : match;
        })
        .replace(
            /(@import\s+)(['"])([^'"]+)\2/gi,
            (_match, prefix: string, quote: string, value: string) =>
                `${prefix}${quote}${proxifyResource(value, target)}${quote}`
        );

const rewriteImportMapJson = (rawJson: string, base: URL): string => {
    try {
        const parsed = JSON.parse(rawJson);
        if (parsed.imports && typeof parsed.imports === 'object') {
            for (const [k, v] of Object.entries(parsed.imports)) {
                if (typeof v === 'string') parsed.imports[k] = proxifyResource(v, base);
            }
        }
        if (parsed.scopes && typeof parsed.scopes === 'object') {
            const nextScopes: Record<string, Record<string, string>> = {};
            for (const [scopeKey, map] of Object.entries(parsed.scopes)) {
                const newScopeKey = proxifyResource(scopeKey, base);
                const nextMap: Record<string, string> = {};
                if (map && typeof map === 'object') {
                    for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
                        nextMap[k] = typeof v === 'string' ? proxifyResource(v, base) : String(v);
                    }
                }
                nextScopes[newScopeKey] = nextMap;
            }
            parsed.scopes = nextScopes;
        }
        return JSON.stringify(parsed);
    } catch {
        return rawJson;
    }
};

const rewriteHtmlPaths = (html: string, target: URL): string => {
    // Extract <base href="..."> if present and strip it so relative links resolve accurately
    let effectiveBase = target;
    const baseMatch = html.match(/<base\b[^>]*\bhref\s*=\s*(['"])(.*?)\1[^>]*>/i);
    if (baseMatch?.[2]) {
        try {
            effectiveBase = new URL(baseMatch[2].trim(), target);
        } catch {}
    }

    let result = html
        .replace(/<base\b[^>]*>/gi, '')
        .replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy(?:-report-only)?["']?[^>]*>/gi, '')
        .replace(/<meta[^>]+name\s*=\s*["']?referrer["']?[^>]*>/gi, '')
        .replace(/\bping\s*=\s*(["']).*?\1/gi, '')
        .replace(/\bintegrity\s*=\s*(["']).*?\1/gi, '')
        .replace(/\bnonce\s*=\s*(["']).*?\1/gi, '')
        .replace(/\breferrerpolicy\s*=\s*(["']).*?\1/gi, '')
        .replace(/\bcrossorigin(?:\s*=\s*(["']).*?\1)?/gi, '');

    // Rewrite URL attributes (including lazy-loaded thumbnail attributes)
    result = result.replace(
        /(\s(?:src|href|action|formaction|poster|data-src|data-lazy-src|data-original|data-thumb|data-poster|data-bg|data-background|data-background-image|data-image|data-echo)\s*=\s*)(["'])\s*([^"']*?)\s*\2/gi,
        (match, prefix: string, quote: string, val: string) => {
            if (!val || /^(?:data:|blob:|javascript:|mailto:|tel:|about:|#)/i.test(val)) return match;
            if (SYSTEM_PREFIXES.some((p) => val.startsWith(p))) return match;
            return `${prefix}${quote}${proxifyResource(val, effectiveBase)}${quote}`;
        }
    );

    // Rewrite srcset and imagesrcset
    result = result.replace(
        /(\s(?:srcset|imagesrcset|data-srcset)\s*=\s*)(["'])([^"']*?)\2/gi,
        (_match, prefix: string, quote: string, val: string) =>
            `${prefix}${quote}${rewriteSrcset(val, effectiveBase)}${quote}`
    );

    // Rewrite inline style="...url(...)..."
    result = result.replace(
        /(\sstyle\s*=\s*)(["'])([^"']*?url\([^"']*?)\2/gi,
        (_match, prefix: string, quote: string, css: string) =>
            `${prefix}${quote}${rewriteCssUrls(css, effectiveBase)}${quote}`
    );

    // Rewrite inline <script> blocks (JS, importmap, Next.js RSC Flight chunks)
    result = result.replace(
        /(<script\b([^>]*)>)([\s\S]*?)(<\/script\s*>)/gi,
        (full, open: string, attrs: string, body: string, close: string) => {
            if (!body || !body.trim()) return full;
            if (/data-gw-runtime/i.test(attrs)) return full;
            const typeMatch = attrs.match(/\btype\s*=\s*(?:["']([^"']*)["']|([^\s>]+))/i);
            const scriptType = (typeMatch?.[1] || typeMatch?.[2] || '').trim().toLowerCase();

            if (scriptType === 'importmap') {
                return open + rewriteImportMapJson(body, effectiveBase) + close;
            }
            if (
                scriptType &&
                scriptType !== 'text/javascript' &&
                scriptType !== 'application/javascript' &&
                scriptType !== 'application/ecmascript' &&
                scriptType !== 'module'
            ) {
                return full;
            }

            let nextBody = body;
            if (nextBody.includes('self.__next_f.push')) {
                nextBody = nextBody.replace(
                    /(["'])\/_next\/static\/chunks\//g,
                    `$1${proxiedPath}${effectiveBase.origin}/_next/static/chunks/`
                );
            }
            nextBody = rewriteJavaScript(nextBody, effectiveBase);
            return open + nextBody + close;
        }
    );

    // Rewrite <meta http-equiv="refresh" content="0; url=...">
    result = result.replace(
        /(<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["'][^"']*?\burl\s*=\s*)([^"'\s>]+)([^"']*["'][^>]*>)/gi,
        (_match, pre: string, urlVal: string, post: string) =>
            `${pre}${proxifyResource(urlVal, effectiveBase)}${post}`
    );

    return result;
};

const rewriteResponse = (html: string, target: URL): string => {
    const withoutAdScripts = html.replace(
        /<script\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>\s*<\/script\s*>/gi,
        (tag, _quote: string, src: string) => {
            try {
                return isBlockedAdUrl(new URL(src, target).href) ? '' : tag;
            } catch {
                return tag;
            }
        }
    );

    const rewritten = rewriteHtmlPaths(withoutAdScripts, target).replace(
        /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi,
        (_match, open: string, css: string, close: string) => open + rewriteCssUrls(css, target) + close
    );

    const fontInjection = `
<style>
#myAdBanner, ins.adsbygoogle, ins[id="1085018"], [data-ad-slot] { display: none !important; }
@media (any-pointer: coarse) {
    a[href]:not([download], [href=""], [href^="mailto:" i], [href^="tel:" i], [href^="data:" i], [href^="blob:" i], [href^="javascript:" i]) {
        -webkit-touch-callout: none;
    }
}
@font-face {
    font-family: 'Gateway Vazirmatn';
    src: url('/__static/fonts/vazirmatn-arabic-wght-normal.woff2') format('woff2');
    font-style: normal;
    font-weight: 100 900;
    font-display: swap;
    unicode-range: U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08FF, U+FB50-FDFF, U+FE70-FEFC;
}
</style>
<script defer src="/__static/js/persian-font.js"></script>`;
    const injection = getInjectedRuntimeScript(target.href) + fontInjection;

    if (/<head\b[^>]*>/i.test(rewritten)) return rewritten.replace(/(<head\b[^>]*>)/i, `$1\n${injection}`);
    if (/<html\b[^>]*>/i.test(rewritten)) return rewritten.replace(/(<html\b[^>]*>)/i, `$1\n<head>${injection}</head>`);
    return `${injection}\n${rewritten}`;
};

const rewriteCookies = (value: string | string[], isHttp: boolean): string[] =>
    (Array.isArray(value) ? value : [value]).map((cookie) => {
        let next = cookie
            .replace(/;\s*domain=[^;]*/gi, '')
            .replace(/;\s*path=[^;]*/gi, '; Path=/');
        if (isHttp) {
            next = next
                .replace(/;\s*secure\b/gi, '')
                .replace(/;\s*samesite\s*=\s*none/gi, '; SameSite=Lax');
        }
        return next;
    });

const applyCorsHeaders = (req: Request, expressRes: Response) => {
    const reqOrigin = req.headers.origin;
    if (reqOrigin && reqOrigin !== 'null') {
        expressRes.setHeader('Access-Control-Allow-Origin', reqOrigin);
        expressRes.setHeader('Access-Control-Allow-Credentials', 'true');
        expressRes.setHeader('Vary', 'Origin');
    } else {
        expressRes.setHeader('Access-Control-Allow-Origin', '*');
    }
};

const isM3u8Response = (target: URL, contentType: string): boolean =>
    contentType.includes('mpegurl') || /\.m3u8(?:[?#]|$)/i.test(target.pathname + target.search);

const rewriteM3u8 = (playlist: string, target: URL): string =>
    playlist
        .split(/\r?\n/)
        .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
                return line.replace(/\bURI\s*=\s*"([^"]+)"/gi, (_m, uri: string) => `URI="${proxifyResource(uri, target)}"`);
            }
            return proxifyResource(trimmed, target);
        })
        .join('\n');

const interceptTextResponse = responseInterceptor(async (responseBuffer, proxyRes, req: Request, res) => {
    const target = getTargetUrl(req);
    if (!target) return responseBuffer;

    const expressRes = res as Response;
    removedHeaders.forEach((header) => expressRes.removeHeader(header));
    applyCorsHeaders(req, expressRes);

    const isHttp = req.protocol === 'http';
    if (proxyRes.headers['set-cookie']) {
        expressRes.setHeader('set-cookie', rewriteCookies(proxyRes.headers['set-cookie'], isHttp));
    }

    const contentType = String(proxyRes.headers['content-type'] ?? '').toLowerCase();
    if (contentType.includes('text/html')) {
        expressRes.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        return Buffer.from(rewriteResponse(responseBuffer.toString('utf8'), target), 'utf8');
    }
    if (isM3u8Response(target, contentType)) {
        return Buffer.from(rewriteM3u8(responseBuffer.toString('utf8'), target), 'utf8');
    }
    if (isJsContentType(contentType)) {
        if (responseBuffer.byteLength > maxJsRewriteBytes) {
            return responseBuffer;
        }
        return Buffer.from(rewriteJavaScript(responseBuffer.toString('utf8'), target), 'utf8');
    }
    if (contentType.includes('text/css')) {
        return Buffer.from(rewriteCssUrls(responseBuffer.toString('utf8'), target), 'utf8');
    }
    return responseBuffer;
});

function parseCookieFlag(cookieHeader: string | undefined, key: string): string | null {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        if (part.slice(0, idx).trim() === key) return part.slice(idx + 1).trim();
    }
    return null;
}

function stripInternalCookies(cookieHeader: string): string {
    return cookieHeader
        .split(';')
        .map((c) => c.trim())
        .filter((c) => c && !c.startsWith('__gw_ua='))
        .join('; ');
}

function createProtocolProxy(agent: http.Agent | https.Agent) {
    return createProxyMiddleware({
        router: (req: Request) => getTargetUrl(req)?.origin ?? envConfig.defaultEngine,
        agent,
        changeOrigin: true,
        secure: false,
        selfHandleResponse: true,
        ws: true,
        pathRewrite: (path, req) => {
            const target = getTargetUrl(req);
            return target ? target.pathname + target.search : path;
        },
        on: {
            proxyReq: (proxyReq, req: Request) => {
                const target = getTargetUrl(req);
                if (!target) return;

                if (isDocumentRequest(req)) {
                    const deadline = setTimeout(() => {
                        proxyReq.destroy(Object.assign(new Error('Upstream response timed out'), { code: 'ETIMEDOUT' }));
                    }, documentResponseTimeout);
                    proxyReq.once('response', () => clearTimeout(deadline));
                    proxyReq.once('close', () => clearTimeout(deadline));
                }

                // Request compressed payloads so upstream->Gateway transfer is fast
                proxyReq.setHeader('Accept-Encoding', 'gzip, deflate, br');
                vercelProxyHeaders.forEach((h) => proxyReq.removeHeader(h));
                for (const name of Object.keys(req.headers)) {
                    if (
                        name.startsWith('sec-ch-ua') ||
                        name.startsWith('sec-fetch-') ||
                        name.startsWith('x-vercel-') ||
                        name === 'x-invocation-id'
                    ) {
                        proxyReq.removeHeader(name);
                    }
                }

                const cleanCookies = stripInternalCookies(req.headers.cookie ?? '');
                if (!cleanCookies || Buffer.byteLength(cleanCookies, 'utf8') > 4096) {
                    proxyReq.removeHeader('cookie');
                } else {
                    proxyReq.setHeader('cookie', cleanCookies);
                }

                let upstreamReferer = `${target.origin}/`;
                try {
                    const referer = new URL(req.headers.referer ?? '');
                    if (referer.host === req.headers.host && referer.pathname.startsWith(proxiedPath)) {
                        const original = new URL(normalizeTargetString(referer.pathname.slice(proxiedPath.length) + referer.search));
                        if (original.protocol === 'http:' || original.protocol === 'https:') {
                            upstreamReferer = original.href;
                        }
                    }
                } catch {}
                proxyReq.setHeader('Referer', upstreamReferer);
                if (req.headers.origin || !['GET', 'HEAD'].includes(req.method)) {
                    proxyReq.setHeader('Origin', new URL(upstreamReferer).origin);
                } else {
                    proxyReq.removeHeader('origin');
                }
                proxyReq.setHeader('Host', target.host);

                const uaMode = parseCookieFlag(req.headers.cookie, '__gw_ua');
                const clientUserAgent = req.get('user-agent') ?? '';
                if (uaMode === 'desktop') {
                    proxyReq.setHeader('User-Agent', desktopUserAgent);
                } else {
                    proxyReq.setHeader(
                        'User-Agent',
                        /Android|iPhone|iPad|iPod|Mobile/i.test(clientUserAgent) ? clientUserAgent : desktopUserAgent
                    );
                }
            },
            proxyRes: (proxyRes, req: Request, res) => {
                const target = getTargetUrl(req);
                const expressRes = res as Response;
                const status = proxyRes.statusCode ?? 200;
                const contentType = String(proxyRes.headers['content-type'] ?? '').toLowerCase();
                const isHttp = req.protocol === 'http';

                const interactiveError =
                    Boolean(proxyRes.headers['www-authenticate']) ||
                    proxyRes.headers['cf-mitigated'] === 'challenge' ||
                    (contentType.includes('text/html') && interactiveErrorStatuses.has(status));

                if (
                    target &&
                    status >= 400 &&
                    status < 600 &&
                    !interactiveError &&
                    !req.headers.range &&
                    req.method !== 'HEAD' &&
                    isDocumentRequest(req)
                ) {
                    proxyRes.on('error', () => {});
                    proxyRes.resume();
                    const cookies = proxyRes.headers['set-cookie'];
                    const retryAfter = proxyRes.headers['retry-after'];
                    if (cookies) expressRes.setHeader('set-cookie', rewriteCookies(cookies, isHttp));
                    if (retryAfter) expressRes.setHeader('retry-after', retryAfter);
                    renderGatewayError(expressRes, status, upstreamIssue(status), target);
                    return;
                }

                const shouldInterceptText =
                    target &&
                    req.method !== 'HEAD' &&
                    !req.headers.range &&
                    ((status >= 200 && status < 300 && status !== 204 && status !== 205 && status !== 206) || interactiveError) &&
                    (contentType.includes('text/html') ||
                        contentType.includes('text/css') ||
                        isM3u8Response(target, contentType) ||
                        isJsContentType(contentType));

                if (shouldInterceptText) {
                    void interceptTextResponse(proxyRes, req, res);
                    return;
                }

                expressRes.statusCode = status;
                for (const [name, value] of Object.entries(proxyRes.headers)) {
                    if (value === undefined || removedHeaders.includes(name) || name === 'transfer-encoding') continue;
                    if (name === 'set-cookie') {
                        expressRes.setHeader(name, rewriteCookies(value, isHttp));
                    } else {
                        expressRes.setHeader(name, value);
                    }
                }
                applyCorsHeaders(req, expressRes);

                const location = proxyRes.headers.location;
                if (target && redirectStatuses.has(status) && location && !location.startsWith(proxiedPath)) {
                    try {
                        expressRes.setHeader('location', `${proxiedPath}${new URL(location, target.href).href}`);
                    } catch {}
                }
                proxyRes.on('error', () => expressRes.destroy());
                proxyRes.pipe(expressRes);
            },
            error: (error, req, res) => {
                if (!('status' in res)) {
                    res.destroy();
                    return;
                }
                const expressRes = res as Response;
                if (expressRes.headersSent || expressRes.destroyed) return;
                const { status, issue } = connectionIssue((error as NodeJS.ErrnoException).code);
                if (isDocumentRequest(req as Request)) {
                    renderGatewayError(expressRes, status, issue, getTargetUrl(req as Request) ?? undefined);
                } else {
                    expressRes.status(status).type('text').send(`Gateway: ${issue.code}`);
                }
            },
        },
    });
}

const httpProxy = createProtocolProxy(httpAgent);
const httpsProxy = createProtocolProxy(httpsAgent);

export const proxyHandler: RequestHandler = (req, res, next) => {
    const target = getTargetUrl(req);
    if (target?.protocol === 'http:') {
        return httpProxy(req, res, next);
    }
    return httpsProxy(req, res, next);
};
