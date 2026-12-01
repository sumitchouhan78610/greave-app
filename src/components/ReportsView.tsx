import React from "react";
import { Download, FileText } from "lucide-react";
import { Complaint, DashboardStats, Language, formatCode } from "../types";

interface ReportsViewProps {
  complaints: Complaint[];
  stats: DashboardStats;
  language: Language;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  complaints,
  stats,
  language,
}) => {
  const tr = (en: string, hi: string) => (language === "English" ? en : hi);

  const handleDownloadSummary = () => {
    const lines = [
      "# GrievAI Executive Grievance Report",
      `Generated: ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      `Total Complaints: ${stats.total}`,
      `Pending: ${stats.pending} | In Progress: ${stats.inProgress} | Resolved: ${stats.solved} (${stats.resolutionRate}%)`,
      `Critical Priority: ${stats.critical}`,
      "",
      "## Category Breakdown",
      ...stats.categoryCounts.map((c) => `- ${c.name}: ${c.value}`),
      "",
      "## Top Locations",
      ...stats.locationCounts.map((l) => `- ${l.location}: ${l.count}`),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grievai_summary_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (complaints.length === 0) {
    return (
      <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 text-sm text-slate-500">
        {tr("No complaint records available for report exports.", "रिपोर्ट निर्यात के लिए कोई शिकायत डेटा उपलब्ध नहीं है।")}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            {tr("Total Records", "कुल रिकॉर्ड")}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-tabular text-[#0A192F]">
            {stats.total}
          </div>
        </div>
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            {tr("AI-Analyzed Records", "AI-विश्लेषित रिकॉर्ड")}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-tabular text-[#0A192F]">
            {stats.analyzed}
          </div>
        </div>
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            {tr("Resolution Rate", "समाधान दर")}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-tabular text-[#0A192F]">
            {stats.resolutionRate.toFixed(1)}%
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[#0A192F]">
            {tr("Download Official Reports", "आधिकारिक रिपोर्ट डाउनलोड करें")}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr(
              "Export complete SQLite grievance logs as UTF-8 CSV or Markdown executive brief.",
              "सभी शिकायत रिकॉर्ड को CSV या सारांश रिपोर्ट के रूप में डाउनलोड करें।"
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <a
            href="/api/reports/csv"
            download
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            {tr("Download CSV Report", "CSV रिपोर्ट डाउनलोड करें")}
          </a>
          <button
            type="button"
            onClick={handleDownloadSummary}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-[#0A192F] border border-[#DCE3EE] text-xs font-semibold rounded-lg transition-colors"
          >
            <FileText className="w-4 h-4" />
            {tr("Download Executive Summary (.md)", "कार्यकारी सारांश डाउनलोड करें")}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3EE] text-sm font-bold text-[#0A192F]">
            {tr("Category Statistics", "श्रेणी के आंकड़े")}
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-[#DCE3EE]">
                <th className="py-2 px-4">{tr("Category", "श्रेणी")}</th>
                <th className="py-2 px-4 text-right">{tr("Complaints", "शिकायतें")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.categoryCounts.map((c) => (
                <tr key={c.name}>
                  <td className="py-2 px-4 text-slate-800">{c.name}</td>
                  <td className="py-2 px-4 text-right font-mono-tabular font-semibold text-[#0A192F]">
                    {c.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3EE] text-sm font-bold text-[#0A192F]">
            {tr("Location Statistics", "स्थान के आंकड़े")}
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-[#DCE3EE]">
                <th className="py-2 px-4">{tr("Location", "स्थान")}</th>
                <th className="py-2 px-4 text-right">{tr("Complaints", "शिकायतें")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.locationCounts.map((l) => (
                <tr key={l.location}>
                  <td className="py-2 px-4 text-slate-800">{l.location}</td>
                  <td className="py-2 px-4 text-right font-mono-tabular font-semibold text-[#0A192F]">
                    {l.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#DCE3EE] text-sm font-bold text-[#0A192F]">
          {tr("Complete Grievance Register", "पूर्ण शिकायत रजिस्टर")}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 font-semibold text-slate-600 border-b border-[#DCE3EE]">
                <th className="py-2.5 px-3">ID</th>
                <th className="py-2.5 px-3">{tr("Citizen", "नागरिक")}</th>
                <th className="py-2.5 px-3">{tr("Category", "श्रेणी")}</th>
                <th className="py-2.5 px-3">{tr("Location", "स्थान")}</th>
                <th className="py-2.5 px-3">{tr("Priority", "प्राथमिकता")}</th>
                <th className="py-2.5 px-3">{tr("Status", "स्थिति")}</th>
                <th className="py-2.5 px-3">{tr("AI Issue / Summary", "AI विश्लेषण")}</th>
                <th className="py-2.5 px-3 text-right">{tr("Date", "दिनांक")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {complaints.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-3 font-mono-tabular font-semibold text-[#0A192F]">
                    {formatCode(c.id)}
                  </td>
                  <td className="py-2.5 px-3 text-slate-800">{c.name}</td>
                  <td className="py-2.5 px-3 text-slate-700">{c.category}</td>
                  <td className="py-2.5 px-3 text-slate-700">{c.location}</td>
                  <td className="py-2.5 px-3 font-semibold text-[#0A192F]">{c.priority}</td>
                  <td className="py-2.5 px-3 text-slate-700">{c.status}</td>
                  <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                    {c.ai_issue || c.description}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-500">
                    {c.date}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
