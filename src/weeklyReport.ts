// Weekly training report: document model, the default team-office template,
// the tables built from the app's data, and the print/Word layout. Pure
// functions only (no React, no fetch) so every rule here is unit-tested.
import { coachingDate } from "./coachingCalendar";

export type ReportBlockType = "section" | "subheading" | "day" | "paragraph" | "list" | "table";
export type ReportBlock = {
  id: string;
  type: ReportBlockType;
  en: string;
  zh: string;
  // Marks the heading that opens a part the AI and the data tables fill.
  key?: string;
  // The English was edited after the Chinese was written.
  zhStale?: boolean;
};
export type ReportHeader = {
  runningZh: string;
  titleZh: string;
  titleEn: string;
  athleteZh: string;
  athleteEn: string;
  coachZh: string;
  coachEn: string;
  datesZh: string;
  datesEn: string;
  reportDateZh: string;
  reportDateEn: string;
};
export type ReportDoc = { version: 1; header: ReportHeader; blocks: ReportBlock[]; notes: string; useData: boolean };

export const AI_PARTS = ["objectives", "sessions", "issues", "summary", "plan"] as const;
export type AiPart = (typeof AI_PARTS)[number];

// ---------------------------------------------------------------- dates ----
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAYS_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (value: unknown): value is string => typeof value === "string" && DAY.test(value);
// A day label is a calendar date, not an instant: all arithmetic in UTC so a
// travelling coach's browser timezone can never shift it.
const parts = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};
export function addDays(day: string, count: number): string {
  const { y, m, d } = parts(day);
  return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10);
}
export const dayHeadingEn = (day: string) => { const p = parts(day); return `${WEEKDAYS_EN[p.weekday]}, ${MONTHS[p.m - 1]} ${p.d}`; };
export const dayHeadingZh = (day: string) => { const p = parts(day); return `${p.m}月${p.d}日（${WEEKDAYS_ZH[p.weekday]}）`; };
export const longDateEn = (day: string) => { const p = parts(day); return `${MONTHS[p.m - 1]} ${p.d}, ${p.y}`; };
export const longDateZh = (day: string) => { const p = parts(day); return `${p.y}年${p.m}月${p.d}日`; };
const shortDateEn = (day: string) => { const p = parts(day); return `${MONTHS[p.m - 1].slice(0, 3)} ${p.d}`; };
const shortDateZh = (day: string) => { const p = parts(day); return `${p.m}月${p.d}日`; };
export function rangeEn(from: string, to: string): string {
  const a = parts(from), b = parts(to);
  if (from === to) return longDateEn(from);
  if (a.y !== b.y) return `${longDateEn(from)} – ${longDateEn(to)}`;
  if (a.m !== b.m) return `${MONTHS[a.m - 1]} ${a.d} – ${MONTHS[b.m - 1]} ${b.d}, ${b.y}`;
  return `${MONTHS[a.m - 1]} ${a.d}–${b.d}, ${b.y}`;
}
export function rangeZh(from: string, to: string): string {
  const a = parts(from), b = parts(to);
  if (from === to) return longDateZh(from);
  if (a.y !== b.y) return `${longDateZh(from)}—${longDateZh(to)}`;
  if (a.m !== b.m) return `${a.y}年${a.m}月${a.d}日—${b.m}月${b.d}日`;
  return `${a.y}年${a.m}月${a.d}日—${b.d}日`;
}
/** Monday of the week that contains `day`. */
export function weekStartOf(day: string): string {
  const { weekday } = parts(day);
  return addDays(day, weekday === 0 ? -6 : 1 - weekday);
}

