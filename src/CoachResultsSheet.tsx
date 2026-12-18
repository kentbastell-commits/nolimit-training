// The coach's one-page results sheet. Entering a session afterwards needs no
// player: every exercise and set is on one page, typed like a table. It edits
// the same set rows and saves through the same call as the workout player.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeftRight, Check, CopyPlus, ListChecks, Minus, PenLine, Plus, Search, Undo2, X } from "lucide-react";
import PortalToApp from "./PortalToApp";
import {
  formatPaceSecPerKm, parseExerciseNotes, parsePaceToSecPerKm, reconcileCardioActuals,
  type ExerciseDetail, type LibraryExercise, type SetLog,
} from "./appCore";
import { localizePrescriptionValue } from "./prescriptionDisplay";
import { copyFirstSetDown, entryKey, exerciseBaseName, fillPlanned, plannedWeight, rowFields, searchExercises, toggleAllTicks } from "./resultsSheet";
import "./CoachResultsSheet.css";

type Target = { display: string; resolved: boolean; isPercent: boolean };
export type CoachResultsSheetProps = {
  athleteName: string;
  dateLabel: string;
  sessionName: string;
  retro: boolean;
  loading: boolean;
  exercises: ExerciseDetail[];
  logs: SetLog[];
  checkedKeys: string[];
  weightUnit: string;
  draftStatus: string;
  exerciseName: (exercise: ExerciseDetail | LibraryExercise) => string;
  restLabel: (rest: string) => string;
  resolveLoad: (percent: string, load: string, name: string) => Target;
  lastWeight: (log: SetLog) => string;
  isSetComplete: (log: SetLog) => boolean;
  updateSet: (index: number, field: keyof SetLog, value: string) => void;
  updateSetMany: (index: number, patch: Partial<SetLog>) => void;
  commitEntries: (logs: SetLog[], checkedKeys?: string[]) => void;
  toggleTick: (log: SetLog) => void;
  addSet: (key: string) => void;
  removeSet: (key: string) => void;
  skip: (key: string) => void;
  unskip: (key: string) => void;
  sendNote: (exerciseName: string, text: string) => Promise<boolean>;
  noteBusy: boolean;
  duration: number;
  setDuration: (minutes: number) => void;
  rpe: number | null;
  setRpe: (value: number | null) => void;
  avgHr: string;
  setAvgHr: (value: string) => void;
  maxHr: string;
  setMaxHr: (value: string) => void;
  note: string;
  setNote: (value: string) => void;
  save: () => void;
  saving: boolean;
  close: () => void;
  editPlan?: () => void;
  openPlayer: () => void;
  library: LibraryExercise[];
  loadLibrary: () => unknown;
  changeExercise: (exercise: ExerciseDetail, library: LibraryExercise) => Promise<boolean>;
};

const isBodyweight = (load: string) => /^(bw|body\s*weight|bodyweight|自重)$/i.test(String(load || "").trim());
const digits = (value: string, max = 3) => value.replace(/\D/g, "").slice(0, max);

