import React, { useEffect, useRef, useState } from 'react';
import { Clock, Image as ImageIcon, MonitorSmartphone, Trash2, Upload } from 'lucide-react';
import { LoginBannerConfig, isLoginBannerVisible } from '../types/game';
import { toLocalDatetimeInputValue } from '../types/admin';

interface LoginBannerSectionProps {
  bannerConfig: LoginBannerConfig | null;
  onSaveBanner: (payload: {
    imageDataUrl: string | null;
    imageWidth: number | null;
    imageHeight: number | null;
    altText: string;
    active: boolean;
    startsAt: number | null;
    endsAt: number | null;
  }) => Promise<boolean>;
}

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

function formatRemainingTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

function parseDatetimeInputToMs(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed).getTime();
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export const LoginBannerSection: React.FC<LoginBannerSectionProps> = ({
  bannerConfig,
  onSaveBanner,
}) => {
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(
    bannerConfig?.imageDataUrl ?? null,
  );
  const [imageWidth, setImageWidth] = useState<number | null>(bannerConfig?.imageWidth ?? null);
  const [imageHeight, setImageHeight] = useState<number | null>(bannerConfig?.imageHeight ?? null);
  const [altText, setAltText] = useState<string>(
    bannerConfig?.altText || 'Web Zone Login Promotion',
  );
  const [active, setActive] = useState<boolean>(Boolean(bannerConfig?.active));
  const [startsAtInput, setStartsAtInput] = useState<string>(() =>
    bannerConfig?.startsAt ? toLocalDatetimeInputValue(bannerConfig.startsAt) : '',
  );
  const [endsAtInput, setEndsAtInput] = useState<string>(() =>
    bannerConfig?.endsAt ? toLocalDatetimeInputValue(bannerConfig.endsAt) : '',
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedTimestampRef = useRef<number>(bannerConfig?.updatedAt ?? 0);

  useEffect(() => {
    if (!bannerConfig) return;
    if (bannerConfig.updatedAt !== lastSyncedTimestampRef.current) {
      lastSyncedTimestampRef.current = bannerConfig.updatedAt;
      setImageDataUrl(bannerConfig.imageDataUrl ?? null);
      setImageWidth(bannerConfig.imageWidth ?? null);
      setImageHeight(bannerConfig.imageHeight ?? null);
      setAltText(bannerConfig.altText || 'Web Zone Login Promotion');
      setActive(Boolean(bannerConfig.active));
      setStartsAtInput(
        bannerConfig.startsAt ? toLocalDatetimeInputValue(bannerConfig.startsAt) : '',
      );
      setEndsAtInput(bannerConfig.endsAt ? toLocalDatetimeInputValue(bannerConfig.endsAt) : '');
    }
  }, [bannerConfig]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setUploadError('Only PNG, JPG, or WebP images are supported.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Image exceeds the 2 MB upload limit. Please compress or resize it first.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        setUploadError('Unable to read selected image file.');
        return;
      }
      const probe = new Image();
      probe.onload = () => {
        setImageDataUrl(result);
        setImageWidth(probe.naturalWidth || null);
        setImageHeight(probe.naturalHeight || null);
      };
      probe.onerror = () => {
        setUploadError('Selected file could not be decoded as a valid image.');
      };
      probe.src = result;
    };
    reader.onerror = () => {
      setUploadError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function applyDurationPreset(durationMs: number) {
    const start = Date.now();
    const end = start + durationMs;
    setStartsAtInput(toLocalDatetimeInputValue(start));
    setEndsAtInput(toLocalDatetimeInputValue(end));
    setActive(true);
    setUploadError(null);
  }

  function clearSchedule() {
    setStartsAtInput('');
    setEndsAtInput('');
    setUploadError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setUploadError(null);

    const startsAt = parseDatetimeInputToMs(startsAtInput);
    const endsAt = parseDatetimeInputToMs(endsAtInput);

    if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
      setUploadError('Schedule end time must be later than the start time.');
      return;
    }

    setSaving(true);
    try {
      await onSaveBanner({
        imageDataUrl,
        imageWidth,
        imageHeight,
        altText: altText.trim() || 'Web Zone Login Promotion',
        active,
        startsAt,
        endsAt,
      });
    } finally {
      setSaving(false);
    }
  }

  const parsedStartsAt = parseDatetimeInputToMs(startsAtInput);
  const parsedEndsAt = parseDatetimeInputToMs(endsAtInput);
  const draftConfig: LoginBannerConfig = {
    imageDataUrl,
    imageWidth,
    imageHeight,
    altText,
    active,
    startsAt: parsedStartsAt,
    endsAt: parsedEndsAt,
    updatedAt: bannerConfig?.updatedAt ?? 0,
  };
  const liveConfigCurrentlyVisible = isLoginBannerVisible(bannerConfig, nowMs);
  const draftRatio =
    imageWidth && imageHeight && imageHeight > 0 ? imageWidth / imageHeight : null;
  const isMobileFriendlyRatio =
    draftRatio !== null && draftRatio >= 2.1 && draftRatio <= 3.8 && (imageWidth ?? 0) >= 640;

  let scheduleStatusText = 'Inactive (Hidden from players)';
  let scheduleStatusClass = 'text-slate-400';
  if (active && !imageDataUrl) {
    scheduleStatusText = 'Upload an image to publish';
    scheduleStatusClass = 'text-amber-400';
  } else if (active && imageDataUrl) {
    if (parsedStartsAt && nowMs < parsedStartsAt) {
      scheduleStatusText = `Scheduled · Starts in ${formatRemainingTime(parsedStartsAt - nowMs)}`;
      scheduleStatusClass = 'text-sky-400';
    } else if (parsedEndsAt && nowMs > parsedEndsAt) {
      scheduleStatusText = 'Expired · Outside scheduled window';
      scheduleStatusClass = 'text-red-400';
    } else if (parsedEndsAt) {
      scheduleStatusText = `Active Now · Ends in ${formatRemainingTime(parsedEndsAt - nowMs)}`;
      scheduleStatusClass = 'text-emerald-400';
    } else {
      scheduleStatusText = 'Active Now · Continuous (No timer expiry)';
      scheduleStatusClass = 'text-emerald-400';
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <section className="xl:col-span-7 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Login Banner Management
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Upload a promotional banner displayed directly above the Web Zone logo on the player
              login screen. Updates broadcast live over WebSockets.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold whitespace-nowrap ${
              liveConfigCurrentlyVisible ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            {liveConfigCurrentlyVisible ? 'Live on Player Login' : 'Not Currently Shown'}
          </span>
        </div>

        {/* Mobile Dimension Guidance */}
        <div className="bg-[#0F172A] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <MonitorSmartphone className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Mobile-Friendly Dimension Guidance</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
            <div>
              <div className="text-slate-400">Recommended Size</div>
              <div className="font-mono font-semibold text-emerald-400 mt-0.5">1080 × 360 px</div>
              <div className="text-[11px] text-slate-500">3:1 aspect ratio (or 1080 × 450 px)</div>
            </div>
            <div>
              <div className="text-slate-400">Minimum Crisp Width</div>
              <div className="font-mono font-semibold text-white mt-0.5">720 × 240 px</div>
              <div className="text-[11px] text-slate-500">Keep key text centered (48 px margin)</div>
            </div>
            <div>
              <div className="text-slate-400">Format &amp; Max Size</div>
              <div className="font-mono font-semibold text-white mt-0.5">PNG / JPG / WebP</div>
              <div className="text-[11px] text-slate-500">Up to 2 MB file size</div>
            </div>
          </div>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300"
          >
            {uploadError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Image Uploader */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-300">
              Banner Image Upload
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelected}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-amber-400" />
                <span>{imageDataUrl ? 'Replace Banner Image' : 'Choose Image File'}</span>
              </button>
              {imageDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl(null);
                    setImageWidth(null);
                    setImageHeight(null);
                    setActive(false);
                  }}
                  className="h-10 px-3.5 rounded-lg border border-red-500/35 hover:bg-red-500/10 text-xs font-semibold text-red-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
              {imageWidth && imageHeight && (
                <span
                  className={`text-xs font-mono ${
                    isMobileFriendlyRatio ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  Detected: {imageWidth} × {imageHeight} px{' '}
                  {isMobileFriendlyRatio ? '(Mobile Optimal)' : '(Aim for ~3:1 ratio)'}
                </span>
              )}
            </div>
          </div>

          {/* Alt / Description */}
          <div>
            <label htmlFor="banner-alt" className="block text-xs font-medium text-slate-300 mb-1.5">
              Accessible Title / Alt Description
            </label>
            <input
              id="banner-alt"
              type="text"
              maxLength={120}
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="e.g. ₹1,000 Welcome Bonus Promotion"
              className="w-full h-10 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Active / Inactive Toggle */}
          <div className="bg-[#0F172A] border border-white/[0.08] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-white">Banner Visibility Status</div>
              <div className={`text-xs mt-0.5 font-mono ${scheduleStatusClass}`}>
                {scheduleStatusText}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={active}
              onClick={() => setActive((prev) => !prev)}
              className={`h-10 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300 hover:bg-emerald-600/30'
                  : 'bg-slate-800 border-white/[0.12] text-slate-300 hover:bg-slate-700'
              }`}
            >
              {active ? 'Active (Enabled)' : 'Inactive (Disabled)'}
            </button>
          </div>

          {/* Timer / Scheduling Options */}
          <div className="bg-[#0F172A] border border-white/[0.08] rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Timer &amp; Scheduling Options (Optional)</span>
              </div>
              <button
                type="button"
                onClick={clearSchedule}
                className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
              >
                Clear Timer
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyDurationPreset(60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 1 Hour
              </button>
              <button
                type="button"
                onClick={() => applyDurationPreset(6 * 60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 6 Hours
              </button>
              <button
                type="button"
                onClick={() => applyDurationPreset(24 * 60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 24 Hours
              </button>
              <button
                type="button"
                onClick={() => applyDurationPreset(7 * 24 * 60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 7 Days
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="banner-starts-at"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Start Date &amp; Time
                </label>
                <input
                  id="banner-starts-at"
                  type="datetime-local"
                  value={startsAtInput}
                  onChange={(e) => setStartsAtInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label
                  htmlFor="banner-ends-at"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  End / Expiry Date &amp; Time
                </label>
                <input
                  id="banner-ends-at"
                  type="datetime-local"
                  value={endsAtInput}
                  onChange={(e) => setEndsAtInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-6 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Publishing Live...' : 'Save & Publish Banner'}
            </button>
          </div>
        </form>
      </section>

      {/* Live Mobile Preview */}
      <section className="xl:col-span-5 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-white">
            Player Login Mobile Preview
          </h3>
          <span className="text-xs font-mono text-slate-400">Max 448 px container</span>
        </div>

        <div className="rounded-2xl bg-[#0E0B1F] border border-indigo-300/[0.14] p-4 space-y-3">
          {imageDataUrl ? (
            <div className="w-full rounded-xl overflow-hidden border border-indigo-300/[0.18] bg-[#120E28]">
              <img
                src={imageDataUrl}
                alt={altText || 'Login Banner Preview'}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-40 object-cover block"
              />
            </div>
          ) : (
            <div className="w-full h-28 rounded-xl border border-dashed border-white/[0.16] bg-[#120E28] flex flex-col items-center justify-center text-center px-4">
              <ImageIcon className="w-6 h-6 text-slate-500 mb-1.5" />
              <span className="text-xs text-slate-400">
                No banner uploaded · Space collapses cleanly on login screen
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#161130] border border-amber-400/35 flex items-center justify-center text-xs font-bold text-amber-300">
                WZ
              </div>
              <span className="font-display text-sm font-bold text-white">Web Zone</span>
            </div>
            <span className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold">
              अभी साइन इन करें
            </span>
          </div>

          <div className="rounded-xl bg-[#1A1536] border border-indigo-300/[0.12] p-3 text-center text-xs text-indigo-200/70">
            3D Promo Banner &amp; Login Form appear below
          </div>
        </div>

        <div className="text-xs text-slate-400 space-y-1">
          <div>
            Draft visibility right now:{' '}
            <span
              className={
                isLoginBannerVisible(draftConfig, nowMs)
                  ? 'text-emerald-400 font-semibold'
                  : 'text-slate-300 font-semibold'
              }
            >
              {isLoginBannerVisible(draftConfig, nowMs) ? 'Visible' : 'Hidden'}
            </span>
          </div>
          {bannerConfig?.updatedAt ? (
            <div className="text-slate-500">
              Last saved: {new Date(bannerConfig.updatedAt).toLocaleString()}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
};
