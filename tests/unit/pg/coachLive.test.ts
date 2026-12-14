// Coach live mode: a verified coach runs an athlete's session beside them.
// Clips and notes land in the athlete's history as feedback already given,
// the finished workout is the athlete's and is marked reviewed, and none of
// it can be forged by an athlete request or pings anyone.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import formVideosHandler from "../../../api/formVideos.ts";
import saveWorkoutLogHandler from "../../../api/saveWorkoutLog.ts";
import { closeDb, makeReq, makeRes, resetDb, rows, seedClient } from "./helpers.ts";
import { pool } from "../../../server/db/client.ts";
import { resetMiniAccessTokenCache } from "../../../server/wechat/miniPhone.ts";

const COACH = { "x-coach-key": "coach-key", host: "trainnolimit.cn" };
async function videos(method: string, body: Record<string, any>, headers: Record<string, string> = COACH) {
  const res = makeRes();
  await formVideosHandler(makeReq({ method, body, headers }) as any, res as any);
  return res;
}
async function save(body: Record<string, any>, headers: Record<string, string> = COACH) {
  const res = makeRes();
  await saveWorkoutLogHandler(makeReq({ method: "POST", body, headers }) as any, res as any);
  return res;
}
const logs = [
  { exerciseId: "", exerciseName: "Bench Pull", setNumber: 1, prescribedSets: "2", prescribedReps: "8", actualReps: "8", actualWeight: "40", completed: true },
  { exerciseId: "", exerciseName: "Bench Pull", setNumber: 2, prescribedSets: "2", prescribedReps: "8", actualReps: "", actualWeight: "", completed: false },
];
const payload = (extra: Record<string, any> = {}) => ({
  clientId: "CL-9001", clientCode: "CL-9001", assignedWorkoutRecordId: "AW-1", workoutDate: "2026-12-13", logs, sessionRpe: 6, sessionDurationMin: 50, ...extra,
});

beforeEach(async () => {
  await resetDb();
  vi.unstubAllGlobals();
  vi.stubEnv("COACH_ACCESS_KEY", "coach-key");
  vi.stubEnv("FEISHU_BOT_WEBHOOK_URL", "https://feishu.example/hook");
  resetMiniAccessTokenCache();
  await seedClient({ client_id: "CL-9001", full_name: "Li Meini", wechat_openid: "o-meini", client_type: "Online Coaching" });
  await pool.query(`insert into assigned_workouts (assigned_workout_id, client_id, session_name, session_name_cn, completion_status, is_draft) values ('AW-1', 'CL-9001', 'General prep A', '一般准备A', 'Scheduled', false)`);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(closeDb);

describe("coach live clips and notes", () => {
  it("stores a coach note as reviewed coach feedback on the athlete's session, with no ping", async () => {
    const fetcher = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    const res = await videos("POST", { clientId: "CL-9001", clientName: "Li Meini", exerciseName: "Bench Pull", assignedWorkoutId: "AW-1", coachReply: "Elbows flared on set 2.", reviewRequested: false });
    expect(res.statusCode).toBe(200);
    const [row] = await rows("select * from form_videos");
    expect(row).toMatchObject({ client_id: "CL-9001", exercise_name: "Bench Pull", assigned_workout_id: "AW-1", status: "Reviewed", coach_reply: "Elbows flared on set 2.", client_note: "", video_url: null });
    expect(Number(row.reviewed_at)).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes("feishu.example"))).toHaveLength(0);
  });

  it("keeps a filmed clip as a reference and lets a later note attach silently", async () => {
    const clip = await videos("POST", { clientId: "CL-9001", exerciseName: "Bench Pull", assignedWorkoutId: "AW-1", videoUrl: "/uploads/fv-abc.mp4", reviewRequested: false });
    expect((await rows("select status, video_url from form_videos"))[0]).toEqual({ status: "Reference", video_url: "https://trainnolimit.cn/uploads/fv-abc.mp4" });
    const fetcher = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    const note = await videos("PUT", { recordId: clip.body.videoId, coachReply: "Good bar path.", status: "Reviewed", silent: true });
    expect(note.statusCode).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 30));
    // No WeChat push: the athlete is standing next to the coach.
    expect(fetcher.mock.calls.filter(([url]) => /weixin|wechat|qq\.com/i.test(String(url)))).toHaveLength(0);
    expect((await rows("select status, coach_reply from form_videos"))[0]).toEqual({ status: "Reviewed", coach_reply: "Good bar path." });
  });

  it("never lets an athlete request author coach feedback", async () => {
    const athlete = { host: "trainnolimit.cn" };
    // No coach key: the coachReply is ignored, so a reply-only request has no content at all.
    expect((await videos("POST", { clientId: "CL-9001", exerciseName: "Bench Pull", coachReply: "Fake praise" }, athlete)).statusCode).toBe(400);
    const withNote = await videos("POST", { clientId: "CL-9001", exerciseName: "Bench Pull", note: "felt heavy", coachReply: "Fake praise", exerciseNameCn: "伪造" }, athlete);
    expect(withNote.statusCode).toBe(200);
    expect((await rows("select status, coach_reply, client_note, exercise_name_cn from form_videos"))[0]).toMatchObject({ status: "New", coach_reply: null, client_note: "felt heavy" });
    // The permissive gate must not count as a coach either (key unset).
    vi.stubEnv("COACH_ACCESS_KEY", "");
    expect((await videos("POST", { clientId: "CL-9001", exerciseName: "Row", coachReply: "Fake" }, COACH)).statusCode).toBe(400);
  });
});

