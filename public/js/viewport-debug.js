export function showViewportDebug() {
    const existing = document.getElementById('viewport-debug-report');
    if (existing) {
        existing.hidden = !existing.hidden;
        return;
    }
    const report = document.createElement('pre');
    report.id = 'viewport-debug-report';
    report.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 44px);left:4px;z-index:2147483647;margin:0;padding:6px;background:#111;color:#fff;font:11px/1.3 monospace;pointer-events:none';
    document.body.append(report);

    function measure() {
        const viewport = window.visualViewport;
        const box = (selector) => {
            const element = document.querySelector(selector);
            if (!element?.getClientRects().length) return '–';
            const { top, bottom } = element.getBoundingClientRect();
            return `${Math.round(top)} → ${Math.round(bottom)}`;
        };
        report.textContent = [
            `Standalone: ${navigator.standalone === true || matchMedia('(display-mode: standalone)').matches}`,
            `Screen: ${screen.height} | scroll: ${Math.round(scrollY)}`,
            `Window: ${innerHeight} | root: ${document.documentElement.clientHeight}`,
            `Visual: ${Math.round(viewport?.height ?? innerHeight)} | offset: ${Math.round(viewport?.offsetTop ?? 0)}`,
            `Body: ${box('body')}`,
            `Shell: ${box('#browser-shell')}`,
            `Views: ${box('#views')}`,
            `Calculator: ${document.body.classList.contains('stealth-locked') ? box('.gateway-view:not([hidden])') : '–'}`,
            `Footer: ${box('.gateway-home-footer')}`,
            `Telegram: ${box('#tg-view-layer iframe')}`,
        ].join('\n');
    }

    let queued = false;
    function schedule() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            measure();
        });
    }
    const observer = new ResizeObserver(schedule);
    for (const selector of ['body', '#browser-shell', '#views', '#gateway-home', '#tg-view-layer']) {
        observer.observe(document.querySelector(selector));
    }
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    schedule();
}
