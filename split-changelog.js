import { archiveChangelog } from './changelog.js';

const result = archiveChangelog();
console.log(
  `Kept ${result.recentEntries} recent entries in README.md; monthly archive files contain all entries.`,
);
for (const { month, total, changed } of result.archivedMonths) {
  console.log(
    `- changelog/${month}.md: ${total} entries${changed ? ' (updated)' : ''}`,
  );
}
