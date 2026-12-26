"use client";

import type { ReactNode } from "react";
import { cx, formatDurationShort, initials } from "@/lib/utils";
import type { Priority, Ticket, TicketStatus } from "@/lib/types";

export function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cx("material-symbols-outlined", className)} aria-hidden="true">
      {name}
    </span>
  );
}

/** Stitch brand mark: navy/currentColor glyph with coral dot + door accents. */
export function Logo({ light = false, subtitle = false }: { light?: boolean; subtitle?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg
        className={cx("h-8 w-8 shrink-0", light ? "text-surface" : "text-on-surface")}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
      >
        <path d="M6 12C6 9.79086 7.79086 8 10 8H11.5V18.5C11.5 22.0899 14.4101 25 18 25C21.5899 25 24.5 22.0899 24.5 18.5V8H26C28.2091 8 30 9.79086 30 12V18.5C30 25.1274 24.6274 30.5 18 30.5C11.3726 30.5 6 25.1274 6 18.5V12Z" fill="currentColor" />
        <circle className="text-coral" cx="18" cy="8.5" r="3" fill="currentColor" />
        <rect className="text-coral" x="15.5" y="13.5" width="5" height="8" rx="2.5" fill="currentColor" />
      </svg>
      <span className="flex flex-col gap-0.5">
        <span className={cx("font-title text-title-md font-bold tracking-tight leading-tight", light ? "text-surface" : "text-on-surface")}>
          Harbor Support
        </span>
        {subtitle ? (
          <span className={cx("font-mono text-mono-sm tracking-wide", light ? "text-surface/65" : "text-on-surface-subtle")}>
            B2B Support Desk
          </span>
        ) : null}
      </span>
    </span>
  );
}

export function CompanyBadge({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-outline-subtle bg-surface-muted px-3 py-1 font-label text-label-sm text-on-surface-muted">
      <Icon name="domain" className="text-body-md text-coral" />
      {name}
    </span>
  );
}

export function RolePill({ role }: { role: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-outline-subtle bg-coral-subtle px-2.5 py-0.5 font-label text-label-sm text-on-coral-container">
      {role}
    </span>
  );
}

