import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  Share2,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { SiteProfile } from '../../types/sites.ts';
import {
  DRAWING_DISCIPLINES,
  type DrawingApprovalStatus,
  type DrawingDiscipline,
  type DrawingFileKind,
  type SiteDrawingMeta,
} from '../../types/siteVault.ts';
import {
  bumpRevisionLabel,
  deleteVaultItem,
  detectDrawingFileKind,
  formatBytesHuman,
  generateImageThumbnail,
  getVaultFileBlob,
  saveVaultItem,
  triggerBlobDownload,
  updateVaultItemMeta,
} from '../../utils/siteVaultDb.ts';
import { formatDateDDMMYYYY, getTodayIsoDate } from '../../utils/workerCalculator.ts';
import { savePdfBlob, shareFileNative } from '../../utils/fileDownload.ts';
import { ModalPortal } from '../common/ModalPortal.tsx';

interface SiteProfileDrawingsTabProps {
  site: SiteProfile;
  drawings: SiteDrawingMeta[];
  onRefreshVault: () => Promise<void>;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

function getApprovalStyle(status: DrawingApprovalStatus): string {
  switch (status) {
    case 'GFC':
      return 'border-[#108258]/30 bg-[#108258]/10 text-[#0F6B48] dark:border-[#34D399]/30 dark:bg-[#34D399]/14 dark:text-[#6EE7B7]';
    case 'FOR_REVIEW':
      return 'border-[#B45309]/30 bg-[#B45309]/10 text-[#9A4A0A] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/14 dark:text-[#FCD34D]';
    case 'SUPERSEDED':
      return 'border-black/[0.1] bg-black/[0.04] text-[#5F6964] line-through dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#8B9490]';
  }
}

function getApprovalLabel(status: DrawingApprovalStatus): string {
  if (status === 'GFC') return 'GFC (Good For Construction)';
  if (status === 'FOR_REVIEW') return 'For Review';
  return 'Superseded';
}

export const SiteProfileDrawingsTab: React.FC<SiteProfileDrawingsTabProps> = ({
  site,
  drawings,
  onRefreshVault,
  onNotify,
}) => {
  // Filters
  const [disciplineFilter, setDisciplineFilter] = useState<'ALL' | DrawingDiscipline>('ALL');
  const [fileKindFilter, setFileKindFilter] = useState<'ALL' | DrawingFileKind>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DrawingApprovalStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload / New Revision Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [supersedingDrawing, setSupersedingDrawing] = useState<SiteDrawingMeta | null>(null);
  const [markOldSuperseded, setMarkOldSuperseded] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [drawingNo, setDrawingNo] = useState('');
  const [title, setTitle] = useState('');
  const [revision, setRevision] = useState('R0');
  const [discipline, setDiscipline] = useState<DrawingDiscipline>('Structural');
  const [approvalStatus, setApprovalStatus] = useState<DrawingApprovalStatus>('GFC');
  const [issueDate, setIssueDate] = useState(() => getTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview Modal (PDF or Zoomable Image)
  const [previewDrawing, setPreviewDrawing] = useState<SiteDrawingMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedDwgId, setCopiedDwgId] = useState<string | null>(null);

  const handleCopyDrawingNo = async (id: string, dwgNo: string) => {
    try {
      await navigator.clipboard.writeText(dwgNo);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = dwgNo;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setCopiedDwgId(id);
    window.setTimeout(() => {
      setCopiedDwgId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  // Load Blob URL on demand & revoke on close/unmount
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!previewDrawing) {
      setPreviewUrl(null);
      setPreviewLoading(false);
      setZoom(1);
      return;
    }

    setPreviewLoading(true);
    setZoom(1);

    getVaultFileBlob(previewDrawing.id)
      .then((res) => {
        if (cancelled) return;
        if (res) {
          const blob =
            previewDrawing.fileKind === 'PDF' && res.blob.type !== 'application/pdf'
              ? new Blob([res.blob], { type: 'application/pdf' })
              : res.blob;
          createdUrl = URL.createObjectURL(blob);
          setPreviewUrl(createdUrl);
        } else {
          onNotify('Drawing file not found in offline vault.', 'error');
          setPreviewDrawing(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          onNotify('Could not load drawing preview.', 'error');
          setPreviewDrawing(null);
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewDrawing?.id]);

  useEffect(() => {
    if (!previewDrawing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewDrawing(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewDrawing]);

  const openFreshUpload = () => {
    setSupersedingDrawing(null);
    setMarkOldSuperseded(true);
    setSelectedFile(null);
    setDrawingNo(`STR-${site.code}-${String(drawings.length + 1).padStart(2, '0')}`);
    setTitle('');
    setRevision('R0');
    setDiscipline('Structural');
    setApprovalStatus('GFC');
    setIssueDate(getTodayIsoDate());
    setNotes('');
    setUploadOpen(true);
  };

  const openNewRevisionUpload = (oldDwg: SiteDrawingMeta) => {
    setSupersedingDrawing(oldDwg);
    setMarkOldSuperseded(true);
    setSelectedFile(null);
    setDrawingNo(oldDwg.drawingNo);
    setTitle(oldDwg.title);
    setRevision(bumpRevisionLabel(oldDwg.revision));
    setDiscipline(oldDwg.discipline);
    setApprovalStatus('GFC');
    setIssueDate(getTodayIsoDate());
    setNotes(oldDwg.notes);
    setUploadOpen(true);
  };

  const filteredDrawings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drawings
      .filter((d) => {
        if (disciplineFilter !== 'ALL' && d.discipline !== disciplineFilter) return false;
        if (fileKindFilter !== 'ALL' && d.fileKind !== fileKindFilter) return false;
        if (statusFilter !== 'ALL' && d.approvalStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          d.drawingNo.toLowerCase().includes(q) ||
          d.title.toLowerCase().includes(q) ||
          d.revision.toLowerCase().includes(q) ||
          d.discipline.toLowerCase().includes(q) ||
          d.fileName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Put GFC / For Review above Superseded, then newest issueDate first
        const aSup = a.approvalStatus === 'SUPERSEDED' ? 1 : 0;
        const bSup = b.approvalStatus === 'SUPERSEDED' ? 1 : 0;
        if (aSup !== bSup) return aSup - bSup;
        return (b.issueDate || '').localeCompare(a.issueDate || '');
      });
  }, [drawings, disciplineFilter, fileKindFilter, statusFilter, searchQuery]);

  const handleSaveDrawing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      onNotify('Please select a PDF, image, or .DWG/.DXF file.', 'error');
      return;
    }
    if (!drawingNo.trim() || !title.trim()) {
      onNotify('Drawing Number and Title are required.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const fileKind = detectDrawingFileKind(selectedFile.name, selectedFile.type);
      const thumbnailDataUrl =
        fileKind === 'IMAGE'
          ? await generateImageThumbnail(selectedFile, 440, 0.76)
          : undefined;
      const nowIso = new Date().toISOString();

      const meta: SiteDrawingMeta = {
        id: `dwg-${site.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        siteId: site.id,
        category: 'DRAWING',
        fileName: selectedFile.name,
        mimeType:
          selectedFile.type ||
          (fileKind === 'PDF'
            ? 'application/pdf'
            : fileKind === 'CAD'
            ? 'application/acad'
            : 'image/png'),
        sizeBytes: selectedFile.size,
        drawingNo: drawingNo.trim().toUpperCase(),
        title: title.trim(),
        revision: revision.trim().toUpperCase() || 'R0',
        discipline,
        approvalStatus,
        issueDate: issueDate || getTodayIsoDate(),
        notes: notes.trim(),
        fileKind,
        thumbnailDataUrl,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await saveVaultItem(meta, selectedFile);

      if (supersedingDrawing && markOldSuperseded) {
        await updateVaultItemMeta({
          ...supersedingDrawing,
          approvalStatus: 'SUPERSEDED',
        });
      }

      await onRefreshVault();
      onNotify(
        supersedingDrawing
          ? `Uploaded ${meta.drawingNo} (${meta.revision})${
              markOldSuperseded ? ` and marked ${supersedingDrawing.revision} Superseded` : ''
            }`
          : `Saved ${meta.drawingNo} (${meta.revision}) to offline Drawings Vault`
      );
      setUploadOpen(false);
      setSelectedFile(null);
      setSupersedingDrawing(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save drawing to vault.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadDrawing = async (dwg: SiteDrawingMeta) => {
    try {
      const res = await getVaultFileBlob(dwg.id);
      if (!res) {
        onNotify('Drawing binary not found in vault.', 'error');
        return;
      }
      if (dwg.fileKind === 'PDF') {
        savePdfBlob(res.blob, res.fileName);
      } else {
        triggerBlobDownload(res.blob, res.fileName);
        onNotify(`Downloaded ${res.fileName}`);
      }
    } catch {
      onNotify('Failed to download drawing.', 'error');
    }
  };

  const handleShareDrawing = async (dwg: SiteDrawingMeta) => {
    try {
      const res = await getVaultFileBlob(dwg.id);
      if (!res) {
        onNotify('Drawing binary not found in vault.', 'error');
        return;
      }
      const mimeType =
        dwg.fileKind === 'PDF'
          ? 'application/pdf'
          : res.blob.type || 'application/octet-stream';
      const shared = await shareFileNative(res.blob, res.fileName, mimeType);
      if (!shared) {
        await handleDownloadDrawing(dwg);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleDownloadDrawing(dwg);
    }
  };

  const handleDeleteDrawing = async (dwg: SiteDrawingMeta) => {
    try {
      await deleteVaultItem(dwg.id);
      setConfirmDeleteId(null);
      if (previewDrawing?.id === dwg.id) setPreviewDrawing(null);
      await onRefreshVault();
      onNotify(`Deleted drawing ${dwg.drawingNo} (${dwg.revision})`);
    } catch {
      onNotify('Failed to delete drawing.', 'error');
    }
  };

  const handleInlineApprovalChange = async (
    dwg: SiteDrawingMeta,
    nextStatus: DrawingApprovalStatus
  ) => {
    try {
      await updateVaultItemMeta({ ...dwg, approvalStatus: nextStatus });
      await onRefreshVault();
      onNotify(`Updated ${dwg.drawingNo} (${dwg.revision}) to ${nextStatus}`);
    } catch {
      onNotify('Failed to update drawing status.', 'error');
    }
  };

  const inputClass =
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.09] bg-black/[0.03] px-3.5 text-xs text-[#121614] placeholder:text-[#5F6964]/70 focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#F3F5F4] dark:focus:border-white/40 dark:focus:bg-[#131816]';

  return (
    <div className="space-y-5" data-testid="site-drawings-tab">
      {/* Header & Filter Bar */}
      <section className="ron-glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
              GFC Blueprints, Images &amp; AutoCAD CAD Archive · {site.code}
            </p>
            <h3 className="ron-heading mt-0.5 text-lg font-light tracking-tight text-[#121614] dark:text-[#F3F5F4]">
              Engineering Drawings Vault ({drawings.length})
            </h3>
          </div>

          <button
            type="button"
            data-testid="upload-drawing-btn"
            onClick={openFreshUpload}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#121614] px-4 text-xs font-medium text-white shadow-sm transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E6ECE9]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Drawing</span>
          </button>
        </div>

        {/* Search + Type Segmented Pill + Discipline & Status Selects */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
            <input
              type="search"
              aria-label="Search site drawings"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Drawing No., Title, or Revision..."
              className="h-9 w-full rounded-xl border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50 dark:focus:bg-[#141416]"
            />
          </div>

          {/* File Type Segmented Pill */}
          <div className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.07] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.09] dark:bg-white/[0.06]">
            {(
              [
                { id: 'ALL', label: 'All Types' },
                { id: 'PDF', label: 'PDF' },
                { id: 'IMAGE', label: 'Image' },
                { id: 'CAD', label: 'DWG / CAD' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFileKindFilter(opt.id)}
                className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  fileKindFilter === opt.id
                    ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter drawings by discipline"
            value={disciplineFilter}
            onChange={(e) =>
              setDisciplineFilter(e.target.value as 'ALL' | DrawingDiscipline)
            }
            className="h-9 rounded-full border border-black/[0.08] bg-white px-3.5 text-xs font-medium text-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
          >
            <option value="ALL">All Disciplines</option>
            {DRAWING_DISCIPLINES.map((disc) => (
              <option key={disc} value={disc}>
                {disc}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter drawings by approval status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | DrawingApprovalStatus)
            }
            className="h-9 rounded-full border border-black/[0.08] bg-white px-3.5 text-xs font-medium text-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
          >
            <option value="ALL">All Statuses</option>
            <option value="GFC">GFC Only</option>
            <option value="FOR_REVIEW">For Review</option>
            <option value="SUPERSEDED">Superseded</option>
          </select>
        </div>
      </section>

      {/* Drawings Grid */}
      {filteredDrawings.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-black/[0.12] bg-white/75 px-6 py-14 text-center backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#121214]/60">
          <Layers className="mx-auto h-9 w-9 text-[#6E6E73]/45 dark:text-[#86868B]/45" />
          <h4 className="mt-3 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {drawings.length === 0
              ? `No engineering drawings stored for ${site.name} yet`
              : 'No drawings match your filters'}
          </h4>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6E6E73] dark:text-[#86868B]">
            Archive GFC Structural PDFs, high-resolution blueprint images, and native AutoCAD .DWG / .DXF files offline with full revision tracking.
          </p>
          <button
            type="button"
            onClick={openFreshUpload}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-black dark:bg-white dark:text-black"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload First Drawing</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredDrawings.map((dwg) => {
            const isSuperseded = dwg.approvalStatus === 'SUPERSEDED';
            const ext = dwg.fileName.split('.').pop()?.toUpperCase() || dwg.fileKind;
            return (
              <article
                key={dwg.id}
                data-testid={`drawing-card-${dwg.drawingNo}-${dwg.revision}`}
                className={`ron-glass-card flex flex-col overflow-hidden ${
                  isSuperseded ? 'opacity-72' : ''
                }`}
              >
                {/* Visual Top Strip: Thumbnail for Image, Blueprint CAD Card for DWG/DXF, Crisp PDF Banner for PDF */}
                {dwg.fileKind === 'IMAGE' ? (
                  <button
                    type="button"
                    onClick={() => setPreviewDrawing(dwg)}
                    className="relative flex h-36 w-full items-center justify-center overflow-hidden bg-black/[0.04] dark:bg-black/60"
                  >
                    {dwg.thumbnailDataUrl ? (
                      <img
                        src={dwg.thumbnailDataUrl}
                        alt={dwg.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-8 w-8 text-[#86868B]" />
                    )}
                    <span className="absolute left-3 top-3 rounded-full bg-black/75 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-md">
                      IMAGE · {ext}
                    </span>
                    <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-black">
                      {dwg.revision}
                    </span>
                  </button>
                ) : dwg.fileKind === 'CAD' ? (
                  <div className="relative flex h-36 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0A0A0C] via-[#14161B] to-[#0A0A0C] p-4 text-white">
                    {/* Subtle blueprint grid lines */}
                    <div
                      className="pointer-events-none absolute inset-0 opacity-20"
                      style={{
                        backgroundImage:
                          'linear-gradient(to right, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.18) 1px, transparent 1px)',
                        backgroundSize: '20px 20px',
                      }}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0A84FF]/40 bg-[#0A84FF]/20 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#64B5FF]">
                        <FileCode2 className="h-3 w-3" />
                        AUTOCAD · .{ext}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-black">
                        {dwg.revision}
                      </span>
                    </div>
                    <div className="relative z-10 flex items-end justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-semibold tracking-wide text-white">
                          {dwg.drawingNo}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-white/65">
                          Native CAD file · Download to open in AutoCAD / DWG Viewer
                        </div>
                      </div>
                      <Box className="h-7 w-7 shrink-0 text-white/30" />
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewDrawing(dwg)}
                    className="relative flex h-36 w-full flex-col justify-between bg-black/[0.03] p-4 text-left transition-colors hover:bg-black/[0.05] dark:bg-white/[0.03] dark:hover:bg-white/[0.05]"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1D1D1F] dark:border-white/[0.14] dark:bg-white/[0.1] dark:text-[#F5F5F7]">
                        <FileText className="h-3 w-3" />
                        PDF DRAWING
                      </span>
                      <span className="rounded-full bg-[#1D1D1F] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-white dark:bg-white dark:text-black">
                        {dwg.revision}
                      </span>
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {dwg.drawingNo}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                          Click to inspect inline PDF sheet
                        </div>
                      </div>
                      <Eye className="h-5 w-5 text-[#6E6E73] dark:text-[#86868B]" />
                    </div>
                  </button>
                )}

                {/* Card Body */}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#5F6964] dark:text-[#8B9490]">
                        <span>{dwg.drawingNo}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyDrawingNo(dwg.id, dwg.drawingNo)}
                          aria-label={`Copy ${dwg.drawingNo}`}
                          title={copiedDwgId === dwg.id ? 'Copied' : `Copy ${dwg.drawingNo}`}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#5F6964] transition-colors hover:bg-black/[0.06] hover:text-[#121614] dark:text-[#8B9490] dark:hover:bg-white/[0.1] dark:hover:text-white"
                        >
                          {copiedDwgId === dwg.id ? (
                            <Check className="h-3 w-3 text-[#0F6B48] dark:text-[#34D399]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                        <span>· {dwg.discipline}</span>
                      </div>
                      <h4 className="mt-0.5 text-sm font-medium tracking-tight text-[#121614] dark:text-[#F3F5F4]">
                        {dwg.title}
                      </h4>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Approval status for ${dwg.drawingNo} ${dwg.revision}`}
                      value={dwg.approvalStatus}
                      onChange={(e) =>
                        handleInlineApprovalChange(
                          dwg,
                          e.target.value as DrawingApprovalStatus
                        )
                      }
                      className={`h-7 rounded-full border px-2.5 text-[10.5px] font-semibold focus:outline-none dark:bg-[#141416] ${getApprovalStyle(
                        dwg.approvalStatus
                      )}`}
                    >
                      <option value="GFC">GFC</option>
                      <option value="FOR_REVIEW">For Review</option>
                      <option value="SUPERSEDED">Superseded</option>
                    </select>
                    <span className="font-mono text-[10.5px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                      Issued {formatDateDDMMYYYY(dwg.issueDate)}
                    </span>
                    <span className="font-mono text-[10.5px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                      · {formatBytesHuman(dwg.sizeBytes)}
                    </span>
                  </div>

                  {dwg.notes && (
                    <p className="mt-2 line-clamp-2 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
                      {dwg.notes}
                    </p>
                  )}

                  {/* Footer Actions */}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.07]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dwg.fileKind === 'CAD' ? (
                        <button
                          type="button"
                          data-testid={`download-cad-${dwg.drawingNo}`}
                          onClick={() => handleDownloadDrawing(dwg)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#121614] px-3 text-[11px] font-medium text-white hover:bg-black dark:bg-white dark:text-[#050706] dark:hover:bg-[#E6ECE9]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download .{ext}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setPreviewDrawing(dwg)}
                            aria-label={`Preview ${dwg.drawingNo}`}
                            title={dwg.fileKind === 'PDF' ? 'Preview PDF' : 'Zoom View'}
                            className="ron-icon-btn h-8 w-8"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Download ${dwg.drawingNo}`}
                            title="Download"
                            onClick={() => handleDownloadDrawing(dwg)}
                            className="ron-icon-btn h-8 w-8"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        data-testid={`new-revision-${dwg.drawingNo}-${dwg.revision}`}
                        onClick={() => openNewRevisionUpload(dwg)}
                        title={`Upload ${bumpRevisionLabel(dwg.revision)} superseding ${dwg.revision}`}
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-black/[0.09] bg-black/[0.03] px-2.5 text-[11px] font-medium text-[#121614] hover:bg-black/[0.07] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F3F5F4] dark:hover:bg-white/[0.12]"
                      >
                        <GitBranch className="h-3 w-3" />
                        <span>New Rev</span>
                      </button>
                    </div>

                    {confirmDeleteId === dwg.id ? (
                      <div className="inline-flex items-center gap-1 rounded-full border border-[#C82829]/40 bg-[#C82829]/10 px-2 py-0.5 dark:border-[#FB7185]/40 dark:bg-[#FB7185]/12">
                        <button
                          type="button"
                          onClick={() => handleDeleteDrawing(dwg)}
                          className="text-[10.5px] font-medium text-[#B42324] dark:text-[#FDA4AF]"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[10.5px] text-[#5F6964] dark:text-[#8B9490]"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete drawing ${dwg.drawingNo} ${dwg.revision}`}
                        title="Delete drawing"
                        onClick={() => setConfirmDeleteId(dwg.id)}
                        className="ron-icon-btn h-8 w-8 hover:border-[#C82829]/40 hover:bg-[#C82829]/10 hover:text-[#B42324] dark:hover:border-[#FB7185]/40 dark:hover:bg-[#FB7185]/14 dark:hover:text-[#FDA4AF]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* UPLOAD / NEW REVISION DRAWING MODAL */}
      {uploadOpen && (
        <ModalPortal onClose={() => setUploadOpen(false)}>
          <div
            className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md sm:p-5 dark:bg-black/80"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label={
              supersedingDrawing
                ? `Upload New Revision for ${supersedingDrawing.drawingNo}`
                : 'Upload Engineering Drawing'
            }
            onClick={(e) => {
              if (e.target === e.currentTarget) setUploadOpen(false);
            }}
          >
          <form
            onSubmit={handleSaveDrawing}
            className="apple-modal-enter flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#101412]/95"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#1D1D1F] text-white dark:bg-white dark:text-black">
                  {supersedingDrawing ? (
                    <GitBranch className="h-4.5 w-4.5" />
                  ) : (
                    <Layers className="h-4.5 w-4.5" />
                  )}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {supersedingDrawing
                      ? `Upload New Revision (${revision})`
                      : 'Upload Engineering Drawing'}
                  </h3>
                  <p className="text-xs text-[#6E6E73] dark:text-[#86868B]">
                    Supports PDF, PNG/JPG/WEBP, and AutoCAD .DWG / .DXF offline
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close drawing upload modal"
                onClick={() => setUploadOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Drawing File (PDF, Image, .DWG, .DXF) *
                </label>
                <div className="mt-1.5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.16] bg-black/[0.02] p-5 text-center dark:border-white/[0.18] dark:bg-white/[0.03]">
                  <input
                    ref={fileInputRef}
                    data-testid="drawing-file-input"
                    type="file"
                    accept=".pdf,.dwg,.dxf,application/pdf,image/*"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-2 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white dark:bg-white dark:text-black"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{selectedFile ? 'Change File' : 'Choose Drawing File'}</span>
                  </button>
                  {selectedFile ? (
                    <div className="mt-2.5 flex items-center gap-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      <span>{selectedFile.name}</span>
                      <span className="rounded-full bg-black/[0.06] px-2 py-0.5 font-mono text-[10px] dark:bg-white/[0.1]">
                        {detectDrawingFileKind(selectedFile.name, selectedFile.type)} ·{' '}
                        {formatBytesHuman(selectedFile.size)}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-2 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                      Stored as binary ArrayBuffer in IndexedDB — no 5MB localStorage limit.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="dwg-no-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Drawing No. *
                  </label>
                  <input
                    id="dwg-no-input"
                    type="text"
                    required
                    value={drawingNo}
                    onChange={(e) => setDrawingNo(e.target.value)}
                    placeholder="STR-T2-SLAB-04"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="dwg-rev-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Revision
                  </label>
                  <input
                    id="dwg-rev-input"
                    type="text"
                    value={revision}
                    onChange={(e) => setRevision(e.target.value)}
                    placeholder="R0"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="dwg-title-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Drawing Title *
                </label>
                <input
                  id="dwg-title-input"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., 4th Floor Slab Beam & Reinforcement Layout"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="dwg-discipline-select"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Discipline
                  </label>
                  <select
                    id="dwg-discipline-select"
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value as DrawingDiscipline)}
                    className={inputClass}
                  >
                    {DRAWING_DISCIPLINES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dwg-status-select"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Approval Status
                  </label>
                  <select
                    id="dwg-status-select"
                    value={approvalStatus}
                    onChange={(e) =>
                      setApprovalStatus(e.target.value as DrawingApprovalStatus)
                    }
                    className={inputClass}
                  >
                    <option value="GFC">GFC (Good For Construction)</option>
                    <option value="FOR_REVIEW">For Review</option>
                    <option value="SUPERSEDED">Superseded</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dwg-date-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Issue Date
                  </label>
                  <input
                    id="dwg-date-input"
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="dwg-notes-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Notes / Consultant Changes
                </label>
                <input
                  id="dwg-notes-input"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Added extra stirrups at column-beam junction"
                  className={inputClass}
                />
              </div>

              {supersedingDrawing && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-black/[0.08] bg-black/[0.025] px-4 py-3 text-xs text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#F5F5F7]">
                  <input
                    type="checkbox"
                    checked={markOldSuperseded}
                    onChange={(e) => setMarkOldSuperseded(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#1D1D1F] dark:accent-white"
                  />
                  <span>
                    Automatically mark previous revision{' '}
                    <strong className="font-mono">{supersedingDrawing.revision}</strong> as{' '}
                    <strong>Superseded</strong>
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded-full border border-black/[0.08] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-drawing-submit-btn"
                disabled={isSaving || !selectedFile}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-black"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{isSaving ? 'Saving...' : 'Save to Drawings Vault'}</span>
              </button>
            </div>
          </form>
          </div>
        </ModalPortal>
      )}

      {/* PREVIEW MODAL FOR PDF & ZOOMABLE IMAGE DRAWINGS */}
      {previewDrawing && (
        <ModalPortal onClose={() => setPreviewDrawing(null)}>
          <div
            className="no-print fixed inset-0 z-[100] flex flex-col bg-black/92 p-3 pb-5 backdrop-blur-xl sm:p-5"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label={`Drawing Preview: ${previewDrawing.drawingNo}`}
            data-testid="drawing-preview-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewDrawing(null);
            }}
          >
            <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/[0.14] bg-[#141416] shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.1] px-5 py-3.5 text-[#F5F5F7]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {previewDrawing.drawingNo} · {previewDrawing.revision}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getApprovalStyle(
                        previewDrawing.approvalStatus
                      )}`}
                    >
                      {getApprovalLabel(previewDrawing.approvalStatus)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-white/70">
                    {previewDrawing.title} · {previewDrawing.discipline}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {previewDrawing.fileKind === 'IMAGE' && (
                    <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.08] p-1">
                      <button
                        type="button"
                        aria-label="Zoom out drawing"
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
                        aria-label="Zoom in drawing"
                        onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleShareDrawing(previewDrawing)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/[0.18] bg-white/[0.1] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.18]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Save / Share</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadDrawing(previewDrawing)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black hover:bg-[#E5E5EA]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>

                  <button
                    type="button"
                    aria-label="Close drawing preview"
                    data-testid="drawing-preview-top-close"
                    onClick={() => setPreviewDrawing(null)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-black shadow-sm hover:bg-[#E5E5EA]"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </div>

              <div className="relative flex flex-1 items-center justify-center overflow-auto bg-[#0A0A0C]">
                {previewLoading ? (
                  <Loader2 className="h-8 w-8 animate-spin text-white/70" />
                ) : previewUrl && previewDrawing.fileKind === 'PDF' ? (
                  <iframe
                    src={previewUrl}
                    title={`Drawing PDF ${previewDrawing.drawingNo}`}
                    className="h-full w-full border-0 bg-white pb-16"
                  />
                ) : previewUrl && previewDrawing.fileKind === 'IMAGE' ? (
                  <div className="flex min-h-full min-w-full items-center justify-center p-6 pb-20">
                    <img
                      src={previewUrl}
                      alt={previewDrawing.title}
                      style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                      className="max-h-[75vh] max-w-[90vw] rounded-xl object-contain transition-transform duration-150"
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {/* Floating Bottom Bar for Easy iPad Dismissal */}
            <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/20 bg-[#121614]/95 px-3 py-2 shadow-2xl backdrop-blur-2xl">
                <button
                  type="button"
                  onClick={() => handleShareDrawing(previewDrawing)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Save / Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadDrawing(previewDrawing)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  data-testid="drawing-preview-bottom-close"
                  onClick={() => setPreviewDrawing(null)}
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
