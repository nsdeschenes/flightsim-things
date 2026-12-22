ALTER TABLE `airports` ADD `nameEnriched` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Older rows have no name provenance. Keep names with provider metadata or
-- from non-XML observations, which never supply a local name.
UPDATE `airports` SET `nameEnriched` = 1
WHERE `name` IS NOT NULL AND (
  `elevationMeters` IS NOT NULL OR `latitude` IS NOT NULL OR `longitude` IS NOT NULL
  OR instr(`sourceKey`, '#airport:') = 0
);
