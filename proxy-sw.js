self.addEventListener("install", () => self.skipWaiting());
const BASE_PATH = "/GateWay-Engine";
const PROJECT_REF = "bbaryzngwacjjsuwmtqx";
const GATE_KEY = "Mohammad_1389";
const SHELL_CACHE_NAME = "gw-shell-v25";
const TG_PROXY_BASE = PROJECT_REF
  ? `https://${PROJECT_REF}.supabase.co/functions/v1/tg-proxy`
  : "";
const WEB_PROXY_BASE = PROJECT_REF
  ? `https://${PROJECT_REF}.supabase.co/functions/v1/web-proxy`
  : "";

const TG_CACHE_NAME = "tg-static-k-v15";
const WEB_CACHE_NAME = "web-static-v5";
const MAX_WEB_CACHE_ENTRIES = 400;
const DEFAULT_SEARCH_ENGINE = "https://duckduckgo.com/?q=";
const AD_HOSTS = [
  "juicyads.com",
  "juicyads.rocks",
  "jads.co",
  "onclckmn.com",
  "rapidfire.cc",
  "yektanet.com",
  "sabavision.com",
  "tapsell.ir",
  "mediaad.org",
  "kaprila.com",
  "najva.com",
  "adro.co",
  "adnegah.net",
  "anetwork.ir",
  "clickyab.com",
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adnxs.com",
  "taboola.com",
  "outbrain.com",
  "popads.net",
  "propellerads.com",
  "mgid.com",
];

const STRIP_HEADERS = new Set([
  "content-security-policy",
  "content-security-policy-report-only",
  "content-disposition",
  "permissions-policy",
  "feature-policy",
  "strict-transport-security",
  "x-frame-options",
  "clear-site-data",
  "content-encoding",
  "content-length",
  "transfer-encoding",
]);

function stripBase(pathname) {
  if (!BASE_PATH) return pathname;
  if (pathname === BASE_PATH || pathname === BASE_PATH + "/") return "/";
  if (pathname.startsWith(BASE_PATH + "/")) return pathname.slice(BASE_PATH.length);
  return pathname;
}

function buildJsMediaAndWorkerShim() {
  const baseJson = JSON.stringify(BASE_PATH);
  return `<script>(function(){
    if(window.__GW_MEDIA_SHIM__)return;
    window.__GW_MEDIA_SHIM__=true;
    var BASE=${baseJson};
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
        s=s.replace(/^(https?):\\/(?!\\/)/i,"$1://");
      }
      return s;
    }

    function pageBase(){
      var u=unwrap(location.href);
      return /^https?:\\/\\//i.test(u)?u:location.href;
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
  })();</script>`;
}

function rewriteM3u8Playlist(text, baseUrl) {
  return text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith("#")) {
      return line
        .replace(/URI="([^"]+)"/gi, (match, uri) => {
          if (/^(?:data:|blob:|#)/i.test(uri)) return match;
          try {
            const abs = new URL(uri, baseUrl).href;
            return `URI="${self.location.origin}${BASE_PATH}/__p/${abs}"`;
          } catch {
            return match;
          }
        })
        .replace(/URI='([^']+)'/gi, (match, uri) => {
          if (/^(?:data:|blob:|#)/i.test(uri)) return match;
          try {
            const abs = new URL(uri, baseUrl).href;
            return `URI='${self.location.origin}${BASE_PATH}/__p/${abs}'`;
          } catch {
            return match;
          }
        });
    }
    if (/^(?:data:|blob:)/i.test(trimmed)) return line;
    try {
      const abs = new URL(trimmed, baseUrl).href;
      return `${self.location.origin}${BASE_PATH}/__p/${abs}`;
    } catch {
      return line;
    }
  }).join("\n");
}

