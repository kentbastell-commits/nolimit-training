import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Circle, Copy, DraftingCompass, Focus, Maximize, MousePointer2, Pencil, PencilLine, Redo2, Slash, Square, Trash2, Type, Undo2, X } from "lucide-react";
import PortalToApp from "./PortalToApp";
import { MARKUP_CUES } from "./frameMarkupCopy";
import {
  MARKUP_COLORS, bounds, clampToFrame, dist, dragHandle, drawShapes, exportMarkup, handles, hitTest, isWorthKeeping, moveShape, newShapeId, snapPoint,
  type Pt, type Shape, type Size, type Tool,
} from "./markupShapes";
import type { MarkupDoc } from "./markupDrafts";
import { grabFrame, readableCopy, seekTo } from "./videoFrame";
import "./FrameMarkup.css";

// Full-screen "draw on this frame" editor for the coach. It borrows the clip
// that is already playing on the page (iPhones allow very few live players),
// so stepping through frames here moves that same player.

const TOOLS: Array<{ tool: Tool; key: string; label: string; Icon: typeof Circle }> = [
  { tool: "move", key: "v", label: "fmkMove", Icon: MousePointer2 },
  { tool: "pen", key: "p", label: "fmkPen", Icon: Pencil },
  { tool: "arrow", key: "a", label: "fmkArrow", Icon: ArrowUpRight },
  { tool: "line", key: "l", label: "fmkLine", Icon: Slash },
  { tool: "circle", key: "c", label: "fmkCircle", Icon: Circle },
  { tool: "box", key: "b", label: "fmkBox", Icon: Square },
  { tool: "angle", key: "g", label: "fmkAngle", Icon: DraftingCompass },
  { tool: "text", key: "t", label: "fmkText", Icon: Type },
  { tool: "spot", key: "s", label: "fmkSpot", Icon: Focus },
];
const COLOR_NAMES = ["fmkRed", "fmkYellow", "fmkGreen", "fmkBlue", "fmkOrange", "fmkWhite"];
const SIZE_NAMES: Array<[Size, string]> = [[1, "fmkThin"], [2, "fmkMedium"], [3, "fmkThick"]];
const STYLE_KEY = "nl-markup-style";
const CUE_KEY = "nl-markup-cue-language";
const FRAME_STEP = 1 / 30;
const LOUPE = 116;

type Style = { color: string; size: Size; dash: boolean };
type View = { s: number; x: number; y: number };
type History = { past: Shape[][]; now: Shape[]; future: Shape[][] };
type Gesture =
  | { type: "draw"; shape: Shape; start: Pt }
  | { type: "angle"; index: number }
  | { type: "tap"; at: Pt }
  | { type: "move"; original: Shape; start: Pt }
  | { type: "handle"; original: Shape; index: number }
  | { type: "pan"; view: View; start: Pt }
  | { type: "pinch"; view: View; mid: Pt; gap: number };

function readStyle(): Style {
  try {
    const saved = JSON.parse(localStorage.getItem(STYLE_KEY) || "{}");
    return {
      color: (MARKUP_COLORS as readonly string[]).includes(saved.color) ? saved.color : MARKUP_COLORS[0],
      size: [1, 2, 3].includes(saved.size) ? saved.size : 2,
      dash: saved.dash === true,
    };
  } catch { return { color: MARKUP_COLORS[0], size: 2, dash: false }; }
}
const clock = (time: number) => `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, "0")}`;

export type MarkupSource = { video: HTMLVideoElement; url: string };

