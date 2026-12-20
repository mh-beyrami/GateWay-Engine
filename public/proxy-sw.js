const params = new URL(self.location.href).searchParams;
const PROJECT_REF = params.get("ref") || "";
const GATE_KEY = params.get("key") || "";
const TG_PROXY_BASE = PROJECT_REF
  ? `https://${PROJECT_REF}.supabase.co/functions/v1/tg-proxy`
  : "";
const WEB_PROXY_BASE = PROJECT_REF
  ? `https://${PROJECT_REF}.supabase.co/functions/v1/web-proxy`
  : "";

const TG_CACHE_NAME = "tg-static-k-v16";
const WEB_CACHE_NAME = "web-static-v5";
const SHELL_CACHE_NAME = "shell-static-v2";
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

function isShellRoute(pathname) {
  return (
    pathname === "/" ||
    pathname === "/proxy-sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname.startsWith("/__static/") ||
    pathname.startsWith("/__newtab") ||
    pathname.startsWith("/__browser-home") ||
    pathname.startsWith("/__tg")
  );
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
    pathname.startsWith("/k/assets/") ||
    /\.(wasm|woff2?|ttf|eot|svg|png|jpe?g|webp|gif|ico|tgs|webm|mp3|ogg)$/i.test(pathname)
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
    return /\.(?:js|mjs|css|woff2?|ttf|eot|ico|png|jpe?g|webp|svg|gif)(?:\?|$)/i.test(u.pathname);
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
  const validCaches = new Set([TG_CACHE_NAME, WEB_CACHE_NAME, SHELL_CACHE_NAME]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (isLatexOrShellFont(req, url)) {
    event.respondWith(handleShellStatic(req));
    return;
  }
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
});

function isLatexOrShellFont(req, url) {
  if (req.method !== "GET") return false;
  if (url.origin === self.location.origin) {
    if (
      url.pathname.startsWith("/k/") ||
      url.pathname.startsWith("/__sub__/") ||
      url.pathname.startsWith("/__p/") ||
      url.pathname.startsWith("/__engine/")
    ) {
      return false;
    }
    return (
      url.pathname.startsWith("/__static/") ||
      url.pathname === "/manifest.webmanifest" ||
      req.destination === "font" ||
      /\.(?:woff2?|ttf|otf|eot)(?:\?|$)/i.test(url.pathname) ||
      /(?:mathlive|katex)/i.test(url.pathname)
    );
  }
  const supabaseOrigin = PROJECT_REF ? `https://${PROJECT_REF}.supabase.co` : "";
  if (supabaseOrigin && url.origin === supabaseOrigin) return false;
  return (
    req.destination === "font" ||
    /\.(?:woff2?|ttf|otf|eot)(?:\?|$)/i.test(url.pathname) ||
    /(?:mathlive|katex).*\.(?:woff2?|ttf|otf|eot|css)(?:\?|$)/i.test(url.href)
  );
}

