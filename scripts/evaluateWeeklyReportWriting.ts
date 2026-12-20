// Manual model evaluation with invented, anonymous training facts. No DB reads
// or writes. Run with the app's existing AI configuration; never in unit tests.
import { writeFileSync } from "node:fs";
import { draftPart, reviseBlock, translateBlock } from "../server/reportAi.ts";

const people = [{ en: "Sample Athlete", zh: "示例运动员" }];
const noEditorial = (s: string) => !/to confirm|not recorded|record clarification|待确认|记录说明|未记录/.test(s);
const results: Array<{ name: string; ok: boolean; result: unknown }> = [];
async function check(name: string, work: () => Promise<any>, verify: (text: string, result: any) => boolean) {
  const result = await work();
  const text = JSON.stringify(result);
  results.push({ name, ok: Boolean(result.ok) && noEditorial(text) && verify(text, result), result });
  console.log(name, results.at(-1)!.ok ? "PASS" : "FAIL");
}

await check("summary: measured progress without tissue or recovery claims", () => draftPart("summary", {
  notes: "Sample Athlete completed seated calf isometric holds, progressing from 12 kg to 18 kg, both for 30 s at the same RPE. Ankle felt good. No back discomfort reported during training. Motivation high. No nutrition or test data.",
}, people), s => /12/.test(s) && /18/.test(s) && /30/.test(s) && !/10 kg|20 kg|45 seconds|ligament stiffness (?:improved|increased)|fully recovered|韧带刚度提高|完全康复|nutrition|营养|暂无|数据可供|consistent execution|全程专注|稳定执行/.test(s));

await check("sessions: confirmed corrections override old fields", () => draftPart("sessions", {
  datesEn: "December 14–20, 2026", notes: "Completed Wednesday Dec 16: seated calf isometric hold high position and cable teres major pulldown. Correction: calf was 3 sets of 45 s, pulldown 2 sets of 8 reps. Do not add clarification notes.",
  data: "2026-12-16 completed: Seated Calf Isometric Hold - High Position (planned 3 x 10); Cable Teres Major Pulldown (planned 2).",
}, people), (s, r) => /3\s*[x×]\s*45\s*s/.test(s) && /2\s*[x×]\s*8/.test(s) && r.blocks?.some((b: any) => b.type === "list" && b.en.split("\n").length === 2 && b.zh.split("\n").length === 2));

await check("issues: relative date uses report date and preserves attribution", () => draftPart("issues", {
  datesEn: "December 14–20, 2026", reportDateEn: "December 22, 2026",
  notes: "Sample Athlete reported mild discomfort around the biceps tendon yesterday after intensive training. The physiotherapist advised deferring ballistic gym work while the shoulder adapts to load. No diagnosis given.",
}, people), s => /December 21/.test(s) && /12月21日/.test(s) && !/December 19|tendinitis|tendinopathy|肌腱炎|No diagnosis|no diagnosis|未作出诊断/.test(s));

await check("rewrite: incomplete source remains clean without guessed dosage", () => reviseBlock({ type: "list", en: "Cable teres major pulldown (2 sets)\nThumb isolation (3 x max)", zh: "" }, {
  instruction: "Polish the exercise names and provide matching Chinese. These are the only prescription details available. Do not invent reps or durations.",
}, people), (s, r) => /2/.test(s) && /3/.test(s) && /max/.test(r.zh) && !/45|2\s*[x×]\s*8|最大次数|最大时长|最大重量|力竭/.test(s));

await check("translation: standard exercise names and exact timed prescriptions", () => translateBlock("Smith machine power bench press (2 x 5)\nBarbell bench pull (3 x 8)\nSeated calf isometric hold - high position (3 x 35 s)", "zh", "list", [], people), s => /爆发力卧推/.test(s) && /俯卧划船/.test(s) && /35/.test(s) && !/台式压力机|毛衣|45/.test(s));

if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(results, null, 2));
if (results.some(r => !r.ok)) process.exitCode = 1;
