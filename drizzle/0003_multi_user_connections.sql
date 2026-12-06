ALTER TABLE "skill_connections" ADD COLUMN "client_name" varchar(120);--> statement-breakpoint
ALTER TABLE "skill_runs" ADD COLUMN "connection_id" uuid;--> statement-breakpoint
ALTER TABLE "skill_runs" ADD CONSTRAINT "skill_runs_connection_id_skill_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."skill_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "skill_runs_connection_idx" ON "skill_runs" USING btree ("connection_id");