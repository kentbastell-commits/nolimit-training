import { describe, expect, it } from "vitest";
import { draftMatchesPlan, rebaseWorkoutDraft, setCheckKey } from "../../../src/workoutDraftRebase.ts";

const row = (occurrenceId: string, exerciseName: string, setNumber: number, extra: Record<string, any> = {}): any => ({
  exerciseId: `EX-${exerciseName}`, occurrenceId, exerciseName, setNumber, prescribedSets: "3", prescribedReps: "6",
  actualReps: "", actualWeight: "", actualTime: "", actualDistance: "", actualRpe: "", actualRir: "", actualPace: "", avgHr: "", maxHr: "",
  ...extra,
});
const plan = (prefix: string, names: string[], sets = 3) => names.flatMap((name) => Array.from({ length: sets }, (_, i) => row(`${prefix}-${name}`, name, i + 1)));

describe("carrying a typed session onto a changed plan", () => {
  it("leaves a draft alone while it still matches the plan", () => {
    const base = plan("WT", ["Bench Pull", "Bench Press"]);
    const draft = base.map((item) => ({ ...item, actualWeight: "40" }));
    expect(draftMatchesPlan(draft, base)).toBe(true);
    // An added set on a planned exercise is still the same plan.
    expect(draftMatchesPlan([...draft, row("WT-Bench Press", "Bench Press", 4, { extra: true })], base)).toBe(true);
  });
  it("notices an exercise added to, removed from or re-created in the plan", () => {
    const draft = plan("WT", ["Bench Pull", "Bench Press"]);
    expect(draftMatchesPlan(draft, plan("WT", ["Bench Pull", "Bench Press", "Pull-up"]))).toBe(false);
    expect(draftMatchesPlan(draft, plan("WT", ["Bench Pull"]))).toBe(false);
    expect(draftMatchesPlan(draft, plan("NEW", ["Bench Pull", "Bench Press"]))).toBe(false);
  });
  it("keeps what was typed and ticked when the plan's rows are re-created", () => {
    const draft = plan("OLD", ["Bench Pull", "Bench Press"]);
    draft[0] = { ...draft[0], actualWeight: "35", actualReps: "10" };
    draft[4] = { ...draft[4], actualWeight: "42.5" };
    const checked = [setCheckKey(draft[0]), setCheckKey(draft[1])];
    const base = plan("NEW", ["Bench Pull", "Pull-up", "Bench Press"], 3).map((item) => ({ ...item, prescribedReps: "8" }));
    const out = rebaseWorkoutDraft(draft, base, checked);
    expect(out.logs.map((l) => l.exerciseName)).toEqual(base.map((l) => l.exerciseName));
    expect(out.logs[0]).toMatchObject({ occurrenceId: "NEW-Bench Pull", actualWeight: "35", actualReps: "10", prescribedReps: "8" });
    expect(out.logs.find((l) => l.exerciseName === "Bench Press" && l.setNumber === 2)).toMatchObject({ occurrenceId: "NEW-Bench Press", actualWeight: "42.5" });
    expect(out.logs.filter((l) => l.exerciseName === "Pull-up").every((l) => l.actualWeight === "")).toBe(true);
    expect(out.checkedKeys).toEqual(["NEW-Bench Pull:set:1:both", "NEW-Bench Pull:set:2:both"]);
  });
  it("keeps an entered set the new plan no longer has, and drops an untouched one", () => {
    const draft = plan("OLD", ["Bench Press"], 4);
    draft[3] = { ...draft[3], actualWeight: "45", actualReps: "5" };
    const two = rebaseWorkoutDraft(draft, plan("NEW", ["Bench Press"], 2), []);
    expect(two.logs.map((l) => [l.setNumber, l.actualWeight, Boolean(l.extra)])).toEqual([[1, "", false], [2, "", false], [4, "45", true]]);
    const ticked = rebaseWorkoutDraft(plan("OLD", ["Bench Press"], 3), plan("NEW", ["Bench Press"], 2), ["OLD-Bench Press:set:3:both"]);
    expect(ticked.logs).toHaveLength(3);
    expect(ticked.checkedKeys).toEqual(["NEW-Bench Press:set:3:both"]);
    expect(rebaseWorkoutDraft(plan("OLD", ["Bench Press"], 3), plan("NEW", ["Bench Press"], 2), []).logs).toHaveLength(2);
  });
  it("matches both sides of unilateral work and the same exercise used twice, in order", () => {
    const sides = (prefix: string) => [row(`${prefix}-A`, "Split Squat - Left", 1, { side: "Left" }), row(`${prefix}-A`, "Split Squat - Right", 1, { side: "Right" }), row(`${prefix}-B`, "Split Squat - Left", 1, { side: "Left" }), row(`${prefix}-B`, "Split Squat - Right", 1, { side: "Right" })];
    const draft = sides("OLD");
    draft[1] = { ...draft[1], actualReps: "8" };
    draft[2] = { ...draft[2], actualReps: "6", skipped: true, skipReason: "Pain/discomfort" };
    const out = rebaseWorkoutDraft(draft, sides("NEW"), []);
    expect(out.logs.map((l) => [l.occurrenceId, l.side, l.actualReps])).toEqual([["NEW-A", "Left", ""], ["NEW-A", "Right", "8"], ["NEW-B", "Left", "6"], ["NEW-B", "Right", ""]]);
    expect(out.logs[2]).toMatchObject({ skipped: true, skipReason: "Pain/discomfort" });
  });
  it("drops an exercise that left the plan and never discards a draft when the plan did not load", () => {
    const draft = plan("OLD", ["Bench Pull", "Bench Press"]).map((item) => ({ ...item, actualWeight: "40" }));
    expect(rebaseWorkoutDraft(draft, plan("NEW", ["Bench Press"]), []).logs.every((l) => l.exerciseName === "Bench Press")).toBe(true);
    const kept = rebaseWorkoutDraft(draft, [], ["x"]);
    expect(kept.logs).toBe(draft);
    expect(kept.checkedKeys).toEqual(["x"]);
  });
});
