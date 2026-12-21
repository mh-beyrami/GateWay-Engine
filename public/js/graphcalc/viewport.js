/**
 * Coordinate viewport math for GraphCalc.
 * Supports independent X/Y scaling, cursor-anchored zoom,
 * equal-aspect lock, nice 1-2-5 and π tick intervals.
 */

export class Viewport {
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
