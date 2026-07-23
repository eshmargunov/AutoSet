CREATE TABLE `user_deload_state` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'none' NOT NULL,
	`recommended_at` integer,
	`active_until` integer,
	`dismissed_until` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
