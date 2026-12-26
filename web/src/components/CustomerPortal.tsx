"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, createTicket, listTickets } from "@/lib/api";
import {
  EmptyState,
  ErrorBanner,
  Field,
  Icon,
  inputCls,
  primaryBtnCls,
  PriorityLabel,
  SlaBadge,
  SkeletonRows,
  StatusBadge,
} from "@/components/ui";
import { cx, formatDateTime, formatFileSize } from "@/lib/utils";
import type { Priority, Ticket } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = [".pdf", ".png", ".jpg", ".jpeg"];

export default function CustomerPortal() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTickets({ page: 1, limit: 50, sort: "createdAt:desc" });
      setTickets(result.data);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load your tickets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function pickFile(next: File | null) {
    setFormError(null);
    if (!next) {
      setFile(null);
      return;
    }
    const ext = next.name.slice(next.name.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      setFormError("Attachment must be a PDF, PNG, or JPG file.");
      setFile(null);
      return;
    }
    if (next.size > MAX_BYTES) {
      setFormError(`Attachment is ${formatFileSize(next.size)} — the limit is 5 MB.`);
      setFile(null);
      return;
    }
    if (next.size === 0) {
      setFormError("Attachment file is empty.");
      setFile(null);
      return;
    }
    setFile(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!file) {
      setFormError("Please attach exactly one PDF, PNG, or JPG file (max 5 MB).");
      return;
    }
    setSubmitting(true);
    setUploadPct(10);
    try {
      const created = await createTicket({ title, description, priority, file });
      setUploadPct(100);
      setTitle("");
      setDescription("");
      setPriority("MEDIUM");
      setFile(null);
      await load();
      void created;
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create the ticket.");
    } finally {
      setSubmitting(false);
      setTimeout(() => setUploadPct(null), 600);
    }
  }

  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div>
        <h1 className="font-headline text-headline-md">My Tickets</h1>
        <p className="mt-1 text-body-sm text-on-surface-subtle">
          Only your own tickets are listed. Replies from support appear live.
        </p>

        <form onSubmit={(e) => void submit(e)} className="mt-5 space-y-4 rounded-xl border border-outline-subtle bg-surface p-5">
          <h2 className="font-title text-title-md font-bold">Create a ticket</h2>
          <Field label="Title">
            <input required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Short summary" className={inputCls} />
          </Field>
          <Field label="Description">
            <textarea required value={description} onChange={(e) => setDescription(e.target.value)} maxLength={10000} rows={4} placeholder="What happened, and what did you expect?" className={inputCls} />
          </Field>
          <Field label="Priority">
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={inputCls}>
              <option value="HIGH">High — blocking</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low — question / minor</option>
            </select>
          </Field>
          <Field label="Attachment (one PDF, PNG, or JPG — max 5 MB)" hint="Checked on the server by file content, not just the name.">
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-md border border-outline bg-surface px-3 py-2.5 text-body-sm"
            />
            {file ? (
              <span className="mt-1 block text-body-sm text-on-surface-subtle">
                {file.name} · {formatFileSize(file.size)}
              </span>
            ) : null}
          </Field>
          {uploadPct !== null ? (
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-valuenow={uploadPct}>
              <div className="h-full bg-plum transition-all" style={{ width: `${uploadPct}%` }} />
            </div>
          ) : null}
          {formError ? (
            <div role="alert" className="rounded-md border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
              {formError}
            </div>
          ) : null}
          <button type="submit" disabled={submitting} className={cx(primaryBtnCls, "w-full")}>
            <Icon name="add_circle" className="text-body-lg" />
            {submitting ? "Sending…" : "Create ticket"}
          </button>
        </form>
      </div>

      <div>
        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
        {loading ? (
          <div className="rounded-xl border border-outline-subtle bg-surface"><SkeletonRows rows={4} /></div>
        ) : tickets.length === 0 && !error ? (
          <div className="rounded-xl border border-outline-subtle bg-surface">
            <EmptyState icon="confirmation_number" title="No tickets yet" hint="Create your first ticket with the form — you’ll be able to follow replies here without refreshing." />
          </div>
        ) : (
          <ul className="space-y-3">
            {tickets.map((t) => (
              <li key={t.id} className="rounded-xl border border-outline-subtle bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <Link href={`/tickets/${t.id}`} className="min-w-0 font-title text-title-md font-bold text-on-surface hover:text-plum">
                    #{t.id} · {t.title}
                  </Link>
                  <StatusBadge status={t.status} />
                </div>
                <p className="mt-1 line-clamp-2 text-body-sm text-on-surface-subtle">{t.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-body-sm text-on-surface-subtle">
                  <PriorityLabel priority={t.priority} />
                  <SlaBadge ticket={t} />
                  <span>Updated {formatDateTime(t.updatedAt)}</span>
                  {t.attachment ? (
                    <span className="inline-flex items-center gap-1">
                      <Icon name="attach_file" className="text-body-md" /> {t.attachment.safeName}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        {total > tickets.length ? (
          <p className="mt-3 text-body-sm text-on-surface-subtle">Showing {tickets.length} of {total} tickets.</p>
        ) : null}
      </div>
    </section>
  );
}
