import { pathToFileURL } from 'node:url';
import { text } from 'node:stream/consumers';

const DAY_MS = 86400000;
const RETENTION_DAYS = 30;

function dateNumber(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time;
}

function classify(record, asOf) {
  if (!record || typeof record !== 'object' || typeof record.hold !== 'boolean') return 'verify-record';
  if (record.hold) return 'held';
  if (record.status === 'closed') {
    const closedOn = dateNumber(record.closedOn);
    if (closedOn === null || closedOn > asOf) return 'verify-record';
    return asOf - closedOn >= RETENTION_DAYS * DAY_MS ? 'due-for-review' : 'within-retention';
  }
  if (record.status === 'confirmed') return 'open-confirmed';
  if (record.status === 'inquiry') {
    const lastContactOn = dateNumber(record.lastContactOn);
    if (lastContactOn === null || lastContactOn > asOf || typeof record.pendingAction !== 'boolean') return 'verify-record';
    return !record.pendingAction && asOf - lastContactOn >= RETENTION_DAYS * DAY_MS
      ? 'review-for-closure' : 'open-inquiry';
  }
  return 'verify-record';
}

export function previewRetention(records, asOf) {
  const date = dateNumber(asOf);
  if (date === null || !Array.isArray(records)) {
    throw new Error('Provide a calendar date (YYYY-MM-DD) and a JSON array of booking records.');
  }
  return records.map((record, index) => ({ inputRow: index + 1, result: classify(record, date) }));
}

export function previewArchiveColumns(tsv, asOf, firstRow) {
  if (!Number.isSafeInteger(firstRow) || firstRow < 2) throw new Error('Provide the first data row, starting at row 2.');
  const parseFlag = value => ({ true: true, false: false })[value.toLowerCase()];
  const records = tsv.replace(/\r?\n$/, '').split(/\r?\n/).map(line => {
    const values = line.split('\t');
    if (values.length !== 5) throw new Error('Copy exactly columns D:H without the header row.');
    const [status, closedOn, lastContactOn, pendingAction, hold] = values.map(value => value.trim());
    return { status, closedOn, lastContactOn, pendingAction: parseFlag(pendingAction), hold: parseFlag(hold) };
  });
  return previewRetention(records, asOf).map(({ inputRow, result }) => ({ sheetRow: firstRow + inputRow - 1, result }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [asOf, mode, firstRow] = process.argv.slice(2);
    const input = await text(process.stdin);
    const results = mode === '--archive-tsv'
      ? previewArchiveColumns(input, asOf, Number(firstRow))
      : previewRetention(JSON.parse(input), asOf);
    console.log(JSON.stringify(results, null, 2));
  } catch {
    console.error('Usage: DATE with JSON on stdin, or DATE --archive-tsv FIRST_ROW with columns D:H on stdin.');
    process.exitCode = 1;
  }
}
