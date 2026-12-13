import type { VercelRequest, VercelResponse } from "@vercel/node";
import { saveWorkoutLog } from "../server/db/repositories/workoutLogs.ts";
import { setWorkoutReviewed } from "../server/db/repositories/workouts.ts";
import { createFormVideo } from "../server/db/repositories/formVideos.ts";
import { isVerifiedCoach } from "./_coachAuth.ts";
import { COACH_SESSION_NOTE } from "../src/coachLive.ts";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { clientId, assignedWorkoutRecordId, logs } = req.body || {};

    if (!clientId || !assignedWorkoutRecordId) {
      return res.status(400).json({
        error: "Missing clientId or assignedWorkoutRecordId",
        clientId,
        assignedWorkoutRecordId,
      });
    }

    if (!logs || !Array.isArray(logs)) {
      return res.status(400).json({ error: "No logs received" });
    }

    const result = await saveWorkoutLog(req.body);
    // Coach live mode: the coach ran the session beside the athlete, so it is
    // already reviewed, and the session note is coach feedback in the
    // athlete's history. Verified coach only; both steps are best-effort and
    // must never turn a saved workout into a failed request. A replayed save
    // (retry of a request that had landed) wrote its note the first time.
    if (result.success && req.body?.coachLive === true && isVerifiedCoach(req as never)) {
      try {
        await setWorkoutReviewed(String(assignedWorkoutRecordId), true);
      } catch (error) {
        console.error("coachLive: could not mark reviewed", error);
      }
      const note = String(req.body.coachSessionNote || "").trim();
      if (note && !result.replayed) {
        try {
          await createFormVideo({
            clientId: String(req.body.clientCode || clientId),
            clientName: String(req.body.clientName || ""),
            exerciseName: COACH_SESSION_NOTE.en,
            exerciseNameCn: COACH_SESSION_NOTE.zh,
            assignedWorkoutId: String(assignedWorkoutRecordId),
            reviewRequested: false,
            coachReply: note,
          });
        } catch (error) {
          console.error("coachLive: could not save session note", error);
        }
      }
    }
    return res.status(result.success ? 200 : result.code === "workoutDraft" ? 409 : 500).json(result);
  } catch (error: any) {
    return res.status(500).json({
      error: "Server error",
      message: error.message,
    });
  }
}
