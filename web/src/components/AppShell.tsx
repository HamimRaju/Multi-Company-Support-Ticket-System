"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearToken, fetchMe, fetchMyCompany, getStoredUser } from "@/lib/api";
import { disconnectSocket, useSocketConnected } from "@/lib/socket";
import { Icon, Logo } from "@/components/ui";
import { cx } from "@/lib/utils";
import type { CurrentUser } from "@/lib/types";

export const roleHome = (role: CurrentUser["role"]) =>
  role === "CUSTOMER" ? "/my-tickets" : "/tickets";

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
          /* company name is decorative; identity already verified */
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
      <div className="mx-auto max-w-6xl px-4 py-8" aria-label="Loading workspace">
        <div className="h-10 w-56 animate-pulse rounded-md bg-surface-muted" />
        <div className="mt-6 h-64 animate-pulse rounded-xl bg-surface-muted" />
      </div>
    );
  }
  if (!user) return null;

  const nav = [
    ...(user.role === "CUSTOMER"
      ? [{ href: "/my-tickets", label: "My Tickets", icon: "confirmation_number" }]
      : [{ href: "/tickets", label: "Ticket Queue", icon: "inbox" }]),
    ...(user.role === "ADMIN"
      ? [{ href: "/agents", label: "Agents", icon: "group" }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-outline-subtle bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link href={roleHome(user.role)} aria-label="Harbor Support home">
            <Logo />
          </Link>
          <nav className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-1" aria-label="Primary">
            {nav.map((item) => {
              const active = pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cx(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-2 font-label text-label-sm",
                    active ? "bg-plum-subtle text-plum" : "text-on-surface-subtle hover:bg-surface-muted",
                  )}
                >
                  <Icon name={item.icon} className="text-body-md" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className={cx("hidden items-center gap-1.5 text-body-sm sm:inline-flex", live ? "text-success" : "text-warning")} title={live ? "Live updates connected" : "Live updates disconnected"}>
              <span className={cx("h-2 w-2 rounded-full", live ? "bg-success" : "bg-warning")} />
              {live ? "Live" : "Reconnecting…"}
            </span>
            <div className="text-right leading-tight">
              <p className="font-label text-label-sm">{user.name}</p>
              <p className="text-body-sm text-on-surface-subtle">
                {[companyName, user.role.replace("_", " ")].filter(Boolean).join(" · ")}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-outline px-3 py-2 font-label text-label-sm hover:bg-surface-muted"
            >
              <Icon name="logout" className="text-body-md" />
              Log out
            </button>
          </div>
        </div>
        {!live ? (
          <p className="border-t border-warning/30 bg-warning-container px-4 py-2 text-center text-body-sm text-on-warning-container sm:px-6">
            Live updates are disconnected — the page will reconnect automatically and refresh on new events.
          </p>
        ) : null}
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
