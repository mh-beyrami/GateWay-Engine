/**
 * GraphCalc v2 UI Controller.
 * Connects math-core, analysis, viewport, renderer, and store to the DOM.
 */

import {
  compileExpression,
  buildEvaluationContext,
  makeEvalHelpers,
  formatNumber,
  isAssignableParamName,
} from './math-core.js';
import { findCurvePOIs, findIntersections } from './analysis.js';
import { Viewport } from './viewport.js';
import { drawScene, findNearestCurvePoint, exportCanvasPng } from './renderer.js';
import { GraphStore, PALETTES, EXAMPLES, getColor } from './store.js';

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

export function initGraphCalcUI() {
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
