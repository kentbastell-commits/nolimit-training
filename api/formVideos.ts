import type { VercelRequest, VercelResponse } from "@vercel/node";
import { coachKeyOk, isVerifiedCoach } from "./_coachAuth.ts";
import { notifyCoach } from "./_notify.ts";
import {
  listFormVideos,
  createFormVideo,
  reviewFormVideo,
} from "../server/db/repositories/formVideos.ts";
import { notifyVideoReply } from "../server/wechat/subscribe.ts";

// A reply can carry a few marked-up frames; only our own "fm-" uploads.
const MAX_REPLY_IMAGES = 8;
const REPLY_IMAGE = /^(https?:\/\/[^/]+)?\/uploads\/fm-[a-f0-9]+\.(jpg|jpeg|png|webp)$/i;

// Form-video review flow (premium tier: online / in-person clients).
// GET   -> list videos (coach review queue + athlete status)
// POST  -> athlete submits a video's metadata (file already uploaded)
// PUT   -> coach reply / mark reviewed (requires coach key when armed)
export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === "GET") {
      const clientId = String(req.query.clientId || "").trim().toLowerCase();
      // No clientId = every client's videos, notes, and coach replies.
      // Coach-only, same rule as clients.ts (named mistake #49).
      if (!clientId && !coachKeyOk(req as never)) {
        return res.status(401).json({ error: "Coach access key required" });
      }
      const videos = await listFormVideos();
      // Athlete clients request only their own queue. The unfiltered coach
      // review response remains unchanged for the authenticated coach app.
      const visible = clientId
        ? videos.filter((video) => video.clientId.trim().toLowerCase() === clientId)
        : videos;
      return res.status(200).json({ videos: visible });
    }

    if (req.method === "POST") {
      const { clientId, clientName, exerciseName, workoutName, assignedWorkoutId, videoUrl, note, reviewRequested } =
        req.body || {};
      // Coach live mode: a coach working beside the athlete records clips and
      // notes straight into the athlete's history as feedback already given.
      // Only a verified coach may author one (mistake #64: never the
      // permissive gate), so an athlete request can never forge coach feedback.
      const coachEntry = isVerifiedCoach(req as never);
      const coachReply = coachEntry ? String(req.body?.coachReply || "").trim() : "";
      // A submission is a video, a written note, or both — clients reviewing a
      // past workout can send a note without re-filming anything.
      if (!clientId || (!videoUrl && !String(note || "").trim() && !coachReply))
        return res
          .status(400)
          .json({ error: "clientId and a videoUrl or note required" });

      // Feishu URL columns mangle relative paths ("http:///uploads/…") —
      // store an absolute URL built from the requesting host.
      let absoluteVideoUrl = "";
      if (videoUrl) {
        const host = String(
          req.headers["x-forwarded-host"] || req.headers.host || ""
        );
        absoluteVideoUrl = String(videoUrl).startsWith("/")
          ? `https://${host}${videoUrl}`
          : String(videoUrl);
      }

      const result = await createFormVideo({
        clientId,
        clientName,
        exerciseName,
        workoutName,
        assignedWorkoutId,
        absoluteVideoUrl,
        note,
        reviewRequested: reviewRequested !== false && !coachReply,
        coachReply,
        exerciseNameCn: coachEntry ? String(req.body?.exerciseNameCn || "") : "",
      });
      if (!result.success) return res.status(result.error === "Invalid workout" ? 400 : 500).json(result);

      // Reference-only clips live in the athlete's history and never ping the coach.
      if (reviewRequested !== false && !coachReply) void notifyCoach(
        videoUrl
          ? `📹 Form video from ${clientName || clientId}\n${exerciseName || "Exercise"} — review it in the coach app.`
          : `📝 Workout note from ${clientName || clientId}\n${exerciseName || "Exercise"}: ${String(note || "").slice(0, 120)}`
      );
      return res.status(200).json({ success: true, videoId: result.videoId });
    }

    if (req.method === "PUT") {
      if (!coachKeyOk(req as never))
        return res.status(401).json({ error: "Coach access key required" });
      const { recordId, coachReply, status, coachReplyAudioUrl, coachReplyImages, silent } = req.body || {};
      if (!recordId) return res.status(400).json({ error: "recordId required" });
      // Only our own uploads may be attached as a voice note.
      if (coachReplyAudioUrl && !/^(https?:\/\/[^/]+)?\/uploads\/fa-[a-f0-9]+\.(m4a|mp4|webm|ogg|mp3|wav)$/i.test(String(coachReplyAudioUrl)))
        return res.status(400).json({ error: "Invalid voice note URL" });
      if (coachReplyImages !== undefined && (!Array.isArray(coachReplyImages) || coachReplyImages.length > MAX_REPLY_IMAGES
        || coachReplyImages.some((url: unknown) => typeof url !== "string" || !REPLY_IMAGE.test(url))))
        return res.status(400).json({ error: "Invalid picture list" });

      const result = await reviewFormVideo({ recordId, coachReply, status, coachReplyAudioUrl, coachReplyImages });
      if (!result.success) return res.status(500).json(result);
      // A real reply (not a bare "mark reviewed") earns the athlete a WeChat
      // 训练总结通知 push — best-effort, after the save has already landed.
      const video = result.video as Parameters<typeof notifyVideoReply>[0] | undefined;
      // `silent` = written in coach live mode with the athlete standing there.
      if (!silent && video?.clientId && (String(coachReply || "").trim() || coachReplyAudioUrl || coachReplyImages?.length)) void notifyVideoReply(video);
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error: any) {
    return res.status(500).json({ error: "Server error", message: error.message });
  }
}
