CREATE TABLE "creator_runtime_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"workspace_key" varchar(80) DEFAULT '_draft' NOT NULL,
	"provider" varchar(60) NOT NULL,
	"provider_base_url" text,
	"model" varchar(160) NOT NULL,
	"ai_api_key_ciphertext" text NOT NULL,
	"ai_api_key_hint" varchar(8) NOT NULL,
	"input_text" text DEFAULT '' NOT NULL,
	"input_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_runtime_configs" ADD CONSTRAINT "creator_runtime_configs_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "creator_runtime_owner_workspace_idx" ON "creator_runtime_configs" USING btree ("owner_id","workspace_key");
