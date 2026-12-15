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

  swCode = 'self.addEventListener("install", () => self.skipWaiting());\n' + swCode;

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
const SHELL_CACHE_NAME = "gw-shell-v20";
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

function buildJsMediaAndWorkerShim() {
  const baseJson = JSON.stringify(BASE_PATH);
  return \`<script>(function(){
    if(window.__GW_MEDIA_SHIM__)return;
    window.__GW_MEDIA_SHIM__=true;
    var BASE=\${baseJson};
    var PREFIX=BASE+"/__p/";
    var SYS=[PREFIX,BASE+"/__static/",BASE+"/__engine/"];

    function unwrap(v){
      var s=String(v||"");
      for(var i=0;i<15;i++){
        if(s.startsWith(PREFIX)){s=s.slice(PREFIX.length);}
        else if(s.startsWith("/__p/")){s=s.slice(5);}
        else{
          try{
            var u=new URL(s);
            if(u.origin!==location.origin)break;
            if(u.pathname.startsWith(PREFIX))s=u.pathname.slice(PREFIX.length)+u.search+u.hash;
            else if(u.pathname.startsWith("/__p/"))s=u.pathname.slice(5)+u.search+u.hash;
            else break;
          }catch(_){break;}
        }
        s=s.replace(/^(https?):\\\\/(?!\\\\/)/i,"$1://");
      }
      return s;
    }

    function pageBase(){
      var u=unwrap(location.href);
      return /^https?:\\\\/\\\\//i.test(u)?u:location.href;
    }

    function proxify(v){
      if(typeof v!=="string"||!v)return v;
      var t=v.trim();
      if(!t||/^(?:data:|blob:|javascript:|mailto:|tel:|#)/i.test(t))return v;
      if(t.startsWith(PREFIX)||t.startsWith("/__p/"))return PREFIX+unwrap(t);
      for(var i=0;i<SYS.length;i++){if(t.startsWith(SYS[i]))return t;}
      try{
        var pb=pageBase();
        var abs=t.startsWith("//")?new URL("https:"+t):new URL(unwrap(t),pb);
        if(abs.origin===location.origin){
          var p=abs.pathname;
          for(var j=0;j<SYS.length;j++){if(p.startsWith(SYS[j]))return abs.href;}
          abs=new URL(p+abs.search+abs.hash,new URL(pb).origin);
        }
        if(abs.protocol==="http:"||abs.protocol==="https:")return PREFIX+abs.href;
      }catch(_){}
      return v;
    }

    function hookProp(Proto,prop){
      if(!Proto)return;
      var desc=Object.getOwnPropertyDescriptor(Proto,prop);
      if(!desc||!desc.set||!desc.configurable)return;
      Object.defineProperty(Proto,prop,{
        configurable:true,
        enumerable:desc.enumerable,
        get:desc.get,
        set:function(val){return desc.set.call(this,proxify(val));}
      });
    }

    hookProp(window.HTMLMediaElement&&HTMLMediaElement.prototype,"src");
    hookProp(window.HTMLSourceElement&&HTMLSourceElement.prototype,"src");
    hookProp(window.HTMLImageElement&&HTMLImageElement.prototype,"src");
    hookProp(window.HTMLScriptElement&&HTMLScriptElement.prototype,"src");
    hookProp(window.HTMLIFrameElement&&HTMLIFrameElement.prototype,"src");
    hookProp(window.HTMLLinkElement&&HTMLLinkElement.prototype,"href");

    function fixMediaNode(el){
      if(!el||el.nodeType!==1)return;
      var tag=el.tagName;
      if(tag==="VIDEO"||tag==="AUDIO"||tag==="SOURCE"||tag==="IMG"||tag==="IFRAME"||tag==="SCRIPT"){
        var raw=el.getAttribute("src");
        if(raw&&!raw.startsWith(PREFIX)){
          var next=proxify(raw);
          if(next&&next!==raw)el.setAttribute("src",next);
        }
      }
      if(tag==="VIDEO"){
        var poster=el.getAttribute("poster");
        if(poster&&!poster.startsWith(PREFIX)){
          var nextP=proxify(poster);
          if(nextP&&nextP!==poster)el.setAttribute("poster",nextP);
        }
      }
    }

    new MutationObserver(function(muts){
      for(var i=0;i<muts.length;i++){
        var m=muts[i];
        if(m.type==="attributes"){fixMediaNode(m.target);}
        else if(m.addedNodes){
          for(var j=0;j<m.addedNodes.length;j++){
            var n=m.addedNodes[j];
            if(n.nodeType!==1)continue;
            fixMediaNode(n);
            var list=n.querySelectorAll("video,audio,source,img,iframe,script");
            for(var k=0;k<list.length;k++)fixMediaNode(list[k]);
          }
        }
      }
    }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["src","poster"]});

    if(navigator.serviceWorker){
      try{navigator.serviceWorker.register=function(){return Promise.reject(new Error("Blocked"));};}catch(_){}
    }
  })();</script>\`;
}

function rewriteM3u8Playlist(text, baseUrl) {
  return text.split(/\\r?\\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith("#")) {
      return line
        .replace(/URI="([^"]+)"/gi, (match, uri) => {
          if (/^(?:data:|blob:|#)/i.test(uri)) return match;
          try {
            const abs = new URL(uri, baseUrl).href;
            return \`URI="\${self.location.origin}\${BASE_PATH}/__p/\${abs}"\`;
          } catch {
            return match;
          }
        })
        .replace(/URI='([^']+)'/gi, (match, uri) => {
          if (/^(?:data:|blob:|#)/i.test(uri)) return match;
          try {
            const abs = new URL(uri, baseUrl).href;
            return \`URI='\${self.location.origin}\${BASE_PATH}/__p/\${abs}'\`;
          } catch {
            return match;
          }
        });
    }
    if (/^(?:data:|blob:)/i.test(trimmed)) return line;
    try {
      const abs = new URL(trimmed, baseUrl).href;
      return \`\${self.location.origin}\${BASE_PATH}/__p/\${abs}\`;
    } catch {
      return line;
    }
  }).join("\\n");
}

function prefixGatewayPaths(text) {
  if (!BASE_PATH) return text;
  const proxiedLen = BASE_PATH.length + 5;
  return text
    .replace(/(["'(=\\s])\\/(__p|__static|__engine)\\//g, \`$1\${BASE_PATH}/$2/\`)
    .replace(/\\b(result|parsed\\.pathname)\\.slice\\(5\\)/g, \`$1.slice(\${proxiedLen})\`);
}

function buildSubGuard() {
  if (!BASE_PATH) return "";
  const origin = self.location.origin;
  const payload = JSON.stringify({
    B: BASE_PATH,
    O: origin,
    H: "https://bbaryzngwacjjsuwmtqx.supabase.co/functions/v1/tg-proxy",
    W: "wss://bbaryzngwacjjsuwmtqx.supabase.co/functions/v1/tg-proxy",
    G: ""
  });
  const fnBody = function __gwSubGuard(cfg) {
    if (globalThis.__GW_SUB_GUARD__) return;
    globalThis.__GW_SUB_GUARD__ = true;
    var B = cfg.B, O = cfg.O, H = cfg.H, W = cfg.W;
    var TG_RE = /(^|\.)(web\.telegram\.org|telegram\.org|t\.me)$/i;

    function getGate() {
      if (cfg.G) return cfg.G;
      try {
        var g = new URLSearchParams(self.location && self.location.search || "").get("__gate");
        if (g) { cfg.G = g; return g; }
      } catch (_) {}
      try {
        if (typeof localStorage !== "undefined") {
          var lg = localStorage.getItem("__gw_gate");
          if (lg) { cfg.G = lg; return lg; }
        }
      } catch (_) {}
      return "";
    }
    getGate();

    function toDirectProxy(subPath, search, hash) {
      var target = new URL(H + subPath + (search || ""));
      var gate = getGate();
      if (gate && !target.searchParams.has("__gate")) {
        target.searchParams.set("__gate", gate);
      }
      return target.toString() + (hash || "");
    }

    function isStaticAsset(pathname) {
      return pathname.indexOf("/k/") === 0 &&
        !/\/apiw\d*/i.test(pathname) &&
        !/\.(mp4|webm|mkv|mov|zip|rar|7z|pdf|apk|exe|bin)$/i.test(pathname);
    }

    function routeHttp(u) {
      try {
        var str = String(u);
        var gate = getGate();

        // مسیرهای نسبی /k/... یا /__sub__/...
        if (str.indexOf("/k/") === 0 || str.indexOf("/__sub__/") === 0) {
          var relUrl = new URL(str, O);
          if (gate && !isStaticAsset(relUrl.pathname)) {
            return toDirectProxy(relUrl.pathname, relUrl.search, relUrl.hash);
          }
          return O + B + str;
        }

        // مسیرهای روی دامنه گیت‌هاب‌پیجز
        if (str.indexOf(O + "/k/") === 0 || str.indexOf(O + "/__sub__/") === 0) {
          var stripped = str.slice(O.length);
          var sameUrl = new URL(stripped, O);
          if (gate && !isStaticAsset(sameUrl.pathname)) {
            return toDirectProxy(sameUrl.pathname, sameUrl.search, sameUrl.hash);
          }
          return O + B + stripped;
        }

        // درخواست‌های مستقیم به دامنه‌های تلگرام (RPC، آپلود، دانلود مدیا)
        if (/^https?:\/\//i.test(str)) {
          var parsed = new URL(str);
          if (TG_RE.test(parsed.hostname)) {
            var sub = parsed.hostname === "web.telegram.org"
              ? parsed.pathname
              : "/__sub__/" + parsed.hostname + parsed.pathname;
            if (gate && !isStaticAsset(sub)) {
              return toDirectProxy(sub, parsed.search, parsed.hash);
            }
            return O + B + sub + parsed.search + parsed.hash;
          }
        }
      } catch (_) {}
      return u;
    }

    function routeWs(u) {
      try {
        var str = String(u);
        var parsed = new URL(str, O);
        if (TG_RE.test(parsed.hostname)) {
          var sub = parsed.hostname === "web.telegram.org"
            ? parsed.pathname
            : "/__sub__/" + parsed.hostname + parsed.pathname;
          var target = new URL(W + sub + parsed.search);
          var gate = getGate();
          if (gate && !target.searchParams.has("__gate")) target.searchParams.set("__gate", gate);
          return target.toString();
        }
        if (parsed.origin === O && (parsed.pathname.indexOf("/k/") === 0 || parsed.pathname.indexOf("/__sub__/") === 0 || parsed.pathname.indexOf("/apiws") !== -1)) {
          var cleanPath = parsed.pathname.indexOf(B + "/") === 0 ? parsed.pathname.slice(B.length) : parsed.pathname;
          var target2 = new URL(W + cleanPath + parsed.search);
          var gate2 = getGate();
          if (gate2 && !target2.searchParams.has("__gate")) target2.searchParams.set("__gate", gate2);
          return target2.toString();
        }
      } catch (_) {}
      return u;
    }

    if (typeof fetch === "function") {
      var f = fetch;
      globalThis.fetch = function (i, n) {
        if (typeof Request !== "undefined" && i instanceof Request) {
          var x = routeHttp(i.url);
          if (x !== i.url) i = new Request(x, i);
        } else if (typeof i === "string" || (typeof URL !== "undefined" && i instanceof URL)) {
          i = routeHttp(i);
        }
        return f.call(this, i, n);
      };
    }

    if (typeof XMLHttpRequest !== "undefined") {
      var o = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) {
        var a = Array.from(arguments);
        a[1] = routeHttp(u);
        return o.apply(this, a);
      };
    }

    if (typeof WebSocket === "function") {
      var NativeWS = WebSocket;
      globalThis.WebSocket = function (u, protocols) {
        var nextUrl = routeWs(u);
        return protocols !== undefined ? new NativeWS(nextUrl, protocols) : new NativeWS(nextUrl);
      };
      globalThis.WebSocket.prototype = NativeWS.prototype;
      globalThis.WebSocket.CONNECTING = NativeWS.CONNECTING;
      globalThis.WebSocket.OPEN = NativeWS.OPEN;
      globalThis.WebSocket.CLOSING = NativeWS.CLOSING;
      globalThis.WebSocket.CLOSED = NativeWS.CLOSED;
      try { Object.setPrototypeOf(globalThis.WebSocket, NativeWS); } catch (_) {}
    }

    if (typeof importScripts === "function") {
      var im = importScripts;
      globalThis.importScripts = function () {
        return im.apply(this, Array.from(arguments).map(routeHttp));
      };
    }

    if (typeof Worker === "function") {
      var Wkr = Worker;
      globalThis.Worker = function (u, opts) {
        return opts !== undefined ? new Wkr(routeHttp(u), opts) : new Wkr(routeHttp(u));
      };
      globalThis.Worker.prototype = Wkr.prototype;
      try { Object.setPrototypeOf(globalThis.Worker, Wkr); } catch (_) {}
    }

    if (typeof Blob === "function") {
      var OB = Blob;
      globalThis.Blob = function (p, opts) {
        if (!arguments.length) return new OB();
        if (Array.isArray(p) && p.length > 0) {
          var isJsMime = Boolean(opts && opts.type && /javascript/i.test(opts.type));
          var isUntypedWorker = (!opts || !opts.type) && typeof p[0] === "string" &&
            (p[0].indexOf("importScripts") !== -1 || p[0].indexOf("onmessage") !== -1 || p[0].indexOf("addEventListener") !== -1);
          if (isJsMime || isUntypedWorker) {
            var nextCfg = { B: B, O: O, H: H, W: W, G: getGate() };
            var sc = "(" + __gwSubGuard.toString() + ")(" + JSON.stringify(nextCfg) + ");\n";
            p = [sc].concat(p);
          }
        }
        return opts !== undefined ? new OB(p, opts) : new OB(p);
      };
      globalThis.Blob.prototype = OB.prototype;
      try { Object.setPrototypeOf(globalThis.Blob, OB); } catch (_) {}
    }
  }.toString();
  return "(" + fnBody + ")(" + payload + ");";
}

function prefixTgPaths(text) {
  if (!BASE_PATH) return text;
  const origin = self.location.origin;
  const prefixedOrigin = origin + BASE_PATH;
  return text
    .split(prefixedOrigin).join(origin)
    .split(origin).join(prefixedOrigin)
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
}

async function handleShellAsset(req) {
  const cache = await caches.open(SHELL_CACHE_NAME);
  const cached = await cache.match(req);
  const networkPromise = fetch(req).then((res) => {
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => cached);
  return cached || networkPromise;
}`,
    'proxy-sw route helpers'
  );

  swCode = replaceExact(
    swCode,
    `function isImmutableTgAsset(pathname) {
  if (
    pathname.startsWith("/k/assets/") ||`,
    `function isImmutableTgAsset(pathname) {
  if (
    (pathname.startsWith("/k/") && /\\.(?:js|mjs|css)$/i.test(pathname)) ||
    pathname.startsWith("/k/assets/") ||`,
    "proxy-sw tg js cache"
  );

  swCode = replaceExact(
    swCode,
    `function isCacheableWebAsset(req, rawTarget) {
  if (
    req.destination === "script" ||
    req.destination === "style" ||
    req.destination === "font" ||
    req.destination === "image"
  ) {
    return true;
  }
  try {
    const u = new URL(rawTarget);
    return /\\.(?:js|mjs|css|woff2?|ttf|eot|ico|png|jpe?g|webp|svg|gif)(?:\\?|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}`,
    `function isCacheableWebAsset(req, rawTarget) {
  if (
    req.destination === "script" ||
    req.destination === "style" ||
    req.destination === "font" ||
    req.destination === "image"
  ) {
    return true;
  }
  try {
    const u = new URL(rawTarget);
    if (/\\/(?:_next\\/static|static|assets|build|dist|chunks)\\//i.test(u.pathname)) return true;
    return /\\.(?:js|mjs|css|woff2?|ttf|eot|ico|png|jpe?g|webp|svg|gif|wasm)(?:\\?|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}`,
    'proxy-sw cacheable assets'
  );

  swCode = replaceExact(
    swCode,
    `  const validCaches = new Set([TG_CACHE_NAME, WEB_CACHE_NAME]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );`,
    `  const validCaches = new Set([SHELL_CACHE_NAME, TG_CACHE_NAME + "-sub-v14", WEB_CACHE_NAME]);
  const isManagedCache = (k) => k.startsWith("gw-shell-") || k.startsWith("tg-static-") || k.startsWith("web-static-");
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => isManagedCache(k) && !validCaches.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );`,
    'proxy-sw validCaches'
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

  const subPath = stripBase(url.pathname);

  if (isShellRoute(url.pathname)) {
    if (req.method === "GET" && subPath !== "/proxy-sw.js") {
      event.respondWith(handleShellAsset(req));
    }
    return;
  }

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
    `  if (req.referrer) reqHeaders.set("x-proxy-referer", req.referrer);`,
    `  if (req.referrer) {
    let refToSend = req.referrer;
    if (BASE_PATH) {
      try {
        const ru = new URL(refToSend);
        if (ru.origin === self.location.origin && ru.pathname.startsWith(BASE_PATH + "/__p/")) {
          ru.pathname = ru.pathname.slice(BASE_PATH.length);
          refToSend = ru.href;
        }
      } catch {}
    }
    reqHeaders.set("x-proxy-referer", refToSend);
  }`,
    'proxy-sw referer normalize'
  );

  swCode = replaceExact(
    swCode,
    `  const range = req.headers.get("range");
  if (range) reqHeaders.set("range", range);`,
    `  const range = req.headers.get("range");
  const isMediaReq = req.destination === "video" || req.destination === "audio";
  const isPlaylistUrl = /\\.(?:m3u8|mpd)(?:\\?|$)/i.test(rawTarget);
  if (range) {
    reqHeaders.set("range", range);
  } else if (isMediaReq && !isPlaylistUrl && req.method === "GET") {
    reqHeaders.set("range", "bytes=0-");
  }`,
    'proxy-sw range header'
  );

  swCode = replaceExact(
    swCode,
    `  const headers = new Headers();
  for (const [k, v] of upstream.headers.entries()) {
    const lk = k.toLowerCase();
    if (!STRIP_HEADERS.has(lk) && !lk.startsWith("x-proxy-") && lk !== "x-gateway-handled" && lk !== "x-final-url") {
      headers.set(k, v);
    }
  }`,
    `  const keepLength = upstream.status === 206 || Boolean(range);
  const headers = new Headers();
  for (const [k, v] of upstream.headers.entries()) {
    const lk = k.toLowerCase();
    if (lk === "content-length" && !keepLength) continue;
    if (lk !== "content-length" && STRIP_HEADERS.has(lk)) continue;
    if (!lk.startsWith("x-proxy-") && lk !== "x-gateway-handled" && lk !== "x-final-url") {
      headers.set(k, v);
    }
  }
  if (upstream.status === 206 && !headers.has("content-length")) {
    const cr = headers.get("content-range") || "";
    const m = cr.match(/^bytes\\s+(\\d+)-(\\d+)\\//i);
    if (m) {
      const len = Number(m[2]) - Number(m[1]) + 1;
      if (Number.isFinite(len) && len >= 0) headers.set("content-length", String(len));
    }
  }`,
    'proxy-sw keep range length'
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
    `  const finalCt = (headers.get("content-type") || "").toLowerCase();
  if ((upstream.status === 206 || finalCt.startsWith("video/") || finalCt.startsWith("audio/")) && !headers.has("accept-ranges")) {
    headers.set("accept-ranges", "bytes");
  }
  const isM3u8 = ct.includes("mpegurl") || rawTarget.split("?")[0].toLowerCase().endsWith(".m3u8");
  if (body && isM3u8) {
    const m3u8Text = await new Response(body).text();
    body = rewriteM3u8Playlist(m3u8Text, rawTarget);
    headers.delete("content-length");
  } else if (BASE_PATH && body && (ct.includes("text/html") || ct.includes("text/css"))) {
    let text = await new Response(body).text();
    if (text.includes("/__")) text = prefixGatewayPaths(text);
    if (ct.includes("text/html")) {
      const shimTag = buildJsMediaAndWorkerShim();
      if (/<head\\b[^>]*>/i.test(text)) {
        text = text.replace(/(<head\\b[^>]*>)/i, "$1\\n" + shimTag);
      } else {
        text = shimTag + "\\n" + text;
      }
    }
    body = text;
  }

  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

async function handleWebProxy(req, url, subPath) {
  const rawTarget = (subPath.slice("/__p/".length) + url.search).replace(/^(https?):\\/(?!\\/)/i, "$1://");`,
    'proxy-sw web proxy streaming'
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
    body = buildSubGuard() + "\\n" + prefixTgPaths(await new Response(body).text());
  } else if (
    body &&
    responseType.includes("text/html") &&
    (subPath === "/k/" || subPath.endsWith(".html"))
  ) {
    let html = prefixTgPaths(await new Response(body).text());
    const guardTag = BASE_PATH ? \`<script>\${buildSubGuard()}</script>\` : "";
    const embeddedFix = \`\${guardTag}<script>(function(){try{if(window.top===window.self){location.replace(\${JSON.stringify(BASE_PATH + "/")});return;}`,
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
  const tgCache = TG_CACHE_NAME + "-sub-v14";

  if (canCache && isImmutableTgAsset(subPath)) {
    const cache = await caches.open(tgCache);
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
    const cache = await caches.open(tgCache);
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

  const isHeavyOrRpc = /\/apiw\d*/i.test(subPath) || /\.(mp4|webm|mkv|mov|zip|rar|7z|pdf|apk|exe|bin)$/i.test(subPath);
  if (isHeavyOrRpc) {
    return fetchTgFromSupabase(req, url, subPath);
  }
  if (canCache && subPath.startsWith("/k/") && subPath !== "/k/" && !subPath.endsWith(".html")) {
    const localHit = (await caches.match(req).catch(() => null)) || (await caches.match(subPath).catch(() => null));
    if (localHit) return localHit;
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

  shellHtml = replaceExact(
    shellHtml,
    '<title>GraphCalc</title>',
    `<title>GraphCalc</title>
    <link rel="dns-prefetch" href="https://${tgProjectRef}.supabase.co">
    <link rel="preconnect" href="https://${tgProjectRef}.supabase.co" crossorigin>`,
    'shell preconnect'
  );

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
            if (!forceUpdate && navigator.serviceWorker.controller) return;
            if (swRegisterPromise) return swRegisterPromise;
            swRegisterPromise = (async () => {
                try {
                    const swUrl = BASE_PATH + '/proxy-sw.js';
                    const reg = await navigator.serviceWorker.register(swUrl, { scope: BASE_PATH + '/', updateViaCache: 'none' });
                    if (forceUpdate) {
                        await Promise.race([reg.update(), new Promise((r) => setTimeout(r, 800))]).catch(() => {});
                    }
                    const sw = reg.installing || reg.waiting;
                    if (sw) {
                        await new Promise((resolve) => {
                            const done = () => resolve();
                            setTimeout(done, 1200);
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
                fetch(BASE_PATH + '/__engine/clear-cookies', { method: 'POST', cache: 'no-store' }).catch(() => {});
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

        clearGatewayCookies();

        async function navigateTo(target, tab = activeTab) {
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
                if (!navigator.serviceWorker?.controller) await ensureProxyServiceWorker();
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

  shellHtml = replaceExact(
    shellHtml,
    '        createTab();',
    `        ensureProxyServiceWorker();
        try {
            const sbBase = 'https://' + ${JSON.stringify(tgProjectRef)} + '.supabase.co/functions/v1';
            fetch(sbBase + '/web-proxy', { method: 'HEAD', mode: 'no-cors', cache: 'no-store' }).catch(() => {});
            fetch(sbBase + '/tg-proxy/check?__gate=' + encodeURIComponent(${JSON.stringify(tgAccessKey)}), { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
        } catch {}
        createTab();`,
    'shell warmup & early sw'
  );

  shellHtml = replaceExact(
    shellHtml,
    `            if (visible && !tgViewLayer.firstElementChild) {
                await ensureProxyServiceWorker(true);`,
    `            if (visible && !tgViewLayer.firstElementChild) {
                if (navigator.serviceWorker && navigator.serviceWorker.controller) {
                    ensureProxyServiceWorker(true);
                } else {
                    await ensureProxyServiceWorker(true);
                }`,
    "shell non-blocking tg open"
  );

  shellHtml = replaceExact(
    shellHtml,
    "        window.addEventListener('message', (e) => {\n            const tab = tabs.find((item) => item.view.contentWindow === e.source);",
    "        window.addEventListener('message', (e) => {\n            if (e.origin === location.origin && e.data && e.data.type === 'GW_DOWNLOAD_BLOB' && (e.data.blob || e.data.buffer)) {\n                try {\n                    const blob = e.data.blob instanceof Blob\n                        ? e.data.blob\n                        : new Blob([e.data.buffer], { type: e.data.mime || 'application/octet-stream' });\n                    const fileName = e.data.name || 'telegram-file';\n                    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);\n\n                    if (!isIOS) {\n                        const topUrl = URL.createObjectURL(blob);\n                        const a = document.createElement('a');\n                        a.href = topUrl;\n                        a.download = fileName;\n                        a.style.display = 'none';\n                        document.body.appendChild(a);\n                        a.click();\n                        a.remove();\n                        setTimeout(() => { try { URL.revokeObjectURL(topUrl); } catch {} }, 60000);\n                        return;\n                    }\n\n                    // در iOS هرگز a.click() روی blob اجرا نشود (باعث کرش و ریلود PWA به ماشین‌حساب می‌شود)\n                    const oldBar = document.getElementById('gw-ios-dl-bar');\n                    if (oldBar) oldBar.remove();\n\n                    const sizeKB = Math.max(1, Math.round(blob.size / 1024));\n                    const sizeLabel = sizeKB >= 1024 ? (sizeKB / 1024).toFixed(1) + ' MB' : sizeKB + ' KB';\n\n                    const bar = document.createElement('div');\n                    bar.id = 'gw-ios-dl-bar';\n                    bar.dir = 'rtl';\n                    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,12px) + 12px);z-index:2147483647;background:rgba(24,26,32,0.96);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);color:#fff;border:1px solid rgba(255,255,255,0.14);border-radius:16px;padding:12px 14px;display:flex;align-items:center;gap:10px;box-shadow:0 12px 32px rgba(0,0,0,0.45);font-family:Vazirmatn,-apple-system,sans-serif;';\n\n                    const info = document.createElement('div');\n                    info.style.cssText = 'flex:1;min-width:0;';\n                    const title = document.createElement('div');\n                    title.textContent = fileName;\n                    title.style.cssText = 'font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:ltr;text-align:right;';\n                    const sub = document.createElement('div');\n                    sub.textContent = 'فایل آماده ذخیره است (' + sizeLabel + ')';\n                    sub.style.cssText = 'font-size:11px;color:#9ca3af;margin-top:2px;';\n                    info.append(title, sub);\n\n                    const saveBtn = document.createElement('button');\n                    saveBtn.type = 'button';\n                    saveBtn.textContent = 'ذخیره / اشتراک';\n                    saveBtn.style.cssText = 'background:#2b7fff;color:#fff;border:none;border-radius:10px;padding:8px 12px;font-size:12px;font-weight:600;font-family:inherit;white-space:nowrap;cursor:pointer;';\n                    saveBtn.onclick = async () => {\n                        try {\n                            const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });\n                            if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {\n                                await navigator.share({ files: [file], title: fileName });\n                                bar.remove();\n                            }\n                        } catch {}\n                    };\n\n                    const closeBtn = document.createElement('button');\n                    closeBtn.type = 'button';\n                    closeBtn.textContent = '✕';\n                    closeBtn.style.cssText = 'background:transparent;color:#9ca3af;border:none;font-size:16px;padding:4px 6px;cursor:pointer;';\n                    closeBtn.onclick = () => bar.remove();\n\n                    bar.append(info, saveBtn, closeBtn);\n                    document.body.appendChild(bar);\n                } catch {}\n                return;\n            }\n            const tab = tabs.find((item) => item.view.contentWindow === e.source);",
    'shell mobile download bridge'
  );

  shellHtml = replaceExact(
    shellHtml,
    "        window.addEventListener('message', (e) => {",
    "        // سپر تاریخچه پنجره اصلی تا back زدن داخل تلگرام به ماشین‌حساب برنگردد\n        (function installShellHistoryGuard() {\n            try {\n                if (!history.state || !history.state.__gwShellBase) {\n                    history.replaceState({ __gwShellBase: 1 }, '', location.href);\n                    history.pushState({ __gwShellActive: 1 }, '', location.href);\n                }\n                window.addEventListener('popstate', (ev) => {\n                    if (ev.state && ev.state.__gwShellBase) {\n                        history.pushState({ __gwShellActive: 1 }, '', location.href);\n                    }\n                });\n            } catch {}\n        })();\n\n        window.addEventListener('message', (e) => {",
    'shell top history guard'
  );

  await fs.writeFile(path.join(distDir, 'index.html'), shellHtml, 'utf8');

  let newtabHtml = await ejs.renderFile(path.join(rootDir, 'views', 'index.ejs'), {});
  newtabHtml = newtabHtml
    .replace(
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/mathlive/mathlive-fonts.css">',
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/mathlive/mathlive-fonts.css" media="print" onload="this.media=\'all\'">'
    )
    .replace(
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/mathlive/mathlive-static.css">',
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/mathlive/mathlive-static.css" media="print" onload="this.media=\'all\'">'
    );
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
    `      try {
        const check = await fetch(supabaseBase + "/check?__gate=" + encodeURIComponent(ACCESS_KEY), {
          cache: "no-store",
        });
        if (!check.ok) {
          msg.textContent = "دسترسی تایید نشد.";
          return;
        }

        const controllerReady = new Promise((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
        });

        const reg = await navigator.serviceWorker.register(swUrl, { scope: "/" });`,
    `      try {
        const controllerReady = new Promise((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
        });

        const reg = await navigator.serviceWorker.register(swUrl, { scope: ${JSON.stringify(BASE + '/')} });`,
    'tg skip check & register'
  );
  tgHtml = tgHtml.replaceAll('location.replace("/k/");', `location.replace(${JSON.stringify(BASE + '/k/')});`);

  await fs.writeFile(path.join(distDir, '__tg.html'), tgHtml, 'utf8');

  const redirectFallback = `<!doctype html><meta charset="utf-8"><script>location.replace(${JSON.stringify(BASE + '/')});</script>`;
  await fs.mkdir(path.join(distDir, 'k'), { recursive: true });
  await fs.writeFile(path.join(distDir, 'k', 'index.html'), redirectFallback, 'utf8');
  await fs.writeFile(path.join(distDir, '404.html'), redirectFallback, 'utf8');

  console.log(`✅ Restored clean #8 state for "${BASE || '/'}"`);
}

build().catch((err) => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
