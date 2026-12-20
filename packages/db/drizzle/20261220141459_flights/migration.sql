CREATE TABLE `flights` (
	`id` integer PRIMARY KEY,
	`createdAt` text NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`departure` text NOT NULL,
	`arrival` text NOT NULL,
	`aircraftType` text NOT NULL,
	`callSign` text NOT NULL,
	`route` text NOT NULL,
	`alternate` text,
	`altitudeFt` integer,
	`distanceNm` integer,
	`durationSec` integer
);
