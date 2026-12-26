export type Role = "ADMIN" | "AGENT" | "CUSTOMER";
export type Priority = "HIGH" | "MEDIUM" | "LOW";
export type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type SlaState = "MET" | "LATE" | "AWAITING_FIRST_RESPONSE";

export interface CurrentUser {
  id: number;
  companyId: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

export interface Company {
  id: number;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentMeta {
  id: number;
  safeName: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export interface Ticket {
  id: number;
  title: string;
  description: string;
  priority: Priority;
  status: TicketStatus;
  customerDisplayName: string;
  assigneeDisplayName: string | null;
  assigneeId: number | null;
  createdAt: string;
  updatedAt: string;
  firstResponseDueAt: string;
  firstRespondedAt: string | null;
  slaState: SlaState;
  attachment: AttachmentMeta | null;
}

export interface Message {
  id: number;
  authorDisplayName: string;
  body: string;
  createdAt: string;
  kind?: "PUBLIC" | "INTERNAL";
  authorRole?: Role;
}

export interface ActivityEntry {
  id: number;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
  actorDisplayName?: string;
  actorRole?: Role;
}

export interface Agent {
  id: number;
  companyId: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Paged<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
}

export interface TicketListParams {
  status?: TicketStatus | "";
  priority?: Priority | "";
  agentId?: number | "";
  q?: string;
  sort?: string;
  page?: number;
  limit?: number;
}
