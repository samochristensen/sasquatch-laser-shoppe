CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`created` integer NOT NULL,
	`contact` text NOT NULL,
	`reviewed` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `message_dates` ON `messages` (`created`);