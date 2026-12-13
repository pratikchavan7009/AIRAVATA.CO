import React from 'react';
import { SitePhotoBackdrop, type SitePhotoVariant } from './SitePhotoBackdrop.tsx';

export interface HeroKpiItem {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'green' | 'amber' | 'red';
}

interface Props {
  variant: Exclude<SitePhotoVariant, 'lockscreen'>;
  eyebrow: string;
  title: string;
  subtitle: string;
  kpis?: HeroKpiItem[];
  customPhotoUrl?: string | null;
  rightSlot?: React.ReactNode;
}

const TONE_CLASS: Record<NonNullable<HeroKpiItem['tone']>, string> = {
  default: 'text-[#1D1D1F] dark:text-[#F5F5F7]',
  green: 'text-[#15803D] dark:text-[#30D158]',
  amber: 'text-[#B45309] dark:text-[#FF9F0A]',
  red: 'text-[#DC2626] dark:text-[#FF453A]',
};

/**
 * Compact Apple-inspired monochrome hero banner strip (~115px) for top of each workspace.
 */
export const ModuleHeroBanner: React.FC<Props> = ({
  variant,
  eyebrow,
  title,
  subtitle,
  kpis = [],
  customPhotoUrl,
  rightSlot,
}) => {
  return (
    <section className="apple-fade-up relative z-20 rounded-3xl border border-black/[0.06] bg-white/90 px-6 py-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <SitePhotoBackdrop
        variant={variant}
        customPhotoUrl={customPhotoUrl}
        className="rounded-3xl"
      />

      <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
            {eyebrow}
          </div>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] sm:text-2xl">
            {title}
          </h2>
          <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#86868B] sm:text-[13px]">
            {subtitle}
          </p>
        </div>

        {(kpis.length > 0 || rightSlot) && (
          <div className="flex flex-wrap items-center gap-2.5">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-black/[0.06] bg-white/80 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.09] dark:bg-black/55"
              >
                <div className="text-[10px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  {kpi.label}
                </div>
                <div
                  className={`mt-0.5 text-base font-semibold tracking-tight tabular-nums sm:text-lg ${
                    TONE_CLASS[kpi.tone ?? 'default']
                  }`}
                >
                  {kpi.value}
                </div>
                {kpi.sub && (
                  <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B] tabular-nums">
                    {kpi.sub}
                  </div>
                )}
              </div>
            ))}
            {rightSlot}
          </div>
        )}
      </div>
    </section>
  );
};
