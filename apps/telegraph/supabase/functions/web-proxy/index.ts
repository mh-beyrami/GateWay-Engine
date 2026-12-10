const ACCESS_KEY = Deno.env.get("ACCESS_KEY") || "";
const PROXIED_PATH = "/__p/";
const SYSTEM_PREFIXES = ["/__p/", "/__engine/", "/__static/"];
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const INTERACTIVE_ERROR_STATUSES = new Set([401, 403, 429]);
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

const REMOVED_HEADERS = new Set([
  "content-security-policy",
  "content-security-policy-report-only",
  "content-disposition",
  "x-frame-options",
  "x-content-type-options",
  "cross-origin-resource-policy",
  "cross-origin-embedder-policy",
  "cross-origin-opener-policy",
  "access-control-allow-origin",
  "attribution-reporting-register-source",
  "attribution-reporting-register-trigger",
  "attribution-reporting-info",
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "set-cookie",
]);

interface GatewayIssue {
  title: string;
  description: string;
  hint: string;
  code: string;
}

const INVALID_ADDRESS: GatewayIssue = {
  title: "آدرس معتبر نیست",
  description: "Gateway نتوانست آدرس واردشده را به یک نشانی وب تبدیل کند.",
  hint: "املای آدرس را بررسی کن و دوباره واردش کن.",
  code: "INVALID_URL",
};

function isAuthorized(req: Request, parsed: URL): boolean {
  if (!ACCESS_KEY) return false;
  if (parsed.searchParams.get("__gate") === ACCESS_KEY) return true;
  if (req.headers.get("x-gate-key") === ACCESS_KEY) return true;
  return false;
}

function isBlockedAdUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return AD_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function isLogOrDownloadTrap(target: URL, contentType: string): boolean {
  if (/\.log$/i.test(target.pathname)) return true;
  if (
    contentType.includes("application/octet-stream") ||
    contentType.includes("text/x-log") ||
    contentType.includes("application/x-log")
  ) {
    return true;
  }
  return false;
}

function looksLikeHtml(text: string): boolean {
  const sample = text.trimStart().slice(0, 256).toLowerCase();
  return (
    sample.startsWith("<!doctype") ||
    sample.startsWith("<html") ||
    sample.startsWith("<head") ||
    sample.startsWith("<body") ||
    sample.startsWith("<meta") ||
    sample.startsWith("<title") ||
    sample.startsWith("<div") ||
    sample.startsWith("<script") ||
    sample.startsWith("<style")
  );
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderBlankHtml(): Response {
  return new Response('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>', {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "x-real-content-type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "x-real-content-type, x-proxy-location, x-proxy-set-cookie, x-gateway-handled, x-final-url",
      "x-gateway-handled": "1",
    },
  });
}

function renderSafeNavigationRecovery(): Response {
  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>صفحه خالی</title>
  <style>
    html, body { margin: 0; height: 100%; display: grid; place-items: center; background: #18181b; color: #e4e4e7; font-family: tahoma, sans-serif; }
    button { padding: 10px 18px; border-radius: 10px; border: 1px solid #3f3f46; background: #27272a; color: #fff; font-size: 14px; cursor: pointer; }
  </style>
</head>
<body>
  <button type="button" onclick="goBack()">بازگشت</button>
  <script>
    function goBack() {
      if (window.history.length > 1) {
        window.history.back();
      } else if (window.parent !== window) {
        window.parent.postMessage({ type: 'ENGINE_NAV', target: 'MAIN' }, '*');
      }
    }
    if (window.history.length > 1) {
      window.history.back();
    }
  </script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "x-real-content-type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "x-real-content-type, x-proxy-location, x-proxy-set-cookie, x-gateway-handled, x-final-url",
      "x-gateway-handled": "1",
    },
  });
}