describe("finishing a session in coach live mode", () => {
  it("saves the athlete's workout, marks it reviewed and files the session note as coach feedback", async () => {
    const res = await save(payload({ coachLive: true, clientName: "Li Meini", coachSessionNote: "Pain 2/10, moved well." }));
    expect(res.statusCode).toBe(200);
    const [workout] = await rows("select completion_status, coach_reviewed, client_notes, session_rpe, session_duration from assigned_workouts");
    expect(workout).toMatchObject({ completion_status: "Completed", coach_reviewed: true, session_rpe: 6, session_duration: 50 });
    // The coach's note is NOT stored as the athlete's own comment.
    expect(workout.client_notes || "").toBe("");
    const saved = await rows("select exercise_name, set_number, actual_reps, actual_weight, completed from workout_logs order by set_number");
    expect(saved).toEqual([
      { exercise_name: "Bench Pull", set_number: 1, actual_reps: 8, actual_weight: 40, completed: true },
      { exercise_name: "Bench Pull", set_number: 2, actual_reps: null, actual_weight: null, completed: false },
    ]);
    const [note] = await rows("select * from form_videos");
    expect(note).toMatchObject({ client_id: "CL-9001", exercise_name: "Session notes", exercise_name_cn: "整节课点评", assigned_workout_id: "AW-1", status: "Reviewed", coach_reply: "Pain 2/10, moved well.", workout_name: "General prep A" });
  });

  it("does not duplicate the session note when the save is retried", async () => {
    const body = payload({ coachLive: true, coachSessionNote: "Once only." });
    expect((await save(body)).statusCode).toBe(200);
    const again = await save(body);
    expect(again.statusCode).toBe(200);
    expect(again.body.replayed).toBe(true);
    expect(await rows("select * from form_videos")).toHaveLength(1);
    expect(await rows("select * from workout_logs")).toHaveLength(2);
  });

  it("ignores the coach-live fields on a request without the coach key", async () => {
    const res = await save(payload({ coachLive: true, coachSessionNote: "Forged" }), { host: "trainnolimit.cn" });
    expect(res.statusCode).toBe(200);
    expect((await rows("select coach_reviewed from assigned_workouts"))[0].coach_reviewed).not.toBe(true);
    expect(await rows("select * from form_videos")).toHaveLength(0);
  });

  it("leaves an ordinary athlete save untouched: not reviewed, no note", async () => {
    expect((await save(payload({ submissionNote: "Felt good" }), { host: "trainnolimit.cn" })).statusCode).toBe(200);
    const [workout] = await rows("select coach_reviewed, client_notes from assigned_workouts");
    expect(workout.coach_reviewed).not.toBe(true);
    expect(workout.client_notes).toBe("Felt good");
    expect(await rows("select * from form_videos")).toHaveLength(0);
  });
});

describe("entering a missed session afterwards", () => {
  it("saves a past-dated session on its planned day with the typed length, changed set count and load", async () => {
    const planned = Date.parse("2026-11-30T00:00:00+08:00");
    await pool.query("update assigned_workouts set scheduled_date = $1 where assigned_workout_id = 'AW-1'", [planned]);
    // Three sets were done where two were planned (one added), the last with no numbers.
    const done = [
      { ...logs[0] },
      { ...logs[1], actualReps: "8", actualWeight: "42.5", completed: true },
      { ...logs[1], setNumber: 3, actualReps: "", actualWeight: "", completed: true, extra: true },
    ];
    const res = await save(payload({ workoutDate: "2026-11-30", logs: done, sessionRpe: 7, sessionDurationMin: 75, coachLive: true, clientName: "Li Meini", coachSessionNote: "" }));
    expect(res.statusCode).toBe(200);
    const [workout] = await rows("select * from assigned_workouts where assigned_workout_id = 'AW-1'");
    expect(workout).toMatchObject({ completion_status: "Completed", coach_reviewed: true, session_rpe: 7, session_duration: 75, session_load: 525 });
    // The session stays on the day it was planned for.
    expect(Number(workout.scheduled_date)).toBe(planned);
    const saved = await rows("select set_number, actual_reps, actual_weight, completed, date from workout_logs where assigned_workout_id = 'AW-1' order by set_number");
    expect(saved.map((item: any) => [item.set_number, item.actual_reps, item.actual_weight, item.completed])).toEqual([[1, 8, 40, true], [2, 8, 42.5, true], [3, null, null, true]]);
    expect(saved.every((item: any) => Number(item.date) === planned)).toBe(true);
    // No session note typed: no empty feedback entry is filed.
    expect(await rows("select * from form_videos")).toHaveLength(0);
  });
});
