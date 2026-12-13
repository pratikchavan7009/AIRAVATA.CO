import React from 'react';
import type { BbsShapeDef, BbsVarKey } from '../types/bbs.ts';
import { sanitizeCustomSvg } from '../data/bbsShapes.ts';

interface Props {
  shape: BbsShapeDef;
  dims?: Partial<Record<BbsVarKey, number | null>>;
  dia?: number;
  width?: number;
  height?: number;
  printMode?: boolean;
  className?: string;
}

function fmtDim(
  key: BbsVarKey,
  dims?: Partial<Record<BbsVarKey, number | null>>,
  shape?: BbsShapeDef,
  dia?: number
): string {
  const val = dims?.[key];
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return `${val}`;
  }
  if (
    key === 'H' &&
    shape?.defaultHookMultiplier &&
    typeof dia === 'number' &&
    dia > 0
  ) {
    return `${shape.defaultHookMultiplier * dia}`;
  }
  return key;
}

export const ShapeSchematicSvg: React.FC<Props> = ({
  shape,
  dims,
  dia,
  width = 96,
  height = 44,
  printMode = false,
  className = '',
}) => {
  if (shape.svgTemplate === 'custom' && shape.customSvg) {
    const safeMarkup = sanitizeCustomSvg(shape.customSvg);
    if (safeMarkup) {
      return (
        <div
          style={{ width, height }}
          className={`inline-flex items-center justify-center overflow-hidden [&_svg]:max-h-full [&_svg]:max-w-full ${className}`}
          dangerouslySetInnerHTML={{ __html: safeMarkup }}
        />
      );
    }
  }

  const strokeClass = printMode
    ? 'stroke-black'
    : 'stroke-blue-700 dark:stroke-blue-400';
  const textClass = printMode
    ? 'fill-black'
    : 'fill-slate-800 dark:fill-[#F8FAFC]';
  const mutedClass = printMode
    ? 'stroke-neutral-500'
    : 'stroke-slate-400 dark:stroke-[#64748B]';

  const A = fmtDim('A', dims, shape, dia);
  const B = fmtDim('B', dims, shape, dia);
  const C = fmtDim('C', dims, shape, dia);
  const D = fmtDim('D', dims, shape, dia);
  const H = fmtDim('H', dims, shape, dia);
  const N = fmtDim('N', dims, shape, dia);

  return (
    <svg
      viewBox="0 0 140 66"
      width={width}
      height={height}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-label={`Shape ${shape.shapeNo}: ${shape.name}`}
    >
      {shape.svgTemplate === 'stirrup' && (
        <g>
          {/* Closed Rectangular Stirrup with 135-deg hooks */}
          <rect
            x="24"
            y="14"
            width="86"
            height="36"
            rx="4"
            className={strokeClass}
            strokeWidth="2.6"
          />
          {/* 135 deg hooks at top-right corner */}
          <path
            d="M 106 16 L 96 26 M 108 18 L 99 28"
            className={strokeClass}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <text
            x="67"
            y="10"
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {A}
          </text>
          <text
            x="16"
            y="35"
            textAnchor="end"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {B}
          </text>
          <text
            x="116"
            y="24"
            textAnchor="start"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            H:{H}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'l_bar' && (
        <g>
          <path
            d="M 24 14 L 24 46 Q 24 50 28 50 L 118 50"
            className={strokeClass}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <text
            x="17"
            y="34"
            textAnchor="end"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {B}
          </text>
          <text
            x="74"
            y="62"
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {A}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'straight' && (
        <g>
          <line
            x1="14"
            y1="36"
            x2="126"
            y2="36"
            className={strokeClass}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line
            x1="14"
            y1="31"
            x2="14"
            y2="41"
            className={mutedClass}
            strokeWidth="1.2"
          />
          <line
            x1="126"
            y1="31"
            x2="126"
            y2="41"
            className={mutedClass}
            strokeWidth="1.2"
          />
          <text
            x="70"
            y="26"
            textAnchor="middle"
            fontSize="11"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {A}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'u_bar' && (
        <g>
          <path
            d="M 26 16 L 26 44 Q 26 48 30 48 L 110 48 Q 114 48 114 44 L 114 16"
            className={strokeClass}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <text
            x="19"
            y="34"
            textAnchor="end"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {A}
          </text>
          <text
            x="70"
            y="61"
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {B}
          </text>
          <text
            x="121"
            y="34"
            textAnchor="start"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            {C}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'cranked' && (
        <g>
          <path
            d="M 10 46 L 34 46 L 46 22 L 94 22 L 106 46 L 130 46"
            className={strokeClass}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crank height guide */}
          <line
            x1="46"
            y1="22"
            x2="46"
            y2="46"
            className={mutedClass}
            strokeWidth="1"
            strokeDasharray="2 2"
          />
          <text
            x="70"
            y="14"
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            A:{A} · N:{N}
          </text>
          <text
            x="70"
            y="39"
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            H:{H}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'ring' && (
        <g>
          <circle
            cx="64"
            cy="34"
            r="21"
            className={strokeClass}
            strokeWidth="2.6"
          />
          <line
            x1="43"
            y1="34"
            x2="85"
            y2="34"
            className={mutedClass}
            strokeWidth="1"
            strokeDasharray="2 2"
          />
          {/* Hook lines */}
          <path
            d="M 79 19 L 87 12 M 82 22 L 90 16"
            className={strokeClass}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <text
            x="64"
            y="31"
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            Ø{D}
          </text>
          <text
            x="92"
            y="20"
            textAnchor="start"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            H:{H}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'chair' && (
        <g>
          <path
            d="M 14 48 L 36 48 L 36 20 L 104 20 L 104 48 L 126 48"
            className={strokeClass}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text
            x="70"
            y="14"
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            A:{A}
          </text>
          <text
            x="42"
            y="37"
            textAnchor="start"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            B:{B}
          </text>
          <text
            x="25"
            y="60"
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            C:{C}
          </text>
          <text
            x="115"
            y="60"
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            C:{C}
          </text>
        </g>
      )}

      {shape.svgTemplate === 'custom' && !shape.customSvg && (
        <g>
          <path
            d="M 20 44 L 46 20 L 94 20 L 120 44"
            className={strokeClass}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text
            x="70"
            y="14"
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            className={textClass}
          >
            S{shape.shapeNo} ({A})
          </text>
        </g>
      )}
    </svg>
  );
};
