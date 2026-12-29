"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, fetchMe, getToken, login } from "@/lib/api";
import { cx } from "@/lib/utils";
import type { Role } from "@/lib/types";

const DEMO_PASSWORD = "HarborDemo123!";

type TestAccount = { company: "Company A" | "Company B"; role: Role; email: string; label: string };
const TEST_ACCOUNTS: TestAccount[] = [
  { company: "Company A", role: "ADMIN", email: "admin@company-a.harbor.test", label: "Admin" },
  { company: "Company A", role: "AGENT", email: "agent@company-a.harbor.test", label: "Agent" },
  { company: "Company A", role: "CUSTOMER", email: "customer@company-a.harbor.test", label: "Customer" },
  { company: "Company B", role: "ADMIN", email: "admin@company-b.harbor.test", label: "Admin" },
  { company: "Company B", role: "AGENT", email: "agent@company-b.harbor.test", label: "Agent" },
  { company: "Company B", role: "CUSTOMER", email: "customer@company-b.harbor.test", label: "Customer" },
];
const EXTRA_ACCOUNT: TestAccount = {
  company: "Company A",
  role: "CUSTOMER",
  email: "customer2@company-a.harbor.test",
  label: "Customer (2nd)",
};

function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <svg className={cx("shrink-0 text-surface", large ? "h-11 w-11" : "h-8 w-8")} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M6 12C6 9.79086 7.79086 8 10 8H11.5V18.5C11.5 22.0899 14.4101 25 18 25C21.5899 25 24.5 22.0899 24.5 18.5V8H26C28.2091 8 30 9.79086 30 12V18.5C30 25.1274 24.6274 30.5 18 30.5C11.3726 30.5 6 25.1274 6 18.5V12Z" fill="currentColor" />
        <circle className="text-coral" cx="18" cy="8.5" r="3" fill="currentColor" />
        <rect className="text-coral" x="15.5" y="13.5" width="5" height="8" rx="2.5" fill="currentColor" />
      </svg>
      <div className="flex flex-col gap-0.5">
        <span className="font-title text-title-lg font-bold leading-tight tracking-tight text-surface">Harbor Support</span>
        <span className="font-mono text-mono-sm tracking-wide text-surface/65">B2B Support Desk</span>
      </div>
    </div>
  );
}

