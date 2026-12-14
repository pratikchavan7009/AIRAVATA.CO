import React, { useId } from 'react';
import {
  computeTowerFloorStates,
  computeWorkforceNodeStates,
  type FloorZoneStatus,
  type WorkforceNodeStatus,
} from './wireframeMath.ts';

export interface TowerElevationWireframeProps {
  certifiedPercent?: number;
  pendingPercent?: number;
  alertFlag?: boolean;
  className?: string;
  ambient?: boolean;
}

const FLOOR_FILL_STYLES: Record<FloorZoneStatus, { fill: string; stroke: string }> = {
  certified: {
    fill: 'rgba(52, 211, 153, 0.14)',
    stroke: 'rgba(52, 211, 153, 0.55)',
  },
  pending: {
    fill: 'rgba(251, 191, 36, 0.13)',
    stroke: 'rgba(251, 191, 36, 0.50)',
  },
  alert: {
    fill: 'rgba(251, 113, 133, 0.16)',
    stroke: 'rgba(251, 113, 133, 0.62)',
  },
  idle: {
    fill: 'rgba(255, 255, 255, 0.02)',
    stroke: 'currentColor',
  },
};

/**
 * 1. TowerElevationWireframe
 * Isometric / architectural elevation schematic of a multi-story concrete tower
 * over a subtle perspective coordinate floor grid with dynamic structural zone illumination.
 */
