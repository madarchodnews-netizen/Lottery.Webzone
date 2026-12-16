import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound, Smartphone, UserPlus } from 'lucide-react';
import promo3dBonusHostImg from '../assets/images/promo_3d_bonus_host_1797304315605.jpg';
import webZoneLogoImg from '../assets/images/web_zone_emblem_1797222990347.jpg';
import { apiUrl } from '../lib/api';
import { LoginBannerConfig, UserPublic, isLoginBannerVisible } from '../types/game';

interface AuthScreenProps {
  loginBanner?: LoginBannerConfig | null;
  onAuthenticated: (token: string, user: UserPublic) => void;
}

const WEB_ZONE_LOGO_SRC = webZoneLogoImg;
const BONUS_3D_HOST_SRC = promo3dBonusHostImg;

function readInitialRefCode(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get('ref');
    if (!raw) return '';
    const cleaned = raw.trim().toUpperCase();
    return /^[A-Z0-9]{4,16}$/.test(cleaned) ? cleaned : '';
  } catch {
    return '';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ loginBanner, onAuthenticated }) => {
  const [initialRef] = useState<string>(() => readInitialRefCode());
  const [mode, setMode] = useState<'login' | 'register'>(() => (initialRef ? 'register' : 'login'));
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState(initialRef);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [promoImgFailed, setPromoImgFailed] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const formCardRef = useRef<HTMLDivElement | null>(null);
  const identifierInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setBannerImgFailed(false);
  }, [loginBanner?.imageDataUrl, loginBanner?.updatedAt]);

  useEffect(() => {
    if (!loginBanner?.startsAt && !loginBanner?.endsAt) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loginBanner?.startsAt, loginBanner?.endsAt]);

  const showLiveBanner = isLoginBannerVisible(loginBanner, nowMs) && !bannerImgFailed;

  function handleQuickSignInJump() {
    setMode('login');
    setError(null);
    window.requestAnimationFrame(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => {
        identifierInputRef.current?.focus();
      }, 150);
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const cleanRef = referralCode.trim().toUpperCase();
      const payload =
        mode === 'login'
          ? { identifier, password }
          : {
              username,
              email,
              password,
              ...(cleanRef ? { referralCode: cleanRef } : {}),
            };

      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('Network error while connecting to Web Zone server.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGuestPlay() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/auth/guest'), {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to start guest session.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('Network error while starting guest session.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen text-slate-100 flex flex-col items-center justify-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-md space-y-4">
        {/* Real-time Admin-Scheduled Login Banner Directly Above Web Zone Logo */}
        {showLiveBanner && loginBanner?.imageDataUrl && (
          <div className="w-full rounded-2xl overflow-hidden border border-indigo-300/[0.18] bg-[#120E28] shadow-[0_14px_34px_rgba(6,4,18,0.45)]">
            <img
              src={loginBanner.imageDataUrl}
              alt={loginBanner.altText || 'Web Zone Promotion'}
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="w-full h-auto max-h-44 sm:max-h-48 object-cover block"
            />
          </div>
        )}

        {/* Top Brand Bar: Web Zone Logo + Sign In Now CTA */}
        <header className="flex items-center justify-between gap-4 px-1">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-amber-400/35 bg-[#161130] shrink-0 flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
              {!logoImgFailed ? (
                <img
                  src={WEB_ZONE_LOGO_SRC}
                  alt="Web Zone Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display text-sm font-bold tracking-tight text-amber-300">
                  WZ
                </span>
              )}
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              Web Zone
            </span>
          </div>

          <button
            type="button"
            onClick={handleQuickSignInJump}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 text-xs sm:text-sm font-bold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_18px_rgba(245,158,11,0.28)] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            अभी साइन इन करें
          </button>
        </header>

        {/* 3D Character Promotional Banner Above Form */}
        <section
          aria-label="₹1,000 Bonus Promotion"
          className="relative rounded-2xl overflow-hidden border border-indigo-300/[0.16] bg-[#120E28] shadow-[0_18px_40px_rgba(6,4,18,0.48)]"
        >
          {!promoImgFailed ? (
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#120E28]">
              <img
                src={BONUS_3D_HOST_SRC}
                alt="3D host holding smartphone promoting ₹1,000 Web Zone bonus"
                referrerPolicy="no-referrer"
                onError={() => setPromoImgFailed(true)}
                className="w-full h-full object-cover object-top"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#120E28] via-[#120E28]/20 to-transparent"
              />
            </div>
          ) : (
            <div className="aspect-[4/3] w-full bg-gradient-to-br from-[#1C163C] via-[#151030] to-[#0E0B1F] flex flex-col items-center justify-center p-6 text-center">
              <Smartphone className="w-12 h-12 text-emerald-400 mb-3" />
              <p className="font-display text-2xl font-bold text-white">₹1,000 बोनस ऑफर</p>
              <p className="text-sm text-indigo-200/80 mt-1">
                नए अकाउंट या गेस्ट सेशन के साथ तुरंत खेलें
              </p>
            </div>
          )}

          <div className="px-5 py-3.5 bg-[#120E28]/95 border-t border-indigo-300/[0.1] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                ₹1,000 वेलकम बोनस पाएं
              </p>
              <p className="text-xs text-indigo-200/75 truncate">
                साइन इन करें · लाइव राउंड खेलें · तुरंत वॉलेट सेटलमेंट
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-emerald-400 whitespace-nowrap shrink-0 tabular-nums">
              +₹1,000
            </span>
          </div>
        </section>

        {/* Preserved Login / Register Form Card */}
        <div
          ref={formCardRef}
          className="w-full bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 sm:p-8 shadow-[0_18px_40px_rgba(6,4,18,0.48)] flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center gap-2 p-1.5 bg-[#100C24] border border-indigo-300/[0.12] rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 py-2.5 px-4 text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 flex items-center justify-center gap-2 cursor-pointer ${
                  mode === 'login'
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_6px_16px_rgba(109,40,217,0.35)]'
                    : 'text-indigo-200/70 hover:text-white'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 py-2.5 px-4 text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 flex items-center justify-center gap-2 cursor-pointer ${
                  mode === 'register'
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_6px_16px_rgba(109,40,217,0.35)]'
                    : 'text-indigo-200/70 hover:text-white'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-sm text-rose-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'login' ? (
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                  >
                    Username or Email
                  </label>
                  <input
                    ref={identifierInputRef}
                    id="login-identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="player_one or player@example.com"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="reg-username"
                      className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                    >
                      Username
                    </label>
                    <input
                      id="reg-username"
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Letters, numbers, underscores (3–24 chars)"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                    >
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="reg-referral"
                      className="block text-xs font-medium text-indigo-100/85"
                    >
                      Referral Code (Optional)
                    </label>
                    {initialRef && referralCode === initialRef && (
                      <span className="text-[11px] font-medium text-emerald-400">
                        Applied from invite link
                      </span>
                    )}
                  </div>
                  <input
                    id="reg-referral"
                    type="text"
                    maxLength={16}
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="e.g. WZ8A1F2C"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] font-mono text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 px-5 rounded-xl bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 disabled:opacity-50 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_10px_22px_rgba(16,185,129,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Authenticating...'
                    : mode === 'login'
                      ? 'Enter Web Zone Arena'
                      : 'Register & Claim 1,000 CR'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="mt-6 pt-6 border-t border-indigo-300/[0.12]">
            <button
              type="button"
              disabled={loading}
              onClick={handleGuestPlay}
              className="w-full h-11 px-5 rounded-xl bg-[#251E4A] hover:bg-[#2E265B] border border-indigo-300/[0.18] text-sm font-medium text-indigo-100 transition-colors cursor-pointer"
            >
              Quick Play as Guest (1,000.00 CR)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
