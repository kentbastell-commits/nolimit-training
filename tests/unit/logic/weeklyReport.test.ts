import { describe, expect, it } from "vitest";
import {
  addDays, block, buildLoadRows, buildMetricChanges, buildStrengthChanges, buildWeekSessions, dayHeadingEn, dayHeadingZh,
  loadBlocks, metricBlocks, newReportDoc, normalizeDoc, partBlocks, partHasContent, rangeEn, rangeZh, replacePart,
  reportBodyHtml, reportFileName, reportPrintHtml, reportWordHtml, sessionsToBlocks, signedPct, upsertOptionalPart, weekDataText, weekStartOf,
} from "../../../src/weeklyReport.ts";

// 2026-12-09 00:00 China time, as the server stores scheduled dates.
const china = (day: string) => String(Date.parse(`${day}T00:00:00+08:00`));
const doc = () => newReportDoc({ from: "2026-12-09", to: "2026-12-13", reportDate: "2026-12-13", athleteEn: "Li Meini", athleteZh: "李美妮", coachEn: "Kent Bastell" });

describe("report dates", () => {
  it("writes the headings the team office uses", () => {
    expect(dayHeadingEn("2026-12-09")).toBe("Wednesday, December 9");
    expect(dayHeadingZh("2026-12-09")).toBe("12月9日（周三）");
    expect(dayHeadingZh("2026-12-13")).toBe("12月13日（周日）");
    expect(rangeEn("2026-12-09", "2026-12-13")).toBe("December 9–13, 2026");
    expect(rangeZh("2026-12-09", "2026-12-13")).toBe("2026年12月9日—13日");
    expect(rangeEn("2026-11-30", "2026-12-06")).toBe("November 30 – December 6, 2026");
    expect(rangeZh("2026-11-30", "2026-12-06")).toBe("2026年11月30日—12月6日");
    expect(rangeZh("2026-12-28", "2027-01-03")).toBe("2026年12月28日—2027年1月3日");
  });
  it("does date arithmetic on calendar days, across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(weekStartOf("2026-12-13")).toBe("2026-12-07"); // Sunday belongs to the week that began Monday
    expect(weekStartOf("2026-12-07")).toBe("2026-12-07");
  });
});

describe("report template", () => {
  it("uses the confirmed bilingual name for the account nickname and repairs existing report text", () => {
    const fresh = newReportDoc({ from: "2026-12-14", to: "2026-12-20", reportDate: "2026-12-20", athleteEn: "mei小ni" });
    expect(fresh.header).toMatchObject({ athleteEn: "Li Meini", athleteZh: "李美妮" });
    const repaired = normalizeDoc({ header: { athleteEn: "mei小ni", athleteZh: "Li Meini" }, blocks: [block("paragraph", "mei小ni trained.", "Li Meini完成训练。") ] }, fresh);
    expect(repaired.header).toMatchObject({ athleteEn: "Li Meini", athleteZh: "李美妮" });
    expect(repaired.blocks[0]).toMatchObject({ en: "Li Meini trained.", zh: "李美妮完成训练。" });
    expect(reportFileName(repaired, "2026-12-14", "2026-12-20")).toMatch(/^Li_Meini_/);
    const other = newReportDoc({ from: "2026-12-14", to: "2026-12-20", reportDate: "2026-12-20", athleteEn: "Someone Else", athleteZh: "其他姓名" });
    expect(normalizeDoc(other, other).header).toMatchObject({ athleteEn: "Someone Else", athleteZh: "其他姓名" });
  });
  it("starts with the four official sections and the athlete's heading", () => {
    const d = doc();
    expect(d.blocks.filter((b) => b.type === "section").map((b) => b.zh)).toEqual([
      "一、本周训练目标及计划执行情况", "二、本周训练过程中存在的问题及解决措施", "三、本周小结", "四、下周工作计划",
    ]);
    expect(d.header).toMatchObject({ athleteZh: "李美妮", datesZh: "2026年12月9日—13日", reportDateEn: "December 13, 2026", coachEn: "Kent Bastell" });
  });
  it("carries the team heading over from the previous report but never its dates or athlete", () => {
    const next = newReportDoc({ from: "2026-12-14", to: "2026-12-20", reportDate: "2026-12-20", athleteEn: "Someone Else", base: { ...doc().header, runningZh: "国家队", coachZh: "肯特" } });
    expect(next.header.runningZh).toBe("国家队");
    expect(next.header.coachZh).toBe("肯特");
    expect(next.header.athleteEn).toBe("Someone Else");
    expect(next.header.athleteZh).toBe("");
    expect(next.header.datesEn).toBe("December 14–20, 2026");
  });
  it("replaces one part and leaves the others alone", () => {
    const d = doc();
    expect(partHasContent(d.blocks, "summary")).toBe(false);
    const next = replacePart(d.blocks, "summary", [block("paragraph", "Went well.", "表现良好。"), block("paragraph", "Second.", "第二段。")]);
    expect(partBlocks(next, "summary").map((b) => b.en)).toEqual(["Went well.", "Second."]);
    expect(partBlocks(next, "plan")).toHaveLength(1);
    expect(next.filter((b) => b.type === "section")).toHaveLength(4);
    // An emptied part keeps a blank paragraph to type into.
    expect(partBlocks(replacePart(next, "summary", []), "summary")).toHaveLength(1);
  });
  it("opens a damaged stored report instead of failing", () => {
    const fallback = doc();
    expect(normalizeDoc(null, fallback).blocks).toHaveLength(fallback.blocks.length);
    const repaired = normalizeDoc({ header: { athleteZh: 5, titleZh: "标题" }, blocks: [{ type: "paragraph", en: 7 }, { type: "bogus" }, null], notes: 3 }, fallback);
    expect(repaired.blocks).toHaveLength(1);
    expect(repaired.blocks[0]).toMatchObject({ type: "paragraph", en: "7", zh: "" });
    expect(repaired.header.titleZh).toBe("标题");
    expect(repaired.header.athleteZh).toBe("李美妮");
    expect(repaired.notes).toBe("3");
  });
});

