import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { Category, Complaint, Language, formatCode, priorityTextClass } from "../types";

interface RegisterComplaintViewProps {
  language: Language;
  onSubmitted: () => Promise<void>;
  onInspectComplaint: (id: number) => void;
}

const CATEGORIES: Array<{ value: Category; hi: string }> = [
  { value: "Road", hi: "सड़क" },
  { value: "Water", hi: "पानी" },
  { value: "Electricity", hi: "बिजली" },
  { value: "Cleanliness", hi: "सफाई" },
  { value: "Other", hi: "अन्य" },
];

export const RegisterComplaintView: React.FC<RegisterComplaintViewProps> = ({
  language,
  onSubmitted,
  onInspectComplaint,
}) => {
  const tr = (en: string, hi: string) => (language === "English" ? en : hi);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("Road");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [runAi, setRunAi] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    complaint: Complaint;
    code: string;
    aiError: string | null;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!name.trim() || !location.trim() || !description.trim()) {
      setError(
        tr(
          "Please fill in citizen name, location, and problem description.",
          "कृपया नागरिक का नाम, स्थान और समस्या विवरण भरें।"
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          category,
          location: location.trim(),
          description: description.trim(),
          runAi,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to register complaint.");
      }

      setResult(data);
      setName("");
      setLocation("");
      setDescription("");
      await onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-white border border-[#DCE3EE] rounded-xl p-6">
        <h2 className="text-lg font-bold text-[#0A192F]">
          {tr("Register New Citizen Complaint", "नई नागरिक शिकायत दर्ज करें")}
        </h2>
        <p className="text-sm text-slate-600 mt-1 mb-6">
          {tr(
            "Complaints are stored in SQLite and optionally triaged with Google Gemini for severity, priority, and department routing.",
            "शिकायतें SQLite में सहेजी जाती हैं और प्राथमिकता तथा विभाग आवंटन के लिए Google Gemini से विश्लेषित की जाती हैं।"
          )}
        </p>

        {error && (
          <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                {tr("Citizen Name", "नागरिक का नाम")}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr("e.g. Rajesh Kumar", "उदा. राजेश कुमार")}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DCE3EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
                {tr("Complaint Category", "शिकायत की श्रेणी")}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DCE3EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {language === "English" ? c.value : `${c.value} (${c.hi})`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
              {tr("Location / Area / Ward", "स्थान / क्षेत्र / वार्ड")}
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={tr("e.g. Sector 14 Main Junction", "उदा. सेक्टर 14 मुख्य चौराहा")}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DCE3EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0A192F] mb-1.5">
              {tr("Describe Your Problem", "अपनी समस्या का विस्तार से विवरण दें")}
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr(
                "Describe the issue, duration, safety hazards, and nearby landmarks...",
                "समस्या, अवधि, सुरक्षा जोखिम और आस-पास के स्थान का विवरण लिखें..."
              )}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DCE3EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={runAi}
              onChange={(e) => setRunAi(e.target.checked)}
              className="w-4 h-4 accent-[#0A192F] rounded"
            />
            <span>
              {tr(
                "Run Gemini AI Complaint Analysis & Smart Priority Prediction on submit",
                "सबमिट करते समय Gemini AI विश्लेषण और स्मार्ट प्राथमिकता चलाएं"
              )}
            </span>
          </label>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#0A192F] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting
                ? tr("Submitting & Running AI Triage...", "शिकायत दर्ज हो रही है...")
                : tr("Submit Complaint", "शिकायत दर्ज करें")}
            </button>
          </div>
        </form>
      </div>

      {result && (
        <div className="bg-white border border-[#DCE3EE] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-[#0A192F]">
                  {tr("Complaint Submitted Successfully", "शिकायत सफलतापूर्वक दर्ज हो गई")}
                </div>
                <div className="text-xs text-slate-600 font-mono-tabular mt-0.5">
                  {tr("Tracking ID:", "ट्रैकिंग ID:")} {formatCode(result.complaint.id)} ·{" "}
                  {result.complaint.date}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onInspectComplaint(result.complaint.id)}
              className="px-3.5 py-1.5 text-xs font-semibold text-[#0A192F] border border-[#DCE3EE] hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              {tr("Open Tracker", "ट्रैकर खोलें")}
            </button>
          </div>

          {result.aiError && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {tr(
                `Complaint was saved to SQLite, but Gemini AI triage did not complete: ${result.aiError}`,
                `शिकायत SQLite में सहेजी गई, लेकिन Gemini AI विश्लेषण पूरा नहीं हो सका: ${result.aiError}`
              )}
            </div>
          )}

          {result.complaint.ai_summary && (
            <div className="pt-3 border-t border-slate-100 space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular text-slate-600">
                <span className={priorityTextClass(result.complaint.priority)}>
                  Priority: {result.complaint.priority}
                </span>
                <span aria-hidden="true">·</span>
                <span>Severity: {result.complaint.severity}</span>
                <span aria-hidden="true">·</span>
                <span>Department: {result.complaint.department}</span>
              </div>
              <p className="font-semibold text-[#0A192F]">{result.complaint.ai_issue}</p>
              <p className="text-slate-600 text-xs leading-relaxed">
                {result.complaint.ai_summary}
              </p>
              {result.complaint.ai_solution && (
                <p className="text-xs text-[#1D4ED8] font-medium">
                  {tr("Immediate Solution:", "तत्काल समाधान:")} {result.complaint.ai_solution}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
