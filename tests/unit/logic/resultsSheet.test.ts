import { describe, expect, it } from "vitest";
import { carryEntriesAcrossSwap, copyFirstSetDown, fillPlanned, plannedReps, plannedWeight, rowFields, searchExercises, toggleAllTicks } from "../../../src/resultsSheet.ts";
import { rebaseWorkoutDraft, setCheckKey } from "../../../src/workoutDraftRebase.ts";

const row = (occurrenceId: string, exerciseName: string, setNumber: number, extra: Record<string, any> = {}): any => ({
  exerciseId: `EX-${exerciseName.replace(/ - (Left|Right)$/, "")}`, occurrenceId, exerciseName, setNumber, trackingType: "Weight", trackingFields: ["Weight", "Reps"],
  prescribedSets: "3", prescribedReps: "8", prescribedLoad: "40", prescribedPercent: "", prescribedTime: "", prescribedDistance: "",
  actualReps: "", actualWeight: "", actualTime: "", actualDistance: "", actualRpe: "", actualRir: "", actualPace: "", avgHr: "", maxHr: "",
  ...extra,
});
const load = (log: any) => plannedWeight(log.prescribedLoad);

describe("results sheet helpers", () => {
  it("reads only outright numbers from a prescription", () => {
    expect(["12", "12 reps", "12 reps/side", "8次", "8-10", "AMRAP", "30s", ""].map(plannedReps)).toEqual(["12", "12", "12", "8", "", "", "", ""]);
    expect(["40", "7.5 kg", "100lb", "80%", "RPE 8", "BW", ""].map(plannedWeight)).toEqual(["40", "7.5", "100", "", "", "", ""]);
  });

  it("shows weight and reps by default and no strength boxes for cardio", () => {
    expect(rowFields(row("a", "Squat", 1, { trackingFields: [] }))).toEqual(["Weight", "Reps"]);
    expect(rowFields(row("a", "Hold", 1, { trackingFields: ["Time"] }))).toEqual(["Time"]);
    expect(rowFields(row("a", "Run", 1, { trackingType: "Distance", trackingFields: [] }))).toEqual([]);
  });

  it("fills a blank box beside a typed one, and leaves typed values alone", () => {
    const logs = [row("a", "Squat", 1, { actualReps: "4" }), row("a", "Squat", 2, { actualWeight: "37.5" })];
    expect(fillPlanned(logs, "a", load).logs.map((l) => `${l.actualWeight}x${l.actualReps}`)).toEqual(["40x4", "37.5x8"]);
  });

  it("fills planned numbers into blank boxes only, and never a range", () => {
    const logs = [
      row("a", "Squat", 1, { actualWeight: "42.5", actualReps: "7" }), row("a", "Squat", 2), row("a", "Squat", 3, { prescribedReps: "8-10" }),
      row("b", "Plank", 1, { trackingFields: ["Time"], prescribedTime: "30 s" }), row("c", "Curl", 1, { skipped: true }),
    ];
    const squat = fillPlanned(logs, "a", load);
    expect(squat.filled).toBe(2);
    expect(squat.logs.slice(0, 3).map((l) => [l.actualWeight, l.actualReps])).toEqual([["42.5", "7"], ["40", "8"], ["40", ""]]);
    expect(squat.logs[3]).toBe(logs[3]);
    expect(fillPlanned(logs, "b", load).logs[3].actualTime).toBe("30 s");
    expect(fillPlanned(logs, "c", load).filled).toBe(0);
  });

  it("copies the first entered set down each side without overwriting", () => {
    const logs = [
      row("a", "Row - Left", 1, { side: "Left", actualWeight: "20", actualReps: "10" }), row("a", "Row - Right", 1, { side: "Right", actualWeight: "22", actualReps: "9" }),
      row("a", "Row - Left", 2, { side: "Left" }), row("a", "Row - Right", 2, { side: "Right", actualReps: "6" }), row("b", "Curl", 1),
    ];
    const next = copyFirstSetDown(logs, "a");
    expect(next.filled).toBe(1);
    expect([next.logs[2].actualWeight, next.logs[2].actualReps]).toEqual(["20", "10"]);
    expect(next.logs[3].actualReps).toBe("6");
    expect(next.logs[4]).toBe(logs[4]);
    expect(copyFirstSetDown([row("a", "Squat", 1), row("a", "Squat", 2)], "a").filled).toBe(0);
  });

  it("ticks every set of one exercise, then clears them", () => {
    const logs = [row("a", "Squat", 1), row("a", "Squat", 2), row("b", "Curl", 1)];
    const other = setCheckKey(logs[2]);
    const ticked = toggleAllTicks(logs, [other], "a");
    expect(ticked).toEqual([other, setCheckKey(logs[0]), setCheckKey(logs[1])]);
    expect(toggleAllTicks(logs, ticked, "a")).toEqual([other]);
  });

  it("keeps everything typed when an exercise is changed and every row id moves", () => {
    const draft = [
      row("old-a", "Pulldown - Left", 1, { side: "Left", actualWeight: "7.5", actualReps: "12" }),
      row("old-a", "Pulldown - Right", 1, { side: "Right", actualWeight: "7.5", actualReps: "11" }),
      row("old-b", "Curl", 1, { actualWeight: "30", actualReps: "10" }), row("old-b", "Curl", 2), row("old-b", "Curl", 3, { extra: true, actualReps: "6" }),
    ];
    const checked = [setCheckKey(draft[3])];
    const carried = carryEntriesAcrossSwap(draft, checked, { "old-a": "new-a", "old-b": "new-b" }, "old-a", { exerciseId: "EX-9", exerciseName: "Straight-Arm Pulldown" });
    expect(carried.logs.map((l) => [l.occurrenceId, l.exerciseId, l.exerciseName])).toEqual([
      ["new-a", "EX-9", "Straight-Arm Pulldown - Left"], ["new-a", "EX-9", "Straight-Arm Pulldown - Right"],
      ["new-b", "EX-Curl", "Curl"], ["new-b", "EX-Curl", "Curl"], ["new-b", "EX-Curl", "Curl"],
    ]);
    expect(carried.checkedKeys).toEqual(["new-b:set:2:both"]);
    // Onto the freshly loaded plan: values, the added set and the tick all survive.
    const fresh = [
      row("new-a", "Straight-Arm Pulldown - Left", 1, { side: "Left", exerciseId: "EX-9" }), row("new-a", "Straight-Arm Pulldown - Right", 1, { side: "Right", exerciseId: "EX-9" }),
      row("new-b", "Curl", 1), row("new-b", "Curl", 2),
    ];
    const next = rebaseWorkoutDraft(carried.logs, fresh, carried.checkedKeys);
    expect(next.logs.map((l) => `${l.exerciseName}#${l.setNumber}:${l.actualWeight}x${l.actualReps}`)).toEqual([
      "Straight-Arm Pulldown - Left#1:7.5x12", "Straight-Arm Pulldown - Right#1:7.5x11", "Curl#1:30x10", "Curl#2:x", "Curl#3:x6",
    ]);
    expect(next.checkedKeys).toEqual(["new-b:set:2:both"]);
  });

  it("searches the library by every typed word and lists similar movements first", () => {
    const library = [
      { exerciseId: "1", exerciseName: "Lat Pulldown", exerciseNameCn: "高位下拉", category: "Pull", movementPattern: "Vertical Pull" },
      { exerciseId: "2", exerciseName: "Straight-Arm Pulldown", category: "Pull", movementPattern: "Vertical Pull" },
      { exerciseId: "3", exerciseName: "Back Squat", category: "Legs", movementPattern: "Squat" },
      { exerciseId: "4", exerciseName: "Old Pulldown", category: "Pull", status: "Archived" },
      { exerciseId: "", exerciseName: "No id" },
    ];
    expect(searchExercises(library, "pulldown arm").map((e) => e.exerciseId)).toEqual(["2"]);
    expect(searchExercises(library, "高位").map((e) => e.exerciseId)).toEqual(["1"]);
    expect(searchExercises(library, "", { category: "Legs", movementPattern: "Squat" }).map((e) => e.exerciseId)).toEqual(["3", "1", "2"]);
    expect(searchExercises(library, "zzz")).toEqual([]);
  });
});
