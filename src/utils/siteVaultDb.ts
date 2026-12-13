import type {
  DrawingFileKind,
  SitePhotoMeta,
  SiteVaultSummary,
  VaultBinaryRecord,
  VaultCategory,
  VaultItemMeta,
} from '../types/siteVault.ts';

export const VAULT_DB_NAME = 'AiravataSiteVaultDB';
export const VAULT_DB_VERSION = 1;
export const STORE_VAULT_FILES = 'vaultFiles';
export const STORE_VAULT_META = 'vaultMeta';

// ---------------------------------------------------------------------------
// PURE HELPERS (100% unit-testable outside the browser)
// ---------------------------------------------------------------------------

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb < 100 ? 1 : 0)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function detectDrawingFileKind(
  fileName: string,
  mimeType = ''
): DrawingFileKind {
  const lowerName = (fileName || '').trim().toLowerCase();
  const lowerMime = (mimeType || '').trim().toLowerCase();

  if (lowerName.endsWith('.dwg') || lowerName.endsWith('.dxf')) {
    return 'CAD';
  }
  if (lowerName.endsWith('.pdf') || lowerMime === 'application/pdf') {
    return 'PDF';
  }
  if (
    lowerMime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|heic|heif|svg)$/i.test(lowerName)
  ) {
    return 'IMAGE';
  }
  // Default unknown CAD/engineering formats cleanly
  if (lowerMime.includes('acad') || lowerMime.includes('dwg') || lowerMime.includes('dxf')) {
    return 'CAD';
  }
  return 'PDF';
}

export function bumpRevisionLabel(currentRevision: string): string {
  const trimmed = (currentRevision || '').trim();
  if (!trimmed) return 'R1';

  // Match prefix + trailing integer, e.g. "R0" -> "R1", "Rev 2" -> "Rev 3", "R09" -> "R10"
  const numMatch = trimmed.match(/^(.*?)(\d+)$/);
  if (numMatch) {
    const prefix = numMatch[1];
    const numStr = numMatch[2];
    const nextNum = parseInt(numStr, 10) + 1;
    const padded =
      numStr.length > 1 && numStr.startsWith('0')
        ? String(nextNum).padStart(numStr.length, '0')
        : String(nextNum);
    return `${prefix}${padded}`;
  }

  // Single letter revision, e.g. "A" -> "B"
  if (/^[A-Ya-y]$/.test(trimmed)) {
    return String.fromCharCode(trimmed.charCodeAt(0) + 1);
  }

  return `${trimmed}-R1`;
}

