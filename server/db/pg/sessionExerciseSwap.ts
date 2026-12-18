import { eq } from "drizzle-orm";
import { db } from "../client.ts";
import { assignedWorkouts, exercises, workoutTemplates } from "../schema.ts";
import { assertUnstarted, rememberSession, sessionState, SessionEditError } from "./assignedSession.ts";
import { cloneCalendarSession } from "./calendarSessions.ts";

/**
 * "We did a different exercise": change ONE slot of one athlete's session to
 * another library exercise and keep the whole prescription (sets, reps, rest,
 * per-set detail, section, label, coach notes), the same rule as the session
 * builder's "Change exercise". The session is forked into a private copy and
 * only this assignment is repointed, so the shared program, other athletes
 * and older history keep the original. Refuses a session that already has
 * results, and one with an unpublished private revision.
 */
export async function swapAssignedExercise(id: string, templateId: string, exerciseId: string) {
  return db.transaction(async tx => {
    const [workout] = await tx.select().from(assignedWorkouts)
      .where(eq(assignedWorkouts.assignedWorkoutId, id)).for("update");
    if (!workout) throw new SessionEditError(404, "sessionUnavailable");
    await assertUnstarted(tx, workout);
    const state = await sessionState(workout, tx);
    if (state.revision) throw new SessionEditError(409, "reviewRevisionFirst");
    const [target] = await tx.select().from(workoutTemplates).where(eq(workoutTemplates.templateId, templateId));
    // The row must still belong to this assignment's current plan: a second
    // tap, or a plan changed in another window, lands here.
    if (!target || !target.exerciseId || target.programId !== workout.programId
      || target.week !== workout.week || target.day !== workout.day) throw new SessionEditError(409, "sessionChanged");
    const [library] = await tx.select().from(exercises).where(eq(exercises.exerciseId, exerciseId));
    if (!library) throw new SessionEditError(400, "exerciseUnavailable");
    if (library.exerciseId === target.exerciseId) {
      return { success: true, unchanged: true, programId: workout.programId!, week: workout.week!, day: workout.day!, templateIds: {} as Record<string, string> };
    }
    await rememberSession(tx, state.live, workout.isDraft ? "Draft" : "Published");
    const copied = new Map<string, string>();
    const programId = await cloneCalendarSession(tx, workout, workout.clientId, copied);
    // The row's own video belonged to the old movement; empty lets the
    // library clip of the new one show.
    await tx.update(workoutTemplates).set({ exerciseId: library.exerciseId, exerciseName: library.name, videoUrl: null })
      .where(eq(workoutTemplates.templateId, copied.get(templateId)!));
    await tx.update(assignedWorkouts).set({ programId, week: 1, day: 1 })
      .where(eq(assignedWorkouts.assignedWorkoutId, id));
    return { success: true, unchanged: false, programId, week: 1, day: 1, templateIds: Object.fromEntries(copied) };
  });
}
