"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { DEPARTMENTS, type ProposedRecord } from "@/lib/types";

interface ProposalInspectorProps {
  proposal: ProposedRecord;
  operatorName: string;
  onApprove: (
    proposalId: number,
    payload: {
      reviewed_by: string;
      department: string;
      record_type: string;
      structured_data: Record<string, unknown>;
    }
  ) => Promise<void>;
  onReject: (proposalId: number) => Promise<void>;
  onFollowUp: (proposalId: number, answer: string) => Promise<void>;
}

export function ProposalInspector({
  proposal,
  operatorName,
  onApprove,
  onReject,
  onFollowUp,
}: ProposalInspectorProps) {
  const [department, setDepartment] = useState<string>(proposal.department);
  const [recordType, setRecordType] = useState<string>(proposal.record_type);
  const [fields, setFields] = useState<Record<string, unknown>>(proposal.structured_data || {});
  const [showTools, setShowTools] = useState(false);
  const [followUpText, setFollowUpText] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDepartment(proposal.department);
    setRecordType(proposal.record_type);
    setFields(proposal.structured_data || {});
  }, [proposal]);

  const isLocked = proposal.status === "approved" || proposal.status === "rejected";
  const hasSecurityNote = proposal.agent_reasoning.startsWith("[SECURITY:");

  const handleFieldChange = (key: string, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddField = () => {
    const trimmed = newKey.trim();
    if (!trimmed) return;
    setFields((prev) => ({ ...prev, [trimmed]: newVal }));
    setNewKey("");
    setNewVal("");
  };

  const handleApproveClick = async () => {
    setBusy(true);
    try {
      await onApprove(proposal.id, {
        reviewed_by: operatorName,
        department,
        record_type: recordType,
        structured_data: fields,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRejectClick = async () => {
    setBusy(true);
    try {
      await onReject(proposal.id);
    } finally {
      setBusy(false);
    }
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpText.trim()) return;
    setBusy(true);
    try {
      await onFollowUp(proposal.id, followUpText.trim());
      setFollowUpText("");
    } finally {
      setBusy(false);
    }
  };

  const statusDotClass =
    proposal.status === "approved"
      ? "bg-[#7AC143]"
      : proposal.status === "needs_info"
        ? "bg-amber-500"
        : proposal.status === "rejected"
          ? "bg-rose-500"
          : "bg-[#16427C]";

  const statusLabel =
    proposal.status === "approved"
      ? "Confirmed"
      : proposal.status === "needs_info"
        ? "Needs Clarification"
        : proposal.status === "rejected"
          ? "Rejected"
          : "Pending Review";

  return (
    <div className="border border-[#E5E7EB] bg-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F2F4] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs font-medium tabular-nums text-[#0B1D35]">
            Record #{proposal.id}
          </span>
          <span className="text-xs text-[#8A94A0] font-mono tabular-nums">
            {Math.round(proposal.confidence * 100)}% confidence
          </span>
        </div>

        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1D35]">
          <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
          {statusLabel}
        </span>
      </div>

      <div className="divide-y divide-[#F1F2F4]">
        {/* Security Warning if Prompt Injection Detected */}
        {hasSecurityNote && (
          <div className="bg-rose-50/70 px-5 py-3 text-xs text-rose-900">
            <p className="font-semibold">Untrusted Instruction Ignored</p>
            <p className="mt-0.5 text-rose-800">{proposal.agent_reasoning}</p>
          </div>
        )}

        {/* Follow-up Question Banner */}
        {proposal.status === "needs_info" && proposal.follow_up_question && (
          <div className="bg-amber-50/60 px-5 py-3.5 space-y-2.5">
            <div className="text-xs text-[#0B1D35]">
              <p className="font-semibold">
                Missing details:{" "}
                <span className="font-mono text-[#5C6672]">
                  {proposal.missing_fields.join(", ") || "required fields"}
                </span>
              </p>
              <p className="mt-1 text-[#5C6672]">{proposal.follow_up_question}</p>
            </div>
            <form onSubmit={handleFollowUpSubmit} className="flex gap-2">
              <input
                type="text"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                placeholder="Enter clarification from sender..."
                className="h-9 flex-1 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
              />
              <button
                type="submit"
                disabled={busy || !followUpText.trim()}
                className="h-9 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs font-medium text-[#0B1D35] transition hover:bg-[#F7F7F5] disabled:opacity-50"
              >
                {busy ? "Updating..." : "Update Draft"}
              </button>
            </form>
          </div>
        )}

        {/* Department & Record Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-5 py-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672] mb-1.5">
              Department
            </label>
            <select
              disabled={isLocked}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-9 w-full rounded-md border border-[#D8DCE2] bg-white px-3 text-xs font-medium text-[#0B1D35] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15 disabled:bg-[#F7F7F5] disabled:text-[#5C6672]"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672] mb-1.5">
              Record Type
            </label>
            <input
              disabled={isLocked}
              type="text"
              value={recordType}
              onChange={(e) => setRecordType(e.target.value)}
              className="h-9 w-full rounded-md border border-[#D8DCE2] bg-white px-3 font-mono text-xs text-[#0B1D35] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15 disabled:bg-[#F7F7F5] disabled:text-[#5C6672]"
            />
          </div>
        </div>

        {/* Editable Structured Fields */}
        <div className="px-5 py-4">
          <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672]">
            Record Fields
          </div>
          <div className="space-y-2">
            {Object.entries(fields).map(([key, val]) => (
              <div key={key} className="grid grid-cols-12 gap-3 items-center">
                <span
                  className="col-span-4 text-xs font-medium text-[#5C6672] truncate"
                  title={key}
                >
                  {key}
                </span>
                <input
                  disabled={isLocked}
                  type="text"
                  value={val === null || val === undefined ? "" : String(val)}
                  onChange={(e) => handleFieldChange(key, e.target.value)}
                  className="col-span-8 h-9 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15 disabled:bg-[#F7F7F5] disabled:text-[#5C6672]"
                />
              </div>
            ))}
          </div>

          {!isLocked && (
            <div className="mt-3 flex items-center gap-2 pt-2">
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Field name"
                className="h-9 w-1/3 rounded-md border border-[#D8DCE2] bg-white px-2.5 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
              />
              <input
                type="text"
                value={newVal}
                onChange={(e) => setNewVal(e.target.value)}
                placeholder="Value"
                className="h-9 flex-1 rounded-md border border-[#D8DCE2] bg-white px-2.5 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
              />
              <button
                type="button"
                onClick={handleAddField}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          )}
        </div>

        {/* Notes */}
        {!hasSecurityNote && proposal.agent_reasoning && (
          <div className="px-5 py-3.5 text-xs leading-relaxed text-[#5C6672]">
            <span className="font-semibold text-[#0B1D35]">Notes: </span>
            {proposal.agent_reasoning}
          </div>
        )}

        {/* Collapsible Verification Log */}
        {proposal.tool_calls_log && proposal.tool_calls_log.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowTools(!showTools)}
              className="flex w-full items-center justify-between px-5 py-3 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
            >
              <span className="tabular-nums">
                Verification Log ({proposal.tool_calls_log.length})
              </span>
              {showTools ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {showTools && (
              <div className="border-t border-[#F1F2F4] bg-[#F7F7F5] px-5 py-3 space-y-2 max-h-56 overflow-y-auto">
                {proposal.tool_calls_log.map((tc, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border border-[#E5E7EB] bg-white p-2.5 text-[11px]"
                  >
                    <div className="font-mono font-medium text-[#16427C]">
                      {tc.tool}({JSON.stringify(tc.args)})
                    </div>
                    <pre className="mt-1.5 overflow-x-auto font-mono text-[#5C6672]">
                      {JSON.stringify(tc.result, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Action Footer */}
        {!isLocked ? (
          <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-[#FAF9F6]">
            <button
              type="button"
              disabled={busy}
              onClick={handleRejectClick}
              className="h-9 rounded-md border border-[#D8DCE2] bg-white px-3.5 text-xs font-medium text-[#5C6672] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleApproveClick}
              className="h-9 rounded-md bg-[#16427C] px-4 text-xs font-medium text-white transition hover:bg-[#10325E] disabled:opacity-50"
            >
              {busy ? "Saving..." : "Confirm & Save"}
            </button>
          </div>
        ) : (
          <div className="px-5 py-3 text-right text-xs text-[#8A94A0]">
            {proposal.status === "approved" ? "Confirmed" : "Rejected"} by{" "}
            <span className="font-medium text-[#5C6672]">{proposal.reviewed_by}</span>
          </div>
        )}
      </div>
    </div>
  );
}