function upstreamIssue(status: number): GatewayIssue {
  const messages: Record<number, [string, string]> = {
    401: ["سایت ورود می‌خواهد", "برای دیدن این صفحه باید ابتدا وارد حساب کاربری‌ات شوی."],
    403: ["سایت اجازهٔ دسترسی نداد", "ممکن است سایت دسترسی به این صفحه یا اتصال از طریق Gateway را محدود کرده باشد."],
    404: ["صفحه در سایت مقصد پیدا نشد", "آدرس را بررسی کن یا صفحهٔ اصلی سایت را باز کن."],
    408: ["مهلت پاسخ‌گویی سایت تمام شد", "کمی صبر کن و دوباره تلاش کن."],
    410: ["این صفحه دیگر در دسترس نیست", "برای پیدا کردن جایگزین، صفحهٔ اصلی سایت را بررسی کن."],
    429: ["سایت درخواست‌های زیادی دریافت کرده", "کمی صبر کن و دوباره تلاش کن."],
    451: ["دسترسی به این صفحه محدود است", "سایت مقصد این صفحه را به دلایل قانونی در دسترس قرار نداده است."],
  };
  const [title, hint] =
    messages[status] ??
    (status >= 500
      ? ["سایت مقصد با خطا روبه‌رو شد", "کمی صبر کن و دوباره تلاش کن."]
      : ["سایت مقصد درخواست را نپذیرفت", "آدرس و شرایط دسترسی به صفحه را بررسی کن."]);
  return {
    title,
    description: "این کد را سایت مقصد در پاسخ به درخواست برگرداند.",
    hint,
    code: `HTTP ${status}`,
  };
}

function connectionIssue(err: unknown): { status: number; issue: GatewayIssue } {
  const msg = err instanceof Error ? err.message : String(err);
  let title = "اتصال به سایت مقصد برقرار نشد";
  let description = "Gateway نتوانست پاسخ معتبری از سایت مقصد دریافت کند.";
  const hint = "دوباره تلاش کن یا بررسی کن که سایت مستقیم باز می‌شود.";
  let status = 502;
  let code = "UPSTREAM_CONNECTION";

  if (/dns|enotfound|name or service not known|failed to lookup/i.test(msg)) {
    title = "نشانی سایت پیدا نشد";
    description = "Gateway نتوانست دامنهٔ سایت مقصد را از طریق DNS پیدا کند.";
    code = "ENOTFOUND";
  } else if (/timed?\s*out|abort/i.test(msg)) {
    title = "سایت در مهلت تعیین‌شده پاسخ نداد";
    description = "Gateway منتظر پاسخ سایت مقصد ماند، اما پاسخی دریافت نکرد.";
    status = 504;
    code = "ETIMEDOUT";
  } else if (/refused/i.test(msg)) {
    description = "سرور مقصد اتصال را نپذیرفت.";
    code = "ECONNREFUSED";
  } else if (/reset/i.test(msg)) {
    description = "اتصال پیش از دریافت پاسخ کامل قطع شد.";
    code = "ECONNRESET";
  } else if (/tls|ssl|cert/i.test(msg)) {
    title = "ارتباط امن با سایت برقرار نشد";
    description = "هنگام برقرار کردن اتصال TLS با سایت مقصد خطا رخ داد.";
    code = "ERR_TLS_HANDSHAKE";
  }
  return { status, issue: { title, description, hint, code } };
}

function renderGatewayErrorHtml(status: number, issue: GatewayIssue, target?: URL): Response {
  const address = target ? target.origin + target.pathname + target.search : "";
  const retryUrl = target ? `${PROXIED_PATH}${target.href}` : "";
  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="gateway-error" content="${escapeHtml(issue.code)}">
  <title>${escapeHtml(issue.title)} | Gateway</title>
  <link rel="stylesheet" href="/__static/css/persian-font.css">
  <link rel="stylesheet" href="/__static/css/error.css">
</head>
<body class="error-page">
  <main class="error-layout">
    <article class="error-card" dir="rtl">
      <div class="error-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none"><path d="m16 4 12 7v10l-12 7-12-7V11l12-7Z" stroke="currentColor" stroke-width="1.7"/><path d="M16 10.5v6.5m0 4h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </div>
      <p class="error-kicker">خطا در باز کردن صفحه</p>
      <h1 data-error-title>${escapeHtml(issue.title)}</h1>
      <p data-error-description>${escapeHtml(issue.description)}</p>
      <dl>
        <div><dt>کد خطا</dt><dd dir="ltr" data-error-code>${escapeHtml(issue.code)}</dd></div>
        <div data-error-address-row ${address ? "" : "hidden"}><dt>آدرس</dt><dd dir="auto" data-error-address>${escapeHtml(address)}</dd></div>
      </dl>
      <p class="error-hint" data-error-hint>${escapeHtml(issue.hint)}</p>
      <a class="error-retry" data-gateway-retry href="${escapeHtml(retryUrl || "#")}" ${retryUrl ? "" : "hidden"}>تلاش دوباره</a>
    </article>
  </main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "x-real-content-type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "x-real-content-type, x-proxy-location, x-proxy-set-cookie, x-gateway-handled, x-final-url",
      "x-gateway-handled": "1",
    },
  });
}