export default function FrameMarkup({ source, doc, title, onDone, onClose }: {
  source?: MarkupSource; doc?: MarkupDoc; title: string;
  onDone: (blob: Blob, doc: MarkupDoc) => void; onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null), loupe = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(doc?.frame || null);
  const [problem, setProblem] = useState("");
  const [hist, setHist] = useState<History>({ past: [], now: doc?.shapes || [], future: [] });
  const [tool, setTool] = useState<Tool>("arrow");
  const [style, setStyle] = useState<Style>(readStyle);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<View | null>(null); // null = fitted
  const [note, setNote] = useState<{ id?: string; at: Pt; value: string } | null>(null);
  const [cueZh, setCueZh] = useState(() => { try { return localStorage.getItem(CUE_KEY) !== "en"; } catch { return true; } });
  const [confirmClose, setConfirmClose] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(Boolean(doc));
  const [dragging, setDragging] = useState(false);
  const [anglePoints, setAnglePoints] = useState(0);

  // ---- choosing the frame -------------------------------------------------
  const player = useRef<HTMLVideoElement | null>(source?.video || null);
  const [time, setTime] = useState(source?.video.currentTime ?? doc?.time ?? 0);
  const [duration, setDuration] = useState(0);
  const [seeking, setSeeking] = useState(false);
  const wanted = useRef<number | null>(null), busy = useRef(false), alive = useRef(true);
  const goTo = useCallback(async (next: number) => {
    const video = player.current;
    if (!video) return;
    const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.04) : next;
    wanted.current = Math.max(0, Math.min(end, next));
    setTime(wanted.current);
    // Dragging the slider asks far faster than a phone can seek: always jump
    // to the latest request, never queue the ones in between.
    if (busy.current) return;
    busy.current = true; setSeeking(true);
    try {
      while (wanted.current !== null && alive.current) {
        const target = wanted.current; wanted.current = null;
        if (await seekTo(video, target)) {
          // WebKit announces "seeked" a beat before the new picture is readable.
          await new Promise(resolve => setTimeout(resolve, 30));
          const picture = await grabFrame(video);
          if (alive.current) { setFrame(picture); setProblem(""); }
        }
      }
    } catch { if (alive.current) setProblem("fmkFrameError"); }
    finally { busy.current = false; if (alive.current) setSeeking(false); }
  }, []);
  useEffect(() => {
    alive.current = true;
    if (!source) return () => { alive.current = false; };
    let release: (() => void) | undefined;
    const start = source.video.currentTime;
    source.video.pause();
    void (async () => {
      try {
        const picture = await grabFrame(source.video);
        if (!alive.current) return;
        setFrame(picture); setDuration(source.video.duration || 0);
      } catch {
        try {
          const copy = await readableCopy(source.url);
          if (!alive.current) { copy.release(); return; }
          release = copy.release; player.current = copy.video;
          setDuration(copy.video.duration || 0);
          await goTo(start);
        } catch { if (alive.current) setProblem("fmkFrameError"); }
      }
    })();
    return () => { alive.current = false; release?.(); };
    // The editor is opened fresh for every clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- view ---------------------------------------------------------------
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => setSize({ w: node.clientWidth, h: node.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const fitted: View = frame && size.w ? (() => {
    const s = Math.min((size.w - 12) / frame.width, (size.h - 12) / frame.height);
    return { s, x: (size.w - frame.width * s) / 2, y: (size.h - frame.height * s) / 2 };
  })() : { s: 1, x: 0, y: 0 };
  const view = zoom || fitted;
  const settle = (next: View): View | null => {
    if (!frame) return null;
    const s = Math.min(next.s, fitted.s * 8);
    if (s <= fitted.s * 1.01) return null;
    const axis = (offset: number, picture: number, room: number) => picture <= room ? (room - picture) / 2 : Math.min(room * 0.25, Math.max(room * 0.75 - picture, offset));
    return { s, x: axis(next.x, frame.width * s, size.w), y: axis(next.y, frame.height * s, size.h) };
  };
  const zoomAt = (at: Pt, factor: number, from: View = view) => {
    const s = Math.max(fitted.s, Math.min(fitted.s * 8, from.s * factor));
    return settle({ s, x: at.x - (at.x - from.x) * s / from.s, y: at.y - (at.y - from.y) * s / from.s });
  };

  // ---- shapes -------------------------------------------------------------
  const live = useRef<{ shape: Shape; replaces?: string } | null>(null);
  const angle = useRef<Shape | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const finger = useRef<Pt | null>(null);
  const selected = hist.now.find(shape => shape.id === selectedId) || null;
  const dirty = hist.past.length > 0 || Boolean(source && hist.now.length);

  const commit = (now: Shape[]) => setHist(current => ({ past: [...current.past, current.now].slice(-100), now, future: [] }));
  const dropAngle = () => { angle.current = null; setAnglePoints(0); };
  const undo = () => {
    if (angle.current) { dropAngle(); repaint(); return; }
    setSelectedId(null);
    setHist(h => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h));
  };
  const redo = () => { setSelectedId(null); setHist(h => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)); };
  const pick = (next: Tool) => { dropAngle(); setTool(next); setSelectedId(null); setTouched(true); };
  const restyle = (change: Partial<Style>) => {
    const next = { ...style, ...change };
    setStyle(next);
    try { localStorage.setItem(STYLE_KEY, JSON.stringify(next)); } catch { /* remembered for this drawing only */ }
    if (selected) commit(hist.now.map(shape => (shape.id === selected.id ? { ...shape, ...change } : shape)));
    if (angle.current) angle.current = { ...angle.current, ...change };
  };
  const remove = () => { if (selected) { commit(hist.now.filter(shape => shape.id !== selected.id)); setSelectedId(null); } };
  const duplicate = () => {
    if (!selected || !frame) return;
    const step = Math.max(frame.width, frame.height) * 0.04;
    const copy = { ...moveShape(selected, step, step), id: newShapeId() };
    commit([...hist.now, copy]); setSelectedId(copy.id);
  };
  const select = (shape: Shape) => { setTool("move"); setSelectedId(shape.id); setStyle(s => ({ ...s, color: shape.color, size: shape.size, dash: Boolean(shape.dash) })); };
  const saveNote = () => {
    if (!note) return;
    const text = note.value.trim();
    if (note.id) commit(text ? hist.now.map(shape => (shape.id === note.id ? { ...shape, text } : shape)) : hist.now.filter(shape => shape.id !== note.id));
    else if (text) commit([...hist.now, { id: newShapeId(), kind: "text", pts: [note.at], color: style.color, size: style.size, text }]);
    setNote(null);
  };

  // ---- painting -----------------------------------------------------------
  const paint = () => {
    const node = canvas.current, ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const ratio = Math.min(2.5, window.devicePixelRatio || 1);
    const w = Math.round(size.w * ratio), h = Math.round(size.h * ratio);
    if (node.width !== w || node.height !== h) { node.width = w; node.height = h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!frame) return;
    ctx.save();
    ctx.setTransform(ratio * view.s, 0, 0, ratio * view.s, ratio * view.x, ratio * view.y);
    ctx.beginPath(); ctx.rect(0, 0, frame.width, frame.height); ctx.clip();
    ctx.drawImage(frame, 0, 0);
    const change = live.current;
    const shapes = change?.replaces ? hist.now.map(shape => (shape.id === change.replaces ? change.shape : shape)) : change ? [...hist.now, change.shape] : hist.now;
    drawShapes(ctx, angle.current ? [...shapes, angle.current] : shapes, { w: frame.width, h: frame.height });
    ctx.restore();
    const chosen = selectedId ? shapes.find(shape => shape.id === selectedId) : null;
    if (chosen) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const points = handles(chosen).map(p => ({ x: p.x * view.s + view.x, y: p.y * view.s + view.y }));
      if (!points.length) {
        const b = bounds(chosen, { w: frame.width, h: frame.height });
        ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = "#fff";
        ctx.strokeRect(b.x * view.s + view.x - 6, b.y * view.s + view.y - 6, b.w * view.s + 12, b.h * view.s + 12);
        ctx.setLineDash([]);
      }
      points.forEach(p => {
        ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = "#b88a3d"; ctx.stroke();
      });
    }
    paintLoupe(node, ratio);
  };
  // A finger hides exactly the joint it is pointing at, so show it enlarged.
  const paintLoupe = (from: HTMLCanvasElement, ratio: number) => {
    const node = loupe.current, at = finger.current;
    if (!node) return;
    if (!at) { node.style.display = "none"; return; }
    const ctx = node.getContext("2d");
    if (!ctx) return;
    const px = LOUPE * 2, area = LOUPE / 2.2;
    if (node.width !== px) { node.width = px; node.height = px; }
    node.style.display = "block";
    const left = !(at.x < LOUPE + 40 && at.y < LOUPE + 60);
    node.style.left = left ? "10px" : "auto"; node.style.right = left ? "auto" : "10px";
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, px, px);
    ctx.drawImage(from, (at.x - area / 2) * ratio, (at.y - area / 2) * ratio, area * ratio, area * ratio, 0, 0, px, px);
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(px / 2 - 14, px / 2); ctx.lineTo(px / 2 + 14, px / 2); ctx.moveTo(px / 2, px / 2 - 14); ctx.lineTo(px / 2, px / 2 + 14); ctx.stroke();
  };
  const latestPaint = useRef(paint);
  const queued = useRef(0);
  const repaint = () => { if (!queued.current) queued.current = requestAnimationFrame(() => { queued.current = 0; latestPaint.current(); }); };
  useLayoutEffect(() => { latestPaint.current = paint; paint(); });
  useEffect(() => () => { if (queued.current) cancelAnimationFrame(queued.current); }, []);

  // ---- pointer ------------------------------------------------------------
  const local = (event: { clientX: number; clientY: number }): Pt => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const toFrame = (p: Pt): Pt => ({ x: (p.x - view.x) / view.s, y: (p.y - view.y) / view.s });
  const inFrame = (p: Pt) => clampToFrame(toFrame(p), { w: frame!.width, h: frame!.height });
  const gapAndMiddle = () => {
    const [a, b] = [...pointers.current.values()];
    return { gap: Math.max(1, dist(a, b)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  const onDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!frame || note || (event.pointerType === "mouse" && event.button > 1)) return;
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic pointers */ }
    const at = local(event);
    pointers.current.set(event.pointerId, at);
    setTouched(true); setDragging(true);
    if (pointers.current.size === 2) {
      // A second finger means "zoom": whatever the first one started was not a mark.
      if (gesture.current?.type === "angle" && angle.current) {
        const pts = angle.current.pts.slice(0, -1);
        if (pts.length) { angle.current = { ...angle.current, pts }; setAnglePoints(pts.length); } else dropAngle();
      }
      live.current = null; finger.current = null;
      gesture.current = { type: "pinch", view, ...gapAndMiddle() };
      repaint();
      return;
    }
    if (pointers.current.size > 2) return;
    const touch = event.pointerType !== "mouse", reach = touch ? 24 : 12;
    const p = inFrame(at), full = { w: frame.width, h: frame.height };
    const loupeFor = () => { if (touch) finger.current = at; };
    if (event.button === 1) gesture.current = { type: "pan", view, start: at };
    else if (tool === "move") {
      const index = selected ? handles(selected).findIndex(h => dist({ x: h.x * view.s + view.x, y: h.y * view.s + view.y }, at) <= reach) : -1;
      if (selected && index >= 0) { gesture.current = { type: "handle", original: selected, index }; loupeFor(); }
      else {
        const hit = hitTest(hist.now, toFrame(at), full, reach / 2 / view.s);
        if (hit) { if (hit.id !== selectedId) select(hit); gesture.current = { type: "move", original: hit, start: toFrame(at) }; }
        else { setSelectedId(null); gesture.current = { type: "pan", view, start: at }; }
      }
    } else if (tool === "text") gesture.current = { type: "tap", at: p };
    else if (tool === "angle") {
      const pts = [...(angle.current?.pts || []), p];
      angle.current = { id: angle.current?.id || newShapeId(), kind: "angle", pts, color: style.color, size: style.size, dash: style.dash };
      gesture.current = { type: "angle", index: pts.length - 1 }; loupeFor();
    } else {
      const shape: Shape = { id: newShapeId(), kind: tool, pts: tool === "pen" ? [p] : [p, p], color: style.color, size: style.size, dash: style.dash };
      gesture.current = { type: "draw", shape, start: at }; live.current = { shape }; loupeFor();
    }
    repaint();
  };

  const onMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(event.pointerId) || !frame) return;
    const at = local(event);
    pointers.current.set(event.pointerId, at);
    const g = gesture.current;
    if (!g) return;
    if (finger.current) finger.current = at;
    const p = inFrame(at);
    if (g.type === "pinch") {
      if (pointers.current.size < 2) return;
      const now = gapAndMiddle();
      const s = g.view.s * now.gap / g.gap;
      setZoom(settle({ s, x: now.mid.x - (g.mid.x - g.view.x) * s / g.view.s, y: now.mid.y - (g.mid.y - g.view.y) * s / g.view.s }));
    } else if (g.type === "pan") setZoom(settle({ s: g.view.s, x: g.view.x + at.x - g.start.x, y: g.view.y + at.y - g.start.y }));
    else if (g.type === "draw") {
      const { shape } = g;
      if (shape.kind === "pen") {
        // Every in-between point the phone recorded keeps fast strokes round.
        const steps = event.nativeEvent.getCoalescedEvents?.() || [];
        for (const step of steps.length ? steps : [event.nativeEvent]) {
          const q = inFrame(local(step));
          if (dist(q, shape.pts[shape.pts.length - 1]) * view.s > 1.5) shape.pts.push(q);
        }
      } else if (event.shiftKey && (shape.kind === "arrow" || shape.kind === "line")) shape.pts = [shape.pts[0], snapPoint(shape.pts[0], p)];
      else shape.pts = [shape.pts[0], p];
    } else if (g.type === "angle" && angle.current) angle.current = { ...angle.current, pts: angle.current.pts.map((q, i) => (i === g.index ? p : q)) };
    else if (g.type === "handle") live.current = { shape: dragHandle(g.original, g.index, p), replaces: g.original.id };
    else if (g.type === "move") {
      const q = toFrame(at);
      if (live.current || dist(q, g.start) * view.s > 4) live.current = { shape: moveShape(g.original, q.x - g.start.x, q.y - g.start.y), replaces: g.original.id };
    }
    repaint();
  };

  const onUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.delete(event.pointerId) || !frame) return;
    const g = gesture.current;
    if (pointers.current.size) { if (g?.type !== "pinch") return; gesture.current = null; return; }
    gesture.current = null; finger.current = null; setDragging(false);
    const full = { w: frame.width, h: frame.height };
    const change = live.current; live.current = null;
    const cancelled = event.type === "pointercancel";
    if (cancelled || !g) { if (g?.type === "angle") dropAngle(); repaint(); return; }
    if (g.type === "draw") {
      const at = local(event);
      if (isWorthKeeping(g.shape, full) && dist(at, g.start) + (g.shape.kind === "pen" ? g.shape.pts.length : 0) > 6) commit([...hist.now, g.shape]);
      else { const hit = hitTest(hist.now, toFrame(at), full, 12 / view.s); if (hit) select(hit); }
    } else if (g.type === "angle" && angle.current) {
      if (angle.current.pts.length === 3) { const shape = angle.current; dropAngle(); if (isWorthKeeping(shape, full)) commit([...hist.now, shape]); }
      else setAnglePoints(angle.current.pts.length);
    } else if (g.type === "tap") {
      const hit = hitTest(hist.now.filter(shape => shape.kind === "text"), g.at, full, 4 / view.s);
      setNote(hit ? { id: hit.id, at: hit.pts[0], value: hit.text || "" } : { at: g.at, value: "" });
    } else if (change?.replaces) commit(hist.now.map(shape => (shape.id === change.replaces ? change.shape : shape)));
    repaint();
  };
  // React's wheel listener is passive; zooming must stop the page scrolling.
  const onWheel = useRef<(event: WheelEvent) => void>(() => {});
  useEffect(() => { onWheel.current = event => { event.preventDefault(); if (frame) setZoom(zoomAt(local(event), Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018)))); }; });
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const handler = (event: WheelEvent) => onWheel.current(event);
    node.addEventListener("wheel", handler, { passive: false });
    return () => node.removeEventListener("wheel", handler);
  }, []);

  // ---- closing, saving, keyboard -------------------------------------------
  const askClose = () => { if (dirty) setConfirmClose(true); else onClose(); };
  const done = async () => {
    if (!frame || saving || seeking) return;
    setSaving(true); setProblem("");
    try { onDone(await exportMarkup(frame, hist.now), { frame, shapes: hist.now, time }); }
    catch { setProblem("fmkExportError"); setSaving(false); }
  };
  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = event => {
      const typing = (event.target as HTMLElement | null)?.closest?.("input:not([type=range]), textarea");
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        if (note) setNote(null); else if (confirmClose) setConfirmClose(false); else if (angle.current) { dropAngle(); repaint(); } else if (selectedId) setSelectedId(null); else askClose();
        return;
      }
      if (event.key === "Tab" && root.current) {
        // Keep the keyboard inside the editor; the page behind is covered.
        const stops = Array.from(root.current.querySelectorAll<HTMLElement>("button:not(:disabled), input")).filter(node => node.offsetParent !== null);
        const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
        if (stops.length && (document.activeElement === edge || !root.current.contains(document.activeElement))) { event.preventDefault(); (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus(); }
        return;
      }
      if (typing || confirmClose) return;
      const command = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
      if (command && key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if (command && key === "y") { event.preventDefault(); redo(); return; }
      if (command || event.altKey) return;
      if ((event.key === "Delete" || event.key === "Backspace") && selected) { event.preventDefault(); remove(); return; }
      if (event.key === "," || event.key === ".") { void goTo(time + (event.key === "," ? -FRAME_STEP : FRAME_STEP)); return; }
      const found = TOOLS.find(item => item.key === key);
      if (found) { event.preventDefault(); pick(found.tool); }
    };
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus();
    // No second scrollbar from the review page behind.
    const page = document.documentElement, overflow = page.style.overflow;
    page.style.overflow = "hidden";
    const handler = (event: KeyboardEvent) => onKey.current(event);
    window.addEventListener("keydown", handler, true);
    return () => { page.style.overflow = overflow; window.removeEventListener("keydown", handler, true); before?.focus?.(); };
  }, []);

  const hint = tool === "angle" ? `fmkHintAngle${anglePoints + 1}` : !touched ? "fmkHintStart" : tool === "text" ? "fmkHintText" : tool === "spot" && !hist.now.some(s => s.kind === "spot") ? "fmkHintSpot" : tool === "move" && !selected ? "fmkHintMove" : "";
  const pillAt = selected && frame && !dragging ? (() => {
    const b = bounds(selected, { w: frame.width, h: frame.height });
    const top = b.y * view.s + view.y, bottom = (b.y + b.h) * view.s + view.y;
    const y = top > 64 ? top - 60 : bottom + 64 < size.h ? bottom + 16 : 10;
    return { left: Math.max(78, Math.min(size.w - 78, (b.x + b.w / 2) * view.s + view.x)), top: y };
  })() : null;
  const zhUi = i18n.language.startsWith("zh");

  return <PortalToApp>
    <div className="fmk" ref={root} style={{ "--ratio": frame ? frame.width / frame.height : 9 / 16 } as CSSProperties} role="dialog" aria-modal="true" aria-label={`${t("fmkTitle")}: ${title}`} tabIndex={-1}>
      <header className="fmkTop">
        <button type="button" className="fmkIcon" aria-label={t("fmkClose")} title={t("fmkClose")} onClick={askClose}><X aria-hidden="true" /></button>
        <div className="fmkName"><strong>{title}</strong></div>
        <button type="button" className="fmkIcon" aria-label={t("fmkUndo")} title={`${t("fmkUndo")} (Ctrl+Z)`} disabled={!hist.past.length && !anglePoints} onClick={undo}><Undo2 aria-hidden="true" /></button>
        <button type="button" className="fmkIcon" aria-label={t("fmkRedo")} title={`${t("fmkRedo")} (Ctrl+Shift+Z)`} disabled={!hist.future.length} onClick={redo}><Redo2 aria-hidden="true" /></button>
        <button type="button" className="fmkDone" disabled={!frame || saving || seeking} onClick={done}>{t(saving ? "fmkSaving" : "fmkDone")}</button>
      </header>

      <div className="fmkStage" ref={stage}>
        <canvas ref={canvas} className={`fmkCanvas fmkCanvas--${tool}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={event => event.preventDefault()}
          onDoubleClick={() => { if (selected?.kind === "text") setNote({ id: selected.id, at: selected.pts[0], value: selected.text || "" }); }} />
        <canvas ref={loupe} className="fmkLoupe" aria-hidden="true" />
        {!frame && !problem && <p className="fmkStatus" role="status">{t("fmkLoading")}</p>}
        {problem && <p className="fmkStatus fmkStatus--bad" role="alert">{t(problem)}</p>}
        {hint && frame && !dragging && !note && <p className="fmkHint">{t(hint)}</p>}
        {zoom && <button type="button" className="fmkFit" onClick={() => setZoom(null)}><Maximize aria-hidden="true" />{Math.round(view.s / fitted.s * 100)}%<span className="fmkSr">{t("fmkFit")}</span></button>}
        {pillAt && selected && <div className="fmkPill" style={pillAt}>
          {selected.kind === "text" && <button type="button" aria-label={t("fmkEditText")} title={t("fmkEditText")} onClick={() => setNote({ id: selected.id, at: selected.pts[0], value: selected.text || "" })}><PencilLine aria-hidden="true" /></button>}
          <button type="button" aria-label={t("fmkDuplicate")} title={t("fmkDuplicate")} onClick={duplicate}><Copy aria-hidden="true" /></button>
          <button type="button" aria-label={t("fmkDelete")} title={t("fmkDelete")} onClick={remove}><Trash2 aria-hidden="true" /></button>
        </div>}
      </div>

      {duration > 0 && <div className="fmkFrames" role="group" aria-label={t("fmkFrame")}>
        <button type="button" aria-label={t("fmkBackHalf")} title={t("fmkBackHalf")} onClick={() => void goTo(time - 0.5)}><ChevronsLeft aria-hidden="true" /></button>
        <button type="button" aria-label={t("fmkBackFrame")} title={t("fmkBackFrame")} onClick={() => void goTo(time - FRAME_STEP)}><ChevronLeft aria-hidden="true" /></button>
        <input type="range" style={{ "--at": `${Math.min(100, time / Math.max(0.01, duration - 0.04) * 100)}%` } as CSSProperties} aria-label={t("fmkFrame")} aria-valuetext={clock(time)} min={0} max={Math.max(0.01, duration - 0.04)} step={0.01} value={Math.min(time, duration)} onChange={event => void goTo(Number(event.target.value))} />
        <button type="button" aria-label={t("fmkNextFrame")} title={t("fmkNextFrame")} onClick={() => void goTo(time + FRAME_STEP)}><ChevronRight aria-hidden="true" /></button>
        <button type="button" aria-label={t("fmkNextHalf")} title={t("fmkNextHalf")} onClick={() => void goTo(time + 0.5)}><ChevronsRight aria-hidden="true" /></button>
        <time>{clock(time)}</time>
      </div>}

      <div className="fmkDock">
        <div className="fmkStyles" role="group" aria-label={t("fmkStyle")}>
          {MARKUP_COLORS.map((color, i) => <button type="button" key={color} className="fmkColor" aria-label={t(COLOR_NAMES[i])} title={t(COLOR_NAMES[i])} aria-pressed={style.color === color} onClick={() => restyle({ color })}><i style={{ background: color }} /></button>)}
          <b className="fmkRule" aria-hidden="true" />
          {SIZE_NAMES.map(([value, name]) => <button type="button" key={value} className="fmkSize" aria-label={t(name)} title={t(name)} aria-pressed={style.size === value} onClick={() => restyle({ size: value })}><i style={{ height: value * 3 }} /></button>)}
          <button type="button" className="fmkSize fmkDash" aria-label={t("fmkDash")} title={t("fmkDash")} aria-pressed={style.dash} onClick={() => restyle({ dash: !style.dash })}><i /></button>
        </div>
        <div className="fmkTools" role="group" aria-label={t("fmkTools")}>
          {TOOLS.map(({ tool: value, key, label, Icon }) => <button type="button" key={value} aria-pressed={tool === value} title={`${t(label)} (${key.toUpperCase()})`} onClick={() => pick(value)}><Icon aria-hidden="true" /><em>{t(label)}</em></button>)}
        </div>
      </div>

      {note && <form className="fmkNote" onSubmit={event => { event.preventDefault(); saveNote(); }}>
        <label><span>{t("fmkTextLabel")}</span>
          <input autoFocus maxLength={80} value={note.value} placeholder={t("fmkTextPlaceholder")} onChange={event => setNote({ ...note, value: event.target.value })} /></label>
        <div className="fmkChips">
          {["✓", "✗", "1", "2", "3"].map(mark => <button type="button" key={mark} onClick={() => setNote({ ...note, value: note.value + mark })}>{mark}</button>)}
          {MARKUP_CUES.map(cue => <button type="button" key={cue.en} onClick={() => setNote({ ...note, value: `${note.value.trim()}${note.value.trim() ? " " : ""}${cueZh ? cue.zh : cue.en}` })}>{cueZh ? cue.zh : cue.en}{cueZh !== zhUi && <small>{zhUi ? cue.zh : cue.en}</small>}</button>)}
        </div>
        <footer>
          <div className="fmkCueLanguage" role="group" aria-label={t("fmkCueLanguage")}>
            {[true, false].map(zh => <button type="button" key={String(zh)} aria-pressed={cueZh === zh} onClick={() => { setCueZh(zh); try { localStorage.setItem(CUE_KEY, zh ? "zh" : "en"); } catch { /* this drawing only */ } }}>{zh ? "中文" : "EN"}</button>)}
          </div>
          <button type="button" className="fmkPlain" onClick={() => setNote(null)}>{t("fmkTextCancel")}</button>
          <button type="submit" className="fmkDone">{t(note.id ? "fmkDone" : "fmkTextAdd")}</button>
        </footer>
      </form>}

      {confirmClose && <div className="fmkConfirm" role="alertdialog" aria-label={t("fmkDiscardTitle")}>
        <div><strong>{t("fmkDiscardTitle")}</strong>
          <button type="button" className="fmkPlain" onClick={onClose}>{t("fmkDiscard")}</button>
          <button type="button" autoFocus className="fmkDone" onClick={() => setConfirmClose(false)}>{t("fmkKeep")}</button></div>
      </div>}
    </div>
  </PortalToApp>;
}
