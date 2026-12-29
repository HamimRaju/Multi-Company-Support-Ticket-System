import type {
  ActivityEntry,
  Agent,
  Company,
  CurrentUser,
  Message,
  Paged,
  Ticket,
  TicketListParams,
} from "./types";

// Strip trailing slashes: a NEXT_PUBLIC_API_URL copied with a trailing "/"
// would otherwise produce "//auth/login", which Nest answers with 404.
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
).replace(/\/+$/, "");

// Bound every request so a sleeping/unreachable API (e.g. a free-tier host
// cold-starting) fails with an error instead of hanging forever with the
// submit button stuck in its disabled "busy" state.
const REQUEST_TIMEOUT_MS = 60_000;

function timeoutSignal(init: RequestInit): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const callerSignal = init.signal;
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort(callerSignal.reason);
    else callerSignal.addEventListener("abort", () => controller.abort(callerSignal.reason), { once: true });
  }
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

const TOKEN_KEY = "harbor-token";
const USER_KEY = "harbor-user";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string, user: CurrentUser) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function getStoredUser(): CurrentUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CurrentUser;
  } catch {
    return null;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const isForm = init.body instanceof FormData;
  if (!isForm && init.body) headers.set("Content-Type", "application/json");
  let response: Response;
  const timeout = timeoutSignal(init);
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers, signal: timeout.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(
        0,
        "The API took too long to respond. It may be waking up — please try again in a moment.",
      );
    }
    throw new ApiError(
      0,
      `Cannot reach the API at ${API_BASE_URL}. Is the Nest server running?`,
    );
  } finally {
    timeout.clear();
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body?.message === "string") message = body.message;
      else if (Array.isArray(body?.message)) message = body.message.join("; ");
    } catch {
      /* keep generic message */
    }
    if (response.status === 401) clearToken();
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as T;
}

export async function login(email: string, password: string) {
  const result = await request<{ accessToken: string; user: CurrentUser }>(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ email, password }) },
  );
  setToken(result.accessToken, result.user);
  return result.user;
}

export const fetchMe = () => request<CurrentUser>("/auth/me");
export const fetchMyCompany = () => request<Company>("/companies/me");

export function listTickets(params: TicketListParams) {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.priority) qs.set("priority", params.priority);
  if (params.agentId !== "" && params.agentId != null)
    qs.set("agentId", String(params.agentId));
  if (params.q) qs.set("q", params.q);
  if (params.sort) qs.set("sort", params.sort);
  qs.set("page", String(params.page ?? 1));
  qs.set("limit", String(params.limit ?? 20));
  return request<Paged<Ticket>>(`/tickets?${qs.toString()}`);
}

export const getTicket = (id: number) => request<Ticket>(`/tickets/${id}`);
export const getMessages = (id: number) =>
  request<Message[]>(`/tickets/${id}/messages`);
export const getActivity = (id: number) =>
  request<ActivityEntry[]>(`/tickets/${id}/activity`);

export function createTicket(input: {
  title: string;
  description: string;
  priority: string;
  file: File;
}) {
  const form = new FormData();
  form.append("title", input.title);
  form.append("description", input.description);
  form.append("priority", input.priority);
  form.append("file", input.file);
  return request<Ticket>("/tickets", { method: "POST", body: form });
}

export const patchStatus = (id: number, status: string) =>
  request<Ticket>(`/tickets/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
export const patchPriority = (id: number, priority: string) =>
  request<Ticket>(`/tickets/${id}/priority`, {
    method: "PATCH",
    body: JSON.stringify({ priority }),
  });
export const patchAssignee = (id: number, assigneeId: number | null) =>
  request<Ticket>(`/tickets/${id}/assignee`, {
    method: "PATCH",
    body: JSON.stringify({ assigneeId }),
  });
export const postReply = (id: number, body: string) =>
  request<Message>(`/tickets/${id}/replies`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
export const postNote = (id: number, body: string) =>
  request<Message>(`/tickets/${id}/notes`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });

/** Authenticated blob download — the JWT never appears in a URL. */
export async function downloadAttachment(ticketId: number, safeName: string) {
  const token = getToken();
  let response: Response;
  const timeout = timeoutSignal({});
  try {
    response = await fetch(`${API_BASE_URL}/tickets/${ticketId}/attachment`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: timeout.signal,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the API to download the attachment.");
  } finally {
    timeout.clear();
  }
  if (!response.ok) throw new ApiError(response.status, "Attachment not available");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export const listAgents = () => request<Agent[]>("/agents");
export const fetchWorkload = () =>
  request<{ agentId: number; openTickets: number }[]>("/agents/workload");
export const createAgent = (input: { name: string; email: string; password: string }) =>
  request<Agent>("/agents", { method: "POST", body: JSON.stringify(input) });
export const patchAgent = (id: number, patch: { active?: boolean }) =>
  request<Agent>(`/agents/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
