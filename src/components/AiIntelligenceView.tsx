import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import {
  Complaint,
  DashboardStats,
  DuplicateAssessment,
  DuplicateCandidate,
  Language,
  RootCauseIntelligence,
  formatCode,
  priorityTextClass,
} from "../types";

interface AiIntelligenceViewProps {
  complaints: Complaint[];
  stats: DashboardStats;
  language: Language;
  onRefresh: () => Promise<void>;
}

export const AiIntelligenceView: React.FC<AiIntelligenceViewProps> = ({
  complaints,
  stats,
  language,
  onRefresh,
}) => {
  const tr = (en: string, hi: string) => (language === "English" ? en : hi);

  const [activeTab, setActiveTab] = useState<"triage" | "root" | "duplicates">("triage");
  const [selectedId, setSelectedId] = useState<number>(complaints[0]?.id ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [rootIntel, setRootIntel] = useState<RootCauseIntelligence | null>(null);
  const [thresholdPct, setThresholdPct] = useState(42);
  const [candidates, setCandidates] = useState<DuplicateCandidate[] | null>(null);
  const [assessments, setAssessments] = useState<DuplicateAssessment[]>([]);

  const selectedComplaint = useMemo(
    () => complaints.find((c) => c.id === selectedId) || complaints[0] || null,
    [complaints, selectedId]
  );

  const runSingleAnalysis = async () => {
    if (!selectedComplaint) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/ai/analyze/${selectedComplaint.id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gemini AI analysis failed.");
      setNotice(
        `${formatCode(selectedComplaint.id)} ${tr("analyzed and saved.", "का विश्लेषण सहेजा गया।")}`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini AI error.");
    } finally {
      setBusy(false);
    }
  };

  const runBatchAnalysis = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ai/analyze-batch", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Batch analysis failed.");
      setNotice(
        data.analyzedCount > 0
          ? `${tr("Analyzed", "विश्लेषित")}: ${data.analyzedCount} ${tr("complaint(s).", "शिकायतें।")}`
          : tr("All complaints already have Gemini AI analysis.", "सभी शिकायतों का पहले से विश्लेषण हो चुका है।")
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch Gemini AI error.");
    } finally {
      setBusy(false);
    }
  };

  const runRootCauseIntel = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ai/root-cause", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Root cause analysis failed.");
      setRootIntel(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini root cause error.");
    } finally {
      setBusy(false);
    }
  };

  const runDuplicateScan = async (verifyWithGemini: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ai/duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thresholdPct, verifyWithGemini }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Duplicate scan failed.");
      setCandidates(data.candidates || []);
      if (verifyWithGemini) {
        setAssessments(data.assessments || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Duplicate detection error.");
    } finally {
      setBusy(false);
    }
  };

  if (complaints.length === 0) {
    return (
      <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 text-sm text-slate-600">
        {tr(
          "Register complaints first to run Gemini AI Complaint Analysis, Root Cause Intelligence, Duplicate Detection, Smart Priority Prediction, and Solution Recommendations.",
          "AI विश्लेषण चलाने के लिए पहले शिकायतें दर्ज करें।"
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Feature Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#DCE3EE] rounded-lg">
        {[
          {
            id: "triage" as const,
            label: tr("1. Complaint Analysis & Smart Priority", "1. शिकायत विश्लेषण व प्राथमिकता"),
          },
          {
            id: "root" as const,
            label: tr("2. Root Cause & Solutions", "2. मूल कारण व समाधान"),
          },
          {
            id: "duplicates" as const,
            label: tr("3. Duplicate Complaint Detection", "3. डुप्लीकेट शिकायत जांच"),
          },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setActiveTab(t.id);
              setError(null);
              setNotice(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === t.id
                ? "bg-[#0A192F] text-white"
                : "text-slate-600 hover:text-[#0A192F]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: COMPLAINT ANALYSIS, SMART PRIORITY & SOLUTIONS */}
      {activeTab === "triage" && selectedComplaint && (
        <div className="space-y-5">
          <div className="bg-white border border-[#DCE3EE] rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                  {tr("Select Complaint to Analyze", "विश्लेषण के लिए शिकायत चुनें")}
                </label>
                <select
                  value={selectedComplaint.id}
                  onChange={(e) => setSelectedId(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DCE3EE] rounded-lg bg-white"
                >
                  {complaints.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatCode(c.id)} — {c.category} · {c.location} ({c.priority})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={runSingleAnalysis}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {tr("Analyze Selected with Gemini", "Gemini से विश्लेषण करें")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={runBatchAnalysis}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-[#0A192F] border border-[#DCE3EE] text-xs font-semibold rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  {tr("Analyze Unanalyzed Batch", "शेष शिकायतों का विश्लेषण")}
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-[#DCE3EE] rounded-lg text-sm">
              <div className="text-xs font-mono-tabular text-slate-500 mb-1">
                {formatCode(selectedComplaint.id)} · {selectedComplaint.name} · {selectedComplaint.location} · {selectedComplaint.date}
              </div>
              <p className="text-slate-800">{selectedComplaint.description}</p>
            </div>
          </div>

          {selectedComplaint.ai_summary ? (
            <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs font-mono-tabular text-slate-500">
                    {tr("Analyzed at", "विश्लेषण समय:")} {selectedComplaint.ai_analyzed_at} ·{" "}
                    {selectedComplaint.department}
                  </div>
                  <h3 className="text-lg font-bold text-[#0A192F] mt-1">
                    {selectedComplaint.ai_issue}
                  </h3>
                </div>
                <div className="flex items-center gap-4 text-sm font-mono-tabular">
                  <span className={priorityTextClass(selectedComplaint.priority)}>
                    Priority: {selectedComplaint.priority}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">/</span>
                  <span className="text-[#0A192F] font-semibold">
                    Severity: {selectedComplaint.severity}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div className="space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {tr("Executive Summary", "कार्यकारी सारांश")}
                    </div>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {selectedComplaint.ai_summary}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {tr("Smart Priority Justification", "प्राथमिकता का कारण")}
                    </div>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {selectedComplaint.ai_priority_reason}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {tr("Root Cause Hypothesis", "मूल कारण")}
                    </div>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {selectedComplaint.ai_root_cause}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="p-4 bg-slate-50 border border-[#DCE3EE] rounded-lg">
                    <div className="text-xs font-semibold text-[#0A192F]">
                      {tr("Recommended Immediate Solution", "तत्काल प्रशासनिक समाधान")}
                    </div>
                    <p className="text-slate-700 mt-1 text-sm leading-relaxed">
                      {selectedComplaint.ai_solution}
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-[#DCE3EE] rounded-lg">
                    <div className="text-xs font-semibold text-[#0A192F]">
                      {tr("Long-Term Preventive Action", "दीर्घकालिक रोकथाम उपाय")}
                    </div>
                    <p className="text-slate-700 mt-1 text-sm leading-relaxed">
                      {selectedComplaint.ai_preventive_action}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 text-sm text-slate-500">
              {tr(
                "Click 'Analyze Selected with Gemini' to generate live complaint classification, priority prediction, and solution recommendations.",
                "लाइव विश्लेषण, प्राथमिकता और समाधान प्राप्त करने के लिए 'Gemini से विश्लेषण करें' पर क्लिक करें।"
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ROOT CAUSE INTELLIGENCE & SOLUTIONS */}
      {activeTab === "root" && (
        <div className="space-y-5">
          {stats.recurringClusters.length > 0 && (
            <div className="bg-white border border-[#DCE3EE] rounded-xl p-5">
              <h3 className="text-base font-bold text-[#0A192F] mb-3">
                {tr("Detected Recurring Category × Location Hotspots", "पुनरावृत्ति वाले क्षेत्र और श्रेणी")}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-[#DCE3EE]">
                      <th className="py-2 px-3">{tr("Category", "श्रेणी")}</th>
                      <th className="py-2 px-3">{tr("Location", "स्थान")}</th>
                      <th className="py-2 px-3 text-right">{tr("Complaints", "संख्या")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.recurringClusters.map((cl, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-medium text-[#0A192F]">{cl.category}</td>
                        <td className="py-2 px-3 text-slate-700">{cl.location}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-amber-700">
                          {cl.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-[#0A192F]">
                {tr("Gemini Root Cause Intelligence & Strategic Action Plan", "Gemini मूल कारण और समाधान रिपोर्ट")}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  "Synthesizes systemic failure patterns and department-level preventive actions from live SQLite records.",
                  "लाइव शिकायतों से प्रणालीगत कारण और विभागीय समाधान तैयार करता है।"
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={runRootCauseIntel}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg disabled:opacity-60 shrink-0"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {tr("Generate Root Cause Report", "मूल कारण रिपोर्ट बनाएं")}
            </button>
          </div>

          {rootIntel && (
            <div className="space-y-5">
              <div className="bg-white border border-[#DCE3EE] rounded-xl p-5">
                <div className="text-xs font-semibold text-slate-500">
                  {tr("Systemic Executive Synthesis", "प्रणालीगत सारांश")}
                </div>
                <p className="text-sm text-[#0A192F] mt-1.5 leading-relaxed">
                  {rootIntel.systemic_overview}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-[#DCE3EE] rounded-xl p-5 space-y-4">
                  <h4 className="text-sm font-bold text-[#0A192F]">
                    {tr("Identified Systemic Root Causes", "प्रमुख मूल कारण")}
                  </h4>
                  <div className="divide-y divide-slate-100">
                    {rootIntel.root_causes.map((rc, idx) => (
                      <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#0A192F]">{rc.theme}</span>
                          <span className={`text-xs font-mono-tabular ${priorityTextClass(rc.risk_level)}`}>
                            {rc.risk_level}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">{rc.affected_area}</div>
                        <p className="text-xs text-slate-700 leading-relaxed">{rc.why_it_happens}</p>
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          Evidence: {rc.evidence}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#DCE3EE] rounded-xl p-5 space-y-4">
                  <h4 className="text-sm font-bold text-[#0A192F]">
                    {tr("Administrator Solution Recommendations", "प्रशासनिक समाधान सिफारिशें")}
                  </h4>
                  <div className="divide-y divide-slate-100">
                    {rootIntel.administrator_solutions.map((sol, idx) => (
                      <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1.5 text-xs">
                        <div className="text-sm font-semibold text-[#0A192F]">
                          {sol.department}
                        </div>
                        <p className="text-slate-700">
                          <strong>{tr("Immediate (48h):", "तत्काल (48 घंटे):")}</strong>{" "}
                          {sol.immediate_action}
                        </p>
                        <p className="text-slate-700">
                          <strong>{tr("Preventive:", "रोकथाम:")}</strong> {sol.preventive_measure}
                        </p>
                        <p className="text-[#1D4ED8] font-medium">
                          <strong>{tr("Expected Impact:", "अपेक्षित प्रभाव:")}</strong>{" "}
                          {sol.expected_impact}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DUPLICATE COMPLAINT DETECTION */}
      {activeTab === "duplicates" && (
        <div className="space-y-5">
          <div className="bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <h3 className="text-base font-bold text-[#0A192F]">
                {tr("Text Similarity & Duplicate Complaint Scanner", "डुप्लीकेट शिकायत पहचान")}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  "Computes TF-IDF cosine similarity + location/category alignment across all SQLite complaints.",
                  "सभी शिकायतों के बीच टेक्स्ट समानता और स्थान मिलान की गणना करता है।"
                )}
              </p>
              <div className="pt-2 flex items-center gap-3 max-w-sm">
                <label className="text-xs font-semibold text-[#0A192F] whitespace-nowrap">
                  {tr("Threshold:", "सीमा:")} <span className="font-mono-tabular">{thresholdPct}%</span>
                </label>
                <input
                  type="range"
                  min={25}
                  max={90}
                  step={5}
                  value={thresholdPct}
                  onChange={(e) => setThresholdPct(Number(e.target.value))}
                  className="w-full accent-[#0A192F]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => runDuplicateScan(false)}
                className="px-4 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg disabled:opacity-60"
              >
                {tr("Scan Similarity", "समानता जांचें")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runDuplicateScan(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white hover:bg-slate-50 text-[#0A192F] border border-[#DCE3EE] text-xs font-semibold rounded-lg disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {tr("Scan & Verify with Gemini", "Gemini से सत्यापित करें")}
              </button>
            </div>
          </div>

          {candidates !== null && (
            <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
              {candidates.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {candidates.map((pair, idx) => {
                    const aiCheck = assessments.find(
                      (a) =>
                        a.original_id === pair.original_id &&
                        a.duplicate_id === pair.duplicate_id
                    );
                    return (
                      <div key={idx} className="p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                          <span className="font-bold text-[#0A192F]">
                            {pair.original_code} ↔ {pair.duplicate_code} · {pair.category}
                          </span>
                          <span className="font-semibold text-[#1D4ED8]">
                            {pair.similarity_pct}% {tr("Similarity", "समानता")}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-700">
                          <div className="p-3 bg-slate-50 border border-[#DCE3EE] rounded-lg">
                            <div className="font-semibold text-[#0A192F] mb-1">
                              {pair.original_code} ({pair.location_a})
                            </div>
                            {pair.desc_a}
                          </div>
                          <div className="p-3 bg-slate-50 border border-[#DCE3EE] rounded-lg">
                            <div className="font-semibold text-[#0A192F] mb-1">
                              {pair.duplicate_code} ({pair.location_b})
                            </div>
                            {pair.desc_b}
                          </div>
                        </div>
                        {aiCheck && (
                          <div className="text-xs text-[#0A192F] pt-1">
                            <strong>Gemini Assessment ({aiCheck.relationship}):</strong>{" "}
                            {aiCheck.reason}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 text-sm text-slate-500">
                  {tr(
                    "No duplicate or similar complaint pairs detected above this threshold.",
                    "इस सीमा से ऊपर कोई डुप्लीकेट शिकायत नहीं मिली।"
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
