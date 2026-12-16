import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WorkoutVideoGroups from "../../../src/WorkoutVideoGroups";
import { clearSentMarkup, markupImagesFor, removeMarkup, saveMarkup, type MarkupDoc } from "../../../src/markupDrafts";
import "../../../src/i18n";

const A = "/uploads/fm-aaaaaaaaaaaaaaaaaaaaaaaa.jpg", B = "/uploads/fm-bbbbbbbbbbbbbbbbbbbbbbbb.jpg";
const doc = { frame: {} as HTMLCanvasElement, shapes: [], time: 1 } satisfies MarkupDoc;
const clip = (recordId: string, more = {}) => ({ recordId, clientId: "CL-1", workoutName: "Legs", assignedWorkoutId: "AW-1", workoutDate: "2026-12-10", exerciseName: "Squat", videoUrl: "/uploads/fv-1.mp4", status: "New", ...more });
const uploads: Array<{ ok: (url: string) => void; fail: () => void }> = [];
const blob = () => new Blob(["x"], { type: "image/jpeg" });
const settle = (fn: () => void) => act(async () => { fn(); await new Promise(r => setTimeout(r, 0)); });

const store = new Map<string, string>();
beforeEach(() => {
  uploads.length = 0; store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
  vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve, reject) => uploads.push({
    ok: url => resolve(new Response(JSON.stringify({ success: true, url }))), fail: () => reject(new Error("offline")),
  }))));
  URL.createObjectURL = vi.fn(() => "blob:preview");
});
afterEach(() => vi.unstubAllGlobals());

it("holds Send until the picture is uploaded, then offers it with the reply", async () => {
  const review = vi.fn();
  render(<WorkoutVideoGroups videos={[clip("P1")]} coach onReview={review} />);
  await settle(() => saveMarkup("P1", [], blob(), doc));
  expect(screen.getByText("Uploading…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Send reply/ })).toBeDisabled();
  expect(markupImagesFor("P1")).toEqual([]);
  await settle(() => uploads[0].ok(A));
  expect(screen.getByRole("button", { name: /Send reply/ })).toBeEnabled();
  expect(markupImagesFor("P1")).toEqual([A]);
  expect(JSON.parse(store.get("nl-markup-drafts")!).P1).toEqual([A]);
  await settle(() => clearSentMarkup("P1", [A]));
  expect(markupImagesFor("P1")).toBeUndefined();
});

it("says so when an upload fails and lets the coach retry or remove it", async () => {
  render(<WorkoutVideoGroups videos={[clip("P2")]} coach onReview={vi.fn()} />);
  await settle(() => saveMarkup("P2", [], blob(), doc));
  await settle(() => uploads[0].fail());
  expect(screen.getByRole("button", { name: /Send reply/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await settle(() => uploads[1].ok(B));
  expect(markupImagesFor("P2")).toEqual([B]);
  fireEvent.click(screen.getByRole("button", { name: "Remove picture 1" }));
  expect(markupImagesFor("P2")).toBeUndefined();
  expect(screen.getByRole("button", { name: /Send reply/ })).toBeEnabled();
});

it("keeps the last edit when an older upload of the same picture lands late", async () => {
  await settle(() => saveMarkup("P3", [A], blob(), doc, A));
  await settle(() => saveMarkup("P3", [A], blob(), doc, A));
  await settle(() => uploads[1].ok(B));
  await settle(() => uploads[0].ok("/uploads/fm-cccccccccccccccccccccccc.jpg"));
  expect(markupImagesFor("P3")).toEqual([B]);
});

it("brings unsent pictures back after a reload", async () => {
  await settle(() => saveMarkup("P10", [], blob(), doc)); await settle(() => uploads[0].ok(A));
  vi.resetModules();
  const fresh = await import("../../../src/markupDrafts");
  expect(fresh.markupImagesFor("P10")).toEqual([A]);
});

it("adds to pictures already sent, and removing a sent one becomes a change to send", async () => {
  await settle(() => saveMarkup("P4", [A], blob(), doc));
  await settle(() => uploads[0].ok(B));
  expect(markupImagesFor("P4")).toEqual([A, B]);
  removeMarkup("P5", [A, B], A); expect(markupImagesFor("P5")).toEqual([B]);
  removeMarkup("P6", [A], A); expect(markupImagesFor("P6")).toEqual([]);
});

it("keeps a picture finished while the reply was being sent", async () => {
  await settle(() => saveMarkup("P7", [], blob(), doc)); await settle(() => uploads[0].ok(A));
  const sending = markupImagesFor("P7");
  await settle(() => saveMarkup("P7", [], blob(), doc)); await settle(() => uploads[1].ok(B));
  clearSentMarkup("P7", sending);
  expect(markupImagesFor("P7")).toEqual([A, B]);
});

it("shows the athlete the pictures, enlarges them, and offers no drawing tools", async () => {
  render(<WorkoutVideoGroups videos={[clip("P8", { status: "Reviewed", coachReplyImages: [A, B] })]} />);
  expect(screen.getByText("Coach feedback")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Draw on a frame" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Enlarge marked-up picture 2" }));
  const viewer = screen.getByRole("dialog", { name: "Marked-up picture 2" });
  expect(within(viewer).getByRole("img")).toHaveAttribute("src", B);
  fireEvent.click(within(viewer).getByRole("button", { name: "Previous picture" }));
  expect(screen.getByRole("dialog", { name: "Marked-up picture 1" })).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("offers drawing on every clip the coach reviews, and a plain reply still sends", async () => {
  const review = vi.fn().mockResolvedValue(false);
  render(<WorkoutVideoGroups videos={[clip("P9")]} coach onReview={review} />);
  expect(screen.getByRole("button", { name: "Draw on a frame" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Send reply/ }));
  await waitFor(() => expect(review).toHaveBeenCalledWith("P9"));
});