export const TowerElevationWireframe: React.FC<TowerElevationWireframeProps> = ({
  certifiedPercent = 62,
  pendingPercent = 22,
  alertFlag = false,
  className = '',
  ambient = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const totalFloors = 6;
  const floorStates = computeTowerFloorStates(
    totalFloors,
    certifiedPercent,
    pendingPercent,
    alertFlag
  );

  // Base Y of ground floor slab is 214, each story rises 24px
  const floorHeight = 24;
  const baseY = 214;

  return (
    <svg
      viewBox="0 0 420 268"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`h-auto w-full select-none text-[#121614] dark:text-[#E6ECE9] ${className}`}
    >
      <defs>
        <linearGradient id={`gridFade-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.02" />
          <stop offset="55%" stopColor="currentColor" stopOpacity="0.16" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id={`scanGrad-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0" />
          <stop offset="50%" stopColor="#34D399" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`towerClip-${uid}`}>
          <rect x="122" y="54" width="176" height="164" />
        </clipPath>
      </defs>

      {/* Perspective Ground Plane Grid */}
      <g opacity={ambient ? 0.5 : 0.72}>
        {/* Horizontal receding plane lines */}
        <line x1="24" y1="214" x2="396" y2="214" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.8" />
        <line x1="42" y1="226" x2="378" y2="226" stroke="currentColor" strokeOpacity="0.15" strokeWidth="0.7" />
        <line x1="60" y1="238" x2="360" y2="238" stroke="currentColor" strokeOpacity="0.11" strokeWidth="0.7" />
        <line x1="78" y1="250" x2="342" y2="250" stroke="currentColor" strokeOpacity="0.07" strokeWidth="0.6" />

        {/* Converging perspective rays */}
        {[-3, -2, -1, 0, 1, 2, 3].map((step) => {
          const topX = 210 + step * 34;
          const bottomX = 210 + step * 58;
          return (
            <line
              key={step}
              x1={topX}
              y1="202"
              x2={bottomX}
              y2="258"
              stroke={`url(#gridFade-${uid})`}
              strokeWidth="0.75"
            />
          );
        })}

        {/* Footing datum axis */}
        <line
          x1="92"
          y1="214"
          x2="328"
          y2="214"
          stroke="currentColor"
          strokeOpacity="0.34"
          strokeDasharray="3 4"
          strokeWidth="0.8"
        />
      </g>

      {/* Subtle Tower Crane Mast & Jib Silhouette (Right) */}
      <g opacity={ambient ? 0.32 : 0.45}>
        <line x1="322" y1="214" x2="322" y2="38" stroke="currentColor" strokeWidth="0.9" />
        <line x1="330" y1="214" x2="330" y2="44" stroke="currentColor" strokeWidth="0.7" />
        {[60, 86, 112, 138, 164, 190].map((y) => (
          <path
            key={y}
            d={`M322 ${y} L330 ${y + 13} L322 ${y + 26}`}
            stroke="currentColor"
            strokeWidth="0.55"
            opacity="0.7"
          />
        ))}
        {/* Crane boom */}
        <line x1="208" y1="42" x2="362" y2="42" stroke="currentColor" strokeWidth="0.95" />
        <line x1="208" y1="42" x2="322" y2="26" stroke="currentColor" strokeWidth="0.65" />
        <line x1="362" y1="42" x2="322" y2="26" stroke="currentColor" strokeWidth="0.65" />
        {/* Hook line */}
        <line
          x1="242"
          y1="42"
          x2="242"
          y2="76"
          stroke="currentColor"
          strokeDasharray="2 3"
          strokeWidth="0.7"
        />
      </g>

      {/* Structural Tower Elevation — 6 Slabs with Isometric Side Return */}
      <g>
        {/* Background vertical lift-core shaft */}
        <rect
          x="182"
          y="58"
          width="56"
          height="156"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeDasharray="2 3"
          strokeWidth="0.75"
        />

        {floorStates.map((status, index) => {
          const yBottom = baseY - index * floorHeight;
          const yTop = yBottom - floorHeight;
          const style = FLOOR_FILL_STYLES[status];
          const isIdle = status === 'idle';

          return (
            <g key={index}>
              {/* Front Structural Bay Fill */}
              <polygon
                points={`132,${yTop} 248,${yTop} 248,${yBottom} 132,${yBottom}`}
                fill={style.fill}
                stroke={isIdle ? 'currentColor' : style.stroke}
                strokeOpacity={isIdle ? 0.24 : 0.72}
                strokeWidth={isIdle ? 0.8 : 1.0}
              />
              {/* Isometric Right Side Return Wing */}
              <polygon
                points={`248,${yTop} 288,${yTop - 10} 288,${yBottom - 10} 248,${yBottom}`}
                fill={style.fill}
                fillOpacity={isIdle ? 0.5 : 0.75}
                stroke={isIdle ? 'currentColor' : style.stroke}
                strokeOpacity={isIdle ? 0.18 : 0.5}
                strokeWidth="0.75"
              />
              {/* Interior Column Grid Lines */}
              <line
                x1="170"
                y1={yTop}
                x2="170"
                y2={yBottom}
                stroke="currentColor"
                strokeOpacity="0.18"
                strokeWidth="0.65"
              />
              <line
                x1="210"
                y1={yTop}
                x2="210"
                y2={yBottom}
                stroke="currentColor"
                strokeOpacity="0.18"
                strokeWidth="0.65"
              />
              {/* Side structural mullions */}
              <line
                x1="268"
                y1={yTop - 5}
                x2="268"
                y2={yBottom - 5}
                stroke="currentColor"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
            </g>
          );
        })}

        {/* Roof Parapet & Staircase Headroom */}
        <polygon
          points="132,70 172,60 288,60 248,70"
          fill="currentColor"
          fillOpacity="0.03"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="0.85"
        />
        <rect
          x="184"
          y="53"
          width="48"
          height="13"
          stroke="currentColor"
          strokeOpacity="0.34"
          strokeWidth="0.8"
        />

        {/* Animated subtle telemetry scan line clipped to tower */}
        {!ambient && (
          <g clipPath={`url(#towerClip-${uid})`}>
            <rect
              x="128"
              y="72"
              width="164"
              height="2"
              fill={`url(#scanGrad-${uid})`}
              className="ron-scan-sweep"
            />
          </g>
        )}
      </g>

      {/* Left Elevation Benchmark Ticks */}
      <g
        fill="currentColor"
        opacity={ambient ? 0.34 : 0.56}
        fontFamily="var(--font-mono)"
        fontSize="8.5"
      >
        <line x1="94" y1="70" x2="94" y2="214" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.7" />
        {[
          { y: 70, label: '+24.0m' },
          { y: 118, label: '+16.0m' },
          { y: 166, label: '+08.0m' },
          { y: 214, label: '±0.00' },
        ].map((mark) => (
          <g key={mark.label}>
            <line x1="89" y1={mark.y} x2="99" y2={mark.y} stroke="currentColor" strokeOpacity="0.35" strokeWidth="0.8" />
            <text x="84" y={mark.y + 3} textAnchor="end">
              {mark.label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
};

export interface RebarBbsWireframeProps {
  className?: string;
}

/**
 * 2. RebarBbsWireframe
 * Precision isometric footing/beam reinforcement cage schematic over a
 * blueprint coordinate grid for RA Billing & BBS telemetry cards.
 */
export const RebarBbsWireframe: React.FC<RebarBbsWireframeProps> = ({
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');

  return (
    <svg
      viewBox="0 0 400 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`h-auto w-full select-none text-[#121614] dark:text-[#E6ECE9] ${className}`}
    >
      <defs>
        <pattern
          id={`bbsGrid-${uid}`}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 24 0 L 0 0 0 24"
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeWidth="0.6"
          />
        </pattern>
      </defs>

      {/* Blueprint Coordinate Grid */}
      <rect width="400" height="210" fill={`url(#bbsGrid-${uid})`} />

      {/* Outer Isometric Concrete Beam Envelope (Translucent Ghost Box) */}
      <g opacity="0.34">
        <polygon
          points="56,118 286,58 344,82 114,142"
          fill="currentColor"
          fillOpacity="0.03"
          stroke="currentColor"
          strokeDasharray="3 3"
          strokeWidth="0.85"
        />
        <polygon
          points="56,118 114,142 114,182 56,158"
          stroke="currentColor"
          strokeDasharray="3 3"
          strokeWidth="0.8"
        />
        <polygon
          points="114,142 344,82 344,122 114,182"
          fill="currentColor"
          fillOpacity="0.02"
          stroke="currentColor"
          strokeDasharray="3 3"
          strokeWidth="0.8"
        />
      </g>

      {/* Closed Transverse Stirrups (8mm @ 150 c/c) along Isometric Axis */}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const dx = i * 33;
        const dy = -i * 8.6;
        const x1 = 76 + dx;
        const y1 = 122 + dy;
        const x2 = 114 + dx;
        const y2 = 138 + dy;
        const y3 = y2 + 30;
        const y4 = y1 + 30;
        return (
          <g key={i}>
            <path
              d={`M ${x1} ${y1} L ${x2} ${y2} L ${x2} ${y3} L ${x1} ${y4} Z`}
              stroke="#34D399"
              strokeOpacity={i % 2 === 0 ? 0.62 : 0.36}
              strokeWidth="1.05"
              strokeLinejoin="round"
            />
            {/* 135-degree seismic hook detail on alternating stirrups */}
            {i % 2 === 0 && (
              <path
                d={`M ${x2} ${y2} L ${x2 - 6} ${y2 + 5}`}
                stroke="#34D399"
                strokeOpacity="0.72"
                strokeWidth="1.1"
                strokeLinecap="round"
              />
            )}
          </g>
        );
      })}

      {/* 4 Main Longitudinal Fe500D Bars with L-Anchorage Hooks */}
      <g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        {/* Top front bar */}
        <path d="M 66 132 L 74 122 L 298 64 L 306 72" strokeOpacity="0.88" />
        {/* Top back bar */}
        <path d="M 104 148 L 112 138 L 336 80 L 342 88" strokeOpacity="0.65" />
        {/* Bottom front bar */}
        <path d="M 68 144 L 74 152 L 298 94 L 304 86" strokeOpacity="0.82" />
        {/* Bottom back bar */}
        <path d="M 106 160 L 112 168 L 336 110 L 342 102" strokeOpacity="0.92" />
      </g>

      {/* Column Starter Dowel Cage Rising at Left Node */}
      <g opacity="0.7">
        {[86, 98, 110].map((x, idx) => (
          <path
            key={x}
            d={`M ${x} ${138 + idx * 4} L ${x} ${46 + idx * 3} L ${x + 10} ${42 + idx * 3}`}
            stroke="#FBBF24"
            strokeOpacity="0.75"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        ))}
        <rect
          x="82"
          y="74"
          width="32"
          height="10"
          rx="1.5"
          stroke="currentColor"
          strokeOpacity="0.38"
          strokeWidth="0.8"
        />
      </g>

      {/* Technical Dimension Callouts */}
      <g
        fill="currentColor"
        opacity="0.58"
        fontFamily="var(--font-mono)"
        fontSize="8.5"
      >
        <line x1="114" y1="194" x2="344" y2="134" stroke="currentColor" strokeOpacity="0.28" strokeWidth="0.7" />
        <circle cx="114" cy="194" r="2" fill="currentColor" fillOpacity="0.5" />
        <circle cx="344" cy="134" r="2" fill="currentColor" fillOpacity="0.5" />
        <text x="236" y="180" textAnchor="middle">
          L = 4,800 mm · 8Ø @ 150 c/c
        </text>
        <text x="20" y="24" opacity="0.75">
          SEC A-A · Fe500D CAGE
        </text>
      </g>
    </svg>
  );
};

export interface SiteFootprintGridProps {
  status?: 'active' | 'pending' | 'alert';
  label?: string;
  className?: string;
}

const FOOTPRINT_STATUS_COLORS = {
  active: {
    ring: '#34D399',
    glow: 'rgba(52, 211, 153, 0.22)',
  },
  pending: {
    ring: '#FBBF24',
    glow: 'rgba(251, 191, 36, 0.22)',
  },
  alert: {
    ring: '#FB7185',
    glow: 'rgba(251, 113, 133, 0.24)',
  },
};

/**
 * 3. SiteFootprintGrid
 * Architectural top-down site plan & street/plot grid with radial focus rings
 * and a central glowing status marker.
 */
export const SiteFootprintGrid: React.FC<SiteFootprintGridProps> = ({
  status = 'active',
  label,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const palette = FOOTPRINT_STATUS_COLORS[status];

  return (
    <svg
      viewBox="0 0 380 190"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`h-auto w-full select-none text-[#121614] dark:text-[#E6ECE9] ${className}`}
    >
      <defs>
        <radialGradient id={`siteRadar-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={palette.ring} stopOpacity="0.32" />
          <stop offset="60%" stopColor={palette.ring} stopOpacity="0.06" />
          <stop offset="100%" stopColor={palette.ring} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Street / Survey Coordinate Grid */}
      <g stroke="currentColor" strokeOpacity="0.11" strokeWidth="0.7">
        {/* Roads & Survey Axes */}
        <path d="M 0 38 L 380 56" />
        <path d="M 0 46 L 380 64" />
        <path d="M 0 156 L 380 138" />
        <path d="M 78 0 L 58 190" />
        <path d="M 86 0 L 66 190" />
        <path d="M 304 0 L 326 190" />
        <path d="M 190 0 L 190 190" strokeDasharray="3 4" strokeOpacity="0.09" />
        <path d="M 0 95 L 380 95" strokeDasharray="3 4" strokeOpacity="0.09" />
      </g>

      {/* Plot Boundary Setback Polygon */}
      <polygon
        points="108,42 284,48 296,144 96,148"
        fill="currentColor"
        fillOpacity="0.025"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeDasharray="4 4"
        strokeWidth="0.9"
      />

      {/* Building Structural Footprint */}
      <g stroke="currentColor" strokeOpacity="0.38" strokeWidth="0.95">
        <rect x="136" y="66" width="108" height="58" rx="3" fill="currentColor" fillOpacity="0.04" />
        <line x1="172" y1="66" x2="172" y2="124" strokeOpacity="0.22" />
        <line x1="208" y1="66" x2="208" y2="124" strokeOpacity="0.22" />
        <line x1="136" y1="95" x2="244" y2="95" strokeOpacity="0.22" />
      </g>

      {/* Crane Slew Arc */}
      <circle
        cx="248"
        cy="82"
        r="46"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeDasharray="2 4"
        strokeWidth="0.8"
      />

      {/* Radial Focus Glow & Concentric Telemetry Rings */}
      <circle cx="190" cy="95" r="56" fill={`url(#siteRadar-${uid})`} />
      <circle cx="190" cy="95" r="34" stroke={palette.ring} strokeOpacity="0.24" strokeWidth="0.85" />
      <circle cx="190" cy="95" r="18" stroke={palette.ring} strokeOpacity="0.45" strokeWidth="0.9" />
      <circle cx="190" cy="95" r="6" fill={palette.glow} stroke={palette.ring} strokeWidth="1.4" />
      <circle cx="190" cy="95" r="2.4" fill={palette.ring} />

      {/* Compass North Tick & Optional Micro Label */}
      <g
        fill="currentColor"
        opacity="0.55"
        fontFamily="var(--font-mono)"
        fontSize="8.5"
      >
        <path d="M 352 28 L 356 16 L 360 28 L 356 25 Z" fill="currentColor" fillOpacity="0.65" />
        <text x="356" y="39" textAnchor="middle">
          N
        </text>
        {label && (
          <text x="16" y="176" opacity="0.72">
            {label}
          </text>
        )}
      </g>
    </svg>
  );
};

export interface WorkforcePulseWireframeProps {
  presentCount?: number;
  otCount?: number;
  absentCount?: number;
  className?: string;
}

const NODE_STYLE: Record<WorkforceNodeStatus, { fill: string; stroke: string; glow: string }> = {
  present: {
    fill: '#34D399',
    stroke: 'rgba(52, 211, 153, 0.45)',
    glow: 'rgba(52, 211, 153, 0.16)',
  },
  ot: {
    fill: '#FBBF24',
    stroke: 'rgba(251, 191, 36, 0.48)',
    glow: 'rgba(251, 191, 36, 0.16)',
  },
  absent: {
    fill: '#FB7185',
    stroke: 'rgba(251, 113, 133, 0.5)',
    glow: 'rgba(251, 113, 133, 0.16)',
  },
  idle: {
    fill: 'rgba(148, 163, 158, 0.4)',
    stroke: 'rgba(148, 163, 158, 0.22)',
    glow: 'rgba(148, 163, 158, 0.05)',
  },
};

/**
 * 4. WorkforcePulseWireframe
 * Minimal architectural grid with geometric manpower node indicators
 * (Present = emerald, OT = amber, Absent = crimson) for Attendance & Payroll hero telemetry.
 */
export const WorkforcePulseWireframe: React.FC<WorkforcePulseWireframeProps> = ({
  presentCount = 14,
  otCount = 4,
  absentCount = 2,
  className = '',
}) => {
  const cols = 6;
  const rows = 3;
  const nodes = computeWorkforceNodeStates(cols * rows, presentCount, otCount, absentCount);

  return (
    <svg
      viewBox="0 0 380 176"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`h-auto w-full select-none text-[#121614] dark:text-[#E6ECE9] ${className}`}
    >
      {/* Subtle Architectural Structural Grid Lines */}
      <g stroke="currentColor" strokeOpacity="0.12" strokeWidth="0.75">
        {[36, 80, 124].map((y) => (
          <line key={y} x1="28" y1={y} x2="352" y2={y} />
        ))}
        {[50, 106, 162, 218, 274, 330].map((x) => (
          <line key={x} x1={x} y1="18" x2={x} y2="142" strokeDasharray="2 4" />
        ))}
      </g>

      {/* Manpower Nodes */}
      {nodes.map((status, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = 50 + col * 56;
        const cy = 36 + row * 44;
        const palette = NODE_STYLE[status];

        return (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="12" fill={palette.glow} />
            <circle
              cx={cx}
              cy={cy}
              r="7.5"
              stroke={palette.stroke}
              strokeWidth="0.9"
            />
            <circle cx={cx} cy={cy} r="3.2" fill={palette.fill} />
          </g>
        );
      })}

      {/* Minimal Technical Footer Legend */}
      <g fontFamily="var(--font-mono)" fontSize="8.5" fill="currentColor" opacity="0.62">
        <circle cx="34" cy="160" r="2.8" fill="#34D399" />
        <text x="42" y="163">
          PRESENT ({presentCount})
        </text>
        <circle cx="152" cy="160" r="2.8" fill="#FBBF24" />
        <text x="160" y="163">
          OT ({otCount})
        </text>
        <circle cx="242" cy="160" r="2.8" fill="#FB7185" />
        <text x="250" y="163">
          ABSENT ({absentCount})
        </text>
      </g>
    </svg>
  );
};
