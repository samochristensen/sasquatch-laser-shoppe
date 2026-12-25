CREATE TABLE `carts` (
	`key` text PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated` integer NOT NULL,
	`reference` text,
	`customer` text,
	`reviewed` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `carts_reference_unique` ON `carts` (`reference`);--> statement-breakpoint
CREATE INDEX `cart_updates` ON `carts` (`updated`);--> statement-breakpoint
CREATE TABLE `designs` (
	`id` text PRIMARY KEY NOT NULL,
	`proof` text NOT NULL,
	`created` integer NOT NULL,
	`design` text NOT NULL,
	`quantity` integer NOT NULL,
	`cart` text,
	`mutation` text,
	FOREIGN KEY (`cart`) REFERENCES `carts`(`key`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `designs_proof_unique` ON `designs` (`proof`);--> statement-breakpoint
CREATE INDEX `cart_items` ON `designs` (`cart`,`created`);