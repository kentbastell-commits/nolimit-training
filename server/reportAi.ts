// AI drafting for the coach's weekly training report (api/weeklyReportAi.ts).
// Pure prompt building, name masking and answer parsing live here so they can
// be unit-tested without a model. The model call itself is `llmChat`.
//
// Privacy: a report describes an athlete's injuries. The athlete's name never
// leaves the server: it is replaced by a token before the request and put
// back afterwards, so the provider sees health details without an identity.
import { llmChat } from "./db/translate.ts";
import { REPORT_STYLE_EXAMPLES, REPORT_WRITING_GUIDE } from "./reportWritingGuide.ts";

export type ReportPart = "objectives" | "sessions" | "issues" | "summary" | "plan";
export const REPORT_PARTS: ReportPart[] = ["objectives", "sessions", "issues", "summary", "plan"];
export type AiBlockType = "paragraph" | "day" | "list" | "subheading";
export type AiBlock = { type: AiBlockType; en: string; zh: string };
export type Person = { en?: string; zh?: string };

const cap = (value: unknown, max: number) => String(value ?? "").slice(0, max);
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replace every form of each person's name with a token before text leaves
 * the server. ATHLETE_n is the full name; a short form the coach typed
 * ("Meini", "美妮") gets ATHLETE_nA, ATHLETE_nB, ...
 * Putting names back is exact in the language the form was typed in, and
 * language-aware across languages: a token the model carried into a Chinese
 * sentence becomes the Chinese name, never "Li Meini" in the middle of 中文.
 */
export function maskNames(people: Person[]) {
  type Form = { text: string; lang: "en" | "zh" };
  type Entry = { n: number; en: string; zh: string; patterns: Array<{ re: RegExp; lang: "en" | "zh"; full: boolean; canonical?: boolean }>; forms: Form[] };
  const entries: Entry[] = [];
  for (const person of people) {
    const zh = String(person.zh || "").trim();
    const en = String(person.en || "").trim();
    const patterns: Entry["patterns"] = [];
    // Historical account nickname can remain in old notes after the report
    // heading is corrected. Mask it too, then restore the formal name.
    if (en === "Li Meini" || zh === "李美妮") {
      patterns.push({ re: /mei小ni/gi, lang: "en", full: true, canonical: true });
    }
    // Longest first, so a full name is never left half-replaced.
    if (zh.length >= 2) patterns.push({ re: new RegExp(escapeRegExp(zh), "g"), lang: "zh", full: true });
    if (/^[\u4e00-\u9fff]{3,4}$/.test(zh)) patterns.push({ re: new RegExp(escapeRegExp(zh.slice(1)), "g"), lang: "zh", full: false });
    if (en.includes(" ") && en.length >= 4) patterns.push({ re: new RegExp(`\\b${escapeRegExp(en).replace(/\s+/g, "\\s+")}\\b`, "gi"), lang: "en", full: true });
    for (const part of en.split(/\s+/).filter((word) => word.length >= 2)) {
      // A name part is matched as a name is written (Meini, MEINI). All
      // lower-case only when it is long enough not to be an ordinary word:
      // "long holds" must never be read as the athlete Long.
      const cased = [part, part.toUpperCase(), ...(part.length >= 5 ? [part.toLowerCase()] : [])];
      patterns.push({ re: new RegExp(`\\b(?:${[...new Set(cased)].map(escapeRegExp).join("|")})\\b`, "g"), lang: "en", full: !en.includes(" ") });
    }
    if (patterns.length) entries.push({ n: entries.length + 1, en, zh, patterns, forms: [] });
  }
  const letter = (index: number) => String.fromCharCode(65 + (index % 26));
  const fullName = (entry: Entry, lang: "en" | "zh") => (lang === "zh" ? entry.zh || entry.en : entry.en || entry.zh);
  return {
    mask: (text: string) => entries.reduce((out, entry) => entry.patterns.reduce((inner, pattern) => inner.replace(pattern.re, (match) => {
      const exact = pattern.lang === "zh" ? match === entry.zh : match.replace(/\s+/g, " ") === entry.en;
      if (pattern.canonical || (pattern.full && exact)) return `ATHLETE_${entry.n}`;
      let index = entry.forms.findIndex((form) => form.text === match);
      if (index < 0) { entry.forms.push({ text: match, lang: pattern.lang }); index = entry.forms.length - 1; }
      return `ATHLETE_${entry.n}${letter(index)}`;
    }), out), String(text || "")),
    unmask: (text: string, lang: "en" | "zh" = "en") => String(text || "").replace(/ATHLETE_(\d+)([A-Z]?)(?![0-9A-Za-z])/g, (whole, digits: string, suffix: string) => {
      const entry = entries.find((item) => item.n === Number(digits));
      if (!entry) return whole;
      const form = suffix ? entry.forms[suffix.charCodeAt(0) - 65] : undefined;
      return form && form.lang === lang ? form.text : fullName(entry, lang) || whole;
    }),
    tokens: entries.map((entry) => `ATHLETE_${entry.n}`),
  };
}

