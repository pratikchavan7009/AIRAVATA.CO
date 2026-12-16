/**
 * Universal Windows + iPadOS Standalone PWA File Downloader (Excel + PDF)
 *
 * Key iPadOS Safari PWA guarantees:
 * 1. NEVER uses jsPDF doc.save() directly or navigates the current standalone PWA window.
 * 2. Never revokes Blob Object URLs immediately (retains for 60 seconds).
 * 3. Keeps `<a download rel="noopener">` mounted for 1,500ms after click.
 * 4. For PDFs on iOS/iPadOS Standalone PWA: generates Blob -> File, attempts native
 *    iOS Share Sheet (`navigator.share({ files: [file] })`), and always emits a
 *    bottom "PDF Ready" toast with "Save / Share PDF", "Download", and "✕".
 * 5. Emits visible error toasts (plus console.error) if any export fails.
 */

import type ExcelJS from 'exceljs';
import { safeFilename, workbookToUint8Array } from './excelClient.ts';

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PDF_MIME_TYPE = 'application/pdf';

export const AIRAVATA_EXCEL_READY_EVENT = 'airavata:excel-ready';
export const AIRAVATA_PDF_READY_EVENT = 'airavata:pdf-ready';
export const AIRAVATA_DOWNLOAD_ERROR_EVENT = 'airavata:download-error';

export type ReadyDownloadKind = 'excel' | 'pdf';

export interface ReadyDownloadEventDetail {
  id: string;
  kind: ReadyDownloadKind;
  filename: string;
  blob: Blob;
  url: string;
  sizeBytes: number;
  createdAt: number;
}

/** Backward-compatible type alias for Excel ready listeners */
export type ExcelReadyEventDetail = ReadyDownloadEventDetail;

export interface DownloadErrorEventDetail {
  id: string;
  message: string;
}

export interface JsPdfSaveTarget {
  output: (type: 'blob') => Blob;
}

const BLOB_REVOKE_DELAY_MS = 60_000;
const ANCHOR_REMOVE_DELAY_MS = 1_500;

/**
 * Detects iPhone / iPad / iPod including iPadOS desktop-class Safari (MacIntel + touchPoints > 1).
 */
export function isIosOrIpadDevice(nav?: Partial<Navigator>): boolean {
  const n = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (!n) return false;
  const ua = n.userAgent ?? '';
  const platform = n.platform ?? '';
  const maxTouchPoints = typeof n.maxTouchPoints === 'number' ? n.maxTouchPoints : 0;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  );
}

/**
 * Detects whether the app is running as an installed Standalone Home-Screen PWA.
 */
export function isStandalonePwa(
  win?: Pick<Window, 'matchMedia'> | undefined,
  nav?: { standalone?: boolean } | undefined
): boolean {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  const n =
    nav ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { standalone?: boolean })
      : undefined);

  const matchStandalone =
    typeof w?.matchMedia === 'function'
      ? w.matchMedia('(display-mode: standalone)').matches
      : false;
  const safariStandalone = n?.standalone === true;
  return matchStandalone || safariStandalone;
}

/**
 * Triggers a reliable browser download for any Blob without prematurely
 * revoking the Object URL on iPadOS Safari Standalone PWA.
 */
export function saveBlobFile(
  blob: Blob,
  filename: string,
  options?: {
    extension?: string;
    emitExcelToast?: boolean;
    emitPdfToast?: boolean;
    openInNewTabOnStandalone?: boolean;
  }
): { url: string; filename: string } {
  const cleanName = safeFilename(filename, options?.extension ?? '');

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { url: '', filename: cleanName };
  }

  const url = URL.createObjectURL(blob);
  const useBlankTarget =
    Boolean(options?.openInNewTabOnStandalone) &&
    isIosOrIpadDevice() &&
    isStandalonePwa();

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = cleanName;
  anchor.rel = 'noopener noreferrer';
  if (useBlankTarget) {
    anchor.target = '_blank';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);

  try {
    anchor.click();
  } catch (err) {
    console.error('[Airavata Download] Anchor click failed:', err);
  }

  window.setTimeout(() => {
    try {
      if (anchor.parentNode) {
        anchor.parentNode.removeChild(anchor);
      }
    } catch {
      // ignore cleanup error
    }
  }, ANCHOR_REMOVE_DELAY_MS);

  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore revoke error
    }
  }, BLOB_REVOKE_DELAY_MS);

  if (options?.emitExcelToast || options?.emitPdfToast) {
    const kind: ReadyDownloadKind = options.emitPdfToast ? 'pdf' : 'excel';
    const eventName =
      kind === 'pdf' ? AIRAVATA_PDF_READY_EVENT : AIRAVATA_EXCEL_READY_EVENT;
    const detail: ReadyDownloadEventDetail = {
      id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      filename: cleanName,
      blob,
      url,
      sizeBytes: blob.size,
      createdAt: Date.now(),
    };
    window.dispatchEvent(
      new CustomEvent<ReadyDownloadEventDetail>(eventName, {
        detail,
      })
    );
  }

  return { url, filename: cleanName };
}

