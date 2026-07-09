ALTER TABLE `exercises` ADD `priority` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `exercises` ADD `region` text;--> statement-breakpoint
ALTER TABLE `exercises` ADD `pattern` text;--> statement-breakpoint
ALTER TABLE `exercises` ADD `exclude_from_pool` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `exercises` ADD `exclude_reason` text;