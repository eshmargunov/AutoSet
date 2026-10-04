ALTER TABLE `users` ADD `workout_mode` text DEFAULT 'rotation' NOT NULL;--> statement-breakpoint
ALTER TABLE `workout_sessions` ADD `mode` text DEFAULT 'rotation' NOT NULL;