/** The model is told to answer with JSON only; accept fences or stray prose. */
export function parseJsonLoose(text: string): any {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(raw); } catch { /* fall through to the widest {...} */ }
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try { return JSON.parse(raw.slice(start, end + 1)); } catch { /* not JSON */ }
  }
  return null;
}

const BLOCK_TYPES: AiBlockType[] = ["paragraph", "day", "list", "subheading"];
// Some models serialize list items as JSON arrays despite the string schema.
// Preserve item boundaries rather than String(array), which joins with commas.
const blockText = (value: unknown, list: boolean) => cap(
  list && Array.isArray(value) ? value.map(item => cap(item, 6000).trim()).filter(Boolean).join("\n") : value,
  6000,
).trim();
export function cleanBlocks(value: unknown): AiBlock[] {
  const list = Array.isArray((value as any)?.blocks) ? (value as any).blocks : [];
  return list
    .filter((block: any) => block && BLOCK_TYPES.includes(block.type))
    .map((block: any) => ({ type: block.type as AiBlockType, en: blockText(block.en, block.type === "list"), zh: blockText(block.zh, block.type === "list") }))
    .filter((block: AiBlock) => block.en || block.zh)
    // One exercise list per session: the model sometimes returns a block per line.
    .reduce((out: AiBlock[], block: AiBlock) => {
      const last = out[out.length - 1];
      if (block.type === "list" && last?.type === "list") {
        last.en = [last.en, block.en].filter(Boolean).join("\n");
        last.zh = [last.zh, block.zh].filter(Boolean).join("\n");
      } else out.push({ ...block });
      return out;
    }, [])
    .slice(0, 80);
}

const STYLE = [
  "You are the writing assistant of a strength and conditioning (S&C) coach working with a Chinese national team.",
  "You draft parts of the coach's WEEKLY TRAINING REPORT, which is submitted to team management. Every part is bilingual: formal written Chinese and professional English that say exactly the same thing.",
  "",
  "Hard rules:",
  "- Use ONLY facts from the coach's notes and the training data provided. Never invent an injury, diagnosis, exercise, load, date, number, test result, person or outcome. If the notes do not cover something, leave it out. Do not pad.",
  "- Health wording: report what the coach wrote. Do not add diagnoses, causes, prognoses or treatment advice of your own.",
  "- Keep observations distinct from physiological conclusions: a higher tolerated isometric load does not establish a change in ligament or connective-tissue stiffness. Describe the measured load and athlete feedback without adding that inference.",
  "- Do not invent actions, corrective measures, intentions or follow-ups the coach did not state. A problem with no stated measure is reported as the problem only.",
  "- Keep every number, date, sets x reps, load and unit as given, applying explicit corrections from the coach. Do not silently resolve uncorrected conflicts.",
  "- Tokens such as ATHLETE_1 or ATHLETE_1A stand for a person's name (a trailing letter marks a short form of the same person's name). Copy them unchanged wherever the name belongs, in both languages; never translate, split or explain them.",
  "- Chinese: the register of a Chinese national-team training summary (训练总结): objective, concise, third person (运动员、体能教练), natural professional Chinese as a Chinese 体能教练 would write it, never word-for-word translation. Use standard terms, for example: 一般准备阶段, 训练负荷, 组织负荷耐受能力, 肌肉耐力, 动作模式, 肌肉募集, 肩袖肌群, 肩胛控制, 髋关节, 核心稳定性, 指力训练, 捏握（pinch）, 扣握（crimp）, 等长保持, 离心, 力量发展速率（RFD）, 功能性动作筛查（FMS）, 康复训练, 循序渐进.",
  "- English: clear, professional sport-science English, third person, past tense for what happened.",
  "- Exercise names: use standard sport-specific terminology and correct obvious machine-translation errors in the glossary. Bench pull = 俯卧划船, spraywall = 喷点墙, Smith machine power bench press = 史密斯机爆发力卧推, cable latissimus dorsi pullover = 绳索直臂下拉. English in sentence case. Never translate bench press as 台式压力机 or pullover as 毛衣.",
  "- Answer with JSON only. No markdown, no commentary.",
  REPORT_WRITING_GUIDE,
  REPORT_STYLE_EXAMPLES,
].join("\n");

