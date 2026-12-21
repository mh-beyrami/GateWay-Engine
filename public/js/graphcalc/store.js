/**
 * State management, undo/redo history, localStorage persistence,
 * color palettes, and curated mathematical examples for GraphCalc.
 */

export const STORAGE_KEY = 'graphcalc_state_v2';

export const PALETTES = {
  light: ['#2d6a1e', '#2563eb', '#dc2626', '#7c3aed', '#d97706', '#0891b2', '#db2777', '#4f46e5'],
  dark: ['#c9ed9c', '#60a5fa', '#ff7b7b', '#c084fc', '#fbbf24', '#22d3ee', '#f472b6', '#818cf8'],
};

export const DEFAULT_SETTINGS = {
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

export const EXAMPLES = [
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
export function nextId() {
  return `eq_${Date.now().toString(36)}_${(uidCounter++).toString(36)}`;
}

export function createExpression(overrides = {}) {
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

export function getColor(colorIdx, isDark) {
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

export class GraphStore {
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