/**
 * Checks whether native file sharing (`navigator.share({ files })`) is available
 * for a given Blob and MIME type.
 */
export function canShareFile(
  blob: Blob,
  filename: string,
  mimeType: string
): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const file = new File([blob], filename, { type: mimeType });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Invokes the native OS Share Sheet (`navigator.share({ files })`) for any file.
 */
export async function shareFileNative(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  const file = new File([blob], filename, { type: mimeType });
  if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
    return false;
  }
  await navigator.share({
    files: [file],
    title: filename,
  });
  return true;
}

/**
 * Saves a PDF Blob safely across Windows Desktop, iPad Safari, and iPadOS Standalone PWA:
 * - On iPadOS / iOS Standalone PWA: NEVER navigates the current window to a blob URL.
 *   Immediately attempts the native iOS Share Sheet (`navigator.share({ files: [file] })`)
 *   and displays the bottom "PDF Ready" toast with "Save / Share PDF", "Download", and "✕".
 * - On Desktop / standard browser: triggers `<a download>` save AND displays the bottom
 *   "PDF Ready" toast so the user always has Share + Download + Dismiss controls.
 */
export function savePdfBlob(
  rawBlob: Blob,
  filename: string
): { filename: string; sizeBytes: number; url: string } {
  const cleanName = safeFilename(filename, '.pdf');
  const pdfBlob =
    rawBlob.type === PDF_MIME_TYPE
      ? rawBlob
      : new Blob([rawBlob], { type: PDF_MIME_TYPE });

  if (pdfBlob.size === 0) {
    throw new Error('Generated PDF document is empty (0 bytes).');
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { filename: cleanName, sizeBytes: pdfBlob.size, url: '' };
  }

  const standaloneIos = isIosOrIpadDevice() && isStandalonePwa();
  const url = URL.createObjectURL(pdfBlob);

  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore revoke error
    }
  }, BLOB_REVOKE_DELAY_MS);

  if (standaloneIos) {
    // Attempt native iPadOS Share Sheet immediately (works cleanly inside user gesture)
    if (canShareFile(pdfBlob, cleanName, PDF_MIME_TYPE)) {
      void shareFileNative(pdfBlob, cleanName, PDF_MIME_TYPE).catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.warn('[Airavata PDF Share] Fallback to bottom toast:', err);
      });
    }
  } else {
    // Standard desktop / browser download without disrupting current tab
    triggerSyncUrlDownload(url, cleanName, false);
  }

  const detail: ReadyDownloadEventDetail = {
    id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: 'pdf',
    filename: cleanName,
    blob: pdfBlob,
    url,
    sizeBytes: pdfBlob.size,
    createdAt: Date.now(),
  };

  window.dispatchEvent(
    new CustomEvent<ReadyDownloadEventDetail>(AIRAVATA_PDF_READY_EVENT, {
      detail,
    })
  );

  return { filename: cleanName, sizeBytes: pdfBlob.size, url };
}

/**
 * Centralized replacement for jsPDF's `doc.save(...)`.
 * Converts the jsPDF document to a typed PDF Blob and routes through `savePdfBlob`
 * so iPadOS Standalone PWA never gets trapped on an unclosable PDF viewer page.
 */
export function savePdfDocument(
  doc: JsPdfSaveTarget,
  filename: string
): string {
  try {
    const cleanName = safeFilename(filename, '.pdf');
    const blob = doc.output('blob');
    const res = savePdfBlob(blob, cleanName);
    return res.filename;
  } catch (err) {
    notifyDownloadError(err, 'PDF Export Failed');
    throw err;
  }
}