// ------------------------------------------------------------- template ----
let idCounter = 0;
export const blockId = () => `b${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const block = (type: ReportBlockType, en = "", zh = "", extra: Partial<ReportBlock> = {}): ReportBlock => ({ id: blockId(), type, en, zh, ...extra });

export const DEFAULT_HEADER: Pick<ReportHeader, "runningZh" | "titleZh" | "titleEn"> = {
  runningZh: "国家攀岩队攀石难度组",
  titleZh: "国家攀岩队攀石难度组体能训练周总结",
  titleEn: "National Climbing Team – Boulder & Lead\nWeekly Strength and Conditioning Report",
};

// Kent confirmed these report names against his December 9–13 report.
// Account nicknames are not the names used in a formal team report.
export function reportAthleteNames(en = "", zh = "") {
  const known = /^(?:mei小ni|li\s+meini|李美妮)$/i;
  if (known.test(en.trim()) || known.test(zh.trim())) {
    return {
      en: !en.trim() || known.test(en.trim()) ? "Li Meini" : en,
      zh: !zh.trim() || known.test(zh.trim()) ? "李美妮" : zh,
    };
  }
  return { en, zh };
}

export function newReportDoc(input: {
  from: string; to: string; reportDate: string;
  athleteEn?: string; athleteZh?: string; coachEn?: string; coachZh?: string;
  base?: Partial<ReportHeader> | null;
}): ReportDoc {
  const base = input.base || {};
  const athlete = reportAthleteNames(input.athleteEn, input.athleteZh);
  return {
    version: 1,
    notes: "",
    useData: true,
    header: {
      runningZh: base.runningZh ?? DEFAULT_HEADER.runningZh,
      titleZh: base.titleZh ?? DEFAULT_HEADER.titleZh,
      titleEn: base.titleEn ?? DEFAULT_HEADER.titleEn,
      athleteZh: athlete.zh,
      athleteEn: athlete.en,
      coachZh: base.coachZh ?? input.coachZh ?? input.coachEn ?? "",
      coachEn: base.coachEn ?? input.coachEn ?? "",
      datesZh: rangeZh(input.from, input.to),
      datesEn: rangeEn(input.from, input.to),
      reportDateZh: longDateZh(input.reportDate),
      reportDateEn: longDateEn(input.reportDate),
    },
    blocks: [
      block("section", "1. Weekly Training Objectives and Implementation", "一、本周训练目标及计划执行情况", { key: "s1" }),
      block("subheading", "Weekly Training Objectives", "1. 本周训练目标", { key: "objectives" }),
      block("paragraph"),
      block("subheading", "Physical Training Sessions (excluding rehabilitation)", "2. 计划执行情况（不含康复训练）", { key: "sessions" }),
      block("paragraph"),
      block("section", "2. Issues Identified During Training and Corrective Measures", "二、本周训练过程中存在的问题及解决措施", { key: "issues" }),
      block("paragraph"),
      block("section", "3. Weekly Training Summary", "三、本周小结", { key: "summary" }),
      block("paragraph"),
      block("section", "4. Training Plan for the Upcoming Week", "四、下周工作计划", { key: "plan" }),
      block("paragraph"),
    ],
  };
}

/** Accept whatever was stored; a damaged report must open, never white-screen. */
export function normalizeDoc(value: unknown, fallback: ReportDoc): ReportDoc {
  const raw = (value || {}) as Partial<ReportDoc>;
  const types: ReportBlockType[] = ["section", "subheading", "day", "paragraph", "list", "table"];
  const blocks = Array.isArray(raw.blocks)
    ? raw.blocks
        .filter((item): item is ReportBlock => Boolean(item) && types.includes((item as ReportBlock).type))
        .map((item) => ({
          id: String(item.id || blockId()), type: item.type, en: String(item.en ?? ""), zh: String(item.zh ?? ""),
          ...(item.key ? { key: String(item.key) } : {}), ...(item.zhStale ? { zhStale: true } : {}),
        }))
    : fallback.blocks;
  const header = { ...fallback.header };
  for (const name of Object.keys(header) as Array<keyof ReportHeader>) {
    const stored = (raw.header as Partial<ReportHeader> | undefined)?.[name];
    if (typeof stored === "string") header[name] = stored;
  }
  const athlete = reportAthleteNames(header.athleteEn, header.athleteZh);
  header.athleteEn = athlete.en;
  header.athleteZh = athlete.zh;
  const namedBlocks = athlete.en === "Li Meini" && athlete.zh === "李美妮"
    ? blocks.map((item) => ({ ...item,
        en: item.en.replace(/mei小ni|李美妮|\bLi\s+Meini\b/gi, "Li Meini"),
        zh: item.zh.replace(/mei小ni|\bLi\s+Meini\b/gi, "李美妮"),
      }))
    : blocks;
  return { version: 1, header, blocks: namedBlocks, notes: String(raw.notes ?? ""), useData: raw.useData !== false };
}

const isEmpty = (item: ReportBlock) => !item.en.trim() && !item.zh.trim();

/** [first body index, end index) of the part opened by the heading `key`. */
export function partRange(blocks: ReportBlock[], key: string): [number, number] | null {
  const start = blocks.findIndex((item) => item.key === key);
  if (start < 0) return null;
  let end = start + 1;
  while (end < blocks.length && !blocks[end].key) end += 1;
  return [start + 1, end];
}
export function partBlocks(blocks: ReportBlock[], key: string): ReportBlock[] {
  const range = partRange(blocks, key);
  return range ? blocks.slice(range[0], range[1]) : [];
}
export const partHasContent = (blocks: ReportBlock[], key: string) => partBlocks(blocks, key).some((item) => !isEmpty(item));
/** Replace a part's body. An emptied part keeps one blank paragraph to type in. */
export function replacePart(blocks: ReportBlock[], key: string, body: ReportBlock[]): ReportBlock[] {
  const range = partRange(blocks, key);
  if (!range) return blocks;
  const next = body.length ? body : [block("paragraph")];
  return [...blocks.slice(0, range[0]), ...next, ...blocks.slice(range[1])];
}
export function blocksText(blocks: ReportBlock[], lang: "en" | "zh"): string {
  return blocks.map((item) => item[lang].trim()).filter(Boolean).join("\n");
}

const OPTIONAL_PARTS = {
  load: { en: "Training Load", zh: "训练负荷" },
  metrics: { en: "Changes in Test Metrics", zh: "测试指标变化" },
};
export type OptionalPart = keyof typeof OPTIONAL_PARTS;
/**
 * Put a data table under its own numbered subheading inside section 1 (after
 * the sessions), keeping the office's four-section structure. Re-inserting
 * replaces the earlier table instead of adding a second one.
 */
export function upsertOptionalPart(blocks: ReportBlock[], key: OptionalPart, body: ReportBlock[]): ReportBlock[] {
  if (partRange(blocks, key)) return replacePart(blocks, key, body);
  const firstSection = blocks.findIndex((item) => item.type === "section");
  let insertAt = blocks.findIndex((item, index) => index > firstSection && item.type === "section");
  if (insertAt < 0) insertAt = blocks.length;
  // "metrics" always follows "load" when both exist.
  if (key === "load") {
    const metrics = blocks.findIndex((item) => item.key === "metrics");
    if (metrics >= 0) insertAt = metrics;
  }
  const numbered = blocks.slice(Math.max(0, firstSection), insertAt).filter((item) => item.type === "subheading").length;
  const label = OPTIONAL_PARTS[key];
  const heading = block("subheading", label.en, `${numbered + 1}. ${label.zh}`, { key });
  const next = [...blocks.slice(0, insertAt), heading, ...body, ...blocks.slice(insertAt)];
  // Renumber the Chinese subheadings of section 1 so 1., 2., 3. stay in order.
  let n = 0;
  return next.map((item, index) => {
    if (index <= firstSection || item.type !== "subheading") return item;
    const end = next.findIndex((other, at) => at > firstSection && other.type === "section");
    if (end >= 0 && index > end) return item;
    n += 1;
    return /^\d+[.．、]\s*/.test(item.zh) ? { ...item, zh: item.zh.replace(/^\d+[.．、]\s*/, `${n}. `) } : item;
  });
}

// ------------------------------------------------------------ week data ----
type WorkoutLike = {
  id: string; assignedWorkoutId?: string; isDraft?: boolean; sessionName?: string; sessionNameCn?: string;
  scheduledDate: string; dayOrder?: number | null; completionStatus?: string; clientNotes?: string;
  sessionRpe?: string | number; sessionDuration?: string | number; sessionLoad?: string | number;
};
type DetailLike = { exerciseId?: string; exerciseName: string; exerciseNameCn?: string; sets?: string; reps?: string };
type LogLike = {
  assignedWorkoutId?: string; exerciseName: string; date: string; setNumber?: string | number; actualReps?: string | number;
  actualWeight?: string | number; actualTime?: string | number; actualDistance?: string | number; completed?: boolean; skipReason?: string;
};
type VideoLike = { assignedWorkoutId?: string; exerciseName?: string; coachReply?: string; workoutDate?: string };

export type WeekExercise = { name: string; nameCn: string; prescription: string; logged: string; skipped: string; coachNote: string };
export type WeekSession = {
  id: string; date: string; name: string; nameCn: string; completed: boolean;
  rpe: number; durationMin: number; load: number; athleteNote: string; coachNote: string; exercises: WeekExercise[];
};

const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const round1 = (value: number) => Math.round(value * 10) / 10;
const baseName = (name: string) => String(name || "").split(" - ")[0].trim();
const sameName = (a: string, b: string) => baseName(a).toLowerCase() === baseName(b).toLowerCase();
const workoutKey = (workout: WorkoutLike) => workout.assignedWorkoutId || workout.id;
const SESSION_NOTE = "session notes";

function loggedText(rows: LogLike[]): string {
  const done = rows.filter((row) => row.completed !== false)
    .sort((a, b) => num(a.setNumber) - num(b.setNumber));
  const sets = done.map((row) => {
    const reps = String(row.actualReps ?? "").trim();
    const weight = String(row.actualWeight ?? "").trim();
    const time = String(row.actualTime ?? "").trim();
    const distance = String(row.actualDistance ?? "").trim();
    if (reps && num(weight) > 0) return `${reps} x ${weight} kg`;
    if (reps) return `${reps} reps`;
    if (time) return `${time} s`;
    if (distance) return `${distance} m`;
    if (num(weight) > 0) return `${weight} kg`;
    return "done";
  });
  if (!sets.length) return "";
  return sets.every((value) => value === sets[0]) ? `${sets.length} x ${sets[0] === "done" ? "completed" : sets[0]}` : sets.join(", ");
}

export function buildWeekSessions(input: {
  workouts: WorkoutLike[]; details: Record<string, DetailLike[]>; logs: LogLike[]; videos: VideoLike[]; from: string; to: string;
}): WeekSession[] {
  return input.workouts
    .filter((workout) => !workout.isDraft)
    .map((workout) => ({ workout, date: coachingDate(workout.scheduledDate) }))
    .filter(({ date }) => date >= input.from && date <= input.to)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.workout.dayOrder ?? 99) - (b.workout.dayOrder ?? 99))
    .map(({ workout, date }) => {
      const key = workoutKey(workout);
      const logs = input.logs.filter((log) => (log.assignedWorkoutId ? log.assignedWorkoutId === key : log.date === date));
      const notes = input.videos.filter((video) => video.assignedWorkoutId === key && String(video.coachReply || "").trim());
      const rpe = num(workout.sessionRpe), durationMin = num(workout.sessionDuration);
      return {
        id: key, date,
        name: String(workout.sessionName || "").trim() || "Training session",
        nameCn: String(workout.sessionNameCn || "").trim(),
        completed: /complete/i.test(String(workout.completionStatus || "")),
        rpe, durationMin, load: num(workout.sessionLoad) || round1(rpe * durationMin),
        athleteNote: String(workout.clientNotes || "").trim(),
        coachNote: notes.filter((video) => String(video.exerciseName || "").trim().toLowerCase() === SESSION_NOTE)
          .map((video) => String(video.coachReply).trim()).join("\n"),
        exercises: (input.details[workout.id] || input.details[key] || []).map((exercise) => {
          const own = logs.filter((log) => sameName(log.exerciseName, exercise.exerciseName));
          return {
            name: exercise.exerciseName,
            nameCn: String(exercise.exerciseNameCn || "").trim(),
            prescription: [exercise.sets, exercise.reps].map((value) => String(value || "").trim()).filter(Boolean).join(" x "),
            logged: loggedText(own),
            skipped: own.length && own.every((log) => log.completed === false) ? String(own[0].skipReason || "skipped") : "",
            coachNote: notes.filter((video) => sameName(String(video.exerciseName || ""), exercise.exerciseName))
              .map((video) => String(video.coachReply).trim()).join("\n"),
          };
        }),
      };
    });
}

/** Day / session / exercise-list blocks for the "sessions" part, from recorded data. */
export function sessionsToBlocks(sessions: WeekSession[]): ReportBlock[] {
  const out: ReportBlock[] = [];
  let lastDate = "";
  for (const session of sessions) {
    if (session.date !== lastDate) {
      out.push(block("day", dayHeadingEn(session.date), dayHeadingZh(session.date)));
      lastDate = session.date;
    }
    out.push(block("paragraph", session.name, session.nameCn || session.name, session.nameCn ? {} : { zhStale: true }));
    const done = session.exercises.filter((exercise) => !exercise.skipped);
    if (done.length) {
      const missing = done.some((exercise) => !exercise.nameCn);
      out.push(block("list", done.map((exercise) => exercise.name).join("\n"),
        done.map((exercise) => exercise.nameCn || exercise.name).join("\n"), missing ? { zhStale: true } : {}));
    }
  }
  return out;
}

// ------------------------------------------------------------- load table --
type WorkloadLike = { dateKey?: string; date?: unknown; techAmRpe?: number; techAmMin?: number; techPmRpe?: number; techPmMin?: number; cardioRpe?: number; cardioMin?: number };
export type LoadRow = { date: string; en: string; zh: string; durationMin: number; rpe: number; load: number };

export function buildLoadRows(input: { workouts: WorkoutLike[]; workload: WorkloadLike[]; from: string; to: string }): LoadRow[] {
  const rows: LoadRow[] = [];
  for (const workout of input.workouts) {
    if (workout.isDraft || !/complete/i.test(String(workout.completionStatus || ""))) continue;
    const date = coachingDate(workout.scheduledDate);
    if (date < input.from || date > input.to) continue;
    const rpe = num(workout.sessionRpe), durationMin = num(workout.sessionDuration);
    const load = num(workout.sessionLoad) || round1(rpe * durationMin);
    if (!load && !durationMin) continue; // nothing measured: not a load row
    const name = String(workout.sessionName || "").trim() || "Training session";
    rows.push({ date, en: name, zh: String(workout.sessionNameCn || "").trim() || name, durationMin, rpe, load });
  }
  for (const log of input.workload) {
    // The day is the tail of the log id; fall back to the stored date.
    const date = isDay(String(log.dateKey || "")) ? String(log.dateKey) : coachingDate(log.date);
    if (!isDay(date) || date < input.from || date > input.to) continue;
    const add = (rpe: unknown, minutes: unknown, en: string, zh: string) => {
      const r = num(rpe), m = num(minutes);
      if (r > 0 && m > 0) rows.push({ date, en, zh, durationMin: m, rpe: r, load: round1(r * m) });
    };
    add(log.techAmRpe, log.techAmMin, "Technical training (morning)", "专项技术训练（上午）");
    add(log.techPmRpe, log.techPmMin, "Technical training (afternoon)", "专项技术训练（下午）");
    add(log.cardioRpe, log.cardioMin, "Conditioning", "有氧训练");
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}
export const totalLoad = (rows: LoadRow[]) => Math.round(rows.reduce((sum, row) => sum + row.load, 0));

const fmt = (value: number) => (value ? String(round1(value)) : "—");
export const signedPct = (now: number, before: number) => {
  if (!(before > 0)) return "";
  const raw = ((now - before) / before) * 100;
  // Large swings read better whole: +137%, not +136.7%.
  const pct = Math.abs(raw) >= 100 ? Math.round(raw) : round1(raw);
  return `${pct > 0 ? "+" : ""}${pct}%`;
};
/** A bilingual table of the week's sessions with a total row, plus one summary sentence. */
export function loadBlocks(rows: LoadRow[], previousTotal: number): ReportBlock[] {
  if (!rows.length) return [];
  const total = totalLoad(rows);
  const minutes = Math.round(rows.reduce((sum, row) => sum + row.durationMin, 0));
  const line = (lang: "en" | "zh") => (row: LoadRow) =>
    [lang === "en" ? shortDateEn(row.date) : shortDateZh(row.date), row[lang], fmt(row.durationMin), fmt(row.rpe), fmt(row.load)].join(" | ");
  const en = ["Date | Session | Duration (min) | RPE | Load (AU)", ...rows.map(line("en")), `Weekly total |  | ${minutes} |  | ${total}`].join("\n");
  const zh = ["日期 | 训练内容 | 时长（分钟） | RPE | 负荷（AU）", ...rows.map(line("zh")), `本周合计 |  | ${minutes} |  | ${total}`].join("\n");
  const change = signedPct(total, previousTotal);
  return [
    block("table", en, zh),
    block("paragraph",
      `Total training load this week was ${total} AU (session RPE x duration) across ${rows.length} session${rows.length === 1 ? "" : "s"}${change ? `, compared with ${previousTotal} AU the previous week (${change})` : ""}.`,
      `本周训练总负荷为 ${total} AU（主观疲劳程度 RPE × 训练时长），共 ${rows.length} 次训练${change ? `；上周为 ${previousTotal} AU（${change}）` : ""}。`),
  ];
}

// ----------------------------------------------------------- metric table --
type MetricLike = { metricType?: string; metricName?: string; metricValue?: string | number; metricUnit?: string; measuredAt?: string; sourceTestName?: string };
export type MetricChange = {
  id: string; en: string; zh: string; unit: string; source: "test" | "training";
  latest: { value: number; date: string };
  previous: { value: number; date: string } | null;
};

/** Each recorded test metric: its latest value up to `to`, against the value before it. */
export function buildMetricChanges(metrics: MetricLike[], to: string): MetricChange[] {
  const groups = new Map<string, Array<{ value: number; date: string; name: string; unit: string }>>();
  for (const metric of metrics) {
    const date = String(metric.measuredAt || "").slice(0, 10);
    const value = Number(metric.metricValue);
    const name = String(metric.metricName || metric.metricType || "").trim();
    if (!isDay(date) || date > to || !Number.isFinite(value) || !name) continue;
    const unit = String(metric.metricUnit || "").trim();
    const id = [metric.metricType, name, unit].map((value) => String(value || "").trim().toLowerCase()).join("|");
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push({ value, date, name, unit });
  }
  const out: MetricChange[] = [];
  for (const [id, entries] of groups) {
    // Stable sort: several rows can share one date, and API order then decides
    // which is "latest" (CLAUDE.md #47), the same as the athlete's own screen.
    const sorted = entries.map((entry, index) => ({ entry, index })).sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.index - b.index).map((item) => item.entry);
    const latest = sorted[sorted.length - 1];
    const before = [...sorted].reverse().find((entry) => entry.date < latest.date) || null;
    out.push({
      id: `test:${id}`, en: latest.name, zh: latest.name, unit: latest.unit, source: "test",
      latest: { value: latest.value, date: latest.date },
      previous: before ? { value: before.value, date: before.date } : null,
    });
  }
  return out.sort((a, b) => b.latest.date.localeCompare(a.latest.date) || a.en.localeCompare(b.en));
}

/**
 * Estimated 1RM from logged training sets: the best single set this week
 * against the best single set before it. Computed PER SET (Epley), never from
 * a best weight and a best rep count taken from different sets (#47).
 */
export function buildStrengthChanges(logs: LogLike[], from: string, to: string, namesCn: Record<string, string> = {}): MetricChange[] {
  const best = new Map<string, { name: string; week: { value: number; date: string } | null; before: { value: number; date: string } | null }>();
  for (const log of logs) {
    const weight = Number(log.actualWeight), reps = Number(log.actualReps);
    const date = String(log.date || "").slice(0, 10);
    if (log.completed === false || !isDay(date) || date > to || !(weight > 0) || !(reps >= 1) || reps > 12) continue;
    const name = baseName(log.exerciseName);
    if (!name) continue;
    const e1rm = round1(reps === 1 ? weight : weight * (1 + reps / 30));
    const id = name.toLowerCase();
    if (!best.has(id)) best.set(id, { name, week: null, before: null });
    const entry = best.get(id)!;
    const slot = date >= from ? "week" : "before";
    if (!entry[slot] || e1rm > entry[slot]!.value) entry[slot] = { value: e1rm, date };
  }
  const out: MetricChange[] = [];
  for (const [id, entry] of best) {
    if (!entry.week) continue;
    const zhName = namesCn[id] || "";
    out.push({
      id: `e1rm:${id}`, en: `${entry.name} (estimated 1RM)`, zh: `${zhName || entry.name}（估算1RM）`, unit: "kg", source: "training",
      latest: entry.week, previous: entry.before,
    });
  }
  return out.sort((a, b) => a.en.localeCompare(b.en));
}

export function metricBlocks(changes: MetricChange[]): ReportBlock[] {
  if (!changes.length) return [];
  const cell = (point: { value: number; date: string } | null, unit: string, lang: "en" | "zh") =>
    point ? `${round1(point.value)}${unit ? ` ${unit}` : ""} (${lang === "en" ? shortDateEn(point.date) : shortDateZh(point.date)})` : "—";
  const row = (lang: "en" | "zh") => (change: MetricChange) => [
    change[lang], cell(change.previous, change.unit, lang), cell(change.latest, change.unit, lang),
    change.previous ? signedPct(change.latest.value, change.previous.value) || "—" : lang === "en" ? "Baseline" : "基线",
  ].join(" | ");
  // The Chinese cell falls back to the English name; flag it so "Update
  // Chinese" translates the names rather than shipping an English table.
  const stale = changes.some((change) => change.zh === change.en || /[A-Za-z]{4,}/.test(change.zh));
  return [block("table",
    ["Metric | Previous | Latest | Change", ...changes.map(row("en"))].join("\n"),
    ["指标 | 上次 | 本次 | 变化", ...changes.map(row("zh"))].join("\n"),
    stale ? { zhStale: true } : {})];
}

/** Compact plain text of the week's recorded facts, given to the AI as context. */
export function weekDataText(sessions: WeekSession[], load: LoadRow[], previousTotal: number, metrics: MetricChange[]): string {
  const lines: string[] = [];
  for (const session of sessions) {
    lines.push(`${session.date} (${dayHeadingEn(session.date)}): ${session.name}${session.nameCn ? ` / ${session.nameCn}` : ""} [${session.completed ? "completed" : "planned, not logged"}]${session.rpe ? `, session RPE ${session.rpe}` : ""}${session.durationMin ? `, ${session.durationMin} min` : ""}`);
    for (const exercise of session.exercises) {
      lines.push(`  - ${exercise.name}${exercise.nameCn ? ` / ${exercise.nameCn}` : ""}${exercise.prescription ? ` (planned ${exercise.prescription})` : ""}${exercise.logged ? `: logged ${exercise.logged}` : ""}${exercise.skipped ? `: SKIPPED (${exercise.skipped})` : ""}${exercise.coachNote ? ` | coach note: ${exercise.coachNote.replace(/\n/g, " ")}` : ""}`);
    }
    if (session.coachNote) lines.push(`  coach's session note: ${session.coachNote.replace(/\n/g, " ")}`);
    if (session.athleteNote) lines.push(`  athlete's comment: ${session.athleteNote.replace(/\n/g, " ")}`);
  }
  if (load.length) lines.push(`Training load (session RPE x minutes): ${totalLoad(load)} AU over ${load.length} sessions${previousTotal ? `; previous week ${previousTotal} AU` : ""}.`);
  for (const change of metrics) {
    lines.push(`Metric: ${change.en}: ${round1(change.latest.value)} ${change.unit} on ${change.latest.date}${change.previous ? `, previously ${round1(change.previous.value)} ${change.unit} on ${change.previous.date}` : " (first record)"}`);
  }
  return lines.join("\n");
}

