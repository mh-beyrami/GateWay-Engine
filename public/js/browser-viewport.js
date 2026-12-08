export function syncBrowserViewport(shell) {
    const viewport = window.visualViewport;
    const layoutHeight = document.body.clientHeight;
    const visibleHeight = viewport?.height;
    const keyboardOpen = Math.abs((viewport?.scale ?? 1) - 1) < 0.01 &&
        visibleHeight > 0 && layoutHeight - visibleHeight > 80;

    if (document.scrollingElement?.scrollTop || window.scrollY) {
        window.scrollTo(0, 0);
        if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    }
    shell.style.setProperty('--browser-height', keyboardOpen ? `${Math.floor(visibleHeight)}px` : '');
    shell.classList.toggle('keyboard-open', keyboardOpen);
}
