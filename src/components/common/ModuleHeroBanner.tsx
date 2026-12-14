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
  default: 'text-[#121614] dark:text-[#F3F5F4]',
  green: 'text-[#0F6B48] dark:text-[#6EE7B7]',
  amber: 'text-[#9A4A0A] dark:text-[#FCD34D]',
  red: 'text-[#B42324] dark:text-[#FDA4AF]',
};

/**
 * Compact Architectural Telemetry & Smoky Glass hero banner strip for top of each workspace.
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
    <section className="apple-fade-up ron-glass-card relative z-20 overflow-hidden px-6 py-5">
      <SitePhotoBackdrop
        variant={variant}
        customPhotoUrl={customPhotoUrl}
        className="rounded-[28px] opacity-80"
      />

      <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="font-mono text-[10.5px] font-medium tracking-[0.08em] uppercase text-[#5F6964] dark:text-[#8B9490]">
            {eyebrow}
          </div>
          <h2 className="ron-heading mt-1 text-[22px] font-light tracking-[-0.02em] text-[#121614] dark:text-[#F3F5F4] sm:text-[26px]">
            {title}
          </h2>
          <p className="mt-0.5 truncate text-xs font-light text-[#5F6964] dark:text-[#8B9490] sm:text-[13px]">
            {subtitle}
          </p>
        </div>

        {(kpis.length > 0 || rightSlot) && (
          <div className="flex flex-wrap items-center gap-2.5">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-[20px] border border-black/[0.08] bg-white/75 px-4 py-2.5 backdrop-blur-xl dark:border-white/[0.12] dark:bg-black/45"
              >
                <div className="font-mono text-[10px] font-medium tracking-[0.07em] uppercase text-[#5F6964] dark:text-[#8B9490]">
                  {kpi.label}
                </div>
                <div
                  className={`mt-0.5 text-base font-normal tracking-tight tabular-nums sm:text-lg ${
                    TONE_CLASS[kpi.tone ?? 'default']
                  }`}
                >
                  {kpi.value}
                </div>
                {kpi.sub && (
                  <div className="text-[10.5px] font-light text-[#5F6964] tabular-nums dark:text-[#8B9490]">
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