const PART_BRIEF: Record<ReportPart, string> = {
  objectives: [
    "Write the part 'Weekly training objectives' (本周训练目标).",
    "Blocks: first, only if the notes describe the situation at the start of the week (camp phase, injuries, context), ONE `paragraph` with that context. Then one `paragraph` per objective, numbered: English 'Objective 1: ...', Chinese '目标一：...' (目标二, 目标三 ...). Usually 2 to 4 objectives. One or two sentences each.",
    "Lead each objective with the training aim. Do not turn this part into a second weekly summary or a chronology of sessions. Include outcomes only when needed to explain a stated objective or adjustment.",
  ].join("\n"),
  sessions: [
    "Write the part 'Physical training sessions' (计划执行情况): what was actually done, day by day, in date order.",
    "For each training day: a `day` block (en 'Wednesday, December 9', zh '12月9日（周三）').",
    "Then for each session on that day: a `paragraph` block naming it with the time of day and set count when known (en 'Afternoon: Finger, wrist and forearm training (3 sets)', zh '下午：手指、手腕及前臂训练（3组）'), and, when exercises are known, a REQUIRED `list` block with one exercise per line (en 'Wrist flexion', zh '腕屈曲'). Do not put the exercise inventory in a prose paragraph, even for only one or two exercises. The en and zh of a list must have the same number of lines in the same order. If no session label is given, a day followed directly by its list is sufficient.",
    'Put ALL exercises of one session in ONE `list` block, one exercise per line, with the same number of lines in en and zh. Use JSON strings containing escaped newlines, for example {"type":"list","en":"Bench pull (2 x 8)\\nWrist flexion (2 x 10)","zh":"俯卧划船（2 x 8）\\n腕屈曲（2 x 10）"}. A session-label paragraph names the SESSION, never repeats its exercise inventory. Do not duplicate the exercise list as a paragraph.',
    "Use both the coach's notes and the app data: include every session and exercise mentioned in either. Where they differ, the coach's notes win.",
    "A day with no training gets an entry only if the notes give the reason (for example a lecture or rest day). Do not list rehabilitation sessions unless the notes ask for them.",
    "No commentary in this part: problems, pain scores and results belong to the other parts.",
    "Use a clear session label such as 'Afternoon: First full strength and conditioning session of the week'. Retain confirmed exercise prescriptions. Use sets with seconds for timed holds and sets with reps for repetition work. Rehabilitation may be acknowledged as separate context when the notes mention it, but do not list its exercises under the heading excluding rehabilitation.",
  ].join("\n"),
  issues: [
    "Write the part 'Issues identified during training and corrective measures' (本周训练过程中存在的问题及解决措施).",
    "One `paragraph` block per problem (usually one to three): the problem, then the measure taken or planned for it.",
    "Only problems and their corrective measures. Do not restate the objectives, list results, or describe next week's plan unless it is the measure for a stated problem. If the notes report no problem, return one short paragraph saying no significant issues arose.",
    "Say 'reported mild discomfort around...' when that is what the athlete reported. Do not upgrade a sensation into a diagnosis, or turn an absence of notes into a claim that no issues arose. Attribute a clinician's advice when the source does.",
  ].join("\n"),
  summary: [
    "Write the part 'Weekly training summary' (本周小结).",
    "Use one to three short `paragraph` blocks; write fewer when the source is brief. Cover overall performance, load tolerance, attitude, focus and the coach's view of the schedule ONLY to the extent explicitly supported by the notes. There is no minimum paragraph or sentence count. Do not fill absent topics with generic praise or comments about unavailable data.",
    "It is a summary: do not repeat the objectives, do not list sessions or exercises again, and leave next week's plan to its own part. Quote only the few numbers that carry the result (for example a pain score change or a test result).",
    "Lead with the overall training response. Describe progress and load tolerance with the available evidence, and acknowledge a relevant limitation briefly. Avoid repeating the full symptom history and corrective measure from the issues section or adding generic praise.",
  ].join("\n"),
  plan: [
    "Write the part 'Training plan for the upcoming week' (下周工作计划).",
    "One or two `paragraph` blocks: the focus for next week and what will be monitored. Next week only: do not recap this week.",
    "Connect only the stated training priorities, load adjustments and monitoring. Preserve restrictions: an aim to develop power does not cancel a stated decision to defer ballistic work. Do not invent a progression schedule or monitoring checklist.",
  ].join("\n"),
};

