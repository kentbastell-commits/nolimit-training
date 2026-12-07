// /api/wxAuth sign-up branch: WeChat's verified phone number (getPhoneNumber
// code) finds an existing account by phone — e.g. one a payment link created
// — or creates one from the typed name, then binds the openid so the next
// open is a one-tap login. WeChat's HTTP endpoints are stubbed.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../../api/wxAuth.ts";
import inviteHandler from "../../../api/clientInvite.ts";
import { issueWechatSignupInvite } from "../../../server/db/pg/wechatSignupInvites.ts";
import { createClient } from "../../../server/db/repositories/clients.ts";
import { resetMiniAccessTokenCache } from "../../../server/wechat/miniPhone.ts";
import { makeInviteToken } from "../../../server/wechat/invite.ts";
import { closeDb, makeReq, makeRes, resetDb, rows } from "./helpers.ts";

process.env.WECHAT_MINI_APPID = "wx-test-app";
process.env.WECHAT_MINI_SECRET = "test-secret";

const json = (body: unknown) => ({ json: async () => body, ok: true, status: 200 }) as unknown as Response;

function stubWeChat(phone: string, openid = "openid-A") {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(url.split("?")[0] + (init?.method ? ` ${init.method}` : ""));
    if (url.includes("/sns/jscode2session")) return json({ openid, session_key: "k" });
    if (url.includes("/cgi-bin/token")) return json({ access_token: "tok", expires_in: 7200 });
    if (url.includes("/wxa/business/getuserphonenumber")) {
      return json({ errcode: 0, phone_info: { phoneNumber: phone, purePhoneNumber: phone, countryCode: "86" } });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));
  return calls;
}

beforeEach(async () => {
  await resetDb();
  resetMiniAccessTokenCache();
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await closeDb();
});

