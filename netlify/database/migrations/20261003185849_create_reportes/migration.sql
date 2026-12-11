CREATE TABLE "reportes" (
	"codigo" text PRIMARY KEY,
	"datos" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"dispositivo" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