/** Stitch login: centered split card — navy brand/quick-accounts panel + notched form panel. */
export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState(TEST_ACCOUNTS[0].email);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [toastDismissed, setToastDismissed] = useState(false);
  const [selected, setSelected] = useState<TestAccount>(TEST_ACCOUNTS[0]);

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

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(email, password);
      router.replace(user.role === "CUSTOMER" ? "/my-tickets" : "/tickets");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed. Check the API is running and try again.");
    } finally {
      // Always re-enable the button: if navigation fails or bounces back to
      // /login, the form must not stay permanently disabled.
      setBusy(false);
    }
  }

  // Selecting a demo account only prefills the (still editable) form fields.
  // Authentication happens solely via the Sign In button / form submission.
  function pick(account: TestAccount) {
    setSelected(account);
    setEmail(account.email);
    setPassword(DEMO_PASSWORD);
    setError(null);
  }

  const fieldsetCls =
    "rounded border border-outline bg-surface px-3.5 pb-3 pt-1 transition-colors duration-state-change focus-within:border-coral focus-within:ring-2 focus-within:ring-coral-container";
  const inputCls =
    "w-full border-0 bg-transparent p-0 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:outline-none focus:ring-0";

  return (
    <main className="flex min-h-screen flex-col bg-canvas text-on-canvas">
      <div className="flex flex-1 items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        <div className="grid w-full max-w-[1000px] overflow-hidden rounded-xl border border-outline-subtle bg-surface shadow-xl lg:grid-cols-12">
          {/* Left: navy brand panel + quick test accounts (Stitch) */}
          <section className="relative flex flex-col justify-between gap-8 overflow-hidden bg-on-canvas p-5 text-surface sm:p-8 lg:col-span-5 lg:p-card-pad">
            <div className="flex flex-col gap-6 lg:gap-8">
              <BrandMark large />
              <div className="flex flex-col gap-3.5">
                <div className="inline-flex items-center gap-2">
                  <span className="material-symbols-outlined text-body-md text-coral" aria-hidden="true">verified_user</span>
                  <span className="font-mono text-mono-sm uppercase tracking-widest text-surface/80">Multi-Company Isolation</span>
                </div>
                <h1 className="text-balance font-headline text-display-lg-mobile lg:text-display-lg">
                  Focused conversations, strict company boundaries
                </h1>
                <p className="text-body-md text-surface/75">
                  Every ticket queue, agent thread, and customer record stays isolated within its verified company workspace.
                </p>
              </div>
            </div>

            <div className="quick-accounts-glass flex flex-col gap-3.5 rounded-xl border border-surface/15 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-surface/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-body-md text-coral" aria-hidden="true">bolt</span>
                  <span className="font-mono text-mono-sm uppercase tracking-wider text-surface/85">Quick Test Accounts</span>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-surface/65">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                  DEMO DATA
                </span>
              </div>
              {(["Company A", "Company B"] as const).map((company) => (
                <div key={company} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded border border-surface/15 bg-surface/15 font-mono text-mono-sm font-bold text-surface" aria-hidden="true">
                        {company.slice(-1)}
                      </span>
                      <span className="font-label text-label-sm font-bold text-surface">{company}</span>
                    </div>
                    <span className="font-mono text-mono-sm text-surface/50">tenant-{company.slice(-1).toLowerCase()}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-surface/10 bg-on-canvas/70 p-1" role="group" aria-label={`${company} test accounts`}>
                    {TEST_ACCOUNTS.filter((a) => a.company === company).map((a) => {
                      const active = selected.email === a.email;
                      return (
                        <button
                          key={a.email}
                          type="button"
                          disabled={busy}
                          onClick={() => pick(a)}
                          title={a.email}
                          aria-pressed={active}
                          className={cx(
                            "rounded-md px-2 py-1.5 font-label text-label-sm transition-all duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:opacity-50",
                            active
                              ? "bg-coral font-bold text-on-coral shadow-sm"
                              : "text-surface/75 hover:bg-surface/10 hover:text-surface",
                          )}
                        >
                          {a.label}
                        </button>
                      );
                    })}
                  </div>
                  {company === "Company A" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => pick(EXTRA_ACCOUNT)}
                      title={EXTRA_ACCOUNT.email}
                      className={cx(
                        "self-start rounded-md px-2 py-1 font-label text-label-sm underline-offset-2 transition-colors hover:underline disabled:opacity-50",
                        selected.email === EXTRA_ACCOUNT.email ? "text-coral" : "text-surface/65 hover:text-surface",
                      )}
                    >
                      + Second customer (owner-isolation checks)
                    </button>
                  ) : null}
                </div>
              ))}
              <p className="font-mono text-mono-sm text-surface/50">Seeded password for all demo accounts: {DEMO_PASSWORD}</p>
            </div>
          </section>

          {/* Right: form panel (Stitch) */}
          <section className="flex flex-col justify-center gap-6 bg-surface p-5 sm:p-8 lg:col-span-7 lg:p-card-pad">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-headline text-title-lg lg:text-headline-md">Sign in to your workspace</h2>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-outline-subtle bg-surface-muted px-2.5 py-0.5 font-mono text-mono-sm text-on-surface-subtle">
                  <span className="material-symbols-outlined text-body-sm text-coral" aria-hidden="true">shield_lock</span>
                  JWT
                </span>
              </div>
              <p className="text-body-md text-on-surface-subtle">
                Use your company credentials, or select a demo account on the left to prefill the form — then click Sign in.
              </p>
            </div>

            {error ? (
              <div role="alert" className="flex items-start gap-3 rounded-md border border-error/25 bg-error-container px-4 py-3.5 text-on-error-container">
                <span className="material-symbols-outlined mt-0.5 shrink-0 text-title-lg text-error" aria-hidden="true">error</span>
                <div className="flex flex-col gap-0.5">
                  <h3 className="font-label text-label-lg text-on-error-container">Check your credentials</h3>
                  <p className="text-body-sm text-on-error-container">{error}</p>
                </div>
              </div>
            ) : null}

            <form className="flex flex-col gap-5" onSubmit={(e) => void submit(e)} noValidate>
              <fieldset className={fieldsetCls}>
                <legend className="px-1.5 font-label text-label-sm text-on-surface-subtle">Work email</legend>
                <label className="flex cursor-text items-center gap-2.5">
                  <span className="material-symbols-outlined pointer-events-none shrink-0 text-body-lg text-on-surface-subtle" aria-hidden="true">mail</span>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className={inputCls}
                  />
                </label>
              </fieldset>

              <div className="flex flex-col gap-1.5">
                <fieldset className={fieldsetCls}>
                  <legend className="px-1.5 font-label text-label-sm text-on-surface-subtle">
                    <label htmlFor="password-input">Password</label>
                  </legend>
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined pointer-events-none shrink-0 text-body-lg text-on-surface-subtle" aria-hidden="true">lock</span>
                    <input
                      id="password-input"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="inline-flex shrink-0 items-center justify-center rounded-md p-1 text-on-surface-subtle transition-colors hover:bg-surface-muted hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        {showPassword ? "visibility_off" : "visibility"}
                      </span>
                    </button>
                  </div>
                </fieldset>
                <span className="self-end text-body-sm text-on-surface-subtle">Server-verified against your company workspace</span>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="btn-world-class group mt-1 inline-flex w-full items-center justify-center gap-3 rounded-md border border-coral-hover bg-coral px-6 py-3 font-label text-label-lg text-on-coral transition-colors duration-state-change hover:bg-coral-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{busy ? "Signing in…" : "Sign in to workspace"}</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface/15 transition-all duration-state-change group-hover:translate-x-1 group-hover:bg-surface/25" aria-hidden="true">
                  <span className="material-symbols-outlined text-body-md">arrow_forward</span>
                </span>
              </button>
            </form>
          </section>
        </div>
      </div>

      <footer className="w-full px-6 py-4 text-center">
        <p className="text-body-sm text-on-surface-subtle">Harbor Support · Strict multi-company tenant isolation</p>
      </footer>

      {offline && !toastDismissed ? (
        <div className="fixed right-6 bottom-6 z-30 w-full max-w-sm">
          <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-warning/30 bg-warning-container px-4 py-3 text-on-warning-container shadow-sm">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined mt-0.5 shrink-0 text-title-lg text-warning" aria-hidden="true">cloud_off</span>
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-lg text-on-warning-container">API offline — disconnected</span>
                <span className="text-body-sm text-on-warning-container">Auth verification is paused until connection resumes.</span>
                <button
                  type="button"
                  onClick={() => setToastDismissed(true)}
                  className="mt-1 self-start font-label text-label-sm text-on-warning-container underline hover:opacity-80"
                >
                  Retry connection
                </button>
              </div>
            </div>
            <button type="button" aria-label="Dismiss offline status" onClick={() => setToastDismissed(true)} className="inline-flex items-center justify-center rounded-md p-1 text-on-warning-container hover:bg-surface/40">
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">close</span>
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
