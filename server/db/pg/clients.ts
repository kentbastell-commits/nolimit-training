import { and, eq, sql, type SQL } from "drizzle-orm";
import { db, type DbExecutor } from "../client.ts";
import { clients, coaches, assignedWorkouts, programs } from "../schema.ts";

// Phone matching that survives formatting. WeChat hands us pure digits
// ("13900001111"); coaches type "+86 139 0000 1111", "139-0000-1111" or the
// bare number. A mismatch here silently creates a SECOND account for an
// athlete the coach already set up (with her program on the first one), so
// every phone lookup compares the last 10 digits of both sides after
// stripping everything that isn't a digit. Ten covers both markets: a
// mainland mobile is 11 digits that always start with 1 (so its last 10 are
// as unique as the whole), and a US/Canada number is exactly 10 — and WeChat
// reports the national number WITHOUT the country code (purePhoneNumber),
// so "+1 415 555 0000" typed by the coach and "4155550000" from WeChat meet.
// Shorter values compare digits-for-digits.
export function phoneDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}
export function phoneMatches(phone: unknown): SQL {
  const contact = String(phone ?? "").trim();
  if (!contact) return sql`false`;
  // The public coaching form accepts a WeChat ID as well as a number.
  // Stripping letters merged alice123/bob123, and alphabetic IDs matched
  // every client whose phone was empty. Contacts must match as whole text.
  if (/[^\d+\s().-]/.test(contact)) {
    return sql`lower(btrim(coalesce(${clients.phone}, ''))) = ${contact.toLowerCase()}`;
  }
  const digits = phoneDigits(phone);
  if (!digits) return sql`false`;
  const stored = sql`case when coalesce(${clients.phone}, '') ~ '^[0-9+[:space:]().-]+$'
    then regexp_replace(${clients.phone}, '\\D', '', 'g') else null end`;
  if (digits.length >= 10) {
    return sql`right(${stored}, 10) = ${digits.slice(-10)}`;
  }
  return sql`${stored} = ${digits}`;
}
import { queueTranslations, translationPatch } from "../contentTranslations.ts";
import { epochToDate, pgErrorMessage, str } from "./_util.ts";
import type { ClientDTO, UpdateClientInput, WriteResult } from "../dto.ts";
import type { CreateClientInput } from "../repositories/clients.ts";

type Row = typeof clients.$inferSelect;

