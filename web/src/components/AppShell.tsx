"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearToken, fetchMe, fetchMyCompany, getStoredUser } from "@/lib/api";
import { disconnectSocket, useSocketConnected } from "@/lib/socket";
import { CompanyBadge, Icon, Logo, RolePill } from "@/components/ui";
import { cx } from "@/lib/utils";
import type { CurrentUser } from "@/lib/types";

export const roleHome = (role: CurrentUser["role"]) =>
  role === "CUSTOMER" ? "/my-tickets" : "/tickets";

/** Stitch top shell: brand | company badge + role pill | nav tabs … live pill + logout. */
export default function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<CurrentUser | null | undefined>(undefined);
  const [companyName, setCompanyName] = useState<string>("");
  const live = useSocketConnected();

  useEffect(() => {
    let cancelled = false;
    const cached = getStoredUser();
    if (cached) setUser(cached);
    fetchMe()
      .then(async (me) => {
        if (cancelled) return;
        setUser(me);
        try {
          const company = await fetchMyCompany();
          if (!cancelled) setCompanyName(company.name);
        } catch {
          /* badge is decorative; identity already verified */
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearToken();
          disconnectSocket();
          router.replace("/login");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const logout = () => {
    clearToken();
    disconnectSocket();
    router.push("/login");
  };

  if (user === undefined) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-6" aria-label="Loading workspace">
        <div className="h-10 w-56 animate-pulse rounded-md bg-surface-muted" />
        <div className="mt-6 h-64 animate-pulse rounded-xl bg-surface-muted" />
      </div>
    );
  }
  if (!user) return null;

  const nav = [
    ...(user.role === "CUSTOMER"
      ? [{ href: "/my-tickets", label: "My Tickets", icon: "confirmation_number" }]
      : [{ href: "/tickets", label: "Queue", icon: "inbox" }]),
    ...(user.role === "ADMIN"
      ? [{ href: "/agents", label: "Agents", icon: "group" }]
      : []),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-on-canvas">
      <header className="w-full border-b border-outline-subtle bg-surface px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 items-center gap-5">
            <Link href={roleHome(user.role)} aria-label="Harbor Support home" className="shrink-0">
              <Logo />
            </Link>
            <div className="hidden h-5 w-px bg-outline-subtle lg:block" aria-hidden="true" />
            <div className="hidden items-center gap-2 md:flex">
              {companyName ? <CompanyBadge name={companyName} /> : null}
              <RolePill role={user.role} />
            </div>
            <div className="hidden h-5 w-px bg-outline-subtle lg:block" aria-hidden="true" />
            <nav aria-label="Workspace navigation" className="hidden items-center gap-1 md:flex">
              {nav.map((item) => {
                const active = pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3.5 py-2 font-label text-label-lg transition-colors duration-state-change",
                      active
                        ? "bg-coral-subtle text-on-coral-container"
                        : "text-on-surface-muted hover:bg-surface-muted hover:text-on-surface",
                    )}
                  >
                    <Icon name={item.icon} className={cx("text-body-lg", active && "text-coral")} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <span
              role="status"
              title={live ? "Live socket connected" : "Live socket reconnecting"}
              className={cx(
                "inline-flex items-center gap-2 rounded-full px-3 py-1 font-label text-label-sm transition-colors duration-state-change",
                live ? "bg-success-container text-on-success-container" : "bg-warning-container text-on-warning-container",
              )}
            >
              <span className={cx("h-2 w-2 rounded-full", live ? "bg-success" : "bg-warning")} aria-hidden="true" />
              {live ? "Live socket" : "Reconnecting…"}
            </span>
            <span className="hidden text-body-sm text-on-surface-subtle xl:block" title={user.email}>
              {user.name}
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-outline bg-surface px-4 py-2 font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral"
            >
              <Icon name="logout" className="text-body-lg text-on-surface-muted" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>

          {/* Mobile nav row (Stitch mobile header stacks nav under the brand row) */}
          <nav aria-label="Workspace navigation" className="flex w-full items-center gap-1 md:hidden">
            {companyName ? <CompanyBadge name={companyName} /> : null}
            <RolePill role={user.role} />
            {nav.map((item) => {
              const active = pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-2 font-label text-label-sm",
                    active ? "bg-coral-subtle text-on-coral-container" : "text-on-surface-muted hover:bg-surface-muted",
                  )}
                >
                  <Icon name={item.icon} className={cx("text-body-md", active && "text-coral")} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {!live ? (
        <div className="w-full border-b border-warning/30 bg-warning-container px-6 py-2.5">
          <div className="mx-auto flex max-w-7xl items-center gap-2.5 text-on-warning-container">
            <Icon name="sync_problem" className="shrink-0 text-title-md text-warning" />
            <span className="font-label text-label-lg">Reconnecting — showing cached data</span>
            <span className="hidden text-body-sm sm:inline">Real-time updates resume automatically; pages refresh on reconnect.</span>
          </div>
        </div>
      ) : null}

      <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
