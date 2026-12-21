/**
 * Fast, token-aware JavaScript rewriter for Gateway iframe isolation.
 * Skips string literals, template literals (including nested ${...}),
 * regex literals, and comments so it never corrupts minified bundles.
 *
 * Rewrites:
 * - window/self/globalThis.{top, parent, frameElement, location}
 * - document.location, top.location, parent.location
 * - Static ES module `import/export ... from "/..."` and dynamic `import("/...")`
 * - Turbopack `/_next/` chunk base path
 * - Strips //# sourceMappingURL= to avoid noisy 404s
 */

const PROXIED_PREFIX = '/__p/';
const SYSTEM_PREFIXES = ['/__p/', '/__engine/', '/__static/'];

const REGEX_PRECEDING_KEYWORDS = new Set([
    'return', 'case', 'throw', 'new', 'delete', 'typeof', 'void',
    'in', 'instanceof', 'of', 'yield', 'await', 'else', 'do', 'export', 'default',
]);

const MEMBER_REPLACEMENTS: Record<string, string> = {
    'window.top': 'window.__gwTop',
    'self.top': 'window.__gwTop',
    'globalThis.top': 'window.__gwTop',
    'window.parent': 'window.__gwParent',
    'self.parent': 'window.__gwParent',
    'globalThis.parent': 'window.__gwParent',
    'window.frameElement': 'window.__gwFrameEl',
    'self.frameElement': 'window.__gwFrameEl',
    'globalThis.frameElement': 'window.__gwFrameEl',
    'window.location': 'window.__gwLoc',
    'self.location': 'window.__gwLoc',
    'globalThis.location': 'window.__gwLoc',
    'document.location': 'window.__gwLoc',
    'top.location': 'window.__gwLoc',
    'parent.location': 'window.__gwLoc',
};

const ROOT_GLOBALS = new Set(['window', 'self', 'globalThis', 'document', 'top', 'parent']);

function isIdentStart(ch: string): boolean {
    const c = ch.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
}

function isIdentPart(ch: string): boolean {
    const c = ch.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 36;
}

function isWs(ch: string): boolean {
    return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v';
}

function proxifyModuleSpecifier(spec: string, target: URL): string {
    if (!spec || /^(?:data:|blob:|javascript:|node:)/i.test(spec)) return spec;
    if (SYSTEM_PREFIXES.some((p) => spec.startsWith(p))) return spec;
    // Leave bare package specifiers alone (e.g., "react", "lodash/fp")
    if (!spec.startsWith('/') && !spec.startsWith('./') && !spec.startsWith('../') && !/^https?:\/\//i.test(spec)) {
        return spec;
    }
    try {
        const resolved = spec.startsWith('//')
            ? new URL('https:' + spec)
            : new URL(spec, target.href);
        if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
            return `${PROXIED_PREFIX}${resolved.href}`;
        }
    } catch {}
    return spec;
}

/**
 * Rewrite a JavaScript source safely for execution inside the Gateway iframe.
 * Falls back cleanly to the input string if anything looks ambiguous.
 */