export type DraftContext = {
  datesEn?: string;
  datesZh?: string;
  reportDateEn?: string;
  reportDateZh?: string;
  notes?: string;
  data?: string;
  glossary?: Array<{ en: string; zh: string }>;
  previous?: string;
  current?: string;
  instruction?: string;
};

function contextText(ctx: DraftContext): string {
  const glossary = (ctx.glossary || []).slice(0, 80).map((row) => `${row.en} = ${row.zh}`).join("\n");
  return [
    ctx.datesEn || ctx.datesZh ? `Training week: ${cap(ctx.datesEn, 80)} / ${cap(ctx.datesZh, 80)}` : "",
    ctx.reportDateEn || ctx.reportDateZh ? `Report date (reference for relative dates): ${cap(ctx.reportDateEn, 80)} / ${cap(ctx.reportDateZh, 80)}` : "",
    `COACH'S NOTES (the source of truth):\n${cap(ctx.notes, 6000).trim() || "(none given)"}`,
    ctx.data?.trim() ? `TRAINING DATA FROM THE APP (recorded facts for this week):\n${cap(ctx.data, 9000).trim()}` : "",
    glossary ? `EXERCISE GLOSSARY (English = Chinese):\n${glossary}` : "",
    ctx.previous?.trim() ? `LAST WEEK'S REPORT, for continuity only (do not repeat it as this week's facts):\n${cap(ctx.previous, 3000).trim()}` : "",
    ctx.current?.trim() ? `CURRENT TEXT of this part (revise it, keep what is still right):\n${cap(ctx.current, 5000).trim()}` : "",
    ctx.instruction?.trim() ? `COACH'S INSTRUCTION for this draft:\n${cap(ctx.instruction, 1500).trim()}` : "",
  ].filter(Boolean).join("\n\n");
}

export function partMessages(part: ReportPart, ctx: DraftContext) {
  return [
    { role: "system" as const, content: STYLE },
    {
      role: "user" as const,
      content: [
        PART_BRIEF[part],
        part === "sessions"
          ? 'Answer as {"blocks":[{"type":"day","en":"Wednesday, December 9","zh":"12月9日（周三）"},{"type":"paragraph","en":"Afternoon: Strength and conditioning","zh":"下午：体能训练"},{"type":"list","en":"Exercise A\\nExercise B","zh":"动作A\\n动作B"}]}. This is a shape example only; use the source dates and exercises, omit the session-label paragraph if unknown, and put exercises ONLY in the list. If no sessions are supported, answer {"blocks":[]}.'
          : 'Answer as {"blocks":[{"type":"paragraph","en":"...","zh":"..."}]} using only the block types named above. If the notes and data contain nothing for this part, answer {"blocks":[]}.',
        contextText(ctx),
      ].join("\n\n"),
    },
  ];
}

