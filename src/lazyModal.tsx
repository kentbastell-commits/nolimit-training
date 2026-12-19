import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import PortalToApp from "./PortalToApp";
import "./lazyModal.css";

/* Modals, drawers and menus are separate chunks fetched on the first click.
   With a null fallback a slow or stalled download made that click look dead:
   nothing rendered and nothing said why (2026-12-19, "Create Exercise" from
   abroad). Two guards live here:
   1. every lazy modal shows a small non-blocking notice while its chunk loads;
   2. warmLazyModals() puts the chunk files in the browser's HTTP cache once
      the coach console is idle, so the click normally needs no network.

   The warm-up deliberately uses fetch(), never import(). A failed import()
   is remembered by the page: the next click then reloads the tab, or (when
   only the stylesheet failed) opens the modal unstyled. A failed fetch()
   leaves nothing behind. */

type Loader<P> = () => Promise<{ default: ComponentType<P> }>;

const loaders: Array<() => Promise<unknown>> = [];

export function LazyModalNotice() {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <PortalToApp>
      <div className="lazyModalNotice" role="status" aria-live="polite">
        {t(slow ? "lazyModalSlow" : "lazyModalLoading")}
      </div>
    </PortalToApp>
  );
}

export function lazyModal<P extends object>(loader: Loader<P>) {
  loaders.push(loader);
  const Lazy = lazy(loader);
  return function LazyModal(props: P) {
    return (
      <Suspense fallback={<LazyModalNotice />}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}

/* In a production build a loader reads import(`./ExerciseModal-<hash>.js`)
   and the entry chunk lists every asset path, stylesheets included. Returns
   the files one modal needs; nothing when the shape is not recognised (dev
   server, or a bundler change), which simply means no warm-up. */
const CHUNK_IMPORT = /import\(\s*["'`]\.\/(([A-Za-z0-9_$]+)-[A-Za-z0-9_-]+\.js)["'`]\s*\)/;
export function chunkFilesFor(loaderSource: string, entrySource: string): string[] {
  const match = CHUNK_IMPORT.exec(loaderSource);
  if (!match) return [];
  const [, script, name] = match;
  const styles = entrySource.match(new RegExp(`assets/${name.replace(/\$/g, "\\$")}-[A-Za-z0-9_-]+\\.css`, "g")) || [];
  return [...new Set([`assets/${script}`, ...styles])];
}

async function quietFetch(url: string, options?: RequestInit) {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), 20000);
  try {
    const response = await fetch(url, { ...options, signal: abort.signal });
    return response.ok ? await response.text() : "";
  } catch {
    return "";
  } finally {
    window.clearTimeout(timer);
  }
}

let warmed = false;
/* Best-effort, one file at a time. `entryUrl` is this module's own URL: in a
   build that is the entry chunk under /assets/. */
export async function warmLazyModals(entryUrl: string = import.meta.url) {
  if (warmed) return;
  warmed = true;
  if (!/\/assets\/[^/]+\.js(\?|$)/.test(entryUrl)) return;
  const entry = await quietFetch(entryUrl, { cache: "force-cache" });
  if (!entry) return;
  const files = new Set(loaders.flatMap(loader => chunkFilesFor(String(loader), entry)));
  for (const file of files) await quietFetch(new URL(`/${file}`, entryUrl).href);
}
