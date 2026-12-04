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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const records = JSON.parse(await text(process.stdin));
    console.log(JSON.stringify(previewRetention(records, process.argv[2]), null, 2));
  } catch {
    console.error('Usage: provide a JSON array on stdin and an as-of calendar date (YYYY-MM-DD).');
    process.exitCode = 1;
  }
}
