CREATE TABLE `cloud_vaults` (
	`owner` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`payload` text,
	`updated_at` integer,
	`prior_payload` text,
	`prior_at` integer
);
