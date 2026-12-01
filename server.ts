import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = path.join(__dirname, "grievances.db");

const VALID_CATEGORIES = ["Road", "Water", "Electricity", "Cleanliness", "Other"] as const;
const VALID_STATUSES = ["Pending", "In Progress", "Solved"] as const;
const VALID_PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;

// ==================================================
// SQLITE DATABASE (SAME SCHEMA AS STREAMLIT app.py)
// ==================================================

const db = new DatabaseSync(DB_PATH);

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      status TEXT DEFAULT 'Pending',
      date TEXT NOT NULL
    )
  `);

  const existingCols = new Set(
    (db.prepare("PRAGMA table_info(complaints)").all() as Array<{ name: string }>).map(
      (r) => r.name
    )
  );

  const migrations: Array<[string, string]> = [
    ["priority", "TEXT DEFAULT 'Medium'"],
    ["severity", "TEXT DEFAULT 'Medium'"],
    ["department", "TEXT DEFAULT ''"],
    ["ai_issue", "TEXT DEFAULT ''"],
    ["ai_category", "TEXT DEFAULT ''"],
    ["ai_summary", "TEXT DEFAULT ''"],
    ["ai_priority_reason", "TEXT DEFAULT ''"],
    ["ai_root_cause", "TEXT DEFAULT ''"],
    ["ai_solution", "TEXT DEFAULT ''"],
    ["ai_preventive_action", "TEXT DEFAULT ''"],
    ["duplicate_of_id", "INTEGER DEFAULT NULL"],
    ["similarity_score", "REAL DEFAULT 0.0"],
    ["ai_analyzed_at", "TEXT DEFAULT ''"],
    ["admin_notes", "TEXT DEFAULT ''"],
    ["updated_at", "TEXT DEFAULT ''"],
  ];

  for (const [col, def] of migrations) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE complaints ADD COLUMN ${col} ${def}`);
    }
  }
}

initDatabase();

