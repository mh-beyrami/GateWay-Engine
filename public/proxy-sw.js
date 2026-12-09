const params = new URL(self.location.href).searchParams;
const PROJECT_REF = params.get("ref") || "";
const GATE_KEY = params.get("key") || "";
const SUPABASE_BASE = PROJECT_REF
  ? `https://${PROJECT_REF}.supabase.co/functions/v1/tg-proxy`
  : "";

const CACHE_NAME = "tg-static-k-v12";

const STRIP_HEADERS = new Set([
  "content-security-policy",
  "content-security-policy-report-only",
  "permissions-policy",
  "feature-policy",
  "strict-transport-security",
  "x-frame-options",
  "clear-site-data",
  "content-encoding",
  "content-length",
  "transfer-encoding",
]);

function isGatewayRoute(pathname) {
  return (
    pathname === "/" ||
    pathname === "/proxy-sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/__p" ||
    pathname.startsWith("/__p/") ||
    pathname.startsWith("/__engine/") ||
    pathname.startsWith("/__static/") ||
    pathname.startsWith("/__newtab") ||
    pathname.startsWith("/__browser-home") ||
    pathname.startsWith("/__tg")
  );
}

function isImmutableAsset(pathname) {
  if (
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

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
  if (!GATE_KEY || !SUPABASE_BASE) return;
  if (isGatewayRoute(url.pathname)) return;

  if (req.mode === "navigate" && req.destination === "document") {
    event.respondWith(Response.redirect(self.location.origin + "/", 302));
    return;
  }

  if (url.pathname === "/k") {
    event.respondWith(Response.redirect(self.location.origin + "/k/", 302));
    return;
  }

  event.respondWith(handleProxy(req, url));
});

async function fetchFromSupabase(req, url) {
  const target = new URL(SUPABASE_BASE + url.pathname + url.search);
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

  let body = (upstream.status === 204 || upstream.status === 304) ? null : upstream.body;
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

async function handleProxy(req, url) {
  const canCache = req.method === "GET" && !req.headers.has("range");
  const cacheKey = url.origin + url.pathname + url.search;

  if (canCache && isImmutableAsset(url.pathname)) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const fresh = await fetchFromSupabase(req, url);
    if (fresh.status === 200) {
      cache.put(cacheKey, fresh.clone()).catch(() => {});
    }
    return fresh;
  }

  if (canCache && (url.pathname === "/k/" || url.pathname.endsWith(".html"))) {
    const cache = await caches.open(CACHE_NAME);
    try {
      const fresh = await fetchFromSupabase(req, url);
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

  return fetchFromSupabase(req, url);
}
