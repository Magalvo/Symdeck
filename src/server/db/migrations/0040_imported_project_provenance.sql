CREATE TABLE "imported_project_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"source_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "imported_identity_source_unique" UNIQUE("project_id","source_account_id"),
	CONSTRAINT "imported_identity_kind_unique" UNIQUE("id","kind"),
	CONSTRAINT "imported_identity_kind_check" CHECK ("imported_project_identities"."kind" in ('human', 'agent'))
);
--> statement-breakpoint
CREATE TABLE "imported_task_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"type" text NOT NULL,
	"direction" text NOT NULL,
	"other_task_id" uuid NOT NULL,
	"other_task_key" text NOT NULL,
	"other_task_title" text NOT NULL,
	"other_project_id" uuid NOT NULL,
	"other_project_key" text NOT NULL,
	"imported_creator_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "imported_reference_identity_unique" UNIQUE("task_id","type","direction","other_task_id","other_project_id"),
	CONSTRAINT "imported_reference_direction_check" CHECK ("imported_task_references"."direction" in ('outgoing', 'incoming')),
	CONSTRAINT "imported_reference_type_check" CHECK ("imported_task_references"."type" in ('blocks', 'duplicates', 'regression_of', 'relates_to'))
);
--> statement-breakpoint
ALTER TABLE "comments" DROP CONSTRAINT "comments_author_kind";--> statement-breakpoint
ALTER TABLE "bug_reports" ALTER COLUMN "agent_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task_attachments" ALTER COLUMN "uploader_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "reporter_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD COLUMN "imported_agent_id" uuid;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "imported_author_id" uuid;--> statement-breakpoint
ALTER TABLE "epics" ADD COLUMN "imported_creator_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "imported_creator_id" uuid;--> statement-breakpoint
ALTER TABLE "sprints" ADD COLUMN "imported_creator_id" uuid;--> statement-breakpoint
ALTER TABLE "task_attachments" ADD COLUMN "imported_uploader_id" uuid;--> statement-breakpoint
ALTER TABLE "task_events" ADD COLUMN "imported_actor_id" uuid;--> statement-breakpoint
ALTER TABLE "task_links" ADD COLUMN "imported_creator_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "imported_reporter_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "imported_deleter_id" uuid;--> statement-breakpoint
ALTER TABLE "imported_project_identities" ADD CONSTRAINT "imported_project_identities_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imported_task_references" ADD CONSTRAINT "imported_task_references_imported_creator_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_creator_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imported_task_references" ADD CONSTRAINT "imported_reference_task_project_fk" FOREIGN KEY ("task_id","project_id") REFERENCES "public"."tasks"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD CONSTRAINT "bug_reports_imported_agent_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_agent_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD CONSTRAINT "bug_reports_imported_agent_fk" FOREIGN KEY ("imported_agent_id","account_kind") REFERENCES "public"."imported_project_identities"("id","kind") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_imported_author_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_author_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epics" ADD CONSTRAINT "epics_imported_creator_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_creator_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_imported_creator_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_creator_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_imported_creator_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_creator_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_imported_uploader_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_uploader_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_imported_actor_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_actor_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_links" ADD CONSTRAINT "task_links_imported_creator_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_creator_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_imported_reporter_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_reporter_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_imported_deleter_id_imported_project_identities_id_fk" FOREIGN KEY ("imported_deleter_id") REFERENCES "public"."imported_project_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD CONSTRAINT "bug_reports_reporter_present" CHECK (num_nonnulls("bug_reports"."agent_account_id", "bug_reports"."imported_agent_id") = 1);--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_kind" CHECK (case when "comments"."kind" = 'user' then num_nonnulls("comments"."author_account_id", "comments"."imported_author_id") = 1
        else num_nonnulls("comments"."author_account_id", "comments"."imported_author_id") <= 1 end);--> statement-breakpoint
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_uploader_present" CHECK (num_nonnulls("task_attachments"."uploader_account_id", "task_attachments"."imported_uploader_id") = 1);--> statement-breakpoint
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_one_actor" CHECK (num_nonnulls("task_events"."actor_account_id", "task_events"."imported_actor_id") <= 1);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reporter_present" CHECK (num_nonnulls("tasks"."reporter_account_id", "tasks"."imported_reporter_id") = 1);