const workouts = [
  { id: "AW-1", assignedWorkoutId: "AW-1", programId: "PR-1", sessionName: "General prep A", sessionNameCn: "一般准备A", scheduledDate: china("2026-12-09"), completionStatus: "Completed", clientNotes: "", sessionRpe: "6", sessionDuration: "50" },
  { id: "AW-2", assignedWorkoutId: "AW-2", sessionName: "Finger training", scheduledDate: china("2026-12-13"), completionStatus: "Scheduled", clientNotes: "" },
  { id: "AW-3", assignedWorkoutId: "AW-3", sessionName: "Draft", scheduledDate: china("2026-12-10"), completionStatus: "Scheduled", isDraft: true },
  { id: "AW-0", assignedWorkoutId: "AW-0", sessionName: "Last week", scheduledDate: china("2026-12-03"), completionStatus: "Completed", sessionRpe: "5", sessionDuration: "40" },
];
const details = {
  "AW-1": [{ exerciseName: "Bench Pull", exerciseNameCn: "俯卧划船", sets: "2", reps: "8" }, { exerciseName: "Split Squat", exerciseNameCn: "", sets: "2", reps: "10" }, { exerciseName: "Bench Press", exerciseNameCn: "卧推", sets: "2", reps: "8" }],
  "AW-2": [{ exerciseName: "Pinch Hold", exerciseNameCn: "捏握保持", sets: "3", reps: "10s" }],
};
const logs = [
  { assignedWorkoutId: "AW-1", exerciseName: "Bench Pull", date: "2026-12-09", setNumber: "1", actualReps: "8", actualWeight: "40", completed: true },
  { assignedWorkoutId: "AW-1", exerciseName: "Bench Pull", date: "2026-12-09", setNumber: "2", actualReps: "8", actualWeight: "40", completed: true },
  { assignedWorkoutId: "AW-1", exerciseName: "Split Squat - Left", date: "2026-12-09", setNumber: "1", actualReps: "", actualWeight: "", completed: false, skipReason: "Pain/discomfort" },
  { assignedWorkoutId: "AW-1", exerciseName: "Bench Press", date: "2026-12-09", setNumber: "1", actualReps: "5", actualWeight: "50", completed: true },
  { assignedWorkoutId: "AW-0", exerciseName: "Bench Press", date: "2026-12-03", setNumber: "1", actualReps: "10", actualWeight: "40", completed: true },
  { assignedWorkoutId: "AW-0", exerciseName: "Bench Press", date: "2026-12-03", setNumber: "2", actualReps: "3", actualWeight: "45", completed: true },
];
const videos = [
  { assignedWorkoutId: "AW-1", exerciseName: "Bench Pull", coachReply: "Elbows flared." },
  { assignedWorkoutId: "AW-1", exerciseName: "Session notes", coachReply: "Pain 2/10." },
  { assignedWorkoutId: "AW-0", exerciseName: "Bench Pull", coachReply: "Other week." },
];

