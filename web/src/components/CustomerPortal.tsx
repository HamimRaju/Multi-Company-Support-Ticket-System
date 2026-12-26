"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  createTicket,
  downloadAttachment,
  fetchMyCompany,
  getMessages,
  getTicket,
  listTickets,
  postReply,
} from "@/lib/api";
import { getSocket } from "@/lib/socket";
import {
  Avatar,
  ErrorBanner,
  Icon,
  PriorityBars,
  PriorityPill,
  SlaPill,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime, formatDurationShort, formatFileSize, formatTime } from "@/lib/utils";
import type { Message, Priority, Ticket, TicketStatus } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = [".pdf", ".png", ".jpg", ".jpeg"];

const inputCls =
  "w-full rounded border border-outline bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:ring-2 focus:ring-coral-container focus:outline-none";

/** Stitch customer status badge (renderStatusBadge): tinted pill with state icon. */
function CustomerStatusBadge({ status }: { status: Ticket["status"] }) {
  if (status === "OPEN") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-coral/30 bg-coral-subtle/40 px-2.5 py-0.5 font-label text-label-sm font-bold text-coral">
        <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />Open
      </span>
    );
  }
  if (status === "IN_PROGRESS") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-warning/35 bg-warning-container/45 px-2.5 py-0.5 font-label text-label-sm font-bold text-on-warning-container">
        <span className="material-symbols-outlined text-body-sm text-warning" aria-hidden="true">timelapse</span>In Progress
      </span>
    );
  }
  if (status === "RESOLVED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-container/50 px-2.5 py-0.5 font-label text-label-sm font-bold text-on-success-container">
        <span className="material-symbols-outlined text-body-sm text-success" aria-hidden="true">check_circle</span>Resolved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-outline-subtle bg-surface-muted px-2.5 py-0.5 font-label text-label-sm font-bold text-on-surface-subtle">
      <span className="material-symbols-outlined text-body-sm" aria-hidden="true">lock</span>Closed
    </span>
  );
}

/** Stitch customer SLA chip (renderSlaChip): warning chip when urgent, muted check otherwise. */
function CustomerSlaChip({ ticket }: { ticket: Ticket }) {
  if (ticket.slaState === "MET") {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-mono-sm text-on-surface-subtle">
        <span className="material-symbols-outlined text-body-sm text-success" aria-hidden="true">check_circle</span>
        SLA: Met
      </span>
    );
  }
  const dueIn = new Date(ticket.firstResponseDueAt).getTime() - Date.now();
  const text =
    ticket.slaState === "LATE"
      ? `Breached (-${formatDurationShort(-dueIn)})`
      : dueIn > 0
        ? `Due in ${formatDurationShort(dueIn)}`
        : "Due now";
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-warning/30 bg-warning-container/45 px-2 py-0.5 font-mono text-mono-sm font-bold text-on-warning-container">
      <span className="material-symbols-outlined text-body-sm text-warning" aria-hidden="true">schedule</span>
      {text}
    </span>
  );
}