export function blockMessages(block: { type: string; en: string; zh: string }, ctx: DraftContext) {
  return [
    { role: "system" as const, content: STYLE },
    {
      role: "user" as const,
      content: [
        `Write or revise ONE ${block.type === "list" ? "list (one item per line; en and zh must have the same number of lines in the same order)" : block.type === "table" ? "table (one row per line, cells separated by ' | '; keep the same rows and columns in en and zh; keep every number unchanged)" : "block"} of the report, following the coach's instruction.`,
        'Answer as {"en":"...","zh":"..."}.',
        `CURRENT ENGLISH:\n${cap(block.en, 5000) || "(empty)"}`,
        `CURRENT CHINESE:\n${cap(block.zh, 5000) || "(empty)"}`,
        contextText(ctx),
      ].join("\n\n"),
    },
  ];
}

export function translateMessages(text: string, target: "zh" | "en", kind: string, glossary: DraftContext["glossary"] = []) {
  const terms = (glossary || []).slice(0, 80).map((row) => `${row.en} = ${row.zh}`).join("\n");
  return [
    { role: "system" as const, content: STYLE },
    {
      role: "user" as const,
      content: [
        `Translate this block of the weekly report into ${target === "zh" ? "formal written Chinese" : "professional English"}. Translate the meaning faithfully; add and remove nothing.`,
        kind === "list" ? "It is a list: keep one item per line, the same number of lines, the same order." : "",
        kind === "table" ? "It is a table: one row per line, cells separated by ' | '. Keep the same rows, columns and separators, and every number unchanged." : "",
        "Preserve line breaks.",
        terms ? `EXERCISE GLOSSARY (English = Chinese):\n${terms}` : "",
        'Answer as {"text":"..."}.',
        `TEXT:\n${cap(text, 6000)}`,
      ].filter(Boolean).join("\n\n"),
    },
  ];
}

export type AiFailure = { ok: false; reason: string };

async function ask(messages: ReturnType<typeof partMessages>, people: Person[], maxTokens: number) {
  const names = maskNames(people);
  const masked = messages.map((message) => ({ ...message, content: message.role === "user" ? names.mask(message.content) : message.content }));
  const answer = await llmChat(masked, { maxTokens, timeoutMs: 50_000, temperature: 0.3 });
  if (!answer.ok) return answer;
  const parsed = parseJsonLoose(answer.text);
  if (!parsed) return { ok: false as const, reason: "unreadable" };
  return { ok: true as const, parsed, unmask: names.unmask };
}

export async function draftPart(part: ReportPart, ctx: DraftContext, people: Person[]): Promise<{ ok: true; blocks: AiBlock[] } | AiFailure> {
  const answer = await ask(partMessages(part, ctx), people, 3200);
  if (!answer.ok) return answer;
  return { ok: true, blocks: cleanBlocks(answer.parsed).map((block) => ({ ...block, en: answer.unmask(block.en, "en"), zh: answer.unmask(block.zh, "zh") })) };
}

export async function reviseBlock(block: { type: string; en: string; zh: string }, ctx: DraftContext, people: Person[]): Promise<{ ok: true; en: string; zh: string } | AiFailure> {
  const answer = await ask(blockMessages(block, ctx), people, 2600);
  if (!answer.ok) return answer;
  const en = answer.unmask(cap(answer.parsed.en, 6000), "en").trim();
  const zh = answer.unmask(cap(answer.parsed.zh, 6000), "zh").trim();
  if (!en && !zh) return { ok: false, reason: "empty" };
  return { ok: true, en, zh };
}

export async function translateBlock(text: string, target: "zh" | "en", kind: string, glossary: DraftContext["glossary"], people: Person[]): Promise<{ ok: true; text: string } | AiFailure> {
  const answer = await ask(translateMessages(text, target, kind, glossary), people, 2600);
  if (!answer.ok) return answer;
  const out = answer.unmask(cap(answer.parsed.text, 6000), target).trim();
  return out ? { ok: true, text: out } : { ok: false, reason: "empty" };
}
