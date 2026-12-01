import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Search, Sparkles } from "lucide-react";
import {
  Complaint,
  Language,
  Priority,
  Status,
  formatCode,
  priorityTextClass,
  statusTextClass,
} from "../types";

interface TrackAndManageViewProps {
  complaints: Complaint[];
  language: Language;
  selectedComplaintId: number | null;
  onSelectComplaintId: (id: number | null) => void;
  onRefresh: () => Promise<void>;
}

const STATUSES: Status[] = ["Pending", "In Progress", "Solved"];
const PRIORITIES: Priority[] = ["Low", "Medium", "High", "Critical"];
const CATEGORIES = ["Road", "Water", "Electricity", "Cleanliness", "Other"];

export const TrackAndManageView: React.FC<TrackAndManageViewProps> = ({
  complaints,
  language,
  selectedComplaintId,
  onSelectComplaintId,
  onRefresh,
}) => {
  const tr = (en: string, hi: string) => (language === "English" ? en : hi);

  const [subTab, setSubTab] = useState<"browse" | "track" | "admin">(
    selectedComplaintId ? "track" : "browse"
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [catFilter, setCatFilter] = useState("All");
  const [prioFilter, setPrioFilter] = useState("All");

  // Tracking lookup
  const [trackingQuery, setTrackingQuery] = useState("");
  const activeId = useMemo(() => {
    if (selectedComplaintId) return selectedComplaintId;
    return complaints[0]?.id ?? null;
  }, [selectedComplaintId, complaints]);

  const activeComplaint = useMemo(
    () => complaints.find((c) => c.id === activeId) || null,
    [complaints, activeId]
  );

  // Admin form state
  const [adminId, setAdminId] = useState<number>(activeId ?? 1);
  const [newStatus, setNewStatus] = useState<Status>("Pending");
  const [newPriority, setNewPriority] = useState<Priority>("Medium");
  const [adminNotes, setAdminNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (selectedComplaintId) {
      setSubTab("track");
      setAdminId(selectedComplaintId);
    }
  }, [selectedComplaintId]);

  useEffect(() => {
    const target = complaints.find((c) => c.id === adminId);
    if (target) {
      setNewStatus((target.status as Status) || "Pending");
      setNewPriority((target.priority as Priority) || "Medium");
      setAdminNotes(target.admin_notes || "");
    }
  }, [adminId, complaints]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const numericMatch = q.replace("cmp-", "");
    return complaints.filter((c) => {
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (catFilter !== "All" && c.category !== catFilter) return false;
      if (prioFilter !== "All" && c.priority !== prioFilter) return false;
      if (!q) return true;
      return (
        formatCode(c.id).toLowerCase().includes(q) ||
        String(c.id) === numericMatch ||
        c.name.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [complaints, search, statusFilter, catFilter, prioFilter]);

  const handleTrackingLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleaned = trackingQuery.trim().toUpperCase().replace("CMP-", "");
    const num = Number(cleaned);
    const match = complaints.find((c) => c.id === num);
    if (match) {
      onSelectComplaintId(match.id);
    } else {
      setFeedback({
        type: "err",
        text: tr("Complaint ID not found.", "शिकायत ID नहीं मिली।"),
      });
    }
  };

  const handleSaveAdminUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/complaints/${adminId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          priority: newPriority,
          admin_notes: adminNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update complaint.");
      setFeedback({
        type: "ok",
        text: `${formatCode(adminId)} ${tr("updated successfully.", "सफलतापूर्वक अपडेट किया गया।")}`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRunAi = async (id: number) => {
    setAnalyzingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/ai/analyze/${id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gemini AI analysis failed.");
      setFeedback({
        type: "ok",
        text: `${formatCode(id)} ${tr("analyzed with Gemini AI.", "का Gemini AI विश्लेषण पूरा हुआ।")}`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Gemini AI error.",
      });
    } finally {
      setAnalyzingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#DCE3EE] rounded-lg">
        {[
          { id: "browse" as const, label: tr("Search & Filter", "खोजें और फ़िल्टर करें") },
          { id: "track" as const, label: tr("Complaint Tracking", "शिकायत ट्रैकिंग") },
          { id: "admin" as const, label: tr("Admin Status Console", "प्रशासनिक नियंत्रण") },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === t.id
                ? "bg-[#0A192F] text-white"
                : "text-slate-600 hover:text-[#0A192F]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-sm flex items-start gap-2.5 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB 1: SEARCH & FILTER */}
      {subTab === "browse" && (
        <div className="space-y-4">
          <div className="bg-white border border-[#DCE3EE] rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr("Search ID, name, area...", "ID, नाम, स्थान खोजें...")}
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#DCE3EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#DCE3EE] rounded-lg bg-white"
            >
              <option value="All">{tr("All Statuses", "सभी स्थितियाँ")}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#DCE3EE] rounded-lg bg-white"
            >
              <option value="All">{tr("All Categories", "सभी श्रेणियाँ")}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={prioFilter}
              onChange={(e) => setPrioFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#DCE3EE] rounded-lg bg-white"
            >
              <option value="All">{tr("All Priorities", "सभी प्राथमिकताएं")}</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
            {filtered.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-[#DCE3EE]">
                      <th className="py-2.5 px-4">ID</th>
                      <th className="py-2.5 px-4">{tr("Citizen", "नागरिक")}</th>
                      <th className="py-2.5 px-4">{tr("Category", "श्रेणी")}</th>
                      <th className="py-2.5 px-4">{tr("Location", "स्थान")}</th>
                      <th className="py-2.5 px-4">{tr("Priority", "प्राथमिकता")}</th>
                      <th className="py-2.5 px-4">{tr("Status", "स्थिति")}</th>
                      <th className="py-2.5 px-4">{tr("Department", "विभाग")}</th>
                      <th className="py-2.5 px-4 text-right">{tr("Actions", "कार्रवाई")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filtered.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#0A192F]">
                          {formatCode(c.id)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800">{c.name}</td>
                        <td className="py-2.5 px-4 text-slate-700">{c.category}</td>
                        <td className="py-2.5 px-4 text-slate-700">{c.location}</td>
                        <td className={`py-2.5 px-4 ${priorityTextClass(c.priority)}`}>
                          {c.priority}
                        </td>
                        <td className={`py-2.5 px-4 ${statusTextClass(c.status)}`}>{c.status}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {c.department || "—"}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectComplaintId(c.id);
                              setSubTab("track");
                            }}
                            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                          >
                            {tr("Track", "ट्रैक करें")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminId(c.id);
                              setSubTab("admin");
                            }}
                            className="text-xs font-semibold text-[#0A192F] hover:underline"
                          >
                            {tr("Manage", "अपडेट")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 text-sm text-slate-500">
                {tr("No complaints match the selected filters.", "चयनित फ़िल्टर से कोई शिकायत मेल नहीं खाती।")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TRACKING */}
      {subTab === "track" && (
        <div className="space-y-5">
          <div className="bg-white border border-[#DCE3EE] rounded-xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-end">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                {tr("Select Complaint", "शिकायत चुनें")}
              </label>
              <select
                value={activeComplaint?.id ?? ""}
                onChange={(e) => onSelectComplaintId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-[#DCE3EE] rounded-lg bg-white"
              >
                {complaints.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatCode(c.id)} — {c.category} · {c.location} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <form onSubmit={handleTrackingLookup} className="flex gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                  {tr("Lookup ID (CMP-0001)", "ID दर्ज करें")}
                </label>
                <input
                  type="text"
                  value={trackingQuery}
                  onChange={(e) => setTrackingQuery(e.target.value)}
                  placeholder="CMP-0001"
                  className="px-3 py-2 text-sm border border-[#DCE3EE] rounded-lg font-mono-tabular w-36"
                />
              </div>
              <button
                type="submit"
                className="self-end px-4 py-2 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg"
              >
                {tr("Lookup", "खोजें")}
              </button>
            </form>
          </div>

          {activeComplaint ? (
            <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-500">
                    <span className="font-bold text-[#0A192F]">{formatCode(activeComplaint.id)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeComplaint.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeComplaint.location}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeComplaint.date}</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#0A192F] mt-1">
                    {activeComplaint.ai_issue || `${activeComplaint.category} Grievance — ${activeComplaint.location}`}
                  </h3>
                </div>
                <div className="flex items-center gap-4 text-sm shrink-0">
                  <span className={priorityTextClass(activeComplaint.priority)}>
                    {tr("Priority:", "प्राथमिकता:")} {activeComplaint.priority}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">|</span>
                  <span className={statusTextClass(activeComplaint.status)}>
                    {activeComplaint.status}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div className="space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {tr("Citizen Name", "नागरिक का नाम")}
                    </div>
                    <div className="text-[#0A192F] font-medium mt-0.5">{activeComplaint.name}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {tr("Original Description", "मूल विवरण")}
                    </div>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {activeComplaint.description}
                    </p>
                  </div>
                  {activeComplaint.admin_notes && (
                    <div>
                      <div className="text-xs font-semibold text-slate-500">
                        {tr("Administrator Notes", "प्रशासनिक टिप्पणी")}
                      </div>
                      <p className="text-slate-700 mt-0.5">{activeComplaint.admin_notes}</p>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  {activeComplaint.ai_summary ? (
                    <>
                      <div>
                        <div className="text-xs font-semibold text-slate-500">
                          {tr("AI Executive Summary & Department", "AI सारांश और विभाग")}
                        </div>
                        <p className="text-slate-700 mt-0.5">{activeComplaint.ai_summary}</p>
                        <div className="text-xs text-[#0A192F] font-semibold mt-1">
                          {tr("Routed Department:", "विभाग:")} {activeComplaint.department || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-500">
                          {tr("Priority Justification", "प्राथमिकता का कारण")}
                        </div>
                        <p className="text-slate-700 mt-0.5">{activeComplaint.ai_priority_reason}</p>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-500">
                          {tr("Root Cause & Solution", "मूल कारण और समाधान")}
                        </div>
                        <p className="text-slate-700 mt-0.5">
                          <strong>{tr("Root Cause:", "मूल कारण:")}</strong> {activeComplaint.ai_root_cause}
                        </p>
                        <p className="text-[#1D4ED8] mt-1 font-medium">
                          <strong>{tr("Immediate Action:", "तत्काल कार्रवाई:")}</strong>{" "}
                          {activeComplaint.ai_solution}
                        </p>
                        <p className="text-slate-600 mt-1 text-xs">
                          <strong>{tr("Preventive Action:", "रोकथाम उपाय:")}</strong>{" "}
                          {activeComplaint.ai_preventive_action}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="p-4 bg-slate-50 border border-[#DCE3EE] rounded-lg space-y-3">
                      <p className="text-xs text-slate-600">
                        {tr(
                          "This complaint has not been analyzed by Gemini AI yet.",
                          "इस शिकायत का अभी Gemini AI विश्लेषण नहीं हुआ है।"
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={analyzingId === activeComplaint.id}
                        onClick={() => handleRunAi(activeComplaint.id)}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg disabled:opacity-60"
                      >
                        {analyzingId === activeComplaint.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {tr("Run Gemini AI Analysis", "Gemini AI विश्लेषण चलाएं")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 text-sm text-slate-500">
              {tr("No complaints available to track.", "ट्रैक करने के लिए कोई शिकायत उपलब्ध नहीं है।")}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ADMIN STATUS CONSOLE */}
      {subTab === "admin" && (
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 max-w-2xl">
          <h3 className="text-lg font-bold text-[#0A192F] mb-1">
            {tr("Administrator Update Console", "प्रशासनिक स्थिति अपडेट पैनल")}
          </h3>
          <p className="text-xs text-slate-500 mb-5">
            {tr(
              "Update complaint resolution status, priority tier, or trigger Gemini AI triage.",
              "शिकायत की स्थिति, प्राथमिकता या AI विश्लेषण अपडेट करें।"
            )}
          </p>

          {complaints.length > 0 ? (
            <form onSubmit={handleSaveAdminUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                  {tr("Target Complaint", "लक्ष्य शिकायत")}
                </label>
                <select
                  value={adminId}
                  onChange={(e) => setAdminId(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DCE3EE] rounded-lg bg-white"
                >
                  {complaints.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatCode(c.id)} — {c.name} ({c.category} · {c.location})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                    {tr("New Status", "नई स्थिति")}
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as Status)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#DCE3EE] rounded-lg bg-white"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                    {tr("Priority Override", "प्राथमिकता")}
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as Priority)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#DCE3EE] rounded-lg bg-white"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                  {tr("Administrator Resolution Notes", "प्रशासनिक टिप्पणी")}
                </label>
                <textarea
                  rows={3}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder={tr("Field team dispatched, inspection scheduled...", "अधिकारी को भेजा गया...")}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DCE3EE] rounded-lg"
                />
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {tr("Save Status & Priority", "स्थिति सहेजें")}
                </button>

                <button
                  type="button"
                  disabled={analyzingId === adminId}
                  onClick={() => handleRunAi(adminId)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-slate-50 text-[#0A192F] border border-[#DCE3EE] text-sm font-semibold rounded-lg disabled:opacity-60"
                >
                  {analyzingId === adminId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {tr("Run Gemini AI Triage", "Gemini AI विश्लेषण चलाएं")}
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-slate-500">
              {tr("No complaints available.", "कोई शिकायत उपलब्ध नहीं है।")}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
