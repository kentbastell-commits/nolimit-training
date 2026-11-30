import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { LogDTO } from "../server/db/dto";
import type { ProgramExercise } from "./appCore";
import type { useAthletePrescriptionHistory } from "./AthletePrescriptionHistory";
import { coachingDate, coachingToday } from "./coachingCalendar";
import ProgrammingSheet from "./ProgrammingSheet";

type ExerciseIdentity = Pick<ProgramExercise, "exerciseId" | "exerciseName">;
type RecordedSession = { key: string; day: string; lastLogged: number; sets: LogDTO[] };

const sideSuffix = / - (Left|Right)$/i;
const baseName = (name: string) => name.trim().replace(sideSuffix, "").toLowerCase();
const pageSize = 5;

function recordedSessions(exercise: ExerciseIdentity, logs: LogDTO[], before: string, currentAssignment: string) {
  const sessions = new Map<string, RecordedSession>();
  for (const log of logs) {
    if (log.completed === false) continue;
    const day = coachingDate(log.date);
    if (!day || day > before) continue;
    if (currentAssignment && (log.assignedWorkoutId === currentAssignment || (!log.assignedWorkoutId && day === before))) continue;
    const matches = log.exerciseId && exercise.exerciseId
      ? log.exerciseId === exercise.exerciseId
      : Boolean(log.exerciseName) && baseName(log.exerciseName) === baseName(exercise.exerciseName);
    if (!matches) continue;

    const key = `${day}:${log.assignedWorkoutId || ""}`;
    const session = sessions.get(key) ?? { key, day, lastLogged: 0, sets: [] };
    session.sets.push(log);
    session.lastLogged = Math.max(session.lastLogged, log.loggedAt || 0);
    sessions.set(key, session);
  }
  return [...sessions.values()].sort((a, b) => b.day.localeCompare(a.day) || b.lastLogged - a.lastLogged || b.key.localeCompare(a.key));
}

function hasValue(value: string | undefined) {
  return Boolean(String(value ?? "").trim());
}

function valueWithUnit(value: string | undefined, unit: string) {
  if (!hasValue(value)) return "—";
  return unit && Number.isFinite(Number(value)) ? `${value} ${unit}` : value;
}

function RecordedSets({ sets }: { sets: LogDTO[] }) {
  const { t } = useTranslation();
  const columns = [
    { key: "actualWeight", label: t("weight"), unit: "kg" },
    { key: "actualReps", label: t("reps"), unit: "" },
    { key: "actualTime", label: t("time"), unit: "s" },
    { key: "actualDistance", label: t("distance"), unit: "m" },
  ] as const;
  const visibleColumns = columns.filter(column => sets.some(set => hasValue(set[column.key])));
  const ordered = [...sets].sort((a, b) => (a.exerciseOrder || 0) - (b.exerciseOrder || 0) || Number(a.setNumber) - Number(b.setNumber));

  return <table className="builderHistoryTable">
    <thead><tr><th scope="col">{t("set")}</th>{visibleColumns.map(column => <th key={column.key} scope="col">{column.label}</th>)}
      {visibleColumns.length === 0 && <th scope="col">{t("builderExerciseHistoryResult")}</th>}
    </tr></thead>
    <tbody>{ordered.map(set => {
      const side = set.exerciseName?.match(sideSuffix)?.[1].toLowerCase();
      return <tr key={set.recordId}>
        <th scope="row">{set.setNumber || "—"}{side && <small>{t(side === "left" ? "dailyLeft" : "dailyRight")}</small>}</th>
        {visibleColumns.map(column => <td key={column.key}>{valueWithUnit(set[column.key], column.unit)}</td>)}
        {visibleColumns.length === 0 && <td>{t("dailyUnknown")}</td>}
      </tr>;
    })}</tbody>
  </table>;
}

export default function BuilderExerciseHistory({ exercise, clientName, date, assignmentId, history, close }: {
  exercise: ExerciseIdentity;
  clientName?: string;
  date: string;
  assignmentId: string;
  history: ReturnType<typeof useAthletePrescriptionHistory>;
  close: () => void;
}) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(pageSize);
  const sessions = recordedSessions(exercise, history.logs, coachingDate(date) || coachingToday(), assignmentId);

  return <ProgrammingSheet title={t("exerciseHistory")} close={close}>
    <h3 className="builderHistoryExercise">{exercise.exerciseName}</h3>
    {clientName && <p className="builderHistoryClient">{clientName}</p>}
    {history.loading ? <p role="status">{t("loading")}</p> : history.error ? <>
      <p role="alert">{t("builderExerciseHistoryError")}</p>
      <button type="button" className="outlineButton" onClick={history.retry}>{t("dailyRefresh")}</button>
    </> : sessions.length === 0 ? <p>{t("dailyNoExerciseHistory")}</p> : <>
      {sessions.slice(0, limit).map((session, index) => <details className="builderHistorySession" key={session.key} open={index === 0 ? true : undefined}>
        <summary>{session.day}</summary>
        <RecordedSets sets={session.sets} />
      </details>)}
      {sessions.length > limit && <button type="button" className="outlineButton builderHistoryMore" onClick={() => setLimit(limit + pageSize)}>{t("builderExerciseHistoryOlder")}</button>}
    </>}
  </ProgrammingSheet>;
}
