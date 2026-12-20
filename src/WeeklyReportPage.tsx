// Coach console: weekly training reports. One athlete, one training week, in
// the team office's bilingual format. Three ways to fill it, all editable:
// type it, pull the week's recorded training from the app, or have AI draft
// each part from the coach's own notes.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowLeft, ArrowUp, Eye, FileText, Plus, Printer, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import PortalToApp from "./PortalToApp";
import { coachingDate, coachingToday } from "./coachingCalendar";
import {
  AI_PARTS, addDays, block, blocksText, buildLoadRows, buildMetricChanges, buildStrengthChanges, buildWeekSessions,
  isDay, loadBlocks, longDateEn, metricBlocks, newReportDoc, normalizeDoc, partBlocks, partHasContent, rangeEn, rangeZh,
  replacePart, reportAthleteNames, reportBodyHtml, reportFileName, reportPrintHtml, reportWordHtml, REPORT_CSS, sessionsToBlocks, signedPct,
  tableRows, totalLoad, upsertOptionalPart, weekDataText, weekStartOf,
  type AiPart, type MetricChange, type ReportBlock, type ReportBlockType, type ReportDoc, type ReportHeader,
} from "./weeklyReport";
import "./WeeklyReportPage.css";

type ReportMeta = { reportId: string; clientId: string | null; athleteName: string | null; weekStart: string; weekEnd: string; title: string | null; updatedAt: number };
type Stored = ReportMeta & { content: unknown };
type ClientLike = { id: string; clientCode: string; name: string; coachAlias?: string };
type WeekData = { status: "idle" | "loading" | "ready" | "failed"; workouts: any[]; details: Record<string, any[]>; logs: any[]; videos: any[]; metrics: any[]; workload: any[] };
const NO_DATA: WeekData = { status: "idle", workouts: [], details: {}, logs: [], videos: [], metrics: [], workload: [] };
const BLOCK_TYPES: ReportBlockType[] = ["paragraph", "list", "day", "subheading", "section", "table"];
const lineCount = (value: string) => value.split(/\r?\n/).filter((line) => line.trim()).length;

async function api(path: string, init?: RequestInit, timeoutMs = 30_000): Promise<any> {
  // Browser fetch has no timeout of its own: a hung request would leave the
  // page on "Saving…" forever (CLAUDE.md #35).
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(path, { ...init, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data?.message || data?.error || `HTTP ${response.status}`), { status: response.status, code: data?.code });
    return data;
  } finally {
    clearTimeout(timer);
  }
}
const postJson = (path: string, body: unknown, timeoutMs?: number) =>
  api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, timeoutMs);

