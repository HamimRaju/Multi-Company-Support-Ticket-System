import type { Priority } from '../generated/prisma/enums';

/** First-response targets in UTC calendar hours (no business-hours rule in the brief). */
export const SLA_HOURS: Record<Priority, number> = {
  HIGH: 2,
  MEDIUM: 8,
  LOW: 24,
};

export type SlaState = 'MET' | 'LATE' | 'AWAITING_FIRST_RESPONSE';

/** Due instant from the ticket's original creation time (never from "now" on later edits). */
export function computeFirstResponseDue(createdAt: Date, priority: Priority): Date {
  return new Date(createdAt.getTime() + SLA_HOURS[priority] * 60 * 60 * 1000);
}

/** Equality with the deadline is on time; strictly after it is late, before or after responding. */
export function computeSlaState(
  dueAt: Date,
  firstRespondedAt: Date | null,
  now: Date = new Date(),
): SlaState {
  if (firstRespondedAt) return firstRespondedAt.getTime() > dueAt.getTime() ? 'LATE' : 'MET';
  return now.getTime() > dueAt.getTime() ? 'LATE' : 'AWAITING_FIRST_RESPONSE';
}
