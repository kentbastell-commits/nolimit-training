CREATE TABLE "wechat_signup_invites" (
  "token_hash" text PRIMARY KEY NOT NULL,
  "expires_at" bigint NOT NULL,
  "redeemed_client_id" text
);
--> statement-breakpoint
CREATE INDEX "wechat_signup_invites_expiry_idx" ON "wechat_signup_invites" ("expires_at");
