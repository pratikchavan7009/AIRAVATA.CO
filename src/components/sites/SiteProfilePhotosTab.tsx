import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Grid,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { SiteProfile } from '../../types/sites.ts';
import {
  PHOTO_STAGE_TAGS,
  type PhotoStageTag,
  type SitePhotoMeta,
} from '../../types/siteVault.ts';
import {
  deleteVaultItem,
  formatBytesHuman,
  generateImageThumbnail,
  getVaultFileBlob,
  groupPhotosByDate,
  saveVaultItem,
  triggerBlobDownload,
} from '../../utils/siteVaultDb.ts';
import { formatDateDDMMYYYY, getTodayIsoDate } from '../../utils/workerCalculator.ts';
import { ModalPortal } from '../common/ModalPortal.tsx';

interface SiteProfilePhotosTabProps {
  site: SiteProfile;
  photos: SitePhotoMeta[];
  onRefreshVault: () => Promise<void>;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

export const SiteProfilePhotosTab: React.FC<SiteProfilePhotosTabProps> = ({
  site,
  photos,
  onRefreshVault,
  onNotify,
}) => {
  // Filters & Layout
  const [stageFilter, setStageFilter] = useState<'ALL' | PhotoStageTag>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupByDate, setGroupByDate] = useState(true);

