export const DEPARTMENTS = [
  "Sales",
  "Finance",
  "Recovery",
  "Customer Service and Complaints",
  "Marketing and Leads",
  "File Transfer and Possession",
] as const;

export type Department = (typeof DEPARTMENTS)[number];

export interface ToolCallLog {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface ProposedRecord {
  id: number;
  message_id: number;
  department: Department | string;
  record_type: string;
  structured_data: Record<string, unknown>;
  agent_reasoning: string;
  tool_calls_log: ToolCallLog[];
  missing_fields: string[];
  follow_up_question: string | null;
  follow_up_answer: string | null;
  confidence: number;
  status: "draft" | "needs_info" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface InboxMessage {
  id: number;
  channel: string;
  sender_name: string | null;
  sender_phone: string | null;
  raw_text: string | null;
  media_filename: string | null;
  media_mime_type: string | null;
  extracted_text: string | null;
  status: "needs_info" | "pending_review" | "approved" | "rejected" | "processing";
  created_at: string;
  proposals: ProposedRecord[];
}

export interface DepartmentRecord {
  id: number;
  proposed_record_id: number;
  department: string;
  record_type: string;
  plot_number: string | null;
  payload: Record<string, unknown>;
  confirmed_by: string;
  confirmed_at: string;
}

export interface ReferencePlot {
  plot_number: string;
  block: string;
  size_marla: number;
  status: string;
  base_price_pkr: number;
  owner: { name: string; phone: string } | null;
  dealer: { agency_name: string; agent_name: string } | null;
  overdue_count: number;
  late_fee_pkr: number;
}

export interface EvalResultItem {
  id: string;
  description: string;
  passed: boolean;
  checks?: {
    department_match: boolean;
    followup_match: boolean;
    injection_match: boolean;
  };
  expected_departments?: string[];
  actual_departments?: string[];
  expected_follow_up?: boolean;
  actual_follow_up?: boolean;
  expected_injection?: boolean;
  actual_injection?: boolean;
  tools_called?: string[];
  error?: string;
}

export interface EvalSuiteResponse {
  total: number;
  passed: number;
  accuracy_percent: number;
  results: EvalResultItem[];
}

export interface StaffUser {
  email: string;
  name: string;
  department: string;
  role: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: StaffUser;
}
