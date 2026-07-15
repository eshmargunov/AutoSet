ALTER TABLE `users` DROP COLUMN `age`;--> statement-breakpoint
ALTER TABLE `users` ADD `birth_date` integer NOT NULL;
