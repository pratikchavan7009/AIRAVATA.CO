import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Share2,
  X,
} from 'lucide-react';
import {
  AIRAVATA_DOWNLOAD_ERROR_EVENT,
  AIRAVATA_EXCEL_READY_EVENT,
  AIRAVATA_PDF_READY_EVENT,
  PDF_MIME_TYPE,
  XLSX_MIME_TYPE,
  canShareFile,
  shareFileNative,
  triggerSyncUrlDownload,
  type DownloadErrorEventDetail,
  type ReadyDownloadEventDetail,
} from '../../utils/fileDownload.ts';
import { formatBytesHuman } from '../../utils/siteVaultDb.ts';
import { ModalPortal } from './ModalPortal.tsx';

const READY_TOAST_DURATION_MS = 14_000;
const ERROR_TOAST_DURATION_MS = 10_000;

export const ExcelDownloadToast: React.FC = () => {
  const [readyItem, setReadyItem] = useState<ReadyDownloadEventDetail | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [errorItem, setErrorItem] = useState<DownloadErrorEventDetail | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const readyTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onReady = (evt: Event) => {
      const detail = (evt as CustomEvent<ReadyDownloadEventDetail>).detail;
      if (!detail) return;
      const mimeType = detail.kind === 'pdf' ? PDF_MIME_TYPE : XLSX_MIME_TYPE;
      setReadyItem(detail);
      setActionFeedback(null);
      setCanNativeShare(canShareFile(detail.blob, detail.filename, mimeType));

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
    window.addEventListener(AIRAVATA_PDF_READY_EVENT, onReady);
    window.addEventListener(AIRAVATA_DOWNLOAD_ERROR_EVENT, onError);

    return () => {
      window.removeEventListener(AIRAVATA_EXCEL_READY_EVENT, onReady);
      window.removeEventListener(AIRAVATA_PDF_READY_EVENT, onReady);
      window.removeEventListener(AIRAVATA_DOWNLOAD_ERROR_EVENT, onError);
      if (readyTimerRef.current !== null) window.clearTimeout(readyTimerRef.current);
      if (errorTimerRef.current !== null) window.clearTimeout(errorTimerRef.current);
    };
  }, []);

  if (!readyItem && !errorItem) return null;

  const isPdf = readyItem?.kind === 'pdf';
  const mimeType = isPdf ? PDF_MIME_TYPE : XLSX_MIME_TYPE;

  const handleDownload = () => {
    if (!readyItem) return;
    triggerSyncUrlDownload(readyItem.url, readyItem.filename, true);
    setActionFeedback('Download started');
  };

  const handleShare = async () => {
    if (!readyItem) return;
    try {
      const shared = await shareFileNative(
        readyItem.blob,
        readyItem.filename,
        mimeType
      );
      if (shared) {
        setActionFeedback('Share sheet opened');
      } else {
        triggerSyncUrlDownload(readyItem.url, readyItem.filename, true);
        setActionFeedback('Saved via browser download');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      triggerSyncUrlDownload(readyItem.url, readyItem.filename, true);
      setActionFeedback('Use Download to save file');
    }
  };

  return (
    <ModalPortal>
      <div
        data-testid="download-toast-container"
        className="no-print pointer-events-none fixed inset-x-4 bottom-24 z-[95] flex flex-col items-center gap-2.5 sm:inset-x-auto sm:right-5 sm:bottom-24 sm:items-end"
        aria-live="polite"
      >
        {errorItem && (
          <div
            role="alert"
            data-testid="excel-error-toast"
            className="apple-toast-enter pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-[22px] border border-[#E11D48]/35 bg-[#FFF1F2]/96 px-4 py-3.5 text-[#9F1239] shadow-[0_18px_48px_rgba(0,0,0,0.22)] backdrop-blur-xl dark:border-[#FB7185]/35 dark:bg-[#230B10]/96 dark:text-[#FECDD3]"
          >
            <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E11D48]/14 text-[#E11D48] dark:bg-[#FB7185]/20 dark:text-[#FB7185]">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold tracking-tight">Export Failed</p>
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
            data-testid={isPdf ? 'pdf-ready-toast' : 'excel-ready-toast'}
            className="apple-toast-enter pointer-events-auto w-full max-w-md rounded-[22px] border border-black/[0.1] bg-white/96 p-3.5 text-[#121614] shadow-[0_20px_54px_rgba(0,0,0,0.22)] backdrop-blur-2xl dark:border-white/[0.15] dark:bg-[#101613]/96 dark:text-[#F4F6F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_rgba(0,0,0,0.72)]"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#108258]/14 text-[#108258] dark:bg-[#34D399]/18 dark:text-[#34D399]">
                {isPdf ? (
                  <FileText className="h-4 w-4" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold tracking-tight">
                    {isPdf ? `PDF Ready: ${readyItem.filename}` : `Excel Ready: ${readyItem.filename}`}
                  </p>
                  <button
                    type="button"
                    aria-label={isPdf ? 'Dismiss PDF ready notification' : 'Dismiss Excel ready notification'}
                    data-testid={isPdf ? 'pdf-toast-close' : 'excel-toast-close'}
                    onClick={() => setReadyItem(null)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#5F6964] transition-colors hover:bg-black/[0.06] dark:text-[#8B9490] dark:hover:bg-white/[0.09]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-0.5 font-mono text-[10.5px] text-[#5F6964] dark:text-[#8B9490]">
                  {formatBytesHuman(readyItem.sizeBytes)} ·{' '}
                  {isPdf ? 'A4 Print-Ready PDF' : 'Live formulas verified'}
                  {actionFeedback ? ` · ${actionFeedback}` : ''}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {isPdf ? (
                    <>
                      <button
                        type="button"
                        data-testid="pdf-toast-share"
                        onClick={handleShare}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#121614] px-3 py-1.5 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9]"
                      >
                        <Share2 className="h-3 w-3" />
                        <span>Save / Share PDF</span>
                      </button>

                      <button
                        type="button"
                        data-testid="pdf-toast-download"
                        onClick={handleDownload}
                        className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.12] bg-black/[0.04] px-3 py-1.5 text-[11px] font-semibold text-[#121614] transition-all hover:bg-black/[0.08] active:scale-[0.97] dark:border-white/[0.15] dark:bg-white/[0.08] dark:text-[#F4F6F5] dark:hover:bg-white/[0.14]"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-testid="excel-toast-download-again"
                        onClick={handleDownload}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#121614] px-3 py-1.5 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9]"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download Again</span>
                      </button>

                      {canNativeShare && (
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
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalPortal>
  );
};