  // Upload Form / Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadDate, setUploadDate] = useState(() => getTodayIsoDate());
  const [uploadStage, setUploadStage] = useState<PhotoStageTag>('Slab');
  const [uploadZone, setUploadZone] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lightbox Viewer
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxLoading, setLightboxLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return photos
      .filter((p) => {
        if (stageFilter !== 'ALL' && p.stageTag !== stageFilter) return false;
        if (!q) return true;
        return (
          p.caption.toLowerCase().includes(q) ||
          p.locationZone.toLowerCase().includes(q) ||
          p.stageTag.toLowerCase().includes(q) ||
          p.fileName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dCmp = (b.date || '').localeCompare(a.date || '');
        if (dCmp !== 0) return dCmp;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [photos, stageFilter, searchQuery]);

  const groupedPhotos = useMemo(
    () => groupPhotosByDate(filteredPhotos),
    [filteredPhotos]
  );

  const activePhoto =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < filteredPhotos.length
      ? filteredPhotos[lightboxIndex]
      : null;

  // Load full-resolution original Blob from IndexedDB when Lightbox opens/navigates
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!activePhoto) {
      setLightboxUrl(null);
      setLightboxLoading(false);
      setZoom(1);
      setConfirmDeleteId(null);
      return;
    }

    setLightboxLoading(true);
    setZoom(1);
    setConfirmDeleteId(null);

    getVaultFileBlob(activePhoto.id)
      .then((res) => {
        if (cancelled) return;
        if (res) {
          createdUrl = URL.createObjectURL(res.blob);
          setLightboxUrl(createdUrl);
        } else {
          setLightboxUrl(activePhoto.thumbnailDataUrl || null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLightboxUrl(activePhoto.thumbnailDataUrl || null);
        }
      })
      .finally(() => {
        if (!cancelled) setLightboxLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [activePhoto?.id]);

  // Lightbox keyboard navigation
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((idx) =>
          idx === null ? null : (idx + 1) % Math.max(1, filteredPhotos.length)
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((idx) =>
          idx === null
            ? null
            : (idx - 1 + filteredPhotos.length) % Math.max(1, filteredPhotos.length)
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, filteredPhotos.length]);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    setSelectedFiles(list);
    setUploadOpen(true);
  };

  const handleSaveUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      onNotify('Please select at least one photo to upload.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const thumb = await generateImageThumbnail(file, 440, 0.72);
        const id = `photo-${site.id}-${Date.now()}-${i}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const fallbackCaption = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const meta: SitePhotoMeta = {
          id,
          siteId: site.id,
          category: 'PHOTO',
          fileName: file.name,
          mimeType: file.type || 'image/jpeg',
          sizeBytes: file.size,
          date: uploadDate || getTodayIsoDate(),
          stageTag: uploadStage,
          locationZone: uploadZone.trim() || site.name,
          caption:
            uploadCaption.trim() && selectedFiles.length === 1
              ? uploadCaption.trim()
              : uploadCaption.trim()
              ? `${uploadCaption.trim()} (${i + 1})`
              : fallbackCaption,
          thumbnailDataUrl: thumb,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveVaultItem(meta, file);
      }
      await onRefreshVault();
      onNotify(
        `Saved ${selectedFiles.length} site ${
          selectedFiles.length === 1 ? 'photo' : 'photos'
        } offline to IndexedDB Vault`
      );
      setSelectedFiles([]);
      setUploadCaption('');
      setUploadOpen(false);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save photo to offline vault.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadOriginal = async (photo: SitePhotoMeta) => {
    try {
      const res = await getVaultFileBlob(photo.id);
      if (!res) {
        onNotify('Photo file not found in offline vault.', 'error');
        return;
      }
      triggerBlobDownload(res.blob, res.fileName);
      onNotify(`Downloaded ${res.fileName}`);
    } catch {
      onNotify('Could not download original photo.', 'error');
    }
  };

  const handleDeletePhoto = async (photo: SitePhotoMeta) => {
    try {
      await deleteVaultItem(photo.id);
      setConfirmDeleteId(null);
      if (activePhoto?.id === photo.id) {
        setLightboxIndex(null);
      }
      await onRefreshVault();
      onNotify(`Deleted photo "${photo.caption}" from offline vault`);
    } catch {
      onNotify('Failed to delete photo.', 'error');
    }
  };

  const stageCounts = useMemo(() => {
    const counts = new Map<PhotoStageTag, number>();
    for (const p of photos) {
      counts.set(p.stageTag, (counts.get(p.stageTag) || 0) + 1);
    }
    return counts;
  }, [photos]);

  const inputClass =
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.09] bg-black/[0.03] px-3.5 text-xs text-[#121614] placeholder:text-[#5F6964]/70 focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#F3F5F4] dark:focus:border-white/40 dark:focus:bg-[#131816]';

  const renderPhotoCard = (photo: SitePhotoMeta) => {
    const idx = filteredPhotos.findIndex((p) => p.id === photo.id);
    return (
      <div
        key={photo.id}
        data-testid={`vault-photo-card-${photo.id}`}
        className="ron-glass-card group overflow-hidden rounded-[24px]"
      >
        <button
          type="button"
          onClick={() => setLightboxIndex(idx)}
          aria-label={`Open photo ${photo.caption}`}
          className="relative block aspect-[4/3] w-full overflow-hidden bg-black/[0.06] dark:bg-black/60"
        >
          {photo.thumbnailDataUrl ? (
            <img
              src={photo.thumbnailDataUrl}
              alt={photo.caption}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[#86868B]">
              <ImageIcon className="h-8 w-8 opacity-40" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
          <span className="absolute left-2.5 top-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
            {photo.stageTag}
          </span>
          <span className="absolute bottom-2 right-2.5 font-mono text-[10px] font-medium tabular-nums text-white/90">
            {formatBytesHuman(photo.sizeBytes)}
          </span>
        </button>

        <div className="p-3.5">
          <div className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {photo.caption}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{photo.locationZone}</span>
            </span>
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums">
              {formatDateDDMMYYYY(photo.date)}
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-black/[0.05] pt-2.5 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => handleDownloadOriginal(photo)}
              className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-1 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
            >
              <Download className="h-3 w-3" />
              <span>Original</span>
            </button>

            {confirmDeleteId === photo.id ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleDeletePhoto(photo)}
                  className="rounded-full bg-[#FF453A] px-2.5 py-1 text-[10.5px] font-semibold text-white"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label={`Delete photo ${photo.caption}`}
                onClick={() => setConfirmDeleteId(photo.id)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#6E6E73] transition-colors hover:bg-[#FF453A]/10 hover:text-[#FF453A] dark:text-[#86868B]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5" data-testid="site-photos-tab">
      {/* Toolbar */}
      <section className="ron-glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
              Offline IndexedDB Media Vault · {site.code}
            </p>
            <h3 className="ron-heading mt-0.5 text-lg font-light tracking-tight text-[#121614] dark:text-[#F3F5F4]">
              Site Progress Photos ({photos.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGroupByDate((v) => !v)}
              aria-pressed={groupByDate}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all ${
                groupByDate
                  ? 'border border-[#121614]/25 bg-black/[0.06] text-[#121614] dark:border-white/25 dark:bg-white/[0.12] dark:text-[#F3F5F4]'
                  : 'border border-black/[0.08] bg-black/[0.03] text-[#5F6964] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#8B9490]'
              }`}
            >
              {groupByDate ? <Calendar className="h-3.5 w-3.5" /> : <Grid className="h-3.5 w-3.5" />}
              <span>{groupByDate ? 'Date-Grouped' : 'Flat Grid'}</span>
            </button>

            <button
              type="button"
              data-testid="upload-site-photos-btn"
              onClick={() => setUploadOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#121614] px-4 text-xs font-medium text-white shadow-sm transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E6ECE9]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Photos</span>
            </button>
          </div>
        </div>

        {/* Search + Stage Filter Pills */}
        <div className="mt-4 flex flex-col gap-3">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
            <input
              type="search"
              aria-label="Search site progress photos"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search caption, zone/location, or stage..."
              className="h-9 w-full rounded-xl border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50 dark:focus:bg-[#141416]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStageFilter('ALL')}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
                stageFilter === 'ALL'
                  ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                  : 'border border-black/[0.07] bg-black/[0.025] text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
              }`}
            >
              All Stages ({photos.length})
            </button>
            {PHOTO_STAGE_TAGS.map((tag) => {
              const count = stageCounts.get(tag) || 0;
              const active = stageFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setStageFilter(active ? 'ALL' : tag)}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium transition-all ${
                    active
                      ? 'bg-[#0A84FF] text-white'
                      : count > 0
                      ? 'border border-black/[0.1] bg-black/[0.04] text-[#1D1D1F] dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-[#F5F5F7]'
                      : 'border border-black/[0.06] bg-transparent text-[#6E6E73]/80 hover:text-[#1D1D1F] dark:border-white/[0.06] dark:text-[#86868B]/80 dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  {tag}
                  {count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Gallery Grid or Date-Grouped View */}
      {filteredPhotos.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-black/[0.12] bg-white/75 px-6 py-14 text-center backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#121214]/60">
          <Camera className="mx-auto h-9 w-9 text-[#6E6E73]/45 dark:text-[#86868B]/45" />
          <h4 className="mt-3 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {photos.length === 0
              ? `No progress photos stored for ${site.name} yet`
              : 'No photos match your current filter'}
          </h4>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6E6E73] dark:text-[#86868B]">
            Upload high-resolution site photos directly into offline IndexedDB storage (supports hundreds of MBs on Windows Chrome/Edge &amp; iPad Safari).
          </p>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-black dark:bg-white dark:text-black"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload First Site Photo</span>
          </button>
        </section>
      ) : groupByDate ? (
        <div className="space-y-6">
          {groupedPhotos.map((group) => (
            <section key={group.date} className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <Calendar className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
                <h4 className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {group.date === 'Undated' ? 'Undated' : formatDateDDMMYYYY(group.date)}
                </h4>
                <span className="rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]">
                  {group.items.length} {group.items.length === 1 ? 'photo' : 'photos'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {group.items.map(renderPhotoCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredPhotos.map(renderPhotoCard)}
        </div>
      )}

      {/* UPLOAD PHOTOS MODAL */}
      {uploadOpen && (
        <ModalPortal
          onClose={() => {
            setUploadOpen(false);
            setSelectedFiles([]);
          }}
        >
          <div
            className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md sm:p-5 dark:bg-black/80"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Upload Site Progress Photos"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setUploadOpen(false);
                setSelectedFiles([]);
              }
            }}
          >
          <form
            onSubmit={handleSaveUpload}
            className="apple-modal-enter flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#101412]/95"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#1D1D1F] text-white dark:bg-white dark:text-black">
                  <Camera className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Upload Site Progress Photos
                  </h3>
                  <p className="text-xs text-[#6E6E73] dark:text-[#86868B]">
                    Stored offline in IndexedDB for {site.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close photo upload modal"
                onClick={() => {
                  setUploadOpen(false);
                  setSelectedFiles([]);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {/* File Dropzone / Picker */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Select Photos (JPG, PNG, WEBP, HEIC) *
                </label>
                <div className="mt-1.5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.16] bg-black/[0.02] p-5 text-center dark:border-white/[0.18] dark:bg-white/[0.03]">
                  <input
                    ref={fileInputRef}
                    data-testid="photo-file-input"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => handleFilesSelected(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-2 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white dark:bg-white dark:text-black"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {selectedFiles.length > 0
                        ? `Change Selection (${selectedFiles.length} selected)`
                        : 'Choose Photo(s)'}
                    </span>
                  </button>
                  {selectedFiles.length > 0 ? (
                    <div className="mt-2.5 max-h-24 w-full overflow-y-auto text-left text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
                      {selectedFiles.map((f, idx) => (
                        <div key={`${f.name}-${idx}`} className="flex justify-between gap-2 py-0.5">
                          <span className="truncate font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {f.name}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {formatBytesHuman(f.size)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                      Auto-generates crisp thumbnails while archiving original quality in IndexedDB.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="photo-date-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Date
                  </label>
                  <input
                    id="photo-date-input"
                    type="date"
                    value={uploadDate}
                    onChange={(e) => setUploadDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="photo-stage-select"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Stage / Work Tag
                  </label>
                  <select
                    id="photo-stage-select"
                    value={uploadStage}
                    onChange={(e) => setUploadStage(e.target.value as PhotoStageTag)}
                    className={inputClass}
                  >
                    {PHOTO_STAGE_TAGS.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="photo-zone-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Location / Zone
                </label>
                <input
                  id="photo-zone-input"
                  type="text"
                  value={uploadZone}
                  onChange={(e) => setUploadZone(e.target.value)}
                  placeholder="e.g., Tower 2 - 4th Slab, Grid B3-C4"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="photo-caption-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Caption / Inspection Note
                </label>
                <input
                  id="photo-caption-input"
                  type="text"
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="e.g., Beam & slab reinforcement checked before concreting"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setUploadOpen(false);
                  setSelectedFiles([]);
                }}
                className="rounded-full border border-black/[0.08] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-photos-submit-btn"
                disabled={isSaving || selectedFiles.length === 0}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-black"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{isSaving ? 'Saving to Vault...' : 'Save to Photo Vault'}</span>
              </button>
            </div>
          </form>
          </div>
        </ModalPortal>
      )}

      {/* APPLE FULL-SCREEN LIGHTBOX VIEWER */}
      {activePhoto && (
        <ModalPortal onClose={() => setLightboxIndex(null)}>
          <div
            className="no-print fixed inset-0 z-[100] flex flex-col bg-black/92 backdrop-blur-xl"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label={`Photo Lightbox: ${activePhoto.caption}`}
            data-testid="photo-lightbox-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxIndex(null);
            }}
          >
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.1] px-5 py-3.5 text-[#F5F5F7]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-semibold">
                  {activePhoto.stageTag}
                </span>
                <span className="font-mono text-xs text-white/70 tabular-nums">
                  {(lightboxIndex ?? 0) + 1} / {filteredPhotos.length}
                </span>
              </div>
              <h4 className="mt-1 truncate text-sm font-semibold">{activePhoto.caption}</h4>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.08] p-1">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="px-2 font-mono text-[11px] font-semibold tabular-nums"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadOriginal(activePhoto)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black hover:bg-[#E5E5EA]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Original</span>
              </button>

              {confirmDeleteId === activePhoto.id ? (
                <button
                  type="button"
                  onClick={() => handleDeletePhoto(activePhoto)}
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-[#FF453A] px-3.5 text-xs font-semibold text-white"
                >
                  Confirm Delete
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="Delete photo"
                  onClick={() => setConfirmDeleteId(activePhoto.id)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#FF453A]/40 bg-[#FF453A]/15 text-[#FF453A] hover:bg-[#FF453A]/25"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                aria-label="Close lightbox"
                data-testid="photo-lightbox-top-close"
                onClick={() => setLightboxIndex(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-black shadow-sm hover:bg-[#E5E5EA]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          {/* Center Image Stage */}
          <div
            className="relative flex flex-1 items-center justify-center overflow-auto p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxIndex(null);
            }}
          >
            {filteredPhotos.length > 1 && (
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() =>
                  setLightboxIndex((idx) =>
                    idx === null
                      ? null
                      : (idx - 1 + filteredPhotos.length) % filteredPhotos.length
                  )
                }
                className="fixed left-5 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-md hover:bg-white/20"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {lightboxLoading ? (
              <Loader2 className="h-8 w-8 animate-spin text-white/70" />
            ) : lightboxUrl ? (
              <img
                src={lightboxUrl}
                alt={activePhoto.caption}
                style={{ transform: `scale(${zoom})` }}
                className="max-h-[72vh] max-w-[88vw] rounded-2xl object-contain shadow-2xl transition-transform duration-150"
              />
            ) : (
              <p className="text-xs text-white/60">Preview unavailable</p>
            )}

            {filteredPhotos.length > 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onClick={() =>
                  setLightboxIndex((idx) =>
                    idx === null ? null : (idx + 1) % filteredPhotos.length
                  )
                }
                className="fixed right-5 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-md hover:bg-white/20"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Bottom Metadata Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.1] bg-black/60 px-6 py-3 text-xs text-white/80">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-white/60" />
                {formatDateDDMMYYYY(activePhoto.date)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-white/60" />
                {activePhoto.locationZone}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-white/60" />
                {activePhoto.stageTag}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="font-mono text-[11px] text-white/60 tabular-nums">
                {activePhoto.fileName} · {formatBytesHuman(activePhoto.sizeBytes)}
              </div>
              <button
                type="button"
                data-testid="photo-lightbox-bottom-close"
                onClick={() => setLightboxIndex(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-black hover:bg-[#E5E5EA]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
