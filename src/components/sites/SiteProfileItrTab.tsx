import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Loader2,
  Search,
  Share2,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SiteProfile } from '../../types/sites.ts';
import type { ItrStatus, SiteItrMeta } from '../../types/siteVault.ts';
import {
  deleteVaultItem,
  formatBytesHuman,
  getVaultFileBlob,
  saveVaultItem,
  updateVaultItemMeta,
} from '../../utils/siteVaultDb.ts';
import { formatDateDDMMYYYY, getTodayIsoDate } from '../../utils/workerCalculator.ts';
import { savePdfBlob, sharePdfFile } from '../../utils/fileDownload.ts';
import { ModalPortal } from '../common/ModalPortal.tsx';

interface SiteProfileItrTabProps {
  site: SiteProfile;
  itrs: SiteItrMeta[];
  onRefreshVault: () => Promise<void>;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

function getItrStatusStyle(status: ItrStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'border-[#108258]/30 bg-[#108258]/10 text-[#0F6B48] dark:border-[#34D399]/30 dark:bg-[#34D399]/14 dark:text-[#6EE7B7]';
    case 'SUBMITTED':
      return 'border-black/[0.12] bg-black/[0.05] text-[#121614] dark:border-white/[0.16] dark:bg-white/[0.09] dark:text-[#E6ECE9]';
    case 'HOLD':
      return 'border-[#B45309]/30 bg-[#B45309]/10 text-[#9A4A0A] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/14 dark:text-[#FCD34D]';
    case 'REJECTED':
      return 'border-[#C82829]/30 bg-[#C82829]/10 text-[#B42324] dark:border-[#FB7185]/30 dark:bg-[#FB7185]/14 dark:text-[#FDA4AF]';
  }
}

