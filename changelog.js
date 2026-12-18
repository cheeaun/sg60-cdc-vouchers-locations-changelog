import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const README_PATH = path.join(__dirname, 'README.md');
export const ARCHIVE_DIR = path.join(__dirname, 'changelog');
export const RECENT_ENTRY_COUNT = 7;

const CONTENT_START = '<!-- CHANGELOG_CONTENT_START -->';
const ENTRIES_MARKER = '<!-- CHANGELOG_ENTRIES -->';
const ENTRIES_END = '<!-- CHANGELOG_ENTRIES_END -->';
const ARCHIVE_START = '<!-- CHANGELOG_ARCHIVE_START -->';
const ARCHIVE_END = '<!-- CHANGELOG_ARCHIVE_END -->';
const ARCHIVE_FILE_RE = /^\d{4}-\d{2}\.md$/;
const ENTRY_SPLIT_RE =
  /(?=<details(?: open)?><summary>\n\n## \d{4}-\d{2}-\d{2}\n)/;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function splitEntries(text) {
  return text
    .split(ENTRY_SPLIT_RE)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function extractEntries(text) {
  const markerIdx = text.indexOf(ENTRIES_MARKER);
  let body = markerIdx === -1 ? text : text.slice(markerIdx + ENTRIES_MARKER.length);

  // Stop before the end marker (or legacy heading/marker boundaries).
  for (const boundary of [ENTRIES_END, '\n## Archive', ARCHIVE_START]) {
    const idx = body.indexOf(boundary);
    if (idx !== -1) {
      body = body.slice(0, idx);
    }
  }

  return splitEntries(body);
}

function getReadmeIntro(readmeContent) {
  const patterns = [
    CONTENT_START,
    '\n## Latest changes',
    '\n## Archive',
    '\n' + ARCHIVE_START,
    ENTRIES_MARKER,
  ];
  let cutIdx = readmeContent.length;
  for (const pattern of patterns) {
    const idx = readmeContent.indexOf(pattern);
    if (idx !== -1 && idx < cutIdx) {
      cutIdx = idx;
    }
  }
  return readmeContent.slice(0, cutIdx).replace(/\s+$/, '');
}

function getEntryDate(entry) {
  const match = entry.match(/^<details(?: open)?><summary>\n\n## (\d{4}-\d{2}-\d{2})/);
  if (!match) {
    throw new Error(`Unable to determine date for changelog entry: ${entry.slice(0, 80)}`);
  }
  return match[1];
}

function getMonthTitle(month) {
  const [year, monthNumber] = month.split('-');
  return `${MONTH_NAMES[Number(monthNumber) - 1]} ${year}`;
}

function writeMonthArchive(month, entries) {
  const archivePath = path.join(ARCHIVE_DIR, `${month}.md`);
  const existingContent = fs.existsSync(archivePath)
    ? fs.readFileSync(archivePath, 'utf8')
    : null;

  // Merge with any previously archived entries for this month.
  const entriesByDate = new Map();
  if (existingContent !== null) {
    for (const entry of extractEntries(existingContent)) {
      entriesByDate.set(getEntryDate(entry), entry);
    }
  }
  for (const entry of entries) {
    entriesByDate.set(getEntryDate(entry), entry);
  }

  // Monthly archives are chronological (oldest first), unlike README's newest-first list.
  const sortedEntries = [...entriesByDate.entries()]
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([, entry]) => entry);

  const content = [
    `# SG60 CDC Vouchers Locations Changelog — ${getMonthTitle(month)}`,
    '',
    '[← Latest changes and archive index](../README.md)',
    '',
    ENTRIES_MARKER,
    '',
    sortedEntries.join('\n\n'),
    '',
    ENTRIES_END,
    '',
  ].join('\n');

  const changed = existingContent !== content;
  if (changed) {
    fs.ensureDirSync(ARCHIVE_DIR);
    fs.writeFileSync(archivePath, content);
  }
  return { total: sortedEntries.length, changed };
}

function buildArchiveIndex() {
  if (!fs.existsSync(ARCHIVE_DIR)) {
    return 'No entries yet.';
  }

  const months = fs
    .readdirSync(ARCHIVE_DIR)
    .filter((file) => ARCHIVE_FILE_RE.test(file))
    .map((file) => file.slice(0, -3))
    .sort();

  if (months.length === 0) {
    return 'No entries yet.';
  }

  const monthsByYear = new Map();
  for (const month of months) {
    const year = month.slice(0, 4);
    const monthNumber = Number(month.slice(5, 7));
    if (!monthsByYear.has(year)) {
      monthsByYear.set(year, []);
    }
    monthsByYear.get(year).push(
      `[${MONTH_NAMES[monthNumber - 1]}](changelog/${month}.md)`,
    );
  }

  return [...monthsByYear.entries()]
    .sort(([yearA], [yearB]) => yearA.localeCompare(yearB))
    .map(([year, links]) => `- **${year}**: ${links.join(' · ')}`)
    .join('\n');
}

export function archiveChangelog({ recentCount = RECENT_ENTRY_COUNT } = {}) {
  const readmeContent = fs.readFileSync(README_PATH, 'utf8');
  const intro = getReadmeIntro(readmeContent);
  const entries = extractEntries(readmeContent);
  const recentEntries = entries.slice(0, recentCount);

  // Keep complete monthly archives, including entries also shown on README.
  const entriesByMonth = new Map();
  for (const entry of entries) {
    const month = getEntryDate(entry).slice(0, 7);
    if (!entriesByMonth.has(month)) {
      entriesByMonth.set(month, []);
    }
    entriesByMonth.get(month).push(entry);
  }

  // Include existing monthly files so they are always normalized too.
  const months = new Set(entriesByMonth.keys());
  if (fs.existsSync(ARCHIVE_DIR)) {
    for (const file of fs.readdirSync(ARCHIVE_DIR)) {
      if (ARCHIVE_FILE_RE.test(file)) {
        months.add(file.slice(0, -3));
      }
    }
  }

  const archivedMonths = [];
  for (const month of [...months].sort()) {
    const { total, changed } = writeMonthArchive(
      month,
      entriesByMonth.get(month) || [],
    );
    archivedMonths.push({ month, total, changed });
  }

  const archiveMarkdown = buildArchiveIndex();
  const recentMarkdown = recentEntries.length
    ? recentEntries.join('\n\n')
    : '';

  const newReadmeContent = [
    intro,
    '',
    CONTENT_START,
    '',
    '## Latest changes',
    '',
    ENTRIES_MARKER,
    '',
    recentMarkdown,
    '',
    ENTRIES_END,
    '',
    '## Archive',
    '',
    ARCHIVE_START,
    archiveMarkdown,
    ARCHIVE_END,
    '',
  ].join('\n');

  fs.writeFileSync(README_PATH, newReadmeContent);

  return {
    recentEntries: recentEntries.length,
    archivedMonths,
  };
}

// Also expose the entries markers and splitter for any future tooling.
export { ENTRIES_MARKER, ENTRIES_END, splitEntries };
