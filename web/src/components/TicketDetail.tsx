"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ApiError,
  downloadAttachment,
  fetchMyCompany,
  getActivity,
  getMessages,
  getStoredUser,
  getTicket,
  listAgents,
  patchAssignee,
  patchPriority,
  patchStatus,
  postNote,
  postReply,
} from "@/lib/api";
import { getSocket, useSocketConnected } from "@/lib/socket";
import {
  Avatar,
  ErrorBanner,
  Icon,
  PriorityPill,
  SlaPill,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime, formatFileSize, formatTime, initials } from "@/lib/utils";
import type {
  ActivityEntry,
  Agent,
  CurrentUser,
  Message,
  Priority,
  Ticket,
  TicketStatus,
} from "@/lib/types";

const NEXT_STATUS: Partial<Record<TicketStatus, TicketStatus>> = {
  OPEN: "IN_PROGRESS",
  IN_PROGRESS: "RESOLVED",
  RESOLVED: "CLOSED",
};
const STAFF_LABEL: Record<string, string> = {
  AGENT: "Support Agent",
  ADMIN: "Admin",
  CUSTOMER: "Customer",
};

const selectCls =
  "w-full rounded-lg border border-outline bg-surface-subtle px-3 py-2 font-body text-body-md text-on-surface transition-all focus:border-coral focus:bg-surface focus:outline-none focus:ring-2 focus:ring-coral-container disabled:opacity-50";

