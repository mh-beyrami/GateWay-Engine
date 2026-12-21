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

export function numericSlope(fn, x) {
  const h = 1e-5 * Math.max(1, Math.abs(x));
  const f1 = fn(x + h);
  const f0 = fn(x - h);
  if (!Number.isFinite(f1) || !Number.isFinite(f0)) return NaN;
  return (f1 - f0) / (2 * h);
}

/**
 * Compute visible key points (roots, y-intercept, extrema) for an explicit curve.
 */
export function findCurvePOIs(evalAtX, bounds, exprId, color, samples = 240) {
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
export function findIntersections(curves, bounds, samples = 200) {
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
export function formatCoordValue(v, span) {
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

export function buildValueTable(evalFn, xs) {
  return xs.map((x) => ({
    x,
    y: Number.isFinite(x) ? evalFn(x) : NaN,
  }));
}
