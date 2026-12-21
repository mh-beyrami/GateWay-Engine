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

import { formatCoordValue, numericSlope } from './analysis.js';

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

export function drawScene(ctx, viewport, state, renderItems, opts = {}) {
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

export function findNearestCurvePoint(px, py, viewport, renderItems, activeExprId = null, maxDistPx = 28) {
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

export function exportCanvasPng(viewport, state, renderItems, pois, isDark) {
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
