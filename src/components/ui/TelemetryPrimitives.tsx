import React, { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Check,
  Copy,
  FileSpreadsheet,
  Receipt,
  Users,
} from 'lucide-react';
import type { AppModule } from '../../types/workers.ts';

export type TelemetryTone = 'emerald' | 'amber' | 'crimson' | 'neutral';

export interface TelemetryRow {
  label: string;
  value: React.ReactNode;
  tone?: TelemetryTone;
  mono?: boolean;
}

export interface TelemetryStatusPillConfig {
  label: string;
  tone?: TelemetryTone;
}

export interface TelemetryFooterPillConfig {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
}

export interface TelemetryCardProps {
  title?: React.ReactNode;
  subtitleId?: string;
  statusPill?: React.ReactNode | TelemetryStatusPillConfig;
  onOpen?: () => void;
  openAriaLabel?: string;
  rows?: TelemetryRow[];
  visualSlot?: React.ReactNode;
  footerPill?: React.ReactNode | TelemetryFooterPillConfig;
  className?: string;
  children?: React.ReactNode;
  'data-testid'?: string;
}

const PILL_CLASS_MAP: Record<TelemetryTone, string> = {
  emerald: 'ron-pill-emerald',
  amber: 'ron-pill-amber',
  crimson: 'ron-pill-crimson',
  neutral: 'ron-pill-neutral',
};

const VALUE_TONE_CLASS: Record<TelemetryTone, string> = {
  emerald: 'text-[#0F6B48] dark:text-[#6EE7B7]',
  amber: 'text-[#9A4A0A] dark:text-[#FCD34D]',
  crimson: 'text-[#B42324] dark:text-[#FDA4AF]',
  neutral: 'text-[#121614] dark:text-[#F3F5F4]',
};

function isPillConfig(
  value: React.ReactNode | TelemetryStatusPillConfig
): value is TelemetryStatusPillConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    !React.isValidElement(value) &&
    'label' in value
  );
}

function isFooterPillConfig(
  value: React.ReactNode | TelemetryFooterPillConfig
): value is TelemetryFooterPillConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    !React.isValidElement(value) &&
    'label' in value &&
    'onClick' in value
  );
}

/**
 * 1. TelemetryCard
 * Signature RonDesignLab smoky-glass container with specular rim border,
 * optional monospace copyable ID, translucent status pill, top-right ↗ action,
 * hairline key-value telemetry rows, embedded CAD wireframe slot, and bottom-right glass pill.
 */
