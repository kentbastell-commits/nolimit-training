import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomBytes } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { isVerifiedCoach } from "./_coachAuth.ts";
import { db } from "../server/db/client.ts";
import { weeklyReports } from "../server/db/schema.ts";

// The coach's weekly training reports. Coach-only: a report describes an
// athlete's injuries and is never served to an athlete session.
// GET            -> list (no content), newest week first; ?clientId= filters
// GET ?reportId  -> one report with its content
// POST           -> create (no reportId) or update (reportId); the update is
//                   refused when the stored copy is newer than the one edited
// DELETE ?reportId
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (!isVerifiedCoach(req as never)) return res.status(401).json({ error: "Coach access required", message: "Coach access required" });
  try {
    if (req.method === "GET") {
      const reportId = text(req.query.reportId, 60);
      if (reportId) {
        const [report] = await db.select().from(weeklyReports).where(eq(weeklyReports.reportId, reportId));
        if (!report) return res.status(404).json({ error: "Report not found", message: "Report not found" });
        return res.status(200).json({ report });
      }
      const clientId = text(req.query.clientId, 60);
      const rows = await db
        .select({
          reportId: weeklyReports.reportId, clientId: weeklyReports.clientId, athleteName: weeklyReports.athleteName,
          weekStart: weeklyReports.weekStart, weekEnd: weeklyReports.weekEnd, title: weeklyReports.title,
          createdAt: weeklyReports.createdAt, updatedAt: weeklyReports.updatedAt,
        })
        .from(weeklyReports)
        .where(clientId ? eq(weeklyReports.clientId, clientId) : undefined)
        .orderBy(desc(weeklyReports.weekStart), desc(weeklyReports.updatedAt));
      return res.status(200).json({ reports: rows });
    }

    if (req.method === "POST") {
      const body = req.body || {};
      const weekStart = text(body.weekStart, 10);
      const weekEnd = text(body.weekEnd, 10);
      const content = body.content;
      if (!DAY.test(weekStart) || !DAY.test(weekEnd) || weekEnd < weekStart)
        return res.status(400).json({ error: "Invalid week", message: "Choose a valid first and last training day." });
      if (!content || typeof content !== "object" || !Array.isArray(content.blocks) || typeof content.header !== "object" || !content.header)
        return res.status(400).json({ error: "Invalid report", message: "The report content is missing." });
      if (JSON.stringify(content).length > 600_000)
        return res.status(400).json({ error: "Report too large", message: "The report is too large to save." });
      const now = Date.now();
      const fields = {
        clientId: text(body.clientId, 60) || null,
        athleteName: text(body.athleteName, 200) || null,
        weekStart, weekEnd,
        title: text(body.title, 300) || null,
        content,
        updatedAt: now,
      };
      const reportId = text(body.reportId, 60);
      if (!reportId) {
        const created = { reportId: `WR-${randomBytes(5).toString("hex")}`, ...fields, createdAt: now };
        await db.insert(weeklyReports).values(created);
        return res.status(200).json({ success: true, report: created });
      }
      const [current] = await db.select({ updatedAt: weeklyReports.updatedAt }).from(weeklyReports).where(eq(weeklyReports.reportId, reportId));
      if (!current) return res.status(404).json({ error: "Report not found", message: "This report no longer exists." });
      // Two devices editing one report: never let the older copy overwrite.
      if (Number(body.expectedUpdatedAt) && Number(body.expectedUpdatedAt) !== current.updatedAt)
        return res.status(409).json({ error: "Report changed", code: "reportChanged", message: "This report was changed on another device. Reload it before saving." });
      const [saved] = await db.update(weeklyReports).set(fields).where(eq(weeklyReports.reportId, reportId)).returning();
      return res.status(200).json({ success: true, report: saved });
    }

    if (req.method === "DELETE") {
      const reportId = text(req.query.reportId || req.body?.reportId, 60);
      if (!reportId) return res.status(400).json({ error: "reportId required", message: "reportId required" });
      const deleted = await db.delete(weeklyReports).where(eq(weeklyReports.reportId, reportId)).returning({ reportId: weeklyReports.reportId });
      if (!deleted.length) return res.status(404).json({ error: "Report not found", message: "Report not found" });
      return res.status(200).json({ success: true });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error: any) {
    return res.status(500).json({ error: "Server error", message: error?.message || "Server error" });
  }
}
