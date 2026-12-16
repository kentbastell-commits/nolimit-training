// Drawing model for marked-up video frames. Pure geometry + canvas drawing, no
// React: the editor paints with it on screen and exports with the same code,
// so the athlete's picture is exactly what the coach saw.
// All coordinates are pixels of the captured frame, never screen pixels.

export type Pt = { x: number; y: number };
export type ShapeKind = "pen" | "arrow" | "line" | "circle" | "box" | "angle" | "text" | "spot";
export type Tool = "move" | ShapeKind;
export type Size = 1 | 2 | 3;
export type Shape = { id: string; kind: ShapeKind; pts: Pt[]; color: string; size: Size; dash?: boolean; text?: string };
export type Frame = { w: number; h: number };
type Ctx = CanvasRenderingContext2D;

// Bright, distinguishable on a gym floor and on skin; white last for dark clips.
export const MARKUP_COLORS = ["#ff3b30", "#ffd60a", "#30d158", "#0a84ff", "#ff9f0a", "#ffffff"] as const;

const unit = (f: Frame) => Math.max(f.w, f.h) / 1000;
export const strokeWidth = (size: Size, f: Frame) => [0, 4, 7, 12][size] * unit(f);
export const fontSize = (size: Size, f: Frame) => [0, 24, 34, 48][size] * unit(f);

