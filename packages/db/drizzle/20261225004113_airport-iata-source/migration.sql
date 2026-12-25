ALTER TABLE `airports` ADD `iataEnriched` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Existing codes have unknown origins. Preserve them until XML supplies a local code.
UPDATE `airports` SET `iataEnriched` = 1 WHERE `iataCode` IS NOT NULL;