function getInjectedScript(currentUrl: string): string {
  return `
<script>
(function () {
    const initialUrl = ${JSON.stringify(currentUrl)};
    const systemPrefixes = ${JSON.stringify(SYSTEM_PREFIXES)};

    function unwrap(value) {
        let result = String(value);
        for (let i = 0; i < 20; i++) {
            if (result.startsWith('/__p/')) {
                result = result.slice(5);
            } else {
                let parsed;
                try { parsed = new URL(result); } catch { break; }
                if (parsed.origin !== location.origin || !parsed.pathname.startsWith('/__p/')) break;
                result = parsed.pathname.slice(5) + parsed.search + parsed.hash;
            }
            if (result.startsWith('https:/') && !result.startsWith('https://')) result = 'https://' + result.slice(7);
            if (result.startsWith('http:/') && !result.startsWith('http://')) result = 'http://' + result.slice(6);
        }
        return result;
    }

    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    if (location.pathname.startsWith('/__p/') && unwrap(location.href) !== initialUrl) {
        try {
            originalReplaceState.call(history, history.state, '', '/__p/' + initialUrl);
        } catch {}
    }

    if (window.parent !== window) {
        window.parent.postMessage({ type: 'ENGINE_PAGE_START', url: location.href }, location.origin);
    }

    window.open = function () { return null; };

    function currentUrl() {
        const target = unwrap(location.href);
        return (target.startsWith('http://') || target.startsWith('https://')) && target !== location.href ? target : initialUrl;
    }

    function resolveUrl(value) {
        try {
            const resolved = new URL(unwrap(value), currentUrl());
            if (resolved.origin === location.origin && !systemPrefixes.some((prefix) => resolved.pathname.startsWith(prefix))) {
                return new URL(resolved.pathname + resolved.search + resolved.hash, new URL(currentUrl()).origin).href;
            }
            return resolved.href;
        } catch { return null; }
    }

    function isIgnored(value) {
        return typeof value !== 'string' || /^(data:|blob:|javascript:|#)/i.test(value);
    }

    function proxify(value) {
        if (isIgnored(value)) return value;
        if (value.startsWith('/__p/')) return '/__p/' + unwrap(value);
        if (systemPrefixes.some((prefix) => value.startsWith(prefix))) return value;
        if (value.startsWith('//')) return '/__p/https:' + value;
        const resolved = resolveUrl(value);
        return resolved ? '/__p/' + resolved : value;
    }

    function navigate(value) {
        const resolved = resolveUrl(value);
        if (!resolved) return;
        try {
            if (/\.log$/i.test(new URL(resolved).pathname)) return;
        } catch {}
        window.parent.postMessage({ type: 'ENGINE_NAV', target: resolved }, '*');
    }

    window.addEventListener('keydown', function (event) {
        if ((event.ctrlKey || event.metaKey) && ['t', 'w', 'Tab'].includes(event.key)) {
            event.preventDefault();
            window.parent.postMessage({ type: 'ENGINE_SHORTCUT', key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey }, '*');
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
        if (!link.isConnected || !href || /^(data:|blob:|javascript:)/i.test(href)) return;
        const target = resolveUrl(href);
        if (!target || !(target.startsWith('https://') || target.startsWith('http://'))) return;
        heldLink = { link, pointerId };
        window.parent.postMessage({ type: 'ENGINE_LINK_ACTIONS', target }, location.origin);
    }

    document.addEventListener('pointerdown', function (event) {
        cancelLinkPress();
        heldLink = null;
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        const link = event.target.closest?.('a[href]:not([download])');
        if (!link) return;
        linkPress = { link, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(showLinkActions, 500) };
    }, true);

    document.addEventListener('pointermove', function (event) {
        if (linkPress?.pointerId === event.pointerId &&
            Math.hypot(event.clientX - linkPress.x, event.clientY - linkPress.y) > 10) cancelLinkPress();
    }, true);

    for (const type of ['pointerup', 'pointercancel']) {
        document.addEventListener(type, function (event) {
            if (linkPress?.pointerId === event.pointerId) cancelLinkPress();
        }, true);
    }

    document.addEventListener('contextmenu', function (event) {
        const link = event.target.closest?.('a[href]');
        if (!link || (linkPress?.link !== link && heldLink?.link !== link)) return;
        if (event.pointerType && event.pointerType !== 'touch') return;
        showLinkActions();
        if (heldLink?.link === link) event.preventDefault();
    }, true);

    document.addEventListener('click', function (event) {
        if (!heldLink || !event.detail || event.target.closest?.('a') !== heldLink.link) return;
        if (event.pointerType && (event.pointerType !== 'touch' || event.pointerId !== heldLink.pointerId)) return;
        heldLink = null;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);

    document.addEventListener('click', function (event) {
        if (event.isTrusted) return;
        const link = event.target.closest?.('a[href]');
        if (link && (link.target.toLowerCase() === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);

    document.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.altKey) return;
        const link = event.target.closest('a');
        if (!link || !link.hasAttribute('href') || link.hasAttribute('download')) return;
        const href = link.getAttribute('href');
        if (isIgnored(href)) return;

        event.preventDefault();
        if (event.ctrlKey || event.metaKey || event.shiftKey || link.target === '_blank') {
            const target = resolveUrl(href);
            if (target) {
                try { if (/\.log$/i.test(new URL(target).pathname)) return; } catch {}
                window.parent.postMessage({ type: 'ENGINE_NEW_TAB', target, activate: event.shiftKey || (!event.ctrlKey && !event.metaKey) }, '*');
            }
        } else {
            navigate(href);
        }
    });

    document.addEventListener('auxclick', function (event) {
        if (event.defaultPrevented || event.button !== 1) return;
        const link = event.target.closest('a[href]');
        if (!link || link.hasAttribute('download') || isIgnored(link.getAttribute('href'))) return;
        const target = resolveUrl(link.getAttribute('href'));
        if (target) { event.preventDefault(); window.parent.postMessage({ type: 'ENGINE_NEW_TAB', target, activate: event.shiftKey }, '*'); }
    });

    document.addEventListener('submit', function (event) {
        const form = event.target.closest('form');
        if (!form || event.defaultPrevented || (form.method || 'get').toLowerCase() !== 'get') return;

        event.preventDefault();

        try {
            const action = new URL(unwrap(form.getAttribute('action') || ''), currentUrl());
            const params = new URLSearchParams(new FormData(form));
            params.forEach((value, key) => action.searchParams.set(key, value));
            if (form.target === '_blank') window.parent.postMessage({ type: 'ENGINE_NEW_TAB', target: action.href, activate: true }, '*');
            else navigate(action.href);
        } catch {}
    });

    const nativeSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
        const nextValue = ['src', 'href', 'action', 'poster'].includes(name.toLowerCase())
            ? proxify(value)
            : value;
        return nativeSetAttribute.call(this, name, nextValue);
    };

    function rewriteDynamicImage(image) {
        const value = image.getAttribute('src');
        if (!value || isIgnored(value) || value.startsWith('/__p/')) return;
        const rewritten = proxify(value);
        if (rewritten && rewritten !== value) nativeSetAttribute.call(image, 'src', rewritten);
    }
    new MutationObserver(function (mutations) {
        for (const mutation of mutations) {
            if (mutation.type === 'attributes') rewriteDynamicImage(mutation.target);
            else mutation.addedNodes.forEach(function (node) {
                if (node.nodeType !== Node.ELEMENT_NODE) return;
                if (node.matches('img')) rewriteDynamicImage(node);
                node.querySelectorAll('img[src]').forEach(rewriteDynamicImage);
            });
        }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

    const originalCreateElement = document.createElement.bind(document);
    document.createElement = function(tagName, options) {
        const el = originalCreateElement(tagName, options);
        const tag = String(tagName).toLowerCase();

        if (['script', 'img', 'iframe', 'link', 'source', 'video', 'audio'].includes(tag)) {
            try {
                let srcVal = '', hrefVal = '';
                Object.defineProperty(el, 'src', {
                    configurable: true,
                    get: function() { return srcVal || this.getAttribute('src') || ''; },
                    set: function(v) { srcVal = proxify(v); nativeSetAttribute.call(this, 'src', srcVal); }
                });
                Object.defineProperty(el, 'href', {
                    configurable: true,
                    get: function() { return hrefVal || this.getAttribute('href') || ''; },
                    set: function(v) { hrefVal = proxify(v); nativeSetAttribute.call(this, 'href', hrefVal); }
                });
            } catch(err) {}
        }
        return el;
    };

    history.pushState = function(state, unused, url) {
        if (url) url = proxify(url.toString());
        const result = originalPushState.call(this, state, unused, url);
        window.parent.postMessage({ type: 'ENGINE_URL', target: currentUrl() }, '*');
        return result;
    };

    history.replaceState = function(state, unused, url) {
        if (url) url = proxify(url.toString());
        const result = originalReplaceState.call(this, state, unused, url);
        window.parent.postMessage({ type: 'ENGINE_URL', target: currentUrl() }, '*');
        return result;
    };

    window.addEventListener('popstate', function () {
        window.parent.postMessage({ type: 'ENGINE_URL', target: currentUrl() }, '*');
    });

    const originalXHROpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        if (typeof url === 'string') {
            url = proxify(url);
        }
        return originalXHROpen.call(this, method, url, ...rest);
    };

    const originalFetch = window.fetch;
    window.fetch = function (...args) {
        if (typeof args[0] === 'string') {
            args[0] = proxify(args[0]);
        } else if (args[0] instanceof URL) {
            args[0] = proxify(args[0].href);
        } else if (args[0] && args[0] instanceof Request) {
            try {
                args[0] = new Request(proxify(args[0].url), args[0]);
            } catch(e) {}
        }
        return originalFetch.apply(this, args);
    };
})();
</script>`;
}

