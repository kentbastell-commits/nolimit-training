import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import CoachResultsSheet, { type CoachResultsSheetProps } from "../../../src/CoachResultsSheet";
import { setCheckKey } from "../../../src/workoutDraftRebase";
import "../../../src/i18n";

const row = (occurrenceId: string, exerciseName: string, setNumber: number, extra: Record<string, any> = {}): any => ({
  exerciseId: `EX-${occurrenceId}`, occurrenceId, exerciseName, exerciseOrder: 1, setNumber, trackingType: "Weight", trackingFields: ["Weight", "Reps"],
  prescribedSets: "2", prescribedReps: "8", prescribedLoad: "40", prescribedPercent: "", prescribedTime: "", prescribedDistance: "", prescribedRpe: "", prescribedRir: "",
  actualReps: "", actualWeight: "", actualTime: "", actualDistance: "", actualRpe: "", actualRir: "", actualPace: "", avgHr: "", maxHr: "",
  ...extra,
});
const exercise = (id: string, exerciseName: string, more = {}): any => ({ id, exerciseId: `EX-${id}`, exerciseName, sets: "2", reps: "8", rest: "90 sec", notes: "", order: 1, ...more });
const exercises = [exercise("a", "Back Squat", { notes: "Label: A1" }), exercise("b", "Easy Run", { category: "Cardio" })];
const startLogs = [row("a", "Back Squat", 1), row("a", "Back Squat", 2), row("b", "Easy Run", 1, { trackingType: "Distance", trackingFields: [] })];
const library = [
  { recordId: "r1", exerciseId: "EX-a", exerciseName: "Back Squat", videoUrl: "", category: "Legs" },
  { recordId: "r2", exerciseId: "EX-f", exerciseName: "Front Squat", exerciseNameCn: "前蹲", videoUrl: "", category: "Legs" },
  { recordId: "r3", exerciseId: "EX-p", exerciseName: "Lat Pulldown", videoUrl: "", category: "Pull" },
];

function Harness(over: Partial<CoachResultsSheetProps>) {
  const [logs, setLogs] = useState<any[]>(startLogs);
  const [checked, setChecked] = useState<string[]>([]);
  const [rpe, setRpe] = useState<number | null>(null);
  const [duration, setDuration] = useState(0);
  const [note, setNote] = useState("");
  const patch = (index: number, change: Record<string, any>) => setLogs((all) => all.map((log, i) => (i === index ? { ...log, ...change } : log)));
  const done = (log: any) => checked.includes(setCheckKey(log)) || Boolean(log.actualReps || log.actualDistance || log.actualTime);
  return (
      <CoachResultsSheet
        athleteName="Mei" dateLabel="Sat, Dec 12" sessionName="Lower A" retro loading={false}
        exercises={exercises} logs={logs} checkedKeys={checked} weightUnit="kg" draftStatus="saved"
        exerciseName={(ex) => ex.exerciseName} restLabel={(rest) => rest}
        resolveLoad={(_percent, load) => ({ display: load, resolved: false, isPercent: false })}
        lastWeight={() => "37.5"} isSetComplete={done}
        updateSet={(index, field, value) => patch(index, { [field]: value })} updateSetMany={(index, change) => patch(index, change)}
        commitEntries={(next, keys) => { setLogs(next); if (keys) setChecked(keys); }}
        toggleTick={(log) => setChecked((keys) => (keys.includes(setCheckKey(log)) ? keys.filter((k) => k !== setCheckKey(log)) : [...keys, setCheckKey(log)]))}
        addSet={vi.fn()} removeSet={vi.fn()}
        skip={(key) => setLogs((all) => all.map((log) => (log.occurrenceId === key ? { ...log, skipped: true } : log)))}
        unskip={(key) => setLogs((all) => all.map((log) => (log.occurrenceId === key ? { ...log, skipped: false } : log)))}
        sendNote={vi.fn(async () => true)} noteBusy={false}
        duration={duration} setDuration={setDuration} rpe={rpe} setRpe={setRpe}
        avgHr="" setAvgHr={vi.fn()} maxHr="" setMaxHr={vi.fn()} note={note} setNote={setNote}
        save={vi.fn()} saving={false} close={vi.fn()} editPlan={vi.fn()} openPlayer={vi.fn()}
        library={library as any} loadLibrary={vi.fn()} changeExercise={vi.fn(async () => true)}
        {...over}
      />
  );
}
// The sheet portals into the .app shell, which exists before it opens.
const mount = (over: Partial<CoachResultsSheetProps> = {}) => {
  const app = document.createElement("div");
  app.className = "app";
  return render(<Harness {...over} />, { container: document.body.appendChild(app) });
};
const box = (name: RegExp | string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

it("shows every exercise on one page and takes typed results set by set", () => {
  mount();
  expect(screen.getByRole("heading", { name: /Lower A/ })).toBeInTheDocument();
  expect(screen.getByText("Entering results · Mei")).toBeInTheDocument();
  expect(screen.getByText("0 / 3 sets entered")).toBeInTheDocument();
  expect(screen.getByText("2 sets × 8 · 40 kg · Rest 90 sec")).toBeInTheDocument();
  const weight = box("Back Squat · Set 1 · Weight (kg)");
  expect(weight.placeholder).toBe("40");
  fireEvent.change(weight, { target: { value: "42.5" } });
  fireEvent.change(box("Back Squat · Set 1 · Actual Reps"), { target: { value: "8" } });
  expect(box("Back Squat · Set 1 · Weight (kg)").value).toBe("42.5");
  expect(screen.getByText("1 / 3 sets entered")).toBeInTheDocument();
  // Cardio rows get distance, time, pace and heart rate instead.
  expect(box("Easy Run · Set 1 · km")).toBeInTheDocument();
  expect(box("Easy Run · Set 1 · Avg HR")).toBeInTheDocument();
});

it("moves down a column with Enter and back up with the arrow", () => {
  mount();
  const first = box("Back Squat · Set 1 · Actual Reps");
  first.focus();
  fireEvent.keyDown(first, { key: "Enter" });
  expect(document.activeElement).toBe(box("Back Squat · Set 2 · Actual Reps"));
  fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
  expect(document.activeElement).toBe(first);
});

it("fills planned numbers, copies the first set down and ticks sets", () => {
  mount();
  const squat = screen.getByRole("region", { name: "Back Squat" });
  expect(within(squat).queryByRole("button", { name: "Copy first set down" })).toBeNull();
  fireEvent.change(box("Back Squat · Set 1 · Weight (kg)"), { target: { value: "45" } });
  fireEvent.change(box("Back Squat · Set 1 · Actual Reps"), { target: { value: "6" } });
  fireEvent.click(within(squat).getByRole("button", { name: "Copy first set down" }));
  expect(box("Back Squat · Set 2 · Weight (kg)").value).toBe("45");
  expect(box("Back Squat · Set 2 · Actual Reps").value).toBe("6");
  expect(within(squat).queryByRole("button", { name: "Fill planned numbers" })).toBeNull();

  const run = screen.getByRole("region", { name: "Easy Run" });
  const tick = within(run).getByRole("button", { name: "Easy Run · Set 1 · Done" });
  expect(tick).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(tick);
  expect(tick).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("3 / 3 sets entered")).toBeInTheDocument();
});

