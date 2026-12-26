"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, fetchMyCompany, listAgents, listTickets } from "@/lib/api";
import {
  Avatar,
  ErrorBanner,
  Icon,
  PriorityLabel,
  selectCls,
  SlaText,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime, formatTime } from "@/lib/utils";
import type { Agent, Priority, Ticket, TicketStatus } from "@/lib/types";

// Exact Stitch sort menu (values map to API allowlist: priority:asc = enum ordinal HIGH→LOW).
const SORTS = [
  { value: "updatedAt:desc", label: "Sort: Updated (Newest)" },
  { value: "firstResponseDueAt:asc", label: "Sort: SLA Due (Soonest)" },
  { value: "priority:asc", label: "Sort: Priority (Highest)" },
];

function pageWindow(page: number, pages: number): number[] {
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  return Array.from({ length: Math.min(5, pages) }, (_, i) => start + i).filter((p) => p >= 1 && p <= pages);
}

/** Stitch queue: serif headline, toolbar card, summary strip table, in-card pagination; cards on mobile. */
export default function TicketQueue() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [agentId, setAgentId] = useState<number | "">("");
  const [sort, setSort] = useState("updatedAt:desc");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [companyName, setCompanyName] = useState("your company");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => { setAppliedQ(q); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    listAgents().then(setAgents).catch(() => setAgents([]));
    fetchMyCompany().then((c) => setCompanyName(c.name)).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTickets({ q: appliedQ, status, priority, agentId, sort, page, limit });
      setTickets(result.data);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tickets.");
    } finally {
      setLoading(false);
    }
  }, [appliedQ, status, priority, agentId, sort, page, limit]);

  useEffect(() => { void load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / limit));
  const breached = tickets.filter((t) => t.slaState === "LATE").length;
  const dueSoon = tickets.filter(
    (t) => t.slaState === "AWAITING_FIRST_RESPONSE" && new Date(t.firstResponseDueAt).getTime() - Date.now() <= 3600_000,
  ).length;
  const unassigned = tickets.filter((t) => !t.assigneeId).length;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const resetFilters = () => { setQ(""); setStatus(""); setPriority(""); setAgentId(""); setSort("updatedAt:desc"); setPage(1); };

  const thCls = "py-3.5 px-4 font-mono text-mono-sm uppercase tracking-wider text-on-surface-subtle";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-headline text-headline-md text-on-surface">Support Ticket Queue</h1>
        <p className="text-body-sm text-on-surface-subtle">
          Scoped strictly to {companyName} · Sorted by recent activity
        </p>
      </div>

      <section aria-label="Queue filters and actions" className="table-card-shadow flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-subtle bg-surface p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-64 max-w-sm flex-1">
            <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-body-lg text-on-surface-subtle" aria-hidden="true">search</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search tickets (q)..."
              aria-label="Search tickets"
              className="w-full rounded border border-outline bg-surface-subtle py-2 pr-3 pl-9 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle transition-colors duration-state-change focus:border-coral focus:bg-surface focus:ring-2 focus:ring-coral-container focus:outline-none"
            />
          </div>
          <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as TicketStatus | ""); setPage(1); }} className={selectCls}>
            <option value="">Status: All</option>
            <option value="OPEN">OPEN</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="CLOSED">CLOSED</option>
          </select>
          <select aria-label="Filter by priority" value={priority} onChange={(e) => { setPriority(e.target.value as Priority | ""); setPage(1); }} className={selectCls}>
            <option value="">Priority: All</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
          <select aria-label="Filter by assignee" value={agentId} onChange={(e) => { setAgentId(e.target.value ? Number(e.target.value) : ""); setPage(1); }} className={selectCls}>
            <option value="">Assignee: All</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <select aria-label="Sort tickets" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className={selectCls}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Refresh ticket queue"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-outline bg-surface px-4 py-2.5 font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none"
        >
          <Icon name="refresh" className="text-body-lg text-on-surface-muted" />
          Refresh
        </button>
      </section>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {/* Desktop/tablet table (Stitch) */}
      <section aria-label="Ticket queue table" className="table-card-shadow hidden overflow-hidden rounded-xl border border-outline-subtle bg-surface md:block">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-subtle bg-surface px-5 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-label text-label-lg text-on-surface">Active Queue</span>
            <div className="h-3.5 w-px bg-outline-subtle" aria-hidden="true" />
            <span className="font-mono text-mono-sm font-bold text-on-surface tabular-nums">{total} ticket{total === 1 ? "" : "s"}</span>
            <span className="text-outline" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-label text-label-sm font-bold text-error tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-error" aria-hidden="true" />
              {breached} SLA breached (this page)
            </span>
            <span className="text-outline" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-label text-label-sm font-bold text-warning tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
              {dueSoon} due soon (this page)
            </span>
            <span className="text-outline" aria-hidden="true">·</span>
            <span className="font-label text-label-sm text-on-surface-subtle tabular-nums">{unassigned} unassigned (this page)</span>
          </div>
          <span className="text-body-sm text-on-surface-subtle">Click any row to open ticket detail</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-subtle bg-surface-subtle">
                <th scope="col" className={cx(thCls, "px-5")}>Ticket ID</th>
                <th scope="col" className={thCls}>Subject</th>
                <th scope="col" className={thCls}>Priority</th>
                <th scope="col" className={thCls}>Status</th>
                <th scope="col" className={thCls}>Assignee</th>
                <th scope="col" className={thCls}>SLA Due</th>
                <th scope="col" className={cx(thCls, "px-5 text-right")}>Updated</th>
              </tr>
            </thead>
            {loading ? (
              <tbody className="divide-y divide-outline-subtle bg-surface" aria-label="Loading tickets">
                {Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-5 py-4"><div className="h-6 w-20 animate-pulse rounded bg-surface-muted" /></td>
                    <td className="px-4 py-4"><div className="flex flex-col gap-1.5"><div className="h-4 w-64 animate-pulse rounded bg-surface-muted" /><div className="h-3 w-36 animate-pulse rounded bg-surface-muted" /></div></td>
                    <td className="px-4 py-4"><div className="h-6 w-16 animate-pulse rounded-full bg-surface-muted" /></td>
                    <td className="px-4 py-4"><div className="h-6 w-24 animate-pulse rounded-full bg-surface-muted" /></td>
                    <td className="px-4 py-4"><div className="flex items-center gap-2"><div className="h-6 w-6 animate-pulse rounded-full bg-surface-muted" /><div className="h-4 w-24 animate-pulse rounded bg-surface-muted" /></div></td>
                    <td className="px-4 py-4"><div className="h-6 w-28 animate-pulse rounded-full bg-surface-muted" /></td>
                    <td className="px-5 py-4 text-right"><div className="ml-auto h-4 w-14 animate-pulse rounded bg-surface-muted" /></td>
                  </tr>
                ))}
              </tbody>
            ) : (
              <tbody className="divide-y divide-outline-subtle bg-surface">
                {tickets.map((t) => (
                  <tr key={t.id} onClick={() => router.push(`/tickets/${t.id}`)} className="group cursor-pointer transition-colors duration-state-change hover:bg-coral-subtle/40">
                    <td className="px-5 py-4 whitespace-nowrap">
                      <span className="inline-flex items-center font-mono text-mono-sm tracking-tight tabular-nums">
                        <span className="text-on-surface-subtle transition-colors group-hover:text-coral/70">#</span>
                        <span className="font-bold text-on-surface transition-colors group-hover:text-coral">{t.id}</span>
                      </span>
                    </td>
                    <td className="max-w-md px-4 py-4">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-body text-body-md font-bold text-on-surface transition-colors group-hover:text-coral">{t.title}</span>
                        <span className="font-mono text-mono-sm text-on-surface-subtle">SLA Target: {formatDateTime(t.firstResponseDueAt)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap"><PriorityLabel priority={t.priority} /></td>
                    <td className="px-4 py-4 whitespace-nowrap"><StatusBadge status={t.status} variant="table" /></td>
                    <td className="px-4 py-4 whitespace-nowrap"><Avatar name={t.assigneeDisplayName} tone="navy" size="sm" /></td>
                    <td className="px-4 py-4 whitespace-nowrap"><SlaText ticket={t} /></td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      <span className="inline-flex items-center justify-end gap-2">
                        <span className="font-body text-body-sm text-on-surface-subtle tabular-nums">{formatTime(t.updatedAt)}</span>
                        <span className="material-symbols-outlined text-body-md text-coral opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true">arrow_forward</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>

        {!loading && tickets.length === 0 && !error ? (
          <div className="flex flex-col items-center gap-3 bg-surface px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-coral-subtle text-coral">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">filter_list_off</span>
            </div>
            <h2 className="font-title text-title-lg text-on-surface">No tickets match your current filters</h2>
            <p className="max-w-md text-body-md text-on-surface-subtle">
              Try clearing your search query or adjusting the Status, Priority, or Assignee filters for {companyName}.
            </p>
            <button type="button" onClick={resetFilters} className="mt-1 inline-flex items-center justify-center gap-2 rounded-md border border-outline bg-surface px-5 py-2.5 font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none">
              Reset filters
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-outline-subtle bg-surface-subtle px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="text-body-sm text-on-surface-muted tabular-nums">
              Showing {from}–{to} of {total} {companyName} tickets
            </span>
            <div className="h-4 w-px bg-outline-subtle" aria-hidden="true" />
            <label className="flex items-center gap-2 text-body-sm text-on-surface-muted">
              Page size
              <select aria-label="Page size" value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} className={cx(selectCls, "py-1 tabular-nums")}>
                {[10, 25, 50].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-1.5" role="navigation" aria-label="Pagination">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 rounded-md border border-outline bg-surface px-3 py-1.5 font-label text-label-sm text-on-surface-muted transition-colors duration-state-change disabled:opacity-40">
              <Icon name="chevron_left" className="text-body-md" /> Prev
            </button>
            {pageWindow(page, pages).map((p) => (
              <button
                key={p}
                type="button"
                aria-current={p === page ? "page" : undefined}
                onClick={() => setPage(p)}
                className={p === page
                  ? "rounded-md bg-coral px-3 py-1.5 font-label text-label-sm text-on-coral tabular-nums shadow-sm"
                  : "rounded-md border border-outline bg-surface px-3 py-1.5 font-label text-label-sm text-on-surface tabular-nums transition-colors hover:bg-surface-muted"}
              >
                {p}
              </button>
            ))}
            <button type="button" disabled={page >= pages || loading} onClick={() => setPage((p) => Math.min(pages, p + 1))} className="inline-flex items-center gap-1 rounded-md border border-outline bg-surface px-3 py-1.5 font-label text-label-sm text-on-surface transition-colors duration-state-change disabled:opacity-40">
              Next <Icon name="chevron_right" className="text-body-md" />
            </button>
          </div>
        </div>
      </section>

      {/* Mobile ticket cards (Stitch mobile) */}
      <section aria-label="Ticket cards" className="flex flex-col gap-3 md:hidden">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-surface-muted" />)
        ) : tickets.length === 0 && !error ? (
          <div className="card-shadow flex flex-col items-center gap-2.5 rounded-xl border border-outline-subtle bg-surface px-4 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-coral-subtle text-coral">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">filter_list_off</span>
            </div>
            <h2 className="font-title text-title-md text-on-surface">No matching tickets</h2>
            <p className="max-w-xs text-body-sm text-on-surface-subtle">Try clearing your search or filters for {companyName}.</p>
            <button type="button" onClick={resetFilters} className="mt-1 inline-flex min-h-11 items-center rounded-md border border-outline bg-surface px-4 py-2 font-label text-label-lg hover:bg-surface-muted">
              Reset filters
            </button>
          </div>
        ) : (
          tickets.map((t) => (
            <article
              key={t.id}
              onClick={() => router.push(`/tickets/${t.id}`)}
              className="card-shadow flex cursor-pointer flex-col gap-3 rounded-xl border border-outline-subtle bg-surface p-4 transition-colors hover:border-coral/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center font-mono text-mono-sm tracking-tight tabular-nums">
                  <span className="text-on-surface-subtle">#</span>
                  <span className="font-bold text-on-surface">{t.id}</span>
                </span>
                <div className="flex items-center gap-2.5">
                  <PriorityLabel priority={t.priority} />
                  <StatusBadge status={t.status} variant="table" />
                </div>
              </div>
              <h2 className="font-body text-body-md font-bold text-on-surface">{t.title}</h2>
              <div className="flex items-center justify-between gap-2 border-t border-outline-subtle pt-2">
                <Avatar name={t.assigneeDisplayName} tone="navy" size="sm" />
                <SlaText ticket={t} />
              </div>
              <div className="flex items-center justify-between font-body text-body-sm text-on-surface-subtle">
                <span className="font-mono text-mono-sm">SLA Target: {formatDateTime(t.firstResponseDueAt)}</span>
                <span className="tabular-nums">{formatTime(t.updatedAt)}</span>
              </div>
            </article>
          ))
        )}
        <div className="flex items-center justify-between">
          <span className="text-body-sm text-on-surface-muted tabular-nums">Page {page} of {pages} · {total} total</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))} className="inline-flex min-h-11 items-center gap-1 rounded-md border border-outline bg-surface px-3 py-2 font-label text-label-sm disabled:opacity-40">
              <Icon name="chevron_left" className="text-body-md" /> Prev
            </button>
            <button type="button" disabled={page >= pages || loading} onClick={() => setPage((p) => Math.min(pages, p + 1))} className="inline-flex min-h-11 items-center gap-1 rounded-md border border-outline bg-surface px-3 py-2 font-label text-label-sm disabled:opacity-40">
              Next <Icon name="chevron_right" className="text-body-md" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
