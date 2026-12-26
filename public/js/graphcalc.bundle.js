/* GraphCalc v2 single-file bundle (generated from public/js/graphcalc/*) */

const __mods = {};

__mods["math-core.js"] = (() => {
/**
 * GraphCalc pure math engine (zero DOM dependencies, no eval/new Function).
 * Supports explicit y=f(x), explicit-y x=g(y), implicit F(x,y)=G(x,y),
 * inequalities (< <= > >=), compound inequalities, polar r=f(theta),
 * parametric (x(t), y(t)), points (a,b), user functions f(x)=...,
 * sliders/parameters a=2, derivatives f'(x) & d/dx, definite integrals,
 * summations/products, piecewise/domain restrictions {cond}, nested |x|,
 * floor/ceil, Persian digits, scientific notation, and RAD/DEG modes.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const RESERVED_VARS = new Set(['x', 'y', 't', 'theta', 'r']);
const BUILTIN_CONSTS = {
  pi: Math.PI,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  e: Math.E,
  infty: Infinity,
  infinity: Infinity,
};

const COMP_OPS = new Set(['=', '<', '<=', '>', '>=', '!=']);

const BUILTIN_FN_NAMES = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan', 'acot', 'asec', 'acsc',
  'arcsin', 'arccos', 'arctan', 'arccot', 'arcsec', 'arccsc',
  'atan2',
  'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch',
  'asinh', 'acosh', 'atanh', 'arcsinh', 'arccosh', 'arctanh',
  'sqrt', 'cbrt', 'nthroot', 'abs', 'ln', 'log', 'exp',
  'floor', 'ceil', 'round', 'trunc', 'sign', 'sgn', 'fract',
  'mod', 'min', 'max', 'gcd', 'lcm', 'nCr', 'nPr', 'fact', 'gamma',
  'hypot', 'clamp', 'step', 'deriv', 'int',
]);

const TRIG_FNS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc']);
const INV_TRIG_FNS = new Set([
  'asin', 'acos', 'atan', 'acot', 'asec', 'acsc',
  'arcsin', 'arccos', 'arctan', 'arccot', 'arcsec', 'arccsc',
]);

const FN_ALIASES = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  arccot: 'acot',
  arcsec: 'asec',
  arccsc: 'acsc',
  arcsinh: 'asinh',
  arccosh: 'acosh',
  arctanh: 'atanh',
  sgn: 'sign',
  ncr: 'nCr',
  npr: 'nPr',
};

const SORTED_FN_NAMES = Array.from(BUILTIN_FN_NAMES).sort((a, b) => b.length - a.length);
const SORTED_CONST_NAMES = Object.keys(BUILTIN_CONSTS).sort((a, b) => b.length - a.length);

const MAX_EVAL_DEPTH = 24;

function normalizeDigits(str) {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

function normalizeLatex(raw) {
  let s = normalizeDigits(String(raw ?? '')).trim();
  if (!s) return '';

  // Remove MathLive placeholder markers
  s = s.replace(/\\placeholder\{[^}]*\}/g, ' ');
  s = s.replace(/#\?/g, ' ');
  s = s.replace(/#@/g, ' ');

  // Normalize unicode symbols
  s = s
    .replace(/\u2212|\u2013|\u2014/g, '-')
    .replace(/×|·|⋅|\u00b7/g, '*')
    .replace(/÷/g, '/')
    .replace(/\*\*/g, '^')
    .replace(/π/g, '\\pi ')
    .replace(/θ/g, '\\theta ')
    .replace(/τ/g, '\\tau ')
    .replace(/φ|ϕ/g, '\\phi ')
    .replace(/∞/g, '\\infty ')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/⌊/g, '\\lfloor ')
    .replace(/⌋/g, '\\rfloor ')
    .replace(/⌈/g, '\\lceil ')
    .replace(/⌉/g, '\\rceil ')
    .replace(/√/g, '\\sqrt ')
    .replace(/∫/g, '\\int ')
    .replace(/∑/g, '\\sum ')
    .replace(/∏/g, '\\prod ')
    .replace(/′|’/g, "'")
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/،/g, ',')
    .replace(/−/g, '-');

  // Unwrap LaTeX sizing & cosmetic wrappers
  s = s
    .replace(/\\(?:left|right|big|Big|bigg|Bigg|middle)\s*/g, '')
    .replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle)\b/g, ' ')
    .replace(/\\(?:,|;|:|!|quad|qquad|enspace|space)\b/g, ' ')
    .replace(/\\(?:dfrac|tfrac|cfrac)\b/g, '\\frac')
    .replace(/\\cdot\b|\\times\b|\\ast\b/g, '*')
    .replace(/\\div\b/g, '/')
    .replace(/\\le(?:q|qslant)?\b/g, '<=')
    .replace(/\\ge(?:q|qslant)?\b/g, '>=')
    .replace(/\\ne(?:q)?\b/g, '!=')
    .replace(/\\lt\b/g, '<')
    .replace(/\\gt\b/g, '>')
    .replace(/\\vert\b|\\lvert\b|\\rvert\b/g, '|')
    .replace(/\\operatorname\*?\{([^{}]+)\}/g, '$1')
    .replace(/\\(?:mathrm|mathit|mathbf|text)\{([^{}]+)\}/g, '$1')
    .replace(/\\prime\b/g, "'")
    .replace(/\\d(?=[a-zA-Z]\b)/g, 'd')
    .replace(/\u2061|\u2062|\u200b|\u200c|\ufeff/g, '');

  // Clean escaped prime combinations produced by MathLive: f^{\prime}(x) -> f'(x)
  s = s.replace(/\^\{\s*('{1,3})\s*\}/g, '$1');
  s = s.replace(/\^\s*'/g, "'");

  return s.trim();
}

// ---------- Tokenizer ----------

function tokenize(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;

  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Escaped braces \{ and \} represent condition/piecewise braces in LaTeX
    if (ch === '\\') {
      const next = src[i + 1];
      if (next === '{') {
        tokens.push({ type: 'cbrace', val: '{' });
        i += 2;
        continue;
      }
      if (next === '}') {
        tokens.push({ type: 'cbrace', val: '}' });
        i += 2;
        continue;
      }
      if (next === '|') {
        tokens.push({ type: 'bar', val: '|' });
        i += 2;
        continue;
      }
      if (next === '(' || next === ')') {
        tokens.push({ type: 'paren', val: next });
        i += 2;
        continue;
      }
      if (next === '[' || next === ']') {
        tokens.push({ type: 'paren', val: next });
        i += 2;
        continue;
      }
      if (next === ',' || next === ';' || next === '!' || next === ':' || next === ' ') {
        i += 2;
        continue;
      }
      i++;
      let cmd = '';
      while (i < n && /[a-zA-Z]/.test(src[i])) cmd += src[i++];
      if (!cmd) {
        return { error: 'دستور ناشناخته بعد از «\\»' };
      }
      if (cmd === 'frac') tokens.push({ type: 'frac' });
      else if (cmd === 'sqrt') tokens.push({ type: 'sqrt' });
      else if (cmd === 'int') tokens.push({ type: 'int' });
      else if (cmd === 'sum') tokens.push({ type: 'sum' });
      else if (cmd === 'prod') tokens.push({ type: 'prod' });
      else if (cmd === 'lfloor') tokens.push({ type: 'lfloor' });
      else if (cmd === 'rfloor') tokens.push({ type: 'rfloor' });
      else if (cmd === 'lceil') tokens.push({ type: 'lceil' });
      else if (cmd === 'rceil') tokens.push({ type: 'rceil' });
      else if (cmd === 'pi' || cmd === 'tau' || cmd === 'phi' || cmd === 'infty') {
        tokens.push({ type: 'const', val: cmd });
      } else if (cmd === 'theta') {
        tokens.push({ type: 'ident', val: 'theta' });
      } else if (cmd === 'log') {
        tokens.push({ type: 'fn', val: 'log' });
      } else if (cmd === 'ln') {
        tokens.push({ type: 'fn', val: 'ln' });
      } else if (cmd === 'exp') {
        tokens.push({ type: 'fn', val: 'exp' });
      } else if (cmd === 'mod') {
        tokens.push({ type: 'op', val: '%' });
      } else if (cmd === 'cdot' || cmd === 'times') {
        tokens.push({ type: 'op', val: '*' });
      } else if (cmd === 'div') {
        tokens.push({ type: 'op', val: '/' });
      } else if (BUILTIN_FN_NAMES.has(cmd)) {
        tokens.push({ type: 'fn', val: FN_ALIASES[cmd] || cmd });
      } else if (cmd === 'left' || cmd === 'right') {
        continue;
      } else if (cmd === 'operatorname' || cmd === 'mathrm' || cmd === 'text') {
        continue;
      } else {
        return { error: `دستور یا تابع ناشناخته: \\${cmd}` };
      }
      continue;
    }

    // Numbers including scientific notation (e.g. 1e-5, 2.3E+4)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < n && /[0-9]/.test(src[i + 1]))) {
      let num = '';
      let dots = 0;
      while (i < n && /[0-9.]/.test(src[i])) {
        if (src[i] === '.') {
          dots++;
          if (dots > 1) return { error: 'عدد نامعتبر (چند نقطه اعشار)' };
        }
        num += src[i++];
      }
      // Scientific notation only when followed by [+-]?digit
      if (i < n && (src[i] === 'e' || src[i] === 'E')) {
        const afterE = src[i + 1];
        const afterSign = src[i + 2];
        const isSci =
          /[0-9]/.test(afterE || '') ||
          ((afterE === '+' || afterE === '-') && /[0-9]/.test(afterSign || ''));
        if (isSci) {
          num += src[i++];
          if (src[i] === '+' || src[i] === '-') num += src[i++];
          while (i < n && /[0-9]/.test(src[i])) num += src[i++];
        }
      }
      const value = Number(num);
      if (!Number.isFinite(value)) return { error: `عدد خارج از بازه مجاز: ${num}` };
      tokens.push({ type: 'num', val: value });
      continue;
    }

    if (ch === '.') {
      return { error: 'نقطه اعشار تنها مجاز نیست' };
    }

    // Multi-char comparisons
    const two = src.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '!=') {
      tokens.push({ type: 'comp', val: two });
      i += 2;
      continue;
    }
    if (ch === '=' || ch === '<' || ch === '>') {
      tokens.push({ type: 'comp', val: ch });
      i++;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%') {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'fact', val: '!' });
      i++;
      continue;
    }
    if (ch === "'") {
      let count = 0;
      while (i < n && src[i] === "'") {
        count++;
        i++;
      }
      tokens.push({ type: 'prime', count });
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', val: ',' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon', val: ':' });
      i++;
      continue;
    }
    if (ch === '_') {
      tokens.push({ type: 'underscore', val: '_' });
      i++;
      continue;
    }
    if (ch === '|') {
      tokens.push({ type: 'bar', val: '|' });
      i++;
      continue;
    }
    if ('(){}[]'.includes(ch)) {
      tokens.push({ type: 'paren', val: ch });
      i++;
      continue;
    }

    // Identifiers, built-in functions, implicit letter products (e.g., ax, 2xy, sin2x)
    if (/[a-zA-Z]/.test(ch)) {
      let word = '';
      while (i < n && /[a-zA-Z]/.test(src[i])) word += src[i++];

      // Support subscripted single-letter names like a_1 or x_0 (only if not followed by something else before checking)
      if (word.length === 1 && src[i] === '_') {
        let j = i + 1;
        let sub = '';
        if (src[j] === '{') {
          j++;
          while (j < n && src[j] !== '}') {
            if (!/[a-zA-Z0-9]/.test(src[j])) {
              sub = '';
              break;
            }
            sub += src[j++];
          }
          if (src[j] === '}' && sub) {
            i = j + 1;
            tokens.push({ type: 'ident', val: `${word}_${sub}` });
            continue;
          }
        } else if (/[0-9a-zA-Z]/.test(src[j] || '')) {
          while (j < n && /[0-9]/.test(src[j])) sub += src[j++];
          if (sub) {
            i = j;
            tokens.push({ type: 'ident', val: `${word}_${sub}` });
            continue;
          }
        }
      }

      // Exact matches first
      const lower = word.toLowerCase();
      if (BUILTIN_FN_NAMES.has(word)) {
        tokens.push({ type: 'fn', val: FN_ALIASES[word] || word });
        continue;
      }
      if (BUILTIN_FN_NAMES.has(lower)) {
        tokens.push({ type: 'fn', val: FN_ALIASES[lower] || lower });
        continue;
      }
      if (lower === 'theta') {
        tokens.push({ type: 'ident', val: 'theta' });
        continue;
      }
      if (lower in BUILTIN_CONSTS && lower !== 'e') {
        tokens.push({ type: 'const', val: lower });
        continue;
      }
      if (word === 'e') {
        tokens.push({ type: 'const', val: 'e' });
        continue;
      }
      if (word === 'dx' || word === 'dy' || word === 'dt' || word === 'dn' || word === 'dk') {
        // Keep differential token hint when preceded by integral; otherwise split into letters
        tokens.push({ type: 'word', val: word });
        continue;
      }

      // Greedy split: functions -> multi-char constants -> theta -> single letter
      let pos = 0;
      while (pos < word.length) {
        const rest = word.slice(pos);
        const restLower = rest.toLowerCase();
        const fnHit = SORTED_FN_NAMES.find(
          (name) => name.length > 1 && restLower.startsWith(name.toLowerCase())
        );
        if (fnHit) {
          tokens.push({ type: 'fn', val: FN_ALIASES[fnHit] || fnHit });
          pos += fnHit.length;
          continue;
        }
        if (restLower.startsWith('theta')) {
          tokens.push({ type: 'ident', val: 'theta' });
          pos += 5;
          continue;
        }
        const constHit = SORTED_CONST_NAMES.find(
          (name) => name.length > 1 && restLower.startsWith(name)
        );
        if (constHit) {
          tokens.push({ type: 'const', val: constHit });
          pos += constHit.length;
          continue;
        }
        const letter = rest[0];
        if (letter === 'e') {
          tokens.push({ type: 'const', val: 'e' });
        } else {
          tokens.push({ type: 'ident', val: letter });
        }
        pos += 1;
      }
      continue;
    }

    return { error: `نویسه غیرمجاز: «${ch}»` };
  }

  // Expand ambiguous 'word' tokens (like dx/dt) only when not used as integration differential
  const expanded = [];
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.type === 'word') {
      // Check if it looks like d<var> at end or before comma/close-paren/cbrace/comp
      const prev = tokens[k - 1];
      const next = tokens[k + 1];
      const looksLikeDiff =
        t.val.length === 2 &&
        t.val[0] === 'd' &&
        (!next ||
          next.type === 'comma' ||
          next.type === 'cbrace' ||
          next.type === 'comp' ||
          (next.type === 'paren' && (next.val === ')' || next.val === '}')));
      if (looksLikeDiff && prev && prev.type !== 'frac') {
        expanded.push({ type: 'diff', varName: t.val[1] });
      } else {
        for (const ch of t.val) {
          expanded.push(ch === 'e' ? { type: 'const', val: 'e' } : { type: 'ident', val: ch });
        }
      }
    } else {
      expanded.push(t);
    }
  }

  return { tokens: expanded };
}

// ---------- Parser ----------

