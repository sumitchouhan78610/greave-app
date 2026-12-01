export type Language = "English" | "हिन्दी";

export type Category = "Road" | "Water" | "Electricity" | "Cleanliness" | "Other";
export type Status = "Pending" | "In Progress" | "Solved";
export type Priority = "Low" | "Medium" | "High" | "Critical";

export interface Complaint {
  id: number;
  name: string;
  category: Category | string;
  description: string;
  location: string;
  status: Status | string;
  date: string;
  priority: Priority | string;
  severity: Priority | string;
  department: string;
  ai_issue: string;
  ai_category: string;
  ai_summary: string;
  ai_priority_reason: string;
  ai_root_cause: string;
  ai_solution: string;
  ai_preventive_action: string;
  duplicate_of_id: number | null;
  similarity_score: number;
  ai_analyzed_at: string;
  admin_notes: string;
  updated_at: string;
}

export interface DashboardStats {
  total: number;
  pending: number;
  inProgress: number;
  solved: number;
  critical: number;
  analyzed: number;
  resolutionRate: number;
  categoryCounts: Array<{ name: string; value: number }>;
  locationCounts: Array<{ location: string; count: number }>;
  priorityCounts: Array<{ priority: string; count: number }>;
  dailyTrends: Array<{ date: string; count: number }>;
  recurringClusters: Array<{ category: string; location: string; count: number }>;
}

export interface RootCauseIntelligence {
  systemic_overview: string;
  root_causes: Array<{
    theme: string;
    affected_area: string;
    why_it_happens: string;
    evidence: string;
    risk_level: string;
  }>;
  administrator_solutions: Array<{
    department: string;
    immediate_action: string;
    preventive_measure: string;
    expected_impact: string;
  }>;
}

export interface DuplicateCandidate {
  original_id: number;
  duplicate_id: number;
  original_code: string;
  duplicate_code: string;
  category: string;
  location_a: string;
  location_b: string;
  desc_a: string;
  desc_b: string;
  similarity_pct: number;
}

export interface DuplicateAssessment {
  original_id: number;
  duplicate_id: number;
  is_duplicate: boolean;
  relationship: string;
  reason: string;
}

export function formatCode(id: number): string {
  return `CMP-${String(id).padStart(4, "0")}`;
}

export function priorityTextClass(priority: string): string {
  switch (priority) {
    case "Critical":
      return "text-red-700 font-semibold";
    case "High":
      return "text-amber-700 font-semibold";
    case "Medium":
      return "text-blue-700 font-medium";
    default:
      return "text-slate-600 font-medium";
  }
}

export function statusTextClass(status: string): string {
  switch (status) {
    case "Solved":
      return "text-emerald-700 font-semibold";
    case "In Progress":
      return "text-blue-700 font-semibold";
    default:
      return "text-amber-700 font-semibold";
  }
}
