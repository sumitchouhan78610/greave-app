import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  BrainCircuit,
  ClipboardList,
  FilePlus2,
  FileSpreadsheet,
  Globe,
  Landmark,
  Menu,
  RefreshCw,
  X,
} from "lucide-react";
import { Complaint, DashboardStats, Language } from "./types";
import { DashboardView } from "./components/DashboardView";
import { RegisterComplaintView } from "./components/RegisterComplaintView";
import { TrackAndManageView } from "./components/TrackAndManageView";
import { AiIntelligenceView } from "./components/AiIntelligenceView";
import { ReportsView } from "./components/ReportsView";

type SectionId = "dashboard" | "register" | "manage" | "ai" | "reports";

const EMPTY_STATS: DashboardStats = {
  total: 0,
  pending: 0,
  inProgress: 0,
  solved: 0,
  critical: 0,
  analyzed: 0,
  resolutionRate: 0,
  categoryCounts: [],
  locationCounts: [],
  priorityCounts: [],
  dailyTrends: [],
  recurringClusters: [],
};

export default function App() {
  const [section, setSection] = useState<SectionId>("dashboard");
  const [language, setLanguage] = useState<Language>("English");
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const tr = (en: string, hi: string) => (language === "English" ? en : hi);

  const fetchComplaints = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/complaints");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load grievance data.");
      setComplaints(data.complaints || []);
      setStats(data.stats || EMPTY_STATS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Database error.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchComplaints();
  }, [fetchComplaints]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setError(null);
    try {
      const res = await fetch("/api/complaints/seed-demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load demo dataset.");
      await fetchComplaints();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo dataset.");
    } finally {
      setSeeding(false);
    }
  };

  const handleInspectComplaint = (id: number) => {
    setSelectedComplaintId(id);
    setSection("manage");
  };

  const navItems: Array<{ id: SectionId; label: string; icon: typeof BarChart3 }> = [
    {
      id: "dashboard",
      label: tr("Executive Dashboard", "कार्यकारी डैशबोर्ड"),
      icon: BarChart3,
    },
    {
      id: "register",
      label: tr("Register Complaint", "शिकायत दर्ज करें"),
      icon: FilePlus2,
    },
    {
      id: "manage",
      label: tr("Track & Manage", "शिकायत प्रबंधन व ट्रैकिंग"),
      icon: ClipboardList,
    },
    {
      id: "ai",
      label: tr("AI Intelligence", "AI विश्लेषण केंद्र"),
      icon: BrainCircuit,
    },
    {
      id: "reports",
      label: tr("Reports & Exports", "रिपोर्ट और निर्यात"),
      icon: FileSpreadsheet,
    },
  ];

  const activeNav = navItems.find((n) => n.id === section)!;

  return (
    <div className="min-h-screen flex bg-[#F4F7FB] text-[#0A192F]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-[#061020]/55 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 shrink-0 bg-[#0A192F] text-white flex flex-col justify-between border-r border-[#1E3A5F] transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4 text-white" />
              </div>
              <span className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
                GrievAI
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-slate-300 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-4 border-b border-white/10">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5">
              <Globe className="w-3.5 h-3.5" />
              {tr("Language / भाषा", "भाषा / Language")}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg bg-white text-[#0A192F] focus:outline-none"
            >
              <option value="English">English</option>
              <option value="हिन्दी">हिन्दी</option>
            </select>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap ${
                    isActive
                      ? "bg-[#1D4ED8] text-white"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 text-xs text-slate-300 space-y-1.5">
          <div className="flex items-center justify-between font-mono-tabular">
            <span>{tr("Total Records", "कुल शिकायतें")}</span>
            <span className="font-semibold text-white">{stats.total}</span>
          </div>
          <div className="flex items-center justify-between font-mono-tabular">
            <span>{tr("Critical Open", "अति गंभीर")}</span>
            <span className="font-semibold text-red-300">{stats.critical}</span>
          </div>
          <div className="pt-1 text-[11px] text-slate-400">
            {tr("SQLite + Google Gemini", "SQLite + Google Gemini")}
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-[#DCE3EE] px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#DCE3EE] text-[#0A192F]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#0A192F] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => fetchComplaints()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A192F] border border-[#DCE3EE] hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {tr("Refresh", "रिफ्रेश")}
            </button>
            <button
              type="button"
              onClick={() => setSection("register")}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A192F] hover:bg-[#1D4ED8] text-white rounded-lg whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              {tr("New Complaint", "नई शिकायत")}
            </button>
          </div>
        </header>

        {/* GovTech Banner */}
        <div className="px-4 sm:px-8 pt-6">
          <div className="bg-gradient-to-r from-[#0A192F] to-[#112240] text-white rounded-xl px-6 py-5 border border-[#1E3A5F]">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              {tr(
                "GrievAI — AI-Powered Grievance Intelligence System",
                "GrievAI — AI-संचालित शिकायत प्रबंधन प्रणाली"
              )}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              {tr(
                "Unified civic grievance tracking, automated Gemini complaint analysis, root cause intelligence, duplicate detection, and smart priority triage.",
                "नागरिक शिकायत ट्रैकिंग, Gemini AI विश्लेषण, मूल कारण पहचान, डुप्लीकेट जांच और स्मार्ट प्राथमिकता निर्धारण।"
              )}
            </p>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="px-4 sm:px-8 pt-4">
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          </div>
        )}

        {/* Active View */}
        <main className="flex-1 px-4 sm:px-8 py-6">
          {section === "dashboard" && (
            <DashboardView
              complaints={complaints}
              stats={stats}
              language={language}
              loading={loading}
              onNavigateRegister={() => setSection("register")}
              onInspectComplaint={handleInspectComplaint}
              onSeedDemo={handleSeedDemo}
              seeding={seeding}
            />
          )}

          {section === "register" && (
            <RegisterComplaintView
              language={language}
              onSubmitted={fetchComplaints}
              onInspectComplaint={handleInspectComplaint}
            />
          )}

          {section === "manage" && (
            <TrackAndManageView
              complaints={complaints}
              language={language}
              selectedComplaintId={selectedComplaintId}
              onSelectComplaintId={setSelectedComplaintId}
              onRefresh={fetchComplaints}
            />
          )}

          {section === "ai" && (
            <AiIntelligenceView
              complaints={complaints}
              stats={stats}
              language={language}
              onRefresh={fetchComplaints}
            />
          )}

          {section === "reports" && (
            <ReportsView complaints={complaints} stats={stats} language={language} />
          )}
        </main>

        <footer className="px-4 sm:px-8 py-4 border-t border-[#DCE3EE] bg-white text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>GrievAI — AI-Powered Grievance Intelligence System</span>
          <span>SQLite (`grievances.db`) · Google Gemini API</span>
        </footer>
      </div>
    </div>
  );
}