describe("this week's training from the app", () => {
  const sessions = buildWeekSessions({ workouts, details, logs, videos, from: "2026-12-09", to: "2026-12-13" });
  it("lists the week's published sessions in date order with what was logged", () => {
    expect(sessions.map((s) => [s.date, s.name, s.completed])).toEqual([["2026-12-09", "General prep A", true], ["2026-12-13", "Finger training", false]]);
    const [pull, squat] = sessions[0].exercises;
    expect(pull).toMatchObject({ name: "Bench Pull", nameCn: "俯卧划船", prescription: "2 x 8", logged: "2 x 8 x 40 kg", coachNote: "Elbows flared.", skipped: "" });
    expect(squat.skipped).toBe("Pain/discomfort");
    expect(sessions[0].coachNote).toBe("Pain 2/10.");
    expect(sessions[0].load).toBe(300);
  });
  it("turns them into day, session and exercise-list blocks, flagging missing Chinese", () => {
    const blocks = sessionsToBlocks(sessions);
    expect(blocks.map((b) => b.type)).toEqual(["day", "paragraph", "list", "day", "paragraph", "list"]);
    expect(blocks[0]).toMatchObject({ en: "Wednesday, December 9", zh: "12月9日（周三）" });
    expect(blocks[1]).toMatchObject({ en: "General prep A", zh: "一般准备A" });
    // The skipped exercise is left out of what was done.
    expect(blocks[2].en).toBe("Bench Pull\nBench Press");
    expect(blocks[2].zh).toBe("俯卧划船\n卧推");
    expect(blocks[2].zhStale).toBeUndefined();
    expect(blocks[4].zhStale).toBe(true); // no Chinese session name recorded
  });
  it("describes the week to the AI in plain text, coach notes included", () => {
    const text = weekDataText(sessions, [], 0, []);
    expect(text).toContain("2026-12-09 (Wednesday, December 9): General prep A / 一般准备A [completed], session RPE 6, 50 min");
    expect(text).toContain("Bench Pull / 俯卧划船 (planned 2 x 8): logged 2 x 8 x 40 kg | coach note: Elbows flared.");
    expect(text).toContain("SKIPPED (Pain/discomfort)");
    expect(text).toContain("[planned, not logged]");
  });
});

describe("training load table", () => {
  const workload = [{ dateKey: "2026-12-10", techAmRpe: 7, techAmMin: 120, techPmRpe: 0, techPmMin: 0, cardioRpe: 4, cardioMin: 30 }, { dateKey: "2026-12-01", techAmRpe: 9, techAmMin: 100 }];
  const rows = buildLoadRows({ workouts, workload, from: "2026-12-09", to: "2026-12-13" });
  it("counts logged sessions plus the athlete's reported technical and conditioning work", () => {
    expect(rows.map((r) => [r.date, r.en, r.load])).toEqual([
      ["2026-12-09", "General prep A", 300], ["2026-12-10", "Technical training (morning)", 840], ["2026-12-10", "Conditioning", 120],
    ]);
  });
  it("writes a bilingual table with a total row and the change on last week", () => {
    const previous = buildLoadRows({ workouts, workload, from: "2026-12-04", to: "2026-12-08" });
    expect(previous).toHaveLength(0);
    const [table, sentence] = loadBlocks(rows, 1000);
    expect(table.type).toBe("table");
    expect(table.en.split("\n")[0]).toBe("Date | Session | Duration (min) | RPE | Load (AU)");
    expect(table.en.split("\n").pop()).toBe("Weekly total |  | 200 |  | 1260");
    expect(table.zh.split("\n")[1]).toBe("12月9日 | 一般准备A | 50 | 6 | 300");
    expect(table.zh.split("\n")).toHaveLength(table.en.split("\n").length);
    expect(sentence.en).toContain("1260 AU");
    expect(sentence.en).toContain("1000 AU the previous week (+26%)");
    expect(sentence.zh).toContain("上周为 1000 AU（+26%）");
    expect(loadBlocks(rows, 0)[1].en).not.toContain("previous week");
    expect(loadBlocks([], 500)).toEqual([]);
  });
  it("reads the day from the stored date when the log id carries none", () => {
    const byDate = buildLoadRows({ workouts: [], workload: [{ dateKey: "WL-1", date: Date.parse("2026-12-10T00:00:00+08:00"), techPmRpe: 6, techPmMin: 90 }], from: "2026-12-09", to: "2026-12-13" });
    expect(byDate).toEqual([{ date: "2026-12-10", en: "Technical training (afternoon)", zh: "专项技术训练（下午）", durationMin: 90, rpe: 6, load: 540 }]);
  });
  it("reports change as a signed percentage and nothing when there is no baseline", () => {
    expect(signedPct(110, 100)).toBe("+10%");
    expect(signedPct(90, 100)).toBe("-10%");
    expect(signedPct(100, 0)).toBe("");
  });
});