export function groupPhotosByDate(
  photos: SitePhotoMeta[]
): Array<{ date: string; items: SitePhotoMeta[] }> {
  const map = new Map<string, SitePhotoMeta[]>();
  const sorted = [...photos].sort((a, b) => {
    const dCmp = (b.date || '').localeCompare(a.date || '');
    if (dCmp !== 0) return dCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  for (const photo of sorted) {
    const key = photo.date || 'Undated';
    const list = map.get(key);
    if (list) list.push(photo);
    else map.set(key, [photo]);
  }

  return Array.from(map.entries()).map(([date, items]) => ({ date, items }));
}

export function computeSiteVaultSummary(items: VaultItemMeta[]): SiteVaultSummary {
  let totalBytes = 0;
  let photoCount = 0;
  let itrCount = 0;
  let drawingCount = 0;

  for (const item of items) {
    totalBytes += Math.max(0, Number(item.sizeBytes) || 0);
    if (item.category === 'PHOTO') photoCount++;
    else if (item.category === 'ITR') itrCount++;
    else if (item.category === 'DRAWING') drawingCount++;
  }

  return {
    totalBytes,
    totalFiles: items.length,
    photoCount,
    itrCount,
    drawingCount,
  };
}

// ---------------------------------------------------------------------------
// BROWSER THUMBNAIL HELPER (Lightweight preview for instant gallery rendering)
// ---------------------------------------------------------------------------

export async function generateImageThumbnail(
  file: Blob,
  maxDimension = 420,
  quality = 0.72
): Promise<string | undefined> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return undefined;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || maxDimension) * scale));
        const height = Math.max(1, Math.round((img.height || maxDimension) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(url);
        resolve(undefined);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// ZERO-DEPENDENCY NATIVE INDEXEDDB WRAPPER ("AiravataSiteVaultDB")
// ---------------------------------------------------------------------------

let dbPromise: Promise<IDBDatabase> | null = null;

function ensureIndexedDbAvailable(): void {
  if (typeof indexedDB === 'undefined') {
    throw new Error('Offline Vault storage (IndexedDB) is not available in this browser.');
  }
}

export function openVaultDb(): Promise<IDBDatabase> {
  ensureIndexedDbAvailable();
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_VAULT_FILES)) {
        const fileStore = db.createObjectStore(STORE_VAULT_FILES, { keyPath: 'id' });
        fileStore.createIndex('by_siteId', 'siteId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_VAULT_META)) {
        const metaStore = db.createObjectStore(STORE_VAULT_META, { keyPath: 'id' });
        metaStore.createIndex('by_siteId', 'siteId', { unique: false });
        metaStore.createIndex('by_site_category', ['siteId', 'category'], { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open AiravataSiteVaultDB'));
    };
  });

  return dbPromise;
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

/**
 * Save a binary file into `vaultFiles` and its lightweight metadata into `vaultMeta`
 * inside a single atomic IndexedDB transaction.
 */
export async function saveVaultItem(
  meta: VaultItemMeta,
  fileBlob: Blob
): Promise<VaultItemMeta> {
  const db = await openVaultDb();
  const arrayBuffer = await fileBlob.arrayBuffer();

  const binaryRecord: VaultBinaryRecord = {
    id: meta.id,
    siteId: meta.siteId,
    category: meta.category,
    fileName: meta.fileName,
    mimeType: meta.mimeType || fileBlob.type || 'application/octet-stream',
    sizeBytes: arrayBuffer.byteLength,
    data: arrayBuffer,
    savedAt: meta.createdAt,
  };

  const finalMeta: VaultItemMeta = {
    ...meta,
    mimeType: binaryRecord.mimeType,
    sizeBytes: binaryRecord.sizeBytes,
  };

  const tx = db.transaction([STORE_VAULT_FILES, STORE_VAULT_META], 'readwrite');
  tx.objectStore(STORE_VAULT_FILES).put(binaryRecord);
  tx.objectStore(STORE_VAULT_META).put(finalMeta);
  await txComplete(tx);
  return finalMeta;
}

/**
 * Update metadata only (e.g., ITR status, remarks, Drawing approval status, photo caption)
 * without touching or rewriting the binary file in `vaultFiles`.
 */
export async function updateVaultItemMeta(meta: VaultItemMeta): Promise<VaultItemMeta> {
  const db = await openVaultDb();
  const updated: VaultItemMeta = {
    ...meta,
    updatedAt: new Date().toISOString(),
  };
  const tx = db.transaction(STORE_VAULT_META, 'readwrite');
  tx.objectStore(STORE_VAULT_META).put(updated);
  await txComplete(tx);
  return updated;
}

/**
 * Fast, lag-free metadata listing for a specific site (optionally filtered by category).
 * Does NOT load binary Blobs/ArrayBuffers into memory.
 */
export async function listVaultMetaBySite(
  siteId: string,
  category?: VaultCategory
): Promise<VaultItemMeta[]> {
  const db = await openVaultDb();
  const tx = db.transaction(STORE_VAULT_META, 'readonly');
  const store = tx.objectStore(STORE_VAULT_META);

  let results: VaultItemMeta[];
  if (category) {
    const idx = store.index('by_site_category');
    results = (await reqResult(
      idx.getAll(IDBKeyRange.only([siteId, category]))
    )) as VaultItemMeta[];
  } else {
    const idx = store.index('by_siteId');
    results = (await reqResult(idx.getAll(IDBKeyRange.only(siteId)))) as VaultItemMeta[];
  }

  return results.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/**
 * Fetch the binary file from `vaultFiles` on demand (for lightbox preview, PDF preview, or download).
 */
export async function getVaultFileBlob(
  id: string
): Promise<{ blob: Blob; fileName: string; mimeType: string; sizeBytes: number } | null> {
  const db = await openVaultDb();
  const tx = db.transaction(STORE_VAULT_FILES, 'readonly');
  const record = (await reqResult(
    tx.objectStore(STORE_VAULT_FILES).get(id)
  )) as VaultBinaryRecord | undefined;

  if (!record) return null;

  const mime = record.mimeType || 'application/octet-stream';
  const blob =
    record.data instanceof Blob ? record.data : new Blob([record.data], { type: mime });

  return {
    blob,
    fileName: record.fileName,
    mimeType: mime,
    sizeBytes: record.sizeBytes,
  };
}

/**
 * Delete a single item cleanly from BOTH `vaultFiles` and `vaultMeta`.
 */
export async function deleteVaultItem(id: string): Promise<void> {
  const db = await openVaultDb();
  const tx = db.transaction([STORE_VAULT_FILES, STORE_VAULT_META], 'readwrite');
  tx.objectStore(STORE_VAULT_FILES).delete(id);
  tx.objectStore(STORE_VAULT_META).delete(id);
  await txComplete(tx);
}

/**
 * Delete all vault files & metadata belonging to a deleted site so zero orphaned blobs remain.
 */
export async function deleteAllVaultItemsForSite(siteId: string): Promise<void> {
  const items = await listVaultMetaBySite(siteId);
  if (items.length === 0) return;
  const db = await openVaultDb();
  const tx = db.transaction([STORE_VAULT_FILES, STORE_VAULT_META], 'readwrite');
  const fileStore = tx.objectStore(STORE_VAULT_FILES);
  const metaStore = tx.objectStore(STORE_VAULT_META);
  for (const item of items) {
    fileStore.delete(item.id);
    metaStore.delete(item.id);
  }
  await txComplete(tx);
}

/**
 * Trigger a reliable client-side file download directly from an IndexedDB Blob.
 */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