let counter = 0;
export const newShapeId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}`;

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
function segmentDistance(p: Pt, a: Pt, b: Pt) {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2)) : 0;
  return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
}

/** The joint angle at `v`, 0-180. */
export function angleDegrees(a: Pt, v: Pt, b: Pt): number {
  let d = Math.abs(Math.atan2(a.y - v.y, a.x - v.x) - Math.atan2(b.y - v.y, b.x - v.x)) * 180 / Math.PI;
  if (d > 180) d = 360 - d;
  return Math.round(d);
}

/** Shift-drag: the nearest 15° from `from`, keeping the length. */
export function snapPoint(from: Pt, to: Pt): Pt {
  const step = Math.PI / 12, len = dist(from, to);
  const a = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step;
  return { x: from.x + Math.cos(a) * len, y: from.y + Math.sin(a) * len };
}

export const clampToFrame = (p: Pt, f: Frame): Pt => ({ x: Math.max(0, Math.min(f.w, p.x)), y: Math.max(0, Math.min(f.h, p.y)) });

// ---- text ---------------------------------------------------------------
const FONT = '"PingFang SC", "Microsoft YaHei", Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
let measurer: Ctx | null | undefined;
function textWidth(text: string, px: number): number {
  if (measurer === undefined) {
    try { measurer = document.createElement("canvas").getContext("2d"); } catch { measurer = null; }
  }
  if (!measurer) return Array.from(text).reduce((n, c) => n + (/[\u2e80-\uffff]/.test(c) ? 1 : 0.56), 0) * px;
  measurer.font = `700 ${px}px ${FONT}`;
  return measurer.measureText(text).width;
}
/** Latin breaks at spaces, Chinese between any two characters. */
export function wrapText(text: string, maxWidth: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const token of paragraph.match(/[\u2e80-\uffff]|[^\s\u2e80-\uffff]+|\s+/g) || []) {
      if (line && width(line + token) > maxWidth) { out.push(line.trimEnd()); line = token.trimStart(); }
      else line += token;
    }
    out.push(line.trimEnd());
  }
  return out.filter((line, i) => line || (i > 0 && i < out.length - 1));
}
function textLayout(shape: Shape, f: Frame) {
  const px = fontSize(shape.size, f);
  const lines = wrapText(shape.text || "", f.w * 0.8, s => textWidth(s, px));
  const padX = px * 0.45, padY = px * 0.28, lineHeight = px * 1.25;
  const inner = Math.max(px * 0.6, ...lines.map(l => textWidth(l, px)));
  const w = inner + padX * 2, h = Math.max(1, lines.length) * lineHeight + padY * 2;
  // Keep the whole label on the picture even when tapped at the very edge.
  const c = shape.pts[0];
  const x = w >= f.w ? (f.w - w) / 2 : Math.max(0, Math.min(f.w - w, c.x - w / 2));
  const y = h >= f.h ? (f.h - h) / 2 : Math.max(0, Math.min(f.h - h, c.y - h / 2));
  return { px, lines, lineHeight, padY, x, y, w, h };
}

// ---- geometry for selecting and editing ----------------------------------
const isBoxed = (k: ShapeKind) => k === "circle" || k === "box" || k === "spot";
export type Rect = { x: number; y: number; w: number; h: number };
export function bounds(shape: Shape, f: Frame): Rect {
  if (shape.kind === "text") { const { x, y, w, h } = textLayout(shape, f); return { x, y, w, h }; }
  const xs = shape.pts.map(p => p.x), ys = shape.pts.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
/** Draggable points: both ends, four corners, or the three joints. */
export function handles(shape: Shape): Pt[] {
  if (shape.kind === "arrow" || shape.kind === "line" || shape.kind === "angle") return shape.pts;
  if (isBoxed(shape.kind)) {
    const [a, b] = shape.pts;
    return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  }
  return [];
}
export function dragHandle(shape: Shape, index: number, to: Pt): Shape {
  if (!isBoxed(shape.kind)) return { ...shape, pts: shape.pts.map((p, i) => (i === index ? to : p)) };
  const opposite = handles(shape)[(index + 2) % 4];
  return { ...shape, pts: index === 0 ? [to, opposite] : index === 2 ? [opposite, to] : index === 1 ? [{ x: opposite.x, y: to.y }, { x: to.x, y: opposite.y }] : [{ x: to.x, y: opposite.y }, { x: opposite.x, y: to.y }] };
}
export const moveShape = (shape: Shape, dx: number, dy: number): Shape => ({ ...shape, pts: shape.pts.map(p => ({ x: p.x + dx, y: p.y + dy })) });

function onOutline(shape: Shape, p: Pt, f: Frame, tolerance: number): boolean {
  const reach = tolerance + strokeWidth(shape.size, f) / 2;
  if (shape.kind === "text") return contains(bounds(shape, f), p, tolerance);
  if (isBoxed(shape.kind)) {
    const r = bounds(shape, f);
    if (shape.kind === "box") return contains(r, p, reach) && !contains(r, p, -reach);
    const rx = Math.max(1, r.w / 2), ry = Math.max(1, r.h / 2);
    const k = Math.hypot((p.x - r.x - rx) / rx, (p.y - r.y - ry) / ry);
    return Math.abs(k - 1) * Math.min(rx, ry) <= reach;
  }
  if (shape.pts.length === 1) return dist(shape.pts[0], p) <= reach;
  return shape.pts.some((q, i) => i > 0 && segmentDistance(p, shape.pts[i - 1], q) <= reach);
}
const contains = (r: Rect, p: Pt, pad: number) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
/** Topmost shape under the finger. A line beats the inside of a circle around it. */
export function hitTest(shapes: Shape[], p: Pt, f: Frame, tolerance: number): Shape | null {
  const top = [...shapes].reverse();
  return top.find(s => onOutline(s, p, f, tolerance)) || top.find(s => isBoxed(s.kind) && contains(bounds(s, f), p, 0)) || null;
}

/** An accidental tap is not a drawing. Text and angle are built point by point. */
export function isWorthKeeping(shape: Shape, f: Frame): boolean {
  if (shape.kind === "text") return Boolean(shape.text?.trim());
  if (shape.kind === "angle") return shape.pts.length === 3 && dist(shape.pts[0], shape.pts[1]) > 1 && dist(shape.pts[2], shape.pts[1]) > 1;
  if (shape.kind === "pen") return shape.pts.length > 1;
  return shape.pts.length === 2 && dist(shape.pts[0], shape.pts[1]) >= 12 * unit(f);
}

// ---- drawing -------------------------------------------------------------
const CASING = "rgba(0,0,0,.6)";
const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150;
};
// Every line gets a dark edge, so yellow survives a white wall.
function strokeCased(ctx: Ctx, shape: Shape, f: Frame, trace: () => void) {
  const w = strokeWidth(shape.size, f);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.setLineDash(shape.dash ? [w * 2.2, w * 2.4] : []);
  ctx.beginPath(); trace(); ctx.strokeStyle = CASING; ctx.lineWidth = w + Math.max(2, w * 0.45); ctx.stroke();
  ctx.beginPath(); trace(); ctx.strokeStyle = shape.color; ctx.lineWidth = w; ctx.stroke();
  ctx.setLineDash([]);
}
function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath();
}
function ellipse(ctx: Ctx, r: Rect) {
  ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.max(0.5, r.w / 2), Math.max(0.5, r.h / 2), 0, 0, Math.PI * 2);
}

function drawArrow(ctx: Ctx, shape: Shape, f: Frame) {
  const [a, b] = shape.pts, len = dist(a, b), w = strokeWidth(shape.size, f);
  if (len < 1) return;
  const head = Math.min(len * 0.6, w * 4.6), ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  const base = { x: b.x - ux * head, y: b.y - uy * head }, half = head * 0.46;
  strokeCased(ctx, shape, f, () => { ctx.moveTo(a.x, a.y); ctx.lineTo(base.x + ux * w * 0.6, base.y + uy * w * 0.6); });
  ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(base.x - uy * half, base.y + ux * half); ctx.lineTo(base.x + uy * half, base.y - ux * half); ctx.closePath();
  ctx.lineJoin = "round"; ctx.strokeStyle = CASING; ctx.lineWidth = Math.max(2, w * 0.45); ctx.stroke();
  ctx.fillStyle = shape.color; ctx.fill();
}
function drawPill(ctx: Ctx, text: string, at: Pt, px: number, f: Frame) {
  const w = textWidth(text, px) + px * 0.8, h = px * 1.45;
  const x = Math.max(0, Math.min(f.w - w, at.x - w / 2)), y = Math.max(0, Math.min(f.h - h, at.y - h / 2));
  roundRect(ctx, x, y, w, h, h / 2); ctx.fillStyle = "rgba(0,0,0,.78)"; ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `700 ${px}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + px * 0.04);
}
function drawAngle(ctx: Ctx, shape: Shape, f: Frame) {
  const w = strokeWidth(shape.size, f), [a, v, b] = shape.pts;
  if (shape.pts.length === 3) {
    const a1 = Math.atan2(a.y - v.y, a.x - v.x), a2 = Math.atan2(b.y - v.y, b.x - v.x);
    let sweep = a2 - a1; while (sweep > Math.PI) sweep -= 2 * Math.PI; while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const px = fontSize(shape.size, f), r = Math.min(Math.min(dist(a, v), dist(b, v)) * 0.5, px * 2.2);
    ctx.beginPath(); ctx.moveTo(v.x, v.y); ctx.arc(v.x, v.y, r, a1, a1 + sweep, sweep < 0); ctx.closePath();
    ctx.globalAlpha = 0.38; ctx.fillStyle = shape.color; ctx.fill(); ctx.globalAlpha = 1;
    strokeCased(ctx, shape, f, () => { ctx.moveTo(a.x, a.y); ctx.lineTo(v.x, v.y); ctx.lineTo(b.x, b.y); });
    const mid = a1 + sweep / 2, out = r + px * 1.15;
    shape.pts.forEach(p => drawJoint(ctx, p, w, shape.color));
    drawPill(ctx, `${angleDegrees(a, v, b)}°`, { x: v.x + Math.cos(mid) * out, y: v.y + Math.sin(mid) * out }, px, f);
    return;
  }
  if (shape.pts.length === 2) strokeCased(ctx, shape, f, () => { ctx.moveTo(a.x, a.y); ctx.lineTo(v.x, v.y); });
  shape.pts.forEach(p => drawJoint(ctx, p, w, shape.color));
}
function drawJoint(ctx: Ctx, p: Pt, w: number, color: string) {
  ctx.beginPath(); ctx.arc(p.x, p.y, w * 1.15, 0, Math.PI * 2);
  ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, w * 0.5); ctx.stroke();
}
function drawText(ctx: Ctx, shape: Shape, f: Frame) {
  const t = textLayout(shape, f);
  roundRect(ctx, t.x, t.y, t.w, t.h, t.px * 0.32);
  ctx.fillStyle = shape.color; ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = Math.max(1.5, t.px * 0.05); ctx.stroke();
  ctx.fillStyle = isLight(shape.color) ? "#111" : "#fff";
  ctx.font = `700 ${t.px}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  t.lines.forEach((line, i) => ctx.fillText(line, t.x + t.w / 2, t.y + t.padY + t.lineHeight * (i + 0.5) + t.px * 0.04));
}
function drawPen(ctx: Ctx, shape: Shape, f: Frame) {
  const p = shape.pts;
  strokeCased(ctx, shape, f, () => {
    ctx.moveTo(p[0].x, p[0].y);
    for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2);
    ctx.lineTo(p[p.length - 1].x, p[p.length - 1].y);
  });
}

// One dark layer with every spotlight cut out of it, under all other marks.
function drawSpotlights(ctx: Ctx, spots: Shape[], f: Frame) {
  if (!spots.length) return;
  // Half resolution is plenty for a soft dim and keeps phones smooth.
  const layer = document.createElement("canvas");
  layer.width = Math.max(1, Math.round(f.w / 2)); layer.height = Math.max(1, Math.round(f.h / 2));
  const c = layer.getContext("2d");
  if (!c) return;
  c.scale(layer.width / f.w, layer.height / f.h);
  c.fillStyle = "rgba(0,0,0,.66)"; c.fillRect(0, 0, f.w, f.h);
  c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000";
  spots.forEach(s => { c.beginPath(); ellipse(c, bounds(s, f)); c.fill(); });
  ctx.drawImage(layer, 0, 0, f.w, f.h);
  spots.forEach(s => { ctx.beginPath(); ellipse(ctx, bounds(s, f)); ctx.strokeStyle = s.color; ctx.lineWidth = strokeWidth(1, f) * 0.75; ctx.stroke(); });
}

export function drawShapes(ctx: Ctx, shapes: Shape[], f: Frame) {
  ctx.save();
  drawSpotlights(ctx, shapes.filter(s => s.kind === "spot" && s.pts.length === 2), f);
  for (const s of shapes) {
    if (!s.pts.length || s.kind === "spot") continue;
    if (s.kind === "pen") drawPen(ctx, s, f);
    else if (s.kind === "angle") drawAngle(ctx, s, f);
    else if (s.kind === "text") drawText(ctx, s, f);
    else if (s.pts.length < 2) continue;
    else if (s.kind === "arrow") drawArrow(ctx, s, f);
    else if (s.kind === "line") strokeCased(ctx, s, f, () => { ctx.moveTo(s.pts[0].x, s.pts[0].y); ctx.lineTo(s.pts[1].x, s.pts[1].y); });
    else {
      const r = bounds(s, f);
      strokeCased(ctx, s, f, () => { if (s.kind === "circle") ellipse(ctx, r); else ctx.rect(r.x, r.y, r.w, r.h); });
    }
  }
  ctx.restore();
}

/** The picture the athlete receives. */
export function exportMarkup(frame: HTMLCanvasElement, shapes: Shape[]): Promise<Blob> {
  const out = document.createElement("canvas");
  out.width = frame.width; out.height = frame.height;
  const ctx = out.getContext("2d");
  if (!ctx) return Promise.reject(new Error("no canvas"));
  ctx.drawImage(frame, 0, 0);
  drawShapes(ctx, shapes, { w: out.width, h: out.height });
  return new Promise((resolve, reject) => out.toBlob(blob => (blob ? resolve(blob) : reject(new Error("export failed"))), "image/jpeg", 0.86));
}
