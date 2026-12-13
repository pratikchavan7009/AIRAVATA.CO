import React, { useEffect, useState } from 'react';
import lockscreenTowerImg from '../../assets/images/lockscreen_concrete_tower_1797104179347.jpg';
import billingSiteImg from '../../assets/images/hero_billing_blueprint_site_1797104178755.jpg';
import workforceSteelImg from '../../assets/images/hero_workforce_structure_1797104177889.jpg';

export type SitePhotoVariant = 'lockscreen' | 'billing' | 'workforce' | 'payments';

interface Props {
  variant: SitePhotoVariant;
  customPhotoUrl?: string | null;
  className?: string;
}

const DEFAULT_VARIANT_IMG: Record<SitePhotoVariant, string> = {
  lockscreen: lockscreenTowerImg,
  billing: billingSiteImg,
  workforce: workforceSteelImg,
  payments: lockscreenTowerImg,
};

const OBJECT_POSITION: Record<SitePhotoVariant, string> = {
  lockscreen: 'object-center',
  billing: 'object-[center_42%]',
  workforce: 'object-[center_35%]',
  payments: 'object-[center_62%]',
};

/**
 * Monochrome architectural construction backdrop with built-in inline SVG
 * blueprint grid fallback so it stays crisp and 100% offline-safe.
 */
export const SitePhotoBackdrop: React.FC<Props> = ({
  variant,
  customPhotoUrl,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src = customPhotoUrl || DEFAULT_VARIANT_IMG[variant];

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const isLockscreen = variant === 'lockscreen';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    >
      {/* Inline SVG architectural blueprint grid fallback & subtle texture */}
      <svg
        className={`absolute inset-0 h-full w-full ${
          isLockscreen
            ? 'opacity-[0.07] dark:opacity-[0.08]'
            : 'opacity-[0.06] dark:opacity-[0.07]'
        }`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={`arch-grid-${variant}`}
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.75"
            />
            <path
              d="M 24 0 L 24 48 M 0 24 L 48 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.35"
              strokeDasharray="2 4"
            />
          </pattern>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill={`url(#arch-grid-${variant})`}
          className="text-neutral-900 dark:text-white"
        />
      </svg>

      {/* Local generated or user-uploaded monochrome architectural photography */}
      {!imgFailed && (
        <img
          src={src}
          alt=""
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover grayscale contrast-[1.08] transition-opacity duration-500 ${
            OBJECT_POSITION[variant]
          } ${
            isLockscreen
              ? 'scale-[1.03] opacity-25 blur-[1.5px] dark:opacity-45'
              : 'opacity-[0.12] dark:opacity-[0.22]'
          }`}
        />
      )}

      {/* Apple editorial gradient vignette for effortless foreground legibility */}
      {isLockscreen ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#F5F5F7]/75 via-[#F5F5F7]/55 to-[#F5F5F7]/90 dark:from-black/75 dark:via-black/55 dark:to-black/92" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(245,245,247,0.85)_78%)] dark:bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.86)_75%)]" />
        </>
      ) : (
        <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/80 to-white/65 dark:from-[#0E0E10]/95 dark:via-[#121214]/82 dark:to-[#121214]/60" />
      )}
    </div>
  );
};