export const TelemetryCard: React.FC<TelemetryCardProps> = ({
  title,
  subtitleId,
  statusPill,
  onOpen,
  openAriaLabel = 'Open detail view',
  rows,
  visualSlot,
  footerPill,
  className = '',
  children,
  'data-testid': dataTestId,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyId = async () => {
    if (!subtitleId) return;
    try {
      await navigator.clipboard.writeText(subtitleId);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = subtitleId;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {
        // Ignore clipboard denial
      }
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const hasHeader = Boolean(title || subtitleId || statusPill || onOpen);

  return (
    <section
      data-testid={dataTestId}
      className={`ron-glass-card relative flex flex-col p-6 text-[#121614] dark:text-[#F3F5F4] ${className}`}
    >
      {hasHeader && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {title && (
              <h2 className="ron-heading text-[21px] leading-snug font-light tracking-[-0.02em] text-[#121614] dark:text-[#F3F5F4]">
                {title}
              </h2>
            )}
            {subtitleId && (
              <div className="mt-1 inline-flex items-center gap-1.5">
                <span className="font-mono text-[11.5px] tracking-[0.04em] text-[#5F6964] tabular-nums dark:text-[#8B9490]">
                  {subtitleId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyId}
                  aria-label={`Copy ${subtitleId}`}
                  title={copied ? 'Copied' : `Copy ${subtitleId}`}
                  className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[10.5px] text-[#5F6964] transition-colors hover:bg-black/[0.06] hover:text-[#121614] dark:text-[#8B9490] dark:hover:bg-white/[0.10] dark:hover:text-white"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#0F6B48] dark:text-[#34D399]" />
                      <span className="font-medium text-[#0F6B48] dark:text-[#6EE7B7]">
                        Copied
                      </span>
                    </>
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {statusPill &&
              (isPillConfig(statusPill) ? (
                <span className={PILL_CLASS_MAP[statusPill.tone ?? 'neutral']}>
                  {statusPill.label}
                </span>
              ) : (
                statusPill
              ))}

            {onOpen && (
              <button
                type="button"
                onClick={onOpen}
                aria-label={openAriaLabel}
                title={openAriaLabel}
                className="ron-icon-btn h-9 w-9 shrink-0"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {rows && rows.length > 0 && (
        <div className={hasHeader ? 'mt-4' : ''}>
          {rows.map((row) => (
            <div key={row.label} className="ron-kv-row">
              <span className="ron-kv-label">{row.label}</span>
              <span
                className={`ron-kv-value ${row.mono ? 'font-mono text-[13px]' : ''} ${
                  row.tone ? VALUE_TONE_CLASS[row.tone] : ''
                }`}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {children && <div className={hasHeader || (rows && rows.length > 0) ? 'mt-4' : ''}>{children}</div>}

      {visualSlot && (
        <div className="relative mt-5 overflow-hidden rounded-[20px] border border-black/[0.06] bg-black/[0.025] p-3 dark:border-white/[0.07] dark:bg-black/30">
          {visualSlot}
          {footerPill && (
            <div className="mt-2 flex justify-end sm:absolute sm:bottom-3 sm:right-3 sm:mt-0">
              {isFooterPillConfig(footerPill) ? (
                <button
                  type="button"
                  onClick={footerPill.onClick}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-white/88 px-3.5 py-1.5 text-[11.5px] font-medium text-[#121614] shadow-sm backdrop-blur-xl transition-all hover:bg-white active:scale-[0.97] dark:border-white/[0.16] dark:bg-[#131715]/85 dark:text-[#F3F5F4] dark:hover:bg-[#1E2522]"
                >
                  {footerPill.icon}
                  <span>{footerPill.label}</span>
                </button>
              ) : (
                footerPill
              )}
            </div>
          )}
        </div>
      )}

      {!visualSlot && footerPill && (
        <div className="mt-5 flex justify-end">
          {isFooterPillConfig(footerPill) ? (
            <button
              type="button"
              onClick={footerPill.onClick}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.04] px-3.5 py-1.5 text-[11.5px] font-medium text-[#121614] backdrop-blur-xl transition-all hover:bg-black/[0.08] active:scale-[0.97] dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-[#F3F5F4] dark:hover:bg-white/[0.15]"
            >
              {footerPill.icon}
              <span>{footerPill.label}</span>
            </button>
          ) : (
            footerPill
          )}
        </div>
      )}
    </section>
  );
};

export interface TelemetryStatusDotProps {
  label: string;
  tone?: TelemetryTone;
  variant?: 'signal' | 'dot';
  className?: string;
}

const DOT_COLOR_MAP: Record<TelemetryTone, string> = {
  emerald: 'text-[#0F6B48] dark:text-[#34D399]',
  amber: 'text-[#9A4A0A] dark:text-[#FBBF24]',
  crimson: 'text-[#B42324] dark:text-[#FB7185]',
  neutral: 'text-[#5F6964] dark:text-[#8B9490]',
};

/**
 * 2. TelemetryStatusDot
 * Minimal hardware-style live indicator (e.g. ((•)) LOCAL VAULT READY / ● SYNCED).
 */
export const TelemetryStatusDot: React.FC<TelemetryStatusDotProps> = ({
  label,
  tone = 'emerald',
  variant = 'signal',
  className = '',
}) => {
  const toneClass = DOT_COLOR_MAP[tone];

  return (
    <span
      className={`inline-flex items-center gap-2 font-mono text-[10.5px] font-medium tracking-[0.09em] uppercase text-[#5F6964] dark:text-[#8B9490] whitespace-nowrap ${className}`}
    >
      {variant === 'signal' ? (
        <svg
          viewBox="0 0 22 14"
          className={`h-3.5 w-5 shrink-0 ${toneClass}`}
          fill="none"
          aria-hidden="true"
        >
          <circle cx="11" cy="7" r="2.2" fill="currentColor" />
          <path
            d="M 7.2 4.2 A 4.2 4.2 0 0 0 7.2 9.8"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.82"
          />
          <path
            d="M 14.8 4.2 A 4.2 4.2 0 0 1 14.8 9.8"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.82"
          />
          <path
            d="M 4.4 2.3 A 7.2 7.2 0 0 0 4.4 11.7"
            stroke="currentColor"
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity="0.45"
          />
          <path
            d="M 17.6 2.3 A 7.2 7.2 0 0 1 17.6 11.7"
            stroke="currentColor"
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity="0.45"
          />
        </svg>
      ) : (
        <span
          aria-hidden="true"
          className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-current ${toneClass}`}
        />
      )}
      <span>{label}</span>
    </span>
  );
};

export interface FloatingGlassDockProps {
  activeModule: AppModule;
  onSelectModule: (module: AppModule) => void;
  className?: string;
}

const DOCK_ITEMS: Array<{
  id: AppModule;
  label: string;
  shortLabel: string;
  icon: typeof FileSpreadsheet;
}> = [
  {
    id: 'billing',
    label: 'RA Billing & BBS',
    shortLabel: 'RA Billing',
    icon: FileSpreadsheet,
  },
  {
    id: 'workers',
    label: 'Workers & Daily Attendance',
    shortLabel: 'Attendance',
    icon: Users,
  },
  {
    id: 'payroll_dashboard',
    label: 'Payment Dashboard',
    shortLabel: 'Payroll',
    icon: BarChart3,
  },
  {
    id: 'site_expenses',
    label: 'Site Expenses',
    shortLabel: 'Expenses',
    icon: Receipt,
  },
  {
    id: 'site_profile',
    label: 'Site Profile & Vault',
    shortLabel: 'Site Profile',
    icon: Building2,
  },
];

/**
 * 3. FloatingGlassDock
 * Sleek bottom-center floating frosted-glass capsule for 1-tap module switching.
 * Active item transforms into a crisp solid white pill/circle with dark icon + glowing emerald dot.
 */
export const FloatingGlassDock: React.FC<FloatingGlassDockProps> = ({
  activeModule,
  onSelectModule,
  className = '',
}) => {
  return (
    <nav
      aria-label="Primary modules dock"
      data-testid="floating-glass-dock"
      className={`no-print fixed bottom-[max(14px,env(safe-area-inset-bottom,0px))] left-1/2 z-40 max-w-[95vw] -translate-x-1/2 ${className}`}
    >
      <div className="flex items-center gap-1 rounded-full border border-black/[0.10] bg-white/86 px-2 pt-1.5 pb-2 shadow-[0_14px_38px_rgba(15,23,20,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#131715]/86 dark:shadow-[0_16px_40px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]">
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeModule === item.id;
          return (
            <div key={item.id} className="relative flex flex-col items-center">
              <button
                type="button"
                data-testid={`dock-btn-${item.id}`}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
                onClick={() => onSelectModule(item.id)}
                className={`inline-flex h-9.5 items-center justify-center gap-2 rounded-full px-3 text-xs font-medium transition-all duration-200 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121614] dark:focus-visible:ring-white whitespace-nowrap shrink-0 sm:px-3.5 ${
                  isActive
                    ? 'bg-[#121614] text-white shadow-[0_6px_18px_rgba(18,22,20,0.22)] dark:bg-white dark:text-[#050706] dark:shadow-[0_6px_20px_rgba(255,255,255,0.18)]'
                    : 'text-[#5F6964] hover:bg-black/[0.06] hover:text-[#121614] dark:text-[#98A29D] dark:hover:bg-white/[0.10] dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{item.shortLabel}</span>
              </button>
              <span
                aria-hidden="true"
                className={`pointer-events-none mt-1 h-1 w-1 rounded-full transition-opacity duration-200 ${
                  isActive
                    ? 'bg-[#17805A] opacity-100 shadow-[0_0_6px_rgba(23,128,90,0.75)] dark:bg-[#34D399] dark:shadow-[0_0_8px_#34D399]'
                    : 'opacity-0'
                }`}
              />
            </div>
          );
        })}
      </div>
    </nav>
  );
};
