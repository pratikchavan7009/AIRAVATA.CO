export const STORAGE_KEY_CUSTOM_SITE_BG = 'airavata_custom_site_bg_v1';

export function loadCustomSiteBg(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_SITE_BG);
    return raw && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
}

export function saveCustomSiteBg(dataUrl: string | null): void {
  try {
    if (!dataUrl) {
      localStorage.removeItem(STORAGE_KEY_CUSTOM_SITE_BG);
    } else {
      localStorage.setItem(STORAGE_KEY_CUSTOM_SITE_BG, dataUrl);
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Downscales an uploaded site photo to <= 1600px wide and encodes as JPEG
 * so it stores safely in localStorage and renders rapidly across dark & light modes.
 */
export async function processUploadedSitePhoto(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const maxWidth = 1600;
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
