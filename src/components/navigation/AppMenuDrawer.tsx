import { useEffect, useRef } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Download,
  FileSpreadsheet,
  Package,
  Receipt,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { AppModule } from '../../types/workers.ts';
import { TelemetryStatusDot } from '../ui/TelemetryPrimitives.tsx';
import { ModalPortal } from '../common/ModalPortal.tsx';

interface AppMenuDrawerProps {
  isOpen: boolean;
  activeModule: AppModule;
  onSelectModule: (module: AppModule) => void;
  onClose: () => void;
  activeWorkerCount: number;
  siteExpensesCount?: number;
  sitesCount?: number;
  onDownloadFullBackup?: () => void;
  onRestoreFullBackupFile?: (file: File) => void;
}

const ACTIVE_MODULES: Array<{
  id: AppModule;
  label: string;
  description: string;
  icon: typeof FileSpreadsheet;
}> = [
  {
    id: 'site_profile',
    label: 'Sites & Profiles',
    description: 'Manage construction sites, Work Orders, vault & multi-RA bills',
    icon: Building2,
  },
  {
    id: 'billing',
    label: 'RA Billing & BBS',
    description: 'Measurements, Cumulative, Abstract, GST Invoices & BBS',
    icon: FileSpreadsheet,
  },
  {
    id: 'workers',
    label: 'Workers & Daily Attendance',
    description: 'Daily P/HD/A marking, OT hours, worker profiles & advances',
    icon: Users,
  },
  {
    id: 'payroll_dashboard',
    label: 'Payment Dashboard (All Workers)',
    description: 'Monthly payroll ledger, advances & net payable summary',
    icon: BarChart3,
  },
  {
    id: 'site_expenses',
    label: 'Site Expenses',
    description: 'Daily site vouchers, AI bill scanner, GST ITC & Udhaar',
    icon: Receipt,
  },
];

const COMING_SOON_MODULES = [
  {
    label: 'Material Inventory',
    description: 'Cement, steel, aggregate inward/outward stock register',
    icon: Package,
  },
];

