CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `speaking_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`mode` text NOT NULL,
	`item_type` text NOT NULL,
	`item_key` text NOT NULL,
	`strictness` text NOT NULL,
	`target` text NOT NULL,
	`heard` text,
	`score` real NOT NULL,
	`distance` real,
	`passed` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `speaking_at` ON `speaking_attempts` (`at`);