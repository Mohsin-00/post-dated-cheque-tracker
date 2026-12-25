CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`name` text NOT NULL,
	`bank` text NOT NULL,
	`last_digits` text,
	`balance` integer NOT NULL,
	`balance_on` text NOT NULL,
	`overdraft` integer DEFAULT 0 NOT NULL,
	`is_main` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `accounts_business` ON `accounts` (`business_id`);--> statement-breakpoint
CREATE TABLE `attempts` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`resets_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `businesses` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`country` text NOT NULL,
	`currency` text NOT NULL,
	`grouping` text NOT NULL,
	`time_zone` text NOT NULL,
	`dial_code` text NOT NULL,
	`closed_weekdays` text NOT NULL,
	`clearing_days` integer NOT NULL,
	`validity_months` integer NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cheques` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`direction` text NOT NULL,
	`person_id` text NOT NULL,
	`account_id` text,
	`cheque_no` text NOT NULL,
	`bank` text NOT NULL,
	`amount` integer NOT NULL,
	`cheque_date` text NOT NULL,
	`given_on` text NOT NULL,
	`reference` text,
	`note` text,
	`status` text NOT NULL,
	`hold_until` text,
	`hold_count` integer DEFAULT 0 NOT NULL,
	`deposited_on` text,
	`cleared_on` text,
	`bounced_on` text,
	`bounce_count` integer DEFAULT 0 NOT NULL,
	`bounce_reason` text,
	`passed_to_id` text,
	`passed_on` text,
	`supplier_claim` text DEFAULT 'none' NOT NULL,
	`supplier_paid_on` text,
	`supplier_paid_how` text,
	`settled_on` text,
	`settled_how` text,
	`closed_on` text,
	`replaces_id` text,
	`series_id` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`passed_to_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`replaces_id`) REFERENCES `cheques`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "cheques_amount" CHECK("cheques"."amount" > 0),
	CONSTRAINT "cheques_direction" CHECK("cheques"."direction" in ('received', 'issued')),
	CONSTRAINT "cheques_status" CHECK(("cheques"."direction" = 'received' and "cheques"."status" in ('in_hand', 'deposited', 'passed_on', 'cleared', 'bounced', 'settled', 'returned'))
        or ("cheques"."direction" = 'issued' and "cheques"."status" in ('issued', 'cleared', 'bounced', 'settled', 'cancelled')))
);
--> statement-breakpoint
CREATE INDEX `cheques_by_date` ON `cheques` (`business_id`,`status`,`cheque_date`);--> statement-breakpoint
CREATE INDEX `cheques_by_number` ON `cheques` (`business_id`,`cheque_no`);--> statement-breakpoint
CREATE INDEX `cheques_by_person` ON `cheques` (`business_id`,`person_id`);--> statement-breakpoint
CREATE INDEX `cheques_by_passed_to` ON `cheques` (`business_id`,`passed_to_id`);--> statement-breakpoint
CREATE TABLE `history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`business_id` text NOT NULL,
	`user_id` text,
	`user_name` text NOT NULL,
	`subject` text NOT NULL,
	`subject_id` text NOT NULL,
	`subject_label` text NOT NULL,
	`action` text NOT NULL,
	`changes` text NOT NULL,
	`batch_id` text,
	`undone_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `history_business` ON `history` (`business_id`,`id`);--> statement-breakpoint
CREATE INDEX `history_subject` ON `history` (`business_id`,`subject`,`subject_id`);--> statement-breakpoint
CREATE TABLE `holidays` (
	`business_id` text NOT NULL,
	`day` text NOT NULL,
	`name` text NOT NULL,
	PRIMARY KEY(`business_id`, `day`),
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`role` text NOT NULL,
	`for_name` text NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_code_hash_unique` ON `invites` (`code_hash`);--> statement-breakpoint
CREATE INDEX `invites_business` ON `invites` (`business_id`);--> statement-breakpoint
CREATE TABLE `memberships` (
	`business_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`business_id`, `user_id`),
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "memberships_role" CHECK("memberships"."role" in ('owner', 'staff', 'viewer'))
);
--> statement-breakpoint
CREATE INDEX `memberships_user` ON `memberships` (`user_id`);--> statement-breakpoint
CREATE TABLE `people` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`is_customer` integer DEFAULT false NOT NULL,
	`is_supplier` integer DEFAULT false NOT NULL,
	`phone` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `people_name` ON `people` (`business_id`,`name_key`);--> statement-breakpoint
CREATE TABLE `photos` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`cheque_id` text NOT NULL,
	`side` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`data` blob NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cheque_id`) REFERENCES `cheques`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `photos_cheque` ON `photos` (`cheque_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`business_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);