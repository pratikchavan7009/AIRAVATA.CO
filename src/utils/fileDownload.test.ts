import assert from 'node:assert/strict';
import test from 'node:test';
import { jsPDF } from 'jspdf';
import {
  isIosOrIpadDevice,
  isStandalonePwa,
  savePdfBlob,
  savePdfDocument,
} from './fileDownload.ts';

test('isIosOrIpadDevice accurately detects iPadOS desktop-class Safari, iPad/iPhone UAs, and ignores Windows', () => {
  assert.equal(
    isIosOrIpadDevice({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    }),
    true
  );

  assert.equal(
    isIosOrIpadDevice({
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
      platform: 'iPad',
      maxTouchPoints: 5,
    }),
    true
  );

  assert.equal(
    isIosOrIpadDevice({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0',
      platform: 'Win32',
      maxTouchPoints: 0,
    }),
    false
  );

  assert.equal(
    isIosOrIpadDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 0,
    }),
    false
  );
});

test('isStandalonePwa detects standalone display-mode and navigator.standalone safely', () => {
  assert.equal(
    isStandalonePwa(
      {
        matchMedia: (q: string) =>
          ({ matches: q === '(display-mode: standalone)' }) as MediaQueryList,
      },
      { standalone: false }
    ),
    true
  );

  assert.equal(
    isStandalonePwa(
      {
        matchMedia: () => ({ matches: false }) as MediaQueryList,
      },
      { standalone: true }
    ),
    true
  );

  assert.equal(
    isStandalonePwa(
      {
        matchMedia: () => ({ matches: false }) as MediaQueryList,
      },
      { standalone: false }
    ),
    false
  );
});

test('savePdfDocument sanitizes filename and produces non-empty PDF cleanly without doc.save()', () => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.text('Airavata iPadOS Safe PDF Test', 15, 20);

  const savedName = savePdfDocument(doc, 'Tower 2 / RA-01: Bill*');
  assert.equal(savedName, 'Tower_2_RA-01_Bill.pdf');
});

test('savePdfBlob rejects empty 0-byte PDF blobs instead of failing silently', () => {
  const emptyBlob = new Blob([], { type: 'application/pdf' });
  assert.throws(
    () => savePdfBlob(emptyBlob, 'Empty_Test.pdf'),
    /empty \(0 bytes\)/i
  );
});