describe("wxAuth sign-up with a WeChat-verified phone", () => {
  it("issues a free signup code only for a coach and creates one client when claimed", async () => {
    vi.stubEnv("COACH_ACCESS_KEY", "coach-test-key");
    let invite = "";
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes("/cgi-bin/token")) return json({ access_token: "tok", expires_in: 7200 });
      if (input.includes("/wxa/getwxacodeunlimit")) {
        const body = JSON.parse(String(init?.body));
        invite = body.scene;
        expect(body.page).toBe("pages/home/index");
        return new Response(Buffer.alloc(1100, 0xff), { headers: { "Content-Type": "image/jpeg" } });
      }
      throw new Error("Unexpected WeChat request");
    }));
    try {
      const denied = makeRes();
      await inviteHandler(makeReq({ method: "POST" }) as any, denied as any);
      expect(denied.statusCode).toBe(401);

      const issued = makeRes();
      await inviteHandler(makeReq({ method: "POST", headers: { "x-coach-key": "coach-test-key" } }) as any, issued as any);
      expect(issued.statusCode).toBe(201);
      expect(issued.body.image).toMatch(/^data:image\/jpeg;base64,/);
      expect(invite).toMatch(/^i\.s\.[A-Za-z0-9_-]{27}$/);
      expect(await rows("select client_id from clients")).toEqual([]);

      const claim = async (name?: string) => {
        const res = makeRes();
        await handler(makeReq({ method: "POST", headers: { "x-athlete-platform": "mini" }, body: { code: "jscode", invite, name } }) as any, res as any);
        return res;
      };
      stubWeChat("", "openid-new");
      expect((await claim()).statusCode).toBe(400);
      const saved = await claim("  Test   Athlete  ");
      expect(saved.statusCode).toBe(200);
      expect(saved.body).toMatchObject({ invited: true, bound: true, created: true, sessionToken: expect.any(String) });
      expect((await claim()).body).toMatchObject({ clientCode: saved.body.clientCode, created: false });

      stubWeChat("", "openid-other");
      expect((await claim("Other Athlete")).statusCode).toBe(410);
      expect(await rows("select full_name, wechat_openid, client_type, payment_status, purchased_program_id from clients"))
        .toEqual([{ full_name: "Test Athlete", wechat_openid: "openid-new", client_type: "Online Coaching", payment_status: null, purchased_program_id: null }]);
      expect(await rows("select 1 from product_orders")).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("claims a signup QR once when two recipients submit concurrently", async () => {
    let invite = "";
    await issueWechatSignupInvite(async token => {
      invite = token;
      return "qr";
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json({ openid: new URL(url).searchParams.get("js_code") })));
    const results = await Promise.all(["Test One", "Test Two"].map(async name => {
      const res = makeRes();
      await handler(makeReq({ method: "POST", body: { code: name, invite, name } }) as any, res as any);
      return res.statusCode;
    }));
    expect(results.sort()).toEqual([200, 410]);
    expect(await rows("select client_id from clients")).toHaveLength(1);
  });

  it("rejects an expired signup QR without creating a client", async () => {
    let invite = "";
    await issueWechatSignupInvite(async token => {
      invite = token;
      return "qr";
    });
    await rows("update wechat_signup_invites set expires_at=0");
    stubWeChat("", "openid-new");
    const res = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", invite, name: "Test Athlete" } }) as any, res as any);
    expect(res.statusCode).toBe(410);
    expect(await rows("select client_id from clients")).toEqual([]);
  });

  it("binds and logs into the account a payment link already created for that phone", async () => {
    const made = await createClient({ name: "Zhao Yanjun", phone: "13900001111", source: "Pay link" });
    const existingCode = String((made as { recordId?: string }).recordId);
    stubWeChat("13900001111");

    const res = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneCode: "pc", name: "赵艳军" } }) as any, res as any);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ success: true, clientCode: existingCode, created: false, bound: true });
    const client = await rows<{ wechat_openid: string }>("select wechat_openid from clients where client_id = $1", [existingCode]);
    expect(client[0].wechat_openid).toBe("openid-A");
    expect((await rows("select client_id from clients")).length).toBe(1);

    // Next open: plain { code } one-tap login resolves by openid.
    const again = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode" } }) as any, again as any);
    expect(again.body).toMatchObject({ success: true, clientCode: existingCode });
  });

  it("finds a coach-created account whose phone was typed with +86, spaces and dashes", async () => {
    // Kent adds an athlete before she opens the app; WeChat reports bare digits.
    const made = await createClient({ name: "Zhou Yanjun", phone: "+86 139-0000-1111", source: "Coach" });
    const existingCode = String((made as { recordId?: string }).recordId);
    stubWeChat("13900001111");

    const res = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneCode: "pc" } }) as any, res as any);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ success: true, clientCode: existingCode, created: false });
    expect((await rows("select client_id from clients")).length).toBe(1);
  });

  it("matches a US number typed with +1 against WeChat's national number", async () => {
    // WeChat's purePhoneNumber carries no country code: "+1 (415) 555-0100"
    // on the coach's side must meet "4155550100" from the phone.
    const made = await createClient({ name: "Ava Miller", phone: "+1 (415) 555-0100", source: "Coach" });
    const existingCode = String((made as { recordId?: string }).recordId);
    stubWeChat("4155550100");

    const res = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneCode: "pc" } }) as any, res as any);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ success: true, clientCode: existingCode, created: false });
    expect((await rows("select client_id from clients")).length).toBe(1);
  });

  it("binds whoever presents a coach-issued invite, and refuses a second WeChat", async () => {
    const made = await createClient({ name: "Ethan Miller", source: "Coach" });
    const existingCode = String((made as { recordId?: string }).recordId);
    const invite = makeInviteToken(existingCode);

    // The child's WeChat (no phone step at all).
    stubWeChat("", "openid-child");
    const res = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", invite } }) as any, res as any);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ success: true, clientCode: existingCode, invited: true });

    // A different WeChat with the same image: refused, the child keeps the account.
    stubWeChat("", "openid-stranger");
    const again = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", invite } }) as any, again as any);
    expect(again.statusCode).toBe(409);

    // Forged / expired invites are refused outright.
    const bad = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", invite: "i.CL-9999.zzzz.forged" } }) as any, bad as any);
    expect(bad.statusCode).toBe(410);
  });

  it("assigns the athlete intake once at sign-up (scan → log in → questionnaire)", async () => {
    const made = await createClient({ name: "Ethan Miller", source: "Coach" });
    const code = String((made as { recordId?: string }).recordId);
    const invite = makeInviteToken(code);
    stubWeChat("", "openid-child");
    await handler(makeReq({ method: "POST", body: { code: "jscode", invite } }) as any, makeRes() as any);

    const forms = await rows<{ form_id: string; is_intake: boolean; status: string }>(
      "select form_id, is_intake, status from assigned_forms where client_id = $1", [code]);
    expect(forms).toHaveLength(1);
    expect(forms[0]).toMatchObject({ form_id: "FORM-COACHING-INTAKE", is_intake: true, status: "Assigned" });
    const [client] = await rows<{ intake_status: string }>("select intake_status from clients where client_id = $1", [code]);
    expect(client.intake_status).toBe("Sent");
    // Template seeded with the ten optional questions.
    const qs = await rows<{ required: boolean }>("select required from form_questions where form_id = 'FORM-COACHING-INTAKE'");
    expect(qs).toHaveLength(10);
    expect(qs.every((q) => q.required === false)).toBe(true);

    // Same WeChat opening the invite again: still one intake.
    await handler(makeReq({ method: "POST", body: { code: "jscode", invite } }) as any, makeRes() as any);
    expect((await rows("select 1 from assigned_forms where client_id = $1", [code])).length).toBe(1);
  });

  it("asks for a name when the phone is new, then creates the account and binds it", async () => {
    stubWeChat("13700002222", "openid-B");
    const noName = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneCode: "pc" } }) as any, noName as any);
    expect(noName.statusCode).toBe(404);
    expect(noName.body.needsName).toBe(true);
    expect(typeof noName.body.phoneToken).toBe("string");
    expect((await rows("select client_id from clients")).length).toBe(0);

    // The phone code is single-use: the second round trip carries the signed
    // phone token instead (the stub now returns a different number to prove
    // the phone endpoint is not consulted again).
    vi.unstubAllGlobals();
    stubWeChat("00000000000", "openid-B");
    const withName = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneToken: noName.body.phoneToken, name: "Li Meini" } }) as any, withName as any);
    expect(withName.statusCode).toBe(200);
    expect(withName.body).toMatchObject({ success: true, created: true, bound: true });
    const client = await rows<{ full_name: string; phone: string; source: string; wechat_openid: string }>(
      "select full_name, phone, source, wechat_openid from clients where client_id = $1",
      [withName.body.clientCode],
    );
    expect(client[0]).toMatchObject({ full_name: "Li Meini", phone: "13700002222", source: "Mini program", wechat_openid: "openid-B" });
    const [assignment] = await rows("select coach_assigned, primary_coach_id, secondary_coach_id from clients where client_id = $1", [withName.body.clientCode]);
    expect(assignment).toMatchObject({ coach_assigned: "", primary_coach_id: null, secondary_coach_id: null });

    const expired = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneToken: "bad.token.here", name: "X Y" } }) as any, expired as any);
    expect(expired.statusCode).toBe(401);
  });

  it("refuses to hijack an account already bound to a different WeChat", async () => {
    const made = await createClient({ name: "Kent Test", phone: "13600003333", source: "Coach" });
    const code = String((made as { recordId?: string }).recordId);
    stubWeChat("13600003333", "openid-owner");
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneCode: "pc" } }) as any, makeRes() as any);
    vi.unstubAllGlobals();
    stubWeChat("13600003333", "openid-intruder");
    const res = makeRes();
    await handler(makeReq({ method: "POST", body: { code: "jscode", phoneCode: "pc" } }) as any, res as any);
    expect(res.statusCode).toBe(409);
    const client = await rows<{ wechat_openid: string }>("select wechat_openid from clients where client_id = $1", [code]);
    expect(client[0].wechat_openid).toBe("openid-owner");
  });
});