describe("metric changes", () => {
  const metrics = [
    { metricType: "Finger MVC", metricName: "Finger MVC - right", metricValue: "42", metricUnit: "kg", measuredAt: "2026-11-20" },
    { metricType: "Finger MVC", metricName: "Finger MVC - right", metricValue: "45", metricUnit: "kg", measuredAt: "2026-12-12" },
    { metricType: "1RM", metricName: "Bench Press 1RM", metricValue: "60", metricUnit: "kg", measuredAt: "2026-12-12" },
    { metricType: "1RM", metricName: "Bench Press 1RM", metricValue: "70", metricUnit: "kg", measuredAt: "2026-12-20" }, // after the report week
    { metricType: "MAS", metricName: "MAS", metricValue: "not a number", metricUnit: "km/h", measuredAt: "2026-12-10" },
  ];
  it("compares each test's latest value with the one before it, ignoring later tests", () => {
    const changes = buildMetricChanges(metrics, "2026-12-13");
    expect(changes).toHaveLength(2);
    const mvc = changes.find((c) => c.en === "Finger MVC - right")!;
    expect(mvc).toMatchObject({ latest: { value: 45, date: "2026-12-12" }, previous: { value: 42, date: "2026-11-20" }, unit: "kg", source: "test" });
    expect(changes.find((c) => c.en === "Bench Press 1RM")).toMatchObject({ latest: { value: 60 }, previous: null });
  });
  it("estimates 1RM per set, never from a best weight and best reps of different sets", () => {
    const [bench] = buildStrengthChanges(logs, "2026-12-09", "2026-12-13", { "bench press": "卧推" }).filter((c) => c.en.startsWith("Bench Press"));
    // This week: 50 x 5 -> 58.3. Before: 40 x 10 -> 53.3 and 45 x 3 -> 49.5; the wrong 45 x 10 would be 60.
    expect(bench.latest.value).toBe(58.3);
    expect(bench.previous?.value).toBe(53.3);
    expect(bench.zh).toBe("卧推（估算1RM）");
    expect(bench.source).toBe("training");
    // Nothing logged this week for an exercise means no row for it.
    expect(buildStrengthChanges(logs, "2026-12-14", "2026-12-20")).toEqual([]);
  });
  it("writes the table and flags English names left in the Chinese column", () => {
    const [table] = metricBlocks(buildMetricChanges(metrics, "2026-12-13"));
    expect(table.en.split("\n")).toEqual([
      "Metric | Previous | Latest | Change",
      "Bench Press 1RM | — | 60 kg (Dec 12) | Baseline",
      "Finger MVC - right | 42 kg (Nov 20) | 45 kg (Dec 12) | +7.1%",
    ]);
    expect(table.zh.split("\n")[2]).toBe("Finger MVC - right | 42 kg (11月20日) | 45 kg (12月12日) | +7.1%");
    expect(table.zhStale).toBe(true);
    expect(metricBlocks([])).toEqual([]);
  });
});

