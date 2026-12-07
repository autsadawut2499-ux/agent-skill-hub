ALTER TABLE "creator_runtime_configs" ADD COLUMN "workflow_steps" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "creator_runtime_configs" ADD COLUMN "prompt" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "creator_runtime_configs" ADD COLUMN "skill_name" varchar(160) DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "creator_runtime_configs" ADD COLUMN "organization" varchar(160) DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "creator_runtime_configs" ADD COLUMN "input_schema" jsonb DEFAULT '{}'::jsonb NOT NULL;
