import { Suspense, lazy, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import PortalToApp from "./PortalToApp";
import { MAX_MARKUPS, removeMarkup, retryMarkup, saveMarkup, useMarkupDraft, type MarkupDoc, type MarkupItem } from "./markupDrafts";
import type { MarkupSource } from "./FrameMarkup";
import "./MarkupReply.css";

const FrameMarkup = lazy(() => import("./FrameMarkup"));
const NO_PICTURES: string[] = [];

/** What the athlete (and the coach, after sending) sees under a clip. */
export function MarkupPictures({ urls = NO_PICTURES }: { urls?: string[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  if (!urls.length) return null;
  return <div className="markupPictures" role="group" aria-label={t("fmkPictures")}>
    {urls.map((url, i) => <button type="button" key={url} aria-label={t("fmkEnlarge", { number: i + 1 })} onClick={() => setOpen(i)}><img src={url} alt={t("fmkPicture", { number: i + 1 })} loading="lazy" /></button>)}
    {open !== null && <MarkupViewer urls={urls} index={Math.min(open, urls.length - 1)} onIndex={setOpen} onClose={() => setOpen(null)} />}
  </div>;
}

function MarkupViewer({ urls, index, onIndex, onClose }: { urls: string[]; index: number; onIndex: (next: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [big, setBig] = useState(false);
  useEffect(() => { setBig(false); }, [index]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
      if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (event.key === "ArrowRight" && index < urls.length - 1) onIndex(index + 1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [index, urls.length, onClose, onIndex]);
  return <PortalToApp><div className="markupViewer" role="dialog" aria-modal="true" aria-label={t("fmkPicture", { number: index + 1 })}>
    <div className={`markupViewerStage${big ? " markupViewerStage--big" : ""}`} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <img src={urls[index]} alt={t("fmkPicture", { number: index + 1 })} onClick={() => setBig(value => !value)} />
    </div>
    <button type="button" autoFocus className="markupViewerClose" aria-label={t("fmkViewerClose")} onClick={onClose}><X aria-hidden="true" /></button>
    {urls.length > 1 && <>
      <button type="button" className="markupViewerStep markupViewerStep--back" aria-label={t("fmkPrevious")} disabled={index === 0} onClick={() => onIndex(index - 1)}><ChevronLeft aria-hidden="true" /></button>
      <button type="button" className="markupViewerStep markupViewerStep--next" aria-label={t("fmkNext")} disabled={index === urls.length - 1} onClick={() => onIndex(index + 1)}><ChevronRight aria-hidden="true" /></button>
    </>}
  </div></PortalToApp>;
}

/** Pictures waiting to go out with this clip's reply, plus the editor itself. */
export default function MarkupReply({ recordId, sent = NO_PICTURES, title, source, onSourceDone }: {
  recordId: string; sent?: string[]; title: string; source: MarkupSource | null; onSourceDone: () => void;
}) {
  const { t } = useTranslation();
  const draft = useMarkupDraft(recordId);
  const [editing, setEditing] = useState<MarkupItem | null>(null);
  const [tooMany, setTooMany] = useState(false);
  const full = (draft?.length ?? sent.length) >= MAX_MARKUPS;
  useEffect(() => {
    if (source && full) { setTooMany(true); onSourceDone(); }
    if (!full) setTooMany(false);
  }, [source, full, onSourceDone]);
  const close = () => { setEditing(null); onSourceDone(); };
  const finish = (blob: Blob, doc: MarkupDoc) => { saveMarkup(recordId, sent, blob, doc, editing?.id); close(); };
  // Pictures already sent with this reply stay removable: the first change
  // turns the whole list into a draft.
  const shown = draft || sent.map((url): MarkupItem => ({ id: url, url, state: "ready", preview: url }));
  return <>
    {shown.length > 0 || draft ? <div className={`markupDraft${draft ? "" : " markupDraft--sent"}`} role="group" aria-label={t("fmkPictures")}>
      <div className="markupDraftRow">{shown.map((item, i) => <figure key={item.id} className={`markupDraftItem markupDraftItem--${item.state}`}>
        {item.doc
          ? <button type="button" className="markupDraftOpen" aria-label={t("fmkEdit", { number: i + 1 })} onClick={() => setEditing(item)}><img src={item.preview} alt="" /></button>
          : <MarkupPictures urls={[item.preview]} />}
        <button type="button" className="markupDraftRemove" aria-label={t("fmkRemove", { number: i + 1 })} onClick={() => removeMarkup(recordId, sent, item.id)}><X aria-hidden="true" /></button>
        {item.state === "uploading" && <figcaption role="status">{t("fmkUploading")}</figcaption>}
        {item.state === "failed" && <figcaption role="alert">{t("fmkFailed")} <button type="button" onClick={() => retryMarkup(recordId, item.id)}>{t("fmkRetry")}</button></figcaption>}
      </figure>)}</div>
      {draft && <p>{t(draft.length ? "fmkUnsent" : "fmkRemovedAll")}</p>}
      {tooMany && <p role="status">{t("fmkMax")}</p>}
    </div> : null}
    {((source && !full) || editing) && <Suspense fallback={null}><FrameMarkup key={editing?.id || "new"} source={editing ? undefined : source!} doc={editing?.doc} title={title} onDone={finish} onClose={close} /></Suspense>}
  </>;
}
