CREATE TABLE "weekly_reports" (
  "report_id" text PRIMARY KEY NOT NULL,
  "client_id" text,
  "athlete_name" text,
  "week_start" text NOT NULL,
  "week_end" text NOT NULL,
  "title" text,
  "content" jsonb NOT NULL,
  "created_at" bigint NOT NULL,
  "updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "weekly_reports_client_idx" ON "weekly_reports" ("client_id");
--> statement-breakpoint
CREATE INDEX "weekly_reports_week_idx" ON "weekly_reports" ("week_start");