function parseTokens(tokens) {
  let idx = 0;
  let absDepth = 0;
  const peek = (offset = 0) => tokens[idx + offset];
  const consume = () => tokens[idx++];

  function canCloseAbs(prevToken) {
    if (!prevToken || absDepth <= 0) return false;
    return (
      prevToken.type === 'num' ||
      prevToken.type === 'const' ||
      prevToken.type === 'ident' ||
      prevToken.type === 'fact' ||
      prevToken.type === 'rfloor' ||
      prevToken.type === 'rceil' ||
      prevToken.type === 'bar_close' ||
      (prevToken.type === 'paren' &&
        (prevToken.val === ')' || prevToken.val === '}' || prevToken.val === ']'))
    );
  }

  function isOpeningBar() {
    const t = peek();
    if (!t || t.type !== 'bar') return false;
    const prev = idx > 0 ? tokens[idx - 1] : null;
    if (absDepth === 0) return true;
    return !canCloseAbs(prev);
  }

  function canStartFactor(t) {
    if (!t) return false;
    if (t.type === 'bar') return isOpeningBar();
    return (
      t.type === 'num' ||
      t.type === 'const' ||
      t.type === 'ident' ||
      t.type === 'fn' ||
      t.type === 'frac' ||
      t.type === 'sqrt' ||
      t.type === 'int' ||
      t.type === 'sum' ||
      t.type === 'prod' ||
      t.type === 'lfloor' ||
      t.type === 'lceil' ||
      (t.type === 'paren' && (t.val === '(' || t.val === '[' || t.val === '{'))
    );
  }

  function isDifferentialHere() {
    const t = peek();
    if (!t) return false;
    if (t.type === 'diff') return true;
    if (t.type === 'ident' && t.val === 'd') {
      const n1 = peek(1);
      if (n1 && n1.type === 'ident' && n1.val.length === 1) {
        const n2 = peek(2);
        if (
          !n2 ||
          n2.type === 'comma' ||
          n2.type === 'cbrace' ||
          n2.type === 'comp' ||
          (n2.type === 'paren' && (n2.val === ')' || n2.val === '}'))
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function consumeDifferential() {
    const t = consume();
    if (t.type === 'diff') return t.varName;
    const v = consume();
    return v.val;
  }

  // Extract trailing domain/condition braces \{cond\} when at top level
  function peekIsConditionBrace() {
    const t = peek();
    if (!t) return false;
    if (t.type === 'cbrace' && t.val === '{') return true;
    return false;
  }

  function parseBracedOrSingleExpr() {
    const t = peek();
    if (!t) throw new Error('عبارت ناقص است');
    if (t.type === 'paren' && t.val === '{') {
      consume();
      if (peek() && peek().type === 'paren' && peek().val === '}') {
        throw new Error('مقدار داخل آکولاد خالی است');
      }
      const node = parseExpression();
      const end = consume();
      if (!end || end.type !== 'paren' || end.val !== '}') {
        throw new Error('آکولاد «}» بسته نشده است');
      }
      return node;
    }
    if (t.type === 'paren' && t.val === '(') {
      return parseParenGroup('(', ')');
    }
    return parseUnary();
  }

  function parseParenGroup(open, close) {
    const start = consume();
    if (!start || start.type !== 'paren' || start.val !== open) {
      throw new Error(`انتظار «${open}» می‌رفت`);
    }
    if (peek() && peek().type === 'paren' && peek().val === close) {
      throw new Error('پرانتز خالی مجاز نیست');
    }
    const inner = parseExpression();
    const end = consume();
    if (!end || end.type !== 'paren' || end.val !== close) {
      throw new Error(`«${close}» بسته نشده است`);
    }
    return inner;
  }

  function parseComparisonChain(allowSingle = true) {
    const first = parseExpression();
    if (!peek() || peek().type !== 'comp') {
      return allowSingle ? first : null;
    }
    const parts = [first];
    const ops = [];
    while (peek() && peek().type === 'comp') {
      ops.push(consume().val);
      parts.push(parseExpression());
    }
    return { type: 'compChain', ops, parts };
  }

  function parseConditionOrPiecewise() {
    const isEsc = peek().type === 'cbrace';
    consume(); // '{'
    const closeType = isEsc ? 'cbrace' : 'paren';

    // Check empty
    if (peek() && peek().type === closeType && peek().val === '}') {
      throw new Error('شرط داخل آکولاد خالی است');
    }

    const branches = [];
    let fallback = null;

    while (peek() && !(peek().type === closeType && peek().val === '}')) {
      const exprOrCond = parseComparisonChain(true);
      if (peek() && peek().type === 'colon') {
        consume();
        if (exprOrCond.type !== 'compChain') {
          throw new Error('قبل از «:» باید یک شرط قرار بگیرد');
        }
        const valExpr = parseExpression();
        branches.push({ cond: exprOrCond, value: valExpr });
      } else if (exprOrCond.type === 'compChain' && branches.length === 0) {
        // Pure domain restriction e.g. {x > 0} or {-2 <= x <= 2}
        const end = consume();
        if (!end || end.type !== closeType || end.val !== '}') {
          throw new Error('آکولاد شرط بسته نشده است');
        }
        return { kind: 'domain', cond: exprOrCond };
      } else {
        fallback = exprOrCond;
      }

      if (peek() && peek().type === 'comma') {
        consume();
      } else {
        break;
      }
    }

    const end = consume();
    if (!end || end.type !== closeType || end.val !== '}') {
      throw new Error('آکولاد شرط بسته نشده است');
    }
    if (branches.length === 0) {
      throw new Error('شرط معتبر نیست');
    }
    return { kind: 'piecewise', branches, fallback };
  }

  function parseExpression() {
    // Allow standalone piecewise expression \{cond: val, ...\}
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = consume().val;
      const right = parseTerm();
      left = { type: 'bin', op, left, right };
    }
    return left;
  }

  function parseTerm() {
    let left = parseImplicitMul();
    while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/' || peek().val === '%')) {
      const op = consume().val;
      const right = parseImplicitMul();
      left = { type: 'bin', op, left, right };
    }
    return left;
  }

  function parseImplicitMul() {
    let left = parseUnary();
    while (canStartFactor(peek())) {
      if (isDifferentialHere()) break;
      const right = parseUnary();
      left = { type: 'bin', op: '*', left, right };
    }
    return left;
  }

  function parseUnary() {
    const t = peek();
    if (t && t.type === 'op' && (t.val === '+' || t.val === '-')) {
      consume();
      const arg = parseUnary();
      return t.val === '-' ? { type: 'neg', arg } : arg;
    }
    return parsePower();
  }

  function parsePower() {
    let base = parsePostfix();
    if (peek() && peek().type === 'op' && peek().val === '^') {
      consume();
      const exp = parseUnary();
      base = { type: 'bin', op: '^', left: base, right: exp };
    }
    return base;
  }

  function parsePostfix() {
    let node = parsePrimary();
    while (peek() && peek().type === 'fact') {
      consume();
      node = { type: 'call', name: 'fact', args: [node] };
    }
    return node;
  }

  function parseSubscriptOrBase() {
    if (peek() && peek().type === 'underscore') {
      consume();
      return parseBracedOrSingleExpr();
    }
    return null;
  }

  function parseFnArgument() {
    const t = peek();
    if (!t) throw new Error('آرگومان تابع وارد نشده است');
    if (t.type === 'paren' && t.val === '(') {
      consume();
      const args = [];
      if (peek() && peek().type === 'paren' && peek().val === ')') {
        throw new Error('آرگومان تابع خالی است');
      }
      while (true) {
        args.push(parseExpression());
        if (peek() && peek().type === 'comma') {
          consume();
          continue;
        }
        break;
      }
      const end = consume();
      if (!end || end.type !== 'paren' || end.val !== ')') {
        throw new Error('پرانتز «)» تابع بسته نشده است');
      }
      return args;
    }
    if (t.type === 'paren' && t.val === '{') {
      return [parseParenGroup('{', '}')];
    }
    // Textbook shorthand: sin 2x parses as sin(2*x), sin x^2 parses as sin(x^2)
    return [parseImplicitMul()];
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('عبارت ناقص است');

    if (t.type === 'num') {
      consume();
      return { type: 'num', val: t.val };
    }
    if (t.type === 'const') {
      consume();
      return { type: 'const', name: t.val };
    }

    if (t.type === 'cbrace' && t.val === '{') {
      const parsed = parseConditionOrPiecewise();
      if (parsed.kind === 'piecewise') {
        return { type: 'piecewise', branches: parsed.branches, fallback: parsed.fallback };
      }
      throw new Error('شرط دامنه باید بعد از یک عبارت قرار بگیرد');
    }

    if (t.type === 'paren' && t.val === '(') {
      return parseParenGroup('(', ')');
    }
    if (t.type === 'paren' && t.val === '{') {
      // Allow plain {x<0: -x, x>=0: x} piecewise
      const saveIdx = idx;
      try {
        const parsed = parseConditionOrPiecewise();
        if (parsed.kind === 'piecewise') {
          return { type: 'piecewise', branches: parsed.branches, fallback: parsed.fallback };
        }
        idx = saveIdx;
      } catch {
        idx = saveIdx;
      }
      return parseParenGroup('{', '}');
    }
    if (t.type === 'paren' && t.val === '[') {
      return { type: 'call', name: 'floor', args: [parseParenGroup('[', ']')] };
    }

    if (t.type === 'lfloor') {
      consume();
      const inner = parseExpression();
      const end = consume();
      if (!end || end.type !== 'rfloor') throw new Error('نماد جزء صحیح «⌋» بسته نشده است');
      return { type: 'call', name: 'floor', args: [inner] };
    }
    if (t.type === 'lceil') {
      consume();
      const inner = parseExpression();
      const end = consume();
      if (!end || end.type !== 'rceil') throw new Error('نماد سقف «⌉» بسته نشده است');
      return { type: 'call', name: 'ceil', args: [inner] };
    }

    if (t.type === 'bar') {
      if (!isOpeningBar()) throw new Error('نماد قدرمطلق «|» غیرمنتظره است');
      consume();
      absDepth++;
      const inner = parseExpression();
      const end = consume();
      absDepth--;
      if (!end || end.type !== 'bar') throw new Error('نماد قدرمطلق «|» بسته نشده است');
      // Mark closed bar for nested abs context
      tokens[idx - 1] = { type: 'bar_close', val: '|' };
      return { type: 'call', name: 'abs', args: [inner] };
    }

    // \frac{d}{dx}(expr) or standard \frac{a}{b}
    if (t.type === 'frac') {
      consume();
      // Check derivative syntax: \frac{d}{dx}
      const save = idx;
      if (
        tokens[idx]?.type === 'paren' && tokens[idx].val === '{' &&
        tokens[idx + 1]?.type === 'ident' && tokens[idx + 1].val === 'd' &&
        tokens[idx + 2]?.type === 'paren' && tokens[idx + 2].val === '}' &&
        tokens[idx + 3]?.type === 'paren' && tokens[idx + 3].val === '{' &&
        (tokens[idx + 4]?.type === 'diff' ||
          (tokens[idx + 4]?.type === 'ident' && tokens[idx + 4].val === 'd' && tokens[idx + 5]?.type === 'ident'))
      ) {
        let varName = '';
        let closeIdx = -1;
        if (tokens[idx + 4].type === 'diff' && tokens[idx + 5]?.type === 'paren' && tokens[idx + 5].val === '}') {
          varName = tokens[idx + 4].varName;
          closeIdx = idx + 5;
        } else if (
          tokens[idx + 4].type === 'ident' &&
          tokens[idx + 4].val === 'd' &&
          tokens[idx + 5]?.type === 'ident' &&
          tokens[idx + 6]?.type === 'paren' &&
          tokens[idx + 6].val === '}'
        ) {
          varName = tokens[idx + 5].val;
          closeIdx = idx + 6;
        }
        if (varName && closeIdx !== -1) {
          idx = closeIdx + 1;
          const body = peek()?.type === 'paren' && (peek().val === '(' || peek().val === '[')
            ? parseParenGroup(peek().val, peek().val === '(' ? ')' : ']')
            : parseTerm();
          return { type: 'deriv', varName, body };
        }
        idx = save;
      }

      const num = parseBracedOrSingleExpr();
      const den = parseBracedOrSingleExpr();
      return { type: 'bin', op: '/', left: num, right: den };
    }

    if (t.type === 'sqrt') {
      consume();
      if (peek() && peek().type === 'paren' && peek().val === '[') {
        const deg = parseParenGroup('[', ']');
        const rad = parseBracedOrSingleExpr();
        return { type: 'nthroot', deg, rad };
      }
      const rad = parseBracedOrSingleExpr();
      return { type: 'call', name: 'sqrt', args: [rad] };
    }

    // Definite integral \int_{a}^{b} expr dx
    if (t.type === 'int') {
      consume();
      let lower = null;
      let upper = null;
      for (let k = 0; k < 2; k++) {
        if (peek()?.type === 'underscore') {
          consume();
          lower = parseBracedOrSingleExpr();
        } else if (peek()?.type === 'op' && peek().val === '^') {
          consume();
          upper = parseBracedOrSingleExpr();
        }
      }
      if (!lower || !upper) {
        throw new Error('کران‌های پایین و بالای انتگرال را مشخص کنید');
      }
      const body = parseExpression();
      let varName = 'x';
      if (isDifferentialHere()) {
        varName = consumeDifferential();
      }
      return { type: 'integral', varName, lower, upper, body };
    }

    // Summation / Product \sum_{k=1}^{5} expr
    if (t.type === 'sum' || t.type === 'prod') {
      const kind = consume().type;
      let varName = 'n';
      let lower = null;
      let upper = null;
      for (let k = 0; k < 2; k++) {
        if (peek()?.type === 'underscore') {
          consume();
          if (peek()?.type === 'paren' && peek().val === '{') {
            consume();
            if (peek()?.type === 'ident' && peek(1)?.type === 'comp' && peek(1).val === '=') {
              varName = consume().val;
              consume(); // '='
            }
            lower = parseExpression();
            const end = consume();
            if (!end || end.type !== 'paren' || end.val !== '}') {
              throw new Error('آکولاد کران پایین بسته نشده است');
            }
          } else {
            lower = parseUnary();
          }
        } else if (peek()?.type === 'op' && peek().val === '^') {
          consume();
          upper = parseBracedOrSingleExpr();
        }
      }
      if (!lower || !upper) {
        throw new Error(`کران‌های ${kind === 'sum' ? 'سیگما' : 'حاصل‌ضرب'} را مشخص کنید`);
      }
      const body = parseImplicitMul();
      return { type: kind, varName, lower, upper, body };
    }

    if (t.type === 'fn') {
      const fnName = consume().val;
      let baseNode = null;
      let powerNode = null;

      // Support log_{base}(x) and sin^2(x), sin^{-1}(x)
      for (let k = 0; k < 2; k++) {
        if (fnName === 'log' && peek()?.type === 'underscore') {
          baseNode = parseSubscriptOrBase();
        } else if (peek()?.type === 'op' && peek().val === '^') {
          consume();
          powerNode = parseBracedOrSingleExpr();
        }
      }

      const args = parseFnArgument();

      if (fnName === 'log' && baseNode) {
        const call = { type: 'call', name: 'logBase', args: [args[0], baseNode] };
        return powerNode ? { type: 'bin', op: '^', left: call, right: powerNode } : call;
      }

      // sin^{-1}(x) -> asin(x)
      if (
        powerNode &&
        powerNode.type === 'neg' &&
        powerNode.arg.type === 'num' &&
        powerNode.arg.val === 1 &&
        TRIG_FNS.has(fnName)
      ) {
        return { type: 'call', name: 'a' + fnName, args };
      }

      // int(expr, a, b) helper function
      if (fnName === 'int' && args.length === 3) {
        return { type: 'integral', varName: 'x', lower: args[1], upper: args[2], body: args[0] };
      }
      if (fnName === 'deriv' && args.length === 1) {
        return { type: 'deriv', varName: 'x', body: args[0] };
      }

      const call = { type: 'call', name: fnName, args };
      return powerNode ? { type: 'bin', op: '^', left: call, right: powerNode } : call;
    }

    if (t.type === 'ident') {
      const name = consume().val;
      // Prime derivative notation: f'(x), f''(x)
      let primeOrder = 0;
      if (peek()?.type === 'prime') {
        primeOrder = consume().count;
      }
      if (peek()?.type === 'paren' && peek().val === '(') {
        // User function call f(x) or f'(x) — distinguish from implicit mult x(x+1)
        if (name !== 'x' && name !== 'y' && name !== 't' && name !== 'theta') {
          const save = idx;
          try {
            consume(); // '('
            const args = [];
            while (true) {
              args.push(parseExpression());
              if (peek()?.type === 'comma') {
                consume();
                continue;
              }
              break;
            }
            const end = consume();
            if (!end || end.type !== 'paren' || end.val !== ')') {
              throw new Error('پرانتز بسته نشده است');
            }
            if (args.length === 1) {
              return { type: 'userCall', name, primeOrder, arg: args[0] };
            }
            idx = save;
          } catch {
            idx = save;
          }
        }
      }
      if (primeOrder > 0) {
        return { type: 'userCall', name, primeOrder, arg: { type: 'ident', name: 'x' } };
      }
      return { type: 'ident', name };
    }

    throw new Error(`توکن غیرمنتظره در عبارت`);
  }

  // ---- Top-level statement classification ----

  // 1. Check tuple (A, B) at top level (point or parametric)
  if (peek()?.type === 'paren' && peek().val === '(') {
    const save = idx;
    try {
      consume(); // '('
      const first = parseExpression();
      if (peek()?.type === 'comma') {
        consume();
        const second = parseExpression();
        const end = consume();
        if (end?.type === 'paren' && end.val === ')') {
          let domain = null;
          if (peekIsConditionBrace()) {
            const p = parseConditionOrPiecewise();
            if (p.kind === 'domain') domain = p.cond;
          }
          if (idx === tokens.length) {
            return { stmtType: 'tuple', xExpr: first, yExpr: second, domain };
          }
        }
      }
    } catch {
      // fall through
    }
    idx = save;
  }

  // 2. Parse expression or comparison chain + optional trailing domain restriction \{cond\}
  const main = parseComparisonChain(true);
  let domain = null;
  if (peekIsConditionBrace()) {
    const p = parseConditionOrPiecewise();
    if (p.kind === 'domain') domain = p.cond;
    else throw new Error('در اینجا فقط شرط دامنه مجاز است');
  }
  if (idx !== tokens.length) {
    throw new Error('عبارت اضافه یا نامعتبر در انتهای فرمول');
  }

  return { stmtType: 'main', body: main, domain };
}

// ---------- AST Variable & Dependency Inspection ----------

function collectIdents(node, out = new Set(), bound = new Set()) {
  if (!node) return out;
  switch (node.type) {
    case 'ident':
      if (!bound.has(node.name)) out.add(node.name);
      break;
    case 'neg':
      collectIdents(node.arg, out, bound);
      break;
    case 'bin':
      collectIdents(node.left, out, bound);
      collectIdents(node.right, out, bound);
      break;
    case 'nthroot':
      collectIdents(node.deg, out, bound);
      collectIdents(node.rad, out, bound);
      break;
    case 'call':
      node.args.forEach((a) => collectIdents(a, out, bound));
      break;
    case 'userCall':
      collectIdents(node.arg, out, bound);
      break;
    case 'deriv': {
      const next = new Set(bound);
      next.add(node.varName);
      collectIdents(node.body, out, next);
      break;
    }
    case 'integral':
    case 'sum':
    case 'prod': {
      collectIdents(node.lower, out, bound);
      collectIdents(node.upper, out, bound);
      const next = new Set(bound);
      next.add(node.varName);
      collectIdents(node.body, out, next);
      break;
    }
    case 'compChain':
      node.parts.forEach((p) => collectIdents(p, out, bound));
      break;
    case 'piecewise':
      node.branches.forEach((b) => {
        collectIdents(b.cond, out, bound);
        collectIdents(b.value, out, bound);
      });
      if (node.fallback) collectIdents(node.fallback, out, bound);
      break;
  }
  return out;
}

function collectUserCalls(node, out = new Set()) {
  if (!node) return out;
  switch (node.type) {
    case 'neg': collectUserCalls(node.arg, out); break;
    case 'bin': collectUserCalls(node.left, out); collectUserCalls(node.right, out); break;
    case 'nthroot': collectUserCalls(node.deg, out); collectUserCalls(node.rad, out); break;
    case 'call': node.args.forEach((a) => collectUserCalls(a, out)); break;
    case 'userCall':
      out.add(node.name);
      collectUserCalls(node.arg, out);
      break;
    case 'deriv': collectUserCalls(node.body, out); break;
    case 'integral':
    case 'sum':
    case 'prod':
      collectUserCalls(node.lower, out);
      collectUserCalls(node.upper, out);
      collectUserCalls(node.body, out);
      break;
    case 'compChain': node.parts.forEach((p) => collectUserCalls(p, out)); break;
    case 'piecewise':
      node.branches.forEach((b) => { collectUserCalls(b.cond, out); collectUserCalls(b.value, out); });
      if (node.fallback) collectUserCalls(node.fallback, out);
      break;
  }
  return out;
}

// ---------- Safe Math Runtime ----------

function gammaLanczos(z) {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gammaLanczos(1 - z));
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

function factorial(n) {
  if (!Number.isFinite(n)) return NaN;
  if (n < 0 && Math.abs(n - Math.round(n)) < 1e-12) return NaN;
  if (n > 170) return Infinity;
  if (n >= 0 && Math.abs(n - Math.round(n)) < 1e-12) {
    const k = Math.round(n);
    let r = 1;
    for (let i = 2; i <= k; i++) r *= i;
    return r;
  }
  return gammaLanczos(n + 1);
}

function gcdNum(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return NaN;
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function callBuiltin(name, args, env) {
  const toRad = env.deg ? Math.PI / 180 : 1;
  const fromRad = env.deg ? 180 / Math.PI : 1;
  const a = args[0];
  const b = args[1];

  switch (name) {
    case 'sin': return Math.sin(a * toRad);
    case 'cos': return Math.cos(a * toRad);
    case 'tan': {
      if (env.deg) {
        const m = ((a % 180) + 180) % 180;
        if (Math.abs(m - 90) < 1e-11) return NaN;
      }
      return Math.tan(a * toRad);
    }
    case 'cot': return 1 / Math.tan(a * toRad);
    case 'sec': return 1 / Math.cos(a * toRad);
    case 'csc': return 1 / Math.sin(a * toRad);
    case 'asin': return Math.asin(a) * fromRad;
    case 'acos': return Math.acos(a) * fromRad;
    case 'atan': return Math.atan(a) * fromRad;
    case 'acot': return (Math.PI / 2 - Math.atan(a)) * fromRad;
    case 'asec': return Math.acos(1 / a) * fromRad;
    case 'acsc': return Math.asin(1 / a) * fromRad;
    case 'atan2': return Math.atan2(a, b) * fromRad;
    case 'sinh': return Math.sinh(a);
    case 'cosh': return Math.cosh(a);
    case 'tanh': return Math.tanh(a);
    case 'coth': return 1 / Math.tanh(a);
    case 'sech': return 1 / Math.cosh(a);
    case 'csch': return 1 / Math.sinh(a);
    case 'asinh': return Math.asinh(a);
    case 'acosh': return Math.acosh(a);
    case 'atanh': return Math.atanh(a);
    case 'sqrt': return Math.sqrt(a);
    case 'cbrt': return Math.cbrt(a);
    case 'abs': return Math.abs(a);
    case 'ln': return Math.log(a);
    case 'log': return args.length >= 2 ? Math.log(a) / Math.log(b) : Math.log10(a);
    case 'logBase': return Math.log(a) / Math.log(b);
    case 'exp': return Math.exp(a);
    case 'floor': return Math.floor(a);
    case 'ceil': return Math.ceil(a);
    case 'round': return Math.round(a);
    case 'trunc': return Math.trunc(a);
    case 'fract': return a - Math.floor(a);
    case 'sign': return Math.sign(a);
    case 'step': return a >= 0 ? 1 : 0;
    case 'mod': return ((a % b) + b) % b;
    case 'min': return Math.min(...args);
    case 'max': return Math.max(...args);
    case 'hypot': return Math.hypot(...args);
    case 'clamp': return Math.min(Math.max(a, b), args[2]);
    case 'gcd': return gcdNum(a, b);
    case 'lcm': {
      const g = gcdNum(a, b);
      return g === 0 ? 0 : Math.abs(Math.round(a) * Math.round(b)) / g;
    }
    case 'fact': return factorial(a);
    case 'gamma': return gammaLanczos(a);
    case 'nCr': return factorial(a) / (factorial(b) * factorial(a - b));
    case 'nPr': return factorial(a) / factorial(a - b);
    default: return NaN;
  }
}

function numericDeriv(fn, x, order = 1) {
  if (order <= 0) return fn(x);
  if (order === 1) {
    const h = 1e-5 * Math.max(1, Math.abs(x));
    const fm2 = fn(x - 2 * h);
    const fm1 = fn(x - h);
    const fp1 = fn(x + h);
    const fp2 = fn(x + 2 * h);
    if (Number.isFinite(fm2) && Number.isFinite(fm1) && Number.isFinite(fp1) && Number.isFinite(fp2)) {
      return (fm2 - 8 * fm1 + 8 * fp1 - fp2) / (12 * h);
    }
    if (Number.isFinite(fm1) && Number.isFinite(fp1)) {
      return (fp1 - fm1) / (2 * h);
    }
    return NaN;
  }
  const h = 1e-4 * Math.max(1, Math.abs(x));
  return (numericDeriv(fn, x + h, order - 1) - numericDeriv(fn, x - h, order - 1)) / (2 * h);
}

function simpsonIntegral(fn, a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  if (a === b) return 0;
  let sign = 1;
  if (a > b) {
    const tmp = a;
    a = b;
    b = tmp;
    sign = -1;
  }

  function simpson(fa, fm, fb, h) {
    return (h / 6) * (fa + 4 * fm + fb);
  }

  function adapt(x0, x2, f0, f1, f2, whole, eps, depth) {
    const xm = (x0 + x2) * 0.5;
    const xl = (x0 + xm) * 0.5;
    const xr = (xm + x2) * 0.5;
    const fl = fn(xl);
    const fr = fn(xr);
    if (!Number.isFinite(fl) || !Number.isFinite(fr)) return NaN;
    const left = simpson(f0, fl, f1, xm - x0);
    const right = simpson(f1, fr, f2, x2 - xm);
    const delta = left + right - whole;
    if (depth <= 0 || Math.abs(delta) <= 15 * eps) {
      return left + right + delta / 15;
    }
    return (
      adapt(x0, xm, f0, fl, f1, left, eps * 0.5, depth - 1) +
      adapt(xm, x2, f1, fr, f2, right, eps * 0.5, depth - 1)
    );
  }

  // Split into 8 initial subintervals to avoid missing oscillatory peaks
  const nSeg = 8;
  const step = (b - a) / nSeg;
  let total = 0;
  for (let i = 0; i < nSeg; i++) {
    const x0 = a + i * step;
    const x2 = x0 + step;
    const x1 = (x0 + x2) * 0.5;
    const f0 = fn(x0);
    const f1 = fn(x1);
    const f2 = fn(x2);
    if (!Number.isFinite(f0) || !Number.isFinite(f1) || !Number.isFinite(f2)) return NaN;
    const whole = simpson(f0, f1, f2, step);
    const part = adapt(x0, x2, f0, f1, f2, whole, 1e-6, 10);
    if (!Number.isFinite(part)) return NaN;
    total += part;
  }
  return sign * total;
}

function comparePair(op, a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  switch (op) {
    case '=': return Math.abs(a - b) <= 1e-9;
    case '!=': return Math.abs(a - b) > 1e-9;
    case '<': return a < b;
    case '<=': return a <= b;
    case '>': return a > b;
    case '>=': return a >= b;
    default: return false;
  }
}

function compileBoolNode(node) {
  if (!node || node.type !== 'compChain') {
    const numFn = compileNode(node);
    return (env) => Boolean(numFn(env));
  }
  const partFns = node.parts.map((p) => compileNode(p));
  const ops = node.ops;
  return (env) => {
    let prev = partFns[0](env);
    for (let i = 0; i < ops.length; i++) {
      const next = partFns[i + 1](env);
      if (!comparePair(ops[i], prev, next)) return false;
      prev = next;
    }
    return true;
  };
}

function compileNode(node) {
  if (!node) return () => NaN;
  switch (node.type) {
    case 'num': {
      const v = node.val;
      return () => v;
    }
    case 'const': {
      const v = BUILTIN_CONSTS[node.name];
      return () => v;
    }
    case 'ident': {
      const name = node.name;
      return (env) => {
        if (env.locals && name in env.locals) return env.locals[name];
        if (name === 'x') return env.x;
        if (name === 'y') return env.y;
        if (name === 't') return env.t;
        if (name === 'theta') return env.theta;
        if (name === 'r' && env.r !== undefined) return env.r;
        if (env.params && name in env.params) return env.params[name];
        return NaN;
      };
    }
    case 'neg': {
      const fn = compileNode(node.arg);
      return (env) => -fn(env);
    }
    case 'bin': {
      const l = compileNode(node.left);
      const r = compileNode(node.right);
      switch (node.op) {
        case '+': return (env) => l(env) + r(env);
        case '-': return (env) => l(env) - r(env);
        case '*': return (env) => l(env) * r(env);
        case '/': return (env) => l(env) / r(env);
        case '%': return (env) => {
          const a = l(env);
          const b = r(env);
          return ((a % b) + b) % b;
        };
        case '^': return (env) => {
          const base = l(env);
          const exp = r(env);
          if (base < 0 && Number.isFinite(exp)) {
            // Handle odd integer roots cleanly like (-8)^(1/3) = -2? Keep real pow standard for stability
            const inv = 1 / exp;
            if (Math.abs(inv - Math.round(inv)) < 1e-10 && Math.abs(Math.round(inv) % 2) === 1) {
              return -Math.pow(-base, exp);
            }
          }
          return Math.pow(base, exp);
        };
        default: return () => NaN;
      }
    }
    case 'nthroot': {
      const d = compileNode(node.deg);
      const rad = compileNode(node.rad);
      return (env) => {
        const n = d(env);
        const x = rad(env);
        if (!Number.isFinite(n) || n === 0) return NaN;
        if (x < 0 && Math.abs(n - Math.round(n)) < 1e-10 && Math.abs(Math.round(n) % 2) === 1) {
          return -Math.pow(-x, 1 / n);
        }
        return Math.pow(x, 1 / n);
      };
    }
    case 'call': {
      const name = node.name;
      const argFns = node.args.map((a) => compileNode(a));
      return (env) => {
        const vals = new Array(argFns.length);
        for (let i = 0; i < argFns.length; i++) vals[i] = argFns[i](env);
        return callBuiltin(name, vals, env);
      };
    }
    case 'userCall': {
      const name = node.name;
      const order = node.primeOrder || 0;
      const argFn = compileNode(node.arg);
      return (env) => {
        if (!env.fns || !env.fns[name]) return NaN;
        if (env.depth >= MAX_EVAL_DEPTH) return NaN;
        const target = env.fns[name];
        const argVal = argFn(env);
        if (!Number.isFinite(argVal)) return NaN;
        const childEnv = { ...env, depth: env.depth + 1 };
        if (order === 0) return target(argVal, childEnv);
        return numericDeriv((u) => target(u, childEnv), argVal, order);
      };
    }
    case 'deriv': {
      const vName = node.varName;
      const bodyFn = compileNode(node.body);
      return (env) => {
        if (env.depth >= MAX_EVAL_DEPTH) return NaN;
        const x0 = vName === 'x' ? env.x : vName === 't' ? env.t : vName === 'y' ? env.y : env.theta;
        const evalAt = (val) => {
          const locals = env.locals ? { ...env.locals, [vName]: val } : { [vName]: val };
          return bodyFn({ ...env, locals, depth: env.depth + 1 });
        };
        return numericDeriv(evalAt, x0, 1);
      };
    }
    case 'integral': {
      const vName = node.varName;
      const loFn = compileNode(node.lower);
      const hiFn = compileNode(node.upper);
      const bodyFn = compileNode(node.body);
      return (env) => {
        if (env.depth >= MAX_EVAL_DEPTH) return NaN;
        const a = loFn(env);
        const b = hiFn(env);
        const evalAt = (val) => {
          const locals = env.locals ? { ...env.locals, [vName]: val } : { [vName]: val };
          return bodyFn({ ...env, locals, depth: env.depth + 1 });
        };
        return simpsonIntegral(evalAt, a, b);
      };
    }
    case 'sum':
    case 'prod': {
      const isSum = node.type === 'sum';
      const vName = node.varName;
      const loFn = compileNode(node.lower);
      const hiFn = compileNode(node.upper);
      const bodyFn = compileNode(node.body);
      return (env) => {
        if (env.depth >= MAX_EVAL_DEPTH) return NaN;
        const a = Math.round(loFn(env));
        const b = Math.round(hiFn(env));
        if (!Number.isFinite(a) || !Number.isFinite(b) || b - a > 10000) return NaN;
        let acc = isSum ? 0 : 1;
        for (let k = a; k <= b; k++) {
          const locals = env.locals ? { ...env.locals, [vName]: k } : { [vName]: k };
          const v = bodyFn({ ...env, locals, depth: env.depth + 1 });
          if (!Number.isFinite(v)) return NaN;
          acc = isSum ? acc + v : acc * v;
        }
        return acc;
      };
    }
    case 'piecewise': {
      const compiledBranches = node.branches.map((b) => ({
        cond: compileBoolNode(b.cond),
        val: compileNode(b.value),
      }));
      const fb = node.fallback ? compileNode(node.fallback) : null;
      return (env) => {
        for (let i = 0; i < compiledBranches.length; i++) {
          if (compiledBranches[i].cond(env)) return compiledBranches[i].val(env);
        }
        return fb ? fb(env) : NaN;
      };
    }
    default:
      return () => NaN;
  }
}

// ---------- Public Compiler & Classifier ----------

function isSingleIdent(node, targetName = null) {
  return node && node.type === 'ident' && (targetName === null || node.name === targetName);
}

function detectUserFnDef(lhsNode) {
  if (lhsNode && lhsNode.type === 'userCall' && lhsNode.primeOrder === 0 && lhsNode.arg.type === 'ident') {
    const fnName = lhsNode.name;
    const argName = lhsNode.arg.name;
    if (BUILTIN_FN_NAMES.has(fnName) || RESERVED_VARS.has(fnName)) return null;
    return { fnName, argName };
  }
  return null;
}

/**
 * Compile a single raw LaTeX/plain expression into a structured descriptor.
 */
function compileExpression(raw) {
  const normalized = normalizeLatex(raw);
  if (!normalized) {
    return {
      kind: 'empty',
      valid: true,
      error: null,
      normalized: '',
      freeParams: [],
      refs: [],
    };
  }

  const lexed = tokenize(normalized);
  if (lexed.error) {
    return { kind: 'invalid', valid: false, error: lexed.error, normalized, freeParams: [], refs: [] };
  }
  if (!lexed.tokens.length) {
    return { kind: 'empty', valid: true, error: null, normalized: '', freeParams: [], refs: [] };
  }

  let parsed;
  try {
    parsed = parseTokens(lexed.tokens);
  } catch (err) {
    return {
      kind: 'invalid',
      valid: false,
      error: err instanceof Error ? err.message : 'فرمول نامعتبر است',
      normalized,
      freeParams: [],
      refs: [],
    };
  }

  const domainFn = parsed.domain ? compileBoolNode(parsed.domain) : null;
  const wrapDomain = (fn) => {
    if (!domainFn) return fn;
    return (env) => (domainFn(env) ? fn(env) : NaN);
  };

  // --- Tuple: point or parametric ---
  if (parsed.stmtType === 'tuple') {
    const idents = new Set([
      ...collectIdents(parsed.xExpr),
      ...collectIdents(parsed.yExpr),
      ...(parsed.domain ? collectIdents(parsed.domain) : []),
    ]);
    const refs = Array.from(new Set([...collectUserCalls(parsed.xExpr), ...collectUserCalls(parsed.yExpr)]));
    const hasT = idents.has('t');
    const freeParams = Array.from(idents).filter((id) => !RESERVED_VARS.has(id));
    const xFn = compileNode(parsed.xExpr);
    const yFn = compileNode(parsed.yExpr);
    if (hasT) {
      return {
        kind: 'parametric',
        valid: true,
        error: null,
        normalized,
        freeParams,
        refs,
        evalX: wrapDomain(xFn),
        evalY: wrapDomain(yFn),
        domainFn,
      };
    }
    return {
      kind: 'point',
      valid: true,
      error: null,
      normalized,
      freeParams,
      refs,
      evalX: xFn,
      evalY: yFn,
      domainFn: null,
      isLiteralPoint: freeParams.length === 0 && refs.length === 0,
    };
  }

  const { body } = parsed;
  const allIdents = collectIdents(body);
  if (parsed.domain) collectIdents(parsed.domain, allIdents);
  const allRefs = Array.from(collectUserCalls(body));

  // --- Comparison chain (equations & inequalities) ---
  if (body.type === 'compChain') {
    const { ops, parts } = body;
    const isEquality = ops.length === 1 && ops[0] === '=';

    if (isEquality) {
      const [lhs, rhs] = parts;
      const rhsIdents = collectIdents(rhs);
      const rhsRefs = Array.from(collectUserCalls(rhs));

      // 1) User function definition: f(x) = expr
      const fnDef = detectUserFnDef(lhs);
      if (fnDef) {
        const rhsFn = compileNode(rhs);
        const freeParams = Array.from(rhsIdents).filter((id) => id !== fnDef.argName && !RESERVED_VARS.has(id));
        const bodyEval = wrapDomain(rhsFn);
        return {
          kind: 'function-def',
          valid: true,
          error: null,
          normalized,
          defName: fnDef.fnName,
          defArg: fnDef.argName,
          freeParams,
          refs: rhsRefs,
          evalFn: bodyEval,
          domainFn,
          plottable: fnDef.argName === 'x' || !rhsIdents.has('y'),
        };
      }

      // 2) Explicit y = f(x)
      if (isSingleIdent(lhs, 'y') && !rhsIdents.has('y')) {
        const freeParams = Array.from(rhsIdents).filter((id) => !RESERVED_VARS.has(id));
        const integralMeta = extractTopIntegralMeta(rhs);
        return {
          kind: 'explicit',
          valid: true,
          error: null,
          normalized,
          freeParams,
          refs: rhsRefs,
          evalFn: wrapDomain(compileNode(rhs)),
          domainFn,
          integralMeta,
        };
      }

      // 3) Explicit x = g(y)
      if (isSingleIdent(lhs, 'x') && !rhsIdents.has('x')) {
        const freeParams = Array.from(rhsIdents).filter((id) => !RESERVED_VARS.has(id));
        return {
          kind: 'explicit-y',
          valid: true,
          error: null,
          normalized,
          freeParams,
          refs: rhsRefs,
          evalFn: wrapDomain(compileNode(rhs)),
          domainFn,
        };
      }

      // 4) Polar r = f(theta)
      if (isSingleIdent(lhs, 'r') && !rhsIdents.has('x') && !rhsIdents.has('y') && !rhsIdents.has('r')) {
        const freeParams = Array.from(rhsIdents).filter((id) => !RESERVED_VARS.has(id));
        return {
          kind: 'polar',
          valid: true,
          error: null,
          normalized,
          freeParams,
          refs: rhsRefs,
          evalFn: wrapDomain(compileNode(rhs)),
          domainFn,
        };
      }

      // 5) Parameter slider definition: a = 2 (or k = sin(1))
      if (
        isSingleIdent(lhs) &&
        !RESERVED_VARS.has(lhs.name) &&
        !rhsIdents.has('x') &&
        !rhsIdents.has('y') &&
        !rhsIdents.has('t') &&
        !rhsIdents.has('theta') &&
        !rhsIdents.has(lhs.name)
      ) {
        const freeParams = Array.from(rhsIdents).filter((id) => !RESERVED_VARS.has(id));
        return {
          kind: 'param-def',
          valid: true,
          error: null,
          normalized,
          defName: lhs.name,
          freeParams,
          refs: rhsRefs,
          evalFn: compileNode(rhs),
          isLiteralParam: freeParams.length === 0 && rhsRefs.length === 0,
        };
      }

      // 6) General implicit equation: F(x,y) = G(x,y) -> F - G = 0
      const freeParams = Array.from(allIdents).filter((id) => !RESERVED_VARS.has(id));
      const lFn = compileNode(lhs);
      const rFn = compileNode(rhs);
      return {
        kind: 'implicit',
        valid: true,
        error: null,
        normalized,
        freeParams,
        refs: allRefs,
        evalDiff: wrapDomain((env) => lFn(env) - rFn(env)),
        domainFn,
      };
    }

    // --- Inequalities (<, <=, >, >=, compound chains) ---
    const freeParams = Array.from(allIdents).filter((id) => !RESERVED_VARS.has(id));
    const hasNonStrict = ops.every((o) => o === '<=' || o === '>=' || o === '=');
    const allStrict = ops.every((o) => o === '<' || o === '>');

    // Fast-path explicit y op f(x)
    if (
      ops.length === 1 &&
      ops[0] !== '!=' &&
      isSingleIdent(parts[0], 'y') &&
      !collectIdents(parts[1]).has('y')
    ) {
      return {
        kind: 'inequality-y',
        valid: true,
        error: null,
        normalized,
        op: ops[0],
        strict: ops[0] === '<' || ops[0] === '>',
        freeParams,
        refs: allRefs,
        evalFn: wrapDomain(compileNode(parts[1])),
        domainFn,
      };
    }

    // Fast-path explicit f(x) op y -> flipped
    if (
      ops.length === 1 &&
      ops[0] !== '!=' &&
      isSingleIdent(parts[1], 'y') &&
      !collectIdents(parts[0]).has('y')
    ) {
      const flip = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' };
      const op = flip[ops[0]] || ops[0];
      return {
        kind: 'inequality-y',
        valid: true,
        error: null,
        normalized,
        op,
        strict: op === '<' || op === '>',
        freeParams,
        refs: allRefs,
        evalFn: wrapDomain(compileNode(parts[0])),
        domainFn,
      };
    }

    // Fast-path explicit x op g(y)
    if (
      ops.length === 1 &&
      ops[0] !== '!=' &&
      isSingleIdent(parts[0], 'x') &&
      !collectIdents(parts[1]).has('x')
    ) {
      return {
        kind: 'inequality-x',
        valid: true,
        error: null,
        normalized,
        op: ops[0],
        strict: ops[0] === '<' || ops[0] === '>',
        freeParams,
        refs: allRefs,
        evalFn: wrapDomain(compileNode(parts[1])),
        domainFn,
      };
    }

    // Fast-path explicit g(y) op x -> flipped
    if (
      ops.length === 1 &&
      ops[0] !== '!=' &&
      isSingleIdent(parts[1], 'x') &&
      !collectIdents(parts[0]).has('x')
    ) {
      const flip = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' };
      const op = flip[ops[0]] || ops[0];
      return {
        kind: 'inequality-x',
        valid: true,
        error: null,
        normalized,
        op,
        strict: op === '<' || op === '>',
        freeParams,
        refs: allRefs,
        evalFn: wrapDomain(compileNode(parts[0])),
        domainFn,
      };
    }

    // General implicit inequality or compound chain
    const boolFn = compileBoolNode(body);
    const singleDiff =
      ops.length === 1 && ops[0] !== '!='
        ? (() => {
            const lf = compileNode(parts[0]);
            const rf = compileNode(parts[1]);
            return wrapDomain((env) => lf(env) - rf(env));
          })()
        : null;

    return {
      kind: 'inequality-implicit',
      valid: true,
      error: null,
      normalized,
      strict: allStrict,
      inclusive: hasNonStrict,
      freeParams,
      refs: allRefs,
      evalBool: (env) => (!domainFn || domainFn(env)) && boolFn(env),
      evalDiff: singleDiff,
      domainFn,
    };
  }

  // --- Bare expression (no =) ---
  const freeParams = Array.from(allIdents).filter((id) => !RESERVED_VARS.has(id));
  const hasX = allIdents.has('x');
  const hasY = allIdents.has('y');
  const hasTheta = allIdents.has('theta');
  const compiled = compileNode(body);
  const integralMeta = extractTopIntegralMeta(body);

  if (hasTheta && !hasX && !hasY) {
    return {
      kind: 'polar',
      valid: true,
      error: null,
      normalized,
      freeParams,
      refs: allRefs,
      evalFn: wrapDomain(compiled),
      domainFn,
    };
  }

  if (hasX && !hasY) {
    return {
      kind: 'explicit',
      valid: true,
      error: null,
      normalized,
      freeParams,
      refs: allRefs,
      evalFn: wrapDomain(compiled),
      domainFn,
      integralMeta,
    };
  }

  if (hasY && !hasX) {
    return {
      kind: 'explicit',
      valid: true,
      error: null,
      normalized,
      freeParams,
      refs: allRefs,
      evalFn: wrapDomain(compiled),
      domainFn,
    };
  }

  if (!hasX && !hasY && !hasTheta && !allIdents.has('t')) {
    return {
      kind: 'value',
      valid: true,
      error: null,
      normalized,
      freeParams,
      refs: allRefs,
      evalFn: compiled,
      integralMeta,
    };
  }

  return {
    kind: 'explicit',
    valid: true,
    error: null,
    normalized,
    freeParams,
    refs: allRefs,
    evalFn: wrapDomain(compiled),
    domainFn,
    integralMeta,
  };
}

function extractTopIntegralMeta(node) {
  if (node && node.type === 'integral' && node.varName === 'x') {
    const lo = compileNode(node.lower);
    const hi = compileNode(node.upper);
    const body = compileNode(node.body);
    return { loFn: lo, hiFn: hi, bodyFn: body };
  }
  return null;
}

/**
 * Build evaluation context (params + user functions) from the list of compiled expressions.
 */
function buildEvaluationContext(expressions, sliderValues = {}, angleMode = 'rad') {
  const params = {};
  const fns = {};
  const deg = angleMode === 'deg';

  // Seed with explicit slider values
  for (const [k, v] of Object.entries(sliderValues)) {
    if (Number.isFinite(v)) params[k] = v;
  }

  // First pass: register literal param defs & user function defs
  const exprParams = [];
  for (const eq of expressions) {
    if (!eq.compiled || !eq.compiled.valid) continue;
    const c = eq.compiled;
    if (c.kind === 'param-def') {
      if (c.isLiteralParam) {
        if (eq.sliderValue !== undefined && Number.isFinite(eq.sliderValue)) {
          params[c.defName] = eq.sliderValue;
        } else {
          const val = c.evalFn({ x: 0, y: 0, t: 0, theta: 0, params, fns, deg, depth: 0 });
          if (Number.isFinite(val)) params[c.defName] = val;
        }
      } else {
        exprParams.push(c);
      }
    } else if (c.kind === 'function-def') {
      const argName = c.defArg;
      fns[c.defName] = (argVal, env) => {
        const locals = env.locals ? { ...env.locals, [argName]: argVal } : { [argName]: argVal };
        if (argName === 'x') {
          return c.evalFn({ ...env, x: argVal, locals });
        }
        return c.evalFn({ ...env, locals });
      };
    }
  }

  // Second pass: resolve dependent parameters (up to 4 iterations)
  for (let pass = 0; pass < 4 && exprParams.length; pass++) {
    for (const c of exprParams) {
      const val = c.evalFn({ x: 0, y: 0, t: 0, theta: 0, params, fns, deg, depth: 0 });
      if (Number.isFinite(val)) params[c.defName] = val;
    }
  }

  return { params, fns, deg };
}

/**
 * Evaluate a compiled expression cleanly with a shared context.
 */
function makeEvalHelpers(compiled, context) {
  const { params, fns, deg } = context;
  const baseEnv = { x: 0, y: 0, t: 0, theta: 0, params, fns, deg, depth: 0 };

  return {
    atX(x) {
      try {
        if (compiled.evalFn) return compiled.evalFn({ ...baseEnv, x });
        return NaN;
      } catch {
        return NaN;
      }
    },
    atY(y) {
      try {
        if (compiled.evalFn) return compiled.evalFn({ ...baseEnv, y });
        return NaN;
      } catch {
        return NaN;
      }
    },
    atXY(x, y) {
      try {
        if (compiled.evalDiff) return compiled.evalDiff({ ...baseEnv, x, y });
        return NaN;
      } catch {
        return NaN;
      }
    },
    boolAtXY(x, y) {
      try {
        if (compiled.evalBool) return Boolean(compiled.evalBool({ ...baseEnv, x, y }));
        return false;
      } catch {
        return false;
      }
    },
    atTheta(theta) {
      try {
        if (compiled.evalFn) return compiled.evalFn({ ...baseEnv, theta });
        return NaN;
      } catch {
        return NaN;
      }
    },
    atT(t) {
      try {
        return {
          x: compiled.evalX({ ...baseEnv, t }),
          y: compiled.evalY({ ...baseEnv, t }),
        };
      } catch {
        return { x: NaN, y: NaN };
      }
    },
    point() {
      try {
        return {
          x: compiled.evalX(baseEnv),
          y: compiled.evalY(baseEnv),
        };
      } catch {
        return { x: NaN, y: NaN };
      }
    },
    value() {
      try {
        if (compiled.evalFn) return compiled.evalFn(baseEnv);
        return NaN;
      } catch {
        return NaN;
      }
    },
    integralMeta() {
      if (!compiled.integralMeta) return null;
      const { loFn, hiFn, bodyFn } = compiled.integralMeta;
      const a = loFn(baseEnv);
      const b = hiFn(baseEnv);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      return {
        a,
        b,
        fn: (x) => {
          try {
            return bodyFn({ ...baseEnv, x });
          } catch {
            return NaN;
          }
        },
      };
    },
  };
}

function formatNumber(v, maxDecimals = 4) {
  if (!Number.isFinite(v)) {
    if (v === Infinity) return '∞';
    if (v === -Infinity) return '-∞';
    return 'تعریف‌نشده';
  }
  if (Math.abs(v) < 1e-10) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e7 || (abs < 1e-4 && abs > 0)) {
    return v.toExponential(3).replace(/\.?0+e/, 'e');
  }
  const rounded = Number(v.toFixed(maxDecimals));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function isAssignableParamName(name) {
  return Boolean(name) && !RESERVED_VARS.has(name) && !BUILTIN_FN_NAMES.has(name) && !(name in BUILTIN_CONSTS && name !== 'e');
}

return { normalizeLatex, compileExpression, buildEvaluationContext, makeEvalHelpers, formatNumber, isAssignableParamName };
})();

__mods["analysis.js"] = (() => {
/**
 * Numerical analysis helpers for GraphCalc:
 * roots (x-intercepts), y-intercept, local extrema (min/max),
 * intersections between explicit curves, tangent slope, and value tables.
 */

function refineRoot(fn, a, b, maxIter = 28) {
  let lo = a;
  let hi = b;
  let flo = fn(lo);
  let fhi = fn(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  if (Math.abs(flo) < 1e-10) return lo;
  if (Math.abs(fhi) < 1e-10) return hi;
  if (flo * fhi > 0) return null;

  for (let i = 0; i < maxIter; i++) {
    // Secant-bisection hybrid for fast convergence
    let mid;
    if (Math.abs(fhi - flo) > 1e-14) {
      const s = hi - fhi * ((hi - lo) / (fhi - flo));
      mid = s > lo && s < hi ? s : (lo + hi) * 0.5;
    } else {
      mid = (lo + hi) * 0.5;
    }
    const fm = fn(mid);
    if (!Number.isFinite(fm)) return null;
    if (Math.abs(fm) < 1e-10 || Math.abs(hi - lo) < 1e-9 * Math.max(1, Math.abs(mid))) {
      return mid;
    }
    if (flo * fm <= 0) {
      hi = mid;
      fhi = fm;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  const finalX = (lo + hi) * 0.5;
  const finalF = fn(finalX);
  // Reject asymptote sign flips (like 1/x crossing 0 vertically)
  return Number.isFinite(finalF) && Math.abs(finalF) < 1e-3 ? finalX : null;
}

function goldenSection(fn, a, b, findMin = true, maxIter = 30) {
  const phi = (Math.sqrt(5) - 1) / 2;
  let lo = a;
  let hi = b;
  let c = hi - phi * (hi - lo);
  let d = lo + phi * (hi - lo);
  let fc = fn(c);
  let fd = fn(d);

  for (let i = 0; i < maxIter; i++) {
    if (!Number.isFinite(fc) || !Number.isFinite(fd)) return null;
    const better = findMin ? fc < fd : fc > fd;
    if (better) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = fn(c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + phi * (hi - lo);
      fd = fn(d);
    }
    if (Math.abs(hi - lo) < 1e-8 * Math.max(1, Math.abs(lo))) break;
  }
  const x = (lo + hi) * 0.5;
  const y = fn(x);
  return Number.isFinite(y) ? { x, y } : null;
}

function dedupePoints(points, tolX, tolY) {
  const out = [];
  for (const p of points) {
    const existing = out.find(
      (q) => Math.abs(p.x - q.x) < tolX && Math.abs(p.y - q.y) < tolY
    );
    if (!existing) {
      out.push({ ...p });
    } else if (p.label && !existing.label.includes(p.label)) {
      existing.label = `${existing.label} · ${p.label}`;
      if (existing.type === 'y-intercept' && (p.type === 'min' || p.type === 'max')) {
        existing.type = p.type;
      }
    }
  }
  return out;
}

function numericSlope(fn, x) {
  const h = 1e-5 * Math.max(1, Math.abs(x));
  const f1 = fn(x + h);
  const f0 = fn(x - h);
  if (!Number.isFinite(f1) || !Number.isFinite(f0)) return NaN;
  return (f1 - f0) / (2 * h);
}

/**
 * Compute visible key points (roots, y-intercept, extrema) for an explicit curve.
 */
function findCurvePOIs(evalAtX, bounds, exprId, color, samples = 240) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const spanX = xMax - xMin;
  const spanY = yMax - yMin;
  if (!(spanX > 0 && spanY > 0)) return [];

  const dx = spanX / samples;
  const raw = [];
  let prevX = xMin;
  let prevY = evalAtX(prevX);
  let prevPrevX = null;
  let prevPrevY = NaN;

  // y-intercept
  if (xMin <= 0 && xMax >= 0) {
    const y0 = evalAtX(0);
    if (Number.isFinite(y0) && y0 >= yMin - spanY * 0.05 && y0 <= yMax + spanY * 0.05) {
      raw.push({ type: 'y-intercept', label: 'عرض از مبدأ', x: 0, y: y0, exprId, color });
    }
  }

  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * dx;
    const y = evalAtX(x);

    // Root (sign change or touching zero)
    if (Number.isFinite(prevY) && Number.isFinite(y)) {
      const jump = Math.abs(y - prevY);
      if (jump < spanY * 1.5) {
        if (prevY * y <= 0 && (prevY !== 0 || y !== 0)) {
          const r = refineRoot(evalAtX, prevX, x);
          if (r !== null && r >= xMin && r <= xMax) {
            const yr = evalAtX(r);
            if (Math.abs(yr) < spanY * 0.01) {
              raw.push({ type: 'root', label: 'ریشه', x: r, y: 0, exprId, color });
            }
          }
        }
      }
    }

    // Local extremum check on triple (prevPrev, prev, curr)
    if (
      prevPrevX !== null &&
      Number.isFinite(prevPrevY) &&
      Number.isFinite(prevY) &&
      Number.isFinite(y) &&
      Math.abs(prevY - prevPrevY) < spanY * 1.2 &&
      Math.abs(y - prevY) < spanY * 1.2
    ) {
      const isLocalMin = prevY < prevPrevY && prevY < y;
      const isLocalMax = prevY > prevPrevY && prevY > y;
      if (isLocalMin || isLocalMax) {
        const ext = goldenSection(evalAtX, prevPrevX, x, isLocalMin);
        if (
          ext &&
          ext.x >= xMin &&
          ext.x <= xMax &&
          ext.y >= yMin - spanY * 0.05 &&
          ext.y <= yMax + spanY * 0.05
        ) {
          // Verify true extremum (not vertical cusp/jump)
          const sl = numericSlope(evalAtX, ext.x);
          if (!Number.isFinite(sl) || Math.abs(sl) < Math.max(2, spanY / spanX * 2)) {
            raw.push({
              type: isLocalMin ? 'min' : 'max',
              label: isLocalMin ? 'کمینه محلی' : 'بیشینه محلی',
              x: ext.x,
              y: ext.y,
              exprId,
              color,
            });
          }
        }
      }
    }

    prevPrevX = prevX;
    prevPrevY = prevY;
    prevX = x;
    prevY = y;
  }

  return dedupePoints(raw, spanX * 0.012, spanY * 0.012).slice(0, 32);
}

/**
 * Compute intersections between visible explicit curves.
 */
function findIntersections(curves, bounds, samples = 200) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const spanX = xMax - xMin;
  const spanY = yMax - yMin;
  if (!(spanX > 0 && spanY > 0) || curves.length < 2) return [];

  const dx = spanX / samples;
  const raw = [];

  for (let a = 0; a < curves.length; a++) {
    for (let b = a + 1; b < curves.length; b++) {
      const ca = curves[a];
      const cb = curves[b];
      const diff = (x) => ca.evalAtX(x) - cb.evalAtX(x);
      let prevX = xMin;
      let prevD = diff(prevX);

      for (let i = 1; i <= samples; i++) {
        const x = xMin + i * dx;
        const d = diff(x);
        if (Number.isFinite(prevD) && Number.isFinite(d) && Math.abs(d - prevD) < spanY * 1.6) {
          if (prevD * d <= 0 && (prevD !== 0 || d !== 0)) {
            const rx = refineRoot(diff, prevX, x);
            if (rx !== null && rx >= xMin && rx <= xMax) {
              const ya = ca.evalAtX(rx);
              const yb = cb.evalAtX(rx);
              if (
                Number.isFinite(ya) &&
                Number.isFinite(yb) &&
                Math.abs(ya - yb) < spanY * 0.015 &&
                ya >= yMin - spanY * 0.05 &&
                ya <= yMax + spanY * 0.05
              ) {
                raw.push({
                  type: 'intersection',
                  label: 'تقاطع',
                  x: rx,
                  y: (ya + yb) * 0.5,
                  exprId: ca.id,
                  otherExprId: cb.id,
                  color: ca.color,
                });
              }
            }
          }
        }
        prevX = x;
        prevD = d;
      }
      if (raw.length > 48) break;
    }
  }

  return dedupePoints(raw, spanX * 0.012, spanY * 0.012).slice(0, 32);
}

/**
 * Generate smart nice format string for POI coordinate labels.
 */
function formatCoordValue(v, span) {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < Math.max(1e-9, span * 1e-7)) return '0';
  // Detect clean multiples of π for crisp trig labels
  const piRatio = v / Math.PI;
  const known = [
    { d: 1, eps: 1e-4 },
    { d: 2, eps: 1e-4 },
    { d: 3, eps: 1e-4 },
    { d: 4, eps: 1e-4 },
    { d: 6, eps: 1e-4 },
  ];
  for (const { d, eps } of known) {
    const k = Math.round(piRatio * d);
    if (k !== 0 && Math.abs(k) <= 24 && Math.abs(piRatio * d - k) < eps) {
      if (d === 1) return k === 1 ? 'π' : k === -1 ? '-π' : `${k}π`;
      if (Math.abs(gcd(k, d)) === 1) {
        if (k === 1) return `π/${d}`;
        if (k === -1) return `-π/${d}`;
        return `${k}π/${d}`;
      }
    }
  }
  const decimals = span < 1 ? 4 : span < 10 ? 3 : span < 100 ? 2 : 1;
  const r = Number(v.toFixed(decimals));
  return Object.is(r, -0) ? '0' : String(r);
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function buildValueTable(evalFn, xs) {
  return xs.map((x) => ({
    x,
    y: Number.isFinite(x) ? evalFn(x) : NaN,
  }));
}

return { numericSlope, findCurvePOIs, findIntersections, formatCoordValue, buildValueTable };
})();

__mods["viewport.js"] = (() => {
/**
 * Coordinate viewport math for GraphCalc.
 * Supports independent X/Y scaling, cursor-anchored zoom,
 * equal-aspect lock, nice 1-2-5 and π tick intervals.
 */

class Viewport {
  constructor(opts = {}) {
    this.centerX = opts.centerX ?? 0;
    this.centerY = opts.centerY ?? 0;
    this.scaleX = opts.scaleX ?? 52; // pixels per world unit
    this.scaleY = opts.scaleY ?? 52;
    this.width = opts.width ?? 800;
    this.height = opts.height ?? 600;
    this.lockAspect = opts.lockAspect ?? true;
    this.minScale = 1e-4;
    this.maxScale = 1e5;
  }

  resize(width, height) {
    if (width > 0 && height > 0) {
      this.width = width;
      this.height = height;
    }
  }

  get bounds() {
    const halfW = this.width * 0.5 / this.scaleX;
    const halfH = this.height * 0.5 / this.scaleY;
    return {
      xMin: this.centerX - halfW,
      xMax: this.centerX + halfW,
      yMin: this.centerY - halfH,
      yMax: this.centerY + halfH,
    };
  }

  setBounds({ xMin, xMax, yMin, yMax }) {
    if (!(xMax > xMin && yMax > yMin)) return;
    this.centerX = (xMin + xMax) * 0.5;
    this.centerY = (yMin + yMax) * 0.5;
    this.scaleX = clamp(this.width / (xMax - xMin), this.minScale, this.maxScale);
    this.scaleY = clamp(this.height / (yMax - yMin), this.minScale, this.maxScale);
    if (this.lockAspect) {
      const avg = Math.min(this.scaleX, this.scaleY);
      this.scaleX = avg;
      this.scaleY = avg;
    }
  }

  worldToScreenX(x) {
    return this.width * 0.5 + (x - this.centerX) * this.scaleX;
  }

  worldToScreenY(y) {
    return this.height * 0.5 - (y - this.centerY) * this.scaleY;
  }

  screenToWorldX(px) {
    return this.centerX + (px - this.width * 0.5) / this.scaleX;
  }

  screenToWorldY(py) {
    return this.centerY - (py - this.height * 0.5) / this.scaleY;
  }

  panByPixels(dx, dy) {
    this.centerX -= dx / this.scaleX;
    this.centerY += dy / this.scaleY;
  }

  zoomAt(factor, px = this.width * 0.5, py = this.height * 0.5, axis = 'both') {
    const wx = this.screenToWorldX(px);
    const wy = this.screenToWorldY(py);
    if (axis === 'both' || axis === 'x' || this.lockAspect) {
      this.scaleX = clamp(this.scaleX * factor, this.minScale, this.maxScale);
    }
    if (axis === 'both' || axis === 'y' || this.lockAspect) {
      this.scaleY = clamp(this.scaleY * factor, this.minScale, this.maxScale);
    }
    this.centerX = wx - (px - this.width * 0.5) / this.scaleX;
    this.centerY = wy + (py - this.height * 0.5) / this.scaleY;
  }

  reset() {
    this.centerX = 0;
    this.centerY = 0;
    const base = Math.max(36, Math.min(68, Math.min(this.width, this.height) / 11));
    this.scaleX = base;
    this.scaleY = base;
  }

  niceStep(scale, targetPx = 76) {
    const raw = targetPx / scale;
    if (!(raw > 0 && Number.isFinite(raw))) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    if (norm < 1.5) return 1 * mag;
    if (norm < 3.5) return 2 * mag;
    if (norm < 7.5) return 5 * mag;
    return 10 * mag;
  }

  nicePiStep(scale, targetPx = 76) {
    const raw = targetPx / scale;
    const candidates = [
      Math.PI / 12, Math.PI / 6, Math.PI / 4, Math.PI / 3, Math.PI / 2,
      Math.PI, 2 * Math.PI, 4 * Math.PI, 5 * Math.PI, 10 * Math.PI,
    ];
    for (const c of candidates) {
      if (c >= raw * 0.72) return c;
    }
    return this.niceStep(scale / Math.PI, targetPx) * Math.PI;
  }

  formatTick(value, step, piMode = false) {
    if (Math.abs(value) < step * 1e-6) return '0';
    if (piMode) {
      const k = value / Math.PI;
      const fracs = [1, 2, 3, 4, 6, 12];
      for (const d of fracs) {
        const n = Math.round(k * d);
        if (Math.abs(k * d - n) < 1e-4) {
          if (d === 1) return n === 1 ? 'π' : n === -1 ? '-π' : `${n}π`;
          const g = gcd(n, d);
          const rn = n / g;
          const rd = d / g;
          if (rd === 1) return rn === 1 ? 'π' : rn === -1 ? '-π' : `${rn}π`;
          if (rn === 1) return `π/${rd}`;
          if (rn === -1) return `-π/${rd}`;
          return `${rn}π/${rd}`;
        }
      }
    }
    const abs = Math.abs(value);
    if (abs >= 1e6 || (abs < 1e-4 && abs > 0)) {
      return value.toExponential(1).replace(/\.0e/, 'e');
    }
    const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
    const num = Number(value.toFixed(Math.min(decimals, 8)));
    return Object.is(num, -0) ? '0' : String(num);
  }
}

function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), hi);
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

return { Viewport };
})();