export function AppMenuDrawer({
  isOpen,
  activeModule,
  onSelectModule,
  onClose,
  activeWorkerCount,
  siteExpensesCount = 0,
  sitesCount = 0,
  onDownloadFullBackup,
  onRestoreFullBackupFile,
}: AppMenuDrawerProps) {
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="no-print fixed inset-0 z-[100] flex justify-end"
        role="dialog"
        aria-modal="true"
        aria-label="Business Modules Navigation"
      >
        {/* Frosted Obsidian Scrim */}
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onClose}
          className="fixed inset-0 bg-black/45 backdrop-blur-md transition-opacity dark:bg-black/68"
        />

        {/* Smoky Glass Command Drawer */}
        <aside className="apple-drawer-enter relative z-10 flex h-full w-full max-w-sm flex-col rounded-l-[28px] border-l border-black/[0.08] bg-white/94 shadow-2xl backdrop-blur-2xl dark:border-white/[0.13] dark:bg-[#0D110F]/94 dark:shadow-[inset_1px_0_0_rgba(255,255,255,0.10),-24px_0_64px_rgba(0,0,0,0.72)]">
          <div
            className="flex items-center justify-between border-b border-black/[0.06] px-6 pb-4 dark:border-white/[0.08]"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
          >
          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.09em] uppercase text-[#5F6964] dark:text-[#8B9490]">
              Airavata Business Suite
            </p>
            <h2 className="ron-heading mt-0.5 text-lg font-light tracking-[-0.02em] text-[#121614] dark:text-[#F3F5F4]">
              Command Modules
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="ron-icon-btn h-9 w-9"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <div>
            <p className="mb-2.5 px-2 font-mono text-[10.5px] font-medium tracking-[0.08em] uppercase text-[#5F6964] dark:text-[#8B9490]">
              Active Modules
            </p>
            <div className="space-y-2">
              {ACTIVE_MODULES.map((mod) => {
                const Icon = mod.icon;
                const isActive = activeModule === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      onSelectModule(mod.id);
                      onClose();
                    }}
                    className={`flex w-full items-start gap-3.5 rounded-[20px] border px-4 py-3.5 text-left transition-all active:scale-[0.98] ${
                      isActive
                        ? 'border-[#121614] bg-[#121614] text-white shadow-sm dark:border-white dark:bg-white dark:text-[#050706]'
                        : 'border-black/[0.06] bg-black/[0.02] text-[#121614] hover:border-black/[0.14] hover:bg-black/[0.045] dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#F3F5F4] dark:hover:border-white/[0.18] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        isActive
                          ? 'bg-white/15 text-white dark:bg-black/10 dark:text-[#050706]'
                          : 'bg-black/[0.06] text-[#121614] dark:bg-white/[0.08] dark:text-[#F3F5F4]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          {mod.label}
                        </span>
                        {mod.id === 'site_profile' && sitesCount > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              isActive
                                ? 'bg-white/15 text-white dark:bg-black/10 dark:text-[#050706]'
                                : 'bg-black/[0.06] text-[#5F6964] dark:bg-white/[0.09] dark:text-[#98A29D]'
                            }`}
                          >
                            {sitesCount} {sitesCount === 1 ? 'site' : 'sites'}
                          </span>
                        )}
                        {mod.id === 'workers' && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              isActive
                                ? 'bg-white/15 text-white dark:bg-black/10 dark:text-[#050706]'
                                : 'bg-black/[0.06] text-[#5F6964] dark:bg-white/[0.09] dark:text-[#98A29D]'
                            }`}
                          >
                            {activeWorkerCount} active
                          </span>
                        )}
                        {mod.id === 'site_expenses' && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              isActive
                                ? 'bg-white/15 text-white dark:bg-black/10 dark:text-[#050706]'
                                : 'bg-black/[0.06] text-[#5F6964] dark:bg-white/[0.09] dark:text-[#98A29D]'
                            }`}
                          >
                            {siteExpensesCount} bills
                          </span>
                        )}
                        {mod.id === 'billing' && (
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-xs font-light ${
                          isActive
                            ? 'text-white/75 dark:text-black/65'
                            : 'text-[#5F6964] dark:text-[#8B9490]'
                        }`}
                      >
                        {mod.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
            <p className="mb-2.5 px-2 font-mono text-[10.5px] font-medium tracking-[0.08em] uppercase text-[#7E8883] dark:text-[#6E7873]">
              Planned Modules
            </p>
            <div className="space-y-1.5">
              {COMING_SOON_MODULES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-start gap-3.5 rounded-[20px] border border-transparent px-4 py-3 text-left opacity-50"
                  >
                    <span className="mt-0.5 inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full bg-black/[0.04] text-[#5F6964] dark:bg-white/[0.06] dark:text-[#8B9490]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#5F6964] dark:text-[#8B9490]">
                          {item.label}
                        </span>
                        <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#5F6964] dark:bg-white/[0.07] dark:text-[#8B9490]">
                          Soon
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-light text-[#7E8883] dark:text-[#6E7873]">
                        {item.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="space-y-3 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          {(onDownloadFullBackup || onRestoreFullBackupFile) && (
            <div className="space-y-2">
              <p className="font-mono text-[10px] font-medium tracking-[0.08em] uppercase text-[#5F6964] dark:text-[#8B9490]">
                Unified Suite Backup (.json)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {onDownloadFullBackup && (
                  <button
                    type="button"
                    data-testid="drawer-full-backup-btn"
                    onClick={onDownloadFullBackup}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#121614] px-3 py-2 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Backup All</span>
                  </button>
                )}
                {onRestoreFullBackupFile && (
                  <>
                    <button
                      type="button"
                      data-testid="drawer-full-restore-btn"
                      onClick={() => restoreInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full border border-black/[0.12] bg-black/[0.04] px-3 py-2 text-[11px] font-semibold text-[#121614] transition-all hover:bg-black/[0.08] active:scale-[0.98] dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-[#F3F5F4] dark:hover:bg-white/[0.14]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Restore JSON</span>
                    </button>
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          onRestoreFullBackupFile(file);
                        }
                      }}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <TelemetryStatusDot variant="signal" tone="emerald" label="LOCAL VAULT READY" />
            <p className="text-[11.5px] font-light leading-relaxed text-[#5F6964] dark:text-[#8B9490]">
              All Billing, BBS, Workforce, Site Expenses &amp; Vault files stay stored locally on this device for instant offline access.
            </p>
          </div>
        </div>
      </aside>
    </div>
    </ModalPortal>
  );
}
