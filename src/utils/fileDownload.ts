/**
 * Universal Windows + iPadOS Standalone PWA File Downloader
 *
 * Key iPadOS Safari PWA guarantees:
 * 1. Never revokes Blob Object URLs immediately (retains for 60 seconds).
 * 2. Keeps `<a download rel="noopener">` mounted for 1,500ms after click.
 * 3. Emits a sleek 12-second floating failsafe toast ("Excel Ready: {filename}")
 *    offering a fresh synchronous "Download Again" click AND native
 *    "Share / Save to Files" via `navigator.share({ files: [file] })`.
 * 4. Emits visible error toasts (plus console.error) if any export fails.
 */

import type ExcelJS from 'exceljs';
import { safeFilename, workbookToUint8Array } from './excelClient.ts';

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const AIRAVATA_EXCEL_READY_EVENT = 'airavata:excel-ready';
export const AIRAVATA_DOWNLOAD_ERROR_EVENT = 'airavata:download-error';

export interface ExcelReadyEventDetail {
  id: string;
  filename: string;
  blob: Blob;
  url: string;
  sizeBytes: number;
  createdAt: number;
}

export interface DownloadErrorEventDetail {
  id: string;
  message: string;
}

const BLOB_REVOKE_DELAY_MS = 60_000;
const ANCHOR_REMOVE_DELAY_MS = 1_500;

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
  }
): { url: string; filename: string } {
  const cleanName = safeFilename(filename, options?.extension ?? '');

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { url: '', filename: cleanName };
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = cleanName;
  anchor.rel = 'noopener';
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

  if (options?.emitExcelToast) {
    const detail: ExcelReadyEventDetail = {
      id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename: cleanName,
      blob,
      url,
      sizeBytes: blob.size,
      createdAt: Date.now(),
    };
    window.dispatchEvent(
      new CustomEvent<ExcelReadyEventDetail>(AIRAVATA_EXCEL_READY_EVENT, {
        detail,
      })
    );
  }

  return { url, filename: cleanName };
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
 * for fresh user-gesture taps on iPadOS Standalone PWA).
 */
export function triggerSyncUrlDownload(url: string, filename: string): void {
  if (typeof document === 'undefined' || !url) return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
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
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const file = new File([blob], filename, { type: XLSX_MIME_TYPE });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Invokes the native iOS/iPadOS Share Sheet to Save to Files or send via WhatsApp.
 */
export async function shareExcelFile(blob: Blob, filename: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  const file = new File([blob], filename, { type: XLSX_MIME_TYPE });
  await navigator.share({
    files: [file],
    title: filename,
  });
  return true;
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
