ALTER TABLE `airports` ADD `nameEnriched` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Only XML observations can supply a local name. Coordinates and elevation
-- do not tell us who supplied the name, so let rescans refresh XML names.
UPDATE `airports` SET `nameEnriched` = 1
WHERE `name` IS NOT NULL AND instr(`sourceKey`, '#airport:') = 0;