export interface ComplaintRow {
  id: number;
  name: string;
  category: string;
  description: string;
  location: string;
  status: string;
  date: string;
  priority: string;
  severity: string;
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

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatCode(id: number): string {
  return `CMP-${String(id).padStart(4, "0")}`;
}

function normalizeRow(row: Record<string, unknown>): ComplaintRow {
  return {
    id: Number(row.id),
    name: String(row.name ?? ""),
    category: String(row.category ?? "Other"),
    description: String(row.description ?? ""),
    location: String(row.location ?? ""),
    status: String(row.status || "Pending"),
    date: String(row.date ?? ""),
    priority: String(row.priority || "Medium"),
    severity: String(row.severity || "Medium"),
    department: String(row.department ?? ""),
    ai_issue: String(row.ai_issue ?? ""),
    ai_category: String(row.ai_category ?? ""),
    ai_summary: String(row.ai_summary ?? ""),
    ai_priority_reason: String(row.ai_priority_reason ?? ""),
    ai_root_cause: String(row.ai_root_cause ?? ""),
    ai_solution: String(row.ai_solution ?? ""),
    ai_preventive_action: String(row.ai_preventive_action ?? ""),
    duplicate_of_id: row.duplicate_of_id != null ? Number(row.duplicate_of_id) : null,
    similarity_score: Number(row.similarity_score ?? 0),
    ai_analyzed_at: String(row.ai_analyzed_at ?? ""),
    admin_notes: String(row.admin_notes ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function getAllComplaints(): ComplaintRow[] {
  const rows = db
    .prepare("SELECT * FROM complaints ORDER BY id DESC")
    .all() as Array<Record<string, unknown>>;
  return rows.map(normalizeRow);
}

// ==================================================
// GEMINI CLIENT (SERVER-SIDE ONLY)
// ==================================================

function createGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function analyzeComplaintWithGemini(
  complaint: ComplaintRow,
  peers: ComplaintRow[]
) {
  const ai = createGeminiClient();
  const recentContext = peers
    .filter((p) => p.id !== complaint.id)
    .slice(0, 12)
    .map((p) => ({
      id: formatCode(p.id),
      category: p.category,
      location: p.location,
      description: p.description.slice(0, 160),
    }));

  const prompt = `
You are a senior municipal governance and public infrastructure grievance analyst.
Analyze the citizen complaint below and classify its true issue, category, severity, priority, root cause, and administrator solution.

Complaint Details:
- ID: ${formatCode(complaint.id)}
- Citizen Name: ${complaint.name}
- Submitted Category: ${complaint.category}
- Location / Ward: ${complaint.location}
- Date Submitted: ${complaint.date}
- Description: ${complaint.description}

Recent Historical Complaints Context:
${JSON.stringify(recentContext)}
`.trim();

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction:
        "Return accurate, concise, domain-grounded civic governance intelligence in strict JSON.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          actual_issue: { type: Type.STRING },
          suggested_category: { type: Type.STRING },
          severity: { type: Type.STRING },
          priority: { type: Type.STRING },
          priority_reason: { type: Type.STRING },
          department: { type: Type.STRING },
          executive_summary: { type: Type.STRING },
          root_cause: { type: Type.STRING },
          immediate_solution: { type: Type.STRING },
          preventive_action: { type: Type.STRING },
        },
        required: [
          "actual_issue",
          "suggested_category",
          "severity",
          "priority",
          "priority_reason",
          "department",
          "executive_summary",
          "root_cause",
          "immediate_solution",
          "preventive_action",
        ],
      },
    },
  });

  const rawText = (response.text || "").trim();
  if (!rawText) {
    throw new Error("Empty response returned by Gemini API.");
  }
  const parsed = JSON.parse(rawText) as Record<string, string>;

  const normPrio = (val: string) => {
    const t = (val || "").trim();
    const match = VALID_PRIORITIES.find((p) => p.toLowerCase() === t.toLowerCase());
    return match || "Medium";
  };

  const normCat = (val: string) => {
    const t = (val || "").trim();
    const match = VALID_CATEGORIES.find((c) => c.toLowerCase() === t.toLowerCase());
    return match || complaint.category;
  };

  const priority = normPrio(parsed.priority);
  const severity = normPrio(parsed.severity || priority);

  return {
    actual_issue: String(parsed.actual_issue || "").trim(),
    suggested_category: normCat(parsed.suggested_category),
    severity,
    priority,
    priority_reason: String(parsed.priority_reason || "").trim(),
    department: String(parsed.department || "").trim(),
    executive_summary: String(parsed.executive_summary || "").trim(),
    root_cause: String(parsed.root_cause || "").trim(),
    immediate_solution: String(parsed.immediate_solution || "").trim(),
    preventive_action: String(parsed.preventive_action || "").trim(),
  };
}

function saveAnalysisToDb(
  id: number,
  analysis: Awaited<ReturnType<typeof analyzeComplaintWithGemini>>
) {
  const ts = nowTimestamp();
  db.prepare(
    `
    UPDATE complaints
    SET priority = ?,
        severity = ?,
        department = ?,
        ai_issue = ?,
        ai_category = ?,
        ai_summary = ?,
        ai_priority_reason = ?,
        ai_root_cause = ?,
        ai_solution = ?,
        ai_preventive_action = ?,
        ai_analyzed_at = ?,
        updated_at = ?
    WHERE id = ?
    `
  ).run(
    analysis.priority,
    analysis.severity,
    analysis.department,
    analysis.actual_issue,
    analysis.suggested_category,
    analysis.executive_summary,
    analysis.priority_reason,
    analysis.root_cause,
    analysis.immediate_solution,
    analysis.preventive_action,
    ts,
    ts,
    id
  );
}

// ==================================================
// TF-IDF TEXT SIMILARITY FOR DUPLICATE DETECTION
// ==================================================

