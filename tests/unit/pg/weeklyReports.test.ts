// The coach's weekly training reports: storage, coach-only access, and the
// stale-copy guard. Runs against the real local Postgres.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../../api/weeklyReports.ts";
import { closeDb, makeReq, makeRes, resetDb, rows, seedClient } from "./helpers.ts";
import { newReportDoc } from "../../../src/weeklyReport.ts";

beforeEach(async () => { await resetDb(); vi.stubEnv("COACH_ACCESS_KEY", "coach-key"); });
afterEach(() => vi.unstubAllEnvs());
afterAll(closeDb);

async function call(method: string, body: Record<string, any> = {}, query: Record<string, any> = {}, key: string | null = "coach-key") {
  const res = makeRes();
  await handler(makeReq({ method, body, query, headers: key ? { "x-coach-key": key } : {} }) as any, res as any);
  return res;
}
const content = () => newReportDoc({ from: "2026-12-09", to: "2026-12-13", reportDate: "2026-12-13", athleteEn: "Li Meini", athleteZh: "李美妮", coachEn: "Kent Bastell" });
const input = (extra: Record<string, any> = {}) => ({ clientId: "CL-9001", athleteName: "Li Meini", weekStart: "2026-12-09", weekEnd: "2026-12-13", content: content(), ...extra });

describe("weekly reports", () => {
  it("creates, lists without content, reads, updates and deletes a bilingual report", async () => {
    const created = await call("POST", input());
    expect(created.statusCode).toBe(200);
    const id = created.body.report.reportId;
    expect(id).toMatch(/^WR-[a-f0-9]{10}$/);

    const list = await call("GET");
    expect(list.body.reports).toHaveLength(1);
    expect(list.body.reports[0]).toMatchObject({ reportId: id, clientId: "CL-9001", athleteName: "Li Meini", weekStart: "2026-12-09", weekEnd: "2026-12-13" });
    expect(list.body.reports[0].content).toBeUndefined();

    const one = await call("GET", {}, { reportId: id });
    expect(one.body.report.content.header.athleteZh).toBe("李美妮");
    expect(one.body.report.content.blocks[0].zh).toBe("一、本周训练目标及计划执行情况");

    const edited = content();
    edited.blocks[2] = { ...edited.blocks[2], en: "Objective 1: manage pain.", zh: "目标一：疼痛管理。" };
    const saved = await call("POST", input({ reportId: id, expectedUpdatedAt: one.body.report.updatedAt, content: edited }));
    expect(saved.statusCode).toBe(200);
    expect((await rows("select content->'blocks'->2->>'zh' as zh from weekly_reports"))[0].zh).toBe("目标一：疼痛管理。");
    expect(await rows("select * from weekly_reports")).toHaveLength(1);

    expect((await call("DELETE", {}, { reportId: id })).statusCode).toBe(200);
    expect(await rows("select * from weekly_reports")).toHaveLength(0);
    expect((await call("GET", {}, { reportId: id })).statusCode).toBe(404);
  });

  it("filters the list by athlete and orders newest week first", async () => {
    await call("POST", input({ weekStart: "2026-12-02", weekEnd: "2026-12-06" }));
    await call("POST", input());
    await call("POST", input({ clientId: "CL-9002", athleteName: "Other" }));
    const mine = await call("GET", {}, { clientId: "CL-9001" });
    expect(mine.body.reports.map((r: any) => r.weekStart)).toEqual(["2026-12-09", "2026-12-02"]);
    expect((await call("GET")).body.reports).toHaveLength(3);
  });

  it("refuses to let an older copy overwrite a report changed on another device", async () => {
    const id = (await call("POST", input())).body.report.reportId;
    const first = (await call("GET", {}, { reportId: id })).body.report.updatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await call("POST", input({ reportId: id, expectedUpdatedAt: first }))).statusCode).toBe(200);
    const stale = await call("POST", input({ reportId: id, expectedUpdatedAt: first }));
    expect(stale.statusCode).toBe(409);
    expect(stale.body.code).toBe("reportChanged");
  });

  it("is coach-only: no key, a wrong key and an unset key are all refused", async () => {
    await call("POST", input());
    expect((await call("GET", {}, {}, null)).statusCode).toBe(401);
    expect((await call("GET", {}, {}, "wrong")).statusCode).toBe(401);
    expect((await call("POST", input(), {}, null)).statusCode).toBe(401);
    vi.stubEnv("COACH_ACCESS_KEY", "");
    expect((await call("GET")).statusCode).toBe(401);
    expect(await rows("select * from weekly_reports")).toHaveLength(1);
  });

  it("rejects a bad week or missing content before anything is stored", async () => {
    for (const bad of [{ weekStart: "13/12/2026" }, { weekEnd: "2026-12-01" }, { content: null }, { content: { header: {}, blocks: "x" } }]) {
      expect((await call("POST", input(bad))).statusCode).toBe(400);
    }
    expect((await call("POST", input({ reportId: "WR-missing" }))).statusCode).toBe(404);
    expect(await rows("select * from weekly_reports")).toHaveLength(0);
  });

  it("keeps a report when its athlete's account is deleted (it is the coach's document)", async () => {
    await seedClient({ client_id: "CL-9001" });
    await call("POST", input());
    await rows("delete from clients where client_id = 'CL-9001'");
    expect(await rows("select athlete_name from weekly_reports")).toEqual([{ athlete_name: "Li Meini" }]);
  });
});
