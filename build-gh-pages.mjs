import fs from 'node:fs/promises';
import path from 'node:path';
import ejs from 'ejs';

const RAW_BASE_PATH = process.env.BASE_PATH || process.argv[2] || '/GateWay-Engine';

function normalizeBasePath(raw) {
  const cleaned = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
  return cleaned ? `/${cleaned}` : '';
}

const BASE = normalizeBasePath(RAW_BASE_PATH);
const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');

async function resolveCredentials() {
  try {
    const rawEnv = await fs.readFile(path.join(rootDir, '.env'), 'utf8');
    for (const line of rawEnv.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const k = trimmed.slice(0, eqIdx).trim();
      let v = trimmed.slice(eqIdx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!process.env[k]) process.env[k] = v;
    }
  } catch {}

  let ref = (process.env.TG_PROJECT_REF || '').trim();
  let key = (process.env.TG_ACCESS_KEY || '').trim();

  if (!ref || !key) {
    const cfg = await fs.readFile(path.join(rootDir, 'src', 'config', 'env.config.ts'), 'utf8');
    const refMatch = cfg.match(/tgProjectRef:\s*process\.env\.TG_PROJECT_REF\s*\?\?\s*['"]([^'"]+)['"]/);
    const keyMatch = cfg.match(/tgAccessKey:\s*process\.env\.TG_ACCESS_KEY\s*\?\?\s*['"]([^'"]+)['"]/);
    if (!ref && refMatch) ref = refMatch[1];
    if (!key && keyMatch) key = keyMatch[1];
  }

  if (!ref || !key) throw new Error('TG_PROJECT_REF یا TG_ACCESS_KEY پیدا نشد.');
  return { ref, key };
}