// --------------------------------------------------------------- layout ----
const esc = (value: string) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (value: string) => String(value || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const multiline = (value: string) => lines(value).map(esc).join("<br>");
export const tableRows = (value: string) => lines(value).map((line) => line.split("|").map((cell) => cell.trim()));

// Chinese over English inside one heading or cell. The line break is a real
// <br>: Word ignores display:block on a span and would run the two together.
const stacked = (zh: string, en: string) => [zh ? `<span class="zh">${zh}</span>` : "", en ? `<span class="en">${en}</span>` : ""].filter(Boolean).join("<br>");

function blockHtml(item: ReportBlock): string {
  const en = item.en.trim(), zh = item.zh.trim();
  if (!en && !zh) return "";
  if (item.type === "section") return `<h2 class="wr-section">${stacked(esc(zh), esc(en))}</h2>`;
  if (item.type === "subheading" || item.type === "day") return `<h3 class="wr-${item.type}">${stacked(esc(zh), esc(en))}</h3>`;
  if (item.type === "list") {
    const a = lines(zh), b = lines(en);
    const count = Math.max(a.length, b.length);
    return `<div class="wr-list">${Array.from({ length: count }, (_, i) => `<p>${[a[i], b[i]].filter(Boolean).map(esc).join(" / ")}</p>`).join("")}</div>`;
  }
  if (item.type === "table") {
    const a = tableRows(zh), b = tableRows(en);
    const count = Math.max(a.length, b.length);
    const columns = Math.max(0, ...a.map((row) => row.length), ...b.map((row) => row.length));
    const rows = Array.from({ length: count }, (_, r) => {
      const tag = r === 0 ? "th" : "td";
      const cells = Array.from({ length: columns }, (_, c) => {
        const top = a[r]?.[c] || "", bottom = b[r]?.[c] || "";
        // Numbers and dashes are the same in both languages: print them once.
        const same = top === bottom || !top || !bottom;
        // Names read left-aligned, numbers centred (a class: Word has no :first-child).
        return `<${tag}${c < 2 && columns > 2 ? ' class="l"' : ""}>${same ? esc(top || bottom) : stacked(esc(top), esc(bottom))}</${tag}>`;
      }).join("");
      return `<tr>${cells}</tr>`;
    }).join("");
    return `<table class="wr-table">${rows}</table>`;
  }
  return `<div class="wr-para">${zh ? `<p class="zh">${multiline(zh)}</p>` : ""}${en ? `<p class="en">${multiline(en)}</p>` : ""}</div>`;
}

export const REPORT_CSS = `
.wr-doc { font-family: "Times New Roman", "Songti SC", "SimSun", "Noto Serif CJK SC", "Source Han Serif SC", serif; color: #000; font-size: 11pt; line-height: 1.55; }
.wr-doc .en { font-family: Arial, Helvetica, sans-serif; }
.wr-title { text-align: center; margin: 0 0 14pt; }
.wr-title .zh { font-size: 16pt; font-weight: 700; }
.wr-title .en { font-size: 14pt; font-weight: 700; line-height: 1.3; }
.wr-meta { margin: 0 0 16pt; }
.wr-meta p { margin: 0; text-align: left; }
.wr-meta .en { text-align: left; font-size: 9.5pt; color: #333; }
.wr-section { margin: 18pt 0 8pt; font-size: 14pt; font-weight: 700; break-after: avoid; page-break-after: avoid; }
.wr-section .en { font-size: 12pt; }
.wr-subheading, .wr-day { margin: 12pt 0 4pt; font-size: 11pt; font-weight: 700; break-after: avoid; }
.wr-subheading .en, .wr-day .en { font-size: 10.5pt; }
.wr-para { margin: 0 0 10pt; }
.wr-para p { margin: 0; }
.wr-para .zh { text-align: justify; }
.wr-para .en { font-size: 9.5pt; color: #333; margin-top: 2pt; }
.wr-list { margin: 0 0 8pt; }
.wr-list p { margin: 0; text-align: left; break-inside: avoid; page-break-inside: avoid; }
.wr-table { border-collapse: collapse; width: 100%; margin: 4pt 0 10pt; font-size: 9.5pt; }
.wr-table tr { break-inside: avoid; page-break-inside: avoid; }
.wr-table th, .wr-table td { border: 0.75pt solid #000; padding: 3pt 5pt; text-align: center; vertical-align: middle; }
.wr-table th { font-weight: 700; background: #f0f0f0; }
.wr-table .l { text-align: left; }
.wr-table .en { font-size: 8.5pt; color: #333; }
`;

/** The report body, shared by the on-screen preview, the print view and Word. */
export function reportBodyHtml(doc: ReportDoc): string {
  const h = doc.header;
  const pair = (a: string, b: string) => [a, b].filter((value) => value.trim()).join(" ｜ ");
  const zhMeta = [
    // A name with no Chinese form recorded is printed as it is, never dropped.
    pair(h.athleteZh || h.athleteEn ? `运动员：${esc(h.athleteZh || h.athleteEn)}` : "", h.coachZh || h.coachEn ? `体能教练：${esc(h.coachZh || h.coachEn)}` : ""),
    pair(h.datesZh ? `训练日期：${esc(h.datesZh)}` : "", h.reportDateZh ? `总结日期：${esc(h.reportDateZh)}` : ""),
  ].filter(Boolean);
  const enMeta = [
    [h.athleteEn ? `Athlete: ${esc(h.athleteEn)}` : "", h.coachEn ? `Strength and conditioning coach: ${esc(h.coachEn)}` : ""].filter(Boolean).join(" | "),
    [h.datesEn ? `Training dates: ${esc(h.datesEn)}` : "", h.reportDateEn ? `Report date: ${esc(h.reportDateEn)}` : ""].filter(Boolean).join(" | "),
  ].filter(Boolean);
  return [
    `<div class="wr-doc">`,
    `<h1 class="wr-title">${stacked(multiline(h.titleZh), multiline(h.titleEn))}</h1>`,
    `<div class="wr-meta">${zhMeta.map((line) => `<p class="zh">${line}</p>`).join("")}${enMeta.map((line) => `<p class="en">${line}</p>`).join("")}</div>`,
    doc.blocks.map(blockHtml).join("\n"),
    `</div>`,
  ].join("\n");
}

/** A standalone A4 page for the browser's Print / Save as PDF. */
export function reportPrintHtml(doc: ReportDoc, title: string): string {
  const running = esc(doc.header.runningZh.trim()).replace(/\\/g, "\\\\").replace(/"/g, "'");
  return `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: A4; margin: 24mm 20mm 20mm; @top-left { content: "${running}"; font-family: "Times New Roman", "Songti SC", "SimSun", serif; font-size: 9pt; border-bottom: 0.5pt solid #999; padding-bottom: 2mm; vertical-align: bottom; } @top-right { content: counter(page); font-size: 9pt; border-bottom: 0.5pt solid #999; padding-bottom: 2mm; vertical-align: bottom; } }
html, body { margin: 0; padding: 0; background: #fff; }
${REPORT_CSS}
@media screen { body { padding: 16px; max-width: 800px; margin: 0 auto; } }
</style></head><body>${reportBodyHtml(doc)}</body></html>`;
}

/**
 * A Word-readable document (HTML saved as .doc). The header/footer table is
 * Word's own single-file convention: Word lifts the two divs into the page
 * header and footer. The hidden wrapper keeps the leftover table from being
 * laid out, which otherwise adds a blank last page (checked in Word itself).
 */
export function reportWordHtml(doc: ReportDoc, title: string): string {
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->
<style>
@page Section1 { size: 595.3pt 841.9pt; margin: 72pt 62pt 62pt 62pt; mso-header-margin: 36pt; mso-footer-margin: 30pt; mso-header: h1; mso-footer: f1; }
div.Section1 { page: Section1; }
table#wr-hf { margin: 0in 0in 0in 900in; width: 1px; height: 1px; overflow: hidden; }
p.MsoHeader { margin: 0; font-size: 9pt; border-bottom: solid #999 0.5pt; padding-bottom: 2pt; }
p.MsoFooter { margin: 0; font-size: 9pt; text-align: center; }
${REPORT_CSS}
</style></head><body><div class="Section1">
${reportBodyHtml(doc)}
<div style="mso-hide:all;display:none"><table id="wr-hf" border="0" cellspacing="0" cellpadding="0"><tr><td>
<div style="mso-element:header" id="h1"><p class="MsoHeader">${esc(doc.header.runningZh)}</p></div>
<div style="mso-element:footer" id="f1"><p class="MsoFooter"><span style="mso-field-code: PAGE "></span></p></div>
</td></tr></table></div>
</div></body></html>`;
}

export function reportFileName(doc: ReportDoc, weekStart: string, weekEnd: string): string {
  const who = (doc.header.athleteEn || doc.header.athleteZh || "Athlete").trim().replace(/[\\/:*?"<>|\s]+/g, "_");
  return `${who}_Weekly_Training_Report_${weekStart}_${weekEnd.slice(8)}`;
}