const STATUS_STYLES: Record<TicketStatus, { cls: string; dot: string; label: string }> = {
  OPEN: { cls: "border-coral/20 bg-coral-subtle text-on-coral-container", dot: "bg-coral", label: "OPEN" },
  IN_PROGRESS: { cls: "border-warning/30 bg-warning-container/60 text-on-warning-container", dot: "bg-warning", label: "IN_PROGRESS" },
  RESOLVED: { cls: "border-success/30 bg-success-container text-on-success-container", dot: "bg-success", label: "RESOLVED" },
  CLOSED: { cls: "border-outline-subtle bg-surface-muted text-on-surface-muted", dot: "bg-on-surface-subtle", label: "CLOSED" },
};

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  const s = STATUS_STYLES[status];
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-label text-label-sm", s.cls, className)}>
      <span className={cx("h-1.5 w-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

const PRIORITY_STYLES: Record<Priority, string> = {
  HIGH: "border-error/25 bg-error-container text-on-error-container",
  MEDIUM: "border-warning/30 bg-warning-container/70 text-on-warning-container",
  LOW: "border-outline-subtle bg-surface-muted text-on-surface-muted",
};

export function PriorityPill({ priority, className }: { priority: Priority; className?: string }) {
  return (
    <span className={cx("inline-flex items-center rounded-full border px-2.5 py-0.5 font-label text-label-sm font-bold", PRIORITY_STYLES[priority], className)}>
      {priority}
    </span>
  );
}

/** Stitch SLA pill: breached (red) / due-soon (amber) / met (green), from server slaState + due instant. */
export function SlaPill({ ticket }: { ticket: Ticket }) {
  const due = new Date(ticket.firstResponseDueAt).getTime();
  const now = Date.now();
  if (ticket.slaState === "LATE") {
    return (
      <span title={`First-response due ${new Date(ticket.firstResponseDueAt).toUTCString()}`} className="inline-flex items-center gap-1.5 rounded-full bg-error-container px-2.5 py-0.5 font-label text-label-sm text-on-error-container">
        <span className="h-1.5 w-1.5 rounded-full bg-error" />
        Breached (-{formatDurationShort(now - due)})
      </span>
    );
  }
  if (ticket.slaState === "MET") {
    return (
      <span title={`First response ${ticket.firstRespondedAt ? new Date(ticket.firstRespondedAt).toUTCString() : ""} · due ${new Date(ticket.firstResponseDueAt).toUTCString()}`} className="inline-flex items-center gap-1.5 rounded-full bg-success-container px-2.5 py-0.5 font-label text-label-sm text-on-success-container">
        <Icon name="check_circle" className="text-body-sm" />
        First response met
      </span>
    );
  }
  const remaining = due - now;
  return (
    <span title={`First-response due ${new Date(ticket.firstResponseDueAt).toUTCString()}`} className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning-container/45 px-2.5 py-0.5 font-mono text-mono-sm font-bold text-on-warning-container">
      <Icon name="schedule" className="text-body-sm text-warning" />
      {remaining > 0 ? `Due in ${formatDurationShort(remaining)}` : "Due now"}
    </span>
  );
}

/** Back-compat wrappers for older call sites in rewritten screens. */
export function SlaBadge({ ticket }: { ticket: Ticket }) {
  return <SlaPill ticket={ticket} />;
}
export function PriorityLabel({ priority }: { priority: Priority }) {
  return <PriorityPill priority={priority} />;
}

export function Avatar({
  name,
  tone = "coral",
  size = "md",
}: {
  name: string | null;
  tone?: "coral" | "navy" | "slate" | "warning";
  size?: "sm" | "md";
}) {
  if (!name) {
    return (
      <span className="inline-flex items-center gap-2 text-on-surface-subtle">
        <span className={cx("inline-flex items-center justify-center rounded-full bg-surface-muted font-mono font-bold text-on-surface-subtle", size === "sm" ? "h-6 w-6 text-mono-sm" : "h-8 w-8 text-label-sm")}>
          —
        </span>
        Unassigned
      </span>
    );
  }
  const tones = {
    coral: "bg-coral text-on-coral",
    navy: "bg-on-canvas text-surface",
    slate: "bg-on-surface-muted text-surface",
    warning: "bg-surface/15 border border-surface/25 text-surface",
  } as const;
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-label font-bold", size === "sm" ? "h-6 w-6 text-mono-sm" : "h-8 w-8 text-label-sm", tones[tone])}>
        {initials(name)}
      </span>
      <span>{name}</span>
    </span>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-md bg-surface-muted" />
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, hint, children }: { icon: string; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-coral-subtle text-coral">
        <Icon name={icon} className="text-headline-md" />
      </div>
      <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
      {hint ? <p className="max-w-md text-body-md text-on-surface-subtle">{hint}</p> : null}
      {children}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-error/25 bg-error-container px-4 py-3.5 text-on-error-container">
      <Icon name="error" className="mt-0.5 shrink-0 text-title-lg text-error" />
      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        <span className="font-label text-label-lg text-on-error-container">Something went wrong</span>
        <span className="text-body-sm">{message}</span>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="shrink-0 rounded-md border border-error/30 bg-surface px-3.5 py-1.5 font-label text-label-sm text-on-error-container hover:bg-surface-muted">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-label text-label-lg text-on-surface">{label}</span>
      {children}
      {hint ? <span className="text-body-sm text-on-surface-subtle">{hint}</span> : null}
    </label>
  );
}

export const cardCls =
  "rounded-xl border border-outline-subtle bg-surface shadow-[0_1px_2px_rgba(11,18,33,0.04),0_8px_24px_-8px_rgba(11,18,33,0.07)]";

export const inputCls =
  "w-full rounded border border-outline bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:outline-none focus:ring-2 focus:ring-coral-container";

export const toolbarInputCls =
  "w-full rounded border border-outline bg-surface-subtle pl-9 pr-3 py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:bg-surface focus:border-coral focus:outline-none focus:ring-2 focus:ring-coral-container transition-colors duration-state-change";

export const selectCls =
  "rounded border border-outline bg-surface pl-3 py-2 pr-8 font-body text-body-sm text-on-surface focus:border-coral focus:outline-none focus:ring-2 focus:ring-coral-container";

export const primaryBtnCls =
  "btn-world-class group inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-coral-hover bg-coral px-5 py-2.5 font-label text-label-lg text-on-coral transition-colors duration-state-change ease-state-change hover:bg-coral-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryBtnCls =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-outline bg-surface px-4 py-2.5 font-label text-label-lg text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:cursor-not-allowed disabled:opacity-50";
