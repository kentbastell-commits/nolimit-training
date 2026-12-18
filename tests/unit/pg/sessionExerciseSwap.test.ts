import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../../api/assignedSession.ts";
import { createWorkoutTemplatesBulk } from "../../../server/db/pg/programTemplates.ts";
import { getWorkoutDetails } from "../../../server/db/pg/workoutDetails.ts";
import { closeDb, makeReq, makeRes, resetDb, rows, seedClient, seedProgram } from "./helpers.ts";
import { pool } from "../../../server/db/client.ts";

const pulldown = { exerciseId: "EX-1", exerciseRecordId: "EX-1", exerciseName: "Cable Teres Major Pulldown", sets: 2, reps: "12",
  coachingNotes: 'Section: Strength\nLabel: A1\nUnilateral: Yes\nSet Prescriptions: [{"setNumber":1,"reps":"12","load":"7.5"},{"setNumber":2,"reps":"12","load":"10"}]\nElbow to hip.' };
const curl = { exerciseId: "EX-2", exerciseRecordId: "EX-2", exerciseName: "Hamstring Curl", sets: 3, reps: "10", coachingNotes: "Label: A2" };
const session = { week: 1, day: 1, sessionName: "Lower", sessionNameCn: "下肢训练", exercises: [pulldown, curl] };

async function call(body: Record<string, unknown> = {}, id = "AW-1", coach = true, method = "POST") {
  const res = makeRes();
  await handler(makeReq({ method, query: { assignedWorkoutId: id }, body: { assignedWorkoutId: id, ...body },
    headers: coach ? { "x-coach-key": "test-secret" } : {} }) as any, res as any);
  return res;
}
const planOf = async (id = "AW-1") => {
  const [aw] = await rows<any>(`select program_id, week, day from assigned_workouts where assigned_workout_id='${id}'`);
  return { aw, details: await getWorkoutDetails(aw.program_id, String(aw.week), String(aw.day)) };
};

beforeEach(async () => {
  vi.stubEnv("COACH_ACCESS_KEY", "test-secret");
  await resetDb();
  await seedClient({ client_id: "CL-0001" }); await seedClient({ client_id: "CL-2" }); await seedProgram();
  await pool.query(`insert into exercises (exercise_id, name, name_cn, short_video_url) values
    ('EX-1', 'Cable Teres Major Pulldown', null, '/uploads/ex-old.mp4'), ('EX-2', 'Hamstring Curl', null, null),
    ('EX-9', 'Straight-Arm Pulldown', '直臂下拉', '/uploads/ex-new.mp4')`);
  await createWorkoutTemplatesBulk({ programId: "PR-1001", programRecordId: "PR-1001", sessions: [session] });
  await pool.query(`insert into assigned_workouts (assigned_workout_id, client_id, program_id, week, day, completion_status, scheduled_date)
    values ('AW-1', 'CL-0001', 'PR-1001', 1, 1, 'Scheduled', 1796000000000), ('AW-2', 'CL-2', 'PR-1001', 1, 1, 'Scheduled', 1796000000000),
    ('AW-3', 'CL-0001', 'PR-1001', 1, 1, 'Completed', 1796000000000)`);
});
afterAll(async () => { vi.unstubAllEnvs(); await closeDb(); });

describe("change one exercise of an assigned session", () => {
  it("changes only that slot for only that athlete and keeps the prescription", async () => {
    const before = await planOf();
    const target = before.details.find(d => d.exerciseId === "EX-1")!;
    const res = await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-9" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ success: true, unchanged: false, week: 1, day: 1 });
    expect(res.body.programId).not.toBe("PR-1001");
    expect(Object.keys(res.body.templateIds)).toHaveLength(2);

    const after = await planOf();
    expect(after.aw.program_id).toBe(res.body.programId);
    expect(after.details.map(d => d.exerciseName)).toEqual(["Straight-Arm Pulldown", "Hamstring Curl"]);
    const swapped = after.details[0];
    expect(swapped.id).toBe(res.body.templateIds[target.id]);
    expect(swapped).toMatchObject({ exerciseId: "EX-9", exerciseNameCn: "直臂下拉", videoUrl: "/uploads/ex-new.mp4", sets: "2", reps: "12" });
    expect(swapped.notes).toContain("Unilateral: Yes");
    expect(swapped.notes).toContain("Elbow to hip.");
    expect(swapped.setPrescriptions?.map(s => String(s.load))).toEqual(["7.5", "10"]);
    expect(after.details[1]).toMatchObject({ exerciseId: "EX-2", sets: "3", reps: "10" });

    // The shared program and the other athlete still have the original.
    expect((await getWorkoutDetails("PR-1001", "1", "1")).map(d => d.exerciseName)).toEqual(["Cable Teres Major Pulldown", "Hamstring Curl"]);
    expect((await planOf("AW-2")).aw.program_id).toBe("PR-1001");
    // The private copy never shows in the library, and the old plan is kept as history.
    const [program] = await rows<any>(`select library_visible, assignment_only, built_for_client from programs where program_id='${res.body.programId}'`);
    expect(program).toMatchObject({ library_visible: false, assignment_only: true, built_for_client: "CL-0001" });
    expect(await rows(`select 1 from session_versions where assigned_workout_id='AW-1'`)).toHaveLength(1);
  });

  it("is a no-op when the same exercise is chosen, and a second tap on the old row is refused", async () => {
    const target = (await planOf()).details[0];
    const same = await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-1" });
    expect(same.body).toMatchObject({ success: true, unchanged: true, programId: "PR-1001" });
    expect((await planOf()).aw.program_id).toBe("PR-1001");
    expect((await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-9" })).statusCode).toBe(200);
    const again = await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-2" });
    expect(again.statusCode).toBe(409);
    expect(again.body.error).toBe("sessionChanged");
  });

  it("refuses sessions with results, unknown exercises, another session's row and callers without the coach key", async () => {
    const target = (await planOf()).details[0];
    const done = await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-9" }, "AW-3");
    expect(done.statusCode).toBe(409);
    expect(done.body.error).toBe("sessionAlreadyStarted");
    expect((await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-404" })).statusCode).toBe(400);
    expect((await call({ action: "swapExercise", templateId: "WT-nope", exerciseId: "EX-9" })).statusCode).toBe(409);
    expect((await call({ action: "swapExercise", templateId: target.id })).statusCode).toBe(400);
    expect((await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-9" }, "AW-1", false)).statusCode).toBe(401);
    expect((await planOf()).aw.program_id).toBe("PR-1001");
    expect(await rows(`select 1 from programs where program_id like 'PR-CP-%'`)).toHaveLength(0);
  });

  it("asks for an unpublished private revision to be settled first", async () => {
    const editor = await call({}, "AW-1", true, "GET");
    const draft = await call({ action: "draft", version: editor.body.version, session: { ...session, sessionName: "Lower v2" } });
    expect(draft.statusCode).toBe(200);
    const target = (await planOf()).details[0];
    const res = await call({ action: "swapExercise", templateId: target.id, exerciseId: "EX-9" });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe("reviewRevisionFirst");
  });
});