__mods["renderer.js"] = (() => {
/**
 * High-DPI Canvas 2D renderer for GraphCalc.
 * Features:
 * - Adaptive recursive explicit plotting with vertical asymptote & step-discontinuity breaks
 * - Fast exact polygon shading for explicit inequalities (y < f(x), x >= g(y))
 * - Marching squares renderer for implicit equations & smooth implicit inequalities
 * - Polar & parametric curves with configurable parameter ranges
 * - Definite integral shaded regions
 * - Cartesian (1-2-5 & π steps) and Polar grids with edge-clamped labels & arrowheads
 * - Interactive POI markers, crosshair trace, optional tangent line, and high-DPI PNG export
 */

const { formatCoordValue, numericSlope } = __mods["analysis.js"];
const THEMES = {
  light: {
    bg: '#ffffff',
    subGrid: '#f1f1f4',
    grid: '#dcdce2',
    axis: '#3f3f46',
    axisLabel: '#27272a',
    tick: '#52525b',
    poiFill: '#71717a',
    poiStroke: '#ffffff',
    crosshair: 'rgba(24, 24, 27, 0.24)',
    tooltipBg: 'rgba(255, 255, 255, 0.94)',
    tooltipBorder: 'rgba(0, 0, 0, 0.14)',
    tooltipText: '#18181b',
    tooltipSub: '#71717a',
    legendBg: 'rgba(255, 255, 255, 0.88)',
  },
  dark: {
    bg: '#161617',
    subGrid: '#1f1f22',
    grid: '#2d2d32',
    axis: '#8c8c96',
    axisLabel: '#e4e4e7',
    tick: '#a1a1aa',
    poiFill: '#a1a1aa',
    poiStroke: '#161617',
    crosshair: 'rgba(244, 244, 245, 0.26)',
    tooltipBg: 'rgba(28, 28, 31, 0.94)',
    tooltipBorder: 'rgba(255, 255, 255, 0.15)',
    tooltipText: '#f4f4f5',
    tooltipSub: '#a1a1aa',
    legendBg: 'rgba(22, 22, 23, 0.88)',
  },
};

function setLineDash(ctx, style) {
  if (style === 'dashed') ctx.setLineDash([8, 6]);
  else if (style === 'dotted') ctx.setLineDash([2.5, 5.5]);
  else ctx.setLineDash([]);
}

function hexToRgba(hex, alpha) {
  if (!hex || hex[0] !== '#') return `rgba(100,150,250,${alpha})`;
  let c = hex.slice(1);
  if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('');
  const num = parseInt(c, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function drawScene(ctx, viewport, state, renderItems, opts = {}) {
  const { width: w, height: h } = viewport;
  if (!(w > 0 && h > 0)) return;

  const isDark = Boolean(opts.isDark);
  const theme = isDark ? THEMES.dark : THEMES.light;
  const settings = state.settings;
  const interactive = Boolean(opts.interactive);
  const bounds = viewport.bounds;

  ctx.save();
  ctx.direction = 'ltr';
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);

  // 1. Grid & Axes
  if (settings.gridMode === 'polar') {
    drawPolarGrid(ctx, viewport, theme, settings);
  } else if (settings.gridMode === 'cartesian') {
    drawCartesianGrid(ctx, viewport, theme, settings);
  }
  drawAxes(ctx, viewport, theme, settings);

  // 2. Integral & Inequality fills (drawn behind curve strokes)
  for (const item of renderItems) {
    if (!item.visible || !item.compiled?.valid) continue;
    const kind = item.compiled.kind;
    if (kind === 'inequality-y') {
      drawExplicitYInequality(ctx, viewport, item);
    } else if (kind === 'inequality-x') {
      drawExplicitXInequality(ctx, viewport, item);
    } else if (kind === 'inequality-implicit') {
      drawImplicitInequality(ctx, viewport, item, interactive);
    } else if ((kind === 'explicit' || kind === 'value') && item.integralMeta) {
      drawIntegralArea(ctx, viewport, item);
    }
  }

  // 3. Curves & Equations
  for (const item of renderItems) {
    if (!item.visible || !item.compiled?.valid) continue;
    const kind = item.compiled.kind;
    const isFocused = item.id === opts.activeExprId || item.id === opts.hoveredExprId;
    const baseWidth = item.lineWidth || 2.5;
    const strokeW = isFocused ? baseWidth + 0.9 : baseWidth;

    if (kind === 'explicit' || (kind === 'function-def' && item.compiled.plottable)) {
      if (!item.integralMeta) {
        drawExplicitYCurve(ctx, viewport, item.helper.atX, item.color, strokeW, item.lineStyle, isFocused);
      }
    } else if (kind === 'explicit-y') {
      drawExplicitXCurve(ctx, viewport, item.helper.atY, item.color, strokeW, item.lineStyle, isFocused);
    } else if (kind === 'implicit') {
      drawImplicitCurve(ctx, viewport, item.helper.atXY, item.color, strokeW, item.lineStyle, interactive);
    } else if (kind === 'polar') {
      drawPolarCurve(ctx, viewport, item.helper.atTheta, item.domainRange, item.color, strokeW, item.lineStyle, isFocused);
    } else if (kind === 'parametric') {
      drawParametricCurve(ctx, viewport, item.helper.atT, item.domainRange, item.color, strokeW, item.lineStyle, isFocused);
    }
  }

  // 4. Optional Tangent line while tracing
  if (opts.showTangent && opts.trace && opts.trace.tangentSlope !== undefined && Number.isFinite(opts.trace.tangentSlope)) {
    drawTangentLine(ctx, viewport, opts.trace.x, opts.trace.y, opts.trace.tangentSlope, opts.trace.color);
  }

  // 5. Explicit Points (a, b)
  for (const item of renderItems) {
    if (!item.visible || item.compiled?.kind !== 'point') continue;
    const pt = item.helper.point();
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const px = viewport.worldToScreenX(pt.x);
    const py = viewport.worldToScreenY(pt.y);
    if (px < -24 || px > w + 24 || py < -24 || py > h + 24) continue;

    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.bg;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (item.showLabel !== false) {
      const span = Math.max(bounds.xMax - bounds.xMin, bounds.yMax - bounds.yMin);
      const txt = item.label || `(${formatCoordValue(pt.x, span)}, ${formatCoordValue(pt.y, span)})`;
      drawPillLabel(ctx, txt, px + 10, py - 10, w, h, theme, item.color);
    }
    ctx.restore();
  }

  // 6. Points of Interest (roots, extrema, y-intercept, intersections)
  if (settings.showPOIs && opts.pois && opts.pois.length) {
    for (const poi of opts.pois) {
      const px = viewport.worldToScreenX(poi.x);
      const py = viewport.worldToScreenY(poi.y);
      if (px < -10 || px > w + 10 || py < -10 || py > h + 10) continue;

      const isActivePoi =
        (opts.hoveredPoi && opts.hoveredPoi === poi) ||
        (opts.pinnedPoi &&
          Math.abs(opts.pinnedPoi.x - poi.x) < 1e-6 &&
          Math.abs(opts.pinnedPoi.y - poi.y) < 1e-6 &&
          opts.pinnedPoi.exprId === poi.exprId);

      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, isActivePoi ? 5.6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isActivePoi ? poi.color : theme.poiFill;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = theme.poiStroke;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Crosshair & Trace Marker
  if (opts.trace) {
    const t = opts.trace;
    const px = viewport.worldToScreenX(t.x);
    const py = viewport.worldToScreenY(t.y);
    if (px >= -20 && px <= w + 20 && py >= -20 && py <= h + 20) {
      ctx.save();
      ctx.strokeStyle = theme.crosshair;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(t.color, 0.22);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, 4.8, 0, Math.PI * 2);
      ctx.fillStyle = t.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.bg;
      ctx.stroke();

      const spanX = bounds.xMax - bounds.xMin;
      const spanY = bounds.yMax - bounds.yMin;
      const coordText = `(${formatCoordValue(t.x, spanX)}, ${formatCoordValue(t.y, spanY)})`;
      const extra =
        opts.showTangent && Number.isFinite(t.tangentSlope)
          ? `  m = ${formatCoordValue(t.tangentSlope, Math.max(spanX, spanY))}`
          : '';
      drawPillLabel(ctx, coordText + extra, px + 12, py - 14, w, h, theme, t.color, t.tag);
      ctx.restore();
    }
  } else if (opts.pinnedPoi) {
    const p = opts.pinnedPoi;
    const px = viewport.worldToScreenX(p.x);
    const py = viewport.worldToScreenY(p.y);
    if (px >= -20 && px <= w + 20 && py >= -20 && py <= h + 20) {
      const spanX = bounds.xMax - bounds.xMin;
      const spanY = bounds.yMax - bounds.yMin;
      const coordText = `(${formatCoordValue(p.x, spanX)}, ${formatCoordValue(p.y, spanY)})`;
      drawPillLabel(ctx, coordText, px + 11, py - 14, w, h, theme, p.color, p.label);
    }
  }

  // 8. Export Legend (only when exporting PNG)
  if (opts.exportLegend && renderItems.length) {
    const visible = renderItems.filter((it) => it.visible && it.compiled?.valid && it.rawExpr?.trim());
    if (visible.length) {
      ctx.save();
      ctx.font = '600 12px "KaTeX_Main", "Latin Modern Math", ui-monospace, monospace';
      const maxRows = Math.min(visible.length, 8);
      const padX = 12;
      const padY = 9;
      const lineH = 19;
      let maxW = 110;
      const labels = visible.slice(0, maxRows).map((it) => it.compiled.normalized || it.rawExpr);
      for (const lbl of labels) maxW = Math.max(maxW, ctx.measureText(lbl).width + 22);
      maxW = Math.min(maxW, w * 0.48);
      const boxW = maxW + padX * 2;
      const boxH = maxRows * lineH + padY * 2;
      const bx = w - boxW - 14;
      const by = 14;

      roundRect(ctx, bx, by, boxW, boxH, 10);
      ctx.fillStyle = theme.legendBg;
      ctx.fill();
      ctx.strokeStyle = theme.tooltipBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      for (let i = 0; i < maxRows; i++) {
        const y = by + padY + lineH * (i + 0.5);
        ctx.fillStyle = visible[i].color;
        ctx.beginPath();
        ctx.arc(bx + padX + 5, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = theme.tooltipText;
        ctx.fillText(labels[i].slice(0, 38), bx + padX + 16, y);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

// ---------- Grids & Axes ----------

function drawCartesianGrid(ctx, viewport, theme, settings) {
  const { width: w, height: h, bounds } = viewport;
  const piMode = Boolean(settings.piGrid);
  const stepX = piMode ? viewport.nicePiStep(viewport.scaleX, 82) : viewport.niceStep(viewport.scaleX, 74);
  const stepY = viewport.niceStep(viewport.scaleY, 70);

  if (settings.minorGrid) {
    const subDivX = piMode ? 2 : 5;
    const subDivY = 5;
    const subX = stepX / subDivX;
    const subY = stepY / subDivY;
    ctx.strokeStyle = theme.subGrid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(bounds.xMin / subX) * subX; x <= bounds.xMax; x += subX) {
      const px = Math.round(viewport.worldToScreenX(x)) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
    }
    for (let y = Math.floor(bounds.yMin / subY) * subY; y <= bounds.yMax; y += subY) {
      const py = Math.round(viewport.worldToScreenY(y)) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(bounds.xMin / stepX) * stepX; x <= bounds.xMax; x += stepX) {
    const px = Math.round(viewport.worldToScreenX(x)) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  for (let y = Math.floor(bounds.yMin / stepY) * stepY; y <= bounds.yMax; y += stepY) {
    const py = Math.round(viewport.worldToScreenY(y)) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
  }
  ctx.stroke();
}

function drawPolarGrid(ctx, viewport, theme, settings) {
  const { width: w, height: h, bounds } = viewport;
  const cx = viewport.worldToScreenX(0);
  const cy = viewport.worldToScreenY(0);
  const rScale = Math.max(viewport.scaleX, viewport.scaleY);
  const stepR = viewport.niceStep(rScale, 76);

  // Max corner radius
  const corners = [
    [bounds.xMin, bounds.yMin],
    [bounds.xMin, bounds.yMax],
    [bounds.xMax, bounds.yMin],
    [bounds.xMax, bounds.yMax],
  ];
  const maxR = Math.max(...corners.map(([x, y]) => Math.hypot(x, y)));
  const minR = cx >= 0 && cx <= w && cy >= 0 && cy <= h ? stepR : Math.max(stepR, Math.hypot(
    Math.max(0, Math.abs(viewport.centerX) - (bounds.xMax - bounds.xMin) * 0.5),
    Math.max(0, Math.abs(viewport.centerY) - (bounds.yMax - bounds.yMin) * 0.5)
  ));

  const startR = Math.max(stepR, Math.floor(minR / stepR) * stepR);
  const countCap = 40;
  const actualStep = maxR / stepR > countCap ? stepR * Math.ceil(maxR / stepR / countCap) : stepR;

  if (settings.minorGrid) {
    ctx.strokeStyle = theme.subGrid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let r = actualStep * 0.5; r <= maxR + actualStep; r += actualStep) {
      ctx.moveTo(cx + r * viewport.scaleX, cy);
      ctx.ellipse(cx, cy, r * viewport.scaleX, r * viewport.scaleY, 0, 0, Math.PI * 2);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let r = Math.max(actualStep, startR); r <= maxR + actualStep; r += actualStep) {
    ctx.moveTo(cx + r * viewport.scaleX, cy);
    ctx.ellipse(cx, cy, r * viewport.scaleX, r * viewport.scaleY, 0, 0, Math.PI * 2);
  }
  ctx.stroke();

  // Radial angle lines (every 30 deg, or 15 deg when minor grid on)
  const spokes = settings.minorGrid ? 24 : 12;
  ctx.beginPath();
  const outer = maxR * 1.1;
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * Math.PI * 2;
    if (i % (spokes / 4) === 0) continue; // skip x/y axes
    ctx.strokeStyle = settings.minorGrid && i % 2 === 1 ? theme.subGrid : theme.grid;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * outer * viewport.scaleX, cy - Math.sin(ang) * outer * viewport.scaleY);
    ctx.stroke();
  }

  // Angle labels around a ring inside viewport
  const degMode = settings.angleMode === 'deg';
  const labelR = Math.min(w, h) * 0.42;
  if (cx > 40 && cx < w - 40 && cy > 40 && cy < h - 40 && labelR > 80) {
    ctx.fillStyle = theme.tick;
    ctx.font = '10.5px -apple-system, BlinkMacSystemFont, ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelsRad = ['0', 'π/6', 'π/3', 'π/2', '2π/3', '5π/6', 'π', '7π/6', '4π/3', '3π/2', '5π/3', '11π/6'];
    for (let i = 1; i < 12; i++) {
      if (i === 3 || i === 6 || i === 9) continue;
      const ang = (i * Math.PI) / 6;
      const lx = cx + Math.cos(ang) * labelR;
      const ly = cy - Math.sin(ang) * labelR;
      if (lx < 26 || lx > w - 26 || ly < 18 || ly > h - 18) continue;
      const txt = degMode ? `${i * 30}°` : labelsRad[i];
      ctx.fillText(txt, lx, ly);
    }
  }
}

function drawAxes(ctx, viewport, theme, settings) {
  const { width: w, height: h, bounds } = viewport;
  const cx = viewport.worldToScreenX(0);
  const cy = viewport.worldToScreenY(0);
  const piMode = Boolean(settings.piGrid);
  const stepX = piMode ? viewport.nicePiStep(viewport.scaleX, 82) : viewport.niceStep(viewport.scaleX, 74);
  const stepY = viewport.niceStep(viewport.scaleY, 70);

  if (settings.gridMode !== 'off') {
    ctx.strokeStyle = theme.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (cy >= -2 && cy <= h + 2) {
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
    }
    if (cx >= -2 && cx <= w + 2) {
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
    }
    ctx.stroke();

    // Arrowheads
    if (settings.axisArrows) {
      ctx.fillStyle = theme.axis;
      if (cy >= 10 && cy <= h - 10) {
        ctx.beginPath();
        ctx.moveTo(w - 2, cy);
        ctx.lineTo(w - 11, cy - 4.2);
        ctx.lineTo(w - 11, cy + 4.2);
        ctx.closePath();
        ctx.fill();
      }
      if (cx >= 10 && cx <= w - 10) {
        ctx.beginPath();
        ctx.moveTo(cx, 2);
        ctx.lineTo(cx - 4.2, 11);
        ctx.lineTo(cx + 4.2, 11);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  if (!settings.showNumbers) return;

  // Tick labels with subtle halo so they stay legible over curves
  ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", ui-monospace, monospace';
  ctx.lineWidth = 3;
  ctx.strokeStyle = hexToRgba(theme.bg, 0.85);
  ctx.fillStyle = theme.tick;

  const ty = Math.min(Math.max(cy + 6, 6), h - 18);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let x = Math.floor(bounds.xMin / stepX) * stepX; x <= bounds.xMax; x += stepX) {
    if (Math.abs(x) < stepX * 1e-6) continue;
    const px = viewport.worldToScreenX(x);
    if (px < 18 || px > w - 18) continue;
    const txt = viewport.formatTick(x, stepX, piMode);
    ctx.strokeText(txt, px, ty);
    ctx.fillText(txt, px, ty);
  }

  const tx = cx < 34 ? 8 : cx > w - 8 ? w - 8 : cx - 6;
  ctx.textAlign = cx < 34 ? 'left' : 'right';
  ctx.textBaseline = 'middle';
  for (let y = Math.floor(bounds.yMin / stepY) * stepY; y <= bounds.yMax; y += stepY) {
    if (Math.abs(y) < stepY * 1e-6) continue;
    const py = viewport.worldToScreenY(y);
    if (py < 14 || py > h - 14) continue;
    const txt = viewport.formatTick(y, stepY, false);
    ctx.strokeText(txt, tx, py);
    ctx.fillText(txt, tx, py);
  }

  // Origin 0 label
  if (cx >= 12 && cx <= w - 8 && cy >= 8 && cy <= h - 18) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.strokeText('0', cx - 5, cy + 5);
    ctx.fillText('0', cx - 5, cy + 5);
  }

  // Axis name labels (x, y)
  if (settings.showAxisLabels) {
    ctx.fillStyle = theme.axisLabel;
    ctx.font = 'italic 600 13px "KaTeX_Math", "Latin Modern Math", Georgia, serif';
    if (cy >= 18 && cy <= h - 24) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.strokeText(settings.xLabel || 'x', w - 8, cy - 7);
      ctx.fillText(settings.xLabel || 'x', w - 8, cy - 7);
    }
    if (cx >= 16 && cx <= w - 26) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.strokeText(settings.yLabel || 'y', cx + 9, 6);
      ctx.fillText(settings.yLabel || 'y', cx + 9, 6);
    }
  }
}

// ---------- Adaptive Explicit Curves ----------

function isFinitePixel(py, h) {
  return Number.isFinite(py) && Math.abs(py) < h * 12;
}

function drawExplicitYCurve(ctx, viewport, evalAtX, color, lineWidth, lineStyle, glow) {
  const { width: w, height: h } = viewport;
  const baseSamples = Math.max(220, Math.min(900, Math.ceil(w * 0.9)));
  const maxDepth = 4;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  setLineDash(ctx, lineStyle);
  if (glow) {
    ctx.shadowColor = hexToRgba(color, 0.35);
    ctx.shadowBlur = 5;
  }

  ctx.beginPath();
  let penDown = false;

  function emitSegment(px0, py0, px1, py1, x0, y0, x1, y1, depth) {
    const f0 = Number.isFinite(y0);
    const f1 = Number.isFinite(y1);
    if (!f0 || !f1) {
      penDown = false;
      return;
    }

    // Both far off-screen on same side -> skip without line
    if ((py0 < -h * 1.5 && py1 < -h * 1.5) || (py0 > h * 2.5 && py1 > h * 2.5)) {
      penDown = false;
      return;
    }

    const dxPx = Math.abs(px1 - px0);
    const dyPx = Math.abs(py1 - py0);

    // Check midpoint curvature / discontinuity
    const xm = (x0 + x1) * 0.5;
    const pxm = (px0 + px1) * 0.5;
    const ym = evalAtX(xm);
    const pym = viewport.worldToScreenY(ym);

    if (!Number.isFinite(ym)) {
      if (depth > 0 && dxPx > 0.6) {
        emitSegment(px0, py0, pxm, pym, x0, y0, xm, ym, depth - 1);
        emitSegment(pxm, pym, px1, py1, xm, ym, x1, y1, depth - 1);
      }
      penDown = false;
      return;
    }

    const midErr = Math.abs(pym - (py0 + py1) * 0.5);
    const needsSubdivide =
      depth > 0 &&
      dxPx > 0.35 &&
      (midErr > 1.35 || dyPx > 18 || !isFinitePixel(py0, h) || !isFinitePixel(py1, h));

    if (needsSubdivide) {
      emitSegment(px0, py0, pxm, pym, x0, y0, xm, ym, depth - 1);
      emitSegment(pxm, pym, px1, py1, xm, ym, x1, y1, depth - 1);
      return;
    }

    // Off-screen endpoints are safe when the curve crosses the viewport: clip
    // the segment to its visible portion instead of dropping the whole span.
    // This matters at low zoom, where a smooth steep curve can traverse most
    // of the canvas between two samples.
    const outsideViewport = !isFinitePixel(py0, h) || !isFinitePixel(py1, h);
    if (outsideViewport && dyPx > Math.max(h * 0.65, 220)) {
      penDown = false;
      return;
    }

    if (outsideViewport) {
      const clipped = clipSegmentToViewport(px0, py0, px1, py1, w, h);
      if (!clipped) {
        penDown = false;
        return;
      }
      [px0, py0, px1, py1] = clipped;
    }

    // Reject only sharp, sub-pixel jumps. A broad steep segment may be a
    // continuous curve and is preserved after clipping above.
    if (dyPx > Math.max(h * 0.65, 220) && dxPx < 1.25) {
      penDown = false;
      return;
    }

    // Pole spike check: midpoint overshoots wildly relative to endpoints
    if (dyPx > 14 && (Math.abs(pym - py0) > dyPx * 1.4 && Math.abs(pym - py1) > dyPx * 1.4)) {
      penDown = false;
      return;
    }

    // Floor / step jump check: only when bracket is sub-pixel wide AND jump is sharp
    // while endpoints remain on-screen (never cut steep continuous curves like -x^2+4!).
    const bothInside = py0 >= 0 && py0 <= h && py1 >= 0 && py1 <= h;
    if (bothInside && dxPx < 0.65 && dyPx > 10) {
      const slopeLeft = Math.abs((evalAtX(x0) - evalAtX(x0 - Math.max(1e-5, (x1 - x0) * 2))) / Math.max(1e-5, (x1 - x0) * 2));
      const slopeJump = Math.abs((y1 - y0) / Math.max(1e-7, x1 - x0));
      if (slopeJump > Math.max(20, slopeLeft * 8)) {
        penDown = false;
        return;
      }
    }

    if (!penDown) {
      ctx.moveTo(px0, py0);
      penDown = true;
    }
    ctx.lineTo(px1, py1);
  }

  let prevPx = 0;
  let prevX = viewport.screenToWorldX(0);
  let prevY = evalAtX(prevX);
  let prevPy = viewport.worldToScreenY(prevY);

  for (let i = 1; i <= baseSamples; i++) {
    const px = (i / baseSamples) * w;
    const x = viewport.screenToWorldX(px);
    const y = evalAtX(x);
    const py = viewport.worldToScreenY(y);
    emitSegment(prevPx, prevPy, px, py, prevX, prevY, x, y, maxDepth);
    prevPx = px;
    prevX = x;
    prevY = y;
    prevPy = py;
  }

  ctx.stroke();
  ctx.restore();
}

function clipSegmentToViewport(x0, y0, x1, y1, width, height) {
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const edges = [-dx, dx, -dy, dy];
  const distances = [x0, width - x0, y0, height - y0];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(edges[i]) < 1e-12) {
      if (distances[i] < 0) return null;
      continue;
    }
    const t = distances[i] / edges[i];
    if (edges[i] < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

function drawExplicitXCurve(ctx, viewport, evalAtY, color, lineWidth, lineStyle, glow) {
  const { width: w, height: h } = viewport;
  const baseSamples = Math.max(200, Math.min(800, Math.ceil(h * 0.9)));
  const maxDepth = 4;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  setLineDash(ctx, lineStyle);
  if (glow) {
    ctx.shadowColor = hexToRgba(color, 0.35);
    ctx.shadowBlur = 5;
  }

  ctx.beginPath();
  let penDown = false;

  function emitSegment(px0, py0, px1, py1, x0, y0, x1, y1, depth) {
    if (!Number.isFinite(x0) || !Number.isFinite(x1)) {
      penDown = false;
      return;
    }
    if ((px0 < -w * 1.5 && px1 < -w * 1.5) || (px0 > w * 2.5 && px1 > w * 2.5)) {
      penDown = false;
      return;
    }
    const dxPx = Math.abs(px1 - px0);
    const dyPx = Math.abs(py1 - py0);
    const ym = (y0 + y1) * 0.5;
    const pym = (py0 + py1) * 0.5;
    const xm = evalAtY(ym);
    const pxm = viewport.worldToScreenX(xm);

    if (!Number.isFinite(xm)) {
      penDown = false;
      return;
    }
    const midErr = Math.abs(pxm - (px0 + px1) * 0.5);
    if (depth > 0 && dyPx > 0.35 && (midErr > 1.35 || dxPx > 18)) {
      emitSegment(px0, py0, pxm, pym, x0, y0, xm, ym, depth - 1);
      emitSegment(pxm, pym, px1, py1, xm, ym, x1, y1, depth - 1);
      return;
    }
    if (dxPx > Math.max(w * 0.38, 140) || (dxPx > 6 && dyPx < 1.2)) {
      penDown = false;
      return;
    }
    if (!penDown) {
      ctx.moveTo(px0, py0);
      penDown = true;
    }
    ctx.lineTo(px1, py1);
  }

  let prevPy = 0;
  let prevY = viewport.screenToWorldY(0);
  let prevX = evalAtY(prevY);
  let prevPx = viewport.worldToScreenX(prevX);

  for (let i = 1; i <= baseSamples; i++) {
    const py = (i / baseSamples) * h;
    const y = viewport.screenToWorldY(py);
    const x = evalAtY(y);
    const px = viewport.worldToScreenX(x);
    emitSegment(prevPx, prevPy, px, py, prevX, prevY, x, y, maxDepth);
    prevPy = py;
    prevY = y;
    prevX = x;
    prevPx = px;
  }

  ctx.stroke();
  ctx.restore();
}

// ---------- Inequalities & Integral Area ----------

function drawIntegralArea(ctx, viewport, item) {
  const meta = item.integralMeta;
  if (!meta) return;
  const { a, b, fn } = meta;
  if (!(Number.isFinite(a) && Number.isFinite(b))) return;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (hi === lo) return;

  const { height: h } = viewport;
  const zeroY = Math.min(Math.max(viewport.worldToScreenY(0), -h), h * 2);
  const samples = 240;

  ctx.save();
  ctx.beginPath();
  let started = false;
  let firstPx = 0;
  let lastPx = 0;

  for (let i = 0; i <= samples; i++) {
    const x = lo + ((hi - lo) * i) / samples;
    const y = fn(x);
    const px = viewport.worldToScreenX(x);
    if (!Number.isFinite(y)) {
      if (started) {
        ctx.lineTo(lastPx, zeroY);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(item.color, 0.22);
        ctx.fill();
        ctx.beginPath();
        started = false;
      }
      continue;
    }
    const py = viewport.worldToScreenY(y);
    if (!started) {
      firstPx = px;
      ctx.moveTo(firstPx, zeroY);
      ctx.lineTo(px, py);
      started = true;
    } else {
      ctx.lineTo(px, py);
    }
    lastPx = px;
  }

  if (started) {
    ctx.lineTo(lastPx, zeroY);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(item.color, 0.22);
    ctx.fill();
  }

  // Stroke the integrand curve + vertical bounds
  drawExplicitYCurve(ctx, viewport, fn, item.color, item.lineWidth || 2.2, 'solid', false);
  ctx.strokeStyle = hexToRgba(item.color, 0.7);
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  for (const boundX of [a, b]) {
    const yb = fn(boundX);
    if (!Number.isFinite(yb)) continue;
    const px = viewport.worldToScreenX(boundX);
    ctx.beginPath();
    ctx.moveTo(px, zeroY);
    ctx.lineTo(px, viewport.worldToScreenY(yb));
    ctx.stroke();
  }
  ctx.restore();
}

function drawExplicitYInequality(ctx, viewport, item) {
  const { width: w, height: h } = viewport;
  const { op, strict } = item.compiled;
  const isLess = op === '<' || op === '<=';
  const edgeY = isLess ? h + 4 : -4;
  const evalFn = item.helper.atX;
  const samples = Math.max(180, Math.min(600, Math.ceil(w * 0.75)));

  ctx.save();
  ctx.fillStyle = hexToRgba(item.color, 0.17);
  let open = false;
  let lastPx = 0;

  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const px = (i / samples) * w;
    const x = viewport.screenToWorldX(px);
    const y = evalFn(x);
    if (!Number.isFinite(y)) {
      if (open) {
        ctx.lineTo(lastPx, edgeY);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        open = false;
      }
      continue;
    }
    const py = Math.min(Math.max(viewport.worldToScreenY(y), -h * 1.5), h * 2.5);
    if (!open) {
      ctx.moveTo(px, edgeY);
      ctx.lineTo(px, py);
      open = true;
    } else {
      ctx.lineTo(px, py);
    }
    lastPx = px;
  }
  if (open) {
    ctx.lineTo(lastPx, edgeY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawExplicitYCurve(ctx, viewport, evalFn, item.color, item.lineWidth || 2.3, strict ? 'dashed' : 'solid', false);
}

function drawExplicitXInequality(ctx, viewport, item) {
  const { width: w, height: h } = viewport;
  const { op, strict } = item.compiled;
  const isLess = op === '<' || op === '<=';
  const edgeX = isLess ? -4 : w + 4;
  const evalFn = item.helper.atY;
  const samples = Math.max(180, Math.min(500, Math.ceil(h * 0.75)));

  ctx.save();
  ctx.fillStyle = hexToRgba(item.color, 0.17);
  let open = false;
  let lastPy = 0;

  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const py = (i / samples) * h;
    const y = viewport.screenToWorldY(py);
    const x = evalFn(y);
    if (!Number.isFinite(x)) {
      if (open) {
        ctx.lineTo(edgeX, lastPy);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        open = false;
      }
      continue;
    }
    const px = Math.min(Math.max(viewport.worldToScreenX(x), -w * 1.5), w * 2.5);
    if (!open) {
      ctx.moveTo(edgeX, py);
      ctx.lineTo(px, py);
      open = true;
    } else {
      ctx.lineTo(px, py);
    }
    lastPy = py;
  }
  if (open) {
    ctx.lineTo(edgeX, lastPy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawExplicitXCurve(ctx, viewport, evalFn, item.color, item.lineWidth || 2.3, strict ? 'dashed' : 'solid', false);
}

// ---------- Marching Squares (Implicit Curves & Inequalities) ----------

function interp(v0, v1) {
  const d = v1 - v0;
  if (!Number.isFinite(d) || Math.abs(d) < 1e-12) return 0.5;
  const t = -v0 / d;
  return Math.min(Math.max(t, 0), 1);
}

function refineEdge(evalDiff, wx0, wy0, v0, wx1, wy1, v1) {
  let ax = wx0, ay = wy0, av = v0;
  let bx = wx1, by = wy1, bv = v1;
  if (!Number.isFinite(av) || !Number.isFinite(bv) || av * bv > 0) return 0.5;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 3; i++) {
    const t = Math.min(Math.max(-av / (bv - av), 0.1), 0.9);
    const mt = lo + (hi - lo) * t;
    const mx = wx0 + (wx1 - wx0) * mt;
    const my = wy0 + (wy1 - wy0) * mt;
    const mv = evalDiff(mx, my);
    if (!Number.isFinite(mv)) break;
    if (av * mv <= 0) {
      hi = mt;
      bx = mx; by = my; bv = mv;
    } else {
      lo = mt;
      ax = mx; ay = my; av = mv;
    }
  }
  const denom = bv - av;
  const f = Math.abs(denom) > 1e-12 ? Math.min(Math.max(-av / denom, 0), 1) : 0.5;
  return lo + (hi - lo) * f;
}

function chainSegments(segments) {
  if (!segments.length) return [];
  const keyMap = new Map();
  const addEnd = (key, segIdx, endIdx) => {
    let list = keyMap.get(key);
    if (!list) {
      list = [];
      keyMap.set(key, list);
    }
    list.push({ segIdx, endIdx });
  };
  for (let i = 0; i < segments.length; i++) {
    addEnd(segments[i].ka, i, 0);
    addEnd(segments[i].kb, i, 1);
  }
  const used = new Uint8Array(segments.length);
  const chains = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const s = segments[i];
    const chain = [s.a, s.b];
    let headKey = s.ka;
    let tailKey = s.kb;

    // Extend tail forward
    while (true) {
      const candidates = keyMap.get(tailKey);
      let next = null;
      if (candidates) {
        for (const c of candidates) {
          if (!used[c.segIdx]) { next = c; break; }
        }
      }
      if (!next) break;
      used[next.segIdx] = 1;
      const ns = segments[next.segIdx];
      if (next.endIdx === 0) {
        chain.push(ns.b);
        tailKey = ns.kb;
      } else {
        chain.push(ns.a);
        tailKey = ns.ka;
      }
    }

    // Extend head backward
    const front = [];
    while (true) {
      const candidates = keyMap.get(headKey);
      let next = null;
      if (candidates) {
        for (const c of candidates) {
          if (!used[c.segIdx]) { next = c; break; }
        }
      }
      if (!next) break;
      used[next.segIdx] = 1;
      const ns = segments[next.segIdx];
      if (next.endIdx === 0) {
        front.push(ns.b);
        headKey = ns.kb;
      } else {
        front.push(ns.a);
        headKey = ns.ka;
      }
    }

    if (front.length) {
      front.reverse();
      chains.push([...front, ...chain]);
    } else {
      chains.push(chain);
    }
  }
  return chains;
}

function drawImplicitCurve(ctx, viewport, evalDiff, color, lineWidth, lineStyle, interactive) {
  const { width: w, height: h } = viewport;
  const cellPx = interactive ? 10 : 4.5;
  const cols = Math.min(240, Math.max(40, Math.ceil(w / cellPx)));
  const rows = Math.min(180, Math.max(32, Math.ceil(h / cellPx)));
  const stepX = w / cols;
  const stepY = h / rows;

  const grid = new Float64Array((cols + 1) * (rows + 1));
  const worldXs = new Float64Array(cols + 1);
  const worldYs = new Float64Array(rows + 1);
  for (let c = 0; c <= cols; c++) worldXs[c] = viewport.screenToWorldX(c * stepX);
  for (let r = 0; r <= rows; r++) worldYs[r] = viewport.screenToWorldY(r * stepY);

  for (let r = 0; r <= rows; r++) {
    const wy = worldYs[r];
    const rowOff = r * (cols + 1);
    for (let c = 0; c <= cols; c++) {
      const val = evalDiff(worldXs[c], wy);
      grid[rowOff + c] = Number.isFinite(val) ? val : NaN;
    }
  }

  // Unique grid edge keys so adjacent cells chain seamlessly into continuous polylines
  const hEdgeKey = (r, c) => `h${r}_${c}`;
  const vEdgeKey = (r, c) => `v${r}_${c}`;
  const segments = [];

  for (let r = 0; r < rows; r++) {
    const py0 = r * stepY;
    const py1 = py0 + stepY;
    const wy0 = worldYs[r];
    const wy1 = worldYs[r + 1];
    const r0 = r * (cols + 1);
    const r1 = (r + 1) * (cols + 1);
    for (let c = 0; c < cols; c++) {
      const v0 = grid[r0 + c];       // top-left
      const v1 = grid[r0 + c + 1];   // top-right
      const v2 = grid[r1 + c + 1];   // bottom-right
      const v3 = grid[r1 + c];       // bottom-left
      if (Number.isNaN(v0) || Number.isNaN(v1) || Number.isNaN(v2) || Number.isNaN(v3)) continue;

      let mask = 0;
      if (v0 > 0) mask |= 8;
      if (v1 > 0) mask |= 4;
      if (v2 > 0) mask |= 2;
      if (v3 > 0) mask |= 1;
      if (mask === 0 || mask === 15) continue;

      const px0 = c * stepX;
      const px1 = px0 + stepX;
      const wx0 = worldXs[c];
      const wx1 = worldXs[c + 1];

      const getTop = () => [px0 + (interactive ? interp(v0, v1) : refineEdge(evalDiff, wx0, wy0, v0, wx1, wy0, v1)) * stepX, py0];
      const getRight = () => [px1, py0 + (interactive ? interp(v1, v2) : refineEdge(evalDiff, wx1, wy0, v1, wx1, wy1, v2)) * stepY];
      const getBottom = () => [px0 + (interactive ? interp(v3, v2) : refineEdge(evalDiff, wx0, wy1, v3, wx1, wy1, v2)) * stepX, py1];
      const getLeft = () => [px0, py0 + (interactive ? interp(v0, v3) : refineEdge(evalDiff, wx0, wy0, v0, wx0, wy1, v3)) * stepY];

      const pushSeg = (ka, a, kb, b) => segments.push({ ka, a, kb, b });

      switch (mask) {
        case 1: case 14: pushSeg(vEdgeKey(r, c), getLeft(), hEdgeKey(r + 1, c), getBottom()); break;
        case 2: case 13: pushSeg(hEdgeKey(r + 1, c), getBottom(), vEdgeKey(r, c + 1), getRight()); break;
        case 3: case 12: pushSeg(vEdgeKey(r, c), getLeft(), vEdgeKey(r, c + 1), getRight()); break;
        case 4: case 11: pushSeg(hEdgeKey(r, c), getTop(), vEdgeKey(r, c + 1), getRight()); break;
        case 5: {
          const center = (v0 + v1 + v2 + v3) * 0.25;
          if (center > 0) {
            pushSeg(vEdgeKey(r, c), getLeft(), hEdgeKey(r, c), getTop());
            pushSeg(hEdgeKey(r + 1, c), getBottom(), vEdgeKey(r, c + 1), getRight());
          } else {
            pushSeg(vEdgeKey(r, c), getLeft(), hEdgeKey(r + 1, c), getBottom());
            pushSeg(hEdgeKey(r, c), getTop(), vEdgeKey(r, c + 1), getRight());
          }
          break;
        }
        case 6: case 9: pushSeg(hEdgeKey(r, c), getTop(), hEdgeKey(r + 1, c), getBottom()); break;
        case 7: case 8: pushSeg(vEdgeKey(r, c), getLeft(), hEdgeKey(r, c), getTop()); break;
        case 10: {
          const center = (v0 + v1 + v2 + v3) * 0.25;
          if (center > 0) {
            pushSeg(vEdgeKey(r, c), getLeft(), hEdgeKey(r + 1, c), getBottom());
            pushSeg(hEdgeKey(r, c), getTop(), vEdgeKey(r, c + 1), getRight());
          } else {
            pushSeg(vEdgeKey(r, c), getLeft(), hEdgeKey(r, c), getTop());
            pushSeg(hEdgeKey(r + 1, c), getBottom(), vEdgeKey(r, c + 1), getRight());
          }
          break;
        }
      }
    }
  }

  const chains = chainSegments(segments);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  setLineDash(ctx, lineStyle);
  ctx.beginPath();
  for (const pts of chains) {
    if (pts.length < 2) continue;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawImplicitInequality(ctx, viewport, item, interactive) {
  const { width: w, height: h } = viewport;
  const cellPx = interactive ? 9 : 4;
  const cols = Math.min(200, Math.max(40, Math.ceil(w / cellPx)));
  const rows = Math.min(160, Math.max(32, Math.ceil(h / cellPx)));
  const stepX = w / cols;
  const stepY = h / rows;

  ctx.save();
  ctx.fillStyle = hexToRgba(item.color, 0.18);
  for (let r = 0; r < rows; r++) {
    const wy = viewport.screenToWorldY((r + 0.5) * stepY);
    const py = r * stepY;
    for (let c = 0; c < cols; c++) {
      const wx = viewport.screenToWorldX((c + 0.5) * stepX);
      if (item.helper.boolAtXY(wx, wy)) {
        // Merge horizontal runs for speed
        let end = c + 1;
        while (end < cols && item.helper.boolAtXY(viewport.screenToWorldX((end + 0.5) * stepX), wy)) {
          end++;
        }
        ctx.fillRect(c * stepX, py, (end - c) * stepX + 0.5, stepY + 0.5);
        c = end - 1;
      }
    }
  }
  ctx.restore();

  if (item.compiled.evalDiff) {
    drawImplicitCurve(
      ctx,
      viewport,
      item.helper.atXY,
      item.color,
      item.lineWidth || 2.1,
      item.compiled.strict ? 'dashed' : 'solid',
      interactive
    );
  }
}

// ---------- Polar & Parametric ----------

function drawPolarCurve(ctx, viewport, evalAtTheta, domainRange, color, lineWidth, lineStyle, glow) {
  const { width: w, height: h } = viewport;
  const tMin = domainRange?.min ?? 0;
  const tMax = domainRange?.max ?? Math.PI * 2;
  if (!(tMax > tMin)) return;
  const samples = Math.max(320, Math.min(1200, Math.round((tMax - tMin) * 140)));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  setLineDash(ctx, lineStyle);
  if (glow) {
    ctx.shadowColor = hexToRgba(color, 0.35);
    ctx.shadowBlur = 5;
  }

  ctx.beginPath();
  let penDown = false;
  let prevPx = 0;
  let prevPy = 0;
  const maxJump = Math.max(w, h) * 0.45;

  for (let i = 0; i <= samples; i++) {
    const theta = tMin + ((tMax - tMin) * i) / samples;
    const r = evalAtTheta(theta);
    if (!Number.isFinite(r) || Math.abs(r) > 1e6) {
      penDown = false;
      continue;
    }
    const px = viewport.worldToScreenX(r * Math.cos(theta));
    const py = viewport.worldToScreenY(r * Math.sin(theta));
    if (!penDown || Math.hypot(px - prevPx, py - prevPy) > maxJump) {
      ctx.moveTo(px, py);
      penDown = true;
    } else {
      ctx.lineTo(px, py);
    }
    prevPx = px;
    prevPy = py;
  }
  ctx.stroke();
  ctx.restore();
}

function drawParametricCurve(ctx, viewport, evalAtT, domainRange, color, lineWidth, lineStyle, glow) {
  const { width: w, height: h } = viewport;
  const tMin = domainRange?.min ?? 0;
  const tMax = domainRange?.max ?? Math.PI * 2;
  if (!(tMax > tMin)) return;
  const samples = Math.max(320, Math.min(1200, Math.round((tMax - tMin) * 120)));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  setLineDash(ctx, lineStyle);
  if (glow) {
    ctx.shadowColor = hexToRgba(color, 0.35);
    ctx.shadowBlur = 5;
  }

  ctx.beginPath();
  let penDown = false;
  let prevPx = 0;
  let prevPy = 0;
  const maxJump = Math.max(w, h) * 0.45;

  for (let i = 0; i <= samples; i++) {
    const t = tMin + ((tMax - tMin) * i) / samples;
    const pt = evalAtT(t);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      penDown = false;
      continue;
    }
    const px = viewport.worldToScreenX(pt.x);
    const py = viewport.worldToScreenY(pt.y);
    if (!penDown || Math.hypot(px - prevPx, py - prevPy) > maxJump) {
      ctx.moveTo(px, py);
      penDown = true;
    } else {
      ctx.lineTo(px, py);
    }
    prevPx = px;
    prevPy = py;
  }
  ctx.stroke();
  ctx.restore();
}

function drawTangentLine(ctx, viewport, x0, y0, slope, color) {
  const bounds = viewport.bounds;
  const xA = bounds.xMin - 1;
  const yA = y0 + slope * (xA - x0);
  const xB = bounds.xMax + 1;
  const yB = y0 + slope * (xB - x0);

  ctx.save();
  ctx.strokeStyle = hexToRgba(color, 0.65);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(viewport.worldToScreenX(xA), viewport.worldToScreenY(yA));
  ctx.lineTo(viewport.worldToScreenX(xB), viewport.worldToScreenY(yB));
  ctx.stroke();
  ctx.restore();
}

// ---------- Tooltip Pill ----------

function drawPillLabel(ctx, text, rawX, rawY, w, h, theme, accentColor, subtitle) {
  ctx.save();
  ctx.font = '600 12px "KaTeX_Main", "Latin Modern Math", ui-monospace, monospace';
  const mainW = ctx.measureText(text).width;
  let subW = 0;
  if (subtitle) {
    ctx.font = '500 10.5px "Gateway Vazirmatn", -apple-system, BlinkMacSystemFont, Tahoma, sans-serif';
    subW = ctx.measureText(subtitle).width + 8;
  }
  const boxW = Math.max(mainW, subW) + 18;
  const boxH = subtitle ? 38 : 24;

  let bx = rawX;
  let by = rawY - boxH * 0.5;
  if (bx + boxW > w - 8) bx = rawX - boxW - 22;
  if (bx < 8) bx = 8;
  if (by < 8) by = rawY + 14;
  if (by + boxH > h - 8) by = h - boxH - 8;

  ctx.shadowColor = 'rgba(0,0,0,0.16)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, bx, by, boxW, boxH, 8);
  ctx.fillStyle = theme.tooltipBg;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = theme.tooltipBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Accent bar
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(bx + 1, by + 4, 3, boxH - 8, 2) : ctx.fillRect(bx + 1, by + 4, 3, boxH - 8);
  ctx.fill();

  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.tooltipText;
  ctx.font = '600 12px "KaTeX_Main", "Latin Modern Math", ui-monospace, monospace';
  ctx.fillText(text, bx + 10, subtitle ? by + 13 : by + boxH * 0.5);

  if (subtitle) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.tooltipSub;
    ctx.font = '500 10.5px "Gateway Vazirmatn", -apple-system, BlinkMacSystemFont, Tahoma, sans-serif';
    ctx.fillText(subtitle, bx + boxW - 8, by + 28);
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function findNearestCurvePoint(px, py, viewport, renderItems, activeExprId = null, maxDistPx = 28) {
  const x = viewport.screenToWorldX(px);
  let best = null;
  let bestDist = maxDistPx;

  // Prefer active curve slightly when tied
  for (const item of renderItems) {
    if (!item.visible || !item.compiled?.valid) continue;
    const kind = item.compiled.kind;
    if (kind === 'explicit' || (kind === 'function-def' && item.compiled.plottable)) {
      const y = item.helper.atX(x);
      if (!Number.isFinite(y)) continue;
      const dist = Math.abs(viewport.worldToScreenY(y) - py);
      const adj = item.id === activeExprId ? dist * 0.85 : dist;
      if (adj < bestDist) {
        bestDist = adj;
        best = {
          exprId: item.id,
          color: item.color,
          x,
          y,
          tangentSlope: numericSlope(item.helper.atX, x),
        };
      }
    } else if (kind === 'explicit-y') {
      const y = viewport.screenToWorldY(py);
      const xv = item.helper.atY(y);
      if (!Number.isFinite(xv)) continue;
      const dist = Math.abs(viewport.worldToScreenX(xv) - px);
      if (dist < bestDist) {
        bestDist = dist;
        best = { exprId: item.id, color: item.color, x: xv, y };
      }
    } else if (kind === 'polar') {
      const tMin = item.domainRange?.min ?? 0;
      const tMax = item.domainRange?.max ?? Math.PI * 2;
      const steps = 360;
      for (let i = 0; i <= steps; i++) {
        const th = tMin + ((tMax - tMin) * i) / steps;
        const r = item.helper.atTheta(th);
        if (!Number.isFinite(r)) continue;
        const wx = r * Math.cos(th);
        const wy = r * Math.sin(th);
        const d = Math.hypot(viewport.worldToScreenX(wx) - px, viewport.worldToScreenY(wy) - py);
        if (d < bestDist) {
          bestDist = d;
          best = { exprId: item.id, color: item.color, x: wx, y: wy, tag: `θ = ${formatCoordValue(th, Math.PI * 2)}` };
        }
      }
    } else if (kind === 'parametric') {
      const tMin = item.domainRange?.min ?? 0;
      const tMax = item.domainRange?.max ?? Math.PI * 2;
      const steps = 360;
      for (let i = 0; i <= steps; i++) {
        const t = tMin + ((tMax - tMin) * i) / steps;
        const pt = item.helper.atT(t);
        if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
        const d = Math.hypot(viewport.worldToScreenX(pt.x) - px, viewport.worldToScreenY(pt.y) - py);
        if (d < bestDist) {
          bestDist = d;
          best = { exprId: item.id, color: item.color, x: pt.x, y: pt.y, tag: `t = ${formatCoordValue(t, Math.max(1, tMax - tMin))}` };
        }
      }
    }
  }
  return best;
}

function exportCanvasPng(viewport, state, renderItems, pois, isDark) {
  const dpr = 2;
  const off = document.createElement('canvas');
  off.width = Math.round(viewport.width * dpr);
  off.height = Math.round(viewport.height * dpr);
  const ctx = off.getContext('2d');
  ctx.scale(dpr, dpr);
  drawScene(ctx, viewport, state, renderItems, {
    isDark,
    interactive: false,
    pois,
    exportLegend: true,
  });
  return off.toDataURL('image/png');
}

return { drawScene, findNearestCurvePoint, exportCanvasPng };
})();

__mods["store.js"] = (() => {
/**
 * State management, undo/redo history, localStorage persistence,
 * color palettes, and curated mathematical examples for GraphCalc.
 */

const STORAGE_KEY = 'graphcalc_state_v2';

const PALETTES = {
  light: ['#2d6a1e', '#2563eb', '#dc2626', '#7c3aed', '#d97706', '#0891b2', '#db2777', '#4f46e5'],
  dark: ['#c9ed9c', '#60a5fa', '#ff7b7b', '#c084fc', '#fbbf24', '#22d3ee', '#f472b6', '#818cf8'],
};

const DEFAULT_SETTINGS = {
  gridMode: 'cartesian', // 'cartesian' | 'polar' | 'off'
  minorGrid: true,
  piGrid: false,
  showNumbers: true,
  showAxisLabels: true,
  axisArrows: true,
  xLabel: 'x',
  yLabel: 'y',
  angleMode: 'rad', // 'rad' | 'deg'
  lockAspect: true,
  showPOIs: true,
  showTangent: false,
  theme: 'auto', // 'auto' | 'light' | 'dark'
};

const EXAMPLES = [
  {
    id: 'wave-sliders',
    title: 'موج سینوسی با پارامتر',
    desc: 'a·sin(bx + c) با لغزنده‌های متحرک',
    settings: { piGrid: true, gridMode: 'cartesian' },
    bounds: { xMin: -7, xMax: 7, yMin: -4.5, yMax: 4.5 },
    items: [
      { expr: 'a\\sin\\left(bx+c\\right)', colorIdx: 0 },
      { expr: 'a=2', colorIdx: 1, sliderMin: -5, sliderMax: 5, sliderStep: 0.1 },
      { expr: 'b=1', colorIdx: 2, sliderMin: 0.2, sliderMax: 5, sliderStep: 0.1 },
      { expr: 'c=0', colorIdx: 3, sliderMin: -3.14, sliderMax: 3.14, sliderStep: 0.01 },
    ],
  },
  {
    id: 'calculus-area',
    title: 'تابع، مشتق و مساحت',
    desc: 'f(x)، مشتق f′(x) و انتگرال معین',
    settings: { piGrid: false, gridMode: 'cartesian' },
    bounds: { xMin: -4.5, xMax: 4.5, yMin: -3.5, yMax: 5.5 },
    items: [
      { expr: 'f(x)=0.5x^{3}-1.5x+1', colorIdx: 0 },
      { expr: "f'(x)", colorIdx: 1, lineStyle: 'dashed' },
      { expr: '\\int_{-1}^{1.5} f(x)\\,dx', colorIdx: 5 },
    ],
  },
  {
    id: 'implicit-heart',
    title: 'منحنی ضمنی قلب و دایره',
    desc: 'معادلات F(x,y)=0 با Marching Squares',
    settings: { piGrid: false, gridMode: 'cartesian' },
    bounds: { xMin: -3.2, xMax: 3.2, yMin: -2.6, yMax: 2.8 },
    items: [
      { expr: '(x^{2}+y^{2}-1)^{3}=x^{2}y^{3}', colorIdx: 2 },
      { expr: 'x^{2}+y^{2}=4', colorIdx: 1, lineStyle: 'dashed' },
    ],
  },
  {
    id: 'polar-rose',
    title: 'رز قطبی',
    desc: 'r = 3·cos(kθ) روی شبکه قطبی',
    settings: { gridMode: 'polar', piGrid: false },
    bounds: { xMin: -4.5, xMax: 4.5, yMin: -4, yMax: 4 },
    items: [
      { expr: 'r=3\\cos\\left(k\\theta\\right)', colorIdx: 6, domainMin: '0', domainMax: '2pi' },
      { expr: 'k=4', colorIdx: 0, sliderMin: 1, sliderMax: 8, sliderStep: 1 },
    ],
  },
  {
    id: 'inequalities',
    title: 'دستگاه نامعادلات',
    desc: 'ناحیه‌های سایه‌دار خط‌چین و پیوسته',
    settings: { gridMode: 'cartesian', piGrid: false },
    bounds: { xMin: -5, xMax: 5, yMin: -4, yMax: 5 },
    items: [
      { expr: 'y\\le -x^{2}+4', colorIdx: 0 },
      { expr: 'y>0.5x-1', colorIdx: 1 },
      { expr: 'x^{2}+y^{2}<9', colorIdx: 3 },
    ],
  },
  {
    id: 'lissajous',
    title: 'منحنی پارامتری لیساژو',
    desc: '(sin(3t), sin(4t)) با t ∈ [0, 2π]',
    settings: { gridMode: 'cartesian', piGrid: false },
    bounds: { xMin: -2, xMax: 2, yMin: -1.8, yMax: 1.8 },
    items: [
      { expr: '(\\sin(3t),\\sin(4t))', colorIdx: 5, domainMin: '0', domainMax: '2pi' },
      { expr: '(\\cos(t),\\sin(t))', colorIdx: 4, lineStyle: 'dotted', domainMin: '0', domainMax: '2pi' },
    ],
  },
  {
    id: 'floor-abs',
    title: 'جزء صحیح و قدرمطلق تو در تو',
    desc: 'تشخیص پرش پله‌ای و | |x| − 1 |',
    settings: { gridMode: 'cartesian', piGrid: false },
    bounds: { xMin: -5, xMax: 5, yMin: -3.5, yMax: 5 },
    items: [
      { expr: '\\lfloor x\\rfloor', colorIdx: 0 },
      { expr: '||x|-1|', colorIdx: 2 },
      { expr: '\\tan(x)', colorIdx: 1, lineStyle: 'solid' },
    ],
  },
];

let uidCounter = 1;
function nextId() {
  return `eq_${Date.now().toString(36)}_${(uidCounter++).toString(36)}`;
}

function createExpression(overrides = {}) {
  const colorIdx = overrides.colorIdx ?? 0;
  return {
    id: overrides.id || nextId(),
    expr: overrides.expr ?? '',
    visible: overrides.visible ?? true,
    colorIdx,
    lineStyle: overrides.lineStyle || 'solid', // 'solid' | 'dashed' | 'dotted'
    lineWidth: overrides.lineWidth ?? 2.5,
    showLabel: overrides.showLabel ?? true,
    sliderValue: overrides.sliderValue,
    sliderMin: overrides.sliderMin ?? -10,
    sliderMax: overrides.sliderMax ?? 10,
    sliderStep: overrides.sliderStep ?? 0.1,
    sliderPlaying: false,
    sliderDir: 1,
    sliderSpeed: overrides.sliderSpeed ?? 1,
    domainMin: overrides.domainMin ?? '0',
    domainMax: overrides.domainMax ?? '2pi',
    showTable: overrides.showTable ?? false,
    tableXs: Array.isArray(overrides.tableXs) ? [...overrides.tableXs] : [-2, -1, 0, 1, 2],
  };
}

function getColor(colorIdx, isDark) {
  const pal = isDark ? PALETTES.dark : PALETTES.light;
  return pal[((colorIdx % pal.length) + pal.length) % pal.length];
}

function serializeState(state) {
  return {
    version: 2,
    settings: { ...state.settings },
    equations: state.equations.map((eq) => ({
      expr: eq.expr,
      visible: eq.visible,
      colorIdx: eq.colorIdx,
      lineStyle: eq.lineStyle,
      lineWidth: eq.lineWidth,
      showLabel: eq.showLabel,
      sliderValue: eq.sliderValue,
      sliderMin: eq.sliderMin,
      sliderMax: eq.sliderMax,
      sliderStep: eq.sliderStep,
      domainMin: eq.domainMin,
      domainMax: eq.domainMax,
      showTable: eq.showTable,
      tableXs: eq.tableXs,
    })),
  };
}

class GraphStore {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.equations = [createExpression({ colorIdx: 0 })];
    this.activeExprId = this.equations[0].id;
    this.undoStack = [];
    this.redoStack = [];
    this.lastPushTime = 0;
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.settings && typeof parsed.settings === 'object') {
        this.settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
      }
      if (Array.isArray(parsed.equations) && parsed.equations.length) {
        this.equations = parsed.equations.slice(0, 24).map((e, i) =>
          createExpression({ ...e, colorIdx: e.colorIdx ?? i })
        );
        this.activeExprId = this.equations[0].id;
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeState(this)));
    } catch {
      // Ignore quota/sandbox failures
    }
  }

  snapshot() {
    return JSON.stringify(serializeState(this));
  }

  restore(json) {
    try {
      const parsed = JSON.parse(json);
      this.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
      this.equations = (parsed.equations || []).map((e, i) =>
        createExpression({ ...e, colorIdx: e.colorIdx ?? i })
      );
      if (!this.equations.length) this.equations = [createExpression({ colorIdx: 0 })];
      this.activeExprId = this.equations[0].id;
      this.save();
    } catch {
      // ignore
    }
  }

  pushHistory(force = false) {
    const now = Date.now();
    const snap = this.snapshot();
    if (!force && now - this.lastPushTime < 450 && this.undoStack.length) {
      return;
    }
    if (this.undoStack[this.undoStack.length - 1] === snap) return;
    this.undoStack.push(snap);
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
    this.lastPushTime = now;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    const prev = this.undoStack.pop();
    this.restore(prev);
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    const next = this.redoStack.pop();
    this.restore(next);
    return true;
  }

  nextColorIdx() {
    const used = new Set(this.equations.map((e) => e.colorIdx % PALETTES.light.length));
    for (let i = 0; i < PALETTES.light.length; i++) {
      if (!used.has(i)) return i;
    }
    return this.equations.length % PALETTES.light.length;
  }

  addEquation(overrides = {}) {
    this.pushHistory(true);
    const eq = createExpression({
      colorIdx: overrides.colorIdx ?? this.nextColorIdx(),
      ...overrides,
    });
    this.equations.push(eq);
    this.activeExprId = eq.id;
    this.save();
    return eq;
  }

  removeEquation(id) {
    this.pushHistory(true);
    if (this.equations.length <= 1) {
      this.equations[0] = createExpression({ colorIdx: 0 });
      this.activeExprId = this.equations[0].id;
    } else {
      const idx = this.equations.findIndex((e) => e.id === id);
      if (idx !== -1) this.equations.splice(idx, 1);
      if (this.activeExprId === id) {
        this.activeExprId = this.equations[Math.min(idx, this.equations.length - 1)].id;
      }
    }
    this.save();
  }

  duplicateEquation(id) {
    const src = this.equations.find((e) => e.id === id);
    if (!src || this.equations.length >= 24) return null;
    this.pushHistory(true);
    const idx = this.equations.indexOf(src);
    const copy = createExpression({
      ...src,
      id: nextId(),
      colorIdx: this.nextColorIdx(),
      sliderPlaying: false,
    });
    this.equations.splice(idx + 1, 0, copy);
    this.activeExprId = copy.id;
    this.save();
    return copy;
  }

  moveEquation(fromId, toId) {
    if (fromId === toId) return;
    const fromIdx = this.equations.findIndex((e) => e.id === fromId);
    const toIdx = this.equations.findIndex((e) => e.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    this.pushHistory(true);
    const [moved] = this.equations.splice(fromIdx, 1);
    this.equations.splice(toIdx, 0, moved);
    this.save();
  }

  clearAll() {
    this.pushHistory(true);
    this.equations = [createExpression({ colorIdx: 0 })];
    this.activeExprId = this.equations[0].id;
    this.save();
  }

  loadExample(example) {
    this.pushHistory(true);
    this.settings = { ...this.settings, ...(example.settings || {}) };
    this.equations = example.items.map((item, i) =>
      createExpression({ colorIdx: i, ...item })
    );
    this.activeExprId = this.equations[0]?.id || null;
    this.save();
  }
}

return { nextId, createExpression, getColor, STORAGE_KEY, PALETTES, DEFAULT_SETTINGS, EXAMPLES, GraphStore };
})();

export const { initGraphCalcUI } = (() => {
/**
 * GraphCalc v2 UI Controller.
 * Connects math-core, analysis, viewport, renderer, and store to the DOM.
 */

const { compileExpression,
  buildEvaluationContext,
  makeEvalHelpers,
  formatNumber,
  isAssignableParamName, } = __mods["math-core.js"];
const { findCurvePOIs, findIntersections } = __mods["analysis.js"];
const { Viewport } = __mods["viewport.js"];
const { drawScene, findNearestCurvePoint, exportCanvasPng } = __mods["renderer.js"];
const { GraphStore, PALETTES, EXAMPLES, getColor } = __mods["store.js"];
const ICONS = {
  curve: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 16c4-9 6-9 9 0s5 9 9 0"/></svg>',
  implicit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="12" cy="12" r="7"/></svg>',
  ineq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 18 20 6"/><path d="M4 18h16V6" fill="currentColor" opacity="0.35" stroke="none"/></svg>',
  point: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="4.5"/></svg>',
  slider: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 12h16"/><circle cx="14" cy="12" r="3" fill="currentColor"/></svg>',
  fn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M14 5c-2.5 0-3 2-3.5 7S9 19 6.5 19M8 10h7"/></svg>',
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9h12M6 15h12"/></svg>',
  hidden: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 4l16 16"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  table: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M12 9v11M3 14.5h18"/></svg>',
};

const KIND_LABELS = {
  explicit: 'تابع صریح',
  'explicit-y': 'تابع بر حسب y',
  implicit: 'معادله ضمنی',
  'inequality-y': 'نامعادله',
  'inequality-x': 'نامعادله',
  'inequality-implicit': 'نامعادله ضمنی',
  polar: 'منحنی قطبی',
  parametric: 'منحنی پارامتری',
  point: 'نقطه',
  'function-def': 'تعریف تابع',
  'param-def': 'پارامتر',
  value: 'محاسبه',
};

const QUICK_KEYS = [
  { label: '<i>x</i>', tex: 'x', plain: 'x' },
  { label: '<i>y</i>', tex: 'y', plain: 'y' },
  { label: '<i>x</i><sup>2</sup>', tex: '^{2}', plain: '^2' },
  { label: '<i>x</i><sup><i>n</i></sup>', tex: '^{#?}', plain: '^' },
  { label: 'a/b', tex: '\\frac{#@}{#?}', plain: '/' },
  { label: '√', tex: '\\sqrt{#?}', plain: 'sqrt(' },
  { label: '|<i>x</i>|', tex: '\\left|#?\\right|', plain: '|' },
  { label: '⌊<i>x</i>⌋', tex: '\\lfloor #?\\rfloor', plain: 'floor(' },
  { label: 'sin', tex: '\\sin\\left(#?\\right)', plain: 'sin(' },
  { label: 'cos', tex: '\\cos\\left(#?\\right)', plain: 'cos(' },
  { label: 'tan', tex: '\\tan\\left(#?\\right)', plain: 'tan(' },
  { label: 'ln', tex: '\\ln\\left(#?\\right)', plain: 'ln(' },
  { label: 'π', tex: '\\pi', plain: 'pi' },
  { label: 'θ', tex: '\\theta', plain: 'theta' },
  { label: '=', tex: '=', plain: '=' },
  { label: '≤', tex: '\\le', plain: '<=' },
  { label: '≥', tex: '\\ge', plain: '>=' },
  { label: '( )', tex: '\\left(#?\\right)', plain: '(' },
];

const KEYPAD_TABS = {
  basic: [
    { label: '<i>x</i>', tex: 'x', plain: 'x' },
    { label: '<i>y</i>', tex: 'y', plain: 'y' },
    { label: '<i>a</i><sup>2</sup>', tex: '^{2}', plain: '^2' },
    { label: '<i>a</i><sup><i>b</i></sup>', tex: '^{#?}', plain: '^' },
    { label: 'a/b', tex: '\\frac{#@}{#?}', plain: '/' },
    { label: '⌫', cmd: 'backspace', cls: 'op' },

    { label: '7', tex: '7', plain: '7' },
    { label: '8', tex: '8', plain: '8' },
    { label: '9', tex: '9', plain: '9' },
    { label: '÷', tex: '\\frac{#@}{#?}', plain: '/', cls: 'op' },
    { label: '√', tex: '\\sqrt{#?}', plain: 'sqrt(' },
    { label: 'ⁿ√', tex: '\\sqrt[#?]{#?}', plain: 'nthroot(' },

    { label: '4', tex: '4', plain: '4' },
    { label: '5', tex: '5', plain: '5' },
    { label: '6', tex: '6', plain: '6' },
    { label: '×', tex: '\\cdot ', plain: '*', cls: 'op' },
    { label: '|<i>x</i>|', tex: '\\left|#?\\right|', plain: '|' },
    { label: '⌊<i>x</i>⌋', tex: '\\lfloor #?\\rfloor', plain: 'floor(' },

    { label: '1', tex: '1', plain: '1' },
    { label: '2', tex: '2', plain: '2' },
    { label: '3', tex: '3', plain: '3' },
    { label: '−', tex: '-', plain: '-', cls: 'op' },
    { label: '<', tex: '<', plain: '<' },
    { label: '≤', tex: '\\le ', plain: '<=' },

    { label: '0', tex: '0', plain: '0' },
    { label: '.', tex: '.', plain: '.' },
    { label: '=', tex: '=', plain: '=' },
    { label: '+', tex: '+', plain: '+', cls: 'op' },
    { label: '>', tex: '>', plain: '>' },
    { label: '≥', tex: '\\ge ', plain: '>=' },

    { label: '( )', tex: '\\left(#?\\right)', plain: '(' },
    { label: ',', tex: ',', plain: ',' },
    { label: 'π', tex: '\\pi ', plain: 'pi' },
    { label: '←', cmd: 'left', cls: 'op' },
    { label: '→', cmd: 'right', cls: 'op' },
    { label: '↵', cmd: 'newline', cls: 'accent' },
  ],
  funcs: [
    { label: 'sin', tex: '\\sin\\left(#?\\right)', plain: 'sin(' },
    { label: 'cos', tex: '\\cos\\left(#?\\right)', plain: 'cos(' },
    { label: 'tan', tex: '\\tan\\left(#?\\right)', plain: 'tan(' },
    { label: 'cot', tex: '\\cot\\left(#?\\right)', plain: 'cot(' },
    { label: 'sec', tex: '\\sec\\left(#?\\right)', plain: 'sec(' },
    { label: 'csc', tex: '\\csc\\left(#?\\right)', plain: 'csc(' },

    { label: 'sin⁻¹', tex: '\\arcsin\\left(#?\\right)', plain: 'asin(' },
    { label: 'cos⁻¹', tex: '\\arccos\\left(#?\\right)', plain: 'acos(' },
    { label: 'tan⁻¹', tex: '\\arctan\\left(#?\\right)', plain: 'atan(' },
    { label: 'sinh', tex: '\\sinh\\left(#?\\right)', plain: 'sinh(' },
    { label: 'cosh', tex: '\\cosh\\left(#?\\right)', plain: 'cosh(' },
    { label: 'tanh', tex: '\\tanh\\left(#?\\right)', plain: 'tanh(' },

    { label: 'ln', tex: '\\ln\\left(#?\\right)', plain: 'ln(' },
    { label: 'log', tex: '\\log\\left(#?\\right)', plain: 'log(' },
    { label: 'log<sub>b</sub>', tex: '\\log_{#?}\\left(#?\\right)', plain: 'log(x, 2)' },
    { label: '<i>e</i><sup><i>x</i></sup>', tex: 'e^{#?}', plain: 'exp(' },
    { label: '∛', tex: '\\sqrt[3]{#?}', plain: 'cbrt(' },
    { label: '⌈<i>x</i>⌉', tex: '\\lceil #?\\rceil', plain: 'ceil(' },

    { label: 'round', tex: '\\operatorname{round}\\left(#?\\right)', plain: 'round(' },
    { label: 'sgn', tex: '\\operatorname{sgn}\\left(#?\\right)', plain: 'sgn(' },
    { label: 'mod', tex: '\\operatorname{mod}\\left(#?,#?\\right)', plain: 'mod(' },
    { label: 'min', tex: '\\operatorname{min}\\left(#?,#?\\right)', plain: 'min(' },
    { label: 'max', tex: '\\operatorname{max}\\left(#?,#?\\right)', plain: 'max(' },
    { label: 'gcd', tex: '\\operatorname{gcd}\\left(#?,#?\\right)', plain: 'gcd(' },

    { label: 'nCr', tex: '\\operatorname{nCr}\\left(#?,#?\\right)', plain: 'nCr(' },
    { label: 'nPr', tex: '\\operatorname{nPr}\\left(#?,#?\\right)', plain: 'nPr(' },
    { label: '⌫', cmd: 'backspace', cls: 'op' },
    { label: '←', cmd: 'left', cls: 'op' },
    { label: '→', cmd: 'right', cls: 'op' },
    { label: '↵', cmd: 'newline', cls: 'accent' },
  ],
  calc: [
    { label: 'd/dx', tex: '\\frac{d}{dx}\\left(#?\\right)', plain: 'deriv(' },
    { label: "<i>f</i>′(<i>x</i>)", tex: "f'(x)", plain: "f'(x)" },
    { label: '∫', tex: '\\int_{#?}^{#?} #?\\,dx', plain: 'int(' },
    { label: 'Σ', tex: '\\sum_{n=#?}^{#?} #?', plain: '\\sum_{n=1}^{5} ' },
    { label: 'Π', tex: '\\prod_{n=#?}^{#?} #?', plain: '\\prod_{n=1}^{5} ' },
    { label: '<i>n</i>!', tex: '!', plain: '!' },

    { label: '<i>t</i>', tex: 't', plain: 't' },
    { label: 'θ', tex: '\\theta ', plain: 'theta' },
    { label: '<i>r</i>=', tex: 'r=', plain: 'r=' },
    { label: '(<i>t</i>,<i>t</i>)', tex: '\\left(#?,#?\\right)', plain: '(cos(t), sin(t))' },
    { label: '<i>e</i>', tex: 'e', plain: 'e' },
    { label: 'τ', tex: '\\tau ', plain: 'tau' },

    { label: 'φ', tex: '\\phi ', plain: 'phi' },
    { label: '∞', tex: '\\infty ', plain: 'infty' },
    { label: '{دامنه}', tex: '\\left\\{#?\\right\\}', plain: '{x>0}' },
    { label: '{شرطی}', tex: '\\left\\{#?:#?,#?\\right\\}', plain: '{x<0: -x, x}' },
    { label: ':', tex: ':', plain: ':' },
    { label: '≠', tex: '\\ne ', plain: '!=' },

    { label: '⌫', cmd: 'backspace', cls: 'op' },
    { label: '←', cmd: 'left', cls: 'op' },
    { label: '→', cmd: 'right', cls: 'op' },
    { label: '↵', cmd: 'newline', cls: 'accent' },
  ],
  abc: [
    'a', 'b', 'c', 'd', 'f', 'g',
    'h', 'k', 'm', 'n', 'p', 'q',
    's', 't', 'u', 'v', 'w', 'z',
    { label: '<i>x</i>', tex: 'x', plain: 'x' },
    { label: '<i>y</i>', tex: 'y', plain: 'y' },
    { label: '<i>a</i><sub>1</sub>', tex: '_{#?}', plain: '_' },
    { label: ',', tex: ',', plain: ',' },
    { label: '⌫', cmd: 'backspace', cls: 'op' },
    { label: '↵', cmd: 'newline', cls: 'accent' },
  ].map((k) => (typeof k === 'string' ? { label: `<i>${k}</i>`, tex: k, plain: k } : k)),
};

function iconForKind(kind, visible) {
  if (!visible) return ICONS.hidden;
  switch (kind) {
    case 'implicit': return ICONS.implicit;
    case 'inequality-y':
    case 'inequality-x':
    case 'inequality-implicit': return ICONS.ineq;
    case 'point': return ICONS.point;
    case 'param-def': return ICONS.slider;
    case 'function-def': return ICONS.fn;
    case 'value': return ICONS.calc;
    default: return ICONS.curve;
  }
}

function initGraphCalcUI() {
  const coverSheet = document.getElementById('cover-sheet');
  const canvas = document.getElementById('gc-canvas');
  const wrap = document.getElementById('gc-canvas-wrap');
  const exprListEl = document.getElementById('gc-expr-list');
  const exprCountEl = document.getElementById('gc-expr-count');
  const quickStripEl = document.getElementById('gc-quick-strip');
  const keypadDrawerEl = document.getElementById('gc-keypad-drawer');
  const keypadGridEl = document.getElementById('gc-kp-grid');
  const ctx = canvas.getContext('2d');
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  const settingsPop = document.getElementById('gc-settings-popover');
  const examplesPop = document.getElementById('gc-examples-popover');
  const stylePop = document.getElementById('gc-style-popover');

  const btnUndo = document.getElementById('gc-undo');
  const btnRedo = document.getElementById('gc-redo');
  const btnAngle = document.getElementById('gc-angle-toggle');
  const btnExamples = document.getElementById('gc-examples-btn');
  const btnKeypad = document.getElementById('gc-keypad-toggle');
  const btnCollapse = document.getElementById('gc-panel-collapse');
  const btnRestore = document.getElementById('gc-rail-restore');
  const btnZoomIn = document.getElementById('gc-zoom-in');
  const btnZoomOut = document.getElementById('gc-zoom-out');
  const btnReset = document.getElementById('gc-reset');
  const btnTrace = document.getElementById('gc-trace-toggle');
  const btnSettings = document.getElementById('gc-settings-btn');
  const btnExport = document.getElementById('gc-export-png');
  const btnClearAll = document.getElementById('gc-clear-all');
  const btnClearPanel = document.getElementById('gc-clear-panel');
  const statusAngleChip = document.getElementById('gc-status-angle');
  const statusTraceChip = document.getElementById('gc-status-trace');

  const store = new GraphStore();
  const viewport = new Viewport({ lockAspect: store.settings.lockAspect });
  let compiledMap = new Map();
  let evalContext = { params: {}, fns: {}, deg: false };
  let renderItems = [];
  let cachedPOIs = [];
  let poisDirty = true;

  let activeField = null;
  let activeKeypadTab = 'basic';
  let keypadOpen = false;
  let traceMode = false;
  let activeTrace = null;
  let hoveredPoi = null;
  let pinnedPoi = null;
  let hoveredExprId = null;
  let styleTargetId = null;
  let isInteractive = false;
  let settleTimer = null;
  let drawRaf = null;
  let sliderRaf = null;
  let lastSliderTick = 0;
  let parentViewportState = null;
  let hasInitializedBounds = false;

  // ---------- Theme ----------
  function isDarkMode() {
    if (store.settings.theme === 'dark') return true;
    if (store.settings.theme === 'light') return false;
    return darkQuery.matches;
  }

  function applyTheme() {
    const t = store.settings.theme;
    if (t === 'light' || t === 'dark') {
      document.documentElement.setAttribute('data-gc-theme', t);
    } else {
      document.documentElement.removeAttribute('data-gc-theme');
    }
  }

  // ---------- Compilation & Analysis ----------
  function evalBoundExpr(raw, fallback) {
    const c = compileExpression(raw);
    if (!c.valid || c.kind === 'empty') return fallback;
    const h = makeEvalHelpers(c, evalContext);
    const v = c.kind === 'value' ? h.value() : h.atX(0);
    return Number.isFinite(v) ? v : fallback;
  }

  function recompileAll() {
    compiledMap.clear();
    const withCompiled = store.equations.map((eq) => {
      const compiled = compileExpression(eq.expr);
      compiledMap.set(eq.id, compiled);
      return { ...eq, compiled };
    });

    const sliderValues = {};
    for (const eq of withCompiled) {
      if (eq.compiled.kind === 'param-def' && Number.isFinite(eq.sliderValue)) {
        sliderValues[eq.compiled.defName] = eq.sliderValue;
      }
    }

    evalContext = buildEvaluationContext(withCompiled, sliderValues, store.settings.angleMode);
    const dark = isDarkMode();

    renderItems = withCompiled.map((eq) => {
      const helper = makeEvalHelpers(eq.compiled, evalContext);
      const color = getColor(eq.colorIdx, dark);
      const integralMeta = helper.integralMeta();
      const domainRange =
        eq.compiled.kind === 'polar' || eq.compiled.kind === 'parametric'
          ? {
              min: evalBoundExpr(eq.domainMin, 0),
              max: evalBoundExpr(eq.domainMax, Math.PI * 2),
            }
          : null;
      return {
        ...eq,
        rawExpr: eq.expr,
        color,
        helper,
        integralMeta,
        domainRange,
      };
    });

    poisDirty = true;
    updateUndoRedoButtons();
  }

  function computePOIs() {
    if (!store.settings.showPOIs) {
      cachedPOIs = [];
      poisDirty = false;
      return;
    }
    const bounds = viewport.bounds;
    const pois = [];
    const explicitCurves = [];

    for (const item of renderItems) {
      if (!item.visible || !item.compiled?.valid) continue;
      const k = item.compiled.kind;
      if ((k === 'explicit' && !item.integralMeta) || (k === 'function-def' && item.compiled.plottable)) {
        const list = findCurvePOIs(item.helper.atX, bounds, item.id, item.color, 200);
        pois.push(...list);
        explicitCurves.push({ id: item.id, color: item.color, evalAtX: item.helper.atX });
      }
    }

    if (explicitCurves.length >= 2) {
      pois.push(...findIntersections(explicitCurves, bounds, 160));
    }

    cachedPOIs = pois;
    poisDirty = false;
  }

  // ---------- Canvas Draw Scheduler ----------
  function requestDraw(interactive = false) {
    if (interactive) {
      isInteractive = true;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        isInteractive = false;
        poisDirty = true;
        requestDraw(false);
      }, 150);
    }
    if (drawRaf !== null) return;
    drawRaf = requestAnimationFrame(() => {
      drawRaf = null;
      renderCanvas();
    });
  }

  function renderCanvas() {
    const rect = wrap.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (!w || !h) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    viewport.resize(w, h);
    if (!hasInitializedBounds) {
      viewport.reset();
      hasInitializedBounds = true;
    }

    if (!isInteractive && poisDirty) computePOIs();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScene(ctx, viewport, store, renderItems, {
      isDark: isDarkMode(),
      interactive: isInteractive,
      activeExprId: store.activeExprId,
      hoveredExprId,
      pois: store.settings.showPOIs && !isInteractive ? cachedPOIs : [],
      hoveredPoi,
      pinnedPoi,
      trace: activeTrace,
      showTangent: store.settings.showTangent,
    });
    ctx.restore();
  }

  // ---------- MathLive Glue ----------
  function isMathLiveReady() {
    return Boolean(window.customElements && window.customElements.get('math-field'));
  }

  function configureMathLive() {
    const MF = window.MathfieldElement || (window.customElements && window.customElements.get('math-field'));
    if (MF) {
      MF.fontsDirectory = 'https://cdn.jsdelivr.net/npm/mathlive/fonts';
      MF.soundsDirectory = null;
    }
  }

  function enableNativeKeyboard(mf) {
    if (!mf || !mf.shadowRoot) return;
    const sink = mf.shadowRoot.querySelector('[part="keyboard-sink"], [contenteditable], textarea, input');
    if (sink) {
      sink.setAttribute('inputmode', 'text');
      try { sink.inputMode = 'text'; } catch {}
      sink.removeAttribute('readonly');
    }
  }

  // ---------- Viewport & iOS Keyboard Sync ----------
  function syncCoverViewport() {
    if (coverSheet.hidden) return;
    const vv = window.visualViewport;
    const src = parentViewportState || (vv ? {
      height: Math.round(vv.height),
      kbOpen: vv.height < window.innerHeight - 80,
    } : null);

    if (src && src.kbOpen) {
      coverSheet.classList.add('kb-open');
      coverSheet.style.setProperty('top', '0px', 'important');
      coverSheet.style.setProperty('bottom', 'auto', 'important');
      coverSheet.style.setProperty('height', src.height + 'px', 'important');
      if (activeField) {
        const row = activeField.closest('.gc-row');
        if (row) row.scrollIntoView({ block: 'nearest' });
      }
    } else {
      coverSheet.classList.remove('kb-open');
      coverSheet.style.removeProperty('top');
      coverSheet.style.removeProperty('bottom');
      coverSheet.style.removeProperty('height');
    }
    if (window.scrollY > 0) window.scrollTo(0, 0);
    requestDraw(false);
  }

  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'ENGINE_VIEWPORT') {
      parentViewportState = {
        height: e.data.height,
        kbOpen: Boolean(e.data.kbOpen),
      };
      syncCoverViewport();
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncCoverViewport);
    window.visualViewport.addEventListener('scroll', syncCoverViewport);
  }

  // ---------- Slider Animation Loop ----------
  function anySliderPlaying() {
    return store.equations.some((e) => e.sliderPlaying);
  }

  function stepSliders(now) {
    if (!anySliderPlaying()) {
      sliderRaf = null;
      return;
    }
    const dt = lastSliderTick ? Math.min(0.08, (now - lastSliderTick) / 1000) : 0.016;
    lastSliderTick = now;
    let changed = false;

    for (const eq of store.equations) {
      if (!eq.sliderPlaying) continue;
      const c = compiledMap.get(eq.id);
      if (!c || c.kind !== 'param-def') {
        eq.sliderPlaying = false;
        continue;
      }
      const lo = Number(eq.sliderMin);
      const hi = Number(eq.sliderMax);
      if (!(hi > lo)) continue;
      const speed = (hi - lo) * 0.24 * (eq.sliderSpeed || 1);
      const cur = Number.isFinite(eq.sliderValue)
        ? eq.sliderValue
        : (evalContext.params[c.defName] ?? (lo + hi) * 0.5);
      let next = cur + eq.sliderDir * speed * dt;
      if (next >= hi) {
        next = hi;
        eq.sliderDir = -1;
      } else if (next <= lo) {
        next = lo;
        eq.sliderDir = 1;
      }
      eq.sliderValue = Number(next.toFixed(4));
      changed = true;

      // Fast DOM sync without rebuilding whole list
      const row = exprListEl.querySelector(`[data-eq-id="${eq.id}"]`);
      if (row) {
        const range = row.querySelector('.gc-range-input');
        const valSpan = row.querySelector('.gc-slider-val');
        if (range) range.value = String(eq.sliderValue);
        if (valSpan) valSpan.textContent = formatNumber(eq.sliderValue, 2);
      }
    }

    if (changed) {
      recompileAll();
      refreshEvalBadgesAndTables();
      requestDraw(true);
    }
    sliderRaf = requestAnimationFrame(stepSliders);
  }

  function ensureSliderLoop() {
    if (anySliderPlaying() && sliderRaf === null) {
      lastSliderTick = 0;
      sliderRaf = requestAnimationFrame(stepSliders);
    }
  }

  // ---------- Dynamic UI Sync ----------
  function updateUndoRedoButtons() {
    if (btnUndo) btnUndo.disabled = !store.canUndo();
    if (btnRedo) btnRedo.disabled = !store.canRedo();
  }

  function updateStatusChrome() {
    const modeLabel = store.settings.angleMode === 'deg' ? 'DEG' : 'RAD';
    if (btnAngle) btnAngle.textContent = modeLabel;
    if (statusAngleChip) statusAngleChip.textContent = modeLabel;
    if (statusTraceChip) statusTraceChip.hidden = !traceMode;
    wrap.classList.toggle('trace-mode', traceMode);
    if (btnTrace) btnTrace.classList.toggle('active', traceMode);
    if (exprCountEl) {
      const filled = store.equations.filter((e) => e.expr.trim()).length;
      exprCountEl.textContent = String(filled || store.equations.length);
    }
  }

  function getMissingParamsFor(eq) {
    const c = compiledMap.get(eq.id);
    if (!c || !c.valid || !c.freeParams?.length) return [];
    const defined = new Set();
    for (const item of store.equations) {
      const ic = compiledMap.get(item.id);
      if (ic?.kind === 'param-def') defined.add(ic.defName);
    }
    return c.freeParams.filter((p) => isAssignableParamName(p) && !defined.has(p));
  }

  function refreshEvalBadgesAndTables() {
    for (const item of renderItems) {
      const row = exprListEl.querySelector(`[data-eq-id="${item.id}"]`);
      if (!row) continue;
      const evalBadge = row.querySelector('.gc-eval-badge');
      if (evalBadge) {
        if (item.compiled?.kind === 'value') {
          const val = item.helper.value();
          evalBadge.textContent = `= ${formatNumber(val, 6)}`;
          evalBadge.hidden = false;
        } else if (item.compiled?.kind === 'param-def') {
          const val = evalContext.params[item.compiled.defName];
          evalBadge.textContent = `= ${formatNumber(val, 4)}`;
          evalBadge.hidden = !Number.isFinite(val);
        } else if (item.compiled?.kind === 'explicit' && item.integralMeta) {
          const val = item.helper.value();
          evalBadge.textContent = `= ${formatNumber(val, 5)}`;
          evalBadge.hidden = false;
        } else {
          evalBadge.hidden = true;
        }
      }
      if (item.showTable && (item.compiled?.kind === 'explicit' || item.compiled?.kind === 'function-def')) {
        row.querySelectorAll('[data-table-y-idx]').forEach((cell) => {
          const idx = Number(cell.dataset.tableYIdx);
          const x = item.tableXs[idx];
          const y = Number.isFinite(x) ? item.helper.atX(x) : NaN;
          cell.textContent = formatNumber(y, 4);
        });
      }
    }
  }

  // ---------- Expression List Rendering ----------
  function createFieldElement(eq, row) {
    const onInput = (newValue) => {
      if (eq.expr === newValue) return;
      store.pushHistory(false);
      eq.expr = newValue;
      // If user edits a literal param equation directly, release stale sliderValue override
      const nextCompiled = compileExpression(newValue);
      if (nextCompiled.kind === 'param-def' && nextCompiled.isLiteralParam) {
        eq.sliderValue = undefined;
      }
      const prevKind = compiledMap.get(eq.id)?.kind;
      const prevMissing = getMissingParamsFor(eq).join(',');
      store.save();
      recompileAll();
      const nextItem = renderItems.find((x) => x.id === eq.id);
      const nextKind = nextItem?.compiled?.kind;
      const nextMissing = getMissingParamsFor(eq).join(',');

      row.classList.toggle('invalid', !nextItem?.compiled?.valid);
      activeTrace = null;
      pinnedPoi = null;

      // Update kind tag, swatch icon, error msg live
      const errEl = row.querySelector('.gc-err-msg');
      if (errEl) {
        if (!nextItem?.compiled?.valid) {
          errEl.textContent = nextItem.compiled.error || 'فرمول نامعتبر';
          errEl.hidden = false;
        } else {
          errEl.hidden = true;
        }
      }
      const kindEl = row.querySelector('.gc-kind-tag');
      if (kindEl) kindEl.textContent = KIND_LABELS[nextKind] || '';
      const swatch = row.querySelector('.gc-swatch-btn');
      if (swatch) swatch.innerHTML = iconForKind(nextKind, eq.visible);

      refreshEvalBadgesAndTables();
      updateStatusChrome();

      // Re-render only row sub-panel if structural kind or suggested sliders changed
      if (prevKind !== nextKind || prevMissing !== nextMissing) {
        rebuildRowSub(row, nextItem);
      }
      requestDraw(false);
    };

    const onFocus = (el) => {
      activeField = el;
      store.activeExprId = eq.id;
      exprListEl.querySelectorAll('.gc-row.active').forEach((r) => r.classList.remove('active'));
      row.classList.add('active');
      requestDraw(false);
      setTimeout(syncCoverViewport, 60);
    };

    if (isMathLiveReady()) {
      configureMathLive();
      const mf = document.createElement('math-field');
      mf.className = 'gc-mathfield';
      mf.mathVirtualKeyboardPolicy = 'manual';
      mf.smartFence = true;
      mf.smartSuperscript = true;
      mf.value = eq.expr;
      mf.setAttribute('placeholder', 'y=x^2, \\sin(x), x^2+y^2=9');
      setTimeout(() => enableNativeKeyboard(mf), 0);

      mf.addEventListener('focusin', () => {
        enableNativeKeyboard(mf);
        onFocus(mf);
      });
      mf.addEventListener('focusout', () => setTimeout(syncCoverViewport, 80));
      mf.addEventListener('input', () => onInput(mf.value));
      mf.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          addNewEquationAndFocus();
        }
      });
      return mf;
    }

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'gc-input';
    inp.value = eq.expr;
    inp.placeholder = 'y=x^2, sin(x), x^2+y^2=9 ...';
    inp.autocomplete = 'off';
    inp.autocapitalize = 'off';
    inp.spellcheck = false;
    inp.addEventListener('focus', () => onFocus(inp));
    inp.addEventListener('blur', () => setTimeout(syncCoverViewport, 80));
    inp.addEventListener('input', () => onInput(inp.value));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewEquationAndFocus();
      }
    });
    return inp;
  }

  function rebuildRowSub(row, item) {
    const existing = row.querySelector('.gc-row-sub');
    if (existing) existing.remove();
    if (!item) return;

    const eq = store.equations.find((e) => e.id === item.id);
    if (!eq) return;

    const c = item.compiled;
    const missingParams = getMissingParamsFor(eq);
    const hasSlider = c?.kind === 'param-def' && c.isLiteralParam;
    const hasDomain = c?.kind === 'polar' || c?.kind === 'parametric';
    const hasTable = eq.showTable && (c?.kind === 'explicit' || c?.kind === 'function-def');

    if (!missingParams.length && !hasSlider && !hasDomain && !hasTable) return;

    const sub = document.createElement('div');
    sub.className = 'gc-row-sub';

    // 1. Add-slider suggestions
    if (missingParams.length) {
      const box = document.createElement('div');
      box.className = 'gc-param-suggest';
      const lbl = document.createElement('span');
      lbl.textContent = 'افزودن لغزنده:';
      box.appendChild(lbl);
      missingParams.forEach((param) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'gc-suggest-pill';
        pill.textContent = `+ ${param}`;
        pill.addEventListener('click', () => {
          store.addEquation({ expr: `${param}=1`, sliderValue: 1, sliderMin: -10, sliderMax: 10, sliderStep: 0.1 });
          recompileAll();
          renderEquations();
          requestDraw(false);
        });
        box.appendChild(pill);
      });
      sub.appendChild(box);
    }

    // 2. Interactive slider control
    if (hasSlider) {
      const curVal = Number.isFinite(eq.sliderValue)
        ? eq.sliderValue
        : (evalContext.params[c.defName] ?? 1);
      if (curVal < eq.sliderMin) eq.sliderMin = Math.floor(curVal - 5);
      if (curVal > eq.sliderMax) eq.sliderMax = Math.ceil(curVal + 5);

      const sRow = document.createElement('div');
      sRow.className = 'gc-slider-row';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'gc-play-btn' + (eq.sliderPlaying ? ' playing' : '');
      playBtn.title = eq.sliderPlaying ? 'توقف' : 'پخش انیمیشن';
      playBtn.innerHTML = eq.sliderPlaying ? ICONS.pause : ICONS.play;
      playBtn.addEventListener('click', () => {
        eq.sliderPlaying = !eq.sliderPlaying;
        playBtn.classList.toggle('playing', eq.sliderPlaying);
        playBtn.innerHTML = eq.sliderPlaying ? ICONS.pause : ICONS.play;
        ensureSliderLoop();
      });

      const minInp = document.createElement('input');
      minInp.type = 'number';
      minInp.className = 'gc-bound-input';
      minInp.value = String(eq.sliderMin);
      minInp.title = 'کمینه';

      const range = document.createElement('input');
      range.type = 'range';
      range.className = 'gc-range-input';
      range.min = String(eq.sliderMin);
      range.max = String(eq.sliderMax);
      range.step = String(eq.sliderStep || 'any');
      range.value = String(curVal);

      const maxInp = document.createElement('input');
      maxInp.type = 'number';
      maxInp.className = 'gc-bound-input';
      maxInp.value = String(eq.sliderMax);
      maxInp.title = 'بیشینه';

      const valLbl = document.createElement('span');
      valLbl.className = 'gc-slider-val';
      valLbl.textContent = formatNumber(curVal, 2);

      range.addEventListener('input', () => {
        const v = Number(range.value);
        eq.sliderValue = v;
        valLbl.textContent = formatNumber(v, 2);
        recompileAll();
        refreshEvalBadgesAndTables();
        requestDraw(true);
      });
      range.addEventListener('change', () => store.save());

      const syncBounds = () => {
        const lo = Number(minInp.value);
        const hi = Number(maxInp.value);
        if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) {
          eq.sliderMin = lo;
          eq.sliderMax = hi;
          eq.sliderStep = Math.max(1e-4, Number(((hi - lo) / 200).toPrecision(2)));
          range.min = String(lo);
          range.max = String(hi);
          range.step = String(eq.sliderStep);
          store.save();
        }
      };
      minInp.addEventListener('change', syncBounds);
      maxInp.addEventListener('change', syncBounds);

      sRow.append(playBtn, minInp, range, maxInp, valLbl);
      sub.appendChild(sRow);
    }

    // 3. Polar / Parametric domain bounds
    if (hasDomain) {
      const sym = c.kind === 'polar' ? 'θ' : 't';
      const dRow = document.createElement('div');
      dRow.className = 'gc-domain-row';

      const dMin = document.createElement('input');
      dMin.type = 'text';
      dMin.className = 'gc-bound-input';
      dMin.style.width = '64px';
      dMin.value = eq.domainMin;

      const mid = document.createElement('span');
      mid.textContent = `≤ ${sym} ≤`;

      const dMax = document.createElement('input');
      dMax.type = 'text';
      dMax.className = 'gc-bound-input';
      dMax.style.width = '64px';
      dMax.value = eq.domainMax;

      const updateDomain = () => {
        eq.domainMin = dMin.value.trim() || '0';
        eq.domainMax = dMax.value.trim() || '2pi';
        store.save();
        recompileAll();
        requestDraw(false);
      };
      dMin.addEventListener('change', updateDomain);
      dMax.addEventListener('change', updateDomain);

      dRow.append(dMin, mid, dMax);
      sub.appendChild(dRow);
    }

    // 4. Value table
    if (hasTable) {
      const tw = document.createElement('div');
      tw.className = 'gc-table-wrap';
      const table = document.createElement('table');
      table.className = 'gc-table';
      table.innerHTML = '<thead><tr><th>x</th><th>y</th></tr></thead>';
      const tbody = document.createElement('tbody');

      eq.tableXs.forEach((xv, i) => {
        const tr = document.createElement('tr');
        const tdX = document.createElement('td');
        const inpX = document.createElement('input');
        inpX.type = 'number';
        inpX.step = 'any';
        inpX.value = String(xv);
        inpX.addEventListener('change', () => {
          const val = Number(inpX.value);
          eq.tableXs[i] = Number.isFinite(val) ? val : 0;
          store.save();
          refreshEvalBadgesAndTables();
        });
        tdX.appendChild(inpX);

        const tdY = document.createElement('td');
        tdY.dataset.tableYIdx = String(i);
        tdY.textContent = formatNumber(item.helper.atX(xv), 4);
        tr.append(tdX, tdY);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tw.appendChild(table);

      const foot = document.createElement('div');
      foot.className = 'gc-table-foot';
      const addRowBtn = document.createElement('button');
      addRowBtn.type = 'button';
      addRowBtn.className = 'gc-mini-btn';
      addRowBtn.textContent = '+ سطر جدید';
      addRowBtn.addEventListener('click', () => {
        const last = eq.tableXs[eq.tableXs.length - 1] ?? 0;
        const prev = eq.tableXs[eq.tableXs.length - 2] ?? last - 1;
        eq.tableXs.push(Number((last + (last - prev || 1)).toFixed(4)));
        store.save();
        rebuildRowSub(row, renderItems.find((x) => x.id === eq.id));
      });
      const closeTbl = document.createElement('button');
      closeTbl.type = 'button';
      closeTbl.className = 'gc-mini-btn';
      closeTbl.textContent = 'بستن جدول';
      closeTbl.addEventListener('click', () => {
        eq.showTable = false;
        store.save();
        rebuildRowSub(row, renderItems.find((x) => x.id === eq.id));
      });
      foot.append(addRowBtn, closeTbl);
      tw.appendChild(foot);
      sub.appendChild(tw);
    }

    row.appendChild(sub);
  }

  let dragRowId = null;

  function renderEquations(preserveFocusId = null) {
    const focusId = preserveFocusId || store.activeExprId;
    exprListEl.innerHTML = '';

    renderItems.forEach((item, idx) => {
      const eq = store.equations[idx];
      const row = document.createElement('div');
      row.className = 'gc-row';
      row.dataset.eqId = eq.id;
      if (eq.id === store.activeExprId) row.classList.add('active');
      if (!item.compiled?.valid) row.classList.add('invalid');

      row.addEventListener('mouseenter', () => {
        hoveredExprId = eq.id;
        requestDraw(false);
      });
      row.addEventListener('mouseleave', () => {
        if (hoveredExprId === eq.id) hoveredExprId = null;
        requestDraw(false);
      });

      const main = document.createElement('div');
      main.className = 'gc-row-main';

      // Gutter with index + colored visibility swatch (and pointer drag reorder)
      const gutter = document.createElement('div');
      gutter.className = 'gc-gutter';
      gutter.title = 'برای جابه‌جایی بکشید';

      const idxEl = document.createElement('span');
      idxEl.className = 'gc-row-index';
      idxEl.textContent = String(idx + 1);

      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'gc-swatch-btn' + (eq.visible ? '' : ' off');
      swatch.style.color = item.color;
      swatch.style.backgroundColor = eq.visible ? item.color : 'transparent';
      swatch.innerHTML = iconForKind(item.compiled?.kind, eq.visible);
      swatch.title = eq.visible ? 'مخفی کردن' : 'نمایش';
      swatch.addEventListener('click', (e) => {
        e.stopPropagation();
        store.pushHistory(true);
        eq.visible = !eq.visible;
        store.save();
        recompileAll();
        renderEquations();
        requestDraw(false);
      });

      // Drag reorder via pointer events on gutter (not on swatch click)
      gutter.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.gc-swatch-btn')) return;
        dragRowId = eq.id;
        row.classList.add('dragging-row');
        const onMove = (ev) => {
          const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.gc-row');
          exprListEl.querySelectorAll('.gc-row.drag-over').forEach((r) => r.classList.remove('drag-over'));
          if (hit && hit.dataset.eqId !== dragRowId) hit.classList.add('drag-over');
        };
        const onUp = (ev) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          row.classList.remove('dragging-row');
          const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.gc-row');
          exprListEl.querySelectorAll('.gc-row.drag-over').forEach((r) => r.classList.remove('drag-over'));
          if (hit && hit.dataset.eqId && hit.dataset.eqId !== dragRowId) {
            store.moveEquation(dragRowId, hit.dataset.eqId);
            recompileAll();
            renderEquations();
            requestDraw(false);
          }
          dragRowId = null;
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      gutter.append(idxEl, swatch);

      // Body: field + meta line (kind tag / eval badge / error)
      const body = document.createElement('div');
      body.className = 'gc-row-body';

      const fieldBox = document.createElement('div');
      fieldBox.className = 'gc-field-box';
      const field = createFieldElement(eq, row);
      fieldBox.appendChild(field);

      const meta = document.createElement('div');
      meta.className = 'gc-row-meta';

      const kindTag = document.createElement('span');
      kindTag.className = 'gc-kind-tag';
      kindTag.textContent = KIND_LABELS[item.compiled?.kind] || '';

      const evalBadge = document.createElement('span');
      evalBadge.className = 'gc-eval-badge';
      evalBadge.hidden = true;

      meta.append(kindTag, evalBadge);

      const errEl = document.createElement('div');
      errEl.className = 'gc-err-msg';
      if (!item.compiled?.valid) {
        errEl.textContent = item.compiled.error || 'فرمول نامعتبر';
        errEl.hidden = false;
      } else {
        errEl.hidden = true;
      }

      body.append(fieldBox, meta, errEl);

      // Right-side row actions (style menu + delete)
      const actions = document.createElement('div');
      actions.className = 'gc-row-actions';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'gc-row-btn del';
      delBtn.title = 'حذف';
      delBtn.innerHTML = ICONS.trash;
      delBtn.addEventListener('click', () => {
        store.removeEquation(eq.id);
        activeTrace = null;
        pinnedPoi = null;
        recompileAll();
        renderEquations();
        requestDraw(false);
      });

      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'gc-row-btn';
      moreBtn.title = 'رنگ و تنظیمات منحنی';
      moreBtn.innerHTML = ICONS.more;
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openStylePopover(eq.id, moreBtn);
      });

      actions.append(delBtn, moreBtn);

      main.append(gutter, body, actions);
      row.appendChild(main);
      rebuildRowSub(row, item);
      exprListEl.appendChild(row);

      if (eq.id === focusId) activeField = field;
    });

    // Add button
    if (store.equations.length < 24) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'gc-add-btn';
      addBtn.textContent = '+ افزودن عبارت یا تابع جدید';
      addBtn.addEventListener('click', addNewEquationAndFocus);
      exprListEl.appendChild(addBtn);
    }

    refreshEvalBadgesAndTables();
    updateStatusChrome();
  }

  function addNewEquationAndFocus() {
    const eq = store.addEquation();
    recompileAll();
    renderEquations(eq.id);
    requestAnimationFrame(() => {
      exprListEl.scrollTop = exprListEl.scrollHeight;
      const row = exprListEl.querySelector(`[data-eq-id="${eq.id}"]`);
      const field = row?.querySelector('.gc-mathfield, .gc-input');
      if (field) {
        activeField = field;
        if (field.tagName === 'MATH-FIELD') enableNativeKeyboard(field);
        field.focus();
      }
    });
  }

  // ---------- Keypad ----------
  function renderQuickStrip() {
    quickStripEl.innerHTML = '';
    for (const k of QUICK_KEYS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gc-key';
      btn.innerHTML = k.label;
      btn.addEventListener('click', () => handleKeyPress(k));
      quickStripEl.appendChild(btn);
    }
  }

  function renderKeypadGrid() {
    keypadGridEl.innerHTML = '';
    const keys = KEYPAD_TABS[activeKeypadTab] || KEYPAD_TABS.basic;
    for (const k of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gc-key' + (k.cls ? ` ${k.cls}` : '');
      btn.innerHTML = k.label;
      btn.addEventListener('click', () => handleKeyPress(k));
      keypadGridEl.appendChild(btn);
    }
    keypadDrawerEl.querySelectorAll('.gc-kp-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.kpTab === activeKeypadTab);
    });
  }

  function handleKeyPress(k) {
    if (k.cmd === 'newline') {
      addNewEquationAndFocus();
      return;
    }
    const target = activeField || exprListEl.querySelector('.gc-mathfield, .gc-input');
    if (!target) return;
    if (target.tagName === 'MATH-FIELD' && typeof target.executeCommand === 'function') {
      enableNativeKeyboard(target);
      target.focus();
      if (k.cmd === 'backspace') target.executeCommand('deleteBackward');
      else if (k.cmd === 'left') target.executeCommand('moveToPreviousChar');
      else if (k.cmd === 'right') target.executeCommand('moveToNextChar');
      else if (k.tex) {
        target.executeCommand(['insert', k.tex, {
          insertionMode: 'replaceSelection',
          selectionMode: 'placeholder',
        }]);
      }
      target.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      if (k.cmd === 'backspace') {
        if (start === end && start > 0) {
          target.value = target.value.slice(0, start - 1) + target.value.slice(end);
          target.setSelectionRange(start - 1, start - 1);
        } else {
          target.value = target.value.slice(0, start) + target.value.slice(end);
          target.setSelectionRange(start, start);
        }
      } else if (k.cmd === 'left') {
        target.setSelectionRange(Math.max(0, start - 1), Math.max(0, start - 1));
      } else if (k.cmd === 'right') {
        target.setSelectionRange(Math.min(target.value.length, end + 1), Math.min(target.value.length, end + 1));
      } else {
        const ins = k.plain || '';
        target.value = target.value.slice(0, start) + ins + target.value.slice(end);
        target.setSelectionRange(start + ins.length, start + ins.length);
      }
      target.focus();
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  keypadDrawerEl.querySelectorAll('.gc-kp-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeKeypadTab = tab.dataset.kpTab;
      renderKeypadGrid();
    });
  });

  function setKeypadOpen(open) {
    keypadOpen = open;
    keypadDrawerEl.hidden = !open;
    quickStripEl.hidden = open;
    if (btnKeypad) btnKeypad.classList.toggle('active', open);
    requestAnimationFrame(() => requestDraw(false));
  }

  // ---------- Popovers ----------
  function closeAllPopovers() {
    settingsPop.hidden = true;
    examplesPop.hidden = true;
    stylePop.hidden = true;
  }

  function positionPopover(pop, anchorEl) {
    pop.hidden = false;
    const ar = anchorEl.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const pad = 10;
    let top;
    let left;
    // Prefer opening beside the floating canvas toolbar (to its left) so the button & header stay visible
    if (anchorEl.closest('.gc-canvas-tools') && window.innerWidth >= 600) {
      left = ar.left - pr.width - 10;
      top = Math.max(54, ar.top - 10);
      if (left < pad) left = ar.right + 10;
    } else {
      top = ar.bottom + 6;
      left = ar.left;
    }
    if (left + pr.width > window.innerWidth - pad) left = window.innerWidth - pr.width - pad;
    if (left < pad) left = pad;
    if (top + pr.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - pr.height - pad);
    }
    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  }

  function syncSettingsPopoverUI() {
    const s = store.settings;
    settingsPop.querySelectorAll('[data-grid-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.gridMode === s.gridMode);
    });
    settingsPop.querySelectorAll('[data-angle-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.angleMode === s.angleMode);
    });
    settingsPop.querySelectorAll('[data-theme-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.themeMode === s.theme);
    });
    for (const key of ['minorGrid', 'piGrid', 'axisArrows', 'showAxisLabels', 'showNumbers', 'lockAspect', 'showPOIs', 'showTangent']) {
      const cb = settingsPop.querySelector(`[data-setting="${key}"]`);
      if (cb) cb.checked = Boolean(s[key]);
    }
    const b = viewport.bounds;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = String(Number(v.toFixed(3)));
    };
    setVal('gc-xmin', b.xMin);
    setVal('gc-xmax', b.xMax);
    setVal('gc-ymin', b.yMin);
    setVal('gc-ymax', b.yMax);
  }

  function openStylePopover(eqId, anchorEl) {
    const wasOpen = !stylePop.hidden && styleTargetId === eqId;
    closeAllPopovers();
    if (wasOpen) return;
    styleTargetId = eqId;
    const eq = store.equations.find((e) => e.id === eqId);
    if (!eq) return;

    const pal = isDarkMode() ? PALETTES.dark : PALETTES.light;
    const colorGrid = document.getElementById('gc-style-colors');
    colorGrid.innerHTML = '';
    pal.forEach((hex, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gc-color-opt' + (eq.colorIdx % pal.length === idx ? ' active' : '');
      btn.style.backgroundColor = hex;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        store.pushHistory(true);
        eq.colorIdx = idx;
        store.save();
        recompileAll();
        renderEquations();
        requestDraw(false);
        openStylePopover(eqId, anchorEl);
      });
      colorGrid.appendChild(btn);
    });

    stylePop.querySelectorAll('[data-line-style]').forEach((b) => {
      b.classList.toggle('active', b.dataset.lineStyle === (eq.lineStyle || 'solid'));
    });
    const widthRange = document.getElementById('gc-style-width');
    if (widthRange) widthRange.value = String(eq.lineWidth || 2.5);

    const c = compiledMap.get(eqId);
    const tblBtn = document.getElementById('gc-style-table');
    if (tblBtn) {
      const canTable = c?.kind === 'explicit' || c?.kind === 'function-def';
      tblBtn.hidden = !canTable;
      tblBtn.textContent = eq.showTable ? 'بستن جدول مقادیر' : 'نمایش جدول مقادیر';
    }

    positionPopover(stylePop, anchorEl);
  }

  // Bind settings popover controls
  settingsPop.querySelectorAll('[data-grid-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.settings.gridMode = btn.dataset.gridMode;
      store.save();
      syncSettingsPopoverUI();
      requestDraw(false);
    });
  });
  settingsPop.querySelectorAll('[data-angle-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.settings.angleMode = btn.dataset.angleMode;
      store.save();
      recompileAll();
      refreshEvalBadgesAndTables();
      updateStatusChrome();
      syncSettingsPopoverUI();
      requestDraw(false);
    });
  });
  settingsPop.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.settings.theme = btn.dataset.themeMode;
      applyTheme();
      store.save();
      recompileAll();
      renderEquations();
      syncSettingsPopoverUI();
      requestDraw(false);
    });
  });
  settingsPop.querySelectorAll('[data-setting]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const key = cb.dataset.setting;
      store.settings[key] = cb.checked;
      if (key === 'lockAspect') {
        viewport.lockAspect = cb.checked;
        if (cb.checked) {
          const avg = Math.min(viewport.scaleX, viewport.scaleY);
          viewport.scaleX = avg;
          viewport.scaleY = avg;
        }
      }
      if (key === 'showPOIs') poisDirty = true;
      store.save();
      requestDraw(false);
    });
  });
  document.getElementById('gc-apply-bounds')?.addEventListener('click', () => {
    const xMin = Number(document.getElementById('gc-xmin').value);
    const xMax = Number(document.getElementById('gc-xmax').value);
    const yMin = Number(document.getElementById('gc-ymin').value);
    const yMax = Number(document.getElementById('gc-ymax').value);
    if (Number.isFinite(xMin) && Number.isFinite(xMax) && Number.isFinite(yMin) && Number.isFinite(yMax) && xMax > xMin && yMax > yMin) {
      viewport.setBounds({ xMin, xMax, yMin, yMax });
      poisDirty = true;
      requestDraw(false);
    }
  });

  // Bind style popover controls
  stylePop.querySelectorAll('[data-line-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const eq = store.equations.find((e) => e.id === styleTargetId);
      if (!eq) return;
      store.pushHistory(true);
      eq.lineStyle = btn.dataset.lineStyle;
      store.save();
      recompileAll();
      stylePop.querySelectorAll('[data-line-style]').forEach((b) => b.classList.toggle('active', b === btn));
      requestDraw(false);
    });
  });
  document.getElementById('gc-style-width')?.addEventListener('input', (e) => {
    const eq = store.equations.find((x) => x.id === styleTargetId);
    if (!eq) return;
    eq.lineWidth = Number(e.target.value);
    store.save();
    recompileAll();
    requestDraw(false);
  });
  document.getElementById('gc-style-table')?.addEventListener('click', () => {
    const eq = store.equations.find((x) => x.id === styleTargetId);
    if (!eq) return;
    eq.showTable = !eq.showTable;
    store.save();
    closeAllPopovers();
    renderEquations();
  });
  document.getElementById('gc-style-dup')?.addEventListener('click', () => {
    if (!styleTargetId) return;
    store.duplicateEquation(styleTargetId);
    closeAllPopovers();
    recompileAll();
    renderEquations();
    requestDraw(false);
  });
  document.getElementById('gc-style-del')?.addEventListener('click', () => {
    if (!styleTargetId) return;
    store.removeEquation(styleTargetId);
    closeAllPopovers();
    recompileAll();
    renderEquations();
    requestDraw(false);
  });

  // Build examples gallery
  const examplesList = document.getElementById('gc-examples-list');
  EXAMPLES.forEach((ex) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gc-example-item';
    btn.innerHTML = `<strong>${ex.title}</strong><small>${ex.desc}</small>`;
    btn.addEventListener('click', () => {
      store.loadExample(ex);
      if (ex.bounds) {
        viewport.resize(wrap.clientWidth || 640, wrap.clientHeight || 480);
        viewport.setBounds(ex.bounds);
        hasInitializedBounds = true;
      }
      activeTrace = null;
      pinnedPoi = null;
      closeAllPopovers();
      recompileAll();
      renderEquations();
      syncSettingsPopoverUI();
      requestDraw(false);
    });
    examplesList.appendChild(btn);
  });

  // Global button bindings
  btnUndo?.addEventListener('click', () => {
    if (store.undo()) {
      recompileAll();
      renderEquations();
      requestDraw(false);
    }
  });
  btnRedo?.addEventListener('click', () => {
    if (store.redo()) {
      recompileAll();
      renderEquations();
      requestDraw(false);
    }
  });
  const toggleAngle = () => {
    store.settings.angleMode = store.settings.angleMode === 'rad' ? 'deg' : 'rad';
    store.save();
    recompileAll();
    refreshEvalBadgesAndTables();
    updateStatusChrome();
    syncSettingsPopoverUI();
    requestDraw(false);
  };
  btnAngle?.addEventListener('click', toggleAngle);
  statusAngleChip?.addEventListener('click', toggleAngle);

  btnExamples?.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = examplesPop.hidden;
    closeAllPopovers();
    if (wasHidden) positionPopover(examplesPop, btnExamples);
  });
  btnSettings?.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = settingsPop.hidden;
    closeAllPopovers();
    if (wasHidden) {
      syncSettingsPopoverUI();
      positionPopover(settingsPop, btnSettings);
    }
  });
  btnKeypad?.addEventListener('click', () => setKeypadOpen(!keypadOpen));
  btnCollapse?.addEventListener('click', () => {
    coverSheet.classList.add('panel-collapsed');
    requestAnimationFrame(() => requestDraw(false));
  });
  btnRestore?.addEventListener('click', () => {
    coverSheet.classList.remove('panel-collapsed');
    requestAnimationFrame(() => requestDraw(false));
  });
  btnZoomIn?.addEventListener('click', () => {
    viewport.zoomAt(1.35);
    poisDirty = true;
    requestDraw(false);
  });
  btnZoomOut?.addEventListener('click', () => {
    viewport.zoomAt(1 / 1.35);
    poisDirty = true;
    requestDraw(false);
  });
  btnReset?.addEventListener('click', () => {
    viewport.reset();
    activeTrace = null;
    pinnedPoi = null;
    poisDirty = true;
    requestDraw(false);
  });
  btnTrace?.addEventListener('click', () => {
    traceMode = !traceMode;
    if (!traceMode) activeTrace = null;
    updateStatusChrome();
    requestDraw(false);
  });
  btnExport?.addEventListener('click', () => {
    closeAllPopovers();
    const url = exportCanvasPng(viewport, store, renderItems, cachedPOIs, isDarkMode());
    const a = document.createElement('a');
    a.href = url;
    a.download = `graphcalc-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  const doClearAll = () => {
    closeAllPopovers();
    store.clearAll();
    activeTrace = null;
    pinnedPoi = null;
    recompileAll();
    renderEquations();
    requestDraw(false);
  };
  btnClearAll?.addEventListener('click', doClearAll);
  btnClearPanel?.addEventListener('click', doClearAll);

  // Close popovers on outside click / Escape
  document.addEventListener('click', (e) => {
    if (!settingsPop.hidden && !settingsPop.contains(e.target) && e.target !== btnSettings) settingsPop.hidden = true;
    if (!examplesPop.hidden && !examplesPop.contains(e.target) && e.target !== btnExamples) examplesPop.hidden = true;
    if (!stylePop.hidden && !stylePop.contains(e.target)) stylePop.hidden = true;
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllPopovers();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      if (e.target.closest('.gc-row') && e.target.tagName !== 'INPUT') return;
      if (store.canUndo()) {
        e.preventDefault();
        store.undo();
        recompileAll();
        renderEquations();
        requestDraw(false);
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      if (store.canRedo()) {
        e.preventDefault();
        store.redo();
        recompileAll();
        renderEquations();
        requestDraw(false);
      }
    }
  });

  // ---------- Mobile Draggable Bottom Sheet ----------
  const sheetHandle = document.getElementById('gc-sheet-handle');
  if (sheetHandle) {
    sheetHandle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth >= 768) return;
      e.preventDefault();
      sheetHandle.setPointerCapture(e.pointerId);
      const wsRect = coverSheet.querySelector('.gc-workspace').getBoundingClientRect();
      const onMove = (ev) => {
        const pct = ((wsRect.bottom - ev.clientY) / wsRect.height) * 100;
        const clamped = Math.max(18, Math.min(76, pct));
        coverSheet.style.setProperty('--gc-sheet-h', `${clamped.toFixed(1)}%`);
        requestDraw(true);
      };
      const onUp = () => {
        sheetHandle.removeEventListener('pointermove', onMove);
        sheetHandle.removeEventListener('pointerup', onUp);
        requestDraw(false);
      };
      sheetHandle.addEventListener('pointermove', onMove);
      sheetHandle.addEventListener('pointerup', onUp);
    });
  }

  // ---------- Canvas Pointer, Wheel & Touch Gestures ----------
  function findHitPoi(px, py, maxPx = 14) {
    if (!store.settings.showPOIs) return null;
    let best = null;
    let bestD = maxPx;
    for (const p of cachedPOIs) {
      const d = Math.hypot(viewport.worldToScreenX(p.x) - px, viewport.worldToScreenY(p.y) - py);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  let isDragging = false;
  let dragMoved = false;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let startPtrX = 0;
  let startPtrY = 0;
  let pinchDist = 0;
  let pinchMidX = 0;
  let pinchMidY = 0;

  wrap.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const rect = wrap.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (traceMode) {
      isDragging = true;
      activeTrace = findNearestCurvePoint(px, py, viewport, renderItems, store.activeExprId, 60);
      requestDraw(false);
      return;
    }

    isDragging = true;
    dragMoved = false;
    startPtrX = lastPtrX = e.clientX;
    startPtrY = lastPtrY = e.clientY;
    wrap.classList.add('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    const rect = wrap.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (isDragging && traceMode) {
      activeTrace = findNearestCurvePoint(px, py, viewport, renderItems, store.activeExprId, 60);
      requestDraw(false);
      return;
    }

    if (isDragging) {
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      if (Math.hypot(e.clientX - startPtrX, e.clientY - startPtrY) > 3) dragMoved = true;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      if (dragMoved) {
        viewport.panByPixels(dx, dy);
        activeTrace = null;
        hoveredPoi = null;
        requestDraw(true);
      }
      return;
    }

    // Hover preview (only when pointer is over canvas)
    if (px >= 0 && px <= rect.width && py >= 0 && py <= rect.height) {
      const hitPoi = findHitPoi(px, py);
      if (hitPoi) {
        hoveredPoi = hitPoi;
        activeTrace = {
          exprId: hitPoi.exprId,
          color: hitPoi.color,
          x: hitPoi.x,
          y: hitPoi.y,
          tag: hitPoi.label,
        };
        wrap.style.cursor = 'pointer';
        requestDraw(false);
      } else {
        hoveredPoi = null;
        wrap.style.cursor = traceMode ? 'crosshair' : 'grab';
        const snap = traceMode
          ? findNearestCurvePoint(px, py, viewport, renderItems, store.activeExprId, 48)
          : findNearestCurvePoint(px, py, viewport, renderItems, store.activeExprId, 16);
        if (snap || activeTrace) {
          activeTrace = snap;
          requestDraw(false);
        }
      }
    } else if (activeTrace && !traceMode) {
      activeTrace = null;
      hoveredPoi = null;
      requestDraw(false);
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!isDragging) return;
    isDragging = false;
    wrap.classList.remove('dragging');
    if (traceMode) return;

    if (!dragMoved) {
      const rect = wrap.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const hitPoi = findHitPoi(px, py, 16);
      if (hitPoi) {
        pinnedPoi = hitPoi;
        store.activeExprId = hitPoi.exprId;
        renderEquations();
        requestDraw(false);
        return;
      }
      const near = findNearestCurvePoint(px, py, viewport, renderItems, store.activeExprId, 20);
      if (near) {
        pinnedPoi = null;
        activeTrace = near;
        store.activeExprId = near.exprId;
        exprListEl.querySelectorAll('.gc-row').forEach((r) => {
          r.classList.toggle('active', r.dataset.eqId === near.exprId);
        });
        requestDraw(false);
      } else {
        pinnedPoi = null;
        activeTrace = null;
        requestDraw(false);
      }
    } else {
      poisDirty = true;
      requestDraw(false);
    }
  });

  wrap.addEventListener('dblclick', (e) => {
    const rect = wrap.getBoundingClientRect();
    viewport.zoomAt(e.shiftKey ? 0.6 : 1.65, e.clientX - rect.left, e.clientY - rect.top);
    poisDirty = true;
    requestDraw(false);
  });

  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.13 : 0.885;
    if (e.shiftKey && !store.settings.lockAspect) {
      viewport.zoomAt(factor, px, py, 'x');
    } else if (e.altKey && !store.settings.lockAspect) {
      viewport.zoomAt(factor, px, py, 'y');
    } else {
      viewport.zoomAt(factor, px, py, 'both');
    }
    poisDirty = true;
    requestDraw(true);
  }, { passive: false });

  // Touch gestures (pan, pinch-zoom anchored at midpoint, trace mode, tap POI)
  wrap.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const rect = wrap.getBoundingClientRect();
      startPtrX = lastPtrX = t.clientX;
      startPtrY = lastPtrY = t.clientY;
      dragMoved = false;
      isDragging = true;
      if (traceMode) {
        activeTrace = findNearestCurvePoint(t.clientX - rect.left, t.clientY - rect.top, viewport, renderItems, store.activeExprId, 56);
        requestDraw(false);
      }
    } else if (e.touches.length === 2) {
      isDragging = false;
      const rect = wrap.getBoundingClientRect();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      pinchDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      pinchMidX = (t0.clientX + t1.clientX) * 0.5 - rect.left;
      pinchMidY = (t0.clientY + t1.clientY) * 0.5 - rect.top;
    }
  }, { passive: true });

  wrap.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && isDragging) {
      const t = e.touches[0];
      const rect = wrap.getBoundingClientRect();
      if (traceMode) {
        activeTrace = findNearestCurvePoint(t.clientX - rect.left, t.clientY - rect.top, viewport, renderItems, store.activeExprId, 56);
        requestDraw(false);
        return;
      }
      const dx = t.clientX - lastPtrX;
      const dy = t.clientY - lastPtrY;
      if (Math.hypot(t.clientX - startPtrX, t.clientY - startPtrY) > 4) dragMoved = true;
      lastPtrX = t.clientX;
      lastPtrY = t.clientY;
      if (dragMoved) {
        viewport.panByPixels(dx, dy);
        activeTrace = null;
        requestDraw(true);
      }
    } else if (e.touches.length === 2 && pinchDist > 0) {
      const rect = wrap.getBoundingClientRect();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const nextDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const nextMidX = (t0.clientX + t1.clientX) * 0.5 - rect.left;
      const nextMidY = (t0.clientY + t1.clientY) * 0.5 - rect.top;
      viewport.panByPixels(nextMidX - pinchMidX, nextMidY - pinchMidY);
      viewport.zoomAt(nextDist / pinchDist, nextMidX, nextMidY);
      pinchDist = nextDist;
      pinchMidX = nextMidX;
      pinchMidY = nextMidY;
      poisDirty = true;
      requestDraw(true);
    }
  }, { passive: true });

  wrap.addEventListener('touchend', (e) => {
    if (isDragging && !dragMoved && !traceMode && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const rect = wrap.getBoundingClientRect();
      const px = t.clientX - rect.left;
      const py = t.clientY - rect.top;
      const hitPoi = findHitPoi(px, py, 20);
      if (hitPoi) {
        pinnedPoi = hitPoi;
        requestDraw(false);
      } else {
        const near = findNearestCurvePoint(px, py, viewport, renderItems, store.activeExprId, 24);
        pinnedPoi = null;
        activeTrace = near;
        requestDraw(false);
      }
    }
    isDragging = false;
    pinchDist = 0;
  });

  // Theme & Resize observers
  darkQuery.addEventListener('change', () => {
    recompileAll();
    renderEquations();
    requestDraw(false);
  });

  if ('ResizeObserver' in window) {
    new ResizeObserver(() => requestDraw(false)).observe(wrap);
  }
  window.addEventListener('resize', () => requestDraw(false));

  // Upgrade plain inputs to MathLive seamlessly once loaded
  if (window.customElements && !isMathLiveReady()) {
    window.customElements.whenDefined('math-field').then(() => {
      configureMathLive();
      renderEquations();
    });
  }

  // Boot!
  applyTheme();
  configureMathLive();
  renderQuickStrip();
  renderKeypadGrid();
  recompileAll();
  renderEquations();
  requestDraw(false);
}

return { initGraphCalcUI };
})();
