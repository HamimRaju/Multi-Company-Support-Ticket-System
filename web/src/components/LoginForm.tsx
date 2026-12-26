"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, fetchMe, getToken, login } from "@/lib/api";
import { Icon, Logo, primaryBtnCls } from "@/components/ui";
import { cx } from "@/lib/utils";
import type { Role } from "@/lib/types";

const DEMO_PASSWORD = "HarborDemo123!";

const TEST_ACCOUNTS: { company: string; label: string; email: string; role: Role }[] = [
  { company: "Company A", label: "Admin A", email: "admin@company-a.harbor.test", role: "ADMIN" },
  { company: "Company A", label: "Agent A", email: "agent@company-a.harbor.test", role: "AGENT" },
  { company: "Company A", label: "Customer A", email: "customer@company-a.harbor.test", role: "CUSTOMER" },
  { company: "Company A", label: "Customer A2", email: "customer2@company-a.harbor.test", role: "CUSTOMER" },
  { company: "Company B", label: "Admin B", email: "admin@company-b.harbor.test", role: "ADMIN" },
  { company: "Company B", label: "Agent B", email: "agent@company-b.harbor.test", role: "AGENT" },
  { company: "Company B", label: "Customer B", email: "customer@company-b.harbor.test", role: "CUSTOMER" },
];

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState(TEST_ACCOUNTS[0].email);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if (getToken()) {
      fetchMe()
        .then((u) => router.replace(u.role === "CUSTOMER" ? "/my-tickets" : "/tickets"))
        .catch(() => undefined);
    }
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [router]);

  async function submit(e?: React.FormEvent, override?: { email: string; password: string }) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(override?.email ?? email, override?.password ?? password);
      router.replace(user.role === "CUSTOMER" ? "/my-tickets" : "/tickets");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Sign-in failed. Check the API is running and try again.",
      );
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen lg:grid-cols-[420px_1fr]">
      <aside className="hidden bg-plum p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div>
          <Logo light />
          <p className="mt-10 font-headline text-display-lg leading-tight">
            Every company in its own harbour.
          </p>
          <p className="mt-4 max-w-sm text-body-md text-white/80">
            Strict multi-tenant isolation on every request, socket room, and
            download — with SLA-aware queues for support teams.
          </p>
        </div>
        <p className="text-body-sm text-white/60">
          Harbor Support · Demo workspace with fictional data only.
        </p>
      </aside>

      <section className="flex items-center justify-center bg-canvas px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden">
            <Logo />
          </div>
          {offline ? (
            <div role="alert" className="mb-4 flex items-center gap-2 rounded-md border border-warning/40 bg-warning-container px-4 py-3 text-body-sm text-on-warning-container">
              <Icon name="wifi_off" className="text-body-lg" />
              You appear to be offline. Sign-in will fail until the connection returns.
            </div>
          ) : null}
          <h1 className="font-headline text-headline-md">Sign in to your workspace</h1>
          <p className="mt-1 text-body-sm text-on-surface-subtle">
            Use your company email, or pick a seeded test login below.
          </p>

          <form className="mt-6 space-y-4" onSubmit={(e) => void submit(e)}>
            <label className="block">
              <span className="mb-1 block font-label text-label-sm">Email</span>
              <input
                required
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-outline bg-surface px-3 py-2.5 outline-none focus:border-plum focus:ring-2 focus:ring-plum/25"
                placeholder="you@your-company.test"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-label text-label-sm">Password</span>
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-outline bg-surface px-3 py-2.5 outline-none focus:border-plum focus:ring-2 focus:ring-plum/25"
              />
            </label>
            {error ? (
              <div role="alert" className="rounded-md border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
                {error}
              </div>
            ) : null}
            <button type="submit" disabled={busy} className={cx(primaryBtnCls, "w-full")}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="mt-8 border-t border-outline-subtle pt-6">
            <p className="font-label text-label-sm text-on-surface-subtle">
              TEST LOGINS — fictional demo accounts (password {DEMO_PASSWORD})
            </p>
            <div className="mt-3 space-y-4">
              {(["Company A", "Company B"] as const).map((company) => (
                <div key={company}>
                  <p className="mb-2 font-label text-label-sm">{company}</p>
                  <div className="flex flex-wrap gap-2">
                    {TEST_ACCOUNTS.filter((a) => a.company === company).map((a) => (
                      <button
                        key={a.email}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEmail(a.email);
                          setPassword(DEMO_PASSWORD);
                          void submit(undefined, { email: a.email, password: DEMO_PASSWORD });
                        }}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-outline bg-surface px-3 py-2 text-body-sm hover:border-plum hover:text-plum disabled:opacity-50"
                        title={a.email}
                      >
                        <Icon name={a.role === "CUSTOMER" ? "person" : a.role === "ADMIN" ? "admin_panel_settings" : "support_agent"} className="text-body-md" />
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
