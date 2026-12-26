"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ApiError,
  createAgent,
  fetchMyCompany,
  fetchWorkload,
  listAgents,
  listTickets,
  patchAgent,
} from "@/lib/api";
import { Avatar, ErrorBanner, Icon } from "@/components/ui";
import { cx, formatDateTime, formatTime } from "@/lib/utils";
import type { Agent, Company, Ticket } from "@/lib/types";

const modalInputCls =
  "w-full rounded border border-outline bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:ring-2 focus:ring-coral-container focus:outline-none";

/** Stitch agents admin: roster pills + search, table card, Add/Confirm modals, collapsible activity log. */
export default function AgentsAdmin() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workload, setWorkload] = useState<Map<number, number>>(new Map());
  const [company, setCompany] = useState<Company | null>(null);
  const [recent, setRecent] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all");
  const [search, setSearch] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [confirmAgent, setConfirmAgent] = useState<Agent | null>(null);
  const [toggling, setToggling] = useState(false);
  const [activityOpen, setActivityOpen] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [agentList, myCompany, recentTickets, workloadRows] = await Promise.all([
        listAgents(),
        fetchMyCompany(),
        listTickets({ page: 1, limit: 5, sort: "updatedAt:desc" }),
        fetchWorkload().catch(() => [] as { agentId: number; openTickets: number }[]),
      ]);
      setAgents(agentList);
      setWorkload(new Map(workloadRows.map((w) => [w.agentId, w.openTickets])));
      setCompany(myCompany);
      setRecent(recentTickets.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load agents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(
    () => ({
      all: agents.length,
      active: agents.filter((a) => a.active).length,
      inactive: agents.filter((a) => !a.active).length,
    }),
    [agents],
  );

  const visible = agents.filter((a) => {
    if (filter === "active" && !a.active) return false;
    if (filter === "inactive" && a.active) return false;
    const q = search.trim().toLowerCase();
    return !q || a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q);
  });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    setCreating(true);
    try {
      await createAgent({ name, email, password });
      setName("");
      setEmail("");
      setPassword("");
      setAddOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create the agent.");
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(agent: Agent) {
    setToggling(true);
    try {
      await patchAgent(agent.id, { active: !agent.active });
      setConfirmAgent(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update the agent.");
    } finally {
      setToggling(false);
    }
  }

  const companyLabel = company?.name ?? "your company";
  const filters: { key: typeof filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "active", label: "Active", count: counts.active },
    { key: "inactive", label: "Inactive", count: counts.inactive },
  ];

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-md text-on-canvas">Agents</h1>
          <p className="text-body-md text-on-surface-muted">
            Manage support agents scoped to {companyLabel}. Cross-company agent access is strictly isolated.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setFormError(null); setAddOpen(true); }}
          className="btn-world-class inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-coral px-5 py-2.5 font-label text-label-lg text-on-coral transition-colors duration-state-change hover:bg-coral-hover focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          <span className="material-symbols-outlined text-body-lg" aria-hidden="true">person_add</span>
          + Add Agent
        </button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      <section aria-label={`${companyLabel} agents`} className="card-shadow overflow-hidden rounded-xl border border-outline-subtle bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-subtle bg-surface-subtle/50 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-outline-subtle bg-surface p-0.5" role="tablist" aria-label="Filter agents by status">
              {filters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={cx(
                    "rounded-md px-3 py-1 font-label text-label-sm font-bold transition-colors",
                    filter === f.key ? "bg-on-surface text-surface" : "text-on-surface-muted hover:text-on-surface",
                  )}
                >
                  {f.label} <span className="ml-1 font-mono text-mono-sm opacity-80 tabular-nums">{f.count}</span>
                </button>
              ))}
            </div>
            <span className="hidden items-center gap-1.5 rounded-md border border-outline-subtle bg-surface px-2.5 py-1 font-mono text-mono-sm text-on-surface-muted sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />
              {[...workload.values()].reduce((a, b) => a + b, 0)} open tickets assigned
            </span>
          </div>
          <div className="relative w-full sm:w-64">
            <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-body-lg text-on-surface-subtle" aria-hidden="true">search</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              aria-label="Search agents"
              className="w-full rounded-md border border-outline bg-surface py-1.5 pr-3 pl-9 font-body text-body-sm text-on-surface placeholder:text-on-surface-subtle focus:border-coral focus:ring-2 focus:ring-coral-container focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="divide-y divide-outline-subtle" aria-label="Loading agents">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex animate-pulse items-center justify-between gap-4 px-5 py-4">
                <div className="flex w-48 items-center gap-3"><div className="h-9 w-9 rounded-full bg-surface-muted" /><div className="h-4 w-32 rounded bg-surface-muted" /></div>
                <div className="h-4 w-44 rounded bg-surface-muted" />
                <div className="h-6 w-20 rounded-full bg-surface-muted" />
                <div className="h-8 w-24 rounded-md bg-surface-muted" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-on-surface-subtle">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">group_off</span>
            </div>
            <div className="flex max-w-md flex-col gap-1">
              <h2 className="font-title text-title-md text-on-surface">
                {agents.length === 0 ? `No agents in ${companyLabel} yet` : "No agents match this view"}
              </h2>
              <p className="text-body-md text-on-surface-muted">
                {agents.length === 0
                  ? `Add your first support agent to start assigning ${companyLabel} tickets and tracking SLA coverage.`
                  : "Try a different roster filter or search."}
              </p>
            </div>
            {agents.length === 0 ? (
              <button type="button" onClick={() => setAddOpen(true)} className="btn-world-class inline-flex items-center gap-2 rounded-md bg-coral px-4 py-2 font-label text-label-lg text-on-coral hover:bg-coral-hover">
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">person_add</span>
                + Add Agent
              </button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-subtle bg-surface-subtle/80">
                  {["Agent", "Email", "Role", "Status", "Workload", "Actions"].map((h, i) => (
                    <th key={h} scope="col" className={cx("px-5 py-3 font-mono text-mono-sm font-bold tracking-wider text-on-surface-subtle uppercase", i === 4 && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-subtle">
                {visible.map((agent) => (
                  <tr key={agent.id} className="transition-colors hover:bg-surface-subtle/60">
                    <td className="px-5 py-3.5"><Avatar name={agent.name} tone={agent.active ? "coral" : "slate"} /></td>
                    <td className="px-5 py-3.5 text-body-md text-on-surface-muted">{agent.email}</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center rounded-md border border-outline-subtle bg-surface-subtle px-2 py-0.5 font-label text-label-sm text-on-surface-muted">
                        {agent.role}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label text-label-sm font-bold", agent.active ? "bg-success-container text-on-success-container" : "bg-surface-muted text-on-surface-subtle")}>
                        <span className={cx("h-1.5 w-1.5 rounded-full", agent.active ? "bg-success" : "bg-on-surface-subtle")} aria-hidden="true" />
                        {agent.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                          <span
                            className={cx("block h-full rounded-full", (workload.get(agent.id) ?? 0) >= 6 ? "bg-coral" : (workload.get(agent.id) ?? 0) >= 3 ? "bg-warning" : "bg-success")}
                            style={{ width: `${Math.min(100, Math.round(((workload.get(agent.id) ?? 0) / 10) * 100))}%` }}
                          />
                        </span>
                        <span className="w-14 font-mono text-mono-sm font-bold text-on-surface tabular-nums">
                          {workload.get(agent.id) ?? 0} open
                        </span>
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setConfirmAgent(agent)}
                        className={cx(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-1.5 font-label text-label-sm transition-colors focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none",
                          agent.active
                            ? "border-outline bg-surface text-on-surface hover:bg-surface-muted"
                            : "border-coral/40 bg-coral-subtle text-on-coral-container hover:bg-coral-container/60",
                        )}
                      >
                        <span className="material-symbols-outlined text-body-md" aria-hidden="true">{agent.active ? "person_off" : "person_check"}</span>
                        {agent.active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Collapsible company activity (recent ticket updates — no fake events) */}
      <section aria-label="Company Activity Log" className="card-shadow overflow-hidden rounded-xl border border-outline-subtle bg-surface">
        <button
          type="button"
          aria-expanded={activityOpen}
          aria-controls="activity-log-body"
          onClick={() => setActivityOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-4 border-b border-outline-subtle bg-surface-subtle/60 px-5 py-3.5 text-left transition-colors hover:bg-surface-muted/50 focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-coral-subtle/60 text-coral">
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">history</span>
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-title text-title-md font-bold text-on-surface">Company Activity Log</span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-outline-subtle bg-surface px-2 py-0.5 font-mono text-mono-sm text-on-surface-subtle">
                <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                Recently updated tickets
              </span>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-outline-subtle bg-surface px-2.5 py-1 text-on-surface-muted">
            <span className="font-label text-label-sm font-bold">{activityOpen ? "Hide" : "Show"}</span>
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">{activityOpen ? "expand_less" : "expand_more"}</span>
          </div>
        </button>

        {activityOpen ? (
          <div id="activity-log-body" className="bg-surface-subtle/30 p-5">
            {recent.length === 0 ? (
              <p className="text-body-sm text-on-surface-subtle">No ticket activity yet for {companyLabel}.</p>
            ) : (
              <ul className="relative flex flex-col gap-3.5 before:absolute before:top-4 before:bottom-4 before:left-[15px] before:w-px before:bg-outline-subtle">
                {recent.map((t) => (
                  <li key={t.id} className="relative pl-11">
                    <span className="absolute top-2 left-0 flex h-8 w-8 items-center justify-center rounded-full border border-outline-subtle bg-surface shadow-sm">
                      <span className="material-symbols-outlined text-body-md text-coral" aria-hidden="true">confirmation_number</span>
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-subtle bg-surface px-4 py-3 transition-colors hover:border-outline">
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <span className="rounded-md border border-outline-subtle bg-surface-subtle px-2 py-0.5 font-mono text-mono-sm font-bold text-on-surface-muted">{t.status.replace("_", " ")}</span>
                        <p className="min-w-0 truncate text-body-md text-on-surface">
                          <span className="font-bold">#{t.id}</span> {t.title}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-mono-sm text-on-surface-subtle">Updated {formatTime(t.updatedAt)} · {formatDateTime(t.updatedAt).split(" ")[0]}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </section>

      {/* Add agent modal */}
      {addOpen ? (
        <div role="dialog" aria-modal="true" aria-labelledby="agent-modal-title" className="fixed inset-0 z-40 flex items-center justify-center bg-on-canvas/40 p-6">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-outline-subtle bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-4 border-b border-outline-subtle px-6 py-4">
              <div className="flex flex-col gap-0.5">
                <h2 id="agent-modal-title" className="font-title text-title-lg text-on-surface">Add Agent</h2>
                <span className="text-body-sm text-on-surface-subtle">Scoped to {companyLabel} · role is always AGENT</span>
              </div>
              <button type="button" aria-label="Close add agent dialog" onClick={() => setAddOpen(false)} className="rounded-md p-1.5 text-on-surface-subtle hover:bg-surface-muted">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">close</span>
              </button>
            </div>
            <form onSubmit={(e) => void create(e)} className="flex flex-col gap-4 px-6 py-5" noValidate>
              {formError ? (
                <div role="alert" className="rounded-md border border-error/25 bg-error-container px-4 py-3 text-body-sm text-on-error-container">{formError}</div>
              ) : null}
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Full name</span>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Elena Rostova" className={modalInputCls} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Work email</span>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="agent@your-company.test" className={modalInputCls} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-surface">Temporary password</span>
                <input required type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className={modalInputCls} />
              </label>
              <div className="flex items-center justify-end gap-3 border-t border-outline-subtle pt-4">
                <button type="button" onClick={() => setAddOpen(false)} className="inline-flex min-h-11 items-center rounded-md border border-outline bg-surface px-5 py-2.5 font-label text-label-lg hover:bg-surface-muted">
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="btn-world-class inline-flex min-h-11 items-center gap-2 rounded-md bg-coral px-5 py-2.5 font-label text-label-lg text-on-coral hover:bg-coral-hover disabled:opacity-50">
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">person_add</span>
                  {creating ? "Adding…" : "Add Agent"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Confirm activate/deactivate modal */}
      {confirmAgent ? (
        <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-modal-title" aria-describedby="confirm-modal-desc" className="fixed inset-0 z-40 flex items-center justify-center bg-on-canvas/40 p-6">
          <div className="flex w-full max-w-md flex-col overflow-hidden rounded-lg border border-outline-subtle bg-surface shadow-xl">
            <div className="flex items-start gap-3 px-6 py-5">
              <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", confirmAgent.active ? "bg-error-container text-error" : "bg-success-container text-success")}>
                <span className="material-symbols-outlined" aria-hidden="true">{confirmAgent.active ? "person_off" : "person_check"}</span>
              </span>
              <div className="flex flex-col gap-1">
                <h2 id="confirm-modal-title" className="font-title text-title-md font-bold lg:text-title-lg text-on-surface">
                  {confirmAgent.active ? "Deactivate" : "Activate"} {confirmAgent.name}?
                </h2>
                <p id="confirm-modal-desc" className="text-body-sm text-on-surface-muted">
                  {confirmAgent.active
                    ? "They will be signed out immediately and cannot access tickets or live updates. Their history is preserved."
                    : "They will be able to sign in and handle tickets in this company again."}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-outline-subtle bg-surface-subtle/50 px-6 py-4">
              <button type="button" onClick={() => setConfirmAgent(null)} className="inline-flex min-h-11 items-center rounded-md border border-outline bg-surface px-5 py-2.5 font-label text-label-lg hover:bg-surface-muted">
                Cancel
              </button>
              <button
                type="button"
                disabled={toggling}
                onClick={() => void toggleActive(confirmAgent)}
                className={cx(
                  "inline-flex min-h-11 items-center rounded-md px-5 py-2.5 font-label text-label-lg text-white transition-colors disabled:opacity-50",
                  confirmAgent.active ? "bg-error hover:opacity-90" : "bg-coral hover:bg-coral-hover",
                )}
              >
                {toggling ? "Saving…" : confirmAgent.active ? "Deactivate Agent" : "Activate Agent"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
