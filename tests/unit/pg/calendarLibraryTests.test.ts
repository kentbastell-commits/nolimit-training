import { afterAll, afterEach, beforeEach, it, expect, vi } from "vitest";
import testTemplates from "../../../api/testTemplates.ts";
import assign from "../../../api/assignContent.ts";
import list from "../../../api/contentAssignments.ts";
import { submitContentResponse } from "../../../server/db/repositories/contentResponses.ts";
import { closeDb, makeReq, makeRes, resetDb, rows, seedClient } from "./helpers.ts";

beforeEach(async () => {
  vi.stubEnv("COACH_ACCESS_KEY", "secret");
  await resetDb();
  await seedClient();
  await rows(`insert into test_library (test_id,name,name_cn,protocol,protocol_cn,result_metric,result_unit,category,status)
    values ('TST-1','Finger MVC','指力测试','Choose one','二选一','Force','kgf','Strength','Active')`);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(closeDb);

async function call(handler: any, method: string, body: object, auth = true) {
  const res = makeRes();
  await handler(makeReq({ method, body, query: { clientId: "CL-9001" }, headers: auth ? {"x-coach-key":"secret"} : {} }), res);
  return res;
}
const prepare = () => call(testTemplates, "POST", { libraryTestId:"TST-1" });

it("assigns a bilingual test to the chosen day and accepts a result against its original version", async () => {
  const [first, reuse] = await Promise.all([prepare(), prepare()]);
  expect(first.statusCode).toBe(200);
  const templateId = first.body.testTemplateId;
  expect(reuse.body.testTemplateId).toBe(templateId);
  expect(await rows("select * from test_items")).toHaveLength(1);
  const assignment = {assignmentType:"Physical Test", clientId:"CL-9001", templateId};
  expect((await call(assign,"POST",{...assignment,dueDate:"2026-12-23"})).statusCode).toBe(200);
  const [task] = (await call(list,"GET",{})).body.assignments;
  expect(task).toMatchObject({templateId, templateName:"Finger MVC", templateNameCn:"指力测试",dueDate:"2026-12-23"});
  await rows("update test_library set protocol='New instructions'");
  expect((await prepare()).body.testTemplateId).not.toBe(templateId);
  const templates = (await call(testTemplates,"GET",{},false)).body.tests;
  const [item] = templates.find((t:any) => t.testTemplateId===templateId).items;
  expect(item).toMatchObject({testNameCn:"指力测试", instructions:"Choose one", instructionsCn:"二选一", unit:"kgf"});
  const result = await submitContentResponse({...assignment, assignmentId: task.assignmentId,
    responses: [{ itemId:item.testItemId, value:"38.5" }]});
  expect(result.status).toBe(200);
  expect(await rows("select value,unit from test_results")).toEqual([{value:"38.5",unit:"kgf"}]);
  expect((await call(testTemplates,"DELETE",{recordId:templateId})).statusCode).toBe(409);
});

it("requires coach access and rejects archived or missing tests", async () => {
  expect((await call(testTemplates,"POST",{libraryTestId:"TST-1"},false)).statusCode).toBe(401);
  await rows("update test_library set status='Archived'");
  expect((await prepare()).statusCode).toBe(404);
  expect((await call(testTemplates,"POST",{libraryTestId:"missing"})).statusCode).toBe(404);
  expect(await rows("select * from test_templates")).toEqual([]);
});
