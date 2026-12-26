"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  createAgent,
  fetchMyCompany,
  listAgents,
  listTickets,
  patchAgent,
} from "@/lib/api";
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  Field,
  Icon,
  inputCls,
  primaryBtnCls,
  secondaryBtnCls,
  SkeletonRows,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime } from "@/lib/utils";
import type { Agent, Company, Ticket } from "@/lib/types";

export default function AgentsAdmin() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [recent, setRecent] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [agentList, myCompany, recentTickets] = await Promise.all([
        listAgents(),
        fetchMyCompany(),
        listTickets({ page: 1, limit: 5, sort: "updatedAt:desc" }),
      ]);
      setAgents(agentList);
      setCompany(myCompany);
      setRecent(recentTickets.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load agents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create the agent.");
    } finally {
      setCreating(false);
    }
  }

  async function setActive(agent: Agent, active: boolean) {
    setConfirmId(null);
    try {
      await patchAgent(agent.id, { active });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update the agent.");
    }
  }

  return (
    <section className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div>
        <h1 className="font-headline text-headline-md">Agents</h1>
        <p className="mt-1 text-body-sm text-on-surface-subtle">
          {company ? `${company.name} · ` : ""}Agents you create here belong only to your company.
          Disabling an agent revokes access immediately — history stays intact.
        </p>

        <form onSubmit={(e) => void create(e)} className="mt-5 grid gap-3 rounded-xl border border-outline-subtle bg-surface p-5 sm:grid-cols-3">
          <Field label="Name">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className={inputCls} />
          </Field>
          <Field label="Email">
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="agent@your-company.test" className={inputCls} />
          </Field>
          <Field label="Temporary password">
            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className={inputCls} />
          </Field>
          {formError ? (
            <div role="alert" className="rounded-md border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container sm:col-span-3">
              {formError}
            </div>
          ) : null}
          <div className="sm:col-span-3">
            <button type="submit" disabled={creating} className={primaryBtnCls}>
              <Icon name="person_add" className="text-body-lg" />
              {creating ? "Creating…" : "Add agent"}
            </button>
          </div>
        </form>

        <div className="mt-4">
          {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
          {loading ? (
            <div className="rounded-xl border border-outline-subtle bg-surface"><SkeletonRows rows={3} /></div>
          ) : agents.length === 0 && !error ? (
            <div className="rounded-xl border border-outline-subtle bg-surface">
              <EmptyState icon="group" title="No agents yet" hint="Add your first agent above to start assigning tickets." />
            </div>
          ) : (
            <ul className="divide-y divide-outline-subtle rounded-xl border border-outline-subtle bg-surface">
              {agents.map((agent) => (
                <li key={agent.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar name={agent.name} />
                  <div className="min-w-0 flex-1">
                    <p className="font-label text-label-md">{agent.name}</p>
                    <p className="truncate text-body-sm text-on-surface-subtle">{agent.email}</p>
                  </div>
                  <span className={cx("rounded-md px-2.5 py-1 font-label text-label-sm", agent.active ? "bg-success-container text-on-success-container" : "bg-surface-muted text-on-surface-subtle")}>
                    {agent.active ? "Active" : "Disabled"}
                  </span>
                  {confirmId === agent.id ? (
                    <span className="flex items-center gap-2">
                      <span className="text-body-sm">Confirm {agent.active ? "disable" : "activate"}?</span>
                      <button type="button" onClick={() => void setActive(agent, !agent.active)} className="min-h-11 rounded-md bg-error px-3 py-2 font-label text-label-sm text-white">
                        Confirm
                      </button>
                      <button type="button" onClick={() => setConfirmId(null)} className={secondaryBtnCls}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(agent.id)}
                      className={cx(secondaryBtnCls, "min-h-11")}
                    >
                      <Icon name={agent.active ? "person_off" : "person_check"} className="text-body-md" />
                      {agent.active ? "Disable" : "Activate"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <aside className="h-fit rounded-xl border border-outline-subtle bg-surface p-5" aria-label="Company activity preview">
        <h2 className="font-title text-title-md font-bold">Company activity preview</h2>
        <p className="mt-1 text-body-sm text-on-surface-subtle">
          Most recently updated tickets in {company?.name ?? "your company"}.
        </p>
        {loading ? (
          <div className="mt-4 h-24 animate-pulse rounded-md bg-surface-muted" />
        ) : recent.length === 0 ? (
          <p className="mt-4 text-body-sm text-on-surface-subtle">No tickets yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {recent.map((t) => (
              <li key={t.id} className="text-body-sm">
                <span className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-label text-label-sm">#{t.id} · {t.title}</span>
                  <StatusBadge status={t.status} />
                </span>
                <span className="text-on-surface-subtle">Updated {formatDateTime(t.updatedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </section>
  );
}
