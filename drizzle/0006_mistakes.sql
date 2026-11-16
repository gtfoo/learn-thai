CREATE TABLE `mistakes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`source` text NOT NULL,
	`item_type` text NOT NULL,
	`item_key` text NOT NULL,
	`category` text NOT NULL,
	`kind` text NOT NULL,
	`expected` text,
	`given` text,
	`cleared` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mistakes_item` ON `mistakes` (`item_type`,`item_key`);--> statement-breakpoint
CREATE INDEX `mistakes_at` ON `mistakes` (`at`);