it("fills the plan into untouched sets when asked", () => {
  mount();
  fireEvent.click(within(screen.getByRole("region", { name: "Back Squat" })).getByRole("button", { name: "Fill planned numbers" }));
  expect(["Set 1", "Set 2"].map((set) => `${box(`Back Squat · ${set} · Weight (kg)`).value}x${box(`Back Squat · ${set} · Actual Reps`).value}`)).toEqual(["40x8", "40x8"]);
});

it("marks an exercise not done, and offers the unlogged sets once at the end", () => {
  mount();
  expect(screen.getByText("3 sets have nothing logged — were they done?")).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole("region", { name: "Back Squat" })).getByRole("button", { name: "Not done" }));
  expect(screen.getByText("Marked as not done. It saves as skipped.")).toBeInTheDocument();
  expect(screen.getByText("1 set has nothing logged — was it done?")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Yes, mark them done" }));
  expect(screen.queryByText(/nothing logged/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Undo not done" }));
  expect(box("Back Squat · Set 1 · Actual Reps")).not.toBeDisabled();
});

it("changes an exercise from the library and saves from the one button", async () => {
  const changeExercise = vi.fn(async () => true), save = vi.fn(), loadLibrary = vi.fn();
  mount({ changeExercise, save, loadLibrary });
  fireEvent.click(within(screen.getByRole("region", { name: "Back Squat" })).getByRole("button", { name: "Change exercise" }));
  const picker = screen.getByRole("dialog", { name: "Change Back Squat to…" });
  expect(loadLibrary).toHaveBeenCalled();
  expect(within(picker).getByRole("button", { name: /Back Squat/ })).toBeDisabled();
  fireEvent.change(within(picker).getByRole("textbox", { name: "Search the exercise library" }), { target: { value: "front" } });
  expect(within(picker).queryByRole("button", { name: /Lat Pulldown/ })).toBeNull();
  fireEvent.click(within(picker).getByRole("button", { name: /Front Squat/ }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Change Back Squat to…" })).toBeNull());
  expect(changeExercise).toHaveBeenCalledWith(exercises[0], library[1]);

  fireEvent.click(screen.getByRole("button", { name: "7" }));
  expect(screen.getByRole("button", { name: "7" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Save to Mei's training log for Sat, Dec 12" }));
  expect(save).toHaveBeenCalledTimes(1);
});

it("keeps the picker open when the change is refused", async () => {
  const changeExercise = vi.fn(async () => false);
  mount({ changeExercise });
  fireEvent.click(within(screen.getByRole("region", { name: "Back Squat" })).getByRole("button", { name: "Change exercise" }));
  fireEvent.click(screen.getByRole("button", { name: /Lat Pulldown/ }));
  await waitFor(() => expect(changeExercise).toHaveBeenCalled());
  expect(screen.getByRole("dialog", { name: "Change Back Squat to…" })).toBeInTheDocument();
});