export async function listClients(): Promise<ClientDTO[]> {
  // Stable order: heap order reshuffles as rows update (Feishu returned grid
  // order); same reason on every list read below.
  const rows = await db.select().from(clients).orderBy(clients.clientId);
  return rows.map((r: Row): ClientDTO => {
    const name = r.fullName || "Unnamed Client";
    return {
      id: r.clientId, // business code is the identity on Postgres
      clientCode: r.clientId,
      name,
      initials: name
        .split(" ")
        .map((word) => word[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
      activity: epochToDate(r.lastCheckinDate, "--"),
      training: "--",
      program: str(r.programId) || "--",
      status: r.packageType || "Active",
      clientType: str(r.clientType),
      primaryCoach: str(r.primaryCoachId),
      secondaryCoach: str(r.secondaryCoachId),
      package: str(r.package),
      subscriptionStatus: str(r.subscriptionStatus),
      intakeStatus: str(r.intakeStatus),
      paymentStatus: str(r.paymentStatus),
      purchasedProgramId: str(r.purchasedProgramId),
      accessStartDate: epochToDate(r.accessStartDate, "--"),
      accessEndDate: epochToDate(r.accessEndDate, "--"),
      source: str(r.source),
      paymentId: str(r.stripePaymentId),
      email: str(r.email),
      phone: str(r.phone),
      coach: str(r.primaryCoachId) || str(r.coachAssigned),
      notes: str(r.notes),
      notesEn: str(r.notesEn),
      startDate: epochToDate(r.startDate, "--"),
      languagePreference: r.languagePreference || "English",
      masKmhOverride: str(r.mas),
      hrMaxOverride: str(r.hrMax),
      restingHrOverride: str(r.restingHr),
      zone5kPct: str(r.zone5kPct),
      zone10kPct: str(r.zone10kPct),
      zoneThresholdPct: str(r.zoneThresholdPct),
      zoneEasyPct: str(r.zoneEasyPct),
      tags: r.tags ?? [],
      categories: r.categories ?? [],
      coachAlias: str(r.coachAlias),
      tagColors: r.tagColors ?? {},
      lastLogin: r.lastLogin ?? 0,
    };
  });
}

function dateMs(value?: string) {
  if (!value || value === "--") return undefined;
  const ms = new Date(`${value}T00:00:00`).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

function numOrNull(value: unknown) {
  if (value === undefined) return undefined;
  if (value === null || value === "" || value === "--") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Mint the next sequential CL-XXXX code from what's already in the table.
// (Feishu used a random 4-digit code; on Postgres client_id is the PRIMARY KEY,
// so a random pick could collide — sequential max+1 is collision-free.)
export async function lockClientIdAllocation(executor: DbExecutor): Promise<void> {
  await executor.execute(sql`select pg_advisory_xact_lock(hashtextextended('client-code-allocation', 0))`);
}

export async function mintClientId(executor: DbExecutor): Promise<string> {
  const rows = await executor.select({ clientId: clients.clientId }).from(clients);
  let max = 0;
  for (const r of rows) {
    const m = /^CL-(\d+)$/.exec(r.clientId || "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  const next = Math.max(max + 1, 1);
  return `CL-${String(next).padStart(4, "0")}`;
}

export async function createClient(i: CreateClientInput): Promise<WriteResult> {
  let clientId = i.clientId || "";

  const values: typeof clients.$inferInsert = {
    clientId,
    fullName: i.name,
    email: i.email || "",
    phone: i.phone || "",
    coachAssigned: i.coach || "",
    packageType: i.packageType || "Active",
    languagePreference: i.languagePreference || "English",
    notes: i.notes || "",
  };

  if (i.clientType) values.clientType = i.clientType;
  if (i.primaryCoachId) values.primaryCoachId = i.primaryCoachId;
  if (i.secondaryCoachId) values.secondaryCoachId = i.secondaryCoachId;
  if (i.packageName) values.package = i.packageName;
  if (i.program) values.programId = i.program;
  if (i.subscriptionStatus) values.subscriptionStatus = i.subscriptionStatus;
  if (i.intakeStatus) values.intakeStatus = i.intakeStatus;
  if (i.paymentStatus) values.paymentStatus = i.paymentStatus;
  if (i.purchasedProgramId) values.purchasedProgramId = i.purchasedProgramId;
  if (i.source) values.source = i.source;
  if (i.paymentId) values.stripePaymentId = i.paymentId;

  const sd = dateMs(i.startDate);
  if (sd) values.startDate = sd;
  const asd = dateMs(i.accessStartDate);
  if (asd) values.accessStartDate = asd;
  const aed = dateMs(i.accessEndDate);
  if (aed) values.accessEndDate = aed;

  try {
    await db.transaction(async tx => {
      if (!clientId) {
        // max+1 is only collision-free when allocation and insertion share
        // a lock; simultaneous public signups used to lose one with a 500.
        await lockClientIdAllocation(tx);
        clientId = await mintClientId(tx);
        values.clientId = clientId;
      }
      await tx.insert(clients).values(values);
    });
  } catch (e: any) {
    // Same failure shape as the Feishu impl (duplicate code, bad FK, ...).
    return {
      success: false,
      error: "Failed to create client",
      message: pgErrorMessage(e),
      fieldsSent: values,
    };
  }
  queueTranslations("clients", [clientId]);

  // On Postgres the business code IS the record identity, so echo it as both.
  return { success: true, clientId, recordId: clientId };
}

export async function recordLogin(
  clientRecordId?: string,
  clientCode?: string
): Promise<WriteResult> {
  const id = clientRecordId || clientCode;
  if (!id) return { success: false, error: "Missing client id" };
  const r = await db
    .update(clients)
    .set({ lastLogin: Date.now() })
    .where(eq(clients.clientId, id))
    .returning({ clientId: clients.clientId });
  return r.length ? { success: true, recordId: id } : { success: false, error: "Client not found" };
}

export async function updateClient(i: UpdateClientInput): Promise<WriteResult> {
  const set: Partial<typeof clients.$inferInsert> = {};
  if (i.coachAlias !== undefined) {
    if (typeof i.coachAlias !== "string" || i.coachAlias.trim().length > 80) return { success: false, error: "Coach alias must be 80 characters or fewer." };
    set.coachAlias = i.coachAlias.trim();
  }
  if (i.tagColors !== undefined) {
    if (!i.tagColors || typeof i.tagColors !== "object" || Array.isArray(i.tagColors) || Object.keys(i.tagColors).length > 100 || Object.entries(i.tagColors).some(([tag, color]) => !tag.trim() || tag.length > 100 || typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) return { success: false, error: "Choose a valid colour for each tag." };
    set.tagColors = i.tagColors;
  }
  if (i.name !== undefined) set.fullName = i.name;
  if (i.email !== undefined) set.email = i.email;
  if (i.phone !== undefined) set.phone = i.phone;
  if (i.coach !== undefined) set.coachAssigned = i.coach;
  if (i.primaryCoachId !== undefined) {
    set.primaryCoachId = i.primaryCoachId || null;
    // Keep the legacy name in sync: otherwise clearing a primary coach makes
    // the athlete profile fall back to the previous coach again.
    if (i.coach === undefined) {
      const [coach] = i.primaryCoachId
        ? await db.select({ name: coaches.name }).from(coaches).where(eq(coaches.coachId, i.primaryCoachId)).limit(1)
        : [];
      set.coachAssigned = coach?.name || i.primaryCoachId || "";
    }
  }
  if (i.secondaryCoachId !== undefined) set.secondaryCoachId = i.secondaryCoachId || null;
  if (i.clientType !== undefined) set.clientType = i.clientType;
  if (i.packageType !== undefined) set.packageType = i.packageType;
  if (i.packageName !== undefined) set.package = i.packageName;
  if (i.program !== undefined) set.programId = i.program || null;
  if (i.subscriptionStatus !== undefined) set.subscriptionStatus = i.subscriptionStatus;
  if (i.intakeStatus !== undefined) set.intakeStatus = i.intakeStatus;
  if (i.paymentStatus !== undefined) set.paymentStatus = i.paymentStatus;
  if (i.purchasedProgramId !== undefined) set.purchasedProgramId = i.purchasedProgramId;
  if (i.source !== undefined) set.source = i.source;
  if (i.paymentId !== undefined) set.stripePaymentId = i.paymentId;
  if (i.notes !== undefined) set.notes = i.notes;
  if (i.languagePreference !== undefined) set.languagePreference = i.languagePreference;

  // Empty string = deliberate clear on Postgres (the skip-falsy pattern made
  // clearing an expired access date "save" and silently revert).
  const dateSet = (value: string | undefined): number | null | undefined => {
    if (value === undefined) return undefined;
    if (value === "" || value === "--") return null;
    return dateMs(value) ?? undefined;
  };
  const sd = dateSet(i.startDate);
  if (sd !== undefined) set.startDate = sd;
  const lc = dateSet(i.lastCheckInDate);
  if (lc !== undefined) set.lastCheckinDate = lc;
  const asd = dateSet(i.accessStartDate);
  if (asd !== undefined) set.accessStartDate = asd;
  const aed = dateSet(i.accessEndDate);
  if (aed !== undefined) set.accessEndDate = aed;

  const overrides: Array<[keyof typeof clients.$inferInsert, unknown]> = [
    ["mas", i.masKmhOverride],
    ["hrMax", i.hrMaxOverride],
    ["restingHr", i.restingHrOverride],
    ["zone5kPct", i.zone5kPct],
    ["zone10kPct", i.zone10kPct],
    ["zoneThresholdPct", i.zoneThresholdPct],
    ["zoneEasyPct", i.zoneEasyPct],
  ];
  for (const [col, value] of overrides) {
    const v = numOrNull(value);
    if (v !== undefined) (set as Record<string, unknown>)[col] = v;
  }
  if (i.tags !== undefined) set.tags = Array.isArray(i.tags) ? i.tags : [];
  if (i.categories !== undefined) set.categories = Array.isArray(i.categories) ? i.categories : [];

  if (Object.keys(set).length === 0) return { success: true, clientRecordId: i.clientRecordId };
  let r: { clientId: string }[];
  try {
    r = await db
      .update(clients)
      .set(translationPatch("clients", set))
      .where(eq(clients.clientId, i.clientRecordId))
      .returning({ clientId: clients.clientId });
  } catch (e: any) {
    // Decoded instead of a blanket 500: e.g. an unknown program code on the
    // program_id FK fails the whole save — say so.
    return {
      success: false,
      error: "Failed to update client",
      message: pgErrorMessage(e),
    };
  }

  if (r.length) queueTranslations("clients", [i.clientRecordId]);

  return r.length
    ? { success: true, clientRecordId: i.clientRecordId }
    : { success: false, error: "Client not found" };
}

/* --------------------------- portal recovery ------------------------------ */
// Same semantics as the Feishu impl: exact phone match + fuzzy name check.

function normText(v?: string) {
  return String(v || "")
    .toLowerCase()
    .replace(/[^a-z0-9一-鿿]+/gi, " ")
    .trim();
}

function textMatches(a?: string, b?: string) {
  const na = normText(a);
  const nb = normText(b);
  return Boolean(na && nb && (na === nb || na.includes(nb) || nb.includes(na)));
}

export async function findClientByPhoneName(
  phone: string,
  name: string
): Promise<string> {
  const rows = await db
    .select({
      clientId: clients.clientId,
      fullName: clients.fullName,
      fullNameCn: clients.fullNameCn,
    })
    .from(clients)
    .where(phoneMatches(phone))
    .limit(10);

  const match = rows.find(
    (r) =>
      textMatches(r.fullName || r.fullNameCn || "", String(name)) ||
      textMatches(r.fullNameCn || "", String(name))
  );
  return match?.clientId || "";
}

// Pilot-stage easy login: one short code per athlete (clients.login_pin,
// unique when set). Exact match only — no fuzz, no enumeration help.
export async function findClientByPin(pin: string): Promise<string> {
  const clean = String(pin || "").trim();
  if (!clean) return "";
  const rows = await db
    .select({ clientId: clients.clientId })
    .from(clients)
    .where(eq(clients.loginPin, clean))
    .limit(1);
  return rows[0]?.clientId || "";
}

// Phone-only lookup for a phone number WeChat itself has verified
// (getPhoneNumber). Ownership is proven by WeChat, so no name check is
// needed to bind; the name only breaks ties when one number has several
// records (family members, a re-created account).
export async function findClientByPhone(
  phone: string,
  preferName = ""
): Promise<string> {
  const rows = await db
    .select({ clientId: clients.clientId, fullName: clients.fullName, fullNameCn: clients.fullNameCn })
    .from(clients)
    .where(phoneMatches(phone))
    .orderBy(clients.clientId)
    .limit(10);
  if (!rows.length) return "";
  if (rows.length > 1 && preferName) {
    const byName = rows.find(
      (r) => textMatches(r.fullName || "", preferName) || textMatches(r.fullNameCn || "", preferName)
    );
    if (byName) return byName.clientId;
  }
  return rows[0].clientId;
}

export async function findClientByOpenid(openid: string, executor: DbExecutor = db): Promise<string> {
  const rows = await executor
    .select({ clientId: clients.clientId })
    .from(clients)
    .where(eq(clients.wechatOpenid, String(openid)))
    .limit(1);
  return rows[0]?.clientId || "";
}

export async function bindClientOpenid(
  clientCode: string,
  openid: string
): Promise<WriteResult> {
  // Refuse to silently rebind: without this, anyone who learns a victim's
  // exact phone + any substring of their name (the match findClientByOpenid's
  // caller re-verifies) could call this with THEIR OWN WeChat openid and
  // hijack the victim's future one-tap logins — the binding is persistent,
  // so it's an account takeover, not just a one-off read. A first-time bind
  // (no existing openid) or a re-bind of the SAME openid still proceeds;
  // anything that would overwrite a different existing binding requires a
  // coach to clear it first.
  const [existing] = await db
    .select({ wechatOpenid: clients.wechatOpenid })
    .from(clients)
    .where(eq(clients.clientId, String(clientCode)))
    .limit(1);
  if (!existing) return { success: false, error: "Client not found" };
  if (existing.wechatOpenid && existing.wechatOpenid !== String(openid)) {
    return {
      success: false,
      error: "This client is already linked to a different WeChat account",
    };
  }
  const r = await db
    .update(clients)
    .set({ wechatOpenid: String(openid) })
    .where(eq(clients.clientId, String(clientCode)))
    .returning({ clientId: clients.clientId });
  return r.length
    ? { success: true, recordId: clientCode }
    : { success: false, error: "Client not found" };
}

// Entitlement check for program content (programTemplates/workoutDetails):
// true if this client legitimately has this program — either it's their
// current/purchased program, or a coach has assigned at least one session
// from it. There's no session/auth layer binding a request to a specific
// athlete (client code IS the portal's bearer credential, same as
// everywhere else in this app), so this can't verify WHO is asking — only
// that the programId is legitimately in play for the claimed clientCode,
// closing the "zero identity claimed at all" version of the bug.
// Coached programs (Internal Coaching Template, Online Coaching, In-Person)
// are not paid content: nothing is lost by serving their workout details
// without an athlete code. Only store products (Digital Program / Add-on /
// Bundle, or anything listed on the store) keep the code requirement. Needed
// because the RELEASED mini program calls workoutDetails without a clientCode
// — the day the coach lock went on (2026-09-20) every athlete's workout
// opened to a 403 ("network not available").
export async function programIsPaidContent(programId: string): Promise<boolean> {
  if (!programId) return true;
  const [program] = await db
    .select({
      productType: programs.productType,
      publicStoreVisible: programs.publicStoreVisible,
    })
    .from(programs)
    .where(eq(programs.programId, String(programId)))
    .limit(1);
  if (!program) return true;
  const type = String(program.productType || "");
  return Boolean(program.publicStoreVisible) || /^Digital /.test(type);
}

export async function clientHasProgramAccess(
  clientCode: string,
  programId: string
): Promise<boolean> {
  if (!clientCode || !programId) return false;
  const [client] = await db
    .select({
      programId: clients.programId,
      purchasedProgramId: clients.purchasedProgramId,
    })
    .from(clients)
    .where(eq(clients.clientId, String(clientCode)))
    .limit(1);
  if (
    client &&
    (client.programId === programId || client.purchasedProgramId === programId)
  ) {
    return true;
  }
  const [assigned] = await db
    .select({ assignedWorkoutId: assignedWorkouts.assignedWorkoutId })
    .from(assignedWorkouts)
    .where(
      and(
        eq(assignedWorkouts.clientId, String(clientCode)),
        eq(assignedWorkouts.isDraft, false),
        eq(assignedWorkouts.programId, String(programId))
      )
    )
    .limit(1);
  return Boolean(assigned);
}
