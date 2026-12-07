ALTER TABLE "skills" ADD COLUMN "service_connector_urls" jsonb DEFAULT '[]'::jsonb NOT NULL;
