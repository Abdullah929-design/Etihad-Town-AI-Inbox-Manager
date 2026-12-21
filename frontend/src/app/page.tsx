"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { ConfirmedRecordsTable } from "@/components/ConfirmedRecordsTable";
import { LandingAuthPage } from "@/components/LandingAuthPage";
import { MessageComposer } from "@/components/MessageComposer";
import { ProposalInspector } from "@/components/ProposalInspector";
import {
  UnauthorizedError,
  answerFollowUp,
  approveProposal,
  clearAuthSession,
  createReferencePlot,
  deleteDepartmentRecord,
  deleteInboxMessage,
  deleteReferencePlot,
  fetchDepartmentRecords,
  fetchMe,
  fetchMessages,
  fetchReferencePlots,
  getAuthToken,
  getStoredUser,
  ingestMessage,
  rejectProposal,
  updateDepartmentRecord,
  updateReferencePlot,
} from "@/lib/api";
import {
  DEPARTMENTS,
  type DepartmentRecord,
  type InboxMessage,
  type ReferencePlot,
  type StaffUser,
} from "@/lib/types";

type ActiveTab = "inbox" | "records" | "registry";

export default function OneInboxPage() {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>("inbox");

  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [selectedMsgId, setSelectedMsgId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [popupError, setPopupError] = useState<string | null>(null);

  const [deptFilter, setDeptFilter] = useState<string>("");
  const [records, setRecords] = useState<DepartmentRecord[]>([]);
  const [plots, setPlots] = useState<ReferencePlot[]>([]);
  const [newPlotNum, setNewPlotNum] = useState("");
  const [newPlotSize, setNewPlotSize] = useState("5");
  const [newPlotPrice, setNewPlotPrice] = useState("4400000");

  const [editingPlotNum, setEditingPlotNum] = useState<string | null>(null);
  const [editPlotBlock, setEditPlotBlock] = useState("");
  const [editPlotSize, setEditPlotSize] = useState("5");
  const [editPlotStatus, setEditPlotStatus] = useState("available");
  const [editPlotPrice, setEditPlotPrice] = useState("4400000");
  const [editOwnerName, setEditOwnerName] = useState("");
  const [editOwnerPhone, setEditOwnerPhone] = useState("");

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof UnauthorizedError) {
      setUser(null);
      setErrorMsg(null);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallback);
  }, []);

  const loadInbox = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const data = await fetchMessages();
      setMessages(data);
      if (data.length > 0 && selectedMsgId === null) {
        setSelectedMsgId(data[0].id);
      }
      setErrorMsg(null);
    } catch (err) {
      handleApiError(err, "Failed to connect to backend API.");
    }
  }, [selectedMsgId, handleApiError]);

  const loadRecords = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const data = await fetchDepartmentRecords(deptFilter || undefined);
      setRecords(data);
    } catch (err) {
      handleApiError(err, "Failed to load confirmed records.");
    }
  }, [deptFilter, handleApiError]);

  const loadPlots = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const data = await fetchReferencePlots();
      setPlots(data);
    } catch (err) {
      handleApiError(err, "Failed to load plots.");
    }
  }, [handleApiError]);

  useEffect(() => {
    const token = getAuthToken();
    const cached = getStoredUser();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    if (cached) setUser(cached);
    fetchMe()
      .then((me) => setUser(me))
      .catch(() => {
        clearAuthSession();
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (user) {
      loadInbox();
    }
  }, [user, loadInbox]);

  useEffect(() => {
    if (!user) return;
    if (activeTab === "records") loadRecords();
    if (activeTab === "registry") loadPlots();
  }, [user, activeTab, loadRecords, loadPlots]);

  const handleIngest = async (formData: FormData) => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await ingestMessage(formData);
      await loadInbox();
      setSelectedMsgId(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to process message.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApprove = async (
    proposalId: number,
    payload: {
      reviewed_by: string;
      department: string;
      record_type: string;
      structured_data: Record<string, unknown>;
    }
  ) => {
    setErrorMsg(null);
    setPopupError(null);
    try {
      await approveProposal(proposalId, payload);
      await loadInbox();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        setUser(null);
        return;
      }
      const msg = err instanceof Error ? err.message : "Failed to approve proposal.";
      setPopupError(msg);
    }
  };

  const handleReject = async (proposalId: number) => {
    await rejectProposal(proposalId, {
      reviewed_by: user ? `${user.name} (${user.department})` : "Staff Operator",
    });
    await loadInbox();
  };

  const handleFollowUp = async (proposalId: number, answer: string) => {
    await answerFollowUp(proposalId, answer);
    await loadInbox();
  };

  const handleUpdateRecord = async (
    recordId: number,
    payload: {
      department: string;
      record_type: string;
      structured_data: Record<string, unknown>;
    }
  ) => {
    setErrorMsg(null);
    try {
      await updateDepartmentRecord(recordId, payload);
      await Promise.all([loadRecords(), loadInbox(), loadPlots()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update record.");
    }
  };

  const handleDeleteRecord = async (recordId: number) => {
    setErrorMsg(null);
    try {
      await deleteDepartmentRecord(recordId);
      await Promise.all([loadRecords(), loadInbox(), loadPlots()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete record.");
    }
  };

  const handleAddPlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlotNum.trim()) return;
    setErrorMsg(null);
    try {
      const trimmed = newPlotNum.trim().toUpperCase();
      await createReferencePlot({
        plot_number: trimmed,
        block: trimmed.includes("-") ? trimmed.split("-")[0] : "A",
        size_marla: Number(newPlotSize) || 5,
        base_price_pkr: Number(newPlotPrice) || 4400000,
        status: "available",
      });
      setNewPlotNum("");
      await loadPlots();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add plot.");
    }
  };

  const handleDeletePlot = async (plotNumber: string) => {
    if (!window.confirm(`Delete plot ${plotNumber} from Plot Registry?`)) return;
    setErrorMsg(null);
    try {
      await deleteReferencePlot(plotNumber);
      await loadPlots();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete plot.");
    }
  };

  const startEditPlot = (p: ReferencePlot) => {
    setEditingPlotNum(p.plot_number);
    setEditPlotBlock(p.block);
    setEditPlotSize(String(p.size_marla));
    setEditPlotStatus(p.status);
    setEditPlotPrice(String(p.base_price_pkr));
    setEditOwnerName(p.owner?.name || "");
    setEditOwnerPhone(p.owner?.phone || "");
  };

  const handleSavePlot = async (plotNumber: string) => {
    setErrorMsg(null);
    try {
      await updateReferencePlot(plotNumber, {
        block: editPlotBlock,
        size_marla: Number(editPlotSize) || 5,
        status: editPlotStatus,
        base_price_pkr: Number(editPlotPrice) || 0,
        owner_name: editOwnerName,
        owner_phone: editOwnerPhone,
      });
      setEditingPlotNum(null);
      await loadPlots();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update plot.");
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    if (!window.confirm(`Delete message #${messageId} from inbox?`)) return;
    setErrorMsg(null);
    try {
      await deleteInboxMessage(messageId);
      if (selectedMsgId === messageId) {
        setSelectedMsgId(null);
      }
      await Promise.all([loadInbox(), loadRecords()]);
    } catch (err) {
      handleApiError(err, "Failed to delete message.");
    }
  };

  const handleLogout = () => {
    clearAuthSession();
    setUser(null);
    setMessages([]);
    setRecords([]);
    setPlots([]);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F5] text-xs font-medium text-[#5C6672]">
        Loading Etihad Town Operations...
      </div>
    );
  }

  if (!user) {
    return <LandingAuthPage onAuthenticated={(u) => setUser(u)} />;
  }

  const operatorName = `${user.name} (${user.department})`;
  const filteredMessages = messages.filter((m) =>
    statusFilter === "all" ? true : m.status === statusFilter
  );
  const selectedMessage =
    messages.find((m) => m.id === selectedMsgId) || filteredMessages[0] || null;
  const pendingCount = messages.filter(
    (m) => m.status === "pending_review" || m.status === "needs_info"
  ).length;

  const statusDotForMessage = (status: InboxMessage["status"]) => {
    if (status === "approved") return "bg-[#7AC143]";
    if (status === "needs_info") return "bg-amber-500";
    if (status === "rejected") return "bg-rose-500";
    return "bg-[#16427C]";
  };

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#F7F7F5] text-[#0B1D35] ${
        activeTab === "inbox" ? "lg:h-screen lg:overflow-hidden" : ""
      }`}
    >
      {/* Sleek 56px Top Navigation Bar */}
      <header className="sticky top-0 z-20 h-14 border-b border-[#E5E7EB] bg-white">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between px-5">
          <div className="flex items-center gap-6 h-full">
            <div className="flex items-center gap-3">
              <img
                src="/etihad-town-logo.png"
                alt="Etihad Town"
                className="h-8 w-auto object-contain"
              />
              <div className="h-4 w-px bg-[#E5E7EB] hidden sm:block" />
              <span className="hidden sm:inline text-xs font-semibold tracking-[-0.01em] text-[#0B1D35]">
                One Inbox
              </span>
            </div>

            <nav className="flex h-full items-center gap-5">
              <button
                onClick={() => setActiveTab("inbox")}
                className={`relative flex h-full items-center gap-2 border-b-2 text-[13px] font-medium transition ${activeTab === "inbox"
                    ? "border-[#16427C] text-[#0B1D35]"
                    : "border-transparent text-[#5C6672] hover:text-[#0B1D35]"
                  }`}
              >
                Inbox
                {pendingCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#5C6672]">
                    {pendingCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab("records")}
                className={`relative flex h-full items-center border-b-2 text-[13px] font-medium transition ${activeTab === "records"
                    ? "border-[#16427C] text-[#0B1D35]"
                    : "border-transparent text-[#5C6672] hover:text-[#0B1D35]"
                  }`}
              >
                Confirmed Records
              </button>
              <button
                onClick={() => setActiveTab("registry")}
                className={`relative flex h-full items-center border-b-2 text-[13px] font-medium transition ${activeTab === "registry"
                    ? "border-[#16427C] text-[#0B1D35]"
                    : "border-transparent text-[#5C6672] hover:text-[#0B1D35]"
                  }`}
              >
                Plot Registry
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 text-xs">
              <span className="font-medium text-[#0B1D35]">{user.name}</span>
              <span className="text-[#8A94A0]">·</span>
              <span className="text-[#5C6672]">{user.department}</span>
            </div>
            <button
              onClick={handleLogout}
              className="h-8 rounded-md border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Error Popup Modal */}
      {popupError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1D35]/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-[#0B1D35]">
                Cannot Confirm Record
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5C6672]">
                {popupError}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[#F1F2F4] pt-3">
              {popupError.toLowerCase().includes("registry") && (
                <button
                  type="button"
                  onClick={() => {
                    setPopupError(null);
                    setActiveTab("registry");
                  }}
                  className="h-8 rounded-md bg-[#16427C] px-3 text-xs font-medium text-white transition hover:bg-[#10325E]"
                >
                  Open Plot Registry
                </button>
              )}
              <button
                type="button"
                onClick={() => setPopupError(null)}
                className="h-8 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="border-b border-rose-200 bg-rose-50 px-5 py-2 text-xs font-medium text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Main Content */}
      {activeTab === "inbox" && (
        <div className="mx-auto flex w-full max-w-[1600px] flex-1 min-h-0 flex-col lg:overflow-hidden lg:flex-row">
          {/* Left Pane: Composer + Queue */}
          <aside className="flex w-full flex-col border-b border-[#E5E7EB] bg-white lg:w-[420px] xl:w-[450px] lg:h-full lg:min-h-0 lg:overflow-hidden lg:border-b-0 lg:border-r">
            <div className="shrink-0">
              <MessageComposer onIngest={handleIngest} isSubmitting={isSubmitting} />
            </div>

            <div className="flex shrink-0 items-center justify-between border-b border-[#E5E7EB] px-5 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672] tabular-nums">
                Queue ({filteredMessages.length})
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-7 rounded border border-[#D8DCE2] bg-white px-2 text-[11px] font-medium text-[#5C6672] focus:border-[#16427C] focus:outline-none"
                >
                  <option value="all">All</option>
                  <option value="pending_review">Pending Review</option>
                  <option value="needs_info">Needs Clarification</option>
                  <option value="approved">Confirmed</option>
                </select>
                <button
                  onClick={loadInbox}
                  className="rounded p-1 text-[#8A94A0] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                  title="Refresh"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 max-h-[380px] flex-1 divide-y divide-[#F1F2F4] overflow-y-auto lg:max-h-none">
              {filteredMessages.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-[#8A94A0]">
                  No messages in queue. Send a message above to get started.
                </div>
              ) : (
                filteredMessages.map((msg) => {
                  const active = selectedMessage?.id === msg.id;
                  return (
                    <div
                      key={msg.id}
                      onClick={() => setSelectedMsgId(msg.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") setSelectedMsgId(msg.id);
                      }}
                      className={`group w-full cursor-pointer px-5 py-3.5 text-left transition ${active
                        ? "bg-[#FAF9F6] border-l-2 border-l-[#16427C]"
                        : "hover:bg-[#FAF9F6]/60"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[#0B1D35]">
                          {msg.sender_name || msg.channel.toUpperCase()}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#5C6672]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusDotForMessage(
                                msg.status
                              )}`}
                            />
                            {msg.status === "approved"
                              ? "Confirmed"
                              : msg.status === "needs_info"
                                ? "Needs Info"
                                : msg.status === "rejected"
                                  ? "Rejected"
                                  : "Review"}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteMessage(msg.id);
                            }}
                            className="rounded p-1 text-[#8A94A0] opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-700"
                            title="Delete message"
                            aria-label={`Delete message ${msg.id}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#5C6672]">
                        {msg.extracted_text || msg.raw_text || msg.media_filename}
                      </p>
                      {msg.proposals.length > 0 && (
                        <div className="mt-1.5 text-[11px] font-medium text-[#8A94A0]">
                          {msg.proposals.map((p) => p.department).join(" · ")}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Pane: Detail Workspace */}
          <section className="flex-1 overflow-y-auto bg-[#F7F7F5] p-6">
            {selectedMessage ? (
              <div className="mx-auto max-w-3xl space-y-5">
                <div className="border border-[#E5E7EB] bg-white px-5 py-4">
                  <div className="mb-2.5 flex items-center justify-between text-xs text-[#8A94A0]">
                    <span>
                      · <span className="font-medium text-[#0B1D35]">{selectedMessage.channel}</span>
                      {selectedMessage.sender_name ? ` · ${selectedMessage.sender_name}` : ""}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {new Date(selectedMessage.created_at).toLocaleString()}
                    </span>
                  </div>
                  {selectedMessage.raw_text && (
                    <p className="text-[13px] leading-relaxed text-[#0B1D35]">
                      {selectedMessage.raw_text}
                    </p>
                  )}
                  {selectedMessage.extracted_text &&
                    selectedMessage.extracted_text !== selectedMessage.raw_text && (
                      <div className="mt-3 border-t border-[#F1F2F4] pt-2.5 text-xs text-[#5C6672]">
                        <span className="font-semibold text-[#0B1D35]">
                          Transcript / OCR:{" "}
                        </span>
                        {selectedMessage.extracted_text}
                      </div>
                    )}
                </div>

                {selectedMessage.proposals.map((proposal) => (
                  <ProposalInspector
                    key={proposal.id}
                    proposal={proposal}
                    operatorName={operatorName}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    onFollowUp={handleFollowUp}
                  />
                ))}
              </div>
            ) : (
              <div className="flex h-full min-h-[280px] items-center justify-center text-xs text-[#8A94A0]">
                Select a message from the queue or send a new message to review.
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "records" && (
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-6">
          <div className="border border-[#E5E7EB] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4">
              <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0B1D35]">
                Confirmed Records{" "}
                <span className="ml-1 font-mono text-xs font-normal tabular-nums text-[#8A94A0]">
                  ({records.length})
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setDeptFilter("")}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium transition ${deptFilter === ""
                      ? "bg-[#16427C] text-white"
                      : "border border-[#D8DCE2] bg-white text-[#5C6672] hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                    }`}
                >
                  All
                </button>
                {DEPARTMENTS.map((d) => (
                  <button
                    key={d}
                    onClick={() => setDeptFilter(d)}
                    className={`h-7 rounded-md px-2.5 text-xs font-medium transition ${deptFilter === d
                        ? "bg-[#16427C] text-white"
                        : "border border-[#D8DCE2] bg-white text-[#5C6672] hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                      }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <ConfirmedRecordsTable
              records={records}
              onUpdate={handleUpdateRecord}
              onDelete={handleDeleteRecord}
            />
          </div>
        </main>
      )}

      {activeTab === "registry" && (
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-6">
          <div className="border border-[#E5E7EB] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] px-5 py-4">
              <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0B1D35]">
                Plot Registry{" "}
                <span className="ml-1 font-mono text-xs font-normal tabular-nums text-[#8A94A0]">
                  ({plots.length})
                </span>
              </h2>

              <form onSubmit={handleAddPlot} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newPlotNum}
                  onChange={(e) => setNewPlotNum(e.target.value)}
                  placeholder="Plot # (e.g. A-118)"
                  className="h-9 w-36 rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                />
                <input
                  type="number"
                  value={newPlotSize}
                  onChange={(e) => setNewPlotSize(e.target.value)}
                  placeholder="Marla"
                  className="h-9 w-20 rounded-md border border-[#D8DCE2] bg-white px-3 font-mono text-xs tabular-nums text-[#0B1D35] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                />
                <input
                  type="number"
                  value={newPlotPrice}
                  onChange={(e) => setNewPlotPrice(e.target.value)}
                  placeholder="Price PKR"
                  className="h-9 w-32 rounded-md border border-[#D8DCE2] bg-white px-3 font-mono text-xs tabular-nums text-[#0B1D35] focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
                />
                <button
                  type="submit"
                  className="h-9 rounded-md bg-[#16427C] px-3.5 text-xs font-medium text-white transition hover:bg-[#10325E]"
                >
                  Add Plot
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 border-b border-[#E5E7EB] bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5C6672]">
                  <tr>
                    <th className="px-4 py-3">Plot</th>
                    <th className="px-4 py-3">Block</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Base Price (PKR)</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Dealer</th>
                    <th className="px-4 py-3">Dues</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F2F4]">
                  {plots.map((p) => {
                    const isEditing = editingPlotNum === p.plot_number;
                    const statusDot =
                      p.status === "available"
                        ? "bg-[#7AC143]"
                        : p.status === "booked" || p.status === "transferred"
                          ? "bg-[#16427C]"
                          : "bg-[#8A94A0]";

                    return (
                      <tr key={p.plot_number} className="transition hover:bg-[#FAF9F6]">
                        <td className="px-4 py-3.5 font-mono text-xs font-medium tabular-nums text-[#0B1D35]">
                          {p.plot_number}
                        </td>
                        <td className="px-4 py-3.5 text-[#5C6672]">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editPlotBlock}
                              onChange={(e) => setEditPlotBlock(e.target.value)}
                              className="h-8 w-12 rounded border border-[#D8DCE2] px-2 text-xs text-[#0B1D35]"
                            />
                          ) : (
                            p.block
                          )}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-[#5C6672]">
                          {isEditing ? (
                            <input
                              type="number"
                              value={editPlotSize}
                              onChange={(e) => setEditPlotSize(e.target.value)}
                              className="h-8 w-16 rounded border border-[#D8DCE2] px-2 font-mono text-xs text-[#0B1D35]"
                            />
                          ) : (
                            `${p.size_marla} Marla`
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {isEditing ? (
                            <select
                              value={editPlotStatus}
                              onChange={(e) => setEditPlotStatus(e.target.value)}
                              className="h-8 rounded border border-[#D8DCE2] bg-white px-2 text-xs text-[#0B1D35]"
                            >
                              <option value="available">available</option>
                              <option value="booked">booked</option>
                              <option value="sold">sold</option>
                              <option value="transferred">transferred</option>
                              <option value="possession_ready">possession_ready</option>
                              <option value="possession_handed_over">possession_handed_over</option>
                            </select>
                          ) : (
                            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1D35]">
                              <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                              {p.status}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#0B1D35]">
                          {isEditing ? (
                            <input
                              type="number"
                              value={editPlotPrice}
                              onChange={(e) => setEditPlotPrice(e.target.value)}
                              className="h-8 w-28 rounded border border-[#D8DCE2] px-2 text-right font-mono text-xs text-[#0B1D35]"
                            />
                          ) : (
                            p.base_price_pkr.toLocaleString()
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#5C6672]">
                          {isEditing ? (
                            <div className="flex flex-col gap-1">
                              <input
                                type="text"
                                value={editOwnerName}
                                onChange={(e) => setEditOwnerName(e.target.value)}
                                placeholder="Owner name"
                                className="h-7 w-36 rounded border border-[#D8DCE2] px-2 text-xs text-[#0B1D35]"
                              />
                              <input
                                type="text"
                                value={editOwnerPhone}
                                onChange={(e) => setEditOwnerPhone(e.target.value)}
                                placeholder="Phone"
                                className="h-7 w-36 rounded border border-[#D8DCE2] px-2 text-xs text-[#0B1D35]"
                              />
                            </div>
                          ) : p.owner ? (
                            <span>
                              <span className="font-medium text-[#0B1D35]">{p.owner.name}</span>{" "}
                              <span className="font-mono text-[11px] tabular-nums text-[#8A94A0]">
                                {p.owner.phone}
                              </span>
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#5C6672]">
                          {p.dealer ? `${p.dealer.agency_name} (${p.dealer.agent_name})` : "—"}
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          {p.overdue_count > 0 || p.late_fee_pkr > 0 ? (
                            <span className="font-mono tabular-nums text-rose-700">
                              {p.overdue_count} overdue · {p.late_fee_pkr.toLocaleString()} PKR
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[#5C6672]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#7AC143]" />
                              Clear
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSavePlot(p.plot_number)}
                                className="h-7 rounded bg-[#16427C] px-2.5 text-xs font-medium text-white transition hover:bg-[#10325E]"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPlotNum(null)}
                                className="h-7 rounded border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5]"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditPlot(p)}
                                className="h-7 rounded border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePlot(p.plot_number)}
                                className="h-7 rounded border border-transparent px-2.5 text-xs font-medium text-[#8A94A0] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {plots.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-xs text-[#8A94A0]">
                        No plots in registry yet. Add a plot above to begin.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
