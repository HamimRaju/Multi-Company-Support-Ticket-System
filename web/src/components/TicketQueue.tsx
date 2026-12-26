"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, listAgents, listTickets } from "@/lib/api";
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  Icon,
  inputCls,
  PriorityLabel,
  SlaBadge,
  SkeletonRows,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime } from "@/lib/utils";
import type { Agent, Priority, Ticket, TicketStatus } from "@/lib/types";

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "updatedAt:desc", label: "Recently updated" },
  { value: "updatedAt:asc", label: "Least recently updated" },
];

export default function TicketQueue() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [agentId, setAgentId] = useState<number | "">("");
  const [sort, setSort] = useState("createdAt:desc");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setAppliedQ(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    listAgents().then(setAgents).catch(() => setAgents([]));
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

  useEffect(() => {
    void load();
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md">Ticket Queue</h1>
          <p className="mt-1 text-body-sm text-on-surface-subtle">
            Server-filtered · {total} matching ticket{total === 1 ? "" : "s"} in your company
          </p>
        </div>
      </div>

      <form
        className="mt-5 grid gap-3 rounded-xl border border-outline-subtle bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => e.preventDefault()}
        aria-label="Ticket filters"
      >
        <label className="block lg:col-span-2">
          <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Search title / description</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets…" className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Status</span>
          <select value={status} onChange={(e) => { setStatus(e.target.value as TicketStatus | ""); setPage(1); }} className={inputCls}>
            <option value="">Any status</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Priority</span>
          <select value={priority} onChange={(e) => { setPriority(e.target.value as Priority | ""); setPage(1); }} className={inputCls}>
            <option value="">Any priority</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Assignee</span>
          <select value={agentId} onChange={(e) => { setAgentId(e.target.value ? Number(e.target.value) : ""); setPage(1); }} className={inputCls}>
            <option value="">Anyone</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Sort</span>
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className={inputCls}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-label text-label-sm text-on-surface-subtle">Per page</span>
          <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} className={inputCls}>
            {[10, 20, 50].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button
            type="button"
            onClick={() => { setQ(""); setStatus(""); setPriority(""); setAgentId(""); setSort("createdAt:desc"); setPage(1); }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-outline px-3 py-2 font-label text-label-sm hover:bg-surface-muted"
          >
            <Icon name="filter_alt_off" className="text-body-md" /> Clear filters
          </button>
        </div>
      </form>

      <div className="mt-4">
        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
        {loading ? (
          <div className="rounded-xl border border-outline-subtle bg-surface"><SkeletonRows /></div>
        ) : tickets.length === 0 && !error ? (
          <div className="rounded-xl border border-outline-subtle bg-surface">
            <EmptyState icon="inbox" title="No tickets match" hint="Try widening the search or clearing filters. New tickets will appear here automatically." />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-outline-subtle bg-surface">
            <table className="w-full min-w-[820px] text-left text-body-sm">
              <thead>
                <tr className="border-b border-outline-subtle text-on-surface-subtle">
                  <th className="px-4 py-3 font-label text-label-sm">Ticket</th>
                  <th className="px-4 py-3 font-label text-label-sm">Status</th>
                  <th className="px-4 py-3 font-label text-label-sm">Priority</th>
                  <th className="px-4 py-3 font-label text-label-sm">First response SLA</th>
                  <th className="px-4 py-3 font-label text-label-sm">Assignee</th>
                  <th className="px-4 py-3 font-label text-label-sm">Updated</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => router.push(`/tickets/${t.id}`)}
                    className="cursor-pointer border-b border-outline-subtle last:border-0 hover:bg-plum-subtle/50"
                  >
                    <td className="px-4 py-3">
                      <span className="block font-label text-label-md text-on-surface">#{t.id} · {t.title}</span>
                      <span className="block text-body-sm text-on-surface-subtle">{t.customerDisplayName}</span>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                    <td className="px-4 py-3"><PriorityLabel priority={t.priority} /></td>
                    <td className="px-4 py-3"><SlaBadge ticket={t} /></td>
                    <td className="px-4 py-3"><Avatar name={t.assigneeDisplayName} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-on-surface-subtle">{formatDateTime(t.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-on-surface-subtle">
          Page {page} of {pages} · {total} total
        </p>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))} className={cx("inline-flex min-h-11 items-center gap-1 rounded-md border border-outline bg-surface px-3 py-2 font-label text-label-sm disabled:opacity-40")}>
            <Icon name="chevron_left" className="text-body-md" /> Previous
          </button>
          <button type="button" disabled={page >= pages || loading} onClick={() => setPage((p) => Math.min(pages, p + 1))} className={cx("inline-flex min-h-11 items-center gap-1 rounded-md border border-outline bg-surface px-3 py-2 font-label text-label-sm disabled:opacity-40")}>
            Next <Icon name="chevron_right" className="text-body-md" />
          </button>
        </div>
      </div>
    </section>
  );
}