async function copyDirAndRewrite(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirAndRewrite(srcPath, destPath);
    } else if (/\.(css|js|mjs|html)$/i.test(entry.name)) {
      let content = await fs.readFile(srcPath, 'utf8');
      if (BASE) {
        content = content.replace(/(["'(=\s])\/__static\//g, `$1${BASE}/__static/`);
      }
      await fs.writeFile(destPath, content, 'utf8');
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

function replaceExact(source, search, replacement, label) {
  if (!source.includes(search)) {
    throw new Error(`Anchor not found for: ${label}`);
  }
  return source.replace(search, replacement);
}

async function build() {
  const { ref: tgProjectRef, key: tgAccessKey } = await resolveCredentials();

  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });
  await fs.writeFile(path.join(distDir, '.nojekyll'), '');

  await copyDirAndRewrite(path.join(rootDir, 'public'), path.join(distDir, '__static'));
  await fs.rm(path.join(distDir, '__static', 'proxy-sw.js'), { force: true });
  const icon180 = path.join(rootDir, 'public', 'icons', 'icon-adaptive-180.png');
  await fs.copyFile(icon180, path.join(distDir, 'apple-touch-icon.png'));
  await fs.copyFile(icon180, path.join(distDir, 'apple-touch-icon-precomposed.png'));

  let swCode = await fs.readFile(path.join(rootDir, 'public', 'proxy-sw.js'), 'utf8');

  swCode = replaceExact(
    swCode,
    `const params = new URL(self.location.href).searchParams;
const PROJECT_REF = params.get("ref") || "";
const GATE_KEY = params.get("key") || "";
const TG_PROXY_BASE = PROJECT_REF
  ? \`https://\${PROJECT_REF}.supabase.co/functions/v1/tg-proxy\`
  : "";
const WEB_PROXY_BASE = PROJECT_REF
  ? \`https://\${PROJECT_REF}.supabase.co/functions/v1/web-proxy\`
  : "";`,
    `const BASE_PATH = ${JSON.stringify(BASE)};
const PROJECT_REF = ${JSON.stringify(tgProjectRef)};
const GATE_KEY = ${JSON.stringify(tgAccessKey)};
const TG_PROXY_BASE = PROJECT_REF
  ? \`https://\${PROJECT_REF}.supabase.co/functions/v1/tg-proxy\`
  : "";
const WEB_PROXY_BASE = PROJECT_REF
  ? \`https://\${PROJECT_REF}.supabase.co/functions/v1/web-proxy\`
  : "";`,
    'proxy-sw config'
  );

  swCode = replaceExact(
    swCode,
    `function isShellRoute(pathname) {
  return (
    pathname === "/" ||
    pathname === "/proxy-sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname.startsWith("/__static/") ||
    pathname.startsWith("/__newtab") ||
    pathname.startsWith("/__browser-home") ||
    pathname.startsWith("/__tg")
  );
}`,
    `function stripBase(pathname) {
  if (!BASE_PATH) return pathname;
  if (pathname === BASE_PATH || pathname === BASE_PATH + "/") return "/";
  if (pathname.startsWith(BASE_PATH + "/")) return pathname.slice(BASE_PATH.length);
  return pathname;
}

function prefixGatewayPaths(text) {
  if (!BASE_PATH) return text;
  const proxiedLen = BASE_PATH.length + 5;
  return text
    .replace(/(["'(=\\s])\\/(__p|__static|__engine)\\//g, \`$1\${BASE_PATH}/$2/\`)
    .replace(/\\b(result|parsed\\.pathname)\\.slice\\(5\\)/g, \`$1.slice(\${proxiedLen})\`);
}

function prefixTgPaths(text) {
  if (!BASE_PATH) return text;
  const originSub = self.location.origin + "/__sub__/";
  const prefixedOriginSub = self.location.origin + BASE_PATH + "/__sub__/";
  return text
    .split(originSub).join(prefixedOriginSub)
    .replace(/(["'(=\\s])\\/(k|__sub__)\\//g, \`$1\${BASE_PATH}/$2/\`);
}

function isShellRoute(pathname) {
  const p = stripBase(pathname);
  return (
    p === "/" ||
    p === "/proxy-sw.js" ||
    p === "/manifest.webmanifest" ||
    p === "/favicon.ico" ||
    p.startsWith("/apple-touch-icon") ||
    p.startsWith("/__static/") ||
    p.startsWith("/__newtab") ||
    p.startsWith("/__browser-home") ||
    p.startsWith("/__tg")
  );
}`,
    'proxy-sw route helpers'
  );

  swCode = replaceExact(
    swCode,
    `self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
  if (isShellRoute(url.pathname)) return;

  if (url.pathname === "/__engine/set-target" && req.method === "POST") {
    event.respondWith(handleLocalSetTarget(req));
    return;
  }
  if (url.pathname === "/__engine/clear-cookies" && req.method === "POST") {
    event.respondWith(new Response(null, {
      status: 204,
      headers: { "Clear-Site-Data": '"cookies"', "Cache-Control": "no-store" },
    }));
    return;
  }
  if (url.pathname.startsWith("/__engine/")) return;

  if (!GATE_KEY || !TG_PROXY_BASE || !WEB_PROXY_BASE) return;

  if (url.pathname.startsWith("/__p/")) {
    event.respondWith(handleWebProxy(req, url));
    return;
  }

  if (req.mode === "navigate" && req.destination === "document") {
    event.respondWith(Response.redirect(self.location.origin + "/", 302));
    return;
  }

  if (url.pathname === "/k") {
    event.respondWith(Response.redirect(self.location.origin + "/k/", 302));
    return;
  }

  event.respondWith(handleTgProxy(req, url));
});`,
    `self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
  if (BASE_PATH && url.pathname !== BASE_PATH && !url.pathname.startsWith(BASE_PATH + "/")) return;
  if (isShellRoute(url.pathname)) return;

  const subPath = stripBase(url.pathname);

  if (subPath === "/__engine/set-target" && req.method === "POST") {
    event.respondWith(handleLocalSetTarget(req));
    return;
  }
  if (subPath === "/__engine/clear-cookies" && req.method === "POST") {
    event.respondWith(new Response(null, {
      status: 204,
      headers: { "Clear-Site-Data": '"cookies"', "Cache-Control": "no-store" },
    }));
    return;
  }
  if (subPath.startsWith("/__engine/")) return;

  if (!GATE_KEY || !TG_PROXY_BASE || !WEB_PROXY_BASE) return;

  if (subPath.startsWith("/__p/")) {
    event.respondWith(handleWebProxy(req, url, subPath));
    return;
  }

  if (req.mode === "navigate" && req.destination === "document") {
    event.respondWith(Response.redirect(self.location.origin + BASE_PATH + "/", 302));
    return;
  }

  if (subPath === "/k") {
    event.respondWith(Response.redirect(self.location.origin + BASE_PATH + "/k/", 302));
    return;
  }

  event.respondWith(handleTgProxy(req, url, subPath));
});`,
    'proxy-sw fetch router'
  );

  swCode = replaceExact(
    swCode,
    `  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

async function handleWebProxy(req, url) {
  const rawTarget = (url.pathname.slice("/__p/".length) + url.search).replace(/^(https?):\\/(?!\\/)/i, "$1://");`,
    `  if (BASE_PATH && body && (ct.includes("text/html") || ct.includes("text/css") || /javascript|ecmascript/.test(ct))) {
    const text = await new Response(body).text();
    body = prefixGatewayPaths(text);
  }

  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

async function handleWebProxy(req, url, subPath) {
  const rawTarget = (subPath.slice("/__p/".length) + url.search).replace(/^(https?):\\/(?!\\/)/i, "$1://");`,
    'proxy-sw web proxy rewrite'
  );

  swCode = replaceExact(
    swCode,
    `async function fetchTgFromSupabase(req, url) {
  const target = new URL(TG_PROXY_BASE + url.pathname + url.search);`,
    `async function fetchTgFromSupabase(req, url, subPath) {
  const target = new URL(TG_PROXY_BASE + subPath + url.search);`,
    'proxy-sw tg target'
  );

  swCode = replaceExact(
    swCode,
    `  if (
    upstream.status === 404 &&
    (url.pathname.endsWith("wallpaper-snapshot.css") || url.pathname.endsWith("skeleton-snapshot.css"))
  ) {`,
    `  if (
    upstream.status === 404 &&
    (subPath.endsWith("wallpaper-snapshot.css") || subPath.endsWith("skeleton-snapshot.css"))
  ) {`,
    'proxy-sw tg snapshot'
  );

  swCode = replaceExact(
    swCode,
    `  } else if (
    (headers.get("content-type") || "").startsWith("text/plain") &&
    (url.pathname === "/k/" || url.pathname.endsWith("/"))
  ) {`,
    `  } else if (
    (headers.get("content-type") || "").startsWith("text/plain") &&
    (subPath === "/k/" || subPath.endsWith("/"))
  ) {`,
    'proxy-sw tg mime'
  );

  swCode = replaceExact(
    swCode,
    `  let body = upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  const responseType = headers.get("content-type") || "";
  if (
    body &&
    responseType.includes("text/html") &&
    (url.pathname === "/k/" || url.pathname.endsWith(".html"))
  ) {
    let html = await new Response(body).text();
    const embeddedFix = \`<script>(function(){try{if(window.top===window.self){location.replace('/');return;}`,
    `  let body = upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  const responseType = (headers.get("content-type") || "").toLowerCase();
  if (BASE_PATH && body && /javascript|ecmascript/.test(responseType)) {
    body = prefixTgPaths(await new Response(body).text());
  } else if (
    body &&
    responseType.includes("text/html") &&
    (subPath === "/k/" || subPath.endsWith(".html"))
  ) {
    let html = prefixTgPaths(await new Response(body).text());
    const embeddedFix = \`<script>(function(){try{if(window.top===window.self){location.replace(\${JSON.stringify(BASE_PATH + "/")});return;}`,
    'proxy-sw tg html & js fix'
  );

  swCode = replaceExact(
    swCode,
    `async function handleTgProxy(req, url) {
  const canCache = req.method === "GET" && !req.headers.has("range");
  const cacheKey = url.origin + url.pathname + url.search;

  if (canCache && isImmutableTgAsset(url.pathname)) {
    const cache = await caches.open(TG_CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const fresh = await fetchTgFromSupabase(req, url);
    const ct = (fresh.headers.get("content-type") || "").toLowerCase();
    const isBadMime = /\\.(css|js|mjs|wasm)(?:\\?|$)/i.test(url.pathname) && (ct.startsWith("text/plain") || ct.includes("text/html"));
    if (fresh.status === 200 && !isBadMime) {
      cache.put(cacheKey, fresh.clone()).catch(() => {});
    }
    return fresh;
  }

  if (canCache && (url.pathname === "/k/" || url.pathname.endsWith(".html"))) {
    const cache = await caches.open(TG_CACHE_NAME);
    try {
      const fresh = await fetchTgFromSupabase(req, url);
      if (fresh.status === 200) {
        cache.put(cacheKey, fresh.clone()).catch(() => {});
      }
      return fresh;
    } catch (err) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      throw err;
    }
  }

  return fetchTgFromSupabase(req, url);
}`,
    `async function handleTgProxy(req, url, subPath) {
  const canCache = req.method === "GET" && !req.headers.has("range");
  const cacheKey = url.origin + url.pathname + url.search;

  if (canCache && isImmutableTgAsset(subPath)) {
    const cache = await caches.open(TG_CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const fresh = await fetchTgFromSupabase(req, url, subPath);
    const ct = (fresh.headers.get("content-type") || "").toLowerCase();
    const isBadMime = /\\.(css|js|mjs|wasm)(?:\\?|$)/i.test(subPath) && (ct.startsWith("text/plain") || ct.includes("text/html"));
    if (fresh.status === 200 && !isBadMime) {
      cache.put(cacheKey, fresh.clone()).catch(() => {});
    }
    return fresh;
  }

  if (canCache && (subPath === "/k/" || subPath.endsWith(".html"))) {
    const cache = await caches.open(TG_CACHE_NAME);
    try {
      const fresh = await fetchTgFromSupabase(req, url, subPath);
      if (fresh.status === 200) {
        cache.put(cacheKey, fresh.clone()).catch(() => {});
      }
      return fresh;
    } catch (err) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      throw err;
    }
  }

  return fetchTgFromSupabase(req, url, subPath);
}`,
    'proxy-sw handleTgProxy'
  );

  await fs.writeFile(path.join(distDir, 'proxy-sw.js'), swCode, 'utf8');

  await fs.writeFile(
    path.join(distDir, 'manifest.webmanifest'),
    JSON.stringify({
      name: 'GraphCalc',
      short_name: 'GraphCalc',
      start_url: `${BASE}/`,
      scope: `${BASE}/`,
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#212121',
      icons: [
        { src: `${BASE}/__static/icons/icon-adaptive-180.png?v=4`, sizes: '180x180', type: 'image/png' },
        { src: `${BASE}/__static/icons/icon-adaptive-512.png?v=4`, sizes: '512x512', type: 'image/png', purpose: 'any' }
      ]
    }),
    'utf8'
  );

  let shellHtml = await ejs.renderFile(path.join(rootDir, 'views', 'shell.ejs'), {});

  if (BASE) {
    shellHtml = shellHtml
      .replaceAll('href="/__static/', `href="${BASE}/__static/`)
      .replaceAll('href="/manifest.webmanifest', `href="${BASE}/manifest.webmanifest`)
      .replaceAll("from '/__static/", `from '${BASE}/__static/`);
  }

  shellHtml = replaceExact(
    shellHtml,
    `        const browserHomePath = '/__browser-home';
        const TELEGRAM_APP_URL = "/__tg";`,
    `        const BASE_PATH = ${JSON.stringify(BASE)};
        const browserHomePath = BASE_PATH + '/__browser-home';
        const TELEGRAM_APP_URL = BASE_PATH + '/__tg';`,
    'shell base paths'
  );

  shellHtml = replaceExact(
    shellHtml,
    `        let swRegisterPromise = null;
        async function ensureProxyServiceWorker(forceUpdate = false) {
            if (!('serviceWorker' in navigator)) return;
            if (swRegisterPromise) return swRegisterPromise;
            swRegisterPromise = (async () => {
                try {
                    const res = await fetch('/__engine/sw-config', { cache: 'no-store' });
                    if (!res.ok) return;
                    const { ref, key } = await res.json();
                    if (!ref || !key) return;
                    const swUrl = '/proxy-sw.js?ref=' + encodeURIComponent(ref) + '&key=' + encodeURIComponent(key);
                    const reg = await navigator.serviceWorker.register(swUrl, { scope: '/', updateViaCache: 'none' });
                    if (forceUpdate || reg.waiting || reg.installing) {
                        await Promise.race([reg.update(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
                    }
                    const sw = reg.installing || reg.waiting;
                    if (sw) {
                        await new Promise((resolve) => {
                            const done = () => resolve();
                            setTimeout(done, 2000);
                            sw.addEventListener('statechange', () => {
                                if (sw.state === 'activated' || sw.state === 'redundant') done();
                            });
                        });
                    }
                } catch {} finally {
                    swRegisterPromise = null;
                }
            })();
            return swRegisterPromise;
        }`,
    `        let swRegisterPromise = null;
        async function ensureProxyServiceWorker(forceUpdate = false) {
            if (!('serviceWorker' in navigator)) return;
            if (swRegisterPromise) return swRegisterPromise;
            swRegisterPromise = (async () => {
                try {
                    const swUrl = BASE_PATH + '/proxy-sw.js';
                    const reg = await navigator.serviceWorker.register(swUrl, { scope: BASE_PATH + '/', updateViaCache: 'none' });
                    if (forceUpdate || reg.waiting || reg.installing) {
                        await Promise.race([reg.update(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
                    }
                    const sw = reg.installing || reg.waiting;
                    if (sw) {
                        await new Promise((resolve) => {
                            const done = () => resolve();
                            setTimeout(done, 2000);
                            sw.addEventListener('statechange', () => {
                                if (sw.state === 'activated' || sw.state === 'redundant') done();
                            });
                        });
                    }
                } catch {} finally {
                    swRegisterPromise = null;
                }
            })();
            return swRegisterPromise;
        }`,
    'shell service worker'
  );

  shellHtml = replaceExact(
    shellHtml,
    "activeTab.view.src = '/__newtab';",
    "activeTab.view.src = BASE_PATH + '/__newtab';",
    'shell panicLock src'
  );

  shellHtml = replaceExact(
    shellHtml,
    'frame.src = hasSw ? "/k/" : TELEGRAM_APP_URL;',
    'frame.src = hasSw ? (BASE_PATH + "/k/") : TELEGRAM_APP_URL;',
    'shell tg frame src'
  );

  shellHtml = replaceExact(
    shellHtml,
    `        function unwrapTarget(value) {
            let target = String(value);
            for (let i = 0; i < 20; i++) {
                if (target.startsWith('/__p/')) {
                    target = target.slice(5);
                } else {
                    let url;
                    try { url = new URL(target); } catch { break; }
                    if (url.origin !== location.origin || !url.pathname.startsWith('/__p/')) break;
                    target = url.pathname.slice(5) + url.search + url.hash;
                }
                target = target.replace(/^(https?):\\/(?!\\/)/i, '$1://');
            }
            return target;
        }`,
    `        function unwrapTarget(value) {
            const p1 = BASE_PATH + '/__p/';
            const p2 = '/__p/';
            let target = String(value);
            for (let i = 0; i < 20; i++) {
                if (target.startsWith(p1)) {
                    target = target.slice(p1.length);
                } else if (target.startsWith(p2)) {
                    target = target.slice(p2.length);
                } else {
                    let url;
                    try { url = new URL(target); } catch { break; }
                    if (url.origin !== location.origin) break;
                    if (url.pathname.startsWith(p1)) target = url.pathname.slice(p1.length) + url.search + url.hash;
                    else if (url.pathname.startsWith(p2)) target = url.pathname.slice(p2.length) + url.search + url.hash;
                    else break;
                }
                target = target.replace(/^(https?):\\/(?!\\/)/i, '$1://');
            }
            return target;
        }`,
    'shell unwrapTarget'
  );

  shellHtml = replaceExact(
    shellHtml,
    `                if (page.pathname === '/__newtab' || page.pathname === browserHomePath) {
                    if (load.phase === 'page') return;
                    tab.url = '';
                    tab.label.textContent = 'تب جدید';
                    tab.issue = null;
                    finishLoad(tab, 'idle');
                } else if (page.pathname.startsWith('/__p/')) {`,
    `                const cleanPath = page.pathname.replace(/\\/+$/, '');
                if (cleanPath === BASE_PATH + '/__newtab' || cleanPath === browserHomePath) {
                    if (load.phase === 'page') return;
                    tab.url = '';
                    tab.label.textContent = 'تب جدید';
                    tab.issue = null;
                    finishLoad(tab, 'idle');
                } else if (page.pathname.startsWith(BASE_PATH + '/__p/')) {`,
    'shell updateEngineBar'
  );

  shellHtml = replaceExact(
    shellHtml,
    "view.src = isStealthLocked ? '/__newtab' : browserHomePath;",
    "view.src = isStealthLocked ? (BASE_PATH + '/__newtab') : browserHomePath;",
    'shell createTab src'
  );

  shellHtml = replaceExact(
    shellHtml,
    `        async function clearGatewayCookies() {
            for (let batch = 0; batch < 25; batch++) {
                const response = await fetch('/__engine/clear-cookies', { method: 'POST', cache: 'no-store' });
                if (!response.ok || response.headers.get('X-Gateway-Cookies-Remaining') !== '1') break;
            }
        }

        let clearingCookies = clearGatewayCookies().catch(() => {});

        async function navigateTo(target, tab = activeTab) {
            await clearingCookies;
            if (typeof target !== 'string') return;
            target = unwrapTarget(target).trim();
            if (!target) return;
            if (target === 'MAIN') {
                startLoad(tab, 'home', tab.view.contentDocument);
                tab.view.src = isStealthLocked ? '/__newtab' : browserHomePath;
                return;
            }
            tab.url = target;
            const load = startLoad(tab, 'resolve');
            const request = new AbortController();
            load.request = request;
            const deadline = setTimeout(() => request.abort(), 20000);
            if (tab === activeTab) syncBar();
            try {
                const res = await fetch('/__engine/set-target', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ target }),
                    signal: request.signal
                });
                const data = await res.json();
                if (tab.load !== load || !tabs.includes(tab)) return;
                if (!res.ok || !data.success) {
                    showLocalError(tab, data.error || gatewayUnavailable, target);
                    return;
                }
                if (typeof data.url !== 'string' || !data.url.startsWith('/__p/')) throw new Error('Missing proxy URL');
                tab.url = unwrapTarget(data.displayUrl || target);
                const next = new URL(data.url, location.origin);
                const current = tab.view.contentDocument?.URL;
                if (current && current.split('#')[0] === next.href.split('#')[0] &&
                    (current !== next.href || next.hash) &&
                    !tab.view.contentDocument.querySelector('meta[name="gateway-error"]')) {
                    tab.view.src = data.url;
                    finishLoad(tab, 'done');
                    if (tab === activeTab) syncBar();
                    return;
                }
                tab.label.textContent = tab.url;
                load.phase = 'page';
                load.previousDocument = tab.view.contentDocument;
                if (tab === activeTab) syncBar();
                tab.view.src = data.url;
            } catch {
                if (tab.load === load && tabs.includes(tab)) showLocalError(tab, gatewayUnavailable, target);
            } finally {
                clearTimeout(deadline);
                if (tab.load === load) load.request = null;
            }
        }`,
    `        async function clearGatewayCookies() {
            try {
                for (const c of document.cookie.split(';')) {
                    const name = c.split('=')[0].trim();
                    if (name) document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
                }
            } catch {}
            if (navigator.serviceWorker && navigator.serviceWorker.controller) {
                await fetch(BASE_PATH + '/__engine/clear-cookies', { method: 'POST', cache: 'no-store' }).catch(() => {});
            }
        }

        function resolveTargetLocally(raw) {
            const value = String(raw || '').trim();
            if (!value || value === 'MAIN') return { url: BASE_PATH + '/__newtab' };
            let candidate = value;
            if (!/^https?:\\/\\//i.test(candidate)) {
                if (candidate.includes('.') && !/\\s/.test(candidate)) candidate = 'https://' + candidate;
                else candidate = 'https://duckduckgo.com/?q=' + encodeURIComponent(candidate);
            }
            const parsed = new URL(candidate);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                throw new Error('Unsupported protocol');
            }
            return { url: BASE_PATH + '/__p/' + parsed.href, displayUrl: parsed.href };
        }

        let clearingCookies = clearGatewayCookies().catch(() => {});

        async function navigateTo(target, tab = activeTab) {
            await clearingCookies;
            if (typeof target !== 'string') return;
            target = unwrapTarget(target).trim();
            if (!target) return;
            if (target === 'MAIN') {
                startLoad(tab, 'home', tab.view.contentDocument);
                tab.view.src = isStealthLocked ? (BASE_PATH + '/__newtab') : browserHomePath;
                return;
            }
            tab.url = target;
            const load = startLoad(tab, 'resolve');
            if (tab === activeTab) syncBar();
            try {
                await ensureProxyServiceWorker();
                let data;
                try {
                    data = resolveTargetLocally(target);
                } catch {
                    showLocalError(tab, {
                        title: 'آدرس معتبر نیست',
                        description: 'Gateway نتوانست آدرس واردشده را به یک نشانی وب تبدیل کند.',
                        hint: 'املای آدرس را بررسی کن و دوباره واردش کن.',
                        code: 'INVALID_URL'
                    }, target);
                    return;
                }
                if (tab.load !== load || !tabs.includes(tab)) return;
                tab.url = unwrapTarget(data.displayUrl || target);
                const next = new URL(data.url, location.origin);
                const current = tab.view.contentDocument?.URL;
                if (current && current.split('#')[0] === next.href.split('#')[0] &&
                    (current !== next.href || next.hash) &&
                    !tab.view.contentDocument.querySelector('meta[name="gateway-error"]')) {
                    tab.view.src = data.url;
                    finishLoad(tab, 'done');
                    if (tab === activeTab) syncBar();
                    return;
                }
                tab.label.textContent = tab.url;
                load.phase = 'page';
                load.previousDocument = tab.view.contentDocument;
                if (tab === activeTab) syncBar();
                tab.view.src = data.url;
            } catch {
                if (tab.load === load && tabs.includes(tab)) showLocalError(tab, gatewayUnavailable, target);
            }
        }`,
    'shell navigateTo'
  );

  await fs.writeFile(path.join(distDir, 'index.html'), shellHtml, 'utf8');

  let newtabHtml = await ejs.renderFile(path.join(rootDir, 'views', 'index.ejs'), {});
  if (BASE) {
    newtabHtml = newtabHtml
      .replaceAll('href="/__static/', `href="${BASE}/__static/`)
      .replaceAll('href="/__newtab?mode=browser"', `href="${BASE}/__newtab?mode=browser"`);
  }
  await fs.writeFile(path.join(distDir, '__newtab.html'), newtabHtml, 'utf8');

  await fs.writeFile(path.join(distDir, '__browser-home.html'), '<!doctype html><title>Gateway</title>', 'utf8');

  let tgHtml = await ejs.renderFile(path.join(rootDir, 'views', 'tg.ejs'), {
    tgProjectRef,
    tgAccessKey
  });
  tgHtml = replaceExact(
    tgHtml,
    'location.replace("/");',
    `location.replace(${JSON.stringify(BASE + '/')});`,
    'tg root redirect'
  );
  tgHtml = replaceExact(
    tgHtml,
    `      const swUrl =
        "/proxy-sw.js?ref=" + encodeURIComponent(PROJECT_REF) +
        "&key=" + encodeURIComponent(ACCESS_KEY);`,
    `      const swUrl = ${JSON.stringify(BASE + '/proxy-sw.js')};`,
    'tg swUrl'
  );
  tgHtml = replaceExact(
    tgHtml,
    'const reg = await navigator.serviceWorker.getRegistration("/");',
    `const reg = await navigator.serviceWorker.getRegistration(${JSON.stringify(BASE + '/')});`,
    'tg getRegistration'
  );
  tgHtml = replaceExact(
    tgHtml,
    'const reg = await navigator.serviceWorker.register(swUrl, { scope: "/" });',
    `const reg = await navigator.serviceWorker.register(swUrl, { scope: ${JSON.stringify(BASE + '/')} });`,
    'tg register'
  );
  tgHtml = tgHtml.replaceAll('location.replace("/k/");', `location.replace(${JSON.stringify(BASE + '/k/')});`);

  await fs.writeFile(path.join(distDir, '__tg.html'), tgHtml, 'utf8');

  const redirectFallback = `<!doctype html><meta charset="utf-8"><script>location.replace(${JSON.stringify(BASE + '/')});</script>`;
  await fs.mkdir(path.join(distDir, 'k'), { recursive: true });
  await fs.writeFile(path.join(distDir, 'k', 'index.html'), redirectFallback, 'utf8');
  await fs.writeFile(path.join(distDir, '404.html'), redirectFallback, 'utf8');

  console.log(`✅ Built successfully for "${BASE || '/'}" with ref="${tgProjectRef}" into ./dist`);
}

build().catch((err) => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
