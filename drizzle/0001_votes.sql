CREATE TYPE "public"."vote_role" AS ENUM('pm', 'sales');--> statement-breakpoint
CREATE TABLE "votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"suggestion_id" uuid NOT NULL,
	"person_id" uuid,
	"org_id" uuid,
	"cast_by_role" "vote_role" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "votes_has_customer" CHECK ("votes"."person_id" is not null or "votes"."org_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_suggestion_id_suggestions_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."suggestions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "votes_suggestion_person" ON "votes" USING btree ("suggestion_id","person_id") WHERE "votes"."person_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "votes_suggestion_org" ON "votes" USING btree ("suggestion_id","org_id") WHERE "votes"."person_id" is null;