const STOP_WORDS = new Set([
  "the", "is", "in", "at", "of", "and", "to", "a", "for", "on", "with", "this",
  "that", "are", "was", "were", "has", "have", "been", "from", "by", "it", "as",
  "be", "or", "an", "not", "no", "very", "near", "since", "days", "area",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function computeDuplicateCandidates(rows: ComplaintRow[], thresholdPct: number) {
  if (rows.length < 2) return [];
  const ordered = [...rows].sort((a, b) => a.id - b.id);
  const docs = ordered.map((r) => tokenize(`${r.category} ${r.location} ${r.description}`));

  const dfMap = new Map<string, number>();
  for (const tokens of docs) {
    for (const tok of new Set(tokens)) {
      dfMap.set(tok, (dfMap.get(tok) || 0) + 1);
    }
  }

  const N = docs.length;
  const vectors = docs.map((tokens) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map<string, number>();
    let norm = 0;
    for (const [t, count] of tf.entries()) {
      const idf = Math.log((N + 1) / ((dfMap.get(t) || 1) + 1)) + 1;
      const w = (count / Math.max(tokens.length, 1)) * idf;
      vec.set(t, w);
      norm += w * w;
    }
    return { vec, norm: Math.sqrt(norm) || 1 };
  });

  const pairs: Array<{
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
  }> = [];

  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      let dot = 0;
      for (const [term, wA] of vectors[i].vec.entries()) {
        const wB = vectors[j].vec.get(term);
        if (wB) dot += wA * wB;
      }
      const cosine = dot / (vectors[i].norm * vectors[j].norm);
      const sameCat =
        ordered[i].category.trim().toLowerCase() ===
        ordered[j].category.trim().toLowerCase();
      const locA = ordered[i].location.trim().toLowerCase();
      const locB = ordered[j].location.trim().toLowerCase();
      const sameLoc = locA === locB || locA.includes(locB) || locB.includes(locA);

      const score = Math.min(
        0.99,
        cosine + (sameCat ? 0.1 : 0) + (sameLoc ? 0.15 : 0)
      );
      const pct = Math.round(score * 1000) / 10;

      if (pct >= thresholdPct) {
        pairs.push({
          original_id: ordered[i].id,
          duplicate_id: ordered[j].id,
          original_code: formatCode(ordered[i].id),
          duplicate_code: formatCode(ordered[j].id),
          category: ordered[j].category,
          location_a: ordered[i].location,
          location_b: ordered[j].location,
          desc_a: ordered[i].description,
          desc_b: ordered[j].description,
          similarity_pct: pct,
        });
      }
    }
  }

  pairs.sort((a, b) => b.similarity_pct - a.similarity_pct);
  return pairs.slice(0, 25);
}

