import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  Copy,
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
  if (status === 'ACTIVE') return 'bg-[#17805A] dark:bg-[#34D399]';
  if (status === 'ON_HOLD') return 'bg-[#B45309] dark:bg-[#FBBF24]';
  return 'bg-[#6E7873] dark:bg-[#8B9490]';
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
  const [copiedWo, setCopiedWo] = useState(false);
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

  const handleCopyWo = () => {
    const woText = activeSite.workOrderNo?.trim();
    if (!woText) return;
    setCopiedWo(true);
    window.setTimeout(() => setCopiedWo(false), 1600);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(woText).catch(() => {
        // Fallback silently if clipboard permission is restricted
      });
    }
  };

  return (
    <div
      data-testid="global-site-bar"
      className="no-print relative z-20 border-b border-black/[0.06] bg-white/58 backdrop-blur-2xl dark:border-white/[0.08] dark:bg-[#0B0F0D]/72"
    >
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5 px-5 py-2">
        {/* Left Side: Floating Smoky-Glass Site Selector Pill + Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden font-mono text-[10px] font-medium tracking-[0.09em] uppercase text-[#5F6964] dark:text-[#8B9490] lg:inline">
            Site
          </span>

          {/* Active Site Dropdown */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              data-testid="global-site-selector"
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((prev) => !prev)}
              className="inline-flex h-8.5 items-center gap-2 rounded-full border border-black/[0.09] bg-white/80 px-3.5 text-xs font-medium text-[#121614] shadow-[0_2px_10px_rgba(15,23,20,0.05)] backdrop-blur-xl transition-all hover:border-black/[0.18] hover:bg-white active:scale-[0.98] dark:border-white/[0.13] dark:bg-[#151B18]/85 dark:text-[#F3F5F4] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] dark:hover:border-white/[0.24]"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${getStatusDotClass(activeSite.status)}`}
                title={getStatusLabel(activeSite.status)}
              />
              <span className="max-w-[180px] truncate sm:max-w-[240px]">
                {activeSite.name}
              </span>
              <span className="rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10px] font-medium text-[#5F6964] dark:bg-white/[0.09] dark:text-[#98A29D]">
                {activeSite.code}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#5F6964] transition-transform dark:text-[#8B9490] ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Select active construction site"
                className="apple-modal-enter absolute left-0 top-10 z-50 w-80 max-w-[92vw] overflow-hidden rounded-[22px] border border-black/[0.09] bg-white/95 p-1.5 shadow-[0_18px_48px_rgba(15,23,20,0.18)] backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#111614]/95 dark:shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]"
              >
                <div className="px-3 py-1.5 font-mono text-[10px] font-medium tracking-[0.08em] uppercase text-[#5F6964] dark:text-[#8B9490]">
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
                        className={`flex w-full items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#121614] text-white dark:bg-white dark:text-[#050706]'
                            : 'text-[#121614] hover:bg-black/[0.05] dark:text-[#F3F5F4] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${getStatusDotClass(
                                site.status
                              )}`}
                            />
                            <span className="truncate text-xs font-medium">{site.name}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] ${
                                isSelected
                                  ? 'bg-white/15 text-white dark:bg-black/15 dark:text-[#050706]'
                                  : 'bg-black/[0.06] text-[#5F6964] dark:bg-white/[0.09] dark:text-[#8B9490]'
                              }`}
                            >
                              {site.code}
                            </span>
                          </div>
                          <div
                            className={`mt-0.5 truncate pl-4 text-[10.5px] tabular-nums ${
                              isSelected
                                ? 'text-white/75 dark:text-black/65'
                                : 'text-[#5F6964] dark:text-[#8B9490]'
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
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#121614] transition-colors hover:bg-black/[0.05] dark:text-[#F3F5F4] dark:hover:bg-white/[0.08]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add New Construction Site...</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Site Profile ↗ Glass Pill */}
          <button
            type="button"
            data-testid="global-site-profile-btn"
            onClick={onOpenSiteProfile}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all active:scale-[0.98] whitespace-nowrap ${
              activeModule === 'site_profile'
                ? 'bg-[#121614] text-white dark:bg-white dark:text-[#050706]'
                : 'border border-black/[0.09] bg-black/[0.035] text-[#121614] hover:bg-black/[0.07] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F3F5F4] dark:hover:bg-white/[0.12]'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Site Profile</span>
            <ArrowUpRight className="h-3.5 w-3.5 opacity-75" />
          </button>

          {/* + New Site Crisp Action Pill */}
          <button
            type="button"
            data-testid="global-add-site-btn"
            onClick={onOpenAddSite}
            className="inline-flex h-8.5 items-center gap-1 rounded-full bg-[#121614] px-3.5 text-xs font-medium text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Site</span>
          </button>
        </div>

        {/* Right Side: Live Telemetry Pills (WO No. w/ Copy + Bills Count + Scope Toggle) */}
        <div className="flex flex-wrap items-center gap-2">
          {supportsOverviewScope && (
            <button
              type="button"
              data-testid="global-scope-toggle"
              onClick={() => setViewAllSitesOverview(!viewAllSitesOverview)}
              title="Toggle between viewing only the Active Site or All Sites across overview tables"
              className={`inline-flex h-7.5 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-all whitespace-nowrap ${
                viewAllSitesOverview
                  ? 'ron-pill-emerald'
                  : 'ron-pill-neutral hover:border-black/[0.20] dark:hover:border-white/[0.24]'
              }`}
            >
              <Globe className="h-3 w-3" />
              <span>
                {viewAllSitesOverview ? 'Scope: All Sites' : `Scope: ${activeSite.code}`}
              </span>
            </button>
          )}

          {/* WO No. Telemetry Pill with 1-click Copy */}
          <div
            data-testid="global-site-wo-pill"
            className="ron-pill-neutral inline-flex h-7.5 items-center gap-1.5 font-mono text-[11px] tabular-nums"
          >
            <span className="max-w-[140px] truncate">
              WO <strong className="font-medium text-[#121614] dark:text-[#F3F5F4]">{activeSite.workOrderNo || '—'}</strong>
            </span>
            {activeSite.workOrderNo && (
              <button
                type="button"
                onClick={handleCopyWo}
                aria-label="Copy Work Order number"
                title={copiedWo ? 'Copied' : 'Copy Work Order number'}
                className="inline-flex items-center gap-1 rounded-full p-0.5 text-[#5F6964] transition-colors hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-white"
              >
                {copiedWo ? (
                  <>
                    <Check className="h-3 w-3 text-[#0F6B48] dark:text-[#34D399]" />
                    <span className="font-sans text-[10px] font-medium text-[#0F6B48] dark:text-[#6EE7B7]">
                      Copied
                    </span>
                  </>
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          {/* Bills Count Telemetry Pill */}
          <div
            data-testid="global-site-meta-badge"
            className="ron-pill-neutral inline-flex h-7.5 items-center gap-1.5 font-mono text-[11px] tabular-nums"
          >
            <FileText className="h-3 w-3 opacity-75" />
            <span>
              <strong className="font-medium text-[#121614] dark:text-[#F3F5F4]">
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