/** Stitch customer portal: ticket list card + conversation pane; create-ticket modal; mobile list→detail views. */
export default function CustomerPortal() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [companyName, setCompanyName] = useState("your company");

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"list" | "detail">("list");

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setAppliedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTickets({ q: appliedQ, status, page: 1, limit: 50, sort: "createdAt:desc" });
      setTickets(result.data);
      setTotal(result.total);
      setSelectedId((prev) => prev ?? result.data[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load your tickets.");
    } finally {
      setLoading(false);
    }
  }, [appliedQ, status]);

  const loadDetail = useCallback(async () => {
    if (!selectedId) return;
    setDetailLoading(true);
    try {
      const [t, msgs] = await Promise.all([getTicket(selectedId), getMessages(selectedId)]);
      setDetail(t);
      setMessages(msgs);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to load this ticket.");
    } finally {
      setDetailLoading(false);
    }
  }, [selectedId]);

  useEffect(() => { void loadList(); }, [loadList]);
  useEffect(() => { void loadDetail(); }, [loadDetail]);
  useEffect(() => {
    fetchMyCompany().then((c) => setCompanyName(c.name)).catch(() => undefined);
  }, []);

  // Live updates for the selected ticket: resubscribe on reconnect, refetch on invalidation.
  useEffect(() => {
    if (!selectedId) return;
    const socket = getSocket();
    const subscribe = () => socket.emit("subscribe:ticket", { ticketId: selectedId }, () => undefined);
    const refresh = () => void loadDetail();
    socket.on("connect", subscribe);
    socket.on("ticket:updated", refresh);
    if (socket.connected) subscribe();
    return () => {
      socket.off("connect", subscribe);
      socket.off("ticket:updated", refresh);
      socket.emit("unsubscribe:ticket", { ticketId: selectedId });
    };
  }, [selectedId, loadDetail]);

  function pickFile(next: File | null) {
    setFormError(null);
    if (!next) { setFile(null); return; }
    const ext = next.name.slice(next.name.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) { setFormError("Attachment must be a PDF, PNG, or JPG file."); setFile(null); return; }
    if (next.size > MAX_BYTES) { setFormError(`File too large — attachment is ${formatFileSize(next.size)}, exceeding the 5 MB maximum limit. Please select a smaller PDF, PNG, or JPG file.`); setFile(null); return; }
    if (next.size === 0) { setFormError("Attachment file is empty."); setFile(null); return; }
    setFile(next);
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!file) { setFormError("Please attach exactly one PDF, PNG, or JPG file (max 5 MB)."); return; }
    setSubmitting(true);
    try {
      const created = await createTicket({ title, description, priority, file });
      setTitle("");
      setDescription("");
      setPriority("MEDIUM");
      setFile(null);
      setCreateOpen(false);
      setSelectedId(created.id);
      setMobileView("detail");
      await loadList();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create the ticket.");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    setSending(true);
    setActionError(null);
    try {
      await postReply(selectedId, draft.trim());
      setDraft("");
      await loadDetail();
      await loadList();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not send your reply.");
    } finally {
      setSending(false);
    }
  }

  function selectTicket(id: number) {
    setSelectedId(id);
    setMobileView("detail");
  }

  const closed = detail?.status === "CLOSED";
  const resolved = detail?.status === "RESOLVED";

  return (
    <main className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-6 lg:grid-cols-12">
      {/* Left: ticket list */}
      <section
        aria-label="My support tickets"
        className={cx(
          "card-shadow flex-col overflow-hidden rounded-xl border border-outline-subtle bg-surface lg:col-span-5 lg:flex",
          mobileView === "detail" ? "hidden" : "flex",
        )}
      >
        <div className="flex flex-col gap-3.5 border-b border-outline-subtle bg-surface-subtle/50 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-title-md text-coral" aria-hidden="true">confirmation_number</span>
              <h1 className="font-headline text-title-lg font-bold text-on-surface">My Tickets</h1>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-md border border-outline-subtle bg-surface px-2.5 py-0.5 font-mono text-mono-sm font-bold text-on-surface-muted tabular-nums">
                {total} ticket{total === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                onClick={() => { setFormError(null); setCreateOpen(true); }}
                className="btn-world-class inline-flex min-h-11 items-center gap-1.5 rounded-md bg-coral px-4 py-2 font-label text-label-lg text-on-coral transition-colors hover:bg-coral-hover"
              >
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">add</span>
                New Ticket
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-body-lg text-on-surface-subtle" aria-hidden="true">search</span>
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search your tickets..."
                aria-label="Search your tickets"
                className="w-full rounded-md border border-outline bg-surface py-2 pr-3 pl-9 font-body text-body-sm text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:ring-2 focus:ring-coral-container focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TicketStatus | "")}
              className="rounded-md border border-outline bg-surface py-2 pr-8 pl-3 font-mono text-mono-sm font-bold text-on-surface focus:border-coral focus:ring-2 focus:ring-coral-container focus:outline-none"
            >
              <option value="">Status: All</option>
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 bg-surface-subtle/40 p-3">
          {error ? <ErrorBanner message={error} onRetry={() => void loadList()} /> : null}
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-surface-muted" />)
          ) : tickets.length === 0 && !error ? (
            <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-muted text-coral">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">inbox</span>
              </div>
              <h2 className="font-title text-title-md text-on-surface">No tickets found</h2>
              <p className="max-w-xs text-body-sm text-on-surface-subtle">
                You do not have any support tickets matching this view. Start a new request anytime.
              </p>
              <button type="button" onClick={() => setCreateOpen(true)} className="btn-world-class mt-1 inline-flex items-center gap-1.5 rounded-md bg-coral px-4 py-2 font-label text-label-lg text-on-coral hover:bg-coral-hover">
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">add</span>
                Create Ticket
              </button>
            </div>
          ) : (
            tickets.map((t) => {
              const active = t.id === selectedId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTicket(t.id)}
                  aria-pressed={active}
                  className={cx(
                    "flex w-full flex-col gap-2.5 rounded-xl border p-4 text-left transition-all duration-state-change focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none",
                    active
                      ? "border-coral/40 border-l-4 border-l-coral bg-surface shadow-[0_2px_10px_rgba(212,58,44,0.08)]"
                      : "border-outline-subtle bg-surface hover:border-outline hover:shadow-[0_2px_8px_rgba(11,18,33,0.05)]",
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="inline-flex items-center rounded-md border border-outline-subtle bg-surface-subtle px-2 py-0.5 font-mono text-mono-sm">
                        <span className="text-on-surface-subtle">#</span>
                        <span className="font-bold text-on-surface">{t.id}</span>
                      </span>
                      <PriorityBars priority={t.priority} />
                    </span>
                    <CustomerStatusBadge status={t.status} />
                  </span>
                  <span className="line-clamp-2 font-title text-title-md leading-snug font-bold text-on-surface">{t.title}</span>
                  <span className="flex items-center justify-between gap-2 border-t border-outline-subtle/60 pt-1">
                    <CustomerSlaChip ticket={t} />
                    <span className="inline-flex items-center gap-1 font-mono text-mono-sm text-on-surface-subtle">
                      {formatTime(t.updatedAt)}
                      {active ? (
                        <span className="material-symbols-outlined text-body-md text-coral" aria-hidden="true">chevron_right</span>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right: selected ticket conversation */}
      <section
        id="c-detail-pane"
        aria-label="Ticket conversation"
        className={cx(
          "card-shadow flex-col overflow-hidden rounded-xl border border-outline-subtle bg-surface lg:col-span-7 lg:flex",
          mobileView === "list" ? "hidden" : "flex",
        )}
      >
        <button
          type="button"
          onClick={() => setMobileView("list")}
          className="inline-flex items-center gap-1 px-5 pt-4 font-label text-label-sm text-on-surface-muted lg:hidden"
        >
          <span className="material-symbols-outlined text-body-md" aria-hidden="true">arrow_back</span>
          All my tickets
        </button>

        {detailLoading && !detail ? (
          <div className="flex flex-col gap-3 p-6" aria-label="Loading ticket">
            <div className="h-5 w-48 animate-pulse rounded bg-surface-muted" />
            <div className="h-8 w-2/3 animate-pulse rounded bg-surface-muted" />
            <div className="mt-2 h-40 animate-pulse rounded-xl bg-surface-muted" />
          </div>
        ) : detail ? (
          <>
            <div className="flex flex-col gap-3 border-b border-outline-subtle bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center rounded-md border border-outline-subtle bg-surface-subtle px-2 py-0.5 font-mono text-mono-sm">
                    <span className="text-on-surface-subtle">#</span><span className="font-bold text-on-surface">{detail.id}</span>
                  </span>
                  <CustomerStatusBadge status={detail.status} />
                  <span className={cx("inline-flex items-center gap-1 font-mono text-mono-sm font-bold", detail.priority === "HIGH" ? "text-error" : detail.priority === "MEDIUM" ? "text-warning" : "text-on-surface-muted")}>
                    <span className={cx("h-1.5 w-1.5 rounded-full", detail.priority === "HIGH" ? "bg-error" : detail.priority === "MEDIUM" ? "bg-warning" : "bg-on-surface-subtle")} aria-hidden="true" />
                    {detail.priority}
                  </span>
                </div>
                <SlaPill ticket={detail} />
              </div>
              <h2 className="font-headline text-headline-md font-bold tracking-tight break-words text-on-surface">{detail.title}</h2>
              <div className="flex flex-wrap items-center gap-2 text-on-surface-subtle">
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">person</span>
                <span className="text-body-sm">
                  Opened by {detail.customerDisplayName} · {companyName} · Last updated {formatDateTime(detail.updatedAt)}
                </span>
              </div>
              {detail.attachment ? (
                <div className="flex items-center justify-between gap-3 rounded-md border border-outline-subtle bg-surface-subtle px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="material-symbols-outlined shrink-0 text-title-md text-coral" aria-hidden="true">description</span>
                    <span className="truncate font-label text-label-sm font-bold text-on-surface">{detail.attachment.safeName}</span>
                    <span className="shrink-0 font-mono text-mono-sm text-on-surface-subtle">{formatFileSize(detail.attachment.size)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void downloadAttachment(detail.id, detail.attachment!.safeName).catch((e) => setActionError(e instanceof Error ? e.message : "Download failed."))}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-outline bg-surface px-3 py-1 font-label text-label-sm text-on-surface transition-colors hover:bg-surface-muted"
                  >
                    <span className="material-symbols-outlined text-body-md text-on-surface-muted" aria-hidden="true">download</span>
                    Download
                  </button>
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-4 bg-surface-subtle/50 p-5">
              {messages.length === 0 ? (
                <p className="text-body-sm text-on-surface-subtle">No replies yet — Harbor Support will appear here live.</p>
              ) : (
                messages.map((m) => {
                  const fromSupport = m.authorRole === "AGENT" || m.authorRole === "ADMIN";
                  return (
                    <article key={m.id} className={cx("overflow-hidden rounded-xl border border-outline-subtle bg-surface shadow-[0_1px_2px_rgba(11,18,33,0.04)]", fromSupport && "border-l-4 border-l-coral")}>
                      <div className="flex items-center justify-between gap-3 border-b border-outline-subtle bg-surface-subtle px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={m.authorDisplayName} tone={fromSupport ? "coral" : "navy"} size="sm" />
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-title text-title-md font-bold text-on-surface">{m.authorDisplayName}</span>
                            <span className={cx("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-mono-sm font-bold", fromSupport ? "border-coral/35 bg-surface text-coral" : "border-outline bg-surface text-on-surface-muted")}>
                              {fromSupport ? <><span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />Harbor Support</> : "You"}
                            </span>
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-mono-sm text-on-surface-subtle">{formatTime(m.createdAt)}</span>
                      </div>
                      <p className="p-5 text-body-md leading-relaxed whitespace-pre-wrap text-on-surface">{m.body}</p>
                    </article>
                  );
                })
              )}
            </div>

            {actionError ? (
              <div role="alert" className="mx-5 mt-4 rounded-md border border-error/25 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
                {actionError}
              </div>
            ) : null}

            {resolved ? (
              <div className="mx-5 mt-4 flex items-center gap-2.5 rounded-md border border-success/30 bg-success-container px-4 py-3 text-on-success-container">
                <span className="material-symbols-outlined shrink-0 text-title-md text-success" aria-hidden="true">info</span>
                <span className="text-body-sm">
                  <strong className="font-label">This ticket is marked Resolved.</strong> Sending a reply below will automatically reopen it for our support team.
                </span>
              </div>
            ) : null}

            {closed ? (
              <div className="flex items-center gap-3 border-t border-outline-subtle bg-surface-muted p-5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-outline-subtle bg-surface text-on-surface-muted">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">lock</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label text-label-lg text-on-surface">This ticket is closed — replies are disabled</span>
                  <span className="text-body-sm text-on-surface-subtle">Create a new ticket if you need further assistance with this issue.</span>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void sendReply(e)} className="flex flex-col gap-3 border-t border-outline-subtle bg-surface p-5">
                <textarea
                  rows={3}
                  value={draft}
                  maxLength={5000}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a reply to Harbor Support..."
                  aria-label="Reply to ticket"
                  className="w-full rounded-lg border border-outline bg-surface-subtle/50 px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:bg-surface focus:ring-2 focus:ring-coral-container focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-body-sm text-on-surface-subtle">
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">attach_file</span>
                    Attachments allowed on new tickets (PDF, PNG, JPG · max 5 MB)
                  </span>
                  <button type="submit" disabled={sending || !draft.trim()} className="btn-world-class inline-flex items-center gap-1.5 rounded-md bg-coral px-5 py-2.5 font-label text-label-lg text-on-coral shadow-sm transition-colors hover:bg-coral-hover disabled:opacity-50">
                    <span className="material-symbols-outlined text-body-lg" aria-hidden="true">send</span>
                    {sending ? "Sending…" : "Send Reply"}
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="px-6 py-14 text-center">
            <p className="text-body-md text-on-surface-subtle">Select a ticket to see the conversation.</p>
          </div>
        )}
      </section>

      {/* Create ticket modal (Stitch) */}
      {createOpen ? (
        <div role="dialog" aria-modal="true" aria-labelledby="create-modal-title" className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4 sm:p-6">
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col gap-5 overflow-y-auto rounded-lg border border-outline-subtle bg-surface p-6">
            <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
              <div className="flex flex-col">
                <h2 id="create-modal-title" className="font-headline text-headline-md text-on-surface">Create Support Ticket</h2>
                <span className="text-body-sm text-on-surface-subtle">Submitted for {companyName} workspace</span>
              </div>
              <button type="button" aria-label="Close create ticket modal" onClick={() => setCreateOpen(false)} className="rounded-md p-1.5 text-on-surface-subtle hover:bg-surface-muted">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">close</span>
              </button>
            </div>

            {formError ? (
              <div role="alert" className="flex items-start gap-2.5 rounded-md border border-error/30 bg-error-container px-4 py-3 text-on-error-container">
                <span className="material-symbols-outlined mt-0.5 shrink-0 text-title-md text-error" aria-hidden="true">error</span>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-lg">{formError.includes("large") ? "File too large (413 Payload Too Large)" : "Check the form"}</span>
                  <span className="text-body-sm">{formError}</span>
                </div>
              </div>
            ) : null}

            <form id="create-ticket-form" className="flex flex-col gap-4" onSubmit={(e) => void submitCreate(e)} noValidate>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Title</span>
                <input required value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Brief summary of the issue" className={inputCls} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Description</span>
                <textarea required value={description} maxLength={10000} rows={3} onChange={(e) => setDescription(e.target.value)} placeholder="Include steps to reproduce, timestamps, or error messages..." className={inputCls} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Priority</span>
                <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={cx(inputCls, "pr-8")}>
                  <option value="HIGH">HIGH — Urgent operational blocker</option>
                  <option value="MEDIUM">MEDIUM — Standard issue</option>
                  <option value="LOW">LOW — General question or minor request</option>
                </select>
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Attachment (one file, required)</span>
                <label
                  className="flex cursor-pointer flex-col items-center gap-1.5 rounded-md border border-dashed border-outline bg-surface-subtle px-4 py-5 text-center transition-colors duration-state-change hover:bg-surface-muted"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0] ?? null); }}
                >
                  <span className="material-symbols-outlined text-headline-md text-coral" aria-hidden="true">upload_file</span>
                  <span className="font-label text-label-lg text-on-surface">
                    {file ? file.name : "Choose a file or drag it here"}
                  </span>
                  <span className="text-body-sm text-on-surface-subtle">
                    {file ? `${formatFileSize(file.size)} · PDF, PNG, JPG · Max 5 MB (1 file)` : "PDF, PNG, JPG · Max 5 MB (1 file)"}
                  </span>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} aria-label="Attachment file" />
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-outline-subtle pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="inline-flex min-h-11 items-center rounded-md border border-outline bg-surface px-5 py-2.5 font-label text-label-lg text-on-surface hover:bg-surface-muted">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-world-class inline-flex min-h-11 items-center rounded-md bg-coral px-6 py-2.5 font-label text-label-lg text-on-coral transition-colors hover:bg-coral-hover disabled:opacity-50">
                  {submitting ? "Submitting…" : "Submit Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}
