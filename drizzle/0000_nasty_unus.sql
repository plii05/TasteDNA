CREATE TABLE `pulse_participants` (
	`visitor` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`touched` text NOT NULL,
	`withdrawn` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pulse_expiry` ON `pulse_participants` (`touched`);--> statement-breakpoint
CREATE TABLE `pulse_days` (
	`visitor` text NOT NULL,
	`date` text NOT NULL,
	`arm` text NOT NULL,
	`metrics` text NOT NULL,
	PRIMARY KEY(`visitor`, `date`)
);
--> statement-breakpoint
CREATE INDEX `pulse_window` ON `pulse_days` (`date`);