CREATE TABLE "work_item_reservations" (
	"repository_id" text NOT NULL,
	"work_item_number" integer NOT NULL,
	"task_id" uuid NOT NULL,
	"account_id" uuid,
	"session_id" uuid,
	"acquisition_id" uuid,
	"expires_at" timestamp with time zone,
	CONSTRAINT "work_item_reservations_repository_id_work_item_number_pk" PRIMARY KEY("repository_id","work_item_number"),
	CONSTRAINT "work_item_reservations_task_id_unique" UNIQUE("task_id"),
	CONSTRAINT "work_item_reservations_number_check" CHECK ("work_item_reservations"."work_item_number" > 0),
	CONSTRAINT "work_item_reservations_active_check" CHECK (num_nonnulls("work_item_reservations"."account_id", "work_item_reservations"."session_id", "work_item_reservations"."acquisition_id", "work_item_reservations"."expires_at") in (0, 4))
);
--> statement-breakpoint
ALTER TABLE "task_events" DROP CONSTRAINT "task_events_type_check";--> statement-breakpoint
ALTER TABLE "work_item_reservations" ADD CONSTRAINT "work_item_reservations_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_reservations" ADD CONSTRAINT "work_item_reservations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_type_check" CHECK ("task_events"."type" in ('created', 'field_changed', 'moved', 'deleted', 'restored', 'commented', 'reported_again', 'linked', 'unlinked', 'attachment_added', 'attachment_removed', 'reservation_acquired', 'reservation_taken_over'));