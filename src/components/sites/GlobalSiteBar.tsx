import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Plus,
} from 'lucide-react';
import type { AppModule } from '../../types/workers.ts';
import type { SiteStatus } from '../../types/sites.ts';
import { useSiteContext } from '../../context/SiteContext.tsx';

interface GlobalSiteBarProps {
  activeModule: AppModule;
  onOpenSiteProfile: () => void;
  onOpenAddSite: () => void;
  onNotify?: (text: string, type?: 'success' | 'error') => void;
}

function getStatusDotClass(status: SiteStatus): string {
  if (status === 'ACTIVE') return 'bg-[#30D158]';
  if (status === 'ON_HOLD') return 'bg-[#FF9F0A]';
  return 'bg-[#86868B]';
}

function getStatusLabel(status: SiteStatus): string {
  if (status === 'ACTIVE') return 'Active';
  if (status === 'ON_HOLD') return 'On Hold';
  return 'Completed';
}

export const GlobalSiteBar: React.FC<GlobalSiteBarProps> = ({
  activeModule,
  onOpenSiteProfile,
  onOpenAddSite,
  onNotify,
}) => {
  const {
    sites,
    activeSite,
    setActiveSiteId,
    activeSiteBills,
    siteBills,
    viewAllSitesOverview,
    setViewAllSitesOverview,
  } = useSiteContext();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dropdownOpen]);

  const supportsOverviewScope =
    activeModule === 'workers' ||
    activeModule === 'payroll_dashboard' ||
    activeModule === 'site_expenses';

  const handleSelectSite = (siteId: string) => {
    setDropdownOpen(false);
    if (siteId === activeSite.id) return;
    const next = sites.find((s) => s.id === siteId);
    setActiveSiteId(siteId);
    if (next && onNotify) {
      onNotify(`Switched active site to ${next.name} (${next.code})`);
    }
  };

  return (
    <div
      data-testid="global-site-bar"
      className="no-print relative z-25 border-b border-black/[0.06] bg-white/75 backdrop-blur-2xl dark:border-white/[0.08] dark:bg-[#0D0D0F]/80"
    >
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5 px-5 py-2">
        {/* Left Side: Active Site Switcher + Site Profile + Add New Site */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-[10px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B] lg:inline">
            Active Site
          </span>

          {/* Active Site Dropdown */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              data-testid="global-site-selector"
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((prev) => !prev)}
              className="inline-flex h-8.5 items-center gap-2 rounded-full border border-black/[0.09] bg-white px-3.5 text-xs font-semibold text-[#1D1D1F] shadow-2xs transition-all hover:border-black/[0.18] active:scale-[0.98] dark:border-white/[0.12] dark:bg-[#161618] dark:text-[#F5F5F7] dark:hover:border-white/[0.24]"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${getStatusDotClass(activeSite.status)}`}
                title={getStatusLabel(activeSite.status)}
              />
              <span className="max-w-[180px] truncate sm:max-w-[240px]">
                {activeSite.name}
              </span>
              <span className="rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10px] font-medium text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]">
                {activeSite.code}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#6E6E73] transition-transform dark:text-[#86868B] ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Select active construction site"
                className="apple-modal-enter absolute left-0 top-10 z-50 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-black/[0.09] bg-white/95 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.18)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#161618]/95 dark:shadow-[0_20px_60px_rgba(0,0,0,0.85)]"
              >
                <div className="px-3 py-1.5 text-[10px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Switch Active Site ({sites.length})
                </div>
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {sites.map((site) => {
                    const isSelected = site.id === activeSite.id;
                    const countBills = siteBills.filter((b) => b.siteId === site.id).length;
                    return (
                      <button
                        key={site.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-testid={`site-option-${site.id}`}
                        onClick={() => handleSelectSite(site.id)}
                        className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                            : 'text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${getStatusDotClass(
                                site.status
                              )}`}
                            />
                            <span className="truncate text-xs font-semibold">{site.name}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] ${
                                isSelected
                                  ? 'bg-white/15 text-white dark:bg-black/15 dark:text-black'
                                  : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]'
                              }`}
                            >
                              {site.code}
                            </span>
                          </div>
                          <div
                            className={`mt-0.5 truncate pl-4 text-[10.5px] ${
                              isSelected
                                ? 'text-white/75 dark:text-black/65'
                                : 'text-[#6E6E73] dark:text-[#86868B]'
                            }`}
                          >
                            WO {site.workOrderNo || '-'} · {countBills}{' '}
                            {countBills === 1 ? 'bill' : 'bills'} · {getStatusLabel(site.status)}
                          </div>
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 border-t border-black/[0.06] pt-1 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onOpenAddSite();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add New Construction Site...</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Site Profile Glass Pill */}
          <button
            type="button"
            data-testid="global-site-profile-btn"
            onClick={onOpenSiteProfile}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
              activeModule === 'site_profile'
                ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                : 'border border-black/[0.08] bg-black/[0.035] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Site Profile</span>
          </button>

          {/* + Add New Site Solid/Accent Pill */}
          <button
            type="button"
            data-testid="global-add-site-btn"
            onClick={onOpenAddSite}
            className="inline-flex h-8.5 items-center gap-1 rounded-full bg-[#1D1D1F] px-3 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add New Site</span>
          </button>
        </div>

        {/* Right Side: Live Site WO & Bill Count Badge + Optional Overview Scope Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {supportsOverviewScope && (
            <button
              type="button"
              data-testid="global-scope-toggle"
              onClick={() => setViewAllSitesOverview(!viewAllSitesOverview)}
              title="Toggle between viewing only the Active Site or All Sites across overview tables"
              className={`inline-flex h-7.5 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-all whitespace-nowrap ${
                viewAllSitesOverview
                  ? 'border-[#0A84FF]/35 bg-[#0A84FF]/12 text-[#0066CC] dark:text-[#0A84FF]'
                  : 'border-black/[0.08] bg-black/[0.03] text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.09] dark:bg-white/[0.05] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <Globe className="h-3 w-3" />
              <span>
                {viewAllSitesOverview ? 'Viewing: All Sites' : `Viewing: ${activeSite.code}`}
              </span>
            </button>
          )}

          <div
            data-testid="global-site-meta-badge"
            className="inline-flex h-7.5 items-center gap-2 rounded-full border border-black/[0.07] bg-black/[0.03] px-3 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#86868B] whitespace-nowrap"
          >
            <span className="max-w-[140px] truncate">
              WO: <strong className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{activeSite.workOrderNo || '—'}</strong>
            </span>
            <span className="text-black/15 dark:text-white/15">·</span>
            <span className="inline-flex items-center gap-1">
              <FileText className="h-3 w-3" />
              <strong className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {activeSiteBills.length}
              </strong>{' '}
              {activeSiteBills.length === 1 ? 'Bill' : 'Bills'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
