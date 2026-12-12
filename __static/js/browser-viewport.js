export function syncBrowserViewport(shell) {
    const viewport = window.visualViewport;
    const standalone = navigator.standalone === true ||
        window.matchMedia('(display-mode: standalone)').matches;
    if (standalone) {
        document.documentElement.style.setProperty('height', `${screen.height}px`, 'important');
        document.body.style.setProperty('height', `${screen.height}px`, 'important');
        document.body.style.setProperty('bottom', 'auto', 'important');
    } else {
        document.documentElement.style.removeProperty('height');
        document.body.style.removeProperty('height');
        document.body.style.removeProperty('bottom');
    }
    const layoutHeight = document.body.clientHeight;
    const visibleHeight = viewport?.height;
    const keyboardOpen = Math.abs((viewport?.scale ?? 1) - 1) < 0.01 &&
        visibleHeight > 0 && layoutHeight - visibleHeight > 80;

    if (document.scrollingElement?.scrollTop || window.scrollY) {
        window.scrollTo(0, 0);
        if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    }
    shell.style.setProperty(
        '--browser-height',
        keyboardOpen ? `${Math.floor(visibleHeight)}px` : standalone ? `${screen.height}px` : ''
    );
    shell.style.setProperty(
        '--browser-top',
        keyboardOpen ? `${Math.max(0, Math.floor(viewport.offsetTop))}px` : '0px'
    );
    shell.classList.toggle('keyboard-open', keyboardOpen);
}