function AutoTextarea({ value, onChange, placeholder, ariaLabel, rows = 2, lang }: {
  value: string; onChange: (next: string) => void; placeholder?: string; ariaLabel: string; rows?: number; lang?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return <textarea ref={ref} rows={rows} lang={lang} aria-label={ariaLabel} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />;
}

export default function WeeklyReportPage({ clients, coachName, notify }: {
  clients: ClientLike[]; coachName: string; notify: (message: string, type?: "info" | "success" | "error") => void;
}) {
  const { t, i18n } = useTranslation();
  const zhUi = i18n.language.startsWith("zh");

  // ------------------------------------------------------------- list ----
  const [reports, setReports] = useState<ReportMeta[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "failed">("loading");
  const loadReports = useCallback(async () => {
    setListState("loading");
    try {
      const data = await api("/api/weeklyReports");
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setListState("ready");
    } catch {
      setListState("failed");
    }
  }, []);
  useEffect(() => { void loadReports(); }, [loadReports]);

  const today = coachingToday();
  const [creating, setCreating] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [draftClient, setDraftClient] = useState("");
  const [draftName, setDraftName] = useState("");
  const [draftNameZh, setDraftNameZh] = useState("");
  const [draftFrom, setDraftFrom] = useState(() => weekStartOf(today));
  const [draftTo, setDraftTo] = useState(today);
  // A select whose state is outside its options shows the first option while
  // holding nothing (CLAUDE.md #21): adopt the first athlete explicitly.
  useEffect(() => {
    if (draftClient === "__other") return;
    if (!clients.some((client) => client.clientCode === draftClient)) setDraftClient(clients[0]?.clientCode || "__other");
  }, [clients, draftClient]);

  // ----------------------------------------------------------- editor ----
  const [open, setOpen] = useState<Stored | null>(null);
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "failed" | "conflict">("saved");
  const docRef = useRef<ReportDoc | null>(null);
  docRef.current = doc;
  const openRef = useRef<Stored | null>(null);
  openRef.current = open;
  const savedJsonRef = useRef("");
  const saveInFlightRef = useRef(false);
  const saveAgainRef = useRef(false);

  const save = useCallback(async (): Promise<boolean> => {
    const current = docRef.current, meta = openRef.current;
    if (!current || !meta) return false;
    const json = JSON.stringify(current);
    if (json === savedJsonRef.current) { setSaveState("saved"); return true; }
    // Ref guard: a state flag re-renders too late to stop a second save.
    if (saveInFlightRef.current) { saveAgainRef.current = true; return false; }
    saveInFlightRef.current = true;
    setSaveState("saving");
    try {
      const data = await postJson("/api/weeklyReports", {
        reportId: meta.reportId, expectedUpdatedAt: meta.updatedAt, clientId: meta.clientId || "",
        athleteName: current.header.athleteEn || current.header.athleteZh, weekStart: meta.weekStart, weekEnd: meta.weekEnd,
        title: current.header.titleEn.split("\n").pop() || "", content: current,
      });
      savedJsonRef.current = json;
      if (openRef.current?.reportId === meta.reportId) {
        setOpen((previous) => (previous ? { ...previous, updatedAt: data.report.updatedAt, athleteName: data.report.athleteName } : previous));
        setSaveState(JSON.stringify(docRef.current) === json ? "saved" : "dirty");
      }
      return true;
    } catch (error: any) {
      setSaveState(error?.code === "reportChanged" ? "conflict" : "failed");
      return false;
    } finally {
      saveInFlightRef.current = false;
      if (saveAgainRef.current) { saveAgainRef.current = false; void save(); }
    }
  }, []);

  // Autosave shortly after typing stops; a failed save retries on the next edit.
  useEffect(() => {
    if (!doc || !open || saveState === "conflict") return;
    if (JSON.stringify(doc) === savedJsonRef.current) return;
    setSaveState((state) => (state === "saving" ? state : "dirty"));
    const timer = setTimeout(() => { void save(); }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);
  useEffect(() => {
    if (saveState === "saved") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const update = useCallback((change: (current: ReportDoc) => ReportDoc) => setDoc((current) => (current ? change(current) : current)), []);
  const setHeader = (name: keyof ReportHeader, value: string) => update((current) => ({ ...current, header: { ...current.header, [name]: value } }));
  const patchBlock = useCallback((id: string, patch: Partial<ReportBlock>) =>
    update((current) => ({ ...current, blocks: current.blocks.map((item) => (item.id === id ? { ...item, ...patch } : item)) })), [update]);

  const fallbackDoc = (meta: { weekStart: string; weekEnd: string; athleteName?: string | null }) =>
    newReportDoc({ from: meta.weekStart, to: meta.weekEnd, reportDate: today, athleteEn: meta.athleteName || "", coachEn: coachName });

  const openReport = async (reportId: string) => {
    try {
      const data = await api(`/api/weeklyReports?reportId=${encodeURIComponent(reportId)}`);
      const stored = data.report as Stored;
      const next = normalizeDoc(stored.content, fallbackDoc(stored));
      savedJsonRef.current = JSON.stringify(next);
      setDoc(next);
      setOpen(stored);
      // No Chinese name on file yet: show the heading fields so it gets typed once.
      setDetailsOpen(!next.header.athleteZh.trim());
      setSaveState("saved");
      setPartStatus({});
      setAiFor("");
      setShowData(false);
      setWeek(NO_DATA);
      window.scrollTo({ top: 0 });
    } catch {
      notify(t("wrLoadFailed"), "error");
    }
  };

  const createReport = async () => {
    if (createBusy) return;
    if (!isDay(draftFrom) || !isDay(draftTo) || draftTo < draftFrom) return;
    const client = clients.find((item) => item.clientCode === draftClient);
    let athleteEn = client ? client.name : draftName.trim();
    if (!athleteEn && !draftNameZh.trim()) return;
    setCreateBusy(true);
    try {
      // Carry the heading (team, titles, coach) over from the most recent
      // report: the same athlete's when there is one, otherwise any.
      const base = reports.find((report) => client && report.clientId === client.clientCode) || reports[0];
      let baseHeader: Partial<ReportHeader> | null = null;
      let zhName = draftNameZh.trim();
      if (base) {
        try {
          const previous = (await api(`/api/weeklyReports?reportId=${encodeURIComponent(base.reportId)}`)).report;
          const header = previous?.content?.header as Partial<ReportHeader> | undefined;
          if (header) {
            baseHeader = header;
            if (client && previous.clientId === client.clientCode) {
              if (!zhName) zhName = String(header.athleteZh || "");
              if (header.athleteEn?.trim()) athleteEn = header.athleteEn.trim();
            }
          }
        } catch {
          // the default heading is used instead
        }
      }
      const names = reportAthleteNames(athleteEn, zhName);
      const content = newReportDoc({ from: draftFrom, to: draftTo, reportDate: today, athleteEn: names.en, athleteZh: names.zh, coachEn: coachName, base: baseHeader });
      const data = await postJson("/api/weeklyReports", {
        clientId: client?.clientCode || "", athleteName: names.en || names.zh, weekStart: draftFrom, weekEnd: draftTo, title: "", content,
      });
      setCreating(false);
      setDraftName(""); setDraftNameZh("");
      void loadReports();
      await openReport(data.report.reportId);
    } catch (error: any) {
      notify(error?.message || t("wrSaveFailed"), "error");
    } finally {
      setCreateBusy(false);
    }
  };

  const deleteReport = async (report: ReportMeta) => {
    if (!window.confirm(t("wrDeleteConfirm", { name: report.athleteName || "—", dates: rangeEn(report.weekStart, report.weekEnd) }))) return;
    try {
      await api(`/api/weeklyReports?reportId=${encodeURIComponent(report.reportId)}`, { method: "DELETE" });
      setReports((current) => current.filter((item) => item.reportId !== report.reportId));
      notify(t("wrDeleted"), "success");
    } catch {
      notify(t("wrDeleteFailed"), "error");
    }
  };

  const closeEditor = async () => {
    if (saveState !== "saved" && saveState !== "conflict") await save();
    setOpen(null);
    setDoc(null);
    void loadReports();
  };

  // ------------------------------------------------------- week data ----
  const [week, setWeek] = useState<WeekData>(NO_DATA);
  const [showData, setShowData] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const weekRequestRef = useRef(0);
  const loadWeek = useCallback(async (meta: Stored) => {
    const code = meta.clientId || "";
    if (!code) { setWeek(NO_DATA); return; }
    const request = ++weekRequestRef.current;
    setWeek({ ...NO_DATA, status: "loading" });
    const q = encodeURIComponent(code);
    // Independent reads, independent outcomes: one failed list must not blank
    // the others (CLAUDE.md #74). Workouts are the one the tables need.
    const [workouts, logs, videos, metrics, workload] = await Promise.allSettled([
      api(`/api/workouts?clientCode=${q}`), api(`/api/workoutHistory?clientId=${q}&clientCode=${q}`), api(`/api/formVideos?clientId=${q}`),
      api(`/api/athleteMetrics?clientId=${q}&clientCode=${q}`), api(`/api/workloadLogs?clientId=${q}`),
    ]);
    if (weekRequestRef.current !== request) return; // a different report was opened meanwhile
    if (workouts.status === "rejected") { setWeek({ ...NO_DATA, status: "failed" }); return; }
    const list: any[] = Array.isArray(workouts.value.workouts) ? workouts.value.workouts : [];
    const inWeek = list.filter((workout) => !workout.isDraft && workout.programId)
      .filter((workout) => { const day = buildDay(workout.scheduledDate); return day >= meta.weekStart && day <= meta.weekEnd; });
    const details: Record<string, any[]> = {};
    await Promise.all(inWeek.map(async (workout) => {
      try {
        const data = await api(`/api/workoutDetails?programId=${encodeURIComponent(workout.programId)}&week=${encodeURIComponent(workout.week)}&day=${encodeURIComponent(workout.day)}&clientCode=${q}`);
        details[workout.id] = Array.isArray(data.exercises) ? data.exercises : [];
      } catch {
        details[workout.id] = []; // the session is still listed, without its exercises
      }
    }));
    if (weekRequestRef.current !== request) return;
    const value = (result: PromiseSettledResult<any>, key: string) => (result.status === "fulfilled" && Array.isArray(result.value[key]) ? result.value[key] : []);
    setWeek({ status: "ready", workouts: list, details, logs: value(logs, "logs"), videos: value(videos, "videos"), metrics: value(metrics, "metrics"), workload: value(workload, "logs") });
  }, []);
  useEffect(() => { if (open) void loadWeek(open); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open?.reportId]);

  const sessions = useMemo(() => (open && week.status === "ready"
    ? buildWeekSessions({ workouts: week.workouts, details: week.details, logs: week.logs, videos: week.videos, from: open.weekStart, to: open.weekEnd }) : []), [open, week]);
  const loadRows = useMemo(() => (open && week.status === "ready"
    ? buildLoadRows({ workouts: week.workouts, workload: week.workload, from: open.weekStart, to: open.weekEnd }) : []), [open, week]);
  const previousLoad = useMemo(() => {
    if (!open || week.status !== "ready") return 0;
    const days = Math.round((Date.parse(open.weekEnd) - Date.parse(open.weekStart)) / 86_400_000) + 1;
    return totalLoad(buildLoadRows({ workouts: week.workouts, workload: week.workload, from: addDays(open.weekStart, -days), to: addDays(open.weekStart, -1) }));
  }, [open, week]);
  const metricOptions = useMemo<MetricChange[]>(() => {
    if (!open || week.status !== "ready") return [];
    const namesCn: Record<string, string> = {};
    for (const list of Object.values(week.details)) for (const exercise of list) if (exercise.exerciseNameCn) namesCn[String(exercise.exerciseName).toLowerCase()] = exercise.exerciseNameCn;
    return [...buildMetricChanges(week.metrics, open.weekEnd), ...buildStrengthChanges(week.logs, open.weekStart, open.weekEnd, namesCn)];
  }, [open, week]);
  const [metricPick, setMetricPick] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // Default: whatever was measured during this week.
    if (!open) return;
    setMetricPick(Object.fromEntries(metricOptions.map((option) => [option.id, option.latest.date >= open.weekStart])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricOptions]);
  const dataText = useMemo(() => weekDataText(sessions, loadRows, previousLoad, metricOptions.filter((option) => metricPick[option.id])), [sessions, loadRows, previousLoad, metricOptions, metricPick]);

  // --------------------------------------------------------------- AI ----
  const [partStatus, setPartStatus] = useState<Record<string, "working" | "done" | "empty" | "failed" | "skipped">>({});
  const [drafting, setDrafting] = useState(false);
  const [busyBlock, setBusyBlock] = useState<Record<string, string>>({});
  const [aiFor, setAiFor] = useState("");
  const [aiText, setAiText] = useState("");
  const [updatingZh, setUpdatingZh] = useState<{ done: number; total: number } | null>(null);
  const people = () => [{ en: docRef.current?.header.athleteEn || "", zh: docRef.current?.header.athleteZh || "" }];
  const previousText = async (): Promise<string> => {
    const meta = openRef.current;
    if (!meta) return "";
    const earlier = reports.find((report) => report.reportId !== meta.reportId && report.weekStart < meta.weekStart
      && (meta.clientId ? report.clientId === meta.clientId : report.athleteName === meta.athleteName));
    if (!earlier) return "";
    try {
      const stored = (await api(`/api/weeklyReports?reportId=${encodeURIComponent(earlier.reportId)}`)).report;
      const old = normalizeDoc(stored.content, fallbackDoc(stored));
      return ["objectives", "summary", "plan"].map((key) => blocksText(partBlocks(old.blocks, key), "en")).filter(Boolean).join("\n");
    } catch {
      return "";
    }
  };
  const aiContext = (extra: Record<string, string> = {}) => {
    const current = docRef.current!;
    return { datesEn: current.header.datesEn, datesZh: current.header.datesZh, reportDateEn: current.header.reportDateEn, reportDateZh: current.header.reportDateZh, notes: current.notes, data: current.useData ? dataText : "", ...extra };
  };
  const aiError = (error: any) => notify(t("wrAiFailed", { reason: error?.name === "AbortError" ? "" : error?.message || "" }).trim(), "error");

  const draftOnePart = async (part: AiPart, previous: string, instruction = "") => {
    setPartStatus((status) => ({ ...status, [part]: "working" }));
    try {
      const current = blocksText(partBlocks(docRef.current!.blocks, part), "en");
      const data = await postJson("/api/weeklyReportAi", { action: "part", part, people: people(), context: aiContext({ previous: part === "sessions" ? "" : previous, current, instruction }) }, 58_000);
      const drafted: ReportBlock[] = (Array.isArray(data.blocks) ? data.blocks : []).map((item: any) => block(item.type, String(item.en || ""), String(item.zh || "")));
      if (!drafted.length) { setPartStatus((status) => ({ ...status, [part]: "empty" })); return; }
      // Functional update: several parts finish in any order.
      update((doc) => ({ ...doc, blocks: replacePart(doc.blocks, part, drafted) }));
      setPartStatus((status) => ({ ...status, [part]: "done" }));
    } catch (error: any) {
      setPartStatus((status) => ({ ...status, [part]: "failed" }));
      aiError(error);
    }
  };
  const draftParts = async (mode: "empty" | "all") => {
    const current = docRef.current;
    if (!current || drafting) return;
    if (!current.notes.trim() && !(current.useData && dataText.trim())) { notify(t("wrNeedNotes"), "error"); return; }
    if (mode === "all" && AI_PARTS.some((part) => partHasContent(current.blocks, part)) && !window.confirm(t("wrDraftAllConfirm"))) return;
    setDrafting(true);
    const targets = AI_PARTS.filter((part) => mode === "all" || !partHasContent(current.blocks, part));
    setPartStatus(Object.fromEntries(AI_PARTS.map((part) => [part, targets.includes(part) ? "working" : "skipped"])));
    try {
      const previous = await previousText();
      await Promise.all(targets.map((part) => draftOnePart(part, previous)));
    } finally {
      setDrafting(false);
    }
  };

  const translate = async (item: ReportBlock, target: "zh" | "en") => {
    const source = target === "zh" ? item.en : item.zh;
    if (!source.trim() || busyBlock[item.id]) return false;
    setBusyBlock((busy) => ({ ...busy, [item.id]: "translate" }));
    try {
      const data = await postJson("/api/weeklyReportAi", { action: "translate", text: source, target, kind: item.type, people: people() }, 58_000);
      patchBlock(item.id, target === "zh" ? { zh: String(data.text || ""), zhStale: false } : { en: String(data.text || "") });
      return true;
    } catch (error: any) {
      aiError(error);
      return false;
    } finally {
      setBusyBlock((busy) => { const next = { ...busy }; delete next[item.id]; return next; });
    }
  };
  const askAi = async (item: ReportBlock) => {
    const instruction = aiText.trim();
    if (!instruction || busyBlock[item.id]) return;
    setBusyBlock((busy) => ({ ...busy, [item.id]: "ai" }));
    try {
      const data = await postJson("/api/weeklyReportAi", { action: "block", block: { type: item.type, en: item.en, zh: item.zh }, people: people(), context: aiContext({ instruction }) }, 58_000);
      patchBlock(item.id, { en: String(data.en || ""), zh: String(data.zh || ""), zhStale: false });
      setAiFor(""); setAiText("");
    } catch (error: any) {
      aiError(error);
    } finally {
      setBusyBlock((busy) => { const next = { ...busy }; delete next[item.id]; return next; });
    }
  };
  const staleBlocks = doc ? doc.blocks.filter((item) => item.zhStale && item.en.trim()) : [];
  const updateChinese = async () => {
    if (updatingZh || !staleBlocks.length) return;
    const targets = [...staleBlocks];
    setUpdatingZh({ done: 0, total: targets.length });
    for (let index = 0; index < targets.length; index += 1) {
      const ok = await translate(targets[index], "zh");
      setUpdatingZh({ done: index + 1, total: targets.length });
      if (!ok) break; // the service is down: stop, the remaining flags stay
    }
    setUpdatingZh(null);
  };

  // ------------------------------------------------------ data tools ----
  const insertSessions = () => {
    if (!sessions.length) return;
    if (partHasContent(docRef.current!.blocks, "sessions") && !window.confirm(t("wrInsertSessionsConfirm"))) return;
    update((doc) => ({ ...doc, blocks: replacePart(doc.blocks, "sessions", sessionsToBlocks(sessions.filter((session) => session.completed).length ? sessions.filter((session) => session.completed) : sessions)) }));
    notify(t("wrInserted"), "success");
  };
  const insertLoad = () => {
    if (!loadRows.length) return;
    update((doc) => ({ ...doc, blocks: upsertOptionalPart(doc.blocks, "load", loadBlocks(loadRows, previousLoad)) }));
    notify(t("wrInserted"), "success");
  };
  const insertMetrics = () => {
    const picked = metricOptions.filter((option) => metricPick[option.id]);
    if (!picked.length) return;
    update((doc) => ({ ...doc, blocks: upsertOptionalPart(doc.blocks, "metrics", metricBlocks(picked)) }));
    notify(t("wrInserted"), "success");
  };

  // ------------------------------------------------------- block ops ----
  const move = (index: number, delta: number) => update((doc) => {
    const target = index + delta;
    if (target < 0 || target >= doc.blocks.length) return doc;
    const blocks = [...doc.blocks];
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    return { ...doc, blocks };
  });
  const remove = (id: string) => update((doc) => ({ ...doc, blocks: doc.blocks.filter((item) => item.id !== id) }));
  const addAfter = (index: number, type: ReportBlockType) => update((doc) => ({ ...doc, blocks: [...doc.blocks.slice(0, index + 1), block(type), ...doc.blocks.slice(index + 1)] }));

  // ---------------------------------------------------------- export ----
  const [preview, setPreview] = useState(false);
  const fileBase = () => reportFileName(docRef.current!, openRef.current!.weekStart, openRef.current!.weekEnd);
  const printReport = () => {
    const view = window.open("", "_blank");
    if (!view) { notify(t("wrPopupBlocked"), "error"); return; }
    view.document.open();
    view.document.write(reportPrintHtml(docRef.current!, fileBase()));
    view.document.close();
    // Let the new document lay out (fonts, page boxes) before the dialog opens.
    view.setTimeout(() => { view.focus(); view.print(); }, 400);
  };
  const downloadWord = () => {
    const blob = new Blob(["﻿", reportWordHtml(docRef.current!, fileBase())], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileBase()}.doc`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  // ------------------------------------------------------------ view ----
  if (!open || !doc) {
    const pickedClient = clients.find((client) => client.clientCode === draftClient);
    const canCreate = isDay(draftFrom) && isDay(draftTo) && draftTo >= draftFrom && Boolean(pickedClient || draftName.trim() || draftNameZh.trim());
    return (
      <section className="wrpPage">
        <header className="wrpHead">
          <div><h2>{t("wrTitle")}</h2><p>{t("wrIntro")}</p></div>
          {!creating && <button type="button" className="wrpPrimary" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />{t("wrNew")}</button>}
        </header>
        {creating && (
          <div className="wrpCard wrpCreate">
            <label>{t("wrAthlete")}
              <select value={draftClient} onChange={(event) => setDraftClient(event.target.value)}>
                {clients.map((client) => <option key={client.clientCode} value={client.clientCode}>{client.name}</option>)}
                <option value="__other">{t("wrAthleteOther")}</option>
              </select>
            </label>
            {draftClient === "__other" && <label>{t("wrAthleteName")}<input value={draftName} onChange={(event) => setDraftName(event.target.value)} /></label>}
            <label>{t("wrAthleteNameZh")}<input value={draftNameZh} lang="zh" onChange={(event) => setDraftNameZh(event.target.value)} /></label>
            <label>{t("wrFrom")}<input type="date" value={draftFrom} max={draftTo} onChange={(event) => setDraftFrom(event.target.value)} /></label>
            <label>{t("wrTo")}<input type="date" value={draftTo} min={draftFrom} onChange={(event) => setDraftTo(event.target.value)} /></label>
            <div className="wrpCreateActions">
              <button type="button" className="wrpPrimary" disabled={!canCreate || createBusy} onClick={() => void createReport()}>{t(createBusy ? "wrCreating" : "wrCreate")}</button>
              <button type="button" className="wrpGhost" onClick={() => setCreating(false)}>{t("wrCancel")}</button>
            </div>
          </div>
        )}
        {listState === "loading" && <p className="wrpMuted" role="status">{t("wrLoading")}</p>}
        {listState === "failed" && <p className="wrpMuted" role="alert">{t("wrLoadFailed")} <button type="button" className="wrpLink" onClick={() => void loadReports()}>{t("wrRetry")}</button></p>}
        {listState === "ready" && !reports.length && !creating && <p className="wrpMuted">{t("wrEmpty")}</p>}
        <ul className="wrpList">
          {reports.map((report) => (
            <li key={report.reportId} className="wrpCard wrpRow">
              <button type="button" className="wrpRowMain" onClick={() => void openReport(report.reportId)}>
                <FileText size={18} aria-hidden="true" />
                <span><strong>{report.athleteName || "—"}</strong><small>{zhUi ? rangeZh(report.weekStart, report.weekEnd) : rangeEn(report.weekStart, report.weekEnd)}</small></span>
                <em>{t("wrUpdated", { date: longDateEn(coachingDate(report.updatedAt)) })}</em>
              </button>
              <button type="button" className="wrpIcon wrpDanger" aria-label={t("wrDelete")} title={t("wrDelete")} onClick={() => void deleteReport(report)}><Trash2 size={16} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const saveLabel = saveState === "saved" ? t("wrSaved") : saveState === "saving" ? t("wrSaving") : saveState === "failed" ? t("wrSaveFailed") : saveState === "conflict" ? t("wrSaveConflict") : t("wrUnsaved");
  const doneSessions = sessions.filter((session) => session.completed).length;
  const headerField = (name: keyof ReportHeader, label: string, multiline = false) => (
    <label>{label}
      {multiline
        ? <AutoTextarea ariaLabel={label} value={doc.header[name]} onChange={(value) => setHeader(name, value)} />
        : <input value={doc.header[name]} onChange={(event) => setHeader(name, event.target.value)} />}
    </label>
  );

  return (
    <section className="wrpPage wrpEditor">
      <header className="wrpBar">
        <button type="button" className="wrpGhost" onClick={() => void closeEditor()}><ArrowLeft size={16} aria-hidden="true" />{t("wrBack")}</button>
        <div className="wrpBarTitle"><strong>{doc.header.athleteEn || doc.header.athleteZh || "—"}</strong><small>{zhUi ? doc.header.datesZh : doc.header.datesEn}</small></div>
        <span className={`wrpSave wrpSave--${saveState}`} role="status">{saveLabel}</span>
        <div className="wrpBarActions">
          {saveState === "conflict"
            ? <button type="button" className="wrpGhost" onClick={() => void openReport(open.reportId)}><RefreshCw size={15} aria-hidden="true" />{t("wrReload")}</button>
            : <button type="button" className="wrpGhost" disabled={saveState === "saved" || saveState === "saving"} onClick={() => void save()}>{t("wrSave")}</button>}
          <button type="button" className="wrpGhost" onClick={() => setPreview(true)}><Eye size={15} aria-hidden="true" />{t("wrPreview")}</button>
          <button type="button" className="wrpGhost" onClick={printReport}><Printer size={15} aria-hidden="true" />{t("wrPdf")}</button>
          <button type="button" className="wrpPrimary" onClick={downloadWord}><FileText size={15} aria-hidden="true" />{t("wrWord")}</button>
        </div>
      </header>

      <details className="wrpCard wrpDetails" open={detailsOpen} onToggle={(event) => setDetailsOpen((event.currentTarget as HTMLDetailsElement).open)}>
        <summary><strong>{t("wrDetails")}</strong><span>{t("wrDetailsHint")}</span></summary>
        <div className="wrpFields">
          {headerField("athleteEn", t("wrAthleteName"))}
          {headerField("athleteZh", t("wrAthleteNameZh"))}
          {headerField("coachEn", t("wrCoachEn"))}
          {headerField("coachZh", t("wrCoachZh"))}
          {headerField("datesEn", t("wrDatesEn"))}
          {headerField("datesZh", t("wrDatesZh"))}
          {headerField("reportDateEn", t("wrReportDateEn"))}
          {headerField("reportDateZh", t("wrReportDateZh"))}
          {headerField("titleEn", t("wrTitleEn"), true)}
          {headerField("titleZh", t("wrTitleZh"), true)}
          {headerField("runningZh", t("wrRunning"))}
        </div>
      </details>

      <div className="wrpCard wrpAi">
        <h3><Sparkles size={17} aria-hidden="true" />{t("wrAiTitle")}</h3>
        <p className="wrpMuted">{t("wrAiHint")}</p>
        <AutoTextarea rows={5} ariaLabel={t("wrAiTitle")} placeholder={t("wrNotesPlaceholder")} value={doc.notes} onChange={(value) => update((current) => ({ ...current, notes: value }))} />
        <label className="wrpCheck">
          <input type="checkbox" checked={doc.useData} disabled={!open.clientId} onChange={(event) => update((current) => ({ ...current, useData: event.target.checked }))} />
          <span>{t("wrUseData")}</span>
        </label>
        <p className="wrpMuted wrpDataLine" role="status">
          {!open.clientId ? t("wrDataNoAthlete")
            : week.status === "loading" ? t("wrLoading")
            : week.status === "failed" ? <>{t("wrDataFailed")} <button type="button" className="wrpLink" onClick={() => void loadWeek(open)}>{t("wrRetry")}</button></>
            : !sessions.length ? t("wrDataNone")
            : <>{t("wrDataFound", { count: sessions.length, done: doneSessions })} <button type="button" className="wrpLink" onClick={() => setShowData((value) => !value)}>{t(showData ? "wrDataHide" : "wrDataShow")}</button></>}
        </p>
        {showData && dataText && <pre className="wrpData">{dataText}</pre>}
        <div className="wrpAiActions">
          <button type="button" className="wrpPrimary" disabled={drafting} onClick={() => void draftParts("empty")}><Sparkles size={15} aria-hidden="true" />{t(drafting ? "wrDrafting" : "wrDraftEmpty")}</button>
          <button type="button" className="wrpGhost" disabled={drafting} onClick={() => void draftParts("all")}>{t("wrDraftAll")}</button>
        </div>
        {Object.keys(partStatus).length > 0 && (
          <ul className="wrpParts" aria-live="polite">
            {AI_PARTS.map((part) => partStatus[part] && (
              <li key={part} className={`wrpPart wrpPart--${partStatus[part]}`}>{t(`wrPart_${part}`)}: {t(`wrPart${partStatus[part][0].toUpperCase()}${partStatus[part].slice(1)}`)}</li>
            ))}
          </ul>
        )}
        <p className="wrpFine">{t("wrAiPrivacy")}</p>
      </div>

      {open.clientId && week.status === "ready" && (
        <div className="wrpCard wrpTools">
          <h3>{t("wrDataTitle")}</h3>
          <p className="wrpMuted">{t("wrDataHint")}</p>
          <div className="wrpToolRow">
            <button type="button" className="wrpGhost" disabled={!sessions.length} onClick={insertSessions}>{t("wrInsertSessions")}</button>
            <button type="button" className="wrpGhost" disabled={!loadRows.length} onClick={insertLoad}>{t("wrInsertLoad")}</button>
          </div>
          <p className="wrpMuted">{loadRows.length
            ? t("wrLoadSummary", { total: totalLoad(loadRows), count: loadRows.length, previous: previousLoad ? `${previousLoad} AU${signedPct(totalLoad(loadRows), previousLoad) ? ` (${signedPct(totalLoad(loadRows), previousLoad)})` : ""}` : "—" })
            : t("wrLoadNone")}</p>
          <h4>{t("wrMetricsTitle")}</h4>
          {metricOptions.length ? (
            <>
              <p className="wrpMuted">{t("wrMetricsHint")}</p>
              <ul className="wrpMetrics">
                {metricOptions.map((option) => (
                  <li key={option.id}>
                    <label className="wrpCheck">
                      <input type="checkbox" checked={Boolean(metricPick[option.id])} onChange={(event) => setMetricPick((pick) => ({ ...pick, [option.id]: event.target.checked }))} />
                      <span>
                        <strong>{option.en}</strong>
                        <small>
                          {option.previous ? `${option.previous.value} → ` : ""}{option.latest.value} {option.unit}
                          {option.previous ? ` (${signedPct(option.latest.value, option.previous.value) || "0%"})` : ` · ${t("wrMetricFirst")}`}
                          {" · "}{option.latest.date}{" · "}{t(option.source === "test" ? "wrMetricTest" : "wrMetricTraining")}
                        </small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" className="wrpGhost" disabled={!metricOptions.some((option) => metricPick[option.id])} onClick={insertMetrics}>{t("wrInsertMetrics")}</button>
            </>
          ) : <p className="wrpMuted">{t("wrMetricsNone")}</p>}
        </div>
      )}

      <div className="wrpBlocksHead">
        <div><h3>{t("wrBlocksTitle")}</h3><p className="wrpMuted">{t("wrBlocksHint")}</p></div>
        {(staleBlocks.length > 0 || updatingZh) && (
          <button type="button" className="wrpPrimary" disabled={Boolean(updatingZh)} onClick={() => void updateChinese()}>
            {updatingZh ? t("wrUpdatingChinese", updatingZh) : t("wrUpdateChinese", { count: staleBlocks.length })}
          </button>
        )}
      </div>

      <ol className="wrpBlocks">
        {doc.blocks.map((item, index) => {
          const busy = busyBlock[item.id];
          const heading = item.type === "section" || item.type === "subheading" || item.type === "day";
          const linesEn = lineCount(item.en), linesZh = lineCount(item.zh);
          const mismatch = (item.type === "list" || item.type === "table") && item.en.trim() && item.zh.trim() && linesEn !== linesZh;
          const rows = heading ? 1 : 2;
          return (
            <li key={item.id} className={`wrpBlock wrpBlock--${item.type}${busy ? " wrpBlock--busy" : ""}`}>
              <div className="wrpBlockTop">
                <select aria-label={t(`wrType_${item.type}`)} value={item.type} onChange={(event) => patchBlock(item.id, { type: event.target.value as ReportBlockType })}>
                  {BLOCK_TYPES.map((type) => <option key={type} value={type}>{t(`wrType_${type}`)}</option>)}
                </select>
                <span className="wrpBlockTools">
                  <button type="button" className="wrpIcon" aria-label={t("wrMoveUp")} title={t("wrMoveUp")} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} aria-hidden="true" /></button>
                  <button type="button" className="wrpIcon" aria-label={t("wrMoveDown")} title={t("wrMoveDown")} disabled={index === doc.blocks.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} aria-hidden="true" /></button>
                  <button type="button" className="wrpIcon wrpDanger" aria-label={t("wrRemove")} title={t("wrRemove")} onClick={() => remove(item.id)}><X size={15} aria-hidden="true" /></button>
                </span>
              </div>
              <div className="wrpPair">
                <label><span>{t("wrEnglish")}</span>
                  <AutoTextarea rows={rows} lang="en" ariaLabel={`${t("wrEnglish")} ${index + 1}`} value={item.en}
                    onChange={(value) => patchBlock(item.id, { en: value, ...(item.zh.trim() ? { zhStale: true } : {}) })} />
                </label>
                <label><span>{t("wrChinese")}</span>
                  <AutoTextarea rows={rows} lang="zh" ariaLabel={`${t("wrChinese")} ${index + 1}`} value={item.zh}
                    onChange={(value) => patchBlock(item.id, { zh: value, zhStale: false })} />
                </label>
              </div>
              {item.type === "table" && (item.en.trim() || item.zh.trim()) && (
                <div className="wrpTablePreview" dangerouslySetInnerHTML={{ __html: tablePreview(item) }} />
              )}
              {item.zhStale && item.en.trim() && <p className="wrpWarn">{t("wrZhStale")}</p>}
              {mismatch && <p className="wrpWarn">{t("wrLinesMismatch", { en: linesEn, zh: linesZh })}</p>}
              <div className="wrpBlockActions">
                <button type="button" className="wrpLink" disabled={Boolean(busy) || !item.en.trim()} onClick={() => void translate(item, "zh")}>{busy === "translate" ? t("wrTranslating") : t("wrToZh")}</button>
                <button type="button" className="wrpLink" disabled={Boolean(busy) || !item.zh.trim()} onClick={() => void translate(item, "en")}>{t("wrToEn")}</button>
                <button type="button" className="wrpLink" disabled={Boolean(busy)} onClick={() => { setAiFor(aiFor === item.id ? "" : item.id); setAiText(""); }}><Sparkles size={13} aria-hidden="true" />{t("wrAskAi")}</button>
                {item.key && (AI_PARTS as readonly string[]).includes(item.key) && (
                  <button type="button" className="wrpLink" disabled={drafting || partStatus[item.key] === "working"} onClick={() => void (async () => draftOnePart(item.key as AiPart, await previousText()))()}>
                    <RefreshCw size={13} aria-hidden="true" />{partStatus[item.key] === "working" ? t("wrDrafting") : t("wrRedraftPart")}
                  </button>
                )}
                <span className="wrpAdd">
                  <select aria-label={t("wrAdd")} value="" onChange={(event) => { if (event.target.value) addAfter(index, event.target.value as ReportBlockType); }}>
                    <option value="">+ {t("wrAdd")}</option>
                    {BLOCK_TYPES.map((type) => <option key={type} value={type}>{t(`wrType_${type}`)}</option>)}
                  </select>
                </span>
              </div>
              {aiFor === item.id && (
                <div className="wrpAsk">
                  <AutoTextarea rows={1} ariaLabel={t("wrAskAi")} placeholder={t("wrAskAiPlaceholder")} value={aiText} onChange={setAiText} />
                  <button type="button" className="wrpPrimary" disabled={!aiText.trim() || Boolean(busy)} onClick={() => void askAi(item)}>{busy === "ai" ? t("wrDrafting") : t("wrAskAiGo")}</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!doc.blocks.length && <button type="button" className="wrpGhost" onClick={() => addAfter(-1, "paragraph")}><Plus size={15} aria-hidden="true" />{t("wrAdd")}</button>}

      {preview && (
        <PortalToApp>
          <div className="wrpPreviewOverlay" role="dialog" aria-modal="true" aria-label={t("wrPreviewTitle")} onClick={(event) => { if (event.target === event.currentTarget) setPreview(false); }}>
            <div className="wrpPreviewSheet">
              <header>
                <strong>{t("wrPreviewTitle")}</strong>
                <span>
                  <button type="button" className="wrpGhost" onClick={printReport}><Printer size={15} aria-hidden="true" />{t("wrPdf")}</button>
                  <button type="button" className="wrpGhost" onClick={downloadWord}><FileText size={15} aria-hidden="true" />{t("wrWord")}</button>
                  <button type="button" className="wrpGhost wrpPreviewClose" onClick={() => setPreview(false)}><X size={16} aria-hidden="true" />{t("wrClose")}</button>
                </span>
              </header>
              <style>{REPORT_CSS}</style>
              <div className="wrpPaper" dangerouslySetInnerHTML={{ __html: reportBodyHtml(doc) }} />
            </div>
          </div>
        </PortalToApp>
      )}
    </section>
  );
}

// The calendar day of a stored workout date, in China time like the rest of
// the coach console (never the browser's own midnight).
function buildDay(value: unknown): string {
  return coachingDate(value);
}

function tablePreview(item: ReportBlock): string {
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rows = tableRows(item.en.trim() ? item.en : item.zh);
  return `<table>${rows.map((row, r) => `<tr>${row.map((cell) => `<${r === 0 ? "th" : "td"}>${escape(cell)}</${r === 0 ? "th" : "td"}>`).join("")}</tr>`).join("")}</table>`;
}
