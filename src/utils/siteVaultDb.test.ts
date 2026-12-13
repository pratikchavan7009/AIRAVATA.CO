import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bumpRevisionLabel,
  computeSiteVaultSummary,
  detectDrawingFileKind,
  formatBytesHuman,
  groupPhotosByDate,
  STORE_VAULT_FILES,
  STORE_VAULT_META,
  VAULT_DB_NAME,
} from './siteVaultDb.ts';
import type { SitePhotoMeta, VaultItemMeta } from '../types/siteVault.ts';

test('IndexedDB constants match required database and object store names', () => {
  assert.equal(VAULT_DB_NAME, 'AiravataSiteVaultDB');
  assert.equal(STORE_VAULT_FILES, 'vaultFiles');
  assert.equal(STORE_VAULT_META, 'vaultMeta');
});

test('formatBytesHuman formats zero, bytes, KB, MB, and GB accurately', () => {
  assert.equal(formatBytesHuman(0), '0 B');
  assert.equal(formatBytesHuman(-10), '0 B');
  assert.equal(formatBytesHuman(512), '512 B');
  assert.equal(formatBytesHuman(1536), '1.5 KB');
  assert.equal(formatBytesHuman(25 * 1024), '25 KB');
  assert.equal(formatBytesHuman(4.2 * 1024 * 1024), '4.2 MB');
  assert.equal(formatBytesHuman(1.5 * 1024 * 1024 * 1024), '1.50 GB');
});

test('detectDrawingFileKind classifies PDF, Image, and AutoCAD .dwg/.dxf cleanly', () => {
  assert.equal(detectDrawingFileKind('STR-T2-SLAB-04.dwg', ''), 'CAD');
  assert.equal(detectDrawingFileKind('SITE-LAYOUT.DXF', 'application/octet-stream'), 'CAD');
  assert.equal(detectDrawingFileKind('ARCH-GF-01.pdf', 'application/pdf'), 'PDF');
  assert.equal(detectDrawingFileKind('BEAM-DETAIL.PNG', 'image/png'), 'IMAGE');
  assert.equal(detectDrawingFileKind('COLUMN-SCHEDULE.jpg', 'image/jpeg'), 'IMAGE');
  assert.equal(detectDrawingFileKind('photo_without_ext', 'image/webp'), 'IMAGE');
});

test('bumpRevisionLabel increments numeric, zero-padded, word-prefixed, and letter revisions', () => {
  assert.equal(bumpRevisionLabel('R0'), 'R1');
  assert.equal(bumpRevisionLabel('R1'), 'R2');
  assert.equal(bumpRevisionLabel('R09'), 'R10');
  assert.equal(bumpRevisionLabel('Rev 2'), 'Rev 3');
  assert.equal(bumpRevisionLabel('A'), 'B');
  assert.equal(bumpRevisionLabel(''), 'R1');
  assert.equal(bumpRevisionLabel('FINAL'), 'FINAL-R1');
});

test('groupPhotosByDate groups photos by date descending and preserves newest first within each day', () => {
  const photos: SitePhotoMeta[] = [
    {
      id: 'p1',
      siteId: 's1',
      category: 'PHOTO',
      fileName: 'a.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
      createdAt: '2026-04-10T08:00:00Z',
      updatedAt: '2026-04-10T08:00:00Z',
      date: '2026-04-10',
      stageTag: 'Slab',
      locationZone: '4th Floor',
      caption: 'Morning',
    },
    {
      id: 'p2',
      siteId: 's1',
      category: 'PHOTO',
      fileName: 'b.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2000,
      createdAt: '2026-04-12T09:00:00Z',
      updatedAt: '2026-04-12T09:00:00Z',
      date: '2026-04-12',
      stageTag: 'Reinforcement',
      locationZone: '5th Floor',
      caption: 'Rebar',
    },
    {
      id: 'p3',
      siteId: 's1',
      category: 'PHOTO',
      fileName: 'c.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1500,
      createdAt: '2026-04-10T16:30:00Z',
      updatedAt: '2026-04-10T16:30:00Z',
      date: '2026-04-10',
      stageTag: 'Shuttering',
      locationZone: '4th Floor',
      caption: 'Evening pour',
    },
  ];

  const grouped = groupPhotosByDate(photos);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].date, '2026-04-12');
  assert.equal(grouped[0].items.map((i) => i.id).join(','), 'p2');
  assert.equal(grouped[1].date, '2026-04-10');
  assert.equal(grouped[1].items.map((i) => i.id).join(','), 'p3,p1');
});

test('computeSiteVaultSummary aggregates storage bytes and counts per category', () => {
  const items: VaultItemMeta[] = [
    {
      id: 'p1',
      siteId: 's1',
      category: 'PHOTO',
      fileName: 'slab.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 500_000,
      createdAt: '2026-04-10T08:00:00Z',
      updatedAt: '2026-04-10T08:00:00Z',
      date: '2026-04-10',
      stageTag: 'Slab',
      locationZone: 'T2',
      caption: '',
    },
    {
      id: 'i1',
      siteId: 's1',
      category: 'ITR',
      fileName: 'itr42.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1_200_000,
      createdAt: '2026-04-11T08:00:00Z',
      updatedAt: '2026-04-11T08:00:00Z',
      itrNumber: 'ITR-042',
      date: '2026-04-11',
      elementActivity: '4th Slab',
      locationGrid: 'A1-D4',
      status: 'APPROVED',
      remarks: '',
    },
    {
      id: 'd1',
      siteId: 's1',
      category: 'DRAWING',
      fileName: 'STR-04.dwg',
      mimeType: 'application/acad',
      sizeBytes: 3_300_000,
      createdAt: '2026-04-12T08:00:00Z',
      updatedAt: '2026-04-12T08:00:00Z',
      drawingNo: 'STR-04',
      title: '4th Floor Slab Reinforcement',
      revision: 'R0',
      discipline: 'Structural',
      approvalStatus: 'GFC',
      issueDate: '2026-04-12',
      notes: '',
      fileKind: 'CAD',
    },
    {
      id: 'd2',
      siteId: 's1',
      category: 'DRAWING',
      fileName: 'STR-04-R1.dwg',
      mimeType: 'application/acad',
      sizeBytes: 3_500_000,
      createdAt: '2026-04-13T08:00:00Z',
      updatedAt: '2026-04-13T08:00:00Z',
      drawingNo: 'STR-04',
      title: '4th Floor Slab Reinforcement',
      revision: 'R1',
      discipline: 'Structural',
      approvalStatus: 'GFC',
      issueDate: '2026-04-13',
      notes: '',
      fileKind: 'CAD',
    },
  ];

  const summary = computeSiteVaultSummary(items);
  assert.equal(summary.totalFiles, 4);
  assert.equal(summary.photoCount, 1);
  assert.equal(summary.itrCount, 1);
  assert.equal(summary.drawingCount, 2);
  assert.equal(summary.totalBytes, 8_500_000);
});
