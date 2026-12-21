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

export function normalizeLatex(raw) {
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
export function compileExpression(raw) {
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
export function buildEvaluationContext(expressions, sliderValues = {}, angleMode = 'rad') {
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
export function makeEvalHelpers(compiled, context) {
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

export function formatNumber(v, maxDecimals = 4) {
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

export function isAssignableParamName(name) {
  return Boolean(name) && !RESERVED_VARS.has(name) && !BUILTIN_FN_NAMES.has(name) && !(name in BUILTIN_CONSTS && name !== 'e');
}
