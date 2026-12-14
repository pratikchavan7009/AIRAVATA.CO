import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Share2,
  X,
} from 'lucide-react';
import {
  AIRAVATA_DOWNLOAD_ERROR_EVENT,
  AIRAVATA_EXCEL_READY_EVENT,
  canShareExcelFile,
  shareExcelFile,
  triggerSyncUrlDownload,
  type DownloadErrorEventDetail,
  type ExcelReadyEventDetail,
} from '../../utils/fileDownload.ts';
import { formatBytesHuman } from '../../utils/siteVaultDb.ts';

const READY_TOAST_DURATION_MS = 12_000;
const ERROR_TOAST_DURATION_MS = 9_000;

export const ExcelDownloadToast: React.FC = () => {
  const [readyItem, setReadyItem] = useState<ExcelReadyEventDetail | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [errorItem, setErrorItem] = useState<DownloadErrorEventDetail | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const readyTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onReady = (evt: Event) => {
      const detail = (evt as CustomEvent<ExcelReadyEventDetail>).detail;
      if (!detail) return;
      setReadyItem(detail);
      setShareFeedback(null);
      setCanShare(canShareExcelFile(detail.blob, detail.filename));

      if (readyTimerRef.current !== null) {
        window.clearTimeout(readyTimerRef.current);
      }
      readyTimerRef.current = window.setTimeout(() => {
        setReadyItem((cur) => (cur?.id === detail.id ? null : cur));
      }, READY_TOAST_DURATION_MS);
    };

    const onError = (evt: Event) => {
      const detail = (evt as CustomEvent<DownloadErrorEventDetail>).detail;
      if (!detail) return;
      setErrorItem(detail);

      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = window.setTimeout(() => {
        setErrorItem((cur) => (cur?.id === detail.id ? null : cur));
      }, ERROR_TOAST_DURATION_MS);
    };

    window.addEventListener(AIRAVATA_EXCEL_READY_EVENT, onReady);
    window.addEventListener(AIRAVATA_DOWNLOAD_ERROR_EVENT, onError);

    return () => {
      window.removeEventListener(AIRAVATA_EXCEL_READY_EVENT, onReady);
      window.removeEventListener(AIRAVATA_DOWNLOAD_ERROR_EVENT, onError);
      if (readyTimerRef.current !== null) window.clearTimeout(readyTimerRef.current);
      if (errorTimerRef.current !== null) window.clearTimeout(errorTimerRef.current);
    };
  }, []);

  if (!readyItem && !errorItem) return null;

  const handleDownloadAgain = () => {
    if (!readyItem) return;
    triggerSyncUrlDownload(readyItem.url, readyItem.filename);
    setShareFeedback('Download triggered');
  };

  const handleShare = async () => {
    if (!readyItem) return;
    try {
      await shareExcelFile(readyItem.blob, readyItem.filename);
    } catch (err) {
      // Ignore user cancellation on iOS/iPadOS share sheet
      if (err instanceof Error && err.name === 'AbortError') return;
      setShareFeedback('Use Download Again to save file');
    }
  };

  return (
    <div
      className="no-print pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2.5 sm:inset-x-auto sm:right-5 sm:bottom-22 sm:items-end"
      aria-live="polite"
    >
      {errorItem && (
        <div
          role="alert"
          data-testid="excel-error-toast"
          className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-[22px] border border-[#E11D48]/35 bg-[#FFF1F2]/96 px-4 py-3.5 text-[#9F1239] shadow-[0_18px_48px_rgba(0,0,0,0.22)] backdrop-blur-xl dark:border-[#FB7185]/35 dark:bg-[#230B10]/96 dark:text-[#FECDD3]"
        >
          <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E11D48]/14 text-[#E11D48] dark:bg-[#FB7185]/20 dark:text-[#FB7185]">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-tight">Excel Export Failed</p>
            <p className="mt-0.5 break-words text-[11.5px] leading-relaxed opacity-90">
              {errorItem.message}
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss export error"
            onClick={() => setErrorItem(null)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {readyItem && (
        <div
          role="status"
          data-testid="excel-ready-toast"
          className="pointer-events-auto w-full max-w-md rounded-[22px] border border-black/[0.1] bg-white/96 p-3.5 text-[#121614] shadow-[0_20px_54px_rgba(0,0,0,0.22)] backdrop-blur-2xl dark:border-white/[0.15] dark:bg-[#101613]/96 dark:text-[#F4F6F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_rgba(0,0,0,0.72)]"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#108258]/14 text-[#108258] dark:bg-[#34D399]/18 dark:text-[#34D399]">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold tracking-tight">
                  Excel Ready: {readyItem.filename}
                </p>
                <button
                  type="button"
                  aria-label="Dismiss Excel ready notification"
                  onClick={() => setReadyItem(null)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#5F6964] transition-colors hover:bg-black/[0.06] dark:text-[#8B9490] dark:hover:bg-white/[0.09]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-0.5 font-mono text-[10.5px] text-[#5F6964] dark:text-[#8B9490]">
                {formatBytesHuman(readyItem.sizeBytes)} · Live formulas verified
                {shareFeedback ? ` · ${shareFeedback}` : ''}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="excel-toast-download-again"
                  onClick={handleDownloadAgain}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#121614] px-3 py-1.5 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9]"
                >
                  <Download className="h-3 w-3" />
                  <span>Download Again</span>
                </button>

                {canShare && (
                  <button
                    type="button"
                    data-testid="excel-toast-share"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.12] bg-black/[0.04] px-3 py-1.5 text-[11px] font-semibold text-[#121614] transition-all hover:bg-black/[0.08] active:scale-[0.97] dark:border-white/[0.15] dark:bg-white/[0.08] dark:text-[#F4F6F5] dark:hover:bg-white/[0.14]"
                  >
                    <Share2 className="h-3 w-3" />
                    <span>Share / Save to Files</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
