ALTER TABLE "creator_runtime_configs" ADD COLUMN "service_connectors" jsonb DEFAULT '[]'::jsonb NOT NULL;