export function rewriteJavaScript(source: string, target: URL): string {
    if (!source) return source;

    // Fast path: strip sourceMappingURL comments first? Handled inline during scan.
    const needsScan =
        source.includes('location') ||
        source.includes('.top') ||
        source.includes('top.') ||
        source.includes('.parent') ||
        source.includes('parent.') ||
        source.includes('frameElement') ||
        source.includes('sourceMappingURL') ||
        source.includes('from') ||
        source.includes('import(') ||
        source.includes('TURBOPACK');

    if (!needsScan) return source;

    const len = source.length;
    let out = '';
    let i = 0;
    let lastSig = '';       // last significant punctuation char or keyword
    let lastWord = '';      // last identifier word
    let lastSigType: 'punct' | 'word' | 'val' | '' = '';
    let prevTokenWasDot = false;
    let prevWordWasFromOrImport = false;
    let prevTokenWasImportCall = false;
    const templateBraceDepths: number[] = [];
    let braceDepth = 0;

    function canStartRegex(): boolean {
        if (!lastSigType) return true;
        if (lastSigType === 'word') return REGEX_PRECEDING_KEYWORDS.has(lastWord);
        if (lastSigType === 'punct') {
            return '([{,;:=!&|?~^+-*%<>'.includes(lastSig);
        }
        return false;
    }

    function peekPrevNonWsChar(pos: number): string {
        let p = pos - 1;
        while (p >= 0 && isWs(source[p])) p--;
        return p >= 0 ? source[p] : '';
    }

    function peekNextNonWs(pos: number): { ch: string; idx: number } {
        let p = pos;
        while (p < len && isWs(source[p])) p++;
        return { ch: p < len ? source[p] : '', idx: p };
    }

    function readStringLiteral(quote: string): { raw: string; inner: string; end: number } | null {
        let p = i + 1;
        while (p < len) {
            const c = source[p];
            if (c === '\\') {
                p += 2;
                continue;
            }
            if (c === quote) {
                return {
                    raw: source.slice(i, p + 1),
                    inner: source.slice(i + 1, p),
                    end: p + 1,
                };
            }
            if (c === '\n' || c === '\r') return null;
            p++;
        }
        return null;
    }

    function readTemplateChunk(start: number): { nextIdx: number; enteredExpr: boolean } {
        let p = start;
        while (p < len) {
            const c = source[p];
            if (c === '\\') {
                p += 2;
                continue;
            }
            if (c === '`') {
                return { nextIdx: p + 1, enteredExpr: false };
            }
            if (c === '$' && source[p + 1] === '{') {
                return { nextIdx: p + 2, enteredExpr: true };
            }
            p++;
        }
        return { nextIdx: len, enteredExpr: false };
    }

    try {
        while (i < len) {
            const ch = source[i];

            // Whitespace
            if (isWs(ch)) {
                out += ch;
                i++;
                continue;
            }

            // Comments
            if (ch === '/' && source[i + 1] === '/') {
                const nl = source.indexOf('\n', i + 2);
                const end = nl === -1 ? len : nl;
                const comment = source.slice(i, end);
                if (/^\/\/[#@]\s*sourceMappingURL=/.test(comment)) {
                    // Strip sourceMappingURL to prevent 404 console spam
                } else {
                    out += comment;
                }
                i = end;
                continue;
            }
            if (ch === '/' && source[i + 1] === '*') {
                const close = source.indexOf('*/', i + 2);
                const end = close === -1 ? len : close + 2;
                out += source.slice(i, end);
                i = end;
                continue;
            }

            // String literals
            if (ch === '"' || ch === "'") {
                const str = readStringLiteral(ch);
                if (!str) {
                    // Bail cleanly on malformed string literal
                    return source;
                }
                if (prevWordWasFromOrImport || prevTokenWasImportCall) {
                    const rewritten = proxifyModuleSpecifier(str.inner, target);
                    out += rewritten !== str.inner ? `${ch}${rewritten}${ch}` : str.raw;
                } else {
                    out += str.raw;
                }
                i = str.end;
                lastSigType = 'val';
                lastWord = '';
                prevTokenWasDot = false;
                prevWordWasFromOrImport = false;
                prevTokenWasImportCall = false;
                continue;
            }

            // Template literals
            if (ch === '`') {
                const res = readTemplateChunk(i + 1);
                out += source.slice(i, res.nextIdx);
                i = res.nextIdx;
                if (res.enteredExpr) {
                    templateBraceDepths.push(braceDepth);
                    braceDepth++;
                    lastSig = '{';
                    lastSigType = 'punct';
                } else {
                    lastSigType = 'val';
                }
                lastWord = '';
                prevTokenWasDot = false;
                prevWordWasFromOrImport = false;
                prevTokenWasImportCall = false;
                continue;
            }

            // Closing brace: check if returning from template ${...}
            if (ch === '}') {
                out += ch;
                i++;
                if (braceDepth > 0) braceDepth--;
                if (templateBraceDepths.length && templateBraceDepths[templateBraceDepths.length - 1] === braceDepth) {
                    templateBraceDepths.pop();
                    const res = readTemplateChunk(i);
                    out += source.slice(i, res.nextIdx);
                    i = res.nextIdx;
                    if (res.enteredExpr) {
                        templateBraceDepths.push(braceDepth);
                        braceDepth++;
                        lastSig = '{';
                        lastSigType = 'punct';
                    } else {
                        lastSigType = 'val';
                    }
                    lastWord = '';
                    prevTokenWasDot = false;
                    prevWordWasFromOrImport = false;
                    prevTokenWasImportCall = false;
                    continue;
                }
                lastSig = '}';
                lastSigType = 'punct';
                lastWord = '';
                prevTokenWasDot = false;
                prevWordWasFromOrImport = false;
                prevTokenWasImportCall = false;
                continue;
            }

            if (ch === '{') {
                out += ch;
                i++;
                braceDepth++;
                lastSig = '{';
                lastSigType = 'punct';
                prevTokenWasDot = false;
                prevWordWasFromOrImport = false;
                prevTokenWasImportCall = false;
                continue;
            }

            // Regex literal vs division operator
            if (ch === '/') {
                if (canStartRegex()) {
                    let p = i + 1;
                    let inClass = false;
                    let closed = false;
                    while (p < len) {
                        const c = source[p];
                        if (c === '\\') {
                            p += 2;
                            continue;
                        }
                        if (c === '[') inClass = true;
                        else if (c === ']') inClass = false;
                        else if (c === '/' && !inClass) {
                            p++;
                            while (p < len && /[a-z]/i.test(source[p])) p++;
                            closed = true;
                            break;
                        } else if (c === '\n' || c === '\r') {
                            break;
                        }
                        p++;
                    }
                    if (closed) {
                        out += source.slice(i, p);
                        i = p;
                        lastSigType = 'val';
                        lastWord = '';
                        prevTokenWasDot = false;
                        prevWordWasFromOrImport = false;
                        prevTokenWasImportCall = false;
                        continue;
                    }
                }
                out += ch;
                i++;
                lastSig = '/';
                lastSigType = 'punct';
                prevTokenWasDot = false;
                prevWordWasFromOrImport = false;
                prevTokenWasImportCall = false;
                continue;
            }

            // Numbers
            if (ch >= '0' && ch <= '9') {
                let p = i + 1;
                while (p < len && (isIdentPart(source[p]) || source[p] === '.')) p++;
                out += source.slice(i, p);
                i = p;
                lastSigType = 'val';
                lastWord = '';
                prevTokenWasDot = false;
                prevWordWasFromOrImport = false;
                prevTokenWasImportCall = false;
                continue;
            }

            // Identifiers & member access rewrites
            if (isIdentStart(ch)) {
                let p = i + 1;
                while (p < len && isIdentPart(source[p])) p++;
                const word = source.slice(i, p);

                if (!prevTokenWasDot && ROOT_GLOBALS.has(word)) {
                    const afterWord = peekNextNonWs(p);
                    if (afterWord.ch === '.' && source[afterWord.idx + 1] !== '.') {
                        const afterDot = peekNextNonWs(afterWord.idx + 1);
                        if (afterDot.idx < len && isIdentStart(source[afterDot.idx])) {
                            let mp = afterDot.idx + 1;
                            while (mp < len && isIdentPart(source[mp])) mp++;
                            const prop = source.slice(afterDot.idx, mp);
                            const pair = `${word}.${prop}`;
                            const replacement = MEMBER_REPLACEMENTS[pair];
                            if (replacement) {
                                // Skip rewriting if this is a declaration/assignment target like `obj.location` already blocked by prevTokenWasDot;
                                // also guard against `delete window.top` or optional chaining inside assignment `window.location?.href` (safe!).
                                const prevCh = peekPrevNonWsChar(i);
                                // Avoid rewriting inside `class Foo { ... }`? Not applicable to `window.*`.
                                // Avoid rewriting `top.location = ...`? Wait: setter on `__gwLoc` handles direct assignment `window.__gwLoc = ...`!
                                if (prevCh !== '?') {
                                    out += replacement;
                                    i = mp;
                                    lastSigType = 'val';
                                    lastWord = prop;
                                    prevTokenWasDot = false;
                                    prevWordWasFromOrImport = false;
                                    prevTokenWasImportCall = false;
                                    continue;
                                }
                            }
                        }
                    }
                }

                // Track static `import ... from "..."` and dynamic `import("...")`
                const nextInfo = peekNextNonWs(p);
                const isStaticImportFrom =
                    word === 'from' && !prevTokenWasDot && (nextInfo.ch === '"' || nextInfo.ch === "'");
                const isSideEffectImport =
                    word === 'import' && !prevTokenWasDot && (nextInfo.ch === '"' || nextInfo.ch === "'");
                const isDynImport =
                    word === 'import' && !prevTokenWasDot && nextInfo.ch === '(';

                out += word;
                i = p;
                lastSigType = 'word';
                lastWord = word;
                prevTokenWasDot = false;
                prevWordWasFromOrImport = isStaticImportFrom || isSideEffectImport;
                prevTokenWasImportCall = isDynImport && false; // handled on '(' below
                if (isDynImport) lastWord = '__GW_IMPORT__';
                continue;
            }

            // Punctuation
            out += ch;
            const prevWasImport = lastWord === '__GW_IMPORT__' && ch === '(';
            if (ch === '+' && source[i + 1] === '+') {
                out += '+';
                i += 2;
                lastSigType = 'val';
            } else if (ch === '-' && source[i + 1] === '-') {
                out += '-';
                i += 2;
                lastSigType = 'val';
            } else {
                i++;
                if (ch === ')' || ch === ']') {
                    lastSigType = 'val';
                } else {
                    lastSig = ch;
                    lastSigType = 'punct';
                }
            }
            prevTokenWasDot = ch === '.';
            prevWordWasFromOrImport = false;
            prevTokenWasImportCall = prevWasImport;
            if (!prevWasImport && ch !== '(') lastWord = '';
        }
    } catch {
        return source;
    }

    // Turbopack runtime chunk base fix (preserved from earlier Gateway architecture)
    if (out.includes('TURBOPACK') && out.includes('registerChunk')) {
        const assetBase = JSON.stringify(PROXIED_PREFIX + target.origin + '/_next/');
        out = out.replace(/(["'])\/_next\/\1(?=\s*,\s*[\w$]+\s*=)/, () => assetBase);
    }

    return out;
}

export function isJsContentType(contentType: string): boolean {
    return /(?:javascript|ecmascript|jscript)/i.test(contentType);
}