function proxifyResource(value: string, base: URL): string {
  if (
    !value ||
    /^(?:data:|blob:|javascript:|#)/i.test(value) ||
    SYSTEM_PREFIXES.some((prefix) => value.startsWith(prefix))
  ) {
    return value;
  }
  try {
    const resolved = new URL(value, base);
    return resolved.protocol === "http:" || resolved.protocol === "https:"
      ? `${PROXIED_PATH}${resolved.href}`
      : value;
  } catch {
    return value;
  }
}

function rewriteCssUrls(css: string, target: URL): string {
  return css
    .replace(/url\(\s*(['"]?)([^'"\)]*)\1\s*\)/gi, (match, quote: string, value: string) => {
      const path = value.trim();
      return path ? `url(${quote}${proxifyResource(path, target)}${quote})` : match;
    })
    .replace(
      /(@import\s+)(['"])([^'"]+)\2/gi,
      (_match, prefix: string, quote: string, value: string) =>
        `${prefix}${quote}${proxifyResource(value, target)}${quote}`
    );
}

function rewriteHtmlPaths(html: string, targetOrigin: string): string {
  let result = html
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "")
    .replace(/<meta[^>]+name\s*=\s*["']?referrer["']?[^>]*>/gi, "")
    .replace(/\bping\s*=\s*(["']).*?\1/gi, "");

  result = result.replace(
    /(\s(?:src|href|action|poster|data-src)\s*=\s*)(["'])\s*\/(?!\/|__p\/|__engine\/|__static\/)([^"']*?)\s*\2/gi,
    `$1$2${PROXIED_PATH}${targetOrigin}/$3$2`
  );

  result = result.replace(
    /(\s(?:src|href|action|poster|data-src)\s*=\s*)(["'])\s*\/\/([^"']+?)\s*\2/gi,
    `$1$2${PROXIED_PATH}https://$3$2`
  );

  result = result.replace(
    /(\s(?:src|href|action|poster|data-src)\s*=\s*)(["'])\s*(https?:\/\/[^"']*?)\s*\2/gi,
    (_match, prefix: string, quote: string, value: string) =>
      `${prefix}${quote}${PROXIED_PATH}${value}${quote}`
  );

  result = result.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, (script) => {
    if (!script.includes("self.__next_f.push")) return script;
    return script.replace(
      /(["'])\/_next\/static\/chunks\//g,
      `$1${PROXIED_PATH}${targetOrigin}/_next/static/chunks/`
    );
  });

  result = result.replace(
    /([;,\s]url\s*=\s*["']?)\/(?!\/|__p\/|__engine\/|__static\/)/gi,
    `$1${PROXIED_PATH}${targetOrigin}/`
  );

  return result;
}

function rewriteResponse(html: string, target: URL): string {
  const withoutAdScripts = html.replace(
    /<script\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>\s*<\/script\s*>/gi,
    (tag, _quote: string, src: string) => {
      try {
        return isBlockedAdUrl(new URL(src, target).href) ? "" : tag;
      } catch {
        return tag;
      }
    }
  );
  const rewritten = rewriteHtmlPaths(
    withoutAdScripts.replace(/integrity=(['"]).*?\1/gi, ""),
    target.origin
  ).replace(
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
<script src="/__static/js/persian-font.js"></script>`;
  const injection = fontInjection + getInjectedScript(target.href);

  if (/<head\b[^>]*>/i.test(rewritten)) {
    return rewritten.replace(/(<head\b[^>]*>)/i, `$1\n${injection}`);
  }
  if (/<html\b[^>]*>/i.test(rewritten)) {
    return rewritten.replace(/(<html\b[^>]*>)/i, `$1\n<head>${injection}</head>`);
  }
  return `${injection}\n${rewritten}`;
}

function isTurbopackRuntime(target: URL): boolean {
  return /^\/_next\/static\/chunks\/turbopack-[\w.-]+\.js$/.test(target.pathname);
}

function rewriteTurbopackRuntime(script: string, target: URL): string {
  if (!script.includes("TURBOPACK") || !script.includes("registerChunk")) return script;
  const assetBase = JSON.stringify(PROXIED_PATH + target.origin + "/_next/");
  return script.replace(/(["'])\/_next\/\1(?=\s*,\s*[\w$]+\s*=)/, () => assetBase);
}

function baseCorsHeaders(): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Expose-Headers": "x-real-content-type, x-proxy-location, x-proxy-set-cookie, x-gateway-handled, x-final-url",
  });
}

Deno.serve(async (req) => {
  const parsed = new URL(req.url);
  const cors = baseCorsHeaders();

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  if (parsed.pathname.endsWith("/ping")) {
    cors.set("Content-Type", "text/plain");
    return new Response("pong", { status: 200, headers: cors });
  }

  if (!isAuthorized(req, parsed)) {
    cors.set("Content-Type", "text/plain");
    return new Response("Not Found", { status: 404, headers: cors });
  }

  const isDoc = req.headers.get("x-proxy-is-document") === "1";
  const isSubFrame = req.headers.get("x-proxy-subframe") === "1";
  let rawTarget = (parsed.searchParams.get("__url") || "").trim();
  rawTarget = rawTarget.replace(/^(https?):\/(?!\/)/i, "$1://");

  if (isBlockedAdUrl(rawTarget)) {
    if (isSubFrame) return renderBlankHtml();
    if (isDoc) return renderSafeNavigationRecovery();
    cors.set("x-gateway-handled", "1");
    return new Response(null, { status: 204, headers: cors });
  }

  let target: URL;
  try {
    target = new URL(rawTarget);
    if (target.protocol !== "http:" && target.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
  } catch {
    if (isSubFrame) return renderBlankHtml();
    if (isDoc) return renderGatewayErrorHtml(400, INVALID_ADDRESS);
    cors.set("Content-Type", "text/plain");
    cors.set("x-gateway-handled", "1");
    return new Response("Gateway: INVALID_URL", { status: 400, headers: cors });
  }

  let upstreamReferer = `${target.origin}/`;
  const proxyRef = req.headers.get("x-proxy-referer") || "";
  try {
    const refUrl = new URL(proxyRef);
    if (refUrl.pathname.startsWith(PROXIED_PATH)) {
      const orig = new URL(
        (refUrl.pathname.slice(PROXIED_PATH.length) + refUrl.search).replace(/^(https?):\/(?!\/)/i, "$1://")
      );
      if (orig.protocol === "http:" || orig.protocol === "https:") {
        upstreamReferer = orig.href;
      }
    }
  } catch {}

  const clientUa = req.headers.get("user-agent") || "";
  const outHeaders = new Headers({
    "User-Agent": /Android|iPhone|iPad|iPod|Mobile/i.test(clientUa) ? clientUa : BROWSER_UA,
    "Accept": req.headers.get("accept") || "*/*",
    "Accept-Language": req.headers.get("accept-language") || "en-US,en;q=0.9",
    "Referer": upstreamReferer,
    "Origin": new URL(upstreamReferer).origin,
  });

  const ctIn = req.headers.get("content-type");
  if (ctIn) outHeaders.set("Content-Type", ctIn);
  const rangeIn = req.headers.get("range");
  if (rangeIn) outHeaders.set("Range", rangeIn);

  const controller = new AbortController();
  const timeout = isDoc ? setTimeout(() => controller.abort(), 25_000) : undefined;

  let currentMethod = req.method;
  let currentBody: BodyInit | null | undefined = ["GET", "HEAD"].includes(currentMethod) ? undefined : req.body;
  const collectedCookies: string[] = [];
  const jarCookies = new Map<string, string>();
  let upstreamRes!: Response;

  try {
    for (let hop = 0; hop < 8; hop++) {
      if (jarCookies.size > 0) {
        outHeaders.set(
          "Cookie",
          Array.from(jarCookies.entries())
            .map(([k, v]) => `${k}=${v}`)
            .join("; ")
        );
      }

      upstreamRes = await fetch(target.href, {
        method: currentMethod,
        headers: outHeaders,
        body: currentBody,
        redirect: "manual",
        signal: controller.signal,
      });

      const hopCookies = typeof upstreamRes.headers.getSetCookie === "function"
        ? upstreamRes.headers.getSetCookie()
        : [];
      for (const c of hopCookies) {
        collectedCookies.push(c.replace(/;\s*domain=[^;]*/gi, ""));
        const pair = c.split(";")[0];
        const eq = pair.indexOf("=");
        if (eq > 0) {
          jarCookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
      }

      const loc = upstreamRes.headers.get("location");
      if (REDIRECT_STATUSES.has(upstreamRes.status) && loc) {
        let nextUrl: URL;
        try {
          nextUrl = new URL(loc, target.href);
        } catch {
          break;
        }
        if ((nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") || nextUrl.href === target.href) {
          break;
        }
        await upstreamRes.body?.cancel().catch(() => {});
        target = nextUrl;
        outHeaders.set("Referer", target.href);
        outHeaders.set("Origin", target.origin);
        if ([301, 302, 303].includes(upstreamRes.status) && currentMethod !== "GET" && currentMethod !== "HEAD") {
          currentMethod = "GET";
          currentBody = undefined;
          outHeaders.delete("content-type");
        }
        continue;
      }
      break;
    }
  } catch (err) {
    if (timeout) clearTimeout(timeout);
    if (isSubFrame) return renderBlankHtml();
    const { status, issue } = connectionIssue(err);
    if (isDoc) return renderGatewayErrorHtml(status, issue, target);
    cors.set("Content-Type", "text/plain");
    cors.set("x-gateway-handled", "1");
    return new Response(`Gateway: ${issue.code}`, { status, headers: cors });
  } finally {
    if (timeout) clearTimeout(timeout);
  }

  const status = upstreamRes.status;
  const contentType = String(upstreamRes.headers.get("content-type") || "").toLowerCase();

  if (isDoc && (status === 204 || status === 205 || isLogOrDownloadTrap(target, contentType))) {
    return isSubFrame ? renderBlankHtml() : renderSafeNavigationRecovery();
  }

  if (isSubFrame && (contentType.includes("text/css") || /javascript|ecmascript/.test(contentType))) {
    return renderBlankHtml();
  }

  const resHeaders = baseCorsHeaders();
  resHeaders.set("x-gateway-handled", "1");
  resHeaders.set("x-final-url", target.href);

  if (collectedCookies.length > 0) {
    resHeaders.set("x-proxy-set-cookie", JSON.stringify(collectedCookies));
  }

  const interactiveError =
    upstreamRes.headers.get("www-authenticate") ||
    upstreamRes.headers.get("cf-mitigated") === "challenge" ||
    (contentType.includes("text/html") && INTERACTIVE_ERROR_STATUSES.has(status));

  if (
    status >= 400 &&
    status < 600 &&
    !interactiveError &&
    !rangeIn &&
    currentMethod !== "HEAD" &&
    isDoc
  ) {
    if (isSubFrame) return renderBlankHtml();
    const retryAfter = upstreamRes.headers.get("retry-after");
    const errResp = renderGatewayErrorHtml(status, upstreamIssue(status), target);
    if (retryAfter) errResp.headers.set("retry-after", retryAfter);
    if (collectedCookies.length > 0) {
      errResp.headers.set("x-proxy-set-cookie", resHeaders.get("x-proxy-set-cookie")!);
    }
    return errResp;
  }

  for (const [k, v] of upstreamRes.headers.entries()) {
    if (!REMOVED_HEADERS.has(k.toLowerCase())) {
      resHeaders.set(k, v);
    }
  }

  if (contentType) {
    resHeaders.set("x-real-content-type", contentType);
  }

  const location = upstreamRes.headers.get("location");
  if (REDIRECT_STATUSES.has(status) && location && !location.startsWith(PROXIED_PATH)) {
    try {
      resHeaders.set("x-proxy-location", `${PROXIED_PATH}${new URL(location, target.href).href}`);
    } catch {}
  }

  const mightBeTextOrSniffableHtml =
    currentMethod !== "HEAD" &&
    !rangeIn &&
    (contentType.includes("text/html") ||
      contentType.includes("text/css") ||
      (isTurbopackRuntime(target) && /javascript|ecmascript/.test(contentType)) ||
      (isDoc && (!contentType || contentType.includes("text/plain") || contentType.includes("xhtml"))));

  if (!mightBeTextOrSniffableHtml) {
    if (isDoc && status === 200 && currentMethod !== "HEAD" && !rangeIn) {
      const bytes = new Uint8Array(await upstreamRes.arrayBuffer());
      if (bytes.byteLength === 0) {
        return isSubFrame ? renderBlankHtml() : renderSafeNavigationRecovery();
      }
      return new Response(bytes, { status, headers: resHeaders });
    }
    const body = status === 204 || status === 304 ? null : upstreamRes.body;
    return new Response(body, { status, headers: resHeaders });
  }

  const text = await upstreamRes.text();
  if (isDoc && text.trim().length === 0) {
    return isSubFrame ? renderBlankHtml() : renderSafeNavigationRecovery();
  }

  const isHtmlPayload =
    contentType.includes("text/html") ||
    contentType.includes("xhtml") ||
    (isDoc && (!contentType || contentType.includes("text/plain")) && looksLikeHtml(text));

  if (isHtmlPayload) {
    resHeaders.set("Content-Type", "text/html; charset=utf-8");
    resHeaders.set("x-real-content-type", "text/html; charset=utf-8");
    resHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(rewriteResponse(text, target), { status, headers: resHeaders });
  }

  if (status === 200 && isTurbopackRuntime(target) && /javascript|ecmascript/.test(contentType)) {
    return new Response(rewriteTurbopackRuntime(text, target), { status, headers: resHeaders });
  }

  if (status === 200 && contentType.includes("text/css")) {
    return new Response(rewriteCssUrls(text, target), { status, headers: resHeaders });
  }

  return new Response(text, { status, headers: resHeaders });
});
