CREATE TABLE IF NOT EXISTS "veo_submissions_daily" (
  "scope" text NOT NULL,
  "day" text NOT NULL,
  "submission_count" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "veo_submissions_daily_scope_day_pk" PRIMARY KEY ("scope", "day")
);