export const SiteProfileItrTab: React.FC<SiteProfileItrTabProps> = ({
  site,
  itrs,
  onRefreshVault,
  onNotify,
}) => {
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'APPROVED' | 'SUBMITTED' | 'HOLD_REJECTED'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [itrNumber, setItrNumber] = useState('');
  const [itrDate, setItrDate] = useState(() => getTodayIsoDate());
  const [elementActivity, setElementActivity] = useState('');
  const [locationGrid, setLocationGrid] = useState('');
  const [status, setStatus] = useState<ItrStatus>('SUBMITTED');
  const [remarks, setRemarks] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Remarks Editing
  const [editingRemarksId, setEditingRemarksId] = useState<string | null>(null);
  const [editingRemarksText, setEditingRemarksText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // PDF Preview Modal
  const [previewItr, setPreviewItr] = useState<SiteItrMeta | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [copiedItrId, setCopiedItrId] = useState<string | null>(null);

  const handleCopyItrNo = async (id: string, itrNo: string) => {
    try {
      await navigator.clipboard.writeText(itrNo);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = itrNo;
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
    setCopiedItrId(id);
    window.setTimeout(() => {
      setCopiedItrId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  // Auto-suggest next ITR number when opening upload modal
  useEffect(() => {
    if (!uploadOpen) return;
    if (!itrNumber) {
      const nextNum = String(itrs.length + 1).padStart(3, '0');
      setItrNumber(`ITR-${site.code}-${nextNum}`);
    }
  }, [uploadOpen, itrs.length, site.code]);

  // Memory-safe Blob URL lifecycle for PDF preview modal
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!previewItr) {
      setPreviewBlobUrl(null);
      setPreviewLoading(false);
      return;
    }

    setPreviewLoading(true);
    getVaultFileBlob(previewItr.id)
      .then((res) => {
        if (cancelled) return;
        if (res) {
          const pdfBlob =
            res.blob.type === 'application/pdf'
              ? res.blob
              : new Blob([res.blob], { type: 'application/pdf' });
          createdUrl = URL.createObjectURL(pdfBlob);
          setPreviewBlobUrl(createdUrl);
        } else {
          onNotify('ITR PDF binary not found in offline vault.', 'error');
          setPreviewItr(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          onNotify('Could not load PDF preview from IndexedDB.', 'error');
          setPreviewItr(null);
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [previewItr?.id]);

  useEffect(() => {
    if (!previewItr) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewItr(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItr]);

  const counts = useMemo(() => {
    let approved = 0;
    let submitted = 0;
    let holdRejected = 0;
    for (const item of itrs) {
      if (item.status === 'APPROVED') approved++;
      else if (item.status === 'SUBMITTED') submitted++;
      else holdRejected++;
    }
    return { total: itrs.length, approved, submitted, holdRejected };
  }, [itrs]);

  const filteredItrs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return itrs
      .filter((item) => {
        if (statusFilter === 'APPROVED' && item.status !== 'APPROVED') return false;
        if (statusFilter === 'SUBMITTED' && item.status !== 'SUBMITTED') return false;
        if (
          statusFilter === 'HOLD_REJECTED' &&
          item.status !== 'HOLD' &&
          item.status !== 'REJECTED'
        ) {
          return false;
        }
        if (!q) return true;
        return (
          item.itrNumber.toLowerCase().includes(q) ||
          item.elementActivity.toLowerCase().includes(q) ||
          item.locationGrid.toLowerCase().includes(q) ||
          item.remarks.toLowerCase().includes(q) ||
          item.fileName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [itrs, statusFilter, searchQuery]);

  const handleSaveUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      onNotify('Please select one or more ITR PDF files.', 'error');
      return;
    }
    if (!elementActivity.trim()) {
      onNotify('Please enter the Structural Element / Activity.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const baseItrNo =
          itrNumber.trim() || `ITR-${site.code}-${String(itrs.length + 1 + i).padStart(3, '0')}`;
        const finalItrNo =
          selectedFiles.length === 1 ? baseItrNo : `${baseItrNo}-${i + 1}`;
        const meta: SiteItrMeta = {
          id: `itr-${site.id}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          siteId: site.id,
          category: 'ITR',
          fileName: file.name,
          mimeType: 'application/pdf',
          sizeBytes: file.size,
          itrNumber: finalItrNo,
          date: itrDate || getTodayIsoDate(),
          elementActivity: elementActivity.trim(),
          locationGrid: locationGrid.trim() || site.name,
          status,
          remarks: remarks.trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveVaultItem(meta, file);
      }
      await onRefreshVault();
      onNotify(
        `Saved ${selectedFiles.length} ITR ${
          selectedFiles.length === 1 ? 'PDF' : 'PDFs'
        } to offline IndexedDB Vault`
      );
      setSelectedFiles([]);
      setItrNumber('');
      setElementActivity('');
      setLocationGrid('');
      setRemarks('');
      setStatus('SUBMITTED');
      setUploadOpen(false);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save ITR PDF.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (itr: SiteItrMeta, nextStatus: ItrStatus) => {
    try {
      await updateVaultItemMeta({ ...itr, status: nextStatus });
      await onRefreshVault();
      onNotify(`Updated ${itr.itrNumber} status to ${nextStatus}`);
    } catch {
      onNotify('Failed to update ITR status.', 'error');
    }
  };

  const handleSaveRemarks = async (itr: SiteItrMeta) => {
    try {
      await updateVaultItemMeta({ ...itr, remarks: editingRemarksText.trim() });
      setEditingRemarksId(null);
      await onRefreshVault();
      onNotify(`Saved remarks for ${itr.itrNumber}`);
    } catch {
      onNotify('Failed to save remarks.', 'error');
    }
  };

  const handleDownloadPdf = async (itr: SiteItrMeta) => {
    try {
      const res = await getVaultFileBlob(itr.id);
      if (!res) {
        onNotify('ITR PDF not found in vault.', 'error');
        return;
      }
      savePdfBlob(res.blob, res.fileName);
    } catch {
      onNotify('Failed to download ITR PDF.', 'error');
    }
  };

  const handleSharePdf = async (itr: SiteItrMeta) => {
    try {
      const res = await getVaultFileBlob(itr.id);
      if (!res) {
        onNotify('ITR PDF not found in vault.', 'error');
        return;
      }
      const shared = await sharePdfFile(res.blob, res.fileName);
      if (!shared) {
        savePdfBlob(res.blob, res.fileName);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleDownloadPdf(itr);
    }
  };

  const handleDeleteItr = async (itr: SiteItrMeta) => {
    try {
      await deleteVaultItem(itr.id);
      setConfirmDeleteId(null);
      if (previewItr?.id === itr.id) setPreviewItr(null);
      await onRefreshVault();
      onNotify(`Deleted ${itr.itrNumber} from offline vault`);
    } catch {
      onNotify('Failed to delete ITR PDF.', 'error');
    }
  };

  const inputClass =
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.09] bg-black/[0.03] px-3.5 text-xs text-[#121614] placeholder:text-[#5F6964]/70 focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#F3F5F4] dark:focus:border-white/40 dark:focus:bg-[#131816]';

  return (
    <div className="space-y-5" data-testid="site-itr-tab">
      {/* Header & Interactive Status Summary Pills */}
      <section className="ron-glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
              Quality Assurance &amp; Client Sign-Offs · {site.code}
            </p>
            <h3 className="ron-heading mt-0.5 text-lg font-light tracking-tight text-[#121614] dark:text-[#F3F5F4]">
              ITR (Inspection &amp; Test Request) PDF Vault
            </h3>
          </div>

          <button
            type="button"
            data-testid="upload-itr-btn"
            onClick={() => setUploadOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#121614] px-4 text-xs font-medium text-white shadow-sm transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E6ECE9]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload ITR PDF</span>
          </button>
        </div>

        {/* Clickable Status Summary Pills */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                statusFilter === 'ALL'
                  ? 'border-[#121614] bg-[#121614] text-white dark:border-white dark:bg-white dark:text-[#050706]'
                  : 'border-black/[0.08] bg-black/[0.03] text-[#121614] dark:border-white/[0.11] dark:bg-white/[0.05] dark:text-[#E6ECE9]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Total ITRs</span>
              <span className="font-mono tabular-nums">({counts.total})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'APPROVED' ? 'ALL' : 'APPROVED')
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                statusFilter === 'APPROVED'
                  ? 'border border-[#17805A] bg-[#17805A] text-white dark:border-[#34D399] dark:bg-[#34D399] dark:text-[#050706]'
                  : 'ron-pill-emerald'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Approved</span>
              <span className="font-mono tabular-nums">({counts.approved})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'SUBMITTED' ? 'ALL' : 'SUBMITTED')
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                statusFilter === 'SUBMITTED'
                  ? 'border border-[#121614] bg-[#121614] text-white dark:border-white dark:bg-white dark:text-[#050706]'
                  : 'ron-pill-neutral'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Submitted</span>
              <span className="font-mono tabular-nums">({counts.submitted})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(
                  statusFilter === 'HOLD_REJECTED' ? 'ALL' : 'HOLD_REJECTED'
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                statusFilter === 'HOLD_REJECTED'
                  ? 'border border-[#B45309] bg-[#B45309] text-white dark:border-[#FBBF24] dark:bg-[#FBBF24] dark:text-[#050706]'
                  : 'ron-pill-amber'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Hold / Rejected</span>
              <span className="font-mono tabular-nums">({counts.holdRejected})</span>
            </button>
          </div>

          <div className="relative min-w-[230px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5F6964] dark:text-[#8B9490]" />
            <input
              type="search"
              aria-label="Search ITR records"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ITR No., element, grid, or remarks..."
              className="h-9 w-full rounded-full border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3.5 text-xs text-[#121614] placeholder:text-[#5F6964] focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#F3F5F4] dark:placeholder:text-[#8B9490] dark:focus:border-white/40 dark:focus:bg-[#131816]"
            />
          </div>
        </div>
      </section>

      {/* ITR Register Table */}
      <section className="ron-table-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-black/[0.06] bg-black/[0.025] text-[10.5px] font-medium uppercase tracking-[0.05em] text-[#5F6964] dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-[#8B9490]">
              <tr>
                <th className="px-5 py-3.5">ITR No. &amp; Date</th>
                <th className="px-3.5 py-3.5">Structural Element / Activity</th>
                <th className="px-3.5 py-3.5">Location / Grid</th>
                <th className="px-3.5 py-3.5">Status</th>
                <th className="px-3.5 py-3.5">Remarks / Client Engineer</th>
                <th className="px-5 py-3.5 text-right">PDF Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filteredItrs.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-14 text-center text-[#6E6E73] dark:text-[#86868B]"
                  >
                    <FileText className="mx-auto h-8 w-8 opacity-35" />
                    <p className="mt-2.5 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {itrs.length === 0
                        ? `No ITR PDFs archived for ${site.name} yet`
                        : 'No ITR records match your filters'}
                    </p>
                    <p className="mt-1 text-xs">
                      Upload signed or submitted Inspection &amp; Test Request PDFs for instant offline lookup.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredItrs.map((itr) => (
                  <tr
                    key={itr.id}
                    data-testid={`itr-row-${itr.itrNumber}`}
                    className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                  >
                    <td className="px-5 py-3.5 align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-xs font-medium text-[#121614] dark:text-[#F3F5F4]">
                          {itr.itrNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyItrNo(itr.id, itr.itrNumber)}
                          aria-label={`Copy ${itr.itrNumber}`}
                          title={copiedItrId === itr.id ? 'Copied' : `Copy ${itr.itrNumber}`}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#5F6964] transition-colors hover:bg-black/[0.06] hover:text-[#121614] dark:text-[#8B9490] dark:hover:bg-white/[0.1] dark:hover:text-white"
                        >
                          {copiedItrId === itr.id ? (
                            <Check className="h-3 w-3 text-[#0F6B48] dark:text-[#34D399]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#5F6964] dark:text-[#8B9490]">
                        {formatDateDDMMYYYY(itr.date)}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#5F6964]/80 dark:text-[#8B9490]/80">
                        {formatBytesHuman(itr.sizeBytes)}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-top">
                      <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {itr.elementActivity}
                      </div>
                      <div className="mt-0.5 truncate max-w-xs text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                        {itr.fileName}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-top text-[#1D1D1F]/85 dark:text-[#F5F5F7]/85">
                      {itr.locationGrid}
                    </td>

                    <td className="px-3.5 py-3.5 align-top">
                      <select
                        aria-label={`Status for ${itr.itrNumber}`}
                        value={itr.status}
                        onChange={(e) =>
                          handleStatusChange(itr, e.target.value as ItrStatus)
                        }
                        className={`h-8 rounded-full border px-2.5 text-[11px] font-semibold focus:outline-none dark:bg-[#141416] ${getItrStatusStyle(
                          itr.status
                        )}`}
                      >
                        <option value="SUBMITTED">Submitted</option>
                        <option value="APPROVED">Approved</option>
                        <option value="HOLD">Hold</option>
                        <option value="REJECTED">Rejected</option>
                      </select>
                    </td>

                    <td className="px-3.5 py-3.5 align-top max-w-[260px]">
                      {editingRemarksId === itr.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            aria-label={`Edit remarks for ${itr.itrNumber}`}
                            value={editingRemarksText}
                            onChange={(e) => setEditingRemarksText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRemarks(itr);
                              if (e.key === 'Escape') setEditingRemarksId(null);
                            }}
                            autoFocus
                            className="h-8 flex-1 rounded-lg border border-black/[0.14] bg-white px-2.5 text-xs text-[#1D1D1F] focus:outline-none dark:border-white/[0.18] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:bg-[#141416]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRemarks(itr)}
                            className="rounded-lg bg-[#1D1D1F] px-2.5 py-1.5 text-[10.5px] font-semibold text-white dark:bg-white dark:text-black"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRemarksId(itr.id);
                            setEditingRemarksText(itr.remarks || '');
                          }}
                          title="Click to edit remarks / client engineer"
                          className="w-full rounded-lg px-2 py-1 text-left text-xs text-[#6E6E73] transition-colors hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#A1A1A6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                        >
                          {itr.remarks ? itr.remarks : '+ Add remarks / engineer'}
                        </button>
                      )}
                    </td>

                    <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          data-testid={`preview-itr-${itr.itrNumber}`}
                          aria-label={`Preview ${itr.itrNumber} PDF`}
                          title="Preview PDF"
                          onClick={() => setPreviewItr(itr)}
                          className="ron-icon-btn h-8 w-8"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          aria-label={`Download ${itr.itrNumber} PDF`}
                          title="Download PDF"
                          onClick={() => handleDownloadPdf(itr)}
                          className="ron-icon-btn h-8 w-8"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>

                        {confirmDeleteId === itr.id ? (
                          <div className="inline-flex items-center gap-1 rounded-full border border-[#C82829]/40 bg-[#C82829]/10 px-2 py-0.5 dark:border-[#FB7185]/40 dark:bg-[#FB7185]/12">
                            <button
                              type="button"
                              onClick={() => handleDeleteItr(itr)}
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
                            aria-label={`Delete ${itr.itrNumber}`}
                            title="Delete ITR"
                            onClick={() => setConfirmDeleteId(itr.id)}
                            className="ron-icon-btn h-8 w-8 hover:border-[#C82829]/40 hover:bg-[#C82829]/10 hover:text-[#B42324] dark:hover:border-[#FB7185]/40 dark:hover:bg-[#FB7185]/14 dark:hover:text-[#FDA4AF]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* UPLOAD ITR MODAL */}
      {uploadOpen && (
        <ModalPortal onClose={() => setUploadOpen(false)}>
          <div
            className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md sm:p-5 dark:bg-black/80"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Upload ITR PDF"
            onClick={(e) => {
              if (e.target === e.currentTarget) setUploadOpen(false);
            }}
          >
          <form
            onSubmit={handleSaveUpload}
            className="apple-modal-enter flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#101412]/95"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#1D1D1F] text-white dark:bg-white dark:text-black">
                  <FileText className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Upload ITR PDF Document
                  </h3>
                  <p className="text-xs text-[#6E6E73] dark:text-[#86868B]">
                    Archived offline in IndexedDB for {site.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close ITR upload modal"
                onClick={() => setUploadOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  ITR PDF File(s) *
                </label>
                <div className="mt-1.5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.16] bg-black/[0.02] p-5 text-center dark:border-white/[0.18] dark:bg-white/[0.03]">
                  <input
                    ref={fileInputRef}
                    data-testid="itr-file-input"
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    onChange={(e) =>
                      setSelectedFiles(e.target.files ? Array.from(e.target.files) : [])
                    }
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
                        ? `Selected ${selectedFiles.length} PDF(s)`
                        : 'Select PDF File(s)'}
                    </span>
                  </button>
                  {selectedFiles.length > 0 && (
                    <div className="mt-2.5 w-full text-left text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
                      {selectedFiles.map((f, i) => (
                        <div key={`${f.name}-${i}`} className="flex justify-between gap-2 py-0.5">
                          <span className="truncate font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {f.name}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {formatBytesHuman(f.size)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="itr-number-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    ITR Number *
                  </label>
                  <input
                    id="itr-number-input"
                    type="text"
                    required
                    value={itrNumber}
                    onChange={(e) => setItrNumber(e.target.value)}
                    placeholder={`ITR-${site.code}-042`}
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="itr-date-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Inspection Date
                  </label>
                  <input
                    id="itr-date-input"
                    type="date"
                    value={itrDate}
                    onChange={(e) => setItrDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="itr-element-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Structural Element / Activity *
                </label>
                <input
                  id="itr-element-input"
                  type="text"
                  required
                  value={elementActivity}
                  onChange={(e) => setElementActivity(e.target.value)}
                  placeholder="e.g., 4th Floor Slab Reinforcement & Shuttering"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="itr-grid-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Location / Grid
                  </label>
                  <input
                    id="itr-grid-input"
                    type="text"
                    value={locationGrid}
                    onChange={(e) => setLocationGrid(e.target.value)}
                    placeholder="e.g., Grid A1-D6, Level +12.4m"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="itr-status-select"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Status
                  </label>
                  <select
                    id="itr-status-select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ItrStatus)}
                    className={inputClass}
                  >
                    <option value="SUBMITTED">Submitted</option>
                    <option value="APPROVED">Approved</option>
                    <option value="HOLD">Hold</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="itr-remarks-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                >
                  Remarks / Client Engineer Name
                </label>
                <input
                  id="itr-remarks-input"
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g., Checked by Er. Deshmukh — cover blocks verified"
                  className={inputClass}
                />
              </div>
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
                data-testid="save-itr-submit-btn"
                disabled={isSaving || selectedFiles.length === 0}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-black"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{isSaving ? 'Saving PDF...' : 'Save to ITR Vault'}</span>
              </button>
            </div>
          </form>
          </div>
        </ModalPortal>
      )}

      {/* FULL-SCREEN APPLE PDF PREVIEW MODAL (iPadOS Standalone PWA Safe with Top + Bottom Close) */}
      {previewItr && (
        <ModalPortal onClose={() => setPreviewItr(null)}>
          <div
            className="no-print fixed inset-0 z-[100] flex flex-col bg-black/92 p-3 pb-5 backdrop-blur-xl sm:p-5"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label={`ITR PDF Preview: ${previewItr.itrNumber}`}
            data-testid="itr-pdf-preview-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewItr(null);
            }}
          >
            <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/[0.14] bg-[#141416] shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.1] px-5 py-3.5 text-[#F5F5F7]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{previewItr.itrNumber}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getItrStatusStyle(
                        previewItr.status
                      )}`}
                    >
                      {previewItr.status}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-white/70">
                    {previewItr.elementActivity} · {previewItr.locationGrid}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSharePdf(previewItr)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/[0.18] bg-white/[0.1] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.18]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Save / Share PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(previewItr)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black hover:bg-[#E5E5EA]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Close PDF preview"
                    data-testid="itr-preview-top-close"
                    onClick={() => setPreviewItr(null)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-black shadow-sm hover:bg-[#E5E5EA]"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </div>

              <div className="relative flex flex-1 items-center justify-center bg-[#0A0A0C]">
                {previewLoading ? (
                  <div className="flex flex-col items-center gap-2 text-xs text-white/70">
                    <Loader2 className="h-7 w-7 animate-spin" />
                    <span>Loading PDF from offline vault...</span>
                  </div>
                ) : previewBlobUrl ? (
                  <iframe
                    src={previewBlobUrl}
                    title={`PDF Preview ${previewItr.itrNumber}`}
                    className="h-full w-full border-0 bg-white pb-16"
                  />
                ) : null}
              </div>
            </div>

            {/* Floating Bottom Bar for Easy iPad Dismissal */}
            <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/20 bg-[#121614]/95 px-3 py-2 shadow-2xl backdrop-blur-2xl">
                <button
                  type="button"
                  onClick={() => handleSharePdf(previewItr)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Save / Share PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(previewItr)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  data-testid="itr-preview-bottom-close"
                  onClick={() => setPreviewItr(null)}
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
