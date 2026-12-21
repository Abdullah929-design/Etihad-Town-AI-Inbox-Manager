"use client";

import React, { useState } from "react";
import { login, saveAuthSession } from "@/lib/api";
import type { StaffUser } from "@/lib/types";

interface LandingAuthPageProps {
  onAuthenticated: (user: StaffUser) => void;
}

const TEST_LOGINS = [
  { label: "Inbox Admin", email: "admin@etihadtown.com.pk" },
  { label: "Sales", email: "sales@etihadtown.com.pk" },
  { label: "Finance", email: "finance@etihadtown.com.pk" },
  { label: "Recovery", email: "recovery@etihadtown.com.pk" },
  { label: "Customer Service", email: "support@etihadtown.com.pk" },
  { label: "Marketing", email: "marketing@etihadtown.com.pk" },
  { label: "File Transfer", email: "transfer@etihadtown.com.pk" },
];

export function LandingAuthPage({ onAuthenticated }: LandingAuthPageProps) {
  const [email, setEmail] = useState("admin@etihadtown.com.pk");
  const [password, setPassword] = useState("etihad123");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLogin = async (targetEmail: string, targetPassword: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await login(targetEmail, targetPassword);
      saveAuthSession(res.access_token, res.user);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-[#FAF9F6] text-slate-900">
      {/* Left Panel: Clean Enterprise Sign-In */}
      <div className="flex flex-col justify-between px-8 py-10 sm:px-14 lg:px-16 xl:px-24">
        {/* Top Brand Header */}
        <header className="flex items-center gap-4">
          <img
            src="/etihad-town-logo.png"
            alt="Etihad Town"
            className="h-14 sm:h-16 w-auto object-contain mix-blend-multiply"
          />
          <div className="h-7 w-px bg-slate-200" aria-hidden="true" />
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500">
            One Inbox · Operations Portal
          </span>
        </header>

        {/* Center Login Form */}
        <main className="my-auto w-full max-w-[420px] py-12">
          <div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.02em] text-[#0B1D35]">
              Sign in to Operations
            </h1>
            <p className="mt-1.5 text-sm text-[#5C6672]">
              Enter your department credentials to continue.
            </p>
          </div>

          {error && (
            <div className="mt-5 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="work-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Work Email
              </label>
              <input
                id="work-email"
                type="email"
                required
                placeholder="name@etihadtown.com.pk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 w-full rounded-md border border-[#D8DCE2] bg-white px-3.5 text-sm text-[#0B1D35] placeholder:text-[#8A94A0] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 w-full rounded-md border border-[#D8DCE2] bg-white px-3.5 text-sm text-[#0B1D35] placeholder:text-[#8A94A0] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 h-10 w-full rounded-md bg-[#16427C] text-sm font-medium text-white transition hover:bg-[#10325E] active:bg-[#0B1D35] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          {/* Quick Department Access */}
          <div className="mt-8 border-t border-slate-200/80 pt-6">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Quick Department Access
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {TEST_LOGINS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acct.email);
                    setPassword("etihad123");
                    void performLogin(acct.email, "etihad123");
                  }}
                  className="rounded border border-[#D7E3D4] bg-[#F3F6F1] px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#7AC143] hover:bg-[#EAF3E5] hover:text-[#0D213F] disabled:opacity-50"
                >
                  {acct.label}
                </button>
              ))}
            </div>
          </div>
        </main>

        {/* Bottom Footer */}
        <footer className="text-xs text-slate-400">
          Etihad Town Operations · Internal Use Only
        </footer>
      </div>

      {/* Right Panel: Deep Navy Architectural Canvas */}
      <aside className="relative hidden lg:flex flex-col justify-end overflow-hidden bg-[#0A1F38] p-12 xl:p-16 text-white">
        {/* Optional Architectural Photo Backdrop */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-55"
          style={{ backgroundImage: "url('/etihad-building.jpg')" }}
          aria-hidden="true"
        />

        {/* Deep Navy Vignette for Text Legibility */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#07172B]/90 via-[#0A1F38]/40 to-[#0A1F38]/25"
          aria-hidden="true"
        />

        {/* Architectural Blueprint Grid Overlay with Subtle Brand Green Accents */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="blueprint-grid"
              width="72"
              height="72"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 72 0 L 0 0 0 72"
                fill="none"
                stroke="#4A739C"
                strokeWidth="0.6"
                strokeOpacity="0.45"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#blueprint-grid)" />
          {/* Subtle Green Accent Guide Lines */}
          <line
            x1="15%"
            y1="0"
            x2="15%"
            y2="100%"
            stroke="#7AC143"
            strokeWidth="0.8"
            strokeOpacity="0.55"
          />
          <line
            x1="84%"
            y1="0"
            x2="84%"
            y2="100%"
            stroke="#7AC143"
            strokeWidth="0.8"
            strokeOpacity="0.45"
          />
          <line
            x1="0"
            y1="22%"
            x2="100%"
            y2="22%"
            stroke="#7AC143"
            strokeWidth="0.8"
            strokeOpacity="0.5"
          />
          <line
            x1="0"
            y1="62%"
            x2="100%"
            y2="62%"
            stroke="#4A739C"
            strokeWidth="0.8"
            strokeOpacity="0.4"
          />
        </svg>

        {/* Bottom-Left Editorial Copy */}
        <div className="relative z-10 max-w-lg">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7AC143]">
            Unified Operations Desk
          </div>
          <h2 className="mt-3 text-4xl xl:text-[42px] font-bold tracking-tight text-white leading-[1.12]">
            Every Message.
            <br />
            One Operations Inbox.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            WhatsApp messages, voice notes, and deposit slips routed across all
            six departments.
          </p>
        </div>
      </aside>
    </div>
  );
}