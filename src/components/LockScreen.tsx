import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { SitePhotoBackdrop } from './common/SitePhotoBackdrop.tsx';

export const APP_PASSWORD = 'lucky6241';

interface Props {
  isDark: boolean;
  onToggleTheme: () => void;
  onUnlock: (rememberOnDevice: boolean) => void;
  customPhotoUrl?: string | null;
}

export const LockScreen: React.FC<Props> = ({
  isDark,
  onToggleTheme,
  onUnlock,
  customPhotoUrl,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberOnDevice, setRememberOnDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === APP_PASSWORD) {
      setError(null);
      onUnlock(rememberOnDevice);
    } else {
      setError('Incorrect password. Please try again.');
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F5F5F7] px-5 py-12 text-[#1D1D1F] dark:bg-black dark:text-[#F5F5F7]">
      {/* Full-bleed Monochrome Architectural Construction Backdrop */}
      <SitePhotoBackdrop variant="lockscreen" customPhotoUrl={customPhotoUrl} />

      {/* Upper-right Floating Theme Toggle */}
      <div className="fixed right-5 top-5 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to OLED dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to OLED dark mode'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.08] bg-white/80 text-[#1D1D1F] shadow-sm backdrop-blur-xl transition-all hover:bg-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#121214]/80 dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] dark:focus-visible:ring-white"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      {/* Centered Frosted Glass Unlock Card */}
      <div className="apple-modal-enter relative z-10 w-full max-w-[420px] rounded-3xl border border-black/[0.07] bg-white/88 p-8 shadow-[0_24px_60px_rgba(0,0,0,0.08)] backdrop-blur-2xl dark:border-white/[0.11] dark:bg-[#121214]/82 dark:shadow-[0_24px_80px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)]">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] shadow-xs dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7]">
            <Lock className="h-5 w-5" />
          </div>

          <p className="mt-5 text-[11px] font-medium tracking-[0.08em] uppercase text-[#6E6E73] dark:text-[#86868B]">
            Civil Contracting &amp; Payroll
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            Airavata Business Suite
          </h1>
          <p className="mt-1.5 text-[13px] text-[#6E6E73] dark:text-[#86868B]">
            Enter your password to unlock RA Billing, BBS &amp; Workforce records
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label
              htmlFor="airavata-password"
              className="mb-1.5 block text-[11px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]"
            >
              Access Password
            </label>
            <div className="relative">
              <input
                id="airavata-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Enter password"
                className="w-full rounded-xl border border-black/[0.12] bg-white/95 py-3 pl-3.5 pr-11 text-sm text-[#1D1D1F] placeholder:text-[#86868B] transition-all focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/15 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/60 dark:focus:ring-white/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
            <input
              type="checkbox"
              checked={rememberOnDevice}
              onChange={(e) => setRememberOnDevice(e.target.checked)}
              className="h-4 w-4 rounded border-black/20 accent-[#1D1D1F] dark:border-white/25 dark:bg-[#0A0A0C] dark:accent-white"
            />
            <span>Keep me unlocked on this device</span>
          </label>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[#FF453A]/30 bg-[#FF453A]/10 px-3.5 py-2.5 text-xs font-medium text-[#DC2626] dark:text-[#FF453A]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1D1D1F] px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-black active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D1D1F] focus-visible:ring-offset-2 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] dark:focus-visible:ring-white dark:focus-visible:ring-offset-[#121214]"
          >
            <span>Unlock</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