function MessageCard({ message, attachmentRow }: { message: Message; attachmentRow?: React.ReactNode }) {
  const internal = message.kind === "INTERNAL";
  const role = message.authorRole ?? "CUSTOMER";
  if (internal) {
    return (
      <article className="overflow-hidden rounded-xl border border-on-surface-muted border-l-4 border-l-warning bg-on-surface-muted text-surface shadow-[0_4px_18px_-6px_rgba(51,65,85,0.28)]">
        <div className="flex items-center justify-between gap-3 border-b border-surface/15 bg-on-canvas/10 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <Avatar name={message.authorDisplayName} tone="warning" />
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-title text-title-md font-bold text-surface">{message.authorDisplayName}</span>
              <span className="inline-flex items-center gap-1 rounded-md border border-warning-container/40 bg-warning-container/15 px-2.5 py-0.5 font-mono text-mono-sm font-bold tracking-wider text-warning-container uppercase">
                <Icon name="lock" className="text-body-sm" /> Internal only
              </span>
            </div>
          </div>
          <span className="shrink-0 font-mono text-mono-sm text-surface/75">{formatTime(message.createdAt)}</span>
        </div>
        <div className="p-5">
          <p className="text-body-md leading-relaxed whitespace-pre-wrap text-surface/95">{message.body}</p>
          {attachmentRow}
        </div>
      </article>
    );
  }
  const isAgent = role === "AGENT" || role === "ADMIN";
  return (
    <article
      className={cx(
        "overflow-hidden rounded-xl border border-outline-subtle bg-surface shadow-[0_1px_2px_rgba(11,18,33,0.04),0_6px_18px_-6px_rgba(11,18,33,0.06)]",
        isAgent && "border-l-4 border-l-coral",
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-outline-subtle bg-surface-subtle px-5 py-3.5">
        <div className="flex items-center gap-3">
          <Avatar name={message.authorDisplayName} tone={isAgent ? "coral" : "navy"} />
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-title text-title-md font-bold text-on-surface">{message.authorDisplayName}</span>
            {isAgent ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-coral/35 bg-surface px-2 py-0.5 font-mono text-mono-sm font-bold text-coral">
                <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />
                {STAFF_LABEL[role]}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-outline bg-surface px-2 py-0.5 font-mono text-mono-sm text-on-surface-muted">
                Customer
              </span>
            )}
          </div>
        </div>
        <span className="shrink-0 font-mono text-mono-sm text-on-surface-subtle">{formatTime(message.createdAt)}</span>
      </div>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-body-md leading-relaxed whitespace-pre-wrap text-on-surface">{message.body}</p>
        {attachmentRow}
      </div>
    </article>
  );
}

/** Stitch ticket detail: title bar, conversation cards + sticky composer, workflow/audit rail. */
export default function TicketDetail({ id }: { id: string }) {
  const ticketId = Number(id);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [mode, setMode] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showRail, setShowRail] = useState(true);
  const [socketDenied, setSocketDenied] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const live = useSocketConnected();

  const loadAll = useCallback(async () => {
    if (!Number.isInteger(ticketId) || ticketId < 1) return;
    try {
      const [t, msgs, act] = await Promise.all([getTicket(ticketId), getMessages(ticketId), getActivity(ticketId)]);
      setTicket(t);
      setMessages(msgs);
      setActivity(act);
      setNotFound(false);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setNotFound(true);
      else setError(err instanceof ApiError ? err.message : "Failed to load this ticket.");
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    setUser(getStoredUser());
    void loadAll();
    fetchMyCompany().then((c) => setCompanyName(c.name)).catch(() => undefined);
  }, [loadAll]);

  useEffect(() => {
    if (user && user.role !== "CUSTOMER") {
      listAgents().then(setAgents).catch(() => setAgents([]));
    }
  }, [user]);

  useEffect(() => {
    if (!user || !Number.isInteger(ticketId)) return;
    const socket = getSocket();
    const subscribe = () => {
      socket.emit("subscribe:ticket", { ticketId }, (ack: { ok?: boolean } | undefined) => {
        setSocketDenied(ack?.ok !== true);
      });
    };
    const refresh = () => {
      void loadAll().then(() => setSyncedAt(new Date().toISOString()));
    };
    socket.on("connect", subscribe);
    socket.on("ticket:updated", refresh);
    socket.on("ticket:staff-updated", refresh);
    if (socket.connected) subscribe();
    return () => {
      socket.off("connect", subscribe);
      socket.off("ticket:updated", refresh);
      socket.off("ticket:staff-updated", refresh);
      socket.emit("unsubscribe:ticket", { ticketId });
    };
  }, [user, ticketId, loadAll]);

  if (loading) {
    return (
      <div className="flex flex-col gap-4" aria-label="Loading ticket">
        <div className="h-16 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-56 animate-pulse rounded-xl bg-surface-muted" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="card-shadow rounded-xl border border-outline-subtle bg-surface px-6 py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-coral-subtle text-coral">
          <span className="material-symbols-outlined text-headline-md" aria-hidden="true">search_off</span>
        </div>
        <h1 className="mt-3 font-title text-title-lg text-on-surface">Ticket not found</h1>
        <p className="mx-auto mt-1 max-w-md text-body-md text-on-surface-subtle">
          This ticket does not exist in your workspace, or it belongs to someone else. Cross-company links always return “not found”.
        </p>
        <Link href={user?.role === "CUSTOMER" ? "/my-tickets" : "/tickets"} className="mt-4 inline-block font-label text-label-lg text-coral underline">
          Back to your tickets
        </Link>
      </div>
    );
  }

  if (!ticket) {
    return error ? <ErrorBanner message={error} onRetry={() => void loadAll()} /> : null;
  }

  const isStaff = user?.role === "AGENT" || user?.role === "ADMIN";
  const isAgent = user?.role === "AGENT";
  const closed = ticket.status === "CLOSED";
  const nextStatus = NEXT_STATUS[ticket.status];
  const backHref = user?.role === "CUSTOMER" ? "/my-tickets" : "/tickets";

  async function runAction(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
      await loadAll();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "That change was rejected.");
      await loadAll();
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setActionError(null);
    try {
      if (mode === "INTERNAL") await postNote(ticketId, draft.trim());
      else await postReply(ticketId, draft.trim());
      setDraft("");
      await loadAll();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not send.");
    } finally {
      setSending(false);
    }
  }

  const attachmentRow = ticket.attachment ? (
    <div className="flex items-center justify-between gap-3 rounded-md border border-outline-subtle bg-surface-subtle px-3.5 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="material-symbols-outlined shrink-0 text-title-md text-coral" aria-hidden="true">description</span>
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-label text-label-sm font-bold text-on-surface">{ticket.attachment.safeName}</span>
          <span className="shrink-0 font-mono text-mono-sm text-on-surface-subtle">{formatFileSize(ticket.attachment.size)}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void downloadAttachment(ticket.id, ticket.attachment!.safeName).catch((e) => setActionError(e instanceof Error ? e.message : "Download failed."))}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-outline bg-surface px-3 py-1 font-label text-label-sm text-on-surface transition-colors duration-state-change hover:bg-surface-muted"
      >
        <span className="material-symbols-outlined text-body-md text-on-surface-muted" aria-hidden="true">download</span>
        Download
      </button>
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Stitch title bar */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-outline-subtle bg-surface px-5 py-4 shadow-[0_1px_2px_rgba(11,18,33,0.04)]">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <Link href={backHref} className="inline-flex items-center gap-1 rounded-md font-label text-label-sm text-on-surface-muted transition-colors duration-state-change hover:text-on-surface">
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">arrow_back</span>
              Back to Queue
            </Link>
            <span className="text-outline" aria-hidden="true">/</span>
            <span className="font-mono text-mono-sm font-bold text-on-coral-container">#{ticket.id}</span>
            <StatusBadge status={ticket.status} />
            <PriorityPill priority={ticket.priority} />
            <SlaPill ticket={ticket} />
          </div>
          <h1 className="font-headline text-headline-md break-words text-on-surface">{ticket.title}</h1>
          <p className="text-body-sm text-on-surface-subtle">
            Opened by {ticket.customerDisplayName} · Created {formatDateTime(ticket.createdAt)}
            {ticket.assigneeDisplayName ? ` · Assigned to ${ticket.assigneeDisplayName}` : " · Unassigned"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className={cx("inline-flex items-center gap-2 rounded-full px-3 py-1 font-label text-label-sm", live ? "bg-success-container text-on-success-container" : "bg-warning-container text-on-warning-container")}>
            <span className={cx("h-2 w-2 rounded-full", live ? "bg-success" : "bg-warning")} aria-hidden="true" />
            {live ? "Live Socket.IO" : "Reconnecting…"}
          </span>
          {isStaff ? (
            <button
              type="button"
              onClick={() => setShowRail((v) => !v)}
              aria-expanded={showRail}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-outline bg-surface px-4 py-2 font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none"
            >
              <span className="material-symbols-outlined text-body-lg text-on-surface-muted" aria-hidden="true">dock_to_left</span>
              Activity
            </button>
          ) : null}
        </div>
      </div>

      {socketDenied ? (
        <p className="rounded-md border border-warning/40 bg-warning-container px-4 py-2.5 text-body-sm text-on-warning-container">
          Live updates were denied for this ticket. The conversation still loads over the secure API.
        </p>
      ) : null}
      {syncedAt && live ? (
        <div className="flex items-center justify-between rounded-md border border-success/30 bg-success-container px-4 py-2 text-on-success-container">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-body-lg text-success" aria-hidden="true">sync</span>
            <span className="font-label text-label-sm">New replies synced</span>
            <span className="text-body-sm">Updated {formatTime(syncedAt)} via live refetch</span>
          </div>
          <button type="button" aria-label="Dismiss sync notice" onClick={() => setSyncedAt(null)} className="rounded-md p-1 hover:bg-surface/60">
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">close</span>
          </button>
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={() => void loadAll()} /> : null}
      {actionError ? (
        <div role="alert" className="flex items-start gap-3 rounded-md border border-error/25 bg-error-container px-4 py-3.5 text-on-error-container">
          <span className="material-symbols-outlined mt-0.5 shrink-0 text-title-lg text-error" aria-hidden="true">error</span>
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-lg">Sync failed</span>
            <span className="text-body-sm">{actionError} Your draft is preserved below.</span>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Conversation column */}
        <section aria-label="Ticket conversation" className={cx("flex flex-col gap-4", showRail && isStaff ? "lg:col-span-8" : "lg:col-span-12")}>
          <div className="card-shadow flex items-center justify-between gap-3 rounded-xl border border-outline-subtle bg-surface px-5 py-3.5">
            <p className="min-w-0 truncate text-body-sm text-on-surface-subtle">
              <span className="font-bold text-on-surface">Description:</span> {ticket.description}
            </p>
          </div>

          {messages.length === 0 ? (
            <div className="card-shadow rounded-xl border border-outline-subtle bg-surface px-6 py-12 text-center">
              <p className="font-title text-title-md font-bold text-on-surface">No messages yet</p>
              <p className="mt-1 text-body-sm text-on-surface-subtle">Replies will appear here live in every open browser.</p>
            </div>
          ) : (
            messages.map((m, i) => (
              <MessageCard key={m.id} message={m} attachmentRow={i === 0 ? attachmentRow : undefined} />
            ))
          )}
          {messages.length > 0 && attachmentRow ? null : null}
          {ticket.attachment && messages.length === 0 ? <div className="card-shadow rounded-xl border border-outline-subtle bg-surface p-4">{attachmentRow}</div> : null}

          {closed ? (
            <div className="sticky bottom-4 flex items-center gap-3 rounded-lg border border-outline bg-surface-muted p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-outline-subtle bg-surface text-on-surface-muted">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">lock</span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-lg text-on-surface">Ticket is closed — replies and notes are disabled</span>
                <span className="text-body-sm text-on-surface-subtle">Reopen the ticket in the workflow rail to resume conversation.</span>
              </div>
            </div>
          ) : user?.role === "ADMIN" ? (
            <div className="sticky bottom-4 rounded-lg border border-outline-subtle bg-surface p-4 text-body-sm text-on-surface-subtle">
              Admins manage workflow, priority and assignment here. Public replies and internal notes are posted by agents.
            </div>
          ) : (
            <form id="composer-card" onSubmit={(e) => void send(e)} className="sticky bottom-4 flex flex-col gap-3 rounded-lg border border-outline-subtle bg-surface p-4 shadow-[0_8px_24px_-8px_rgba(11,18,33,0.12)]">
              {isAgent ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 rounded-full border border-outline-subtle bg-surface-muted p-0.5" role="tablist" aria-label="Reply mode">
                    <button
                      type="button" role="tab" aria-selected={mode === "PUBLIC"} onClick={() => setMode("PUBLIC")}
                      className={cx("rounded-full px-3.5 py-1 font-label text-label-sm transition-colors duration-state-change", mode === "PUBLIC" ? "bg-coral text-on-coral" : "text-on-surface-muted hover:text-on-surface")}
                    >
                      Public Reply
                    </button>
                    <button
                      type="button" role="tab" aria-selected={mode === "INTERNAL"} onClick={() => setMode("INTERNAL")}
                      className={cx("inline-flex items-center gap-1 rounded-full px-3.5 py-1 font-label text-label-sm transition-colors duration-state-change", mode === "INTERNAL" ? "bg-on-surface-muted text-surface" : "text-on-surface-muted hover:text-on-surface")}
                    >
                      <span className="material-symbols-outlined text-body-sm" aria-hidden="true">lock</span>
                      Internal Note (Staff only)
                    </button>
                  </div>
                  <span className="text-body-sm text-on-surface-subtle">
                    {mode === "PUBLIC" ? `Visible to ${ticket.customerDisplayName} & staff` : "Never shown to the customer"}
                  </span>
                </div>
              ) : (
                <p className="text-body-sm text-on-surface-subtle">Visible to Harbor Support & you. {ticket.status === "RESOLVED" ? "Sending a reply will reopen this ticket." : ""}</p>
              )}
              <textarea
                id="composer-textarea"
                rows={3}
                maxLength={5000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={mode === "INTERNAL" ? "Write a staff-only internal note…" : `Write a public reply to ${ticket.customerDisplayName}...`}
                aria-label="Message composer"
                className="w-full rounded border border-outline bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:ring-2 focus:ring-coral-container focus:outline-none"
              />
              <div className="flex items-center justify-between gap-3">
                <span className={cx("font-mono text-mono-sm tabular-nums", draft.length > 5000 ? "text-error" : "text-on-surface-subtle")}>
                  {draft.length.toLocaleString()} / 5,000
                </span>
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="btn-world-class inline-flex items-center justify-center gap-2 rounded-md bg-coral px-5 py-2.5 font-label text-label-lg text-on-coral transition-colors duration-state-change hover:bg-coral-hover focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">send</span>
                  {sending ? "Sending…" : mode === "INTERNAL" ? "Add Internal Note" : "Send Public Reply"}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Right rail (staff) / history (customer) */}
        {isStaff && showRail ? (
          <aside aria-label="Ticket workflow and audit log" className="flex flex-col gap-4 lg:col-span-4">
            <div className="flex flex-col gap-4 rounded-xl border border-outline-subtle bg-surface p-5 shadow-[0_1px_2px_rgba(11,18,33,0.04)]">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-body-md text-on-surface-subtle" aria-hidden="true">tune</span>
                  <h2 className="font-title text-title-md font-bold text-on-surface">Workflow</h2>
                </div>
                {companyName ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-outline-subtle bg-surface-subtle px-2 py-0.5 font-mono text-mono-sm text-on-surface-muted">
                    <span className="material-symbols-outlined text-body-sm" aria-hidden="true">domain</span>
                    {companyName}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-on-surface-muted">Status</span>
                  <select
                    value={ticket.status}
                    disabled={closed || !nextStatus}
                    onChange={(e) => void runAction(() => patchStatus(ticketId, e.target.value))}
                    className={selectCls}
                    aria-label="Change status"
                  >
                    <option value={ticket.status}>{ticket.status.replace("_", " ")}</option>
                    {nextStatus ? <option value={nextStatus}>{nextStatus.replace("_", " ")}</option> : null}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-on-surface-muted">Priority</span>
                  <select
                    value={ticket.priority}
                    onChange={(e) => void runAction(() => patchPriority(ticketId, e.target.value))}
                    className={selectCls}
                    aria-label="Change priority"
                  >
                    {(["HIGH", "MEDIUM", "LOW"] as Priority[]).map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-on-surface-muted">Assignee</span>
                  {companyName ? <span className="font-mono text-mono-sm text-on-surface-subtle">{companyName}</span> : null}
                </span>
                <select
                  value={ticket.assigneeId ?? ""}
                  onChange={(e) => void runAction(() => patchAssignee(ticketId, e.target.value ? Number(e.target.value) : null))}
                  className={selectCls}
                  aria-label="Change assignee"
                >
                  <option value="">Unassigned — No owner</option>
                  {agents.filter((a) => a.active).map((a) => (
                    <option key={a.id} value={a.id}>{a.name} · Agent</option>
                  ))}
                </select>
              </label>

              <dl className="flex flex-col gap-2 border-t border-outline-subtle pt-3 text-body-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-on-surface-subtle">Customer</dt>
                  <dd className="font-bold text-on-surface">{ticket.customerDisplayName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-on-surface-subtle">First-response due</dt>
                  <dd className="font-mono text-mono-sm text-on-surface">{formatDateTime(ticket.firstResponseDueAt)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-on-surface-subtle">First responded</dt>
                  <dd className="font-mono text-mono-sm text-on-surface">{ticket.firstRespondedAt ? formatDateTime(ticket.firstRespondedAt) : "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-on-surface-subtle">SLA</dt>
                  <dd><SlaPill ticket={ticket} /></dd>
                </div>
              </dl>
            </div>

            <AuditCard activity={activity} />
          </aside>
        ) : null}

        {!isStaff ? (
          <aside aria-label="Ticket history" className="lg:col-span-4">
            <AuditCard activity={activity} />
          </aside>
        ) : null}
      </div>
    </div>
  );
}

function AuditCard({ activity }: { activity: ActivityEntry[] }) {
  const dotFor = (field: string) =>
    field === "status" ? "bg-coral" : field === "priority" ? "bg-warning" : "bg-on-surface-subtle";
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-outline-subtle bg-surface p-5 shadow-[0_1px_2px_rgba(11,18,33,0.04)]">
      <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-body-md text-on-surface-subtle" aria-hidden="true">history</span>
          <h2 className="font-title text-title-md font-bold text-on-surface">Audit Log</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md border border-outline-subtle bg-surface-subtle px-2 py-0.5 font-mono text-mono-sm text-on-surface-subtle">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          Immutable
        </span>
      </div>
      {activity.length === 0 ? (
        <p className="text-body-sm text-on-surface-subtle">No status, priority, or assignment changes yet.</p>
      ) : (
        <ul className="relative flex flex-col gap-4 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-outline-subtle">
          {activity.map((a) => (
            <li key={a.id} className="relative flex flex-col gap-1.5 pl-8">
              <span className="absolute top-0.5 left-0 flex h-6 w-6 items-center justify-center rounded-full border border-outline bg-surface shadow-sm">
                <span className={cx("h-2 w-2 rounded-full", dotFor(a.field))} />
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm font-bold text-on-surface">
                  {a.actorDisplayName ?? "Harbor Support"}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-subtle">{formatTime(a.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-md border border-outline-subtle bg-surface-subtle px-2.5 py-1.5">
                <span className="text-body-sm text-on-surface-muted capitalize">{a.field}</span>
                <span className="font-mono text-mono-sm text-on-surface">
                  <span className="text-on-surface-subtle line-through">{a.oldValue ?? "—"}</span> →{" "}
                  <span className="font-bold">{a.newValue ?? "—"}</span>
                </span>
              </div>
              <span className="sr-only">Actor initials {a.actorDisplayName ? initials(a.actorDisplayName) : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
