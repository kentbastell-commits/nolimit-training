// The coach's one-page results sheet: pure helpers for the bulk actions and
// for carrying typed entries across an exercise change.
import type { SetLog } from "./appCore";
import { setCheckKey } from "./workoutDraftRebase";

const ACTUALS = ["actualReps", "actualWeight", "actualTime", "actualDistance", "actualRpe", "actualRir", "actualPace", "avgHr", "maxHr"] as const;

export const entryKey = (log: Pick<SetLog, "occurrenceId" | "exerciseId">) => log.occurrenceId || log.exerciseId;
export const hasEntry = (log: SetLog) => ACTUALS.some((field) => String(log[field] ?? "").trim() !== "");
const baseName = (name: string) => String(name || "").replace(/ - (Left|Right)$/, "");

/** The input boxes a strength-style row shows; empty for cardio rows. */
export function rowFields(log: SetLog): string[] {
  if (log.trackingType !== "Weight" && !log.trackingFields?.length) return [];
  return log.trackingFields?.length ? log.trackingFields : ["Weight", "Reps"];
}

/** A prescription that names one whole number of reps ("12", "12 reps/side"); "" for ranges and text. */
export function plannedReps(raw: string): string {
  const match = String(raw || "").trim().match(/^(\d{1,3})(?:\s*(?:reps?|次|下))?(?:\s*(?:\/\s*side|per side|each side|\/\s*边|每侧|每边))?$/i);
  return match ? match[1] : "";
}

/** A literal load ("40", "7.5 kg"); "" for percentages, RPE and text. */
export function plannedWeight(raw: string): string {
  const match = String(raw || "").trim().match(/^(\d{1,4}(?:\.\d{1,2})?)\s*(?:kg|lbs?|公斤|磅)?$/i);
  return match ? match[1] : "";
}

/**
 * "Fill planned numbers": the coach states the sets went as planned. Only
 * blank boxes are filled, and only with numbers the plan names outright; a
 * range such as "8-10" stays for the coach to type.
 */
export function fillPlanned(logs: SetLog[], key: string, loadFor: (log: SetLog) => string): { logs: SetLog[]; filled: number } {
  let filled = 0;
  const blank = (value: unknown) => String(value ?? "").trim() === "";
  const next = logs.map((log) => {
    if (entryKey(log) !== key || log.skipped) return log;
    const fields = rowFields(log);
    const patch: Partial<SetLog> = {};
    if (fields.includes("Reps") && blank(log.actualReps) && plannedReps(log.prescribedReps)) patch.actualReps = plannedReps(log.prescribedReps);
    if (fields.includes("Weight") && blank(log.actualWeight) && loadFor(log)) patch.actualWeight = loadFor(log);
    if (fields.includes("Time") && blank(log.actualTime) && !blank(log.prescribedTime)) patch.actualTime = String(log.prescribedTime).trim();
    if (fields.includes("Distance") && blank(log.actualDistance) && /^\d+(\.\d+)?$/.test(String(log.prescribedDistance || "").trim())) patch.actualDistance = String(log.prescribedDistance).trim();
    if (!Object.keys(patch).length) return log;
    filled += 1;
    return { ...log, ...patch };
  });
  return { logs: next, filled };
}

/** Copy the first entered set (per side) into that exercise's empty rows. */
export function copyFirstSetDown(logs: SetLog[], key: string): { logs: SetLog[]; filled: number } {
  const own = logs.filter((log) => entryKey(log) === key && !log.skipped);
  let filled = 0;
  const next = logs.map((log) => {
    if (entryKey(log) !== key || log.skipped || hasEntry(log)) return log;
    const source = own.find((row) => (row.side || "") === (log.side || "") && hasEntry(row)) || own.find(hasEntry);
    if (!source) return log;
    filled += 1;
    const copy: any = { ...log };
    for (const field of ACTUALS) copy[field] = source[field] ?? "";
    return copy as SetLog;
  });
  return { logs: next, filled };
}

/** Tick every set of an exercise, or clear the ticks when all are ticked. */
export function toggleAllTicks(logs: SetLog[], checkedKeys: string[], key: string): string[] {
  const keys = logs.filter((log) => entryKey(log) === key).map(setCheckKey);
  const all = keys.length > 0 && keys.every((item) => checkedKeys.includes(item));
  return all ? checkedKeys.filter((item) => !keys.includes(item)) : Array.from(new Set([...checkedKeys, ...keys]));
}

/**
 * An exercise change forks the session, so every row gets a new id. Move the
 * typed rows and ticks onto the new ids and rename the changed exercise, so
 * nothing the coach entered is lost.
 */
export function carryEntriesAcrossSwap(
  logs: SetLog[], checkedKeys: string[], templateIds: Record<string, string>,
  changedId: string, exercise: { exerciseId: string; exerciseName: string },
): { logs: SetLog[]; checkedKeys: string[] } {
  const moved = (id: string) => templateIds[id] || id;
  const nextLogs = logs.map((log) => {
    const changed = entryKey(log) === changedId;
    return {
      ...log,
      ...(log.occurrenceId ? { occurrenceId: moved(log.occurrenceId) } : {}),
      ...(changed ? { exerciseId: exercise.exerciseId, exerciseName: log.side ? `${exercise.exerciseName} - ${log.side}` : exercise.exerciseName } : {}),
    };
  });
  const nextChecked = checkedKeys.map((key) => {
    const cut = key.indexOf(":set:");
    if (cut < 0) return key;
    return `${moved(key.slice(0, cut))}${key.slice(cut)}`;
  });
  return { logs: nextLogs, checkedKeys: nextChecked };
}

/** Library search for the exercise picker: every typed word must appear. */
export function searchExercises<T extends { exerciseId: string; exerciseName: string; exerciseNameCn?: string; category?: string; equipment?: string; movementPattern?: string; status?: string }>(
  library: T[], query: string, like?: { exerciseId?: string; category?: string; movementPattern?: string }, limit = 60,
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const usable = library.filter((item) => item.exerciseId && !/archiv|inactive|deleted/i.test(String(item.status || "")));
  const hits = usable.filter((item) => {
    const text = `${item.exerciseName} ${item.exerciseNameCn || ""} ${item.category || ""} ${item.equipment || ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const closeness = (item: T) =>
    (like?.movementPattern && item.movementPattern === like.movementPattern ? 0 : 2) + (like?.category && item.category === like.category ? 0 : 1);
  const starts = (item: T) => (words.length && item.exerciseName.toLowerCase().startsWith(words[0]) ? 0 : 1);
  return hits
    .sort((a, b) => (words.length ? starts(a) - starts(b) : closeness(a) - closeness(b)) || a.exerciseName.localeCompare(b.exerciseName))
    .slice(0, limit);
}

export { baseName as exerciseBaseName };
