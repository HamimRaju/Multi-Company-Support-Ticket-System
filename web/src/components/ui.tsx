"use client";

import type { ReactNode } from "react";
import { cx, formatDateTime, initials } from "@/lib/utils";
import type { Priority, Ticket, TicketStatus } from "@/lib/types";

export function Icon({ name, className }: { name: string; className?: string }) {
  return <span className={cx("material-symbols-outlined", className)}>{name}</span>;
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg className={cx("h-8 w-8 shrink-0", light ? "text-white" : "text-plum")} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M6 12C6 9.79086 7.79086 8 10 8H11.5V18.5C11.5 22.0899 14.4101 25 18 25C21.5899 25 24.5 22.0074 24.5 18.5V8H26C28.2091 8 30 9.79086 30 12V18.5C30 25.1274 24.6274 30.5 18 30.5C11.3726 30.5 6 25.1274 6 18.5V12Z" fill="currentColor" />
        <circle className="text-plum-container" cx="18" cy="8.5" r="3" fill="currentColor" />
        <rect className="text-plum-container" x="15.5" y="13.5" width="5" height="8" rx="2.5" fill="currentColor" />
      </svg>
      <span className={cx("font-title text-title-md font-bold tracking-tight", light ? "text-white" : "text-on-surface")}>Harbor Support</span>
    </span>
  );
}

const STATUS_TONE: Record<TicketStatus, string> = {
  OPEN: "border border-plum/25 bg-plum-subtle text-on-plum-container",
  IN_PROGRESS: "border border-warning/20 bg-warning-container text-on-warning-container",
  RESOLVED: "border border-success/20 bg-success-container text-on-success-container",
  CLOSED: "border border-outline-subtle bg-surface-muted text-on-surface-subtle",
};
const STATUS_DOT: Record<TicketStatus, string> = {
  OPEN: "bg-plum",
  IN_PROGRESS: "bg-warning",
  RESOLVED: "bg-success",
  CLOSED: "bg-on-surface-subtle",
};

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 font-label text-label-sm", STATUS_TONE[status], className)}>
      <span className={cx("h-1.5 w-1.5 rounded-full", STATUS_DOT[status])} />
      {status.replace("_", " ")}
    </span>
  );
}

const PRIORITY: Record<Priority, { icon: string; cls: string }> = {
  HIGH: { icon: "keyboard_double_arrow_up", cls: "font-bold text-error" },
  MEDIUM: { icon: "drag_handle", cls: "font-bold text-warning" },
  LOW: { icon: "keyboard_arrow_down", cls: "text-on-surface-subtle" },
};

export function PriorityLabel({ priority }: { priority: Priority }) {
  const p = PRIORITY[priority];
  return (
    <span className={cx("inline-flex items-center gap-1.5 font-label text-label-sm", p.cls)}>
      <Icon name={p.icon} className="text-body-md" />
      {priority}
    </span>
  );
}

export function SlaBadge({ ticket }: { ticket: Ticket }) {
  if (ticket.slaState === "LATE") {
    return (
      <span title={`First-response due ${formatDateTime(ticket.firstResponseDueAt)}`} className="inline-flex items-center gap-1.5 font-mono text-mono-sm font-bold text-error">
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-error opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-error" />
        </span>
        Late first response
      </span>
    );
  }
  if (ticket.slaState === "MET") {
    return (
      <span title={`Responded ${ticket.firstRespondedAt ? formatDateTime(ticket.firstRespondedAt) : ""} · due ${formatDateTime(ticket.firstResponseDueAt)}`} className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-on-surface-muted tabular-nums">
        <Icon name="check_circle" className="text-body-md text-success" />
        First response met
      </span>
    );
  }
  return (
    <span title={`First-response due ${formatDateTime(ticket.firstResponseDueAt)}`} className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-on-surface-muted tabular-nums">
      <Icon name="schedule" className="text-body-md text-warning" />
      Due {formatDateTime(ticket.firstResponseDueAt)}
    </span>
  );
}

export function Avatar({ name }: { name: string | null }) {
  if (!name) {
    return (
      <span className="inline-flex items-center gap-1.5 text-on-surface-subtle">
        <Icon name="person_off" className="text-body-md" />
        Unassigned
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-plum-subtle font-label text-label-sm text-plum">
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

export function EmptyState({ icon, title, hint }: { icon: string; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <Icon name={icon} className="text-display-lg text-on-surface-subtle" />
      <p className="font-title text-title-md font-bold">{title}</p>
      {hint ? <p className="max-w-sm text-body-sm text-on-surface-subtle">{hint}</p> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-error/30 bg-error-container px-4 py-3 text-on-error-container">
      <Icon name="error" className="text-body-lg" />
      <span className="min-w-0 flex-1 text-body-sm">{message}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="rounded-md bg-surface px-3 py-1.5 font-label text-label-sm text-on-surface">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-body-sm text-on-surface-subtle">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  "w-full rounded-md border border-outline bg-surface px-3 py-2.5 text-body-md text-on-surface outline-none focus:border-plum focus:ring-2 focus:ring-plum/25";

export const primaryBtnCls =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-plum px-4 py-2.5 font-label text-label-lg text-white transition-colors hover:bg-plum-hover disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryBtnCls =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-outline bg-surface px-4 py-2.5 font-label text-label-lg text-on-surface transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50";