function prefixGatewayPaths(text) {
  if (!BASE_PATH) return text;
  const proxiedLen = BASE_PATH.length + 5;
  return text
    .replace(/(["'(=\s])\/(__p|__static|__engine)\//g, `$1${BASE_PATH}/$2/`)
    .replace(/\b(result|parsed\.pathname)\.slice\(5\)/g, `$1.slice(${proxiedLen})`);
}

function buildSubGuard() {
  if (!BASE_PATH) return "";
  const cfg = {
    B: BASE_PATH,
    O: self.location.origin,
    H: TG_PROXY_BASE || "",
    W: TG_PROXY_BASE ? TG_PROXY_BASE.replace(new RegExp("^https:", "i"), "wss:") : "",
    G: typeof GATE_KEY === "string" ? GATE_KEY : ""
  };
  function gwSubGuardClean(c) {
    if (globalThis.__GW_SUB_GUARD__) return;
    globalThis.__GW_SUB_GUARD__ = true;
    var B = c.B, O = c.O, H = c.H, W = c.W;
    var TG_RE = new RegExp("(^|\.)(web\.telegram\.org|telegram\.org|t\.me)$", "i");
    var HTTP_RE = new RegExp("^https?://", "i");
    var JS_RE = new RegExp("javascript", "i");

    function getGate() {
      if (c.G) return c.G;
      try {
        var g = new URLSearchParams((self.location && self.location.search) || "").get("__gate");
        if (g) { c.G = g; return g; }
      } catch (_) {}
      try {
        if (typeof localStorage !== "undefined") {
          var lg = localStorage.getItem("__gw_gate");
          if (lg) { c.G = lg; return lg; }
        }
      } catch (_) {}
      return "";
    }
    getGate();

    function attachGate(urlStr) {
      var u = new URL(urlStr);
      var gate = getGate();
      if (gate && !u.searchParams.has("__gate")) u.searchParams.set("__gate", gate);
      return u.toString();
    }

    function routeHttp(u) {
      try {
        var str = String(u);
        if (H && str.indexOf(H) === 0) return attachGate(str);
        if (str.indexOf("/k/") === 0 || str.indexOf("/__sub__/") === 0) return O + B + str;
        if (str.indexOf(O + "/k/") === 0 || str.indexOf(O + "/__sub__/") === 0) return O + B + str.slice(O.length);
        if (HTTP_RE.test(str)) {
          var parsed = new URL(str);
          if (TG_RE.test(parsed.hostname)) {
            var sub = parsed.hostname === "web.telegram.org"
              ? parsed.pathname
              : "/__sub__/" + parsed.hostname + parsed.pathname;
            return O + B + sub + parsed.search + parsed.hash;
          }
        }
      } catch (_) {}
      return u;
    }

    function routeWs(u) {
      try {
        var str = String(u);
        if (W && str.indexOf(W) === 0) return attachGate(str);
        var parsed = new URL(str, O);
        if (TG_RE.test(parsed.hostname) && W) {
          var sub = parsed.hostname === "web.telegram.org"
            ? parsed.pathname
            : "/__sub__/" + parsed.hostname + parsed.pathname;
          return attachGate(W + sub + parsed.search);
        }
        if (W && parsed.origin === O && (parsed.pathname.indexOf("/k/") === 0 || parsed.pathname.indexOf("/__sub__/") === 0 || parsed.pathname.indexOf("/apiws") !== -1)) {
          var cleanPath = parsed.pathname.indexOf(B + "/") === 0 ? parsed.pathname.slice(B.length) : parsed.pathname;
          return attachGate(W + cleanPath + parsed.search);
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
          var isJsMime = Boolean(opts && opts.type && JS_RE.test(opts.type));
          var isUntypedWorker = (!opts || !opts.type) && typeof p[0] === "string" &&
            (p[0].indexOf("importScripts") !== -1 || p[0].indexOf("onmessage") !== -1 || p[0].indexOf("addEventListener") !== -1);
          if (isJsMime || isUntypedWorker) {
            var nextCfg = { B: B, O: O, H: H, W: W, G: getGate() };
            var sc = "(" + gwSubGuardClean.toString() + ")(" + JSON.stringify(nextCfg) + ");" + String.fromCharCode(10);
            p = [sc].concat(p);
          }
        }
        return opts !== undefined ? new OB(p, opts) : new OB(p);
      };
      globalThis.Blob.prototype = OB.prototype;
      try { Object.setPrototypeOf(globalThis.Blob, OB); } catch (_) {}
    }
  }
  return "(" + gwSubGuardClean.toString() + ")(" + JSON.stringify(cfg) + ");";
}

function prefixTgPaths(text) {
  if (!BASE_PATH) return text;
  const origin = self.location.origin;
  const prefixedOrigin = origin + BASE_PATH;
  return text
    .split(prefixedOrigin).join(origin)
    .split(origin).join(prefixedOrigin)
    .replace(/(["'(=\s])\/(k|__sub__)\//g, `$1${BASE_PATH}/$2/`);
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
}

function isBlockedAdUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return AD_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function parseTargetUrl(rawQuery) {
  const target = String(rawQuery || "").trim();
  if (/^https?:\/\//i.test(target)) return target;
  if (target.includes(".") && !/\s/.test(target)) return `https://${target}`;
  return `${DEFAULT_SEARCH_ENGINE}${encodeURIComponent(target)}`;
}

function blankHtmlResponse() {
  return new Response('<!doctype html><meta charset="utf-8">', {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function safeBackHtml() {
  return new Response(
    `<!doctype html><html dir="rtl"><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:#18181b;color:#e4e4e7;font-family:tahoma,sans-serif"><button onclick="if(history.length>1)history.back();else if(parent!==window)parent.postMessage({type:'ENGINE_NAV',target:'MAIN'},'*');" style="padding:10px 18px;border-radius:10px;border:1px solid #3f3f46;background:#27272a;color:#fff;font-size:14px">بازگشت</button><script>if(history.length>1)history.back();</script></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );
}

function isImmutableTgAsset(pathname) {
  if (
    (pathname.startsWith("/k/") && /\.(?:js|mjs|css)$/i.test(pathname)) ||
    pathname.startsWith("/k/assets/") ||
    /\.(wasm|woff2?|ttf|eot|svg|png|jpe?g|webp|ico|tgs|mp3|ogg)$/i.test(pathname)
  ) {
    return true;
  }
  if (
    pathname.startsWith("/__sub__/") &&
    (pathname.includes(".telegram-cdn.org/") ||
      pathname.includes(".telesco.pe/") ||
      /\/file\//i.test(pathname))
  ) {
    return true;
  }
  return false;
}

function isCacheableWebAsset(req, rawTarget) {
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
    if (/\/(?:_next\/static|static|assets|build|dist|chunks)\//i.test(u.pathname)) return true;
    return /\.(?:js|mjs|css|woff2?|ttf|eot|ico|png|jpe?g|webp|svg|gif|wasm)(?:\?|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}

async function trimWebCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length > MAX_WEB_CACHE_ENTRIES) {
      const excess = keys.length - MAX_WEB_CACHE_ENTRIES;
      for (let i = 0; i < excess; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch {}
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const validCaches = new Set([SHELL_CACHE_NAME, TG_CACHE_NAME + "-sub-v19", WEB_CACHE_NAME]);
  const isManagedCache = (k) => k.startsWith("gw-shell-") || k.startsWith("tg-static-") || k.startsWith("web-static-");
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => isManagedCache(k) && !validCaches.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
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
});

async function handleLocalSetTarget(req) {
  try {
    const data = await req.json();
    const target = data && data.target;
    if (typeof target !== "string" || !target.trim() || target === "MAIN") {
      return Response.json({ success: true, url: "/__newtab" });
    }
    const parsed = new URL(parseTargetUrl(target));
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
    return Response.json({
      success: true,
      url: `/__p/${parsed.href}`,
      displayUrl: parsed.href,
    });
  } catch {
    return Response.json(
      {
        success: false,
        error: {
          title: "آدرس معتبر نیست",
          description: "Gateway نتوانست آدرس واردشده را به یک نشانی وب تبدیل کند.",
          hint: "املای آدرس را بررسی کن و دوباره واردش کن.",
          code: "INVALID_URL",
        },
      },
      { status: 400 }
    );
  }
}

async function fetchWebFromSupabase(req, rawTarget) {
  const isDoc =
    req.mode === "navigate" ||
    req.destination === "document" ||
    req.destination === "iframe" ||
    req.destination === "frame";
  const isSubFrame =
    Boolean(req.referrer && req.referrer.includes("/__p/")) &&
    (req.destination === "iframe" || req.destination === "frame");

  const reqHeaders = new Headers();
  const accept = req.headers.get("accept");
  if (accept) reqHeaders.set("accept", accept);
  const contentType = req.headers.get("content-type");
  if (contentType) reqHeaders.set("content-type", contentType);
  const range = req.headers.get("range");
  const isMediaReq = req.destination === "video" || req.destination === "audio";
  const isPlaylistUrl = /\.(?:m3u8|mpd)(?:\?|$)/i.test(rawTarget);
  if (range) {
    reqHeaders.set("range", range);
  } else if (isMediaReq && !isPlaylistUrl && req.method === "GET") {
    reqHeaders.set("range", "bytes=0-");
  }
  if (req.referrer) {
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
  }
  if (isDoc) reqHeaders.set("x-proxy-is-document", "1");
  if (isSubFrame) reqHeaders.set("x-proxy-subframe", "1");

  let method = req.method;
  let bodyBuf = null;
  if (method !== "GET" && method !== "HEAD") {
    bodyBuf = await req.arrayBuffer();
  }

  let currentTarget = rawTarget;
  let upstream = null;

  for (let hop = 0; hop < 6; hop++) {
    const targetEndpoint = new URL(WEB_PROXY_BASE);
    targetEndpoint.searchParams.set("__gate", GATE_KEY);
    targetEndpoint.searchParams.set("__url", currentTarget);

    const init = {
      method,
      headers: reqHeaders,
      mode: "cors",
      credentials: "omit",
      cache: "no-cache",
      redirect: "manual",
    };
    if (bodyBuf && method !== "GET" && method !== "HEAD") {
      init.body = bodyBuf;
    }

    upstream = await fetch(targetEndpoint.toString(), init);

    if (upstream.status === 404 && !upstream.headers.has("x-gateway-handled")) {
      return fetch(req);
    }

    const proxyLocation = upstream.headers.get("x-proxy-location");
    if (proxyLocation && [301, 302, 303, 307, 308].includes(upstream.status)) {
      const nextUrl = proxyLocation.startsWith("/__p/")
        ? proxyLocation.slice("/__p/".length)
        : new URL(proxyLocation, self.location.origin).pathname.slice("/__p/".length);
      if (!nextUrl || nextUrl === currentTarget) break;
      currentTarget = nextUrl;
      if ([301, 302, 303].includes(upstream.status)) {
        method = "GET";
        bodyBuf = null;
        reqHeaders.delete("content-type");
      }
      continue;
    }
    break;
  }

  if (isDoc && (upstream.status === 204 || upstream.status === 205)) {
    return isSubFrame ? blankHtmlResponse() : safeBackHtml();
  }

  const keepLength = upstream.status === 206 || Boolean(range);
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
    const m = cr.match(/^bytes\s+(\d+)-(\d+)\//i);
    if (m) {
      const len = Number(m[2]) - Number(m[1]) + 1;
      if (Number.isFinite(len) && len >= 0) headers.set("content-length", String(len));
    }
  }

  const realCt = upstream.headers.get("x-real-content-type");
  if (realCt) headers.set("content-type", realCt);

  const rawCookies = upstream.headers.get("x-proxy-set-cookie");
  if (rawCookies) {
    try {
      const list = JSON.parse(rawCookies);
      if (Array.isArray(list)) {
        for (const c of list) headers.append("Set-Cookie", c);
      }
    } catch {}
  }

  let body = upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  const ct = (headers.get("content-type") || "").toLowerCase();

  if (isSubFrame && (ct.includes("text/css") || /javascript|ecmascript/.test(ct))) {
    return blankHtmlResponse();
  }

  if (body && isDoc && upstream.status === 200 && (!ct || ct.startsWith("text/plain"))) {
    const reader = body.getReader();
    const first = await reader.read();
    if (first.done || !first.value || first.value.byteLength === 0) {
      return isSubFrame ? blankHtmlResponse() : safeBackHtml();
    }
    const preview = new TextDecoder().decode(first.value.slice(0, 256)).trimStart().toLowerCase();
    if (
      preview.startsWith("<!doctype") ||
      preview.startsWith("<html") ||
      preview.startsWith("<head") ||
      preview.startsWith("<body") ||
      preview.startsWith("<div") ||
      preview.startsWith("<script") ||
      preview.startsWith("<style")
    ) {
      headers.set("content-type", "text/html; charset=utf-8");
    }
    body = new ReadableStream({
      start(controller) {
        controller.enqueue(first.value);
      },
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel(reason) {
        reader.cancel(reason);
      },
    });
  }

  const finalCt = (headers.get("content-type") || "").toLowerCase();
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
      if (/<head\b[^>]*>/i.test(text)) {
        text = text.replace(/(<head\b[^>]*>)/i, "$1\n" + shimTag);
      } else {
        text = shimTag + "\n" + text;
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
  const rawTarget = (subPath.slice("/__p/".length) + url.search).replace(/^(https?):\/(?!\/)/i, "$1://");
  if (isBlockedAdUrl(rawTarget)) {
    const isDoc = req.mode === "navigate" || req.destination === "document" || req.destination === "iframe";
    const isSubFrame =
      Boolean(req.referrer && req.referrer.includes("/__p/")) &&
      (req.destination === "iframe" || req.destination === "frame");
    if (isSubFrame) return blankHtmlResponse();
    return isDoc ? safeBackHtml() : new Response(null, { status: 204 });
  }

  const canCache = req.method === "GET" && !req.headers.has("range") && isCacheableWebAsset(req, rawTarget);
  if (canCache) {
    const cache = await caches.open(WEB_CACHE_NAME);
    const cached = await cache.match(url.href);
    if (cached) return cached;

    const fresh = await fetchWebFromSupabase(req, rawTarget);
    const ct = (fresh.headers.get("content-type") || "").toLowerCase();
    if (fresh.status === 200 && !ct.includes("text/html")) {
      cache.put(url.href, fresh.clone()).then(() => trimWebCache(cache)).catch(() => {});
    }
    return fresh;
  }

  return fetchWebFromSupabase(req, rawTarget);
}

async function fetchTgFromSupabase(req, url, subPath) {
  const target = new URL(TG_PROXY_BASE + subPath + url.search);
  target.searchParams.set("__gate", GATE_KEY);
  target.searchParams.set("__origin", self.location.origin);

  const reqHeaders = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) reqHeaders.set("content-type", contentType);
  const range = req.headers.get("range");
  if (range) reqHeaders.set("range", range);

  const init = {
    method: req.method,
    headers: reqHeaders,
    mode: "cors",
    credentials: "omit",
    cache: "no-cache",
    redirect: "follow",
  };

  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  const upstream = await fetch(target.toString(), init);

  if (
    upstream.status === 404 &&
    (subPath.endsWith("wallpaper-snapshot.css") || subPath.endsWith("skeleton-snapshot.css"))
  ) {
    return new Response("", {
      status: 200,
      headers: { "content-type": "text/css; charset=utf-8" },
    });
  }

  const headers = new Headers();
  for (const [k, v] of upstream.headers.entries()) {
    if (!STRIP_HEADERS.has(k.toLowerCase())) {
      headers.set(k, v);
    }
  }

  const realCt = upstream.headers.get("x-real-content-type");
  if (realCt) {
    headers.set("content-type", realCt);
  } else if (
    (headers.get("content-type") || "").startsWith("text/plain") &&
    (subPath === "/k/" || subPath.endsWith("/"))
  ) {
    headers.set("content-type", "text/html; charset=utf-8");
  }

  let body = upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  const responseType = (headers.get("content-type") || "").toLowerCase();
  if (BASE_PATH && body && /javascript|ecmascript/.test(responseType)) {
    body = buildSubGuard() + "\n" + prefixTgPaths(await new Response(body).text());
  } else if (
    body &&
    responseType.includes("text/html") &&
    (subPath === "/k/" || subPath.endsWith(".html"))
  ) {
    let html = prefixTgPaths(await new Response(body).text());
    const guardTag = BASE_PATH ? `<script>${buildSubGuard()}</script>` : "";
    const embeddedFix = `${guardTag}<script>(function(){try{if(window.top===window.self){location.replace(${JSON.stringify(BASE_PATH + "/")});return;}var s=document.createElement('style');s.textContent='html.tg-ios-standalone #page-chats,html.tg-ios-standalone #auth-pages{top:0!important}html.tg-ios-standalone .media-viewer-topbar{top:0!important}';(document.head||document.documentElement).appendChild(s);var origOpen=window.open;if(typeof origOpen==='function'){window.open=function(u,t,f){if(t==='_top'||t==='_parent')t='_blank';return origOpen.call(this,u,t,f);};}document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[target]');if(a&&(a.target==='_top'||a.target==='_parent'))a.target='_blank';},true);var stack=[{state:null,url:location.href}],index=0;function firePop(st){var ev;try{ev=new PopStateEvent('popstate',{state:st});}catch(_){ev=document.createEvent('Event');ev.initEvent('popstate',true,true);ev.state=st;}window.dispatchEvent(ev);}Object.defineProperty(window.history,'state',{get:function(){return stack[index]?stack[index].state:null;},configurable:true});Object.defineProperty(window.history,'length',{get:function(){return stack.length;},configurable:true});window.history.pushState=function(st,_u,u){var next=stack[index].url;if(u!==undefined&&u!==null&&u!==''){try{next=new URL(String(u),next).href;}catch(_){}}stack=stack.slice(0,index+1);stack.push({state:st,url:next});index=stack.length-1;};window.history.replaceState=function(st,_u,u){var next=stack[index].url;if(u!==undefined&&u!==null&&u!==''){try{next=new URL(String(u),next).href;}catch(_){}}stack[index]={state:st,url:next};};window.history.go=function(d){var delta=Number(d)||0;if(!delta)return;var nextIdx=index+delta;if(nextIdx<0||nextIdx>=stack.length)return;setTimeout(function(){if(nextIdx<0||nextIdx>=stack.length)return;index=nextIdx;firePop(stack[index].state);},0);};window.history.back=function(){window.history.go(-1);};window.history.forward=function(){window.history.go(1);};}catch(_){}})();</script>`;
    html = html.includes("</head>")
      ? html.replace("</head>", `${embeddedFix}</head>`)
      : embeddedFix + html;
    body = html;
  }
  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

async function handleTgProxy(req, url, subPath) {
  const canCache = req.method === "GET" && !req.headers.has("range");
  const cacheKey = url.origin + url.pathname + url.search;
  const tgCache = TG_CACHE_NAME + "-sub-v19";

  if (canCache && isImmutableTgAsset(subPath)) {
    const cache = await caches.open(tgCache);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const fresh = await fetchTgFromSupabase(req, url, subPath);
    const ct = (fresh.headers.get("content-type") || "").toLowerCase();
    const isBadMime = /\.(css|js|mjs|wasm)(?:\?|$)/i.test(subPath) && (ct.startsWith("text/plain") || ct.includes("text/html"));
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

  if (canCache && subPath.startsWith("/k/") && subPath !== "/k/" && !subPath.endsWith(".html")) {
    const localHit = (await caches.match(req).catch(() => null)) || (await caches.match(subPath).catch(() => null));
    if (localHit) return localHit;
  }

  return fetchTgFromSupabase(req, url, subPath);
}