/**
 * Saves an ArrayBuffer / Uint8Array Excel buffer as an `.xlsx` file with
 * Windows + iPadOS PWA failsafe toast support.
 */
export function saveExcelBuffer(
  buffer: ArrayBuffer | Uint8Array | ArrayBufferView,
  filename: string
): { filename: string; sizeBytes: number; url: string } {
  let uint8: Uint8Array;
  if (buffer instanceof Uint8Array) {
    uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  } else if (buffer instanceof ArrayBuffer) {
    uint8 = new Uint8Array(buffer);
  } else if (ArrayBuffer.isView(buffer)) {
    uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  } else {
    throw new Error('Invalid Excel binary buffer.');
  }

  if (uint8.byteLength === 0) {
    throw new Error('Generated Excel workbook is empty (0 bytes).');
  }

  const cleanName = safeFilename(filename, '.xlsx');
  const ab = new ArrayBuffer(uint8.byteLength);
  new Uint8Array(ab).set(uint8);
  const blob = new Blob([ab], { type: XLSX_MIME_TYPE });
  const { url } = saveBlobFile(blob, cleanName, {
    extension: '.xlsx',
    emitExcelToast: true,
  });

  return { filename: cleanName, sizeBytes: blob.size, url };
}

/**
 * Serializes an ExcelJS Workbook and downloads it cleanly across Windows & iPadOS PWA.
 */
export async function saveExcelWorkbook(
  workbook: ExcelJS.Workbook,
  filename: string
): Promise<{ filename: string; sizeBytes: number; url: string }> {
  const uint8 = await workbookToUint8Array(workbook);
  return saveExcelBuffer(uint8, filename);
}

/**
 * Synchronously triggers an immediate download on a pre-built Blob URL (ideal
 * for fresh user-gesture taps on iPadOS Standalone PWA). Never navigates current PWA window.
 */
export function triggerSyncUrlDownload(
  url: string,
  filename: string,
  forceNewTabOnStandalone = true
): void {
  if (typeof document === 'undefined' || !url) return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  if (forceNewTabOnStandalone && isIosOrIpadDevice() && isStandalonePwa()) {
    anchor.target = '_blank';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } catch (err) {
    console.error('[Airavata Download] Sync download click failed:', err);
  }
  window.setTimeout(() => {
    try {
      if (anchor.parentNode) {
        anchor.parentNode.removeChild(anchor);
      }
    } catch {
      // ignore
    }
  }, ANCHOR_REMOVE_DELAY_MS);
}

/**
 * Checks whether native file sharing (`navigator.share({ files })`) is available
 * for an `.xlsx` file (iPadOS Safari / iOS / supported desktop browsers).
 */
export function canShareExcelFile(blob: Blob, filename: string): boolean {
  return canShareFile(blob, filename, XLSX_MIME_TYPE);
}

/**
 * Invokes the native iOS/iPadOS Share Sheet to Save to Files or send via WhatsApp.
 */
export async function shareExcelFile(blob: Blob, filename: string): Promise<boolean> {
  return shareFileNative(blob, filename, XLSX_MIME_TYPE);
}

/**
 * Checks whether native file sharing is available for a `.pdf` file.
 */
export function canSharePdfFile(blob: Blob, filename: string): boolean {
  return canShareFile(blob, filename, PDF_MIME_TYPE);
}

/**
 * Invokes the native iOS/iPadOS Share Sheet for a `.pdf` file.
 */
export async function sharePdfFile(blob: Blob, filename: string): Promise<boolean> {
  return shareFileNative(blob, filename, PDF_MIME_TYPE);
}

/**
 * Logs the error and broadcasts a visible red error toast so NO export fails silently.
 */
export function notifyDownloadError(err: unknown, context?: string): string {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Unexpected error while generating file.';
  const message = context ? `${context}: ${rawMessage}` : rawMessage;
  console.error('[Airavata Export Error]', message, err);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<DownloadErrorEventDetail>(AIRAVATA_DOWNLOAD_ERROR_EVENT, {
        detail: {
          id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          message,
        },
      })
    );
  }
  return message;
}