describe("optional data sections", () => {
  it("adds load then metrics as numbered subheadings inside section 1 and replaces on re-insert", () => {
    let blocks = doc().blocks;
    blocks = upsertOptionalPart(blocks, "metrics", [block("table", "Metric | Latest", "指标 | 本次")]);
    blocks = upsertOptionalPart(blocks, "load", [block("table", "Date | Load", "日期 | 负荷")]);
    const section2 = blocks.findIndex((b) => b.key === "issues");
    const subs = blocks.slice(0, section2).filter((b) => b.type === "subheading");
    expect(subs.map((b) => [b.key, b.zh])).toEqual([
      ["objectives", "1. 本周训练目标"], ["sessions", "2. 计划执行情况（不含康复训练）"], ["load", "3. 训练负荷"], ["metrics", "4. 测试指标变化"],
    ]);
    const again = upsertOptionalPart(blocks, "load", [block("table", "Date | Load\nDec 9 | 300", "日期 | 负荷\n12月9日 | 300")]);
    expect(again.filter((b) => b.key === "load")).toHaveLength(1);
    expect(partBlocks(again, "load")[0].en).toContain("Dec 9 | 300");
    expect(again.filter((b) => b.type === "section")).toHaveLength(4);
  });
});

describe("report layout", () => {
  const d = doc();
  d.blocks = replacePart(d.blocks, "objectives", [block("paragraph", "Objective 1: <b>pain</b> & load.", "目标一：疼痛管理。")]);
  d.blocks = replacePart(d.blocks, "sessions", [block("day", "Wednesday, December 9", "12月9日（周三）"), block("list", "Wrist flexion\nWrist extension", "腕屈曲\n腕伸展")]);
  d.blocks = upsertOptionalPart(d.blocks, "load", [block("table", "Date | Load (AU)\nDec 9 | 300", "日期 | 负荷（AU）\n12月9日 | 300")]);
  it("prints Chinese first, pairs list items, and escapes what the coach typed", () => {
    const html = reportBodyHtml(d);
    expect(html).toContain("国家攀岩队攀石难度组体能训练周总结");
    expect(html).toContain("运动员：李美妮 ｜ 体能教练：Kent Bastell");
    expect(html).toContain("Athlete: Li Meini | Strength and conditioning coach: Kent Bastell");
    expect(html).toContain("<p>腕屈曲 / Wrist flexion</p><p>腕伸展 / Wrist extension</p>");
    expect(html).toContain("Objective 1: &lt;b&gt;pain&lt;/b&gt; &amp; load.");
    expect(html).not.toContain("<b>pain</b>");
    // A number that is the same in both languages is printed once.
    expect(html).toContain("<td>300</td>");
    // Chinese over English with a real line break, so Word keeps them apart.
    expect(html).toContain('<th><span class="zh">负荷（AU）</span><br><span class="en">Load (AU)</span></th>');
    expect(html).toContain('<h2 class="wr-section"><span class="zh">一、本周训练目标及计划执行情况</span><br><span class="en">1. Weekly Training Objectives and Implementation</span></h2>');
    // Empty blocks are not printed.
    expect(html.match(/wr-para/g)).toHaveLength(1);
  });
  it("prints a name that has no Chinese form instead of dropping the line", () => {
    const plain = newReportDoc({ from: "2026-12-09", to: "2026-12-13", reportDate: "2026-12-13", athleteEn: "Wang Lan", coachEn: "Kent Bastell" });
    expect(reportBodyHtml(plain)).toContain("运动员：Wang Lan ｜ 体能教练：Kent Bastell");
  });
  it("builds a print page with the running header and a Word file with its header and page number", () => {
    const print = reportPrintHtml(d, "x");
    expect(print).toContain('@top-left { content: "国家攀岩队攀石难度组"');
    expect(print).toContain("size: A4");
    const word = reportWordHtml(d, "x");
    expect(word).toContain("mso-header: h1");
    expect(word).toContain('<p class="MsoHeader">国家攀岩队攀石难度组</p>');
    expect(word).toContain("mso-field-code: PAGE");
    // Hidden, or Word lays the leftover table out as a blank last page.
    expect(word).toContain('<div style="mso-hide:all;display:none"><table id="wr-hf"');
    expect(reportFileName(d, "2026-12-09", "2026-12-13")).toBe("Li_Meini_Weekly_Training_Report_2026-12-09_13");
  });
});