// ==================================================
// EXPRESS APP & API ROUTES
// ==================================================

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // GET all complaints + dashboard aggregates
  app.get("/api/complaints", (_req, res) => {
    try {
      const complaints = getAllComplaints();
      const total = complaints.length;
      const pending = complaints.filter((c) => c.status === "Pending").length;
      const inProgress = complaints.filter((c) => c.status === "In Progress").length;
      const solved = complaints.filter((c) => c.status === "Solved").length;
      const critical = complaints.filter((c) => c.priority === "Critical").length;
      const analyzed = complaints.filter((c) => c.ai_analyzed_at.trim() !== "").length;
      const resolutionRate = total > 0 ? Number(((solved / total) * 100).toFixed(1)) : 0;

      const categoryMap = new Map<string, number>();
      const locationMap = new Map<string, number>();
      const priorityMap = new Map<string, number>();
      const dailyMap = new Map<string, number>();
      const clusterMap = new Map<string, { category: string; location: string; count: number }>();

      for (const c of complaints) {
        categoryMap.set(c.category, (categoryMap.get(c.category) || 0) + 1);
        locationMap.set(c.location, (locationMap.get(c.location) || 0) + 1);
        priorityMap.set(c.priority, (priorityMap.get(c.priority) || 0) + 1);
        const day = c.date.slice(0, 10) || "Unknown";
        dailyMap.set(day, (dailyMap.get(day) || 0) + 1);
        const key = `${c.category}|||${c.location}`;
        const cur = clusterMap.get(key);
        if (cur) cur.count += 1;
        else clusterMap.set(key, { category: c.category, location: c.location, count: 1 });
      }

      res.json({
        complaints,
        stats: {
          total,
          pending,
          inProgress,
          solved,
          critical,
          analyzed,
          resolutionRate,
          categoryCounts: Array.from(categoryMap.entries()).map(([name, value]) => ({
            name,
            value,
          })),
          locationCounts: Array.from(locationMap.entries())
            .map(([location, count]) => ({ location, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 10),
          priorityCounts: VALID_PRIORITIES.map((p) => ({
            priority: p,
            count: priorityMap.get(p) || 0,
          })),
          dailyTrends: Array.from(dailyMap.entries())
            .map(([date, count]) => ({ date, count }))
            .sort((a, b) => a.date.localeCompare(b.date)),
          recurringClusters: Array.from(clusterMap.values())
            .filter((cl) => cl.count > 1)
            .sort((a, b) => b.count - a.count),
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to query SQLite database.",
      });
    }
  });

  // POST register new complaint
  app.post("/api/complaints", async (req, res) => {
    try {
      const name = String(req.body?.name || "").trim();
      const category = String(req.body?.category || "").trim();
      const location = String(req.body?.location || "").trim();
      const description = String(req.body?.description || "").trim();
      const runAi = Boolean(req.body?.runAi ?? true);

      if (!name || !category || !location || !description) {
        res.status(400).json({
          error: "Citizen name, category, location, and description are all required.",
        });
        return;
      }

      if (!VALID_CATEGORIES.includes(category as (typeof VALID_CATEGORIES)[number])) {
        res.status(400).json({ error: "Invalid complaint category." });
        return;
      }

      const ts = nowTimestamp();
      const info = db
        .prepare(
          `
          INSERT INTO complaints (name, category, description, location, status, date, priority, severity, updated_at)
          VALUES (?, ?, ?, ?, 'Pending', ?, 'Medium', 'Medium', ?)
          `
        )
        .run(name, category, description, location, ts, ts);

      const newId = Number(info.lastInsertRowid);
      let aiError: string | null = null;

      if (runAi) {
        try {
          const all = getAllComplaints();
          const created = all.find((c) => c.id === newId);
          if (created) {
            const analysis = await analyzeComplaintWithGemini(created, all);
            saveAnalysisToDb(newId, analysis);
          }
        } catch (err) {
          aiError =
            err instanceof Error
              ? err.message
              : "Gemini AI analysis failed after saving complaint.";
        }
      }

      const saved = normalizeRow(
        db.prepare("SELECT * FROM complaints WHERE id = ?").get(newId) as Record<
          string,
          unknown
        >
      );

      res.status(201).json({
        complaint: saved,
        code: formatCode(newId),
        aiError,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to create complaint.",
      });
    }
  });

  // PATCH update complaint status / priority / admin_notes
  app.patch("/api/complaints/:id", (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "Invalid complaint ID." });
        return;
      }

      const existing = db.prepare("SELECT * FROM complaints WHERE id = ?").get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: `Complaint ${formatCode(id)} not found.` });
        return;
      }

      const status = req.body?.status
        ? String(req.body.status)
        : String(existing.status || "Pending");
      const priority = req.body?.priority
        ? String(req.body.priority)
        : String(existing.priority || "Medium");
      const adminNotes =
        req.body?.admin_notes !== undefined
          ? String(req.body.admin_notes)
          : String(existing.admin_notes || "");

      if (!VALID_STATUSES.includes(status as (typeof VALID_STATUSES)[number])) {
        res.status(400).json({ error: "Invalid status value." });
        return;
      }
      if (!VALID_PRIORITIES.includes(priority as (typeof VALID_PRIORITIES)[number])) {
        res.status(400).json({ error: "Invalid priority value." });
        return;
      }

      db.prepare(
        `
        UPDATE complaints
        SET status = ?, priority = ?, admin_notes = ?, updated_at = ?
        WHERE id = ?
        `
      ).run(status, priority, adminNotes.trim(), nowTimestamp(), id);

      const updated = normalizeRow(
        db.prepare("SELECT * FROM complaints WHERE id = ?").get(id) as Record<
          string,
          unknown
        >
      );
      res.json({ complaint: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to update complaint.",
      });
    }
  });

  // POST analyze single complaint via Gemini
  app.post("/api/ai/analyze/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const all = getAllComplaints();
      const target = all.find((c) => c.id === id);
      if (!target) {
        res.status(404).json({ error: `Complaint ${formatCode(id)} not found.` });
        return;
      }

      const analysis = await analyzeComplaintWithGemini(target, all);
      saveAnalysisToDb(id, analysis);

      const updated = normalizeRow(
        db.prepare("SELECT * FROM complaints WHERE id = ?").get(id) as Record<
          string,
          unknown
        >
      );
      res.json({ complaint: updated, analysis });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Gemini AI complaint analysis failed.",
      });
    }
  });

  // POST batch analyze unanalyzed complaints
  app.post("/api/ai/analyze-batch", async (_req, res) => {
    try {
      const all = getAllComplaints();
      const unanalyzed = all.filter((c) => !c.ai_analyzed_at.trim()).slice(0, 8);
      if (unanalyzed.length === 0) {
        res.json({ analyzedCount: 0, message: "All complaints are already analyzed." });
        return;
      }

      let analyzedCount = 0;
      for (const item of unanalyzed) {
        const analysis = await analyzeComplaintWithGemini(item, all);
        saveAnalysisToDb(item.id, analysis);
        analyzedCount += 1;
      }

      res.json({ analyzedCount });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Batch Gemini AI analysis encountered an error.",
      });
    }
  });

  // POST Root Cause Intelligence & Strategic Solutions
  app.post("/api/ai/root-cause", async (_req, res) => {
    try {
      const all = getAllComplaints();
      if (all.length === 0) {
        res.status(400).json({
          error: "No complaints in SQLite database yet. Register complaints first.",
        });
        return;
      }

      const ai = createGeminiClient();
      const sample = all.slice(0, 35).map((c) => ({
        id: formatCode(c.id),
        category: c.category,
        location: c.location,
        status: c.status,
        priority: c.priority,
        date: c.date,
        description: c.description.slice(0, 220),
      }));

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Analyze these real municipal grievance records and synthesize systemic root causes, recurring failure patterns, and administrator action plans.\n\nRecords:\n${JSON.stringify(sample)}`,
        config: {
          systemInstruction:
            "You are a Chief Civic Intelligence Advisor. Rely strictly on the provided grievance records and return structured JSON.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              systemic_overview: { type: Type.STRING },
              root_causes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    theme: { type: Type.STRING },
                    affected_area: { type: Type.STRING },
                    why_it_happens: { type: Type.STRING },
                    evidence: { type: Type.STRING },
                    risk_level: { type: Type.STRING },
                  },
                  required: [
                    "theme",
                    "affected_area",
                    "why_it_happens",
                    "evidence",
                    "risk_level",
                  ],
                },
              },
              administrator_solutions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    department: { type: Type.STRING },
                    immediate_action: { type: Type.STRING },
                    preventive_measure: { type: Type.STRING },
                    expected_impact: { type: Type.STRING },
                  },
                  required: [
                    "department",
                    "immediate_action",
                    "preventive_measure",
                    "expected_impact",
                  ],
                },
              },
            },
            required: ["systemic_overview", "root_causes", "administrator_solutions"],
          },
        },
      });

      const parsed = JSON.parse((response.text || "{}").trim());
      res.json(parsed);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Gemini Root Cause Intelligence failed.",
      });
    }
  });

  // POST Duplicate Detection (TF-IDF + optional Gemini semantic verification)
  app.post("/api/ai/duplicates", async (req, res) => {
    try {
      const thresholdPct = Number(req.body?.thresholdPct ?? 42);
      const verifyWithGemini = Boolean(req.body?.verifyWithGemini ?? false);
      const all = getAllComplaints();
      const candidates = computeDuplicateCandidates(all, thresholdPct);

      let assessments: Array<{
        original_id: number;
        duplicate_id: number;
        is_duplicate: boolean;
        relationship: string;
        reason: string;
      }> = [];

      if (verifyWithGemini && candidates.length > 0) {
        const ai = createGeminiClient();
        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Evaluate these candidate duplicate/recurring civic complaint pairs:\n${JSON.stringify(candidates.slice(0, 10))}`,
          config: {
            systemInstruction:
              "Determine whether each pair describes the exact same incident, a recurring same-site issue, a related pattern, or distinct incidents.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                assessments: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      original_id: { type: Type.INTEGER },
                      duplicate_id: { type: Type.INTEGER },
                      is_duplicate: { type: Type.BOOLEAN },
                      relationship: { type: Type.STRING },
                      reason: { type: Type.STRING },
                    },
                    required: [
                      "original_id",
                      "duplicate_id",
                      "is_duplicate",
                      "relationship",
                      "reason",
                    ],
                  },
                },
              },
              required: ["assessments"],
            },
          },
        });
        const parsed = JSON.parse((response.text || "{}").trim()) as {
          assessments?: typeof assessments;
        };
        assessments = parsed.assessments || [];
      }

      res.json({ candidates, assessments });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Duplicate complaint analysis failed.",
      });
    }
  });

  // POST seed sample civic grievances (only when explicitly requested by user)
  app.post("/api/complaints/seed-demo", (_req, res) => {
    try {
      const countRow = db
        .prepare("SELECT COUNT(*) AS cnt FROM complaints")
        .get() as { cnt: number };
      if (countRow.cnt > 0) {
        res.status(409).json({
          error: "Database already contains existing records. Demo seed only runs on an empty database.",
        });
        return;
      }

      const samples = [
        ["Ramesh Sharma", "Water", "Severe drinking water pipeline burst near Sector 14 main junction flooding street and contaminating supply.", "Sector 14", "Pending", "2026-11-26 09:15", "Critical"],
        ["Ananya Verma", "Water", "Contaminated muddy water coming from taps in Sector 14 Block B for the past three days.", "Sector 14", "In Progress", "2026-11-27 11:30", "High"],
        ["Vikram Patel", "Road", "Deep potholes on Ring Road flyover approach causing two-wheeler skids and severe peak hour congestion.", "Ring Road Junction", "Pending", "2026-11-27 16:40", "High"],
        ["Meena Kumari", "Electricity", "Exposed live transformer wiring and sparking feeder pole beside Government Primary School gate.", "Ward 9 Civil Lines", "Pending", "2026-11-28 08:20", "Critical"],
        ["Suresh Nair", "Cleanliness", "Overflowing community garbage bin and uncollected biomedical waste behind District Hospital.", "District Hospital Road", "In Progress", "2026-11-28 14:10", "High"],
        ["Priya Joshi", "Road", "Large potholes and broken asphalt near Ring Road flyover ramp creating accident hazard at night.", "Ring Road Junction", "Pending", "2026-11-29 10:05", "High"],
        ["Arjun Singh", "Electricity", "Streetlights non-functional across 600 meters of Station Road for over a week.", "Station Road", "Solved", "2026-11-25 19:45", "Medium"],
        ["Kavita Rao", "Water", "Low water pressure and morning supply cutoff in Sector 14 residential lanes.", "Sector 14", "Pending", "2026-11-30 07:50", "Medium"],
      ];

      const stmt = db.prepare(
        `
        INSERT INTO complaints (name, category, description, location, status, date, priority, severity, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
      );
      for (const s of samples) {
        stmt.run(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[6], s[5]);
      }

      res.status(201).json({ inserted: samples.length });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to load sample dataset.",
      });
    }
  });

  // GET downloadable CSV report
  app.get("/api/reports/csv", (_req, res) => {
    try {
      const rows = getAllComplaints();
      const headers = [
        "id",
        "name",
        "category",
        "location",
        "description",
        "status",
        "priority",
        "severity",
        "department",
        "ai_issue",
        "ai_root_cause",
        "ai_solution",
        "date",
      ];
      const escapeCsv = (val: unknown) => {
        const str = String(val ?? "").replace(/"/g, '""');
        return `"${str}"`;
      };
      const lines = [
        headers.join(","),
        ...rows.map((r) =>
          [
            formatCode(r.id),
            r.name,
            r.category,
            r.location,
            r.description,
            r.status,
            r.priority,
            r.severity,
            r.department,
            r.ai_issue,
            r.ai_root_cause,
            r.ai_solution,
            r.date,
          ]
            .map(escapeCsv)
            .join(",")
        ),
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="grievai_report_${new Date().toISOString().slice(0, 10)}.csv"`
      );
      res.send("\uFEFF" + lines.join("\n"));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to generate CSV report.",
      });
    }
  });

  // GET Streamlit deployment bundle check (read-only)
  app.get("/api/streamlit-bundle", (_req, res) => {
    try {
      const appPy = fs.existsSync(path.join(__dirname, "app.py"))
        ? fs.readFileSync(path.join(__dirname, "app.py"), "utf-8")
        : "";
      const reqTxt = fs.existsSync(path.join(__dirname, "requirements.txt"))
        ? fs.readFileSync(path.join(__dirname, "requirements.txt"), "utf-8")
        : "";
      res.json({ appPy, reqTxt });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Unable to read Streamlit bundle.",
      });
    }
  });

  // Vite middleware for dev, static dist for prod
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`GrievAI server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
