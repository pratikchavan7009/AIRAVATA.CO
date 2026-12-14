import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { TowerElevationWireframe } from './ui/ArchitecturalWireframes.tsx';
import { TelemetryCard, TelemetryStatusDot } from './ui/TelemetryPrimitives.tsx';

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
  const [isUnlocking, setIsUnlocking] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUnlocking) return;

    if (password === APP_PASSWORD) {
      setError(null);
      setIsUnlocking(true);
      window.setTimeout(() => {
        onUnlock(rememberOnDevice);
      }, 220);
    } else {
      setError('Incorrect password. Please try again.');
    }
  };

  return (
    <div
      data-testid="lock-screen"
      className="ron-canvas relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-5 py-12 pt-[max(3rem,env(safe-area-inset-top,0px))] text-[#121614] dark:text-[#F3F5F4]"
    >
      {/* Optional User-Uploaded Custom Site Photo (Soft Blurred Ambient Layer) */}
      {customPhotoUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden select-none"
        >
          <img
            src={customPhotoUrl}
            alt=""
            className="h-full w-full scale-105 object-cover opacity-[0.14] blur-2xl grayscale dark:opacity-[0.18]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#EFEFED]/80 via-[#EFEFED]/65 to-[#EFEFED]/92 dark:from-[#050706]/82 dark:via-[#050706]/68 dark:to-[#050706]/95" />
        </div>
      )}

      {/* Subtle Floating Architectural CAD Wireframe Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden select-none"
      >
        <div className="w-[min(920px,120vw)] opacity-[0.34] dark:opacity-[0.38]">
          <TowerElevationWireframe
            ambient
            certifiedPercent={66}
            pendingPercent={18}
          />
        </div>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_18%,rgba(239,239,237,0.82)_78%)] dark:bg-[radial-gradient(ellipse_at_center,transparent_16%,rgba(5,7,6,0.86)_76%)]" />
      </div>

      {/* Upper-right Floating Circular Glass Theme Toggle */}
      <div className="fixed right-5 top-[max(1.25rem,env(safe-area-inset-top,0px))] z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to OLED dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to OLED dark mode'}
          className="ron-icon-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121614] dark:focus-visible:ring-white"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      {/* Centered Smoky-Glass Telemetry Unlock Card */}
      <div
        className={`relative z-10 w-full max-w-md ${
          isUnlocking ? 'ron-unlock-exit' : 'apple-modal-enter'
        }`}
      >
        <TelemetryCard className="p-8 sm:p-9">
          <div className="flex flex-col items-center text-center">
            <TelemetryStatusDot
              variant="signal"
              tone="emerald"
              label="LOCAL VAULT READY"
            />

            <div className="mt-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-black/[0.08] bg-black/[0.04] text-[#121614] dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-[#F3F5F4]">
              <Lock className="h-5 w-5" />
            </div>

            <h1 className="ron-heading mt-5 text-[27px] leading-tight font-light tracking-[-0.02em] text-[#121614] dark:text-[#F3F5F4]">
              Airavata Business Suite
            </h1>
            <p className="mt-1.5 font-mono text-[11px] tracking-[0.12em] uppercase text-[#5F6964] dark:text-[#8B9490]">
              OFFLINE ERP · v2.6
            </p>
            <p className="mt-2.5 max-w-xs text-[13px] font-light leading-relaxed text-[#5F6964] dark:text-[#8B9490]">
              Enter your passcode to unlock RA Billing, BBS, Workforce &amp; Multi-Site Vault records
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="airavata-password"
                className="mb-1.5 block font-mono text-[10.5px] font-medium tracking-[0.08em] uppercase text-[#5F6964] dark:text-[#8B9490]"
              >
                Access Passcode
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
                  placeholder="Enter passcode"
                  className="w-full rounded-2xl border border-black/[0.11] bg-white/80 py-3.5 pl-4 pr-11 text-sm text-[#121614] placeholder:text-[#7E8883] backdrop-blur-xl transition-all focus:border-[#121614]/50 focus:outline-none focus:ring-2 focus:ring-[#121614]/15 dark:border-white/[0.13] dark:bg-black/45 dark:text-[#F3F5F4] dark:placeholder:text-[#6C7571] dark:focus:border-white/50 dark:focus:ring-white/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-2 text-[#5F6964] transition-colors hover:bg-black/[0.06] hover:text-[#121614] dark:text-[#8B9490] dark:hover:bg-white/[0.10] dark:hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#5F6964] dark:text-[#8B9490]">
              <input
                type="checkbox"
                checked={rememberOnDevice}
                onChange={(e) => setRememberOnDevice(e.target.checked)}
                className="h-4 w-4 rounded border-black/20 accent-[#121614] dark:border-white/25 dark:bg-black/50 dark:accent-white"
              />
              <span>Keep me unlocked on this device</span>
            </label>

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-2xl border border-[#C82829]/30 bg-[#C82829]/10 px-3.5 py-2.5 text-xs font-medium text-[#B42324] dark:border-[#FB7185]/30 dark:bg-[#F43F5E]/14 dark:text-[#FDA4AF]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isUnlocking}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#121614] px-5 py-3.5 text-sm font-medium text-white shadow-[0_10px_28px_rgba(18,22,20,0.22)] transition-all hover:bg-black active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121614] focus-visible:ring-offset-2 disabled:opacity-70 dark:bg-white dark:text-[#050706] dark:shadow-[0_12px_30px_rgba(255,255,255,0.16)] dark:hover:bg-[#E7ECE9] dark:focus-visible:ring-white dark:focus-visible:ring-offset-[#0D110F]"
            >
              <span>{isUnlocking ? 'Unlocking...' : 'Unlock Workspace'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </TelemetryCard>
      </div>
    </div>
  );
};
