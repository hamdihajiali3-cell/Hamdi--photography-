import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewArchiveColumns, previewRetention } from './booking-retention-preview.mjs';

const asOf = '2026-12-04';
const results = records => previewRetention(records, asOf).map(row => row.result);

test('flags closed bookings at 30 calendar days and honors holds', () => {
  assert.deepEqual(results([
    { status: 'closed', closedOn: '2026-11-04', hold: false },
    { status: 'closed', closedOn: '2026-11-05', hold: false },
    { status: 'closed', closedOn: '2026-10-01', hold: true },
  ]), ['due-for-review', 'within-retention', 'held']);
});

test('previews only archive metadata and preserves actual sheet row numbers', () => {
  const tsv = 'closed\t2026-11-04\t\t\tFALSE\r\n\t\t\t\t\r\ninquiry\t\t2026-11-04\tFALSE\tFALSE\r\n';
  assert.deepEqual(previewArchiveColumns(tsv, asOf, 4), [
    { sheetRow: 4, result: 'due-for-review' },
    { sheetRow: 5, result: 'verify-record' },
    { sheetRow: 6, result: 'review-for-closure' },
  ]);
  assert.throws(() => previewArchiveColumns('extra\t' + tsv, asOf, 4));
  assert.throws(() => previewArchiveColumns(tsv, asOf, 1));
});

test('keeps confirmed bookings and separates inactive inquiries from closed bookings', () => {
  assert.deepEqual(results([
    { status: 'confirmed', lastContactOn: '2026-10-01', hold: false },
    { status: 'inquiry', lastContactOn: '2026-11-04', pendingAction: false, hold: false },
    { status: 'inquiry', lastContactOn: '2026-11-04', pendingAction: true, hold: false },
  ]), ['open-confirmed', 'review-for-closure', 'open-inquiry']);
});

test('flags missing or invalid facts for verification and emits only row position and status', () => {
  assert.deepEqual(previewRetention([
    { status: 'closed', closedOn: '2026-02-30', hold: false },
    { status: 'closed', closedOn: '2026-12-05', hold: false },
    { status: 'closed', closedOn: '2026-10-01' },
    { status: 'inquiry', hold: false },
    { status: 'unknown', hold: false },
  ], asOf), [1, 2, 3, 4, 5].map(inputRow => ({ inputRow, result: 'verify-record' })));
  assert.throws(() => previewRetention([], '2026-02-30'));
});
