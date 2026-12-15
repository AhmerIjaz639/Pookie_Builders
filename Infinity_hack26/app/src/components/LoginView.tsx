import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ArrowRight, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { CLINIC_HERO_IMAGE } from '../constants/assets';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type { ClinicInfo, UserProfile } from '../types/shifacare';

interface LoginViewProps {
  onLoginSuccess: (user: UserProfile, clinic: ClinicInfo) => void;
}

interface DemoAccount {
  name: string;
  email: string;
  roleLabel: string;
  note: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    name: 'Bilal Hassan',
    email: 'bilal@shifacare.example',
    roleLabel: 'Patient',
    note: 'Thu 17 Dec · 11:00 with Dr. Nadia',
  },
  {
    name: 'Usama Tariq',
    email: 'usama@shifacare.example',
    roleLabel: 'Patient',
    note: 'Wed 16 Dec · 16:00 with Dr. Kashif',
  },
  {
    name: 'Rabia Anwar',
    email: 'rabia@shifacare.example',
    roleLabel: 'Patient',
    note: 'Thu 17 Dec · 11:00 with Dr. Amna',
  },
  {
    name: 'Hira Siddiqui',
    email: 'hira@shifacare.example',
    roleLabel: 'Patient',
    note: 'Starts with no appointments',
  },
  {
    name: 'ShifaCare Reception',
    email: 'reception@shifacare.example',
    roleLabel: 'Reception Admin',
    note: 'Full schedule, history & demo reset',
  },
  {
    name: 'Dr. Nadia Rehman',
    email: 'nadia@shifacare.example',
    roleLabel: 'Doctor',
    note: 'General Physician · assigned schedule',
  },
  {
    name: 'Dr. Kashif Mir',
    email: 'kashif@shifacare.example',
    roleLabel: 'Doctor',
    note: 'Dentist · assigned schedule',
  },
  {
    name: 'Dr. Amna Farooq',
    email: 'amna@shifacare.example',
    roleLabel: 'Doctor',
    note: 'Paediatrician · assigned schedule',
  },
];

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemoHelper, setShowDemoHelper] = useState(true);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.login(email, password);
      onLoginSuccess(res.user, res.clinic);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError('Unable to reach ShifaCare right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  function applyDemoAccount(account: DemoAccount) {
    setEmail(account.email);
    setPassword('Demo123!');
    setError(null);
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 items-stretch bg-[#F8FAFC]">
      {/* Left Editorial Brand & Architectural Panel */}
      <section className="relative hidden lg:flex lg:col-span-6 flex-col justify-between bg-[#0F2942] text-white overflow-hidden">
        {!heroImgFailed ? (
          <img
            src={CLINIC_HERO_IMAGE}
            alt="Sunlit reception area at ShifaCare Family Clinic in Islamabad"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-[#0F2942]" />
        )}
        {/* Measured contrast scrim ensuring > 4.5:1 legibility */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0F2942]/95 via-[#0F2942]/65 to-[#0F2942]/40"
          aria-hidden="true"
        />

        <div className="relative z-10 p-10 xl:p-14 flex items-center justify-between">
          <span className="font-display text-xl font-bold tracking-tight text-white">
            ShifaCare
          </span>
          <span className="font-mono text-xs text-slate-200 tabular-nums">
            Clinic date: Tue 15 Dec 2026
          </span>
        </div>

        <div className="relative z-10 p-10 xl:p-14 max-w-xl space-y-6">
          <p className="text-xs font-medium text-teal-200 tracking-wide">
            ShifaCare Family Clinic · Islamabad · Asia/Karachi
          </p>
          <h1 className="font-display text-3xl xl:text-4xl font-semibold leading-tight text-white">
            Thoughtful appointment scheduling in English and Roman Urdu.
          </h1>
          <p className="text-sm leading-relaxed text-slate-200 max-w-md">
            Speak naturally to check real-time doctor schedules, reschedule visits, or book 30-minute
            consultations. Every change requires your explicit confirmation before it is saved.
          </p>

          <div className="pt-6 border-t border-white/15 grid grid-cols-3 gap-6 text-xs">
            <div>
              <p className="font-semibold text-white">Dr. Nadia Rehman</p>
              <p className="text-slate-300 mt-0.5">General Physician</p>
              <p className="font-mono text-[11px] text-teal-200 mt-1 tabular-nums">
                Mon–Fri · 10:00–13:00
              </p>
            </div>
            <div>
              <p className="font-semibold text-white">Dr. Kashif Mir</p>
              <p className="text-slate-300 mt-0.5">Dentist</p>
              <p className="font-mono text-[11px] text-teal-200 mt-1 tabular-nums">
                Mon/Wed/Fri · 15:00–18:00
              </p>
            </div>
            <div>
              <p className="font-semibold text-white">Dr. Amna Farooq</p>
              <p className="text-slate-300 mt-0.5">Paediatrician</p>
              <p className="font-mono text-[11px] text-teal-200 mt-1 tabular-nums">
                Tue/Thu · 11:00–14:00
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Right Sign-in Form Panel */}
      <main className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 xl:p-16">
        <div className="w-full max-w-[440px] space-y-8">
          <div className="space-y-2">
            <div className="flex items-center justify-between lg:hidden pb-4 border-b border-slate-200 mb-4">
              <span className="font-display text-lg font-bold text-[#0F2942]">ShifaCare</span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Tue 15 Dec 2026
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F2942]">
              Sign in to ShifaCare
            </h2>
            <p className="text-sm text-slate-600">
              Access your patient booking assistant or reception desk schedule.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6">
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-[#0F2942] mb-1.5"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@shifacare.example"
                    className="w-full h-11 rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-[#0F2942] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-11 rounded-lg border border-slate-300 bg-white pl-10 pr-11 text-sm text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-[#0D9488]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 px-5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D9488]"
              >
                <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                {!loading && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
              </button>
            </form>

            {/* Clearly labeled Evaluation Demo Account Helper (auto-fills without printing passwords) */}
            <div className="pt-5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDemoHelper((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-medium text-slate-600 hover:text-[#0F2942] py-1"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
                  <span>Demo Evaluation Accounts</span>
                </span>
                {showDemoHelper ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showDemoHelper && (
                <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => applyDemoAccount(acc)}
                      className="w-full px-3.5 py-2.5 text-left bg-white hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F2942] truncate">
                          {acc.name}{' '}
                          <span className="font-normal text-slate-400">· {acc.roleLabel}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{acc.note}</p>
                      </div>
                      <span className="text-[11px] font-medium text-[#0D9488] whitespace-nowrap shrink-0">
                        Use account
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-500 text-center">
            Medical emergency? Call <span className="font-mono font-semibold text-[#0F2942]">1122</span>{' '}
            or visit the nearest hospital emergency department immediately.
          </p>
        </div>
      </main>
    </div>
  );
}
