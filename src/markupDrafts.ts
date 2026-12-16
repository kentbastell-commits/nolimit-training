import { useSyncExternalStore } from "react";
import type { Shape } from "./markupShapes";

// Pictures the coach drew for a reply that is not sent yet, per clip. They
// upload as soon as "Done" is tapped, so Send is instant, and the uploaded
// addresses survive a reload or a phone call (like the typed reply drafts).
// No draft = "untouched": the reply keeps whatever pictures it already has.

export type MarkupDoc = { frame: HTMLCanvasElement; shapes: Shape[]; time: number };
export type MarkupItem = {
  id: string;
  url?: string;
  state: "uploading" | "ready" | "failed";
  preview: string;
  /** Only while this tab is open: lets the coach reopen and change the drawing. */
  doc?: MarkupDoc;
  blob?: Blob;
};

export const MAX_MARKUPS = 8;
const KEY = "nl-markup-drafts";
const drafts = new Map<string, MarkupItem[]>();
const listeners = new Set<() => void>();
const fromUrl = (url: string): MarkupItem => ({ id: url, url, state: "ready", preview: url });

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, unknown>;
  for (const [id, urls] of Object.entries(saved))
    if (Array.isArray(urls)) drafts.set(id, urls.filter((u): u is string => typeof u === "string").slice(0, MAX_MARKUPS).map(fromUrl));
} catch { /* private mode or damaged entry: start clean */ }

function publish() {
  try {
    const saved = [...drafts].map(([id, items]) => [id, items.flatMap(item => (item.url ? [item.url] : []))] as const);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(saved.slice(-60))));
  } catch { /* the pictures still work until the tab closes */ }
  listeners.forEach(fn => fn());
}
function patch(recordId: string, id: string, change: Partial<MarkupItem>) {
  const items = drafts.get(recordId);
  if (!items?.some(item => item.id === id)) return;
  drafts.set(recordId, items.map(item => (item.id === id ? { ...item, ...change } : item)));
  publish();
}

export async function uploadMarkup(blob: Blob): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 120_000);
  try {
    const response = await fetch("/api/uploadFormVideoFile?kind=markup&name=markup.jpg", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob, signal: abort.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.url) throw new Error("upload");
    return String(data.url);
  } finally { clearTimeout(timer); }
}
function send(recordId: string, item: MarkupItem) {
  if (!item.blob) return;
  const blob = item.blob;
  // A second edit while the first is still going up must win, whichever lands last.
  const current = () => drafts.get(recordId)?.find(x => x.id === item.id)?.blob === blob;
  uploadMarkup(blob).then(
    url => { if (current()) patch(recordId, item.id, { url, state: "ready", blob: undefined }); },
    () => { if (current()) patch(recordId, item.id, { state: "failed" }); },
  );
}

/** `sent` = the pictures already on this reply; the first change starts from them. */
export function saveMarkup(recordId: string, sent: string[], blob: Blob, doc: MarkupDoc, replaceId?: string) {
  const items = drafts.get(recordId) || sent.map(fromUrl);
  const old = items.find(item => item.id === replaceId);
  const item: MarkupItem = { id: old?.id || `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, url: old?.url, state: "uploading", preview: URL.createObjectURL(blob), doc, blob };
  drafts.set(recordId, old ? items.map(x => (x.id === old.id ? item : x)) : [...items, item].slice(0, MAX_MARKUPS));
  publish();
  send(recordId, item);
}
export function removeMarkup(recordId: string, sent: string[], id: string) {
  const next = (drafts.get(recordId) || sent.map(fromUrl)).filter(item => item.id !== id);
  // Back to what was already sent (usually nothing): no draft left to send.
  if (next.length === sent.length && next.every((item, i) => item.url === sent[i] && item.state === "ready")) drafts.delete(recordId);
  else drafts.set(recordId, next);
  publish();
}
export function retryMarkup(recordId: string, id: string) {
  const item = drafts.get(recordId)?.find(x => x.id === id);
  if (!item?.blob) return;
  patch(recordId, id, { state: "uploading" });
  send(recordId, item);
}

/** What a reply should save: undefined = leave the pictures alone. */
export function markupImagesFor(recordId: string): string[] | undefined {
  return drafts.get(recordId)?.flatMap(item => (item.url ? [item.url] : []));
}
/** After a successful send. A picture finished in the meantime stays a draft. */
export function clearSentMarkup(recordId: string, sent: string[] | undefined) {
  if (!sent) return;
  const items = drafts.get(recordId);
  if (!items || items.some(item => item.state !== "ready") || items.map(item => item.url).join() !== sent.join()) return;
  drafts.delete(recordId);
  publish();
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const NONE: MarkupItem[] = [];
export function useMarkupDraft(recordId: string): MarkupItem[] | undefined {
  return useSyncExternalStore(subscribe, () => drafts.get(recordId));
}
/** Some picture for these clips is still going up, or failed to. */
export function useMarkupPending(recordIds: string[]): "uploading" | "failed" | "" {
  return useSyncExternalStore(subscribe, () => {
    const states = recordIds.flatMap(id => (drafts.get(id) || NONE).map(item => item.state));
    return states.includes("failed") ? "failed" : states.includes("uploading") ? "uploading" : "";
  });
}