export default function CoachResultsSheet(props: CoachResultsSheetProps) {
  const { t, i18n } = useTranslation();
  const zh = Boolean(i18n.language?.startsWith("zh"));
  const {
    athleteName, dateLabel, sessionName, retro, loading, exercises, logs, checkedKeys, weightUnit,
    resolveLoad, lastWeight, isSetComplete, updateSet, updateSetMany, commitEntries,
  } = props;
  const [noteOpen, setNoteOpen] = useState<string[]>([]);
  const [noteText, setNoteText] = useState<Record<string, string>>({});
  const [noteSaved, setNoteSaved] = useState<string[]>([]);
  const [swapFor, setSwapFor] = useState<ExerciseDetail | null>(null);
  const [query, setQuery] = useState("");
  const [swapBusy, setSwapBusy] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);

  // The page behind must not scroll or show a second scrollbar.
  useEffect(() => {
    const page = document.documentElement, overflow = page.style.overflow;
    page.style.overflow = "hidden";
    return () => { page.style.overflow = overflow; };
  }, []);
  useEffect(() => {
    if (!swapFor) return;
    setQuery("");
    void props.loadLibrary();
    const timer = window.setTimeout(() => searchBox.current?.focus(), 30);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapFor]);

  const rowsOf = (exercise: ExerciseDetail) =>
    logs.filter((log) => (log.occurrenceId ? log.occurrenceId === exercise.id : log.exerciseId === exercise.exerciseId));
  const keyOf = (exercise: ExerciseDetail) => exercise.id || exercise.exerciseId;
  const plannedLoad = (log: SetLog): string => {
    if (isBodyweight(log.prescribedLoad)) return "";
    const target = resolveLoad(log.prescribedPercent, log.prescribedLoad, exerciseBaseName(log.exerciseName));
    if (target.isPercent) return target.resolved ? target.display.match(/^\d+(?:\.\d+)?/)?.[0] || "" : "";
    return plannedWeight(target.display);
  };
  const planText = (log: SetLog): string => {
    if (isBodyweight(log.prescribedLoad)) return zh ? "自重" : "BW";
    return resolveLoad(log.prescribedPercent, log.prescribedLoad, exerciseBaseName(log.exerciseName)).display;
  };

  const done = logs.filter(isSetComplete).length;
  const unlogged = logs.filter((log) => !log.skipped && !isSetComplete(log));
  const hits = useMemo(
    () => (swapFor ? searchExercises(props.library, query, swapFor) : []),
    [props.library, query, swapFor],
  );

  // Spreadsheet keys: Enter and the down arrow go to the same box one set
  // lower (on into the next exercise), the up arrow goes back.
  const moveBetweenRows = (event: KeyboardEvent<HTMLDivElement>) => {
    const box = event.target as HTMLElement;
    if (!(box instanceof HTMLInputElement) || box.dataset.rsRow == null) return;
    const step = event.key === "ArrowDown" || event.key === "Enter" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const scope = event.currentTarget;
    for (let row = Number(box.dataset.rsRow) + step; row >= 0 && row <= logs.length; row += step) {
      const next =
        scope.querySelector<HTMLInputElement>(`input[data-rs-row="${row}"][data-rs-col="${box.dataset.rsCol}"]:not(:disabled)`) ||
        scope.querySelector<HTMLInputElement>(`input[data-rs-row="${row}"]:not(:disabled)`);
      if (next) { next.focus(); next.select(); return; }
    }
  };

  let runningRow = -1;
  const renderRow = (log: SetLog, name: string) => {
    runningRow += 1;
    const row = runningRow;
    const index = logs.indexOf(log);
    const side = log.side === "Left" ? t("left") : log.side === "Right" ? t("right") : "";
    const fields = rowFields(log);
    const complete = isSetComplete(log);
    const label = (what: string) => `${name} · ${t("set")} ${log.setNumber}${side ? ` ${side}` : ""} · ${what}`;
    const box = (col: number, what: string, value: string, change: (value: string) => void, extra: { placeholder?: string; mode?: "decimal" | "numeric" | "text"; className?: string } = {}) => (
      <input
        key={col}
        className={extra.className}
        data-rs-row={row}
        data-rs-col={col}
        aria-label={label(what)}
        inputMode={extra.mode || "decimal"}
        autoComplete="off"
        disabled={Boolean(log.skipped)}
        value={value}
        placeholder={extra.placeholder || ""}
        onChange={(event) => change(event.target.value)}
        onFocus={(event) => event.target.select()}
      />
    );
    let cells: ReactNode[];
    if (fields.length) {
      cells = fields.map((field, col) => {
        if (field === "Weight") {
          return isBodyweight(log.prescribedLoad)
            ? <span className="crsStatic" key={col}>{zh ? "自重" : "BW"}</span>
            : box(col, `${t("weight")} (${weightUnit})`, log.actualWeight, (value) => updateSet(index, "actualWeight", value),
                { placeholder: plannedLoad(log) || lastWeight(log) });
        }
        if (field === "Reps") {
          return box(col, t("actualReps"), log.actualReps, (value) => updateSet(index, "actualReps", value),
            { placeholder: localizePrescriptionValue(log.prescribedReps, zh, "reps"), mode: "numeric" });
        }
        if (field === "Time") {
          return box(col, t("time"), log.actualTime, (value) => updateSet(index, "actualTime", value),
            { placeholder: localizePrescriptionValue(log.prescribedTime, zh, "time") || (zh ? "秒" : "30 s"), mode: "text" });
        }
        if (field === "Distance") {
          return box(col, `${t("distance")} (m)`, log.actualDistance, (value) => updateSet(index, "actualDistance", value),
            { placeholder: log.prescribedDistance || "m" });
        }
        if (field === "RPE") {
          return box(col, "RPE", log.actualRpe, (value) => updateSet(index, "actualRpe", value), { placeholder: log.prescribedRpe || "1-10" });
        }
        return box(col, "RIR", log.actualRir, (value) => updateSet(index, "actualRir", value), { placeholder: log.prescribedRir || "0-5" });
      });
    } else {
      // Cardio: any two of distance, time and pace fix the third.
      const writeCardio = (field: "actualTime" | "actualDistance" | "actualPace", value: string) =>
        updateSetMany(index, reconcileCardioActuals({ ...log, [field]: value }, field));
      const total = Number(log.actualTime) || 0;
      const minutes = total ? String(Math.floor(total / 60)) : "";
      const seconds = total ? String(total % 60).padStart(2, "0") : "";
      const writeTime = (m: string, s: string) => {
        const sec = (Number(m) || 0) * 60 + (Number(s) || 0);
        writeCardio("actualTime", sec ? String(sec) : "");
      };
      cells = [
        box(0, "km", log.actualDistance ? String(Number(log.actualDistance) / 1000) : "", (value) => {
          const km = value.replace(/[^\d.]/g, "");
          writeCardio("actualDistance", km ? String(Math.round(parseFloat(km) * 1000)) : "");
        }, { placeholder: "km" }),
        <span className="crsTime" key="time">
          {box(1, zh ? "分钟" : "minutes", minutes, (value) => writeTime(digits(value), seconds), { placeholder: zh ? "分" : "min", mode: "numeric" })}
          <i aria-hidden="true">:</i>
          {box(2, zh ? "秒" : "seconds", seconds, (value) => writeTime(minutes, digits(value, 2)), { placeholder: zh ? "秒" : "sec", mode: "numeric" })}
        </span>,
        <input
          key={`pace-${log.actualPace}`}
          data-rs-row={row}
          data-rs-col={3}
          aria-label={label(t("actualPace"))}
          inputMode="numeric"
          autoComplete="off"
          disabled={Boolean(log.skipped)}
          defaultValue={formatPaceSecPerKm(log.actualPace)}
          placeholder="4:17"
          onBlur={(event) => writeCardio("actualPace", parsePaceToSecPerKm(event.target.value))}
        />,
        box(4, t("avgHr"), log.avgHr, (value) => updateSet(index, "avgHr", digits(value)), { placeholder: t("avgHr"), mode: "numeric", className: "crsHrAvg" }),
        box(5, t("maxHr"), log.maxHr, (value) => updateSet(index, "maxHr", digits(value)), { placeholder: t("maxHr"), mode: "numeric", className: "crsHrMax" }),
      ];
    }
    return (
      <div className={`crsRow${complete ? " crsRowDone" : ""}`} key={`${entryKey(log)}-${log.setNumber}-${log.side || "both"}`}>
        <span className="crsSetNo">
          {log.setNumber}{side ? <em>{side}</em> : null}
        </span>
        {cells}
        <button
          type="button"
          className={`crsTick${complete ? " crsTickOn" : ""}`}
          disabled={Boolean(log.skipped)}
          aria-pressed={complete}
          aria-label={label(t("rsDone"))}
          onClick={() => props.toggleTick(log)}
        >
          <Check size={18} aria-hidden="true" />
        </button>
      </div>
    );
  };

  const renderExercise = (exercise: ExerciseDetail, position: number) => {
    const rows = rowsOf(exercise);
    if (!rows.length) return null;
    const key = keyOf(exercise);
    const meta = parseExerciseNotes(exercise.notes);
    const name = props.exerciseName(exercise);
    const first = rows[0];
    const fields = rowFields(first);
    const heads = fields.length
      ? fields.map((field) =>
          field === "Weight" ? `${t("weight")} (${weightUnit})`
            : field === "Reps" ? t("actualReps")
            : field === "Time" ? t("time")
            : field === "Distance" ? `${t("distance")} (m)`
            : field)
      : ["km", t("time"), t("actualPace")];
    const skipped = rows.every((log) => log.skipped);
    const complete = rows.every(isSetComplete);
    const loads = Array.from(new Set(rows.filter((log) => !log.extra).map(planText).filter(Boolean)));
    // A typed load carries no unit ("7.5"); name it once at the end.
    const unit = loads.length && loads.every((load) => /^\d+(\.\d+)?$/.test(load)) ? ` ${weightUnit}` : "";
    const plan = [
      `${t("rsSets", { count: Number(exercise.sets) || rows.filter((log) => !log.extra && (log.side || "Left") === "Left").length })}${
        exercise.reps ? ` × ${localizePrescriptionValue(exercise.reps, zh, "reps")}` : ""}`,
      fields.includes("Weight") && loads.length ? `${loads.length > 3 ? `${loads[0]} → ${loads[loads.length - 1]}` : loads.join(" / ")}${unit}` : "",
      exercise.rest ? `${t("rest")} ${props.restLabel(exercise.rest)}` : "",
    ].filter(Boolean).join(" · ");
    const canFill = fillPlanned(logs, key, plannedLoad).filled > 0;
    const canCopy = copyFirstSetDown(logs, key).filled > 0;
    const allTicked = rows.every((log) => checkedKeys.includes(`${entryKey(log)}:set:${log.setNumber}:${log.side || "both"}`));
    const setCount = new Set(rows.map((log) => Number(log.setNumber) || 0)).size;
    const writing = noteOpen.includes(exercise.id);
    return (
      <section className={`crsCard${skipped ? " crsCardSkipped" : ""}${complete ? " crsCardDone" : ""}`} key={exercise.id} aria-label={name}>
        <header className="crsCardHead">
          <span className="crsLabel">{meta.exerciseLabel || position + 1}</span>
          <div className="crsCardTitle">
            <h3>{name}</h3>
            <p>{plan}</p>
          </div>
          <div className="crsCardActions">
            <button type="button" className="crsLink" onClick={() => setSwapFor(exercise)}>
              <ArrowLeftRight size={15} aria-hidden="true" />{t("rsChangeExercise")}
            </button>
            {skipped ? (
              <button type="button" className="crsLink" onClick={() => props.unskip(key)}>
                <Undo2 size={15} aria-hidden="true" />{t("rsUndoNotDone")}
              </button>
            ) : (
              <button type="button" className="crsLink" onClick={() => props.skip(key)}>
                <X size={15} aria-hidden="true" />{t("rsNotDone")}
              </button>
            )}
          </div>
        </header>
        {skipped ? (
          <p className="crsSkippedNote">{t("rsNotDoneState")}</p>
        ) : (
          <>
            <div className={`crsTable${fields.length ? "" : " crsCardio"}`} style={{ "--cols": heads.length } as CSSProperties}>
              <div className="crsRow crsHeadRow" aria-hidden="true">
                <span>{t("set")}</span>
                {heads.map((head) => <span key={head}>{head}</span>)}
                <span>{t("rsDone")}</span>
              </div>
              {rows.map((log) => renderRow(log, name))}
            </div>
            <div className="crsTools">
              <button type="button" onClick={() => props.addSet(key)}><Plus size={14} aria-hidden="true" />{t("rsAddSet")}</button>
              {setCount > 1 && (
                <button type="button" onClick={() => props.removeSet(key)}><Minus size={14} aria-hidden="true" />{t("coachLiveRemoveSet")}</button>
              )}
              {canFill && (
                <button type="button" onClick={() => commitEntries(fillPlanned(logs, key, plannedLoad).logs)}>
                  <PenLine size={14} aria-hidden="true" />{t("rsFillPlanned")}
                </button>
              )}
              {canCopy && (
                <button type="button" onClick={() => commitEntries(copyFirstSetDown(logs, key).logs)}>
                  <CopyPlus size={14} aria-hidden="true" />{t("rsCopyDown")}
                </button>
              )}
              <button type="button" onClick={() => commitEntries(logs, toggleAllTicks(logs, checkedKeys, key))}>
                <ListChecks size={14} aria-hidden="true" />{t(allTicked ? "rsUntickAll" : "rsTickAll")}
              </button>
              <button type="button" onClick={() => setNoteOpen((open) => (writing ? open.filter((id) => id !== exercise.id) : [...open, exercise.id]))}>
                {t(noteSaved.includes(exercise.id) ? "coachLiveNoteSaved" : "coachLiveNote")}
              </button>
            </div>
            {writing && (
              <div className="crsNote">
                <input
                  aria-label={`${name} · ${t("coachLiveNote")}`}
                  value={noteText[exercise.id] || ""}
                  placeholder={t("coachLiveNotePlaceholder")}
                  onChange={(event) => setNoteText((all) => ({ ...all, [exercise.id]: event.target.value }))}
                />
                <button
                  type="button"
                  disabled={props.noteBusy || !(noteText[exercise.id] || "").trim()}
                  onClick={async () => {
                    if (!(await props.sendNote(exercise.exerciseName, noteText[exercise.id] || ""))) return;
                    setNoteText((all) => ({ ...all, [exercise.id]: "" }));
                    setNoteSaved((saved) => Array.from(new Set([...saved, exercise.id])));
                    setNoteOpen((open) => open.filter((id) => id !== exercise.id));
                  }}
                >
                  {t(props.noteBusy ? "coachLiveNoteSaving" : "coachLiveNoteSave")}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    );
  };

  return (
    <PortalToApp>
      <div className="crs" role="dialog" aria-modal="true" aria-label={t(retro ? "coachLiveBadgePast" : "coachLiveBadge", { name: athleteName })}>
        <header className="crsTop">
          <div className="crsTopTitle">
            <span className="crsBadge">{t(retro ? "coachLiveBadgePast" : "coachLiveBadge", { name: athleteName })}</span>
            <h2>{sessionName}<small>{dateLabel}</small></h2>
          </div>
          <div className="crsTopSide">
            {logs.length > 0 && <span className="crsProgress">{t("rsProgress", { done, count: logs.length })}</span>}
            {props.draftStatus === "saved" && <span className="crsDraft">{t("rsDraftKept")}</span>}
            {props.draftStatus === "error" && <span className="crsDraft crsDraftBad">{t("rsDraftFailed")}</span>}
            {props.editPlan && <button type="button" className="crsTopBtn" onClick={props.editPlan}>{t("coachLiveEditPlan")}</button>}
            <button type="button" className="crsTopBtn" onClick={props.openPlayer}>{t("rsOpenPlayer")}</button>
            <button type="button" className="crsClose" onClick={props.close} aria-label={t("close")}><X size={22} aria-hidden="true" /></button>
          </div>
        </header>

        <div className="crsBody" onKeyDown={moveBetweenRows}>
          {loading ? (
            <p className="crsEmpty">{t("rsLoading")}</p>
          ) : !exercises.length || !logs.length ? (
            <p className="crsEmpty">{t("rsEmpty")}</p>
          ) : (
            <>
              <p className="crsHint">{t("rsHint")}</p>
              <div className="crsGrid">{exercises.map(renderExercise)}</div>

              <section className="crsSession" aria-label={t("rsSession")}>
                <h3>{t("rsSession")}</h3>
                <div className="crsSessionGrid">
                  <label className="crsField">
                    <span>{t("coachLiveDuration")}</span>
                    <span className="crsUnit">
                      <input
                        inputMode="numeric"
                        value={props.duration > 0 ? String(props.duration) : ""}
                        placeholder="—"
                        onChange={(event) => props.setDuration(Math.min(600, Number(digits(event.target.value)) || 0))}
                      />
                      <i>{t("coachLiveDurationUnit")}</i>
                    </span>
                  </label>
                  <label className="crsField">
                    <span>{t("sessionHeartRate")} · {t("sessionAvgHr")}</span>
                    <span className="crsUnit">
                      <input inputMode="numeric" value={props.avgHr} placeholder="—" onChange={(event) => props.setAvgHr(digits(event.target.value))} />
                      <i>{t("bpm")}</i>
                    </span>
                  </label>
                  <label className="crsField">
                    <span>{t("sessionHeartRate")} · {t("sessionMaxHr")}</span>
                    <span className="crsUnit">
                      <input inputMode="numeric" value={props.maxHr} placeholder="—" onChange={(event) => props.setMaxHr(digits(event.target.value))} />
                      <i>{t("bpm")}</i>
                    </span>
                  </label>
                </div>
                <div className="crsField">
                  <span id="crs-rpe">{t("rsRpe")}</span>
                  <div className="crsRpe" role="group" aria-labelledby="crs-rpe">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={props.rpe === n}
                        className={props.rpe === n ? "crsRpeOn" : ""}
                        onClick={() => props.setRpe(props.rpe === n ? null : n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <small>{t("coachLiveRpeHint")} {t("coachLiveDurationHint")}</small>
                </div>
                <label className="crsField">
                  <span>{t("coachLiveSessionNote", { name: athleteName })}</span>
                  <textarea
                    rows={3}
                    value={props.note}
                    placeholder={t("coachLiveSessionNotePlaceholder")}
                    onChange={(event) => props.setNote(event.target.value)}
                  />
                </label>
                {unlogged.length > 0 && (
                  <div className="crsUnlogged">
                    <span>{t("coachLiveUnlogged", { count: unlogged.length })}</span>
                    <button
                      type="button"
                      onClick={() => commitEntries(logs, Array.from(new Set([
                        ...checkedKeys,
                        ...unlogged.map((log) => `${entryKey(log)}:set:${log.setNumber}:${log.side || "both"}`),
                      ])))}
                    >
                      {t("rsMarkDone")}
                    </button>
                    <small>{t("rsUnloggedHint")}</small>
                  </div>
                )}
                <button type="button" className="crsSave" disabled={props.saving} onClick={props.save}>
                  {props.saving ? t("rsSaving") : t(retro ? "rsSavePast" : "rsSave", { name: athleteName, date: dateLabel })}
                </button>
              </section>
            </>
          )}
        </div>

        {swapFor && (
          <div className="crsSwapBack" onClick={() => !swapBusy && setSwapFor(null)}>
            <div
              className="crsSwap"
              role="dialog"
              aria-modal="true"
              aria-label={t("rsSwapTitle", { name: props.exerciseName(swapFor) })}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => { if (event.key === "Escape" && !swapBusy) { event.stopPropagation(); setSwapFor(null); } }}
            >
              <header>
                <h3>{t("rsSwapTitle", { name: props.exerciseName(swapFor) })}</h3>
                <button type="button" className="crsClose" disabled={Boolean(swapBusy)} onClick={() => setSwapFor(null)} aria-label={t("close")}>
                  <X size={20} aria-hidden="true" />
                </button>
              </header>
              <p>{t("rsSwapHint", { name: athleteName })}</p>
              <label className="crsSearch">
                <Search size={17} aria-hidden="true" />
                <input
                  ref={searchBox}
                  value={query}
                  placeholder={t("rsSwapSearch")}
                  aria-label={t("rsSwapSearch")}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="crsSwapList">
                {!props.library.length ? (
                  <p className="crsEmpty">{t("rsSwapLoading")}</p>
                ) : !hits.length ? (
                  <p className="crsEmpty">{t("rsSwapNone")}</p>
                ) : hits.map((item) => {
                  const current = item.exerciseId === swapFor.exerciseId;
                  const detail = [zh ? item.categoryCn || item.category : item.category, zh ? item.equipmentCn || item.equipment : item.equipment].filter(Boolean).join(" · ");
                  return (
                    <button
                      type="button"
                      key={item.exerciseId}
                      disabled={current || Boolean(swapBusy)}
                      className={current ? "crsSwapCurrent" : ""}
                      onClick={async () => {
                        setSwapBusy(item.exerciseId);
                        const ok = await props.changeExercise(swapFor, item);
                        setSwapBusy("");
                        if (ok) setSwapFor(null);
                      }}
                    >
                      <strong>{props.exerciseName(item)}</strong>
                      <span>{swapBusy === item.exerciseId ? t("rsSwapBusy") : current ? t("rsSwapCurrent") : detail}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalToApp>
  );
}
