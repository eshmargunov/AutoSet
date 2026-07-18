CREATE TABLE `user_equipment` (
	`user_id` integer NOT NULL,
	`equipment` text NOT NULL,
	PRIMARY KEY(`user_id`, `equipment`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
