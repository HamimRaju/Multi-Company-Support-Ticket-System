"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ApiError,
  downloadAttachment,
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
  EmptyState,
  ErrorBanner,
  Icon,
  PriorityLabel,
  primaryBtnCls,
  secondaryBtnCls,
  SlaBadge,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime, formatFileSize } from "@/lib/utils";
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

export default function TicketDetail({ id }: { id: string }) {
  const ticketId = Number(id);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [mode, setMode] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [socketDenied, setSocketDenied] = useState(false);
  const live = useSocketConnected();
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadAll = useCallback(async () => {
    if (!Number.isInteger(ticketId) || ticketId < 1) return;
    try {
      const [t, msgs, act] = await Promise.all([
        getTicket(ticketId),
        getMessages(ticketId),
        getActivity(ticketId),
      ]);
      setTicket(t);
      setMessages(msgs);
      setActivity(act);
      setNotFound(false);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(err instanceof ApiError ? err.message : "Failed to load this ticket.");
      }
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    setUser(getStoredUser());
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (user && user.role !== "CUSTOMER") {
      listAgents().then(setAgents).catch(() => setAgents([]));
    }
  }, [user]);

  // Live invalidation: subscribe once per (re)connect, refetch scoped REST on
  // events. Server re-checks eligibility on subscribe and before delivery;
  // customers never receive staff events. Refetch dedupes by server truth.
  useEffect(() => {
    if (!user || !Number.isInteger(ticketId)) return;
    const socket = getSocket();
    const subscribe = () => {
      socket.emit(
        "subscribe:ticket",
        { ticketId },
        (ack: { ok?: boolean } | undefined) => {
          setSocketDenied(ack?.ok !== true);
        },
      );
    };
    const refresh = () => void loadAll();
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  if (loading) {
    return (
      <div className="space-y-3" aria-label="Loading ticket">
        <div className="h-10 w-72 animate-pulse rounded-md bg-surface-muted" />
        <div className="h-56 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-28 animate-pulse rounded-xl bg-surface-muted" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="rounded-xl border border-outline-subtle bg-surface">
        <EmptyState
          icon="search_off"
          title="Ticket not found"
          hint="This ticket does not exist in your workspace, or it belongs to someone else. Cross-company links always return “not found”."
        />
        <div className="pb-8 text-center">
          <Link href={user?.role === "CUSTOMER" ? "/my-tickets" : "/tickets"} className="font-label text-plum underline">
            Back to your tickets
          </Link>
        </div>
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

  return (
    <section>
      <Link href={user?.role === "CUSTOMER" ? "/my-tickets" : "/tickets"} className="inline-flex items-center gap-1 font-label text-label-sm text-plum">
        <Icon name="arrow_back" className="text-body-md" />
        {user?.role === "CUSTOMER" ? "My tickets" : "Ticket queue"}
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-md">#{ticket.id} · {ticket.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-on-surface-subtle">
            <StatusBadge status={ticket.status} />
            <PriorityLabel priority={ticket.priority} />
            <SlaBadge ticket={ticket} />
            <span>Created {formatDateTime(ticket.createdAt)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cx("inline-flex items-center gap-1.5 text-body-sm", live ? "text-success" : "text-warning")}>
            <span className={cx("h-2 w-2 rounded-full", live ? "bg-success" : "bg-warning")} />
            {live ? "Live" : "Offline — will refresh on reconnect"}
          </span>
          <button type="button" onClick={() => setShowActivity((v) => !v)} className={secondaryBtnCls} aria-expanded={showActivity}>
            <Icon name="history" className="text-body-lg" />
            Activity history
          </button>
        </div>
      </div>

      {socketDenied ? (
        <p className="mt-3 rounded-md border border-warning/40 bg-warning-container px-4 py-2.5 text-body-sm text-on-warning-container">
          Live updates were denied for this ticket. The conversation still loads over the secure API.
        </p>
      ) : null}
      {error ? <div className="mt-3"><ErrorBanner message={error} onRetry={() => void loadAll()} /></div> : null}
      {actionError ? (
        <div role="alert" className="mt-3 rounded-md border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
          {actionError}
        </div>
      ) : null}

      <div className="mt-4 rounded-xl border border-outline-subtle bg-surface px-4 py-3 text-body-sm">
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div><dt className="font-label text-label-sm text-on-surface-subtle">Customer</dt><dd>{ticket.customerDisplayName}</dd></div>
          <div><dt className="font-label text-label-sm text-on-surface-subtle">Assignee</dt><dd>{ticket.assigneeDisplayName ?? "Unassigned"}</dd></div>
          <div><dt className="font-label text-label-sm text-on-surface-subtle">First response due</dt><dd>{formatDateTime(ticket.firstResponseDueAt)}</dd></div>
          <div>
            <dt className="font-label text-label-sm text-on-surface-subtle">Attachment</dt>
            <dd>
              {ticket.attachment ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-label text-plum underline"
                  onClick={() => void downloadAttachment(ticket.id, ticket.attachment!.safeName).catch((e) => setActionError(e instanceof Error ? e.message : "Download failed."))}
                >
                  <Icon name="download" className="text-body-md" />
                  {ticket.attachment.safeName} ({formatFileSize(ticket.attachment.size)})
                </button>
              ) : (
                "None"
              )}
            </dd>
          </div>
        </dl>
        {isStaff ? (
          <div className="mt-4 flex flex-wrap gap-3 border-t border-outline-subtle pt-4">
            <label className="block">
              <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Move status</span>
              <select
                value=""
                disabled={closed || !nextStatus}
                onChange={(e) => { if (e.target.value) void runAction(() => patchStatus(ticketId, e.target.value)); }}
                className="min-h-11 rounded-md border border-outline bg-surface px-3 py-2"
                aria-label="Change status"
              >
                <option value="">{ticket.status.replace("_", " ")}{nextStatus ? ` → ${nextStatus.replace("_", " ")}` : ""}</option>
                {nextStatus ? <option value={nextStatus}>{nextStatus.replace("_", " ")}</option> : null}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Priority</span>
              <select
                value={ticket.priority}
                onChange={(e) => void runAction(() => patchPriority(ticketId, e.target.value))}
                className="min-h-11 rounded-md border border-outline bg-surface px-3 py-2"
                aria-label="Change priority"
              >
                {(["HIGH", "MEDIUM", "LOW"] as Priority[]).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Assignee</span>
              <select
                value={ticket.assigneeId ?? ""}
                onChange={(e) => void runAction(() => patchAssignee(ticketId, e.target.value ? Number(e.target.value) : null))}
                className="min-h-11 rounded-md border border-outline bg-surface px-3 py-2"
                aria-label="Change assignee"
              >
                <option value="">Unassigned</option>
                {agents.filter((a) => a.active).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
      </div>

      {showActivity ? (
        <aside className="mt-4 rounded-xl border border-outline-subtle bg-surface p-4" aria-label="Activity history">
          <h2 className="font-title text-title-md font-bold">Activity history</h2>
          {activity.length === 0 ? (
            <p className="mt-2 text-body-sm text-on-surface-subtle">No status, priority, or assignment changes yet.</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {activity.map((a) => (
                <li key={a.id} className="border-l-2 border-plum/40 pl-3 text-body-sm">
                  <span className="font-label text-label-sm">
                    {a.field}: {a.oldValue ?? "—"} → {a.newValue ?? "—"}
                  </span>
                  <span className="block text-on-surface-subtle">
                    {formatDateTime(a.createdAt)}
                    {a.actorDisplayName ? ` · ${a.actorDisplayName} (${a.actorRole})` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </aside>
      ) : null}

      <div className="mt-4 rounded-xl border border-outline-subtle bg-surface">
        <h2 className="border-b border-outline-subtle px-4 py-3 font-title text-title-md font-bold">Conversation</h2>
        <ol className="space-y-3 px-4 py-4">
          {messages.length === 0 ? (
            <li className="text-body-sm text-on-surface-subtle">No messages yet. The first reply will appear here live in other open browsers.</li>
          ) : (
            messages.map((m) => {
              const internal = m.kind === "INTERNAL";
              return (
                <li
                  key={m.id}
                  className={cx(
                    "max-w-3xl rounded-lg border px-4 py-3",
                    internal
                      ? "border-warning/40 bg-warning-container/60"
                      : "border-outline-subtle bg-canvas",
                  )}
                >
                  <p className="flex flex-wrap items-center gap-2 font-label text-label-sm">
                    {m.authorDisplayName}
                    {m.authorRole ? <span className="text-on-surface-subtle">· {m.authorRole}</span> : null}
                    {internal ? (
                      <span className="inline-flex items-center gap-1 rounded bg-warning px-1.5 py-0.5 text-white">
                        <Icon name="lock" className="text-[14px]" /> INTERNAL — STAFF ONLY
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-body-md">{m.body}</p>
                  <p className="mt-1 text-body-sm text-on-surface-subtle">{formatDateTime(m.createdAt)}</p>
                </li>
              );
            })
          )}
        </ol>
        <div ref={bottomRef} />

        {closed ? (
          <div className="border-t border-outline-subtle px-4 py-4">
            <p className="flex items-center gap-2 text-body-sm text-on-surface-subtle">
              <Icon name="lock" className="text-body-lg" />
              This ticket is closed — replies and internal notes are locked.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void send(e)} className="border-t border-outline-subtle px-4 py-4">
            {isAgent ? (
              <div className="mb-3 flex gap-2" role="tablist" aria-label="Composer mode">
                <button type="button" role="tab" aria-selected={mode === "PUBLIC"} onClick={() => setMode("PUBLIC")} className={cx("inline-flex min-h-11 items-center rounded-md px-3 py-2 font-label text-label-sm", mode === "PUBLIC" ? "bg-plum text-white" : "border border-outline hover:bg-surface-muted")}>
                  Public reply
                </button>
                <button type="button" role="tab" aria-selected={mode === "INTERNAL"} onClick={() => setMode("INTERNAL")} className={cx("inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-2 font-label text-label-sm", mode === "INTERNAL" ? "bg-warning text-white" : "border border-outline hover:bg-surface-muted")}>
                  <Icon name="lock" className="text-body-md" /> Internal note (staff only)
                </button>
              </div>
            ) : null}
            {!isAgent && user?.role === "CUSTOMER" ? (
              <p className="mb-2 text-body-sm text-on-surface-subtle">Your reply is visible to the support team. New replies appear instantly.</p>
            ) : null}
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              maxLength={5000}
              placeholder={mode === "INTERNAL" ? "Write a staff-only note (never shown to the customer)…" : "Write a reply…"}
              className="w-full rounded-md border border-outline bg-surface px-3 py-2.5 text-body-md outline-none focus:border-plum focus:ring-2 focus:ring-plum/25"
              aria-label={mode === "INTERNAL" ? "Internal note" : "Public reply"}
            />
            <div className="mt-3 flex justify-end">
              <button type="submit" disabled={sending || !draft.trim()} className={primaryBtnCls}>
                <Icon name="send" className="text-body-lg" />
                {sending ? "Sending…" : mode === "INTERNAL" ? "Add internal note" : "Send reply"}
              </button>
            </div>
          </form>
        )}
      </div>

      <p className="mt-3 text-body-sm text-on-surface-subtle">
        <Icon name="attach_file" className="align-middle text-body-md" /> {ticket.description}
      </p>
    </section>
  );
}
