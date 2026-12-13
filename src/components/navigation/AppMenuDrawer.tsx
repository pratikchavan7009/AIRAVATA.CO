import { useEffect } from 'react';
import {
  BarChart3,
  Building2,
  FileSpreadsheet,
  Package,
  Receipt,
  Users,
  X,
} from 'lucide-react';
import type { AppModule } from '../../types/workers.ts';

interface AppMenuDrawerProps {
  isOpen: boolean;
  activeModule: AppModule;
  onSelectModule: (module: AppModule) => void;
  onClose: () => void;
  activeWorkerCount: number;
  siteExpensesCount?: number;
  sitesCount?: number;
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
    description: 'Manage construction sites, Work Orders & multi-RA bill history',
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
}: AppMenuDrawerProps) {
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
    <div
      className="no-print fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Business Modules Navigation"
    >
      {/* Frosted Scrim */}
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-md transition-opacity dark:bg-black/60"
      />

      {/* Apple Frosted Slide-over Drawer */}
      <aside className="apple-drawer-enter relative z-10 flex h-full w-full max-w-sm flex-col rounded-l-3xl border-l border-black/[0.08] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.10] dark:bg-[#121214]/92 dark:shadow-[inset_1px_0_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-5 dark:border-white/[0.08]">
          <div>
            <p className="text-[10px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
              Airavata Business Suite
            </p>
            <h2 className="mt-0.5 text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              Modules
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.95] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <div>
            <p className="mb-2.5 px-2 text-[11px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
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
                    className={`flex w-full items-start gap-3.5 rounded-2xl border px-4 py-3.5 text-left transition-all active:scale-[0.98] ${
                      isActive
                        ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white shadow-sm dark:border-white dark:bg-white dark:text-black'
                        : 'border-black/[0.05] bg-black/[0.02] text-[#1D1D1F] hover:border-black/[0.12] hover:bg-black/[0.04] dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-[#F5F5F7] dark:hover:border-white/[0.16] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isActive
                          ? 'bg-white/15 text-white dark:bg-black/10 dark:text-black'
                          : 'bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#F5F5F7]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {mod.label}
                        </span>
                        {mod.id === 'site_profile' && sitesCount > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              isActive
                                ? 'bg-white/15 text-white dark:bg-black/10 dark:text-black'
                                : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]'
                            }`}
                          >
                            {sitesCount} {sitesCount === 1 ? 'site' : 'sites'}
                          </span>
                        )}
                        {mod.id === 'workers' && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              isActive
                                ? 'bg-white/15 text-white dark:bg-black/10 dark:text-black'
                                : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]'
                            }`}
                          >
                            {activeWorkerCount} active
                          </span>
                        )}
                        {mod.id === 'site_expenses' && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              isActive
                                ? 'bg-white/15 text-white dark:bg-black/10 dark:text-black'
                                : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]'
                            }`}
                          >
                            {siteExpensesCount} bills
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-xs ${
                          isActive
                            ? 'text-white/75 dark:text-black/65'
                            : 'text-[#6E6E73] dark:text-[#86868B]'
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
            <p className="mb-2.5 px-2 text-[11px] font-medium tracking-[0.06em] uppercase text-[#86868B] dark:text-[#6E6E73]">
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
                    className="flex w-full cursor-not-allowed items-start gap-3.5 rounded-2xl border border-transparent px-4 py-3 text-left opacity-50"
                  >
                    <span className="mt-0.5 inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl bg-black/[0.04] text-[#6E6E73] dark:bg-white/[0.05] dark:text-[#6E6E73]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#6E6E73] dark:text-[#86868B]">
                          {item.label}
                        </span>
                        <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#6E6E73] dark:bg-white/[0.06] dark:text-[#6E6E73]">
                          Soon
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#86868B] dark:text-[#6E6E73]">
                        {item.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="border-t border-black/[0.06] px-6 py-4 text-[11.5px] leading-relaxed text-[#6E6E73] dark:border-white/[0.08] dark:text-[#86868B]">
          All Billing, BBS, Workforce &amp; Site Expense records remain stored locally on this device for instant offline access.
        </div>
      </aside>
    </div>
  );
}
