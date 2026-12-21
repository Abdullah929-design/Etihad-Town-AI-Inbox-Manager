"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { DEPARTMENTS, type DepartmentRecord } from "@/lib/types";

interface ConfirmedRecordsTableProps {
  records: DepartmentRecord[];
  onUpdate: (
    recordId: number,
    payload: {
      department: string;
      record_type: string;
      structured_data: Record<string, unknown>;
    }
  ) => Promise<void>;
  onDelete: (recordId: number) => Promise<void>;
}

function formatLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ConfirmedRecordsTable({
  records,
  onUpdate,
  onDelete,
}: ConfirmedRecordsTableProps) {
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDept, setEditDept] = useState<string>("");
  const [editType, setEditType] = useState<string>("");
  const [editFields, setEditFields] = useState<Record<string, unknown>>({});
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const startEdit = (r: DepartmentRecord) => {
    setEditingId(r.id);
    setExpandedIds((prev) => ({ ...prev, [r.id]: true }));
    setEditDept(r.department);
    setEditType(r.record_type);
    setEditFields({ ...(r.payload || {}) });
    setNewKey("");
    setNewVal("");
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const handleSave = async (id: number) => {
    setBusyId(id);
    try {
      await onUpdate(id, {
        department: editDept,
        record_type: editType,
        structured_data: editFields,
      });
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(`Delete confirmed record #${id}?`)) return;
    setBusyId(id);
    try {
      await onDelete(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddField = () => {
    const trimmed = newKey.trim();
    if (!trimmed) return;
    setEditFields((prev) => ({ ...prev, [trimmed]: newVal }));
    setNewKey("");
    setNewVal("");
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead className="sticky top-0 border-b border-[#E5E7EB] bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672]">
          <tr>
            <th className="w-10 px-4 py-3"></th>
            <th className="px-4 py-3">ID</th>
            <th className="px-4 py-3">Department</th>
            <th className="px-4 py-3">Record Type</th>
            <th className="px-4 py-3">Plot</th>
            <th className="px-4 py-3">Summary</th>
            <th className="px-4 py-3">Confirmed By</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F1F2F4]">
          {records.map((r) => {
            const isExpanded = !!expandedIds[r.id];
            const isEditing = editingId === r.id;
            const entries = Object.entries(r.payload || {});
            const summaryText = entries
              .slice(0, 3)
              .map(([k, v]) => `${formatLabel(k)}: ${v ?? "—"}`)
              .join(" · ");

            return (
              <React.Fragment key={r.id}>
                <tr className="transition hover:bg-[#FAF9F6]">
                  <td className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleExpand(r.id)}
                      className="rounded p-1 text-[#8A94A0] transition hover:bg-[#F1F2F4] hover:text-[#0B1D35]"
                      title={isExpanded ? "Collapse details" : "Expand details"}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#5C6672]">
                    #{r.id}
                  </td>
                  <td className="px-4 py-3.5 font-medium text-[#0B1D35]">
                    {r.department}
                  </td>
                  <td className="px-4 py-3.5 text-[#5C6672]">
                    {formatLabel(r.record_type)}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs font-medium tabular-nums text-[#0B1D35]">
                    {r.plot_number || "—"}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3.5 text-xs text-[#5C6672]">
                    {summaryText || "—"}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[#5C6672]">
                    {r.confirmed_by}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => toggleExpand(r.id)}
                      className="h-7 rounded border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                    >
                      {isExpanded ? "Collapse" : "Details"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(r)}
                      className="h-7 rounded border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => handleDelete(r.id)}
                      className="h-7 rounded border border-transparent px-2.5 text-xs font-medium text-[#8A94A0] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </td>
                </tr>

                {isExpanded && (
                  <tr className="bg-[#FAF9F6]">
                    <td colSpan={8} className="px-8 py-5 border-t border-[#F1F2F4]">
                      {isEditing ? (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                            <span className="text-xs font-semibold text-[#0B1D35]">
                              Edit Record{" "}
                              <span className="font-mono tabular-nums text-[#5C6672]">
                                #{r.id}
                              </span>
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={cancelEdit}
                                className="h-8 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busyId === r.id}
                                onClick={() => handleSave(r.id)}
                                className="h-8 rounded-md bg-[#16427C] px-3.5 text-xs font-medium text-white transition hover:bg-[#10325E] disabled:opacity-50"
                              >
                                {busyId === r.id ? "Saving..." : "Save Changes"}
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672] mb-1.5">
                                Department
                              </label>
                              <select
                                value={editDept}
                                onChange={(e) => setEditDept(e.target.value)}
                                className="h-9 w-full rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                              >
                                {DEPARTMENTS.map((d) => (
                                  <option key={d} value={d}>
                                    {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672] mb-1.5">
                                Record Type
                              </label>
                              <input
                                type="text"
                                value={editType}
                                onChange={(e) => setEditType(e.target.value)}
                                className="h-9 w-full rounded-md border border-[#D8DCE2] bg-white px-3 font-mono text-xs text-[#0B1D35] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {Object.entries(editFields).map(([k, v]) => (
                              <div key={k}>
                                <label className="block text-[11px] font-medium text-[#5C6672] mb-1">
                                  {formatLabel(k)}
                                </label>
                                <input
                                  type="text"
                                  value={v === null || v === undefined ? "" : String(v)}
                                  onChange={(e) =>
                                    setEditFields((prev) => ({
                                      ...prev,
                                      [k]: e.target.value,
                                    }))
                                  }
                                  className="h-9 w-full rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                                />
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-[#E5E7EB]">
                            <input
                              type="text"
                              value={newKey}
                              onChange={(e) => setNewKey(e.target.value)}
                              placeholder="Field name"
                              className="h-9 w-44 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                            />
                            <input
                              type="text"
                              value={newVal}
                              onChange={(e) => setNewVal(e.target.value)}
                              placeholder="Value"
                              className="h-9 flex-1 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                            />
                            <button
                              type="button"
                              onClick={handleAddField}
                              className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                            >
                              <Plus className="h-3.5 w-3.5" /> Add Field
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="mb-3 flex items-center justify-between">
                            <span className="text-xs font-medium text-[#5C6672]">
                              Record{" "}
                              <span className="font-mono tabular-nums text-[#0B1D35]">
                                #{r.id}
                              </span>{" "}
                              · Confirmed {new Date(r.confirmed_at).toLocaleString()}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleExpand(r.id)}
                              className="text-xs font-medium text-[#5C6672] hover:text-[#0B1D35]"
                            >
                              Collapse
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3 border-t border-[#E5E7EB] pt-3">
                            {entries.map(([k, v]) => (
                              <div key={k} className="min-w-0">
                                <div className="text-[11px] font-medium text-[#8A94A0]">
                                  {formatLabel(k)}
                                </div>
                                <div className="mt-0.5 text-xs font-medium text-[#0B1D35] break-words">
                                  {v === null || v === undefined || v === ""
                                    ? "—"
                                    : String(v)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}

          {records.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-12 text-center text-xs text-[#8A94A0]">
                No confirmed records yet. Confirm a draft in the Inbox tab to save it here.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
