// A session draft kept on the device holds the set rows as they were when
// the coach started typing. If the plan is changed afterwards (exercise
// added or swapped, sets changed), those rows no longer line up with the
// plan: carry what was typed onto the fresh plan instead of showing stale
// or empty cards.
import type { SetLog } from "./appCore";

const USER_FIELDS = ["actualReps", "actualWeight", "actualTime", "actualDistance", "actualRpe", "actualRir", "actualPace", "avgHr", "maxHr"] as const;
const keyOf = (log: SetLog) => log.occurrenceId || log.exerciseId;
const nameOf = (log: SetLog) => String(log.exerciseName || "").split(" - ")[0].trim().toLowerCase();
export const setCheckKey = (log: Pick<SetLog, "exerciseId" | "occurrenceId" | "setNumber" | "side">) =>
  `${log.occurrenceId || log.exerciseId}:set:${log.setNumber}:${log.side || "both"}`;
const typed = (log: SetLog) => USER_FIELDS.some((field) => String((log as any)[field] ?? "").trim() !== "");
const groups = (logs: SetLog[]) => {
  const out: Array<{ key: string; name: string; rows: SetLog[] }> = [];
  for (const log of logs) {
    const key = keyOf(log);
    const group = out.find((item) => item.key === key);
    if (group) group.rows.push(log);
    else out.push({ key, name: nameOf(log), rows: [log] });
  }
  return out;
};

/** The draft still describes exactly the exercises in the plan. */
export function draftMatchesPlan(draft: SetLog[], base: SetLog[]): boolean {
  const baseKeys = new Set(base.map(keyOf));
  const draftKeys = new Set(draft.map(keyOf));
  return [...draftKeys].every((key) => baseKeys.has(key)) && [...baseKeys].every((key) => draftKeys.has(key));
}

/**
 * Lay the draft's typed values over the fresh plan. Exercises are matched by
 * their row id first, then by name in order; a set is matched by number and
 * side. Sets beyond the plan are kept only when something was entered or
 * ticked. Exercises no longer in the plan are dropped.
 */
export function rebaseWorkoutDraft(draft: SetLog[], base: SetLog[], checkedKeys: string[]): { logs: SetLog[]; checkedKeys: string[] } {
  // No plan to rebase onto (details failed to load): never throw the draft away.
  if (!base.length) return { logs: draft, checkedKeys };
  const draftGroups = groups(draft);
  const used = new Set<number>();
  const checked = new Set(checkedKeys);
  const nextChecked: string[] = [];
  const logs: SetLog[] = [];
  const copy = (target: SetLog, source: SetLog): SetLog => {
    const merged: any = { ...target, skipped: Boolean(source.skipped), skipReason: source.skipReason || "" };
    for (const field of USER_FIELDS) merged[field] = (source as any)[field] ?? "";
    if (checked.has(setCheckKey(source))) nextChecked.push(setCheckKey(merged));
    return merged as SetLog;
  };
  for (const plan of groups(base)) {
    let index = draftGroups.findIndex((group, i) => !used.has(i) && group.key === plan.key);
    if (index < 0) index = draftGroups.findIndex((group, i) => !used.has(i) && group.name === plan.name);
    if (index < 0) { logs.push(...plan.rows); continue; }
    used.add(index);
    const mine = draftGroups[index].rows;
    const find = (row: SetLog) => mine.find((item) => Number(item.setNumber) === Number(row.setNumber) && (item.side || "") === (row.side || ""));
    for (const row of plan.rows) {
      const match = find(row);
      logs.push(match ? copy(row, match) : row);
    }
    const planned = Math.max(...plan.rows.map((row) => Number(row.setNumber) || 0));
    const template = plan.rows[plan.rows.length - 1];
    for (const row of mine) {
      if ((Number(row.setNumber) || 0) <= planned) continue;
      if (!typed(row) && !checked.has(setCheckKey(row)) && !row.extra) continue;
      const side = plan.rows.some((item) => (item.side || "") === (row.side || "")) ? row.side : template.side;
      logs.push(copy({ ...template, side, setNumber: row.setNumber, extra: true }, row));
    }
  }
  return { logs, checkedKeys: nextChecked };
}