async function handleShellStatic(req) {
  const cache = await caches.open(SHELL_CACHE_NAME);
  const cached = await cache.match(req);
  if (cached) return cached;
  const fresh = await fetch(req);
  if (fresh && (fresh.status === 200 || fresh.type === "opaque")) {
    cache.put(req, fresh.clone()).catch(() => {});
  }
  return fresh;
}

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
  if (range) reqHeaders.set("range", range);
  if (req.referrer) reqHeaders.set("x-proxy-referer", req.referrer);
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
      if (isSubFrame) return blankHtmlResponse();
      return new Response("Web proxy edge function unavailable", {
        status: 502,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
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

  const headers = new Headers();
  for (const [k, v] of upstream.headers.entries()) {
    const lk = k.toLowerCase();
    if (!STRIP_HEADERS.has(lk) && !lk.startsWith("x-proxy-") && lk !== "x-gateway-handled" && lk !== "x-final-url") {
      headers.set(k, v);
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

  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

async function handleWebProxy(req, url) {
  const rawTarget = (url.pathname.slice("/__p/".length) + url.search).replace(/^(https?):\/(?!\/)/i, "$1://");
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

async function fetchTgFromSupabase(req, url) {
  const target = new URL(TG_PROXY_BASE + url.pathname + url.search);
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
    (url.pathname.endsWith("wallpaper-snapshot.css") || url.pathname.endsWith("skeleton-snapshot.css"))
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
    (url.pathname === "/k/" || url.pathname.endsWith("/"))
  ) {
    headers.set("content-type", "text/html; charset=utf-8");
  }

  if (upstream.status === 206 && !headers.has("content-length")) {
    const contentRange = headers.get("content-range") || "";
    const match = contentRange.match(/^bytes\s+(\d+)-(\d+)\//i);
    if (match) headers.set("content-length", String(Number(match[2]) - Number(match[1]) + 1));
  }

  let body = upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  const responseType = headers.get("content-type") || "";
  if (
    body &&
    responseType.includes("text/html") &&
    (url.pathname === "/k/" || url.pathname.endsWith(".html"))
  ) {
    let html = await new Response(body).text();
    const embeddedFix = `<script>(function(){try{if(window.top===window.self){location.replace('/');return;}var s=document.createElement('style');s.textContent='html.tg-ios-standalone #page-chats,html.tg-ios-standalone #auth-pages{top:0!important}html.tg-ios-standalone .media-viewer-topbar{top:0!important}';(document.head||document.documentElement).appendChild(s);var origOpen=window.open;if(typeof origOpen==='function'){window.open=function(u,t,f){if(t==='_top'||t==='_parent')t='_blank';return origOpen.call(this,u,t,f);};}document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[target]');if(a&&(a.target==='_top'||a.target==='_parent'))a.target='_blank';},true);var stack=[{state:null,url:location.href}],index=0;function firePop(st){var ev;try{ev=new PopStateEvent('popstate',{state:st});}catch(_){ev=document.createEvent('Event');ev.initEvent('popstate',true,true);ev.state=st;}window.dispatchEvent(ev);}Object.defineProperty(window.history,'state',{get:function(){return stack[index]?stack[index].state:null;},configurable:true});Object.defineProperty(window.history,'length',{get:function(){return stack.length;},configurable:true});window.history.pushState=function(st,_u,u){var next=stack[index].url;if(u!==undefined&&u!==null&&u!==''){try{next=new URL(String(u),next).href;}catch(_){}}stack=stack.slice(0,index+1);stack.push({state:st,url:next});index=stack.length-1;};window.history.replaceState=function(st,_u,u){var next=stack[index].url;if(u!==undefined&&u!==null&&u!==''){try{next=new URL(String(u),next).href;}catch(_){}}stack[index]={state:st,url:next};};window.history.go=function(d){var delta=Number(d)||0;if(!delta)return;var nextIdx=index+delta;if(nextIdx<0||nextIdx>=stack.length)return;setTimeout(function(){if(nextIdx<0||nextIdx>=stack.length)return;index=nextIdx;firePop(stack[index].state);},0);};window.history.back=function(){window.history.go(-1);};window.history.forward=function(){window.history.go(1);};}catch(_){}})();</script>`;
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

async function handleTgProxy(req, url) {
  const canCache = req.method === "GET" && !req.headers.has("range");
  const cacheKey = url.origin + url.pathname + url.search;

  if (canCache && isImmutableTgAsset(url.pathname)) {
    const cache = await caches.open(TG_CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const fresh = await fetchTgFromSupabase(req, url);
    const ct = (fresh.headers.get("content-type") || "").toLowerCase();
    const isBadMime = /\.(css|js|mjs|wasm)(?:\?|$)/i.test(url.pathname) && (ct.startsWith("text/plain") || ct.includes("text/html"));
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
}
