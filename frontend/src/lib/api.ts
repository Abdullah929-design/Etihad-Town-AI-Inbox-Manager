import type {
  DepartmentRecord,
  EvalSuiteResponse,
  InboxMessage,
  LoginResponse,
  ProposedRecord,
  ReferencePlot,
  StaffUser,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const TOKEN_KEY = "etihad_jwt_token";
const USER_KEY = "etihad_staff_user";

export class UnauthorizedError extends Error {
  constructor(message = "Session expired. Please sign in again.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): StaffUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StaffUser;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: StaffUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getAuthToken();
  if (token) {
    return { ...extra, Authorization: `Bearer ${token}` };
  }
  return extra;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    clearAuthSession();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const text = await res.text();
    let message = text || `Request failed with ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { detail?: string };
      if (parsed?.detail) {
        message = parsed.detail;
      }
    } catch {
      // keep raw text
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || "Invalid credentials");
  }
  return res.json() as Promise<LoginResponse>;
}

export async function fetchMe(): Promise<StaffUser> {
  const res = await fetch(`${API_URL}/api/auth/me`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return handleResponse<StaffUser>(res);
}

export async function fetchMessages(): Promise<InboxMessage[]> {
  const res = await fetch(`${API_URL}/api/inbox/messages`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return handleResponse<InboxMessage[]>(res);
}

export async function deleteInboxMessage(messageId: number): Promise<void> {
  const res = await fetch(`${API_URL}/api/inbox/messages/${messageId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  await handleResponse<{ status: string }>(res);
}

export async function ingestMessage(formData: FormData): Promise<InboxMessage> {
  const res = await fetch(`${API_URL}/api/inbox/ingest`, {
    method: "POST",
    headers: authHeaders(),
    body: formData,
  });
  return handleResponse<InboxMessage>(res);
}

export async function answerFollowUp(
  proposalId: number,
  answer: string
): Promise<ProposedRecord> {
  const res = await fetch(`${API_URL}/api/proposals/${proposalId}/followup`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ answer }),
  });
  return handleResponse<ProposedRecord>(res);
}

export async function approveProposal(
  proposalId: number,
  payload: {
    reviewed_by: string;
    department?: string;
    record_type?: string;
    structured_data?: Record<string, unknown>;
  }
): Promise<DepartmentRecord> {
  const res = await fetch(`${API_URL}/api/proposals/${proposalId}/approve`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleResponse<DepartmentRecord>(res);
}

export async function rejectProposal(
  proposalId: number,
  payload: { reviewed_by: string; reason?: string }
): Promise<ProposedRecord> {
  const res = await fetch(`${API_URL}/api/proposals/${proposalId}/reject`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleResponse<ProposedRecord>(res);
}

export async function fetchDepartmentRecords(
  department?: string
): Promise<DepartmentRecord[]> {
  const url = department
    ? `${API_URL}/api/records?department=${encodeURIComponent(department)}`
    : `${API_URL}/api/records`;
  const res = await fetch(url, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return handleResponse<DepartmentRecord[]>(res);
}

export async function updateDepartmentRecord(
  recordId: number,
  payload: {
    department?: string;
    record_type?: string;
    structured_data?: Record<string, unknown>;
  }
): Promise<DepartmentRecord> {
  const res = await fetch(`${API_URL}/api/records/${recordId}`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleResponse<DepartmentRecord>(res);
}

export async function deleteDepartmentRecord(recordId: number): Promise<void> {
  const res = await fetch(`${API_URL}/api/records/${recordId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  await handleResponse<{ status: string }>(res);
}

export async function fetchReferencePlots(): Promise<ReferencePlot[]> {
  const res = await fetch(`${API_URL}/api/reference/plots`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  return handleResponse<ReferencePlot[]>(res);
}

export async function createReferencePlot(payload: {
  plot_number: string;
  block: string;
  size_marla: number;
  base_price_pkr: number;
  status: string;
}): Promise<ReferencePlot> {
  const res = await fetch(`${API_URL}/api/reference/plots`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleResponse<ReferencePlot>(res);
}

export async function updateReferencePlot(
  plotNumber: string,
  payload: {
    block?: string;
    size_marla?: number;
    status?: string;
    base_price_pkr?: number;
    owner_name?: string;
    owner_phone?: string;
  }
): Promise<ReferencePlot> {
  const res = await fetch(`${API_URL}/api/reference/plots/${encodeURIComponent(plotNumber)}`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleResponse<ReferencePlot>(res);
}

export async function deleteReferencePlot(plotNumber: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/reference/plots/${encodeURIComponent(plotNumber)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  await handleResponse<{ status: string }>(res);
}

export async function runEvalSuite(): Promise<EvalSuiteResponse> {
  const res = await fetch(`${API_URL}/api/evals/run`, {
    method: "POST",
    headers: authHeaders(),
  });
  return handleResponse<EvalSuiteResponse>(res);
}
