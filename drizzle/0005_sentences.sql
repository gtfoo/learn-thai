CREATE TABLE `sentences` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`thai` text NOT NULL,
	`english` text NOT NULL,
	`speaker` text NOT NULL,
	`tokens` text NOT NULL,
	`paiboon` text NOT NULL,
	`words` text NOT NULL,
	`audio_file` text,
	`batch` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sentences_thai_unique` ON `sentences` (`thai`);