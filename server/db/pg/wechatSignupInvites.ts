import { createHash, randomBytes } from "node:crypto";
import { eq, lte } from "drizzle-orm";
import { invalidateCache } from "../../../api/_cache.ts";
import { db } from "../client.ts";
import { queueTranslations } from "../contentTranslations.ts";
import { clients, wechatSignupInvites } from "../schema.ts";
import { findClientByOpenid, lockClientIdAllocation, mintClientId } from "./clients.ts";

const INVITE_TTL_MS = 30 * 24 * 60 * 60_000;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function issueWechatSignupInvite(makeImage: (token: string) => Promise<string>) {
  // The i. prefix uses the existing mini program invite routing. A distinct
  // second component distinguishes signup from a personal invite (i.CL-...).
  const token = `i.s.${randomBytes(20).toString("base64url")}`;
  const image = await makeImage(token);
  const now = Date.now();
  const expiresAt = now + INVITE_TTL_MS;
  await db.transaction(async tx => {
    await tx.delete(wechatSignupInvites).where(lte(wechatSignupInvites.expiresAt, now));
    await tx.insert(wechatSignupInvites).values({ tokenHash: tokenHash(token), expiresAt });
  });
  return { image, expiresAt };
}

type Redemption =
  | { clientId: string; created: boolean }
  | { error: "unavailable" | "needsName" };

export async function redeemWechatSignupInvite(token: string, openid: string, name: string): Promise<Redemption> {
  if (!/^i\.s\.[A-Za-z0-9_-]{27}$/.test(token)) return { error: "unavailable" };
  const hash = tokenHash(token);
  const result = await db.transaction<Redemption>(async tx => {
    const [invite] = await tx.select().from(wechatSignupInvites)
      .where(eq(wechatSignupInvites.tokenHash, hash)).for("update");
    if (!invite || invite.expiresAt <= Date.now()) return { error: "unavailable" };

    // Serializes client creation across concurrent invitations. Store the
    // account and claim in the same transaction so a failed signup can retry.
    await lockClientIdAllocation(tx);
    const existingClientId = await findClientByOpenid(openid, tx);
    if (invite.redeemedClientId) {
      return invite.redeemedClientId === existingClientId
        ? { clientId: existingClientId, created: false }
        : { error: "unavailable" };
    }

    if (!existingClientId && name.length < 2) return { error: "needsName" };
    const clientId = existingClientId || await mintClientId(tx);
    if (!existingClientId) {
      await tx.insert(clients).values({
        clientId,
        fullName: name,
        wechatOpenid: openid,
        clientType: "Online Coaching",
        packageType: "Active",
        subscriptionStatus: "Active",
        intakeStatus: "Not Sent",
        source: "Coach Invite",
      });
    }
    await tx.update(wechatSignupInvites).set({ redeemedClientId: clientId }).where(eq(wechatSignupInvites.tokenHash, hash));
    return { clientId, created: !existingClientId };
  });
  if ("clientId" in result && result.created) {
    invalidateCache("clients");
    invalidateCache("analytics");
    queueTranslations("clients", [result.clientId]);
  }
  return result;
}
