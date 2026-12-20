import type { VercelRequest, VercelResponse } from "@vercel/node";
import { isVerifiedCoach } from "./_coachAuth.ts";
import { db } from "../server/db/client.ts";
import { exercises } from "../server/db/schema.ts";
import { REPORT_PARTS, draftPart, reviseBlock, translateBlock, type DraftContext, type Person, type ReportPart } from "../server/reportAi.ts";

// AI help for the weekly report. Coach-only, and always the coach's own
// request: nothing here is saved; the answer goes back into the editor where
// the coach reads and edits it before saving.
// POST { action: "part", part, context, people }      -> { blocks }
// POST { action: "block", block, context, people }    -> { en, zh }
// POST { action: "translate", text, target, kind, people } -> { text }
const MESSAGES: Record<string, { status: number; message: string }> = {
  unconfigured: { status: 503, message: "AI drafting is not set up on this server." },
  timeout: { status: 504, message: "The AI took too long. Try again, or ask for a shorter part." },
  truncated: { status: 502, message: "The AI answer was cut off. Try again with shorter notes." },
  unreadable: { status: 502, message: "The AI answer could not be read. Try again." },
  empty: { status: 502, message: "The AI returned nothing. Add more detail to your notes and try again." },
  error: { status: 502, message: "The AI service did not answer. Try again in a moment." },
};

/** Library exercises named in the text, so the model uses the app's own Chinese names. */
async function glossaryFor(...sources: string[]): Promise<Array<{ en: string; zh: string }>> {
  const haystack = sources.join("\n").toLowerCase();
  if (!haystack.trim()) return [];
  try {
    const library = await db.select({ name: exercises.name, nameCn: exercises.nameCn }).from(exercises);
    return library
      .filter((row) => row.name && row.nameCn && row.name.trim().length >= 4 && haystack.includes(row.name.trim().toLowerCase()))
      .sort((a, b) => b.name!.length - a.name!.length)
      .slice(0, 60)
      .map((row) => ({ en: row.name!.trim(), zh: row.nameCn!.trim() }));
  } catch {
    return []; // the glossary is a nicety; drafting works without it
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!isVerifiedCoach(req as never)) return res.status(401).json({ error: "Coach access required", message: "Coach access required" });
  try {
    const body = req.body || {};
    const people: Person[] = (Array.isArray(body.people) ? body.people : []).slice(0, 6)
      .map((person: any) => ({ en: String(person?.en || "").slice(0, 80), zh: String(person?.zh || "").slice(0, 40) }));
    const raw = body.context && typeof body.context === "object" ? body.context : {};
    const context: DraftContext & { notes: string; data: string; current: string; instruction: string } = {
      datesEn: String(raw.datesEn || ""), datesZh: String(raw.datesZh || ""), notes: String(raw.notes || ""),
      reportDateEn: String(raw.reportDateEn || ""), reportDateZh: String(raw.reportDateZh || ""),
      data: String(raw.data || ""), previous: String(raw.previous || ""), current: String(raw.current || ""),
      instruction: String(raw.instruction || ""),
    };
    const fail = (reason: string) => {
      const known = MESSAGES[reason] || MESSAGES.error;
      return res.status(known.status).json({ error: reason, message: known.message });
    };

    if (body.action === "part") {
      const part = String(body.part || "") as ReportPart;
      if (!REPORT_PARTS.includes(part)) return res.status(400).json({ error: "Unknown part", message: "Unknown report part." });
      if (!context.notes.trim() && !context.data.trim() && !context.instruction.trim())
        return res.status(400).json({ error: "Nothing to draft from", message: "Write some notes or include this week's training data first." });
      context.glossary = await glossaryFor(context.notes, context.data, context.current);
      const result = await draftPart(part, context, people);
      return result.ok ? res.status(200).json({ success: true, blocks: result.blocks }) : fail(result.reason);
    }
    if (body.action === "block") {
      const block = { type: String(body.block?.type || "paragraph"), en: String(body.block?.en || ""), zh: String(body.block?.zh || "") };
      if (!context.instruction.trim()) return res.status(400).json({ error: "Instruction required", message: "Tell the AI what to write or change." });
      context.glossary = await glossaryFor(context.instruction, block.en, context.notes);
      const result = await reviseBlock(block, context, people);
      return result.ok ? res.status(200).json({ success: true, en: result.en, zh: result.zh }) : fail(result.reason);
    }
    if (body.action === "translate") {
      const source = String(body.text || "");
      const target = body.target === "en" ? "en" : "zh";
      if (!source.trim()) return res.status(400).json({ error: "Text required", message: "There is nothing to translate." });
      const result = await translateBlock(source, target, String(body.kind || "paragraph"), await glossaryFor(source), people);
      return result.ok ? res.status(200).json({ success: true, text: result.text }) : fail(result.reason);
    }
    return res.status(400).json({ error: "Unknown action", message: "Unknown action." });
  } catch (error: any) {
    return res.status(500).json({ error: "Server error", message: error?.message || "Server error" });
  }
}
