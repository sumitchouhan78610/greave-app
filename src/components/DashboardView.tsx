import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, Database, FilePlus2 } from "lucide-react";
import {
  Complaint,
  DashboardStats,
  Language,
  formatCode,
  priorityTextClass,
  statusTextClass,
} from "../types";

interface DashboardViewProps {
  complaints: Complaint[];
  stats: DashboardStats;
  language: Language;
  loading: boolean;
  onNavigateRegister: () => void;
  onInspectComplaint: (id: number) => void;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
}

const CATEGORY_COLORS = ["#0A192F", "#1D4ED8", "#3B82F6", "#64748B", "#94A3B8"];
const PRIORITY_COLORS: Record<string, string> = {
  Critical: "#DC2626",
  High: "#D97706",
  Medium: "#1D4ED8",
  Low: "#64748B",
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  complaints,
  stats,
  language,
  loading,
  onNavigateRegister,
  onInspectComplaint,
  onSeedDemo,
  seeding,
}) => {
  const tr = (en: string, hi: string) => (language === "English" ? en : hi);

  const kpis = [
    { label: tr("Total Complaints", "कुल शिकायतें"), value: stats.total },
    { label: tr("Pending", "लंबित"), value: stats.pending },
    { label: tr("In Progress", "प्रगति में"), value: stats.inProgress },
    { label: tr("Resolved", "हल हुई"), value: stats.solved },
    {
      label: tr("Critical Priority", "अति गंभीर"),
      value: stats.critical,
      accent: stats.critical > 0 ? "text-red-700" : "text-[#0A192F]",
    },
    {
      label: tr("Resolution Rate", "समाधान दर"),
      value: `${stats.resolutionRate.toFixed(1)}%`,
    },
  ];

  const analyzedComplaints = complaints.filter((c) => c.ai_summary.trim() !== "");

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 bg-white border border-[#DCE3EE] rounded-xl p-4 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-white border border-[#DCE3EE] rounded-xl" />
          <div className="h-80 bg-white border border-[#DCE3EE] rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Empty database onboarding prompt */}
      {stats.total === 0 && (
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#0A192F]">
              {tr("No grievance records in SQLite yet", "SQLite डेटाबेस में अभी कोई शिकायत नहीं है")}
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              {tr(
                "Register a new citizen grievance to trigger live Gemini AI triage, or load a sample municipal dataset to explore charts, root cause intelligence, and duplicate detection immediately.",
                "लाइव Gemini AI विश्लेषण देखने के लिए नई शिकायत दर्ज करें, या तुरंत डैशबोर्ड देखने के लिए नमूना नागरिक डेटासेट लोड करें।"
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onNavigateRegister}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              {tr("Register Complaint", "शिकायत दर्ज करें")}
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedDemo}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-[#0A192F] border border-[#DCE3EE] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Database className="w-4 h-4" />
              {seeding
                ? tr("Loading Dataset...", "लोड हो रहा है...")
                : tr("Load Sample Civic Dataset", "नमूना डेटासेट लोड करें")}
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="bg-white border border-[#DCE3EE] rounded-xl px-4 py-4"
          >
            <div className="text-xs font-semibold text-slate-500 truncate">
              {item.label}
            </div>
            <div
              className={`mt-2 text-2xl font-bold font-mono-tabular ${item.accent || "text-[#0A192F]"}`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-[#DCE3EE] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-[#0A192F]">
                {tr("Daily Complaint Volume Trend", "दैनिक शिकायत रुझान")}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr("Submissions aggregated by filing date", "दिनांक के अनुसार कुल शिकायतें")}
              </p>
            </div>
          </div>
          {stats.dailyTrends.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.dailyTrends} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="navyTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0A192F",
                      borderColor: "#1E3A5F",
                      borderRadius: "8px",
                      color: "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Complaints"
                    stroke="#1D4ED8"
                    strokeWidth={2.5}
                    fill="url(#navyTrendGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              {tr("No complaint trend data available yet.", "अभी कोई रुझान डेटा उपलब्ध नहीं है।")}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#DCE3EE] rounded-xl p-5">
          <h3 className="text-base font-bold text-[#0A192F]">
            {tr("Category Distribution", "श्रेणी के अनुसार वितरण")}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {tr("Share across civic departments", "विभागों के अनुसार शिकायतें")}
          </p>
          {stats.categoryCounts.length > 0 ? (
            <div className="h-64 w-full flex flex-col items-center">
              <ResponsiveContainer width="100%" height={195}>
                <PieChart>
                  <Pie
                    data={stats.categoryCounts}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {stats.categoryCounts.map((_, idx) => (
                      <Cell key={idx} fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1">
                {stats.categoryCounts.map((c, idx) => (
                  <span key={c.name} className="inline-flex items-center gap-1.5 font-mono-tabular">
                    <span
                      className="w-2.5 h-2.5 rounded-sm inline-block"
                      style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                    />
                    {c.name}: {c.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              {tr("No category data available.", "श्रेणी डेटा उपलब्ध नहीं है।")}
            </div>
          )}
        </div>
      </div>

      {/* Location & Priority Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-5">
          <h3 className="text-base font-bold text-[#0A192F]">
            {tr("Location-Wise Hotspot Analytics", "स्थान के अनुसार शिकायत विश्लेषण")}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {tr("Top wards and localities by complaint count", "शिकायतों के आधार पर प्रमुख क्षेत्र")}
          </p>
          {stats.locationCounts.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.locationCounts}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis
                    type="category"
                    dataKey="location"
                    width={120}
                    tick={{ fontSize: 11, fill: "#0A192F" }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" name="Complaints" fill="#0A192F" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              {tr("No location data available.", "स्थान डेटा उपलब्ध नहीं है।")}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#DCE3EE] rounded-xl p-5">
          <h3 className="text-base font-bold text-[#0A192F]">
            {tr("Priority Severity Distribution", "प्राथमिकता स्तर वितरण")}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {tr("AI-predicted and administrator-assigned urgency", "AI और प्रशासन द्वारा निर्धारित प्राथमिकता")}
          </p>
          {stats.total > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.priorityCounts} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="priority" tick={{ fontSize: 12, fill: "#0A192F" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Complaints" radius={[4, 4, 0, 0]}>
                    {stats.priorityCounts.map((entry) => (
                      <Cell
                        key={entry.priority}
                        fill={PRIORITY_COLORS[entry.priority] || "#1D4ED8"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              {tr("No priority metrics available.", "प्राथमिकता डेटा उपलब्ध नहीं है।")}
            </div>
          )}
        </div>
      </div>

      {/* AI Insights Snapshot */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-[#0A192F]">
              {tr("Recent AI Triage Insights", "हाल के AI विश्लेषण निष्कर्ष")}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {tr("Latest Gemini complaint intelligence and recommended actions", "नवीनतम Gemini विश्लेषण और अनुशंसित कार्रवाई")}
            </p>
          </div>
          <span className="text-xs font-mono-tabular text-slate-500">
            {stats.analyzed} / {stats.total} {tr("Analyzed", "विश्लेषित")}
          </span>
        </div>

        {analyzedComplaints.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {analyzedComplaints.slice(0, 4).map((c) => (
              <div
                key={c.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono-tabular">
                    <span className="font-semibold text-[#0A192F]">{formatCode(c.id)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.location}</span>
                    <span aria-hidden="true">·</span>
                    <span className={priorityTextClass(c.priority)}>Priority: {c.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span className={statusTextClass(c.status)}>{c.status}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#0A192F]">
                    {c.ai_issue || c.description}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{c.ai_summary}</p>
                  {c.ai_solution && (
                    <p className="text-xs text-[#1D4ED8] font-medium">
                      {tr("Recommended Action:", "अनुशंसित कार्रवाई:")} {c.ai_solution}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onInspectComplaint(c.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A192F] hover:text-[#1D4ED8] shrink-0 self-start"
                >
                  {tr("Inspect", "विवरण देखें")}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            {tr(
              "No complaints have been analyzed with Gemini AI yet. Register a complaint or run AI analysis in the AI Intelligence Center.",
              "अभी तक किसी शिकायत का Gemini AI विश्लेषण नहीं हुआ है।"
            )}
          </p>
        )}
      </div>

      {/* Recent Complaints Ledger */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex items-center justify-between">
          <h3 className="text-base font-bold text-[#0A192F]">
            {tr("Recent Complaints Ledger", "हाल की शिकायतें")}
          </h3>
          <span className="text-xs text-slate-500 font-mono-tabular">
            {tr("Latest 10 records", "नवीनतम 10 रिकॉर्ड")}
          </span>
        </div>
        {complaints.length > 0 ? (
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
                  <th className="py-2.5 px-4 text-right">{tr("Filed", "दिनांक")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {complaints.slice(0, 10).map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onInspectComplaint(c.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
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
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-xs text-slate-500">
                      {c.date}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-sm text-slate-500">
            {tr("No complaints registered yet.", "अभी तक कोई शिकायत दर्ज नहीं हुई है।")}
          </div>
        )}
      </div>
    </div>
  );
};
