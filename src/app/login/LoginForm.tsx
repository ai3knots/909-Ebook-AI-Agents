'use client';

import React, { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, ArrowRight, Loader2, Sparkles, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';

export interface LoginBranding {
  displayName: string;
  /** Brand logo for a white pill; without one the 3Knots logo is shown. */
  logoUrl?: string;
  pageBg: string;
  cardBg: string;
  border: string;
  inputBg: string;
}

const INPUT_CLASS =
  'w-full py-3 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/25 transition-all shadow-inner border';

function BrandLogo({ branding }: { branding: LoginBranding }) {
  if (branding.logoUrl) {
    return (
      <span className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 shadow-lg">
        <img src={branding.logoUrl} alt={branding.displayName} className="h-11 w-auto max-w-[240px] object-contain" />
      </span>
    );
  }
  return (
    <img
      src="/logo-light.png"
      alt={branding.displayName}
      className={`h-12 w-auto max-w-[260px] object-contain filter drop-shadow-[0_2px_14px_rgba(var(--dash-glow,245,158,11),0.35)]`}
    />
  );
}

export default function LoginForm({ branding }: { branding: LoginBranding }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid credentials');

      toast.success('Welcome back!');
      const destination = new URLSearchParams(window.location.search).get('redirect') || '/';
      window.location.href = destination;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Login failed';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = { backgroundColor: branding.inputBg, borderColor: branding.border };

  return (
    <div
      style={{ backgroundColor: branding.pageBg }}
      className="relative min-h-screen w-full flex items-center justify-center p-4 sm:p-6 text-slate-100 overflow-hidden"
    >
      <div className="absolute -top-32 -left-32 w-[32rem] h-[32rem] bg-amber-400/15 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-[34rem] h-[34rem] bg-amber-500/15 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[40rem] h-[40rem] bg-amber-400/5 rounded-full blur-[180px] pointer-events-none" />

      <div
        style={{ maxWidth: '440px', backgroundColor: branding.cardBg, borderColor: branding.border }}
        className={`relative w-full backdrop-blur-2xl border hover:border-amber-400/40 rounded-3xl p-8 sm:p-10 shadow-[0_20px_60px_rgba(0,0,0,0.6),0_0_35px_rgba(var(--dash-glow,245,158,11),0.12)] transition-all duration-300 mx-auto`}
      >
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4 transition-transform duration-300 hover:scale-105">
            <BrandLogo branding={branding} />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/25 text-amber-300 text-xs font-semibold tracking-wide mt-1">
            <Sparkles className="w-3 h-3" />
            <span>Team Dashboard</span>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs sm:text-sm flex items-center gap-2.5 animate-shake">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">Email</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                style={inputStyle}
                className={`${INPUT_CLASS} pl-10 pr-4`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">Password</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                style={inputStyle}
                className={`${INPUT_CLASS} pl-10 pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-amber-300 transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className={`w-full mt-3 py-3.5 px-4 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-bold rounded-xl shadow-[0_4px_18px_rgba(var(--dash-glow,245,158,11),0.35)] hover:shadow-[0_6px_25px_rgba(var(--dash-glow,245,158,11),0.5)] transform hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2 group disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none cursor-pointer`}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign In to Dashboard</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </>
            )}
          </button>
        </form>

        <div
          style={{ borderColor: branding.border }}
          className="mt-8 pt-6 border-t flex items-center justify-center gap-2 text-center text-slate-400 text-xs"
        >
          <ShieldCheck className="w-4 h-4 text-amber-400/80" />
          <span>Encrypted Session & Zero-Trust Security</span>
        </div>
      </div>
    </div>
  );
}
