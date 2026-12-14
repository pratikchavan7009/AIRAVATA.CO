import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

export interface WheelNumberInputProps {
  value: number;
  onChange: (nextValue: number) => void;
  step?: number;
  min?: number;
  max?: number;
  prefix?: string;
  suffix?: string;
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  tone?: 'default' | 'amber' | 'emerald';
  className?: string;
  id?: string;
}

function getStepPrecision(step: number): number {
  const s = String(step);
  const idx = s.indexOf('.');
  return idx === -1 ? 0 : Math.min(2, s.length - idx - 1);
}

function clampAndSnap(val: number, min: number, max: number, precision: number): number {
  const safeVal = Number.isFinite(val) ? val : 0;
  const clamped = Math.min(max, Math.max(min, safeVal));
  const dec = Math.min(2, Math.max(0, precision));
  const factor = Math.pow(10, dec);
  const rounded = Math.round((clamped + Number.EPSILON) * factor) / factor;
  // Normalize -0 to 0
  return Object.is(rounded, -0) ? 0 : Number(rounded.toFixed(dec));
}

export function WheelNumberInput({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 10000000,
  prefix,
  suffix,
  ariaLabel,
  placeholder = '0',
  disabled = false,
  compact = false,
  tone = 'default',
  className = '',
  id,
}: WheelNumberInputProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const latestValRef = useRef<number>(value);
  const lastPropValueRef = useRef<number>(value);
  const isFocusedRef = useRef<boolean>(false);
  const dirtyRef = useRef<boolean>(false);
  const precision = getStepPrecision(step);

  const [draft, setDraft] = useState<string>(Number.isFinite(value) ? String(value) : '0');

  // Touch swipe tracking (supports both vertical and horizontal swipe on iPad/mobile)
  const touchStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startVal: number;
    lastSteps: number;
    swiped: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startVal: 0,
    lastSteps: 0,
    swiped: false,
  });

  // Always sync when parent updates `value` externally (e.g. preset buttons like Half / ₹0 Carry Forward),
  // even if the input currently has focus. Preserve formatting only when the user actively typed the exact same numeric value.
  useEffect(() => {
    if (value !== lastPropValueRef.current) {
      lastPropValueRef.current = value;
      latestValRef.current = value;
      dirtyRef.current = false;
      setDraft((prevDraft) => {
        const parsedPrev = Number(prevDraft);
        if (
          isFocusedRef.current &&
          prevDraft.trim() !== '' &&
          Number.isFinite(parsedPrev) &&
          parsedPrev === value
        ) {
          return prevDraft;
        }
        return Number.isFinite(value) ? String(value) : '0';
      });
    } else {
      latestValRef.current = value;
      if (!isFocusedRef.current && !dirtyRef.current) {
        const nextStr = Number.isFinite(value) ? String(value) : '0';
        setDraft((prev) => (prev === nextStr ? prev : nextStr));
      }
    }
  }, [value]);

  const applyDelta = useCallback(
    (stepsCount: number) => {
      if (disabled || stepsCount === 0) return;
      const current = Number.isFinite(latestValRef.current) ? latestValRef.current : 0;
      const next = clampAndSnap(current + stepsCount * step, min, max, precision);
      if (next !== current) {
        latestValRef.current = next;
        lastPropValueRef.current = next;
        dirtyRef.current = false;
        setDraft(String(next));
        onChange(next);
      }
    },
    [disabled, step, min, max, precision, onChange]
  );

  // Non-passive native wheel listener so scrolling over the control steps the value without scrolling the page
  useEffect(() => {
    const el = containerRef.current;
    if (!el || disabled) return;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1 && Math.abs(e.deltaX) < 1) return;
      e.preventDefault();
      e.stopPropagation();
      const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      const direction = dominant < 0 ? 1 : -1;
      applyDelta(direction);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [applyDelta, disabled]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStateRef.current = {
      active: true,
      startX: t.clientX,
      startY: t.clientY,
      startVal: Number.isFinite(latestValRef.current) ? latestValRef.current : 0,
      lastSteps: 0,
      swiped: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = touchStateRef.current;
    if (!st.active || disabled || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = st.startY - t.clientY; // swipe UP increments
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX < 10 && absY < 10) return;

    st.swiped = true;
    const dominantPx = absY >= absX ? dy : dx;
    const stepPixels = 16;
    const stepsMoved = Math.trunc(dominantPx / stepPixels);

    if (stepsMoved !== st.lastSteps) {
      st.lastSteps = stepsMoved;
      const next = clampAndSnap(st.startVal + stepsMoved * step, min, max, precision);
      if (next !== latestValRef.current) {
        latestValRef.current = next;
        lastPropValueRef.current = next;
        dirtyRef.current = false;
        setDraft(String(next));
        onChange(next);
      }
    }
  };

  const handleTouchEnd = () => {
    touchStateRef.current.active = false;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow clearing completely, optional leading minus (when min < 0), and intermediate decimals like ".", "1.", "0.0"
    if (raw !== '' && !/^-?\d*\.?\d*$/.test(raw)) {
      return;
    }
    if (min >= 0 && raw.includes('-')) {
      return;
    }
    dirtyRef.current = true;
    setDraft(raw);

    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
      const next = clampAndSnap(parsed, min, max, 2);
      latestValRef.current = next;
      lastPropValueRef.current = next;
      onChange(next);
    }
  };

  const commitDraft = useCallback(() => {
    dirtyRef.current = false;
    const trimmed = draft.trim();
    const parsed =
      trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.'
        ? NaN
        : Number(trimmed);
    const next = Number.isFinite(parsed)
      ? clampAndSnap(parsed, min, max, 2)
      : clampAndSnap(0, min, max, precision);
    latestValRef.current = next;
    lastPropValueRef.current = next;
    setDraft(String(next));
    if (next !== value) {
      onChange(next);
    }
  }, [draft, min, max, precision, value, onChange]);

  const handleBlur = () => {
    isFocusedRef.current = false;
    if (!dirtyRef.current) {
      const synced = Number.isFinite(latestValRef.current)
        ? clampAndSnap(latestValRef.current, min, max, 2)
        : 0;
      setDraft(String(synced));
      return;
    }
    commitDraft();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      applyDelta(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      applyDelta(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commitDraft();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      dirtyRef.current = false;
      const synced = Number.isFinite(value) ? clampAndSnap(value, min, max, 2) : 0;
      latestValRef.current = synced;
      setDraft(String(synced));
      e.currentTarget.blur();
    }
  };

  const toneClasses =
    tone === 'amber'
      ? 'border-[#FF9F0A]/60 bg-[#FF9F0A]/10 text-[#9A4E00] focus-within:ring-[#FF9F0A]/35 dark:border-[#FF9F0A]/50 dark:bg-[#FF9F0A]/12 dark:text-[#FFD166]'
      : tone === 'emerald'
      ? 'border-[#30D158]/60 bg-[#30D158]/10 text-[#146C2E] focus-within:ring-[#30D158]/35 dark:border-[#30D158]/50 dark:bg-[#30D158]/12 dark:text-[#30D158]'
      : 'border-black/[0.12] bg-white text-[#1D1D1F] focus-within:border-black/40 focus-within:ring-black/15 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus-within:border-white/50 dark:focus-within:ring-white/20';

  const btnHeight = compact ? 'h-8 w-7' : 'h-9 w-8';

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      title="Type, scroll mouse wheel, swipe, or tap - / + to adjust"
      className={`inline-flex items-center overflow-hidden rounded-xl border transition-all duration-150 select-none touch-none focus-within:ring-2 ${toneClasses} ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      } ${className}`}
    >
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled || value <= min}
        aria-label={`Decrease ${ariaLabel}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyDelta(-1)}
        className={`inline-flex ${btnHeight} shrink-0 items-center justify-center border-r border-inherit text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] active:bg-black/[0.10] disabled:opacity-30 dark:text-[#86868B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]`}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <div className="flex min-w-0 flex-1 items-center px-1.5">
        {prefix && (
          <span className="mr-1 shrink-0 text-[11px] font-semibold text-[#6E6E73] dark:text-[#86868B]">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          aria-label={ariaLabel}
          disabled={disabled}
          value={draft}
          placeholder={placeholder}
          onFocus={(e) => {
            isFocusedRef.current = true;
            e.currentTarget.select();
          }}
          onBlur={handleBlur}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          className={`w-full min-w-[2.4rem] bg-transparent text-center font-mono tabular-nums font-semibold outline-none ${
            compact ? 'h-8 text-xs' : 'h-9 text-sm'
          }`}
        />
        {suffix && (
          <span className="ml-1 shrink-0 text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
            {suffix}
          </span>
        )}
      </div>

      <button
        type="button"
        tabIndex={-1}
        disabled={disabled || value >= max}
        aria-label={`Increase ${ariaLabel}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyDelta(1)}
        className={`inline-flex ${btnHeight} shrink-0 items-center justify-center border-l border-inherit text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] active:bg-black/[0.10] disabled:opacity-30 dark:text-[#86868B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]`}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
