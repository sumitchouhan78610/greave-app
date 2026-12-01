import json
import os
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
import sqlite3

from dotenv import load_dotenv
from google import genai
from google.genai import types
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import streamlit as st

load_dotenv()

# ==================================================
# PAGE SETTINGS
# ==================================================

st.set_page_config(
    page_title="GrievAI | AI-Powered Grievance Intelligence System",
    page_icon="🏛️",
    layout="wide",
    initial_sidebar_state="expanded",
)

DB_NAME = "grievances.db"
VALID_CATEGORIES = ["Road", "Water", "Electricity", "Cleanliness", "Other"]
VALID_STATUSES = ["Pending", "In Progress", "Solved"]
VALID_PRIORITIES = ["Low", "Medium", "High", "Critical"]

CATEGORY_HI = {
    "Road": "सड़क",
    "Water": "पानी",
    "Electricity": "बिजली",
    "Cleanliness": "सफाई",
    "Other": "अन्य",
}

STATUS_HI = {
    "Pending": "लंबित",
    "In Progress": "प्रगति में",
    "Solved": "हल हुई",
}

PRIORITY_HI = {
    "Low": "कम",
    "Medium": "मध्यम",
    "High": "उच्च",
    "Critical": "अति गंभीर",
}


# ==================================================
# DATABASE (PRESERVES EXISTING SCHEMA & RECORDS)
# ==================================================


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_NAME, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def create_database() -> None:
    conn = get_connection()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS complaints (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            location TEXT NOT NULL,
            status TEXT DEFAULT 'Pending',
            date TEXT NOT NULL
        )
        """
    )

    existing_cols = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(complaints)").fetchall()
    }

    migrations: List[Tuple[str, str]] = [
        ("priority", "TEXT DEFAULT 'Medium'"),
        ("severity", "TEXT DEFAULT 'Medium'"),
        ("department", "TEXT DEFAULT ''"),
        ("ai_issue", "TEXT DEFAULT ''"),
        ("ai_category", "TEXT DEFAULT ''"),
        ("ai_summary", "TEXT DEFAULT ''"),
        ("ai_priority_reason", "TEXT DEFAULT ''"),
        ("ai_root_cause", "TEXT DEFAULT ''"),
        ("ai_solution", "TEXT DEFAULT ''"),
        ("ai_preventive_action", "TEXT DEFAULT ''"),
        ("duplicate_of_id", "INTEGER DEFAULT NULL"),
        ("similarity_score", "REAL DEFAULT 0.0"),
        ("ai_analyzed_at", "TEXT DEFAULT ''"),
        ("admin_notes", "TEXT DEFAULT ''"),
        ("updated_at", "TEXT DEFAULT ''"),
    ]

    for col_name, col_def in migrations:
        if col_name not in existing_cols:
            conn.execute(f"ALTER TABLE complaints ADD COLUMN {col_name} {col_def}")

    conn.commit()
    conn.close()


def get_data() -> pd.DataFrame:
    conn = get_connection()
    df = pd.read_sql_query("SELECT * FROM complaints ORDER BY id DESC", conn)
    conn.close()
    if not df.empty:
        if "priority" in df.columns:
            df["priority"] = df["priority"].fillna("Medium").replace("", "Medium")
        if "severity" in df.columns:
            df["severity"] = df["severity"].fillna("Medium").replace("", "Medium")
        if "status" in df.columns:
            df["status"] = df["status"].fillna("Pending").replace("", "Pending")
    return df


def format_complaint_id(cid: Any) -> str:
    try:
        return f"CMP-{int(cid):04d}"
    except (TypeError, ValueError):
        return str(cid)


def parse_complaint_id(raw: str) -> Optional[int]:
    cleaned = raw.strip().upper().replace("CMP-", "")
    if cleaned.isdigit():
        return int(cleaned)
    return None


create_database()


# ==================================================
# GEMINI AI CONFIGURATION & REAL INFERENCE ENGINE
# ==================================================


def get_secret_or_env(key: str, default: str = "") -> str:
    try:
        if key in st.secrets and st.secrets[key]:
            return str(st.secrets[key]).strip()
    except Exception:
        pass
    return os.getenv(key, default).strip()


def get_gemini_client() -> Tuple[Optional[genai.Client], str, Optional[str]]:
    api_key = get_secret_or_env("GEMINI_API_KEY")
    model = get_secret_or_env("GEMINI_MODEL", "gemini-2.5-flash")
    if not api_key:
        return (
            None,
            model,
            (
                "Gemini API key is not configured. Add GEMINI_API_KEY to "
                "Streamlit Secrets or environment variables to run AI analysis."
            ),
        )
    try:
        client = genai.Client(api_key=api_key)
        return client, model, None
    except Exception as exc:
        return None, model, f"Failed to initialize Gemini client: {exc}"


def extract_json_payload(raw_text: str) -> Dict[str, Any]:
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Empty response received from Gemini API.")
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fenced:
        text = fenced.group(1).strip()
    return json.loads(text)


def analyze_complaint_with_gemini(
    complaint_row: Dict[str, Any],
    existing_df: Optional[pd.DataFrame] = None,
) -> Dict[str, Any]:
    client, model, err = get_gemini_client()
    if err or client is None:
        raise RuntimeError(err or "Gemini client unavailable.")

    recent_context = []
    if existing_df is not None and not existing_df.empty:
        peers = existing_df[existing_df["id"] != complaint_row.get("id")].head(12)
        for _, p in peers.iterrows():
            recent_context.append(
                {
                    "id": format_complaint_id(p["id"]),
                    "category": str(p["category"]),
                    "location": str(p["location"]),
                    "description": str(p["description"])[:160],
                }
            )

    prompt = f"""
You are a senior municipal governance and public infrastructure grievance analyst.
Analyze the citizen complaint below and return ONLY valid JSON matching the exact schema.

Complaint Details:
- ID: {format_complaint_id(complaint_row.get('id', 0))}
- Citizen Name: {complaint_row.get('name', '')}
- Submitted Category: {complaint_row.get('category', '')}
- Location / Ward: {complaint_row.get('location', '')}
- Date Submitted: {complaint_row.get('date', '')}
- Description: {complaint_row.get('description', '')}

Recent Historical Complaints Context (for recurring pattern awareness):
{json.dumps(recent_context, ensure_ascii=False)}

Required JSON keys:
- "actual_issue": concise 1-sentence diagnosis of the real problem
- "suggested_category": one of ["Road", "Water", "Electricity", "Cleanliness", "Other"]
- "severity": one of ["Low", "Medium", "High", "Critical"]
- "priority": one of ["Low", "Medium", "High", "Critical"]
- "priority_reason": clear 1-2 sentence justification explaining urgency, public safety risk, or civic impact
- "department": responsible municipal department (e.g., "Public Works & Roads", "Water Supply & Sewerage", "Electricity & Streetlight Utility", "Solid Waste & Sanitation", "Municipal Grievance Cell")
- "executive_summary": 2-sentence administrative summary
- "root_cause": likely underlying infrastructure or operational root cause
- "immediate_solution": practical short-term action for field officers (1-2 sentences)
- "preventive_action": long-term preventive measure to avoid recurrence (1-2 sentences)
"""

    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.2,
        ),
    )

    parsed = extract_json_payload(response.text)

    priority = str(parsed.get("priority", "Medium")).strip().title()
    if priority not in VALID_PRIORITIES:
        priority = "Medium"

    severity = str(parsed.get("severity", priority)).strip().title()
    if severity not in VALID_PRIORITIES:
        severity = priority

    suggested_cat = str(
        parsed.get("suggested_category", complaint_row.get("category", "Other"))
    ).strip()
    if suggested_cat not in VALID_CATEGORIES:
        suggested_cat = str(complaint_row.get("category", "Other"))

    return {
        "actual_issue": str(parsed.get("actual_issue", "")).strip(),
        "suggested_category": suggested_cat,
        "severity": severity,
        "priority": priority,
        "priority_reason": str(parsed.get("priority_reason", "")).strip(),
        "department": str(parsed.get("department", "")).strip(),
        "executive_summary": str(parsed.get("executive_summary", "")).strip(),
        "root_cause": str(parsed.get("root_cause", "")).strip(),
        "immediate_solution": str(parsed.get("immediate_solution", "")).strip(),
        "preventive_action": str(parsed.get("preventive_action", "")).strip(),
    }


def save_ai_analysis(complaint_id: int, analysis: Dict[str, Any]) -> None:
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
    conn = get_connection()
    conn.execute(
        """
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
        """,
        (
            analysis["priority"],
            analysis["severity"],
            analysis["department"],
            analysis["actual_issue"],
            analysis["suggested_category"],
            analysis["executive_summary"],
            analysis["priority_reason"],
            analysis["root_cause"],
            analysis["immediate_solution"],
            analysis["preventive_action"],
            now_str,
            now_str,
            complaint_id,
        ),
    )
    conn.commit()
    conn.close()


def generate_root_cause_intelligence(df: pd.DataFrame) -> Dict[str, Any]:
    client, model, err = get_gemini_client()
    if err or client is None:
        raise RuntimeError(err or "Gemini client unavailable.")

    if df.empty:
        raise ValueError("No complaints available in database for analysis.")

    cat_counts = df["category"].value_counts().to_dict()
    loc_counts = df["location"].value_counts().head(10).to_dict()
    status_counts = df["status"].value_counts().to_dict()
    priority_counts = df["priority"].value_counts().to_dict()

    clusters = (
        df.groupby(["category", "location"])
        .size()
        .reset_index(name="count")
        .sort_values("count", ascending=False)
        .head(12)
        .to_dict(orient="records")
    )

    sample_records = []
    for _, row in df.head(35).iterrows():
        sample_records.append(
            {
                "id": format_complaint_id(row["id"]),
                "category": str(row["category"]),
                "location": str(row["location"]),
                "status": str(row["status"]),
                "priority": str(row.get("priority", "Medium")),
                "date": str(row["date"]),
                "description": str(row["description"])[:220],
            }
        )

    prompt = f"""
You are a Chief Civic Intelligence Advisor reviewing real municipal complaint records.
Synthesize systemic root causes, recurring failure patterns, and actionable solutions strictly from the provided data.
Return ONLY valid JSON.

Dataset Summary:
- Total Complaints: {len(df)}
- Category Breakdown: {json.dumps(cat_counts)}
- Top Locations: {json.dumps(loc_counts)}
- Status Breakdown: {json.dumps(status_counts)}
- Priority Breakdown: {json.dumps(priority_counts)}
- Top Category-Location Clusters: {json.dumps(clusters)}

Complaint Records (up to 35 most recent):
{json.dumps(sample_records, ensure_ascii=False)}

Required JSON format:
{{
  "systemic_overview": "2-3 sentence executive synthesis of the most urgent systemic failures",
  "root_causes": [
    {{
      "theme": "Cluster or problem theme",
      "affected_area": "Category and/or location",
      "why_it_happens": "Clear explanation of underlying operational/infrastructure cause",
      "evidence": "Concrete reference to complaint IDs or frequencies from the dataset",
      "risk_level": "Low|Medium|High|Critical"
    }}
  ],
  "administrator_solutions": [
    {{
      "department": "Responsible department",
      "immediate_action": "Practical intervention to execute within 48 hours",
      "preventive_measure": "Structural fix to stop recurring complaints",
      "expected_impact": "Expected measurable outcome"
    }}
  ]
}}
"""

    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.25,
        ),
    )
    return extract_json_payload(response.text)


def detect_duplicate_candidates(
    df: pd.DataFrame, threshold: float = 0.42
) -> List[Dict[str, Any]]:
    if len(df) < 2:
        return []

    records = df.sort_values("id", ascending=True).reset_index(drop=True)
    corpus = [
        f"{row['category']} {row['location']} {row['description']}".lower()
        for _, row in records.iterrows()
    ]

    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
    try:
        tfidf_matrix = vectorizer.fit_transform(corpus)
        sim_matrix = cosine_similarity(tfidf_matrix)
    except ValueError:
        return []

    candidates: List[Dict[str, Any]] = []
    n = len(records)
    for i in range(n):
        for j in range(i + 1, n):
            text_sim = float(sim_matrix[i, j])
            same_cat = (
                str(records.loc[i, "category"]).strip().lower()
                == str(records.loc[j, "category"]).strip().lower()
            )
            loc_a = str(records.loc[i, "location"]).strip().lower()
            loc_b = str(records.loc[j, "location"]).strip().lower()
            same_loc = loc_a == loc_b or (loc_a in loc_b) or (loc_b in loc_a)

            combined_score = text_sim + (0.10 if same_cat else 0.0) + (0.15 if same_loc else 0.0)
            combined_score = min(round(combined_score, 4), 0.99)

            if combined_score >= threshold:
                candidates.append(
                    {
                        "original_id": int(records.loc[i, "id"]),
                        "duplicate_id": int(records.loc[j, "id"]),
                        "original_code": format_complaint_id(records.loc[i, "id"]),
                        "duplicate_code": format_complaint_id(records.loc[j, "id"]),
                        "category": str(records.loc[j, "category"]),
                        "location_a": str(records.loc[i, "location"]),
                        "location_b": str(records.loc[j, "location"]),
                        "desc_a": str(records.loc[i, "description"]),
                        "desc_b": str(records.loc[j, "description"]),
                        "similarity_pct": round(combined_score * 100, 1),
                    }
                )

    candidates.sort(key=lambda x: x["similarity_pct"], reverse=True)
    return candidates[:25]


def verify_duplicates_with_gemini(candidates: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not candidates:
        return []
    client, model, err = get_gemini_client()
    if err or client is None:
        raise RuntimeError(err or "Gemini client unavailable.")

    top_pairs = candidates[:10]
    prompt = f"""
Evaluate these candidate duplicate/recurring civic complaint pairs and determine whether they represent the same underlying incident or recurring issue.
Return ONLY valid JSON with key "assessments" containing a list of objects.

Candidate Pairs:
{json.dumps(top_pairs, ensure_ascii=False)}

Each item in "assessments" must have:
- "original_id": integer
- "duplicate_id": integer
- "is_duplicate": boolean
- "relationship": "Exact Duplicate" | "Recurring Same-Site Issue" | "Related Pattern" | "Distinct Incidents"
- "reason": concise 1-sentence explanation
"""

    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.1,
        ),
    )
    payload = extract_json_payload(response.text)
    return payload.get("assessments", [])


# ==================================================
# LANGUAGE & SESSION STATE
# ==================================================

if "language" not in st.session_state:
    st.session_state.language = "English"


def tr(english: str, hindi: str) -> str:
    return english if st.session_state.language == "English" else hindi


# ==================================================
# DARK NAVY & WHITE GOVTECH THEME CSS
# ==================================================

st.markdown(
    """
<style>
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Public+Sans:wght@400;500;600&display=swap');

:root {
    --navy-950: #061020;
    --navy-900: #0A192F;
    --navy-800: #112240;
    --navy-700: #1D3557;
    --accent-blue: #1D4ED8;
    --accent-hover: #1E40AF;
    --surface-bg: #F4F7FB;
    --card-bg: #FFFFFF;
    --border-hairline: #DCE3EE;
    --text-primary: #0A192F;
    --text-muted: #475569;
}

html, body, [class*="css"] {
    font-family: 'Public Sans', -apple-system, BlinkMacSystemFont, sans-serif;
}

.stApp {
    background-color: var(--surface-bg);
    color: var(--text-primary);
}

.main .block-container {
    padding-top: 1.5rem;
    padding-bottom: 2.5rem;
    max-width: 1380px;
}

h1, h2, h3, h4 {
    font-family: 'Plus Jakarta Sans', sans-serif !important;
    color: var(--navy-900) !important;
    letter-spacing: -0.02em;
}

/* Dark Navy Sidebar */
[data-testid="stSidebar"] {
    background: linear-gradient(180deg, #061020 0%, #0A192F 60%, #112240 100%);
    border-right: 1px solid rgba(255, 255, 255, 0.08);
}

[data-testid="stSidebar"] * {
    color: #F8FAFC !important;
}

[data-testid="stSidebar"] [data-baseweb="select"] * {
    color: #0A192F !important;
}

[data-testid="stSidebar"] [data-baseweb="select"] svg {
    fill: #0A192F !important;
}

[data-testid="stSidebar"] hr {
    border-color: rgba(255, 255, 255, 0.14);
}

/* Metric KPI Cards */
[data-testid="stMetric"] {
    background-color: #FFFFFF;
    padding: 18px 20px;
    border-radius: 10px;
    border: 1px solid var(--border-hairline);
    box-shadow: 0 1px 3px rgba(10, 25, 47, 0.05);
}

[data-testid="stMetricLabel"] {
    color: var(--text-muted) !important;
    font-size: 0.82rem !important;
    font-weight: 600 !important;
}

[data-testid="stMetricValue"] {
    color: var(--navy-900) !important;
    font-family: 'IBM Plex Mono', monospace !important;
    font-variant-numeric: tabular-nums;
    font-weight: 700 !important;
}

/* Primary Buttons */
.stButton button,
.stFormSubmitButton button,
.stDownloadButton button {
    background-color: var(--navy-900);
    color: #FFFFFF !important;
    border-radius: 8px;
    border: 1px solid var(--navy-900);
    font-weight: 600;
    padding: 0.5rem 1.15rem;
    transition: background-color 150ms ease, transform 120ms ease;
}

.stButton button:hover,
.stFormSubmitButton button:hover,
.stDownloadButton button:hover {
    background-color: var(--accent-blue);
    border-color: var(--accent-blue);
}

/* DataFrames and Expanders */
[data-testid="stDataFrame"] {
    background: #FFFFFF;
    border-radius: 10px;
    border: 1px solid var(--border-hairline);
}

.gov-banner {
    background: linear-gradient(135deg, #0A192F 0%, #112240 100%);
    color: #FFFFFF;
    padding: 1.35rem 1.6rem;
    border-radius: 12px;
    margin-bottom: 1.25rem;
    border: 1px solid #1E3A5F;
}

.gov-banner h1, .gov-banner p {
    color: #FFFFFF !important;
    margin: 0;
}

.gov-banner-sub {
    color: #CBD5E1 !important;
    font-size: 0.92rem;
    margin-top: 0.35rem !important;
}

.gov-card {
    background: #FFFFFF;
    border: 1px solid var(--border-hairline);
    border-radius: 10px;
    padding: 1.15rem 1.25rem;
    margin-bottom: 0.9rem;
}

.gov-card-title {
    font-family: 'Plus Jakarta Sans', sans-serif;
    font-weight: 700;
    font-size: 1rem;
    color: #0A192F;
    margin-bottom: 0.35rem;
}

.gov-meta {
    font-size: 0.82rem;
    color: #475569;
    font-family: 'IBM Plex Mono', monospace;
}

@media (max-width: 768px) {
    .main .block-container {
        padding-top: 1rem;
        padding-left: 0.85rem;
        padding-right: 0.85rem;
    }
    [data-testid="stMetric"] {
        padding: 12px 14px;
    }
}
</style>
""",
    unsafe_allow_html=True,
)


# ==================================================
# SIDEBAR NAVIGATION
# ==================================================

st.sidebar.markdown(
    "<h2 style='color:#FFFFFF !important; margin-bottom:0;'>🏛️ GrievAI</h2>",
    unsafe_allow_html=True,
)
st.sidebar.caption(
    tr("Public Grievance Intelligence", "सार्वजनिक शिकायत इंटेलिजेंस")
)

language = st.sidebar.selectbox(
    "🌐 Language / भाषा",
    ["English", "हिन्दी"],
    index=0 if st.session_state.language == "English" else 1,
)
new_language = "English" if language == "English" else "हिन्दी"
if new_language != st.session_state.language:
    st.session_state.language = new_language
    st.rerun()

menu = [
    tr("Executive Dashboard", "कार्यकारी डैशबोर्ड"),
    tr("Register Complaint", "शिकायत दर्ज करें"),
    tr("Track & Manage", "शिकायत प्रबंधन व ट्रैकिंग"),
    tr("AI Intelligence Center", "AI विश्लेषण केंद्र"),
    tr("Reports & Exports", "रिपोर्ट और निर्यात"),
]

st.sidebar.markdown("---")
st.sidebar.markdown(f"**{tr('NAVIGATION', 'नेविगेशन')}**")

page = st.sidebar.radio(
    "Select Section",
    menu,
    label_visibility="collapsed",
)

# Load current records
df = get_data()
total = len(df)
pending = len(df[df["status"] == "Pending"]) if total else 0
progress = len(df[df["status"] == "In Progress"]) if total else 0
solved = len(df[df["status"] == "Solved"]) if total else 0
critical_count = (
    len(df[df["priority"] == "Critical"])
    if total and "priority" in df.columns
    else 0
)
resolution_rate = (solved / total * 100) if total > 0 else 0.0

st.sidebar.markdown("---")
st.sidebar.caption(
    f"📊 {tr('Total Records', 'कुल रिकॉर्ड')}: **{total}**  |  "
    f"🚨 {tr('Critical', 'अति गंभीर')}: **{critical_count}**"
)
st.sidebar.caption(tr("Powered by Google Gemini & SQLite", "Google Gemini और SQLite द्वारा संचालित"))


# ==================================================
# HEADER BANNER
# ==================================================

st.markdown(
    f"""
<div class="gov-banner">
  <h1 style="font-size:1.75rem; font-weight:800;">{tr("GrievAI — AI-Powered Grievance Intelligence System", "GrievAI — AI-संचालित शिकायत प्रबंधन प्रणाली")}</h1>
  <p class="gov-banner-sub">{tr("Civic Grievance Analytics, Root Cause Intelligence, Duplicate Detection & Smart Priority Triage", "नागरिक शिकायत विश्लेषण, मूल कारण पहचान, डुप्लीकेट जांच और स्मार्ट प्राथमिकता निर्धारण")}</p>
</div>
""",
    unsafe_allow_html=True,
)


# ==================================================
# 1. EXECUTIVE DASHBOARD
# ==================================================

if page == menu[0]:
    st.subheader(tr("Command Overview", "शिकायतों का सारांश"))

    k1, k2, k3, k4, k5, k6 = st.columns(6)
    k1.metric(tr("Total Complaints", "कुल शिकायतें"), total)
    k2.metric(tr("Pending", "लंबित"), pending)
    k3.metric(tr("In Progress", "प्रगति में"), progress)
    k4.metric(tr("Resolved", "हल हुई"), solved)
    k5.metric(tr("Critical Priority", "अति गंभीर"), critical_count)
    k6.metric(tr("Resolution Rate", "समाधान दर"), f"{resolution_rate:.1f}%")

    st.markdown("---")

    col_left, col_right = st.columns([1.65, 1])

    with col_left:
        st.subheader(tr("Complaint Volume Trend", "शिकायतों का दैनिक रुझान"))
        if not df.empty:
            chart_data = df.copy()
            chart_data["parsed_date"] = pd.to_datetime(chart_data["date"], errors="coerce")
            chart_data = chart_data.dropna(subset=["parsed_date"])
            if not chart_data.empty:
                daily = (
                    chart_data.groupby(chart_data["parsed_date"].dt.date)
                    .size()
                    .reset_index(name="Complaints")
                )
                daily.columns = ["Date", "Complaints"]
                fig_trend = px.area(
                    daily,
                    x="Date",
                    y="Complaints",
                    markers=True,
                    color_discrete_sequence=["#1D4ED8"],
                )
                fig_trend.update_layout(
                    plot_bgcolor="#FFFFFF",
                    paper_bgcolor="#FFFFFF",
                    font_color="#0A192F",
                    margin=dict(l=16, r=16, t=24, b=16),
                    height=310,
                )
                fig_trend.update_xaxes(showgrid=False)
                fig_trend.update_yaxes(gridcolor="#E2E8F0")
                st.plotly_chart(fig_trend, use_container_width=True)
            else:
                st.info(tr("No valid date timestamps available.", "वैध दिनांक डेटा उपलब्ध नहीं है।"))
        else:
            st.info(tr("No complaint data available yet.", "अभी कोई शिकायत दर्ज नहीं है।"))

    with col_right:
        st.subheader(tr("Category Distribution", "श्रेणी के अनुसार शिकायतें"))
        if not df.empty:
            cat_counts = df["category"].value_counts().reset_index()
            cat_counts.columns = ["Category", "Count"]
            fig_cat = px.pie(
                cat_counts,
                values="Count",
                names="Category",
                hole=0.55,
                color_discrete_sequence=["#0A192F", "#1D4ED8", "#3B82F6", "#64748B", "#94A3B8"],
            )
            fig_cat.update_layout(
                paper_bgcolor="#FFFFFF",
                font_color="#0A192F",
                margin=dict(l=10, r=10, t=20, b=10),
                height=310,
            )
            st.plotly_chart(fig_cat, use_container_width=True)
        else:
            st.info(tr("No category data available.", "श्रेणी डेटा उपलब्ध नहीं है।"))

    st.markdown("---")

    loc_col, gauge_col = st.columns([1.4, 1])

    with loc_col:
        st.subheader(tr("Location-Wise Hotspot Analytics", "स्थान के अनुसार शिकायत विश्लेषण"))
        if not df.empty:
            loc_df = df["location"].value_counts().head(10).reset_index()
            loc_df.columns = ["Location", "Complaints"]
            fig_loc = px.bar(
                loc_df.sort_values("Complaints", ascending=True),
                x="Complaints",
                y="Location",
                orientation="h",
                color_discrete_sequence=["#0A192F"],
            )
            fig_loc.update_layout(
                plot_bgcolor="#FFFFFF",
                paper_bgcolor="#FFFFFF",
                font_color="#0A192F",
                margin=dict(l=16, r=16, t=20, b=16),
                height=290,
            )
            st.plotly_chart(fig_loc, use_container_width=True)
        else:
            st.info(tr("No location records available.", "स्थान डेटा उपलब्ध नहीं है।"))

    with gauge_col:
        st.subheader(tr("SLA & Priority Breakdown", "समाधान दर और प्राथमिकता"))
        if not df.empty:
            prio_df = df["priority"].value_counts().reset_index()
            prio_df.columns = ["Priority", "Count"]
            color_map = {
                "Critical": "#DC2626",
                "High": "#D97706",
                "Medium": "#1D4ED8",
                "Low": "#475569",
            }
            fig_prio = px.bar(
                prio_df,
                x="Priority",
                y="Count",
                color="Priority",
                color_discrete_map=color_map,
            )
            fig_prio.update_layout(
                plot_bgcolor="#FFFFFF",
                paper_bgcolor="#FFFFFF",
                font_color="#0A192F",
                showlegend=False,
                margin=dict(l=16, r=16, t=20, b=16),
                height=290,
            )
            st.plotly_chart(fig_prio, use_container_width=True)
        else:
            fig_gauge = go.Figure(
                go.Indicator(
                    mode="gauge+number",
                    value=resolution_rate,
                    title={"text": tr("Resolution Rate (%)", "समाधान दर (%)")},
                    gauge={
                        "axis": {"range": [0, 100]},
                        "bar": {"color": "#1D4ED8"},
                    },
                )
            )
            fig_gauge.update_layout(paper_bgcolor="#FFFFFF", font_color="#0A192F", height=290)
            st.plotly_chart(fig_gauge, use_container_width=True)

    st.markdown("---")

    # AI Insights Snapshot on Dashboard
    st.subheader(tr("Recent AI Triage Insights", "हाल के AI विश्लेषण निष्कर्ष"))
    analyzed_df = (
        df[df["ai_summary"].fillna("").str.strip() != ""]
        if not df.empty and "ai_summary" in df.columns
        else pd.DataFrame()
    )
    if not analyzed_df.empty:
        for _, row in analyzed_df.head(3).iterrows():
            st.markdown(
                f"""
<div class="gov-card">
  <div class="gov-meta">{format_complaint_id(row['id'])} · {row['category']} · {row['location']} · Priority: {row['priority']} · Status: {row['status']}</div>
  <div class="gov-card-title">{row.get('ai_issue') or row['description'][:90]}</div>
  <p style="margin:0.25rem 0 0.4rem 0; color:#334155;">{row['ai_summary']}</p>
  <div style="font-size:0.86rem; color:#0A192F;"><strong>Recommended Action:</strong> {row.get('ai_solution') or 'Run full analysis in AI Intelligence Center.'}</div>
</div>
""",
                unsafe_allow_html=True,
            )
    else:
        st.info(
            tr(
                "No complaints have been analyzed with Gemini AI yet. Submit a new complaint with AI triage enabled or open the AI Intelligence Center.",
                "अभी तक किसी शिकायत का Gemini AI से विश्लेषण नहीं हुआ है। नई शिकायत दर्ज करें या AI विश्लेषण केंद्र खोलें।",
            )
        )

    st.markdown("---")
    st.subheader(tr("Recent Complaints Ledger", "हाल की शिकायतें"))
    if not df.empty:
        recent = df[["id", "name", "category", "location", "priority", "status", "date"]].head(10).copy()
        recent["id"] = recent["id"].apply(format_complaint_id)
        st.dataframe(recent, use_container_width=True, hide_index=True)
    else:
        st.info(tr("No complaints registered yet.", "अभी तक कोई शिकायत दर्ज नहीं हुई है।"))


# ==================================================
# 2. REGISTER COMPLAINT
# ==================================================

elif page == menu[1]:
    st.subheader(tr("Register New Citizen Complaint", "नई शिकायत दर्ज करें"))

    with st.form("complaint_form", clear_on_submit=True):
        col_a, col_b = st.columns(2)
        with col_a:
            name = st.text_input(tr("Citizen Name", "नागरिक का नाम"))
            category = st.selectbox(
                tr("Complaint Category", "शिकायत की श्रेणी"),
                VALID_CATEGORIES,
                format_func=lambda x: x if st.session_state.language == "English" else CATEGORY_HI[x],
            )
        with col_b:
            location = st.text_input(tr("Location / Area / Ward", "स्थान / क्षेत्र / वार्ड"))
            run_ai_on_submit = st.checkbox(
                tr(
                    "Run Gemini AI Triage & Priority Prediction on Submit",
                    "दर्ज करते समय Gemini AI विश्लेषण और प्राथमिकता चलाएं",
                ),
                value=True,
            )

        description = st.text_area(
            tr("Describe Your Problem in Detail", "अपनी समस्या का विस्तार से विवरण दें"),
            height=130,
        )

        submit = st.form_submit_button(
            tr("Submit Complaint", "शिकायत दर्ज करें"),
            use_container_width=True,
        )

    if submit:
        if name.strip() and location.strip() and description.strip():
            now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
            conn = get_connection()
            cursor = conn.execute(
                """
                INSERT INTO complaints (name, category, description, location, status, date, priority, severity, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    name.strip(),
                    category,
                    description.strip(),
                    location.strip(),
                    "Pending",
                    now_str,
                    "Medium",
                    "Medium",
                    now_str,
                ),
            )
            complaint_id = int(cursor.lastrowid)
            conn.commit()
            conn.close()

            st.success(
                tr(
                    f"Complaint submitted successfully! Tracking ID: {format_complaint_id(complaint_id)}",
                    f"शिकायत सफलतापूर्वक दर्ज हो गई! ट्रैकिंग ID: {format_complaint_id(complaint_id)}",
                )
            )

            if run_ai_on_submit:
                with st.spinner(tr("Running Gemini AI complaint triage...", "Gemini AI विश्लेषण चल रहा है...")):
                    try:
                        analysis = analyze_complaint_with_gemini(
                            {
                                "id": complaint_id,
                                "name": name.strip(),
                                "category": category,
                                "location": location.strip(),
                                "description": description.strip(),
                                "date": now_str,
                            },
                            existing_df=df,
                        )
                        save_ai_analysis(complaint_id, analysis)
                        st.info(
                            f"**AI Triage Complete** · Priority: **{analysis['priority']}** · "
                            f"Severity: **{analysis['severity']}** · Department: **{analysis['department']}**\n\n"
                            f"**Issue:** {analysis['actual_issue']}\n\n"
                            f"**Recommended Action:** {analysis['immediate_solution']}"
                        )
                    except Exception as exc:
                        st.warning(
                            tr(
                                f"Complaint saved to database, but Gemini AI analysis could not complete: {exc}",
                                f"शिकायत डेटाबेस में सहेजी गई है, लेकिन Gemini AI विश्लेषण पूरा नहीं हो सका: {exc}",
                            )
                        )
        else:
            st.warning(tr("Please fill in citizen name, location, and description.", "कृपया सभी आवश्यक जानकारी भरें।"))


# ==================================================
# 3. TRACK & MANAGE (SEARCH, TRACKING & ADMIN)
# ==================================================

elif page == menu[2]:
    tab_browse, tab_track, tab_admin = st.tabs(
        [
            tr("Search & Filter Complaints", "शिकायतें खोजें व फ़िल्टर करें"),
            tr("Complaint Tracking (CMP-ID)", "शिकायत ट्रैकिंग"),
            tr("Admin Status & Priority Console", "प्रशासनिक नियंत्रण पैनल"),
        ]
    )

    with tab_browse:
        if not df.empty:
            f1, f2, f3, f4 = st.columns([2, 1, 1, 1])
            search = f1.text_input(tr("Search by ID, name, location or text", "ID, नाम, स्थान या विवरण से खोजें"))
            status_filter = f2.selectbox(tr("Status", "स्थिति"), ["All"] + VALID_STATUSES)
            cat_filter = f3.selectbox(tr("Category", "श्रेणी"), ["All"] + VALID_CATEGORIES)
            prio_filter = f4.selectbox(tr("Priority", "प्राथमिकता"), ["All"] + VALID_PRIORITIES)

            filtered = df.copy()
            if search.strip():
                q = search.strip()
                parsed = parse_complaint_id(q)
                mask = filtered.astype(str).apply(
                    lambda col: col.str.contains(q, case=False, na=False)
                ).any(axis=1)
                if parsed is not None:
                    mask = mask | (filtered["id"] == parsed)
                filtered = filtered[mask]

            if status_filter != "All":
                filtered = filtered[filtered["status"] == status_filter]
            if cat_filter != "All":
                filtered = filtered[filtered["category"] == cat_filter]
            if prio_filter != "All":
                filtered = filtered[filtered["priority"] == prio_filter]

            display_df = filtered[
                ["id", "name", "category", "location", "priority", "status", "department", "date"]
            ].copy()
            display_df["id"] = display_df["id"].apply(format_complaint_id)
            st.dataframe(display_df, use_container_width=True, hide_index=True)
            st.caption(f"Showing {len(display_df)} of {len(df)} records")
        else:
            st.info(tr("No complaints available.", "कोई शिकायत उपलब्ध नहीं है।"))

    with tab_track:
        if not df.empty:
            track_options = [
                f"{format_complaint_id(r['id'])} — {r['category']} ({r['location']})"
                for _, r in df.iterrows()
            ]
            t_col1, t_col2 = st.columns([1.5, 1])
            selected_opt = t_col1.selectbox(tr("Select Complaint to Track", "ट्रैक करने के लिए शिकायत चुनें"), track_options)
            manual_id = t_col2.text_input(tr("Or Enter Tracking ID (e.g. CMP-0001 or 1)", "या शिकायत ID दर्ज करें"))

            target_id = parse_complaint_id(manual_id) if manual_id.strip() else parse_complaint_id(selected_opt.split("—")[0])
            match = df[df["id"] == target_id] if target_id is not None else pd.DataFrame()

            if not match.empty:
                rec = match.iloc[0].to_dict()
                st.markdown(
                    f"""
<div class="gov-card">
  <div class="gov-meta">{format_complaint_id(rec['id'])} · Filed {rec['date']} · Status: {rec['status']} · Priority: {rec.get('priority', 'Medium')}</div>
  <div class="gov-card-title">{rec['category']} Grievance — {rec['location']}</div>
  <p style="margin:0.4rem 0; color:#1E293B;"><strong>Citizen:</strong> {rec['name']}</p>
  <p style="margin:0.4rem 0; color:#334155;"><strong>Description:</strong> {rec['description']}</p>
</div>
""",
                    unsafe_allow_html=True,
                )

                if str(rec.get("ai_summary", "")).strip():
                    c_a, c_b = st.columns(2)
                    with c_a:
                        st.markdown("**AI Complaint Analysis & Priority**")
                        st.write(f"- **Actual Issue:** {rec.get('ai_issue') or '—'}")
                        st.write(f"- **Department:** {rec.get('department') or '—'}")
                        st.write(f"- **Severity / Priority:** {rec.get('severity')} / {rec.get('priority')}")
                        st.write(f"- **Priority Reason:** {rec.get('ai_priority_reason') or '—'}")
                    with c_b:
                        st.markdown("**Root Cause & Solution Recommendations**")
                        st.write(f"- **Root Cause:** {rec.get('ai_root_cause') or '—'}")
                        st.write(f"- **Immediate Solution:** {rec.get('ai_solution') or '—'}")
                        st.write(f"- **Preventive Action:** {rec.get('ai_preventive_action') or '—'}")
                else:
                    if st.button(tr("Run Gemini AI Analysis for This Complaint", "इस शिकायत का Gemini AI विश्लेषण चलाएं"), key=f"track_ai_{rec['id']}"):
                        with st.spinner("Analyzing complaint with Gemini AI..."):
                            try:
                                result = analyze_complaint_with_gemini(rec, existing_df=df)
                                save_ai_analysis(int(rec["id"]), result)
                                st.success("AI analysis saved!")
                                st.rerun()
                            except Exception as exc:
                                st.error(f"AI analysis failed: {exc}")
            else:
                st.warning(tr("Complaint ID not found.", "शिकायत ID नहीं मिली।"))
        else:
            st.info(tr("Register a complaint first to track it.", "ट्रैक करने के लिए पहले शिकायत दर्ज करें।"))

    with tab_admin:
        if not df.empty:
            st.subheader(tr("Administrator Update Console", "प्रशासनिक स्थिति अपडेट पैनल"))
            admin_id = st.number_input(
                tr("Complaint ID (Number only)", "शिकायत ID (केवल नंबर)"),
                min_value=1,
                step=1,
                value=int(df.iloc[0]["id"]),
            )
            current_row = df[df["id"] == admin_id]
            cur_status = str(current_row.iloc[0]["status"]) if not current_row.empty else "Pending"
            cur_prio = str(current_row.iloc[0]["priority"]) if not current_row.empty else "Medium"
            cur_notes = str(current_row.iloc[0].get("admin_notes", "")) if not current_row.empty else ""

            u1, u2 = st.columns(2)
            new_status = u1.selectbox(
                tr("New Status", "नई स्थिति"),
                VALID_STATUSES,
                index=VALID_STATUSES.index(cur_status) if cur_status in VALID_STATUSES else 0,
            )
            new_prio = u2.selectbox(
                tr("Priority Override", "प्राथमिकता बदलें"),
                VALID_PRIORITIES,
                index=VALID_PRIORITIES.index(cur_prio) if cur_prio in VALID_PRIORITIES else 1,
            )
            admin_notes = st.text_area(tr("Administrator Resolution Notes", "प्रशासनिक टिप्पणी"), value=cur_notes)

            b1, b2 = st.columns(2)
            if b1.button(tr("Save Status & Priority Update", "स्थिति और प्राथमिकता सहेजें"), use_container_width=True):
                conn = get_connection()
                cursor = conn.execute(
                    """
                    UPDATE complaints
                    SET status = ?, priority = ?, admin_notes = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        new_status,
                        new_prio,
                        admin_notes.strip(),
                        datetime.now().strftime("%Y-%m-%d %H:%M"),
                        int(admin_id),
                    ),
                )
                conn.commit()
                updated = cursor.rowcount
                conn.close()
                if updated:
                    st.success(f"{format_complaint_id(admin_id)} updated successfully!")
                    st.rerun()
                else:
                    st.warning("Complaint ID not found.")

            if b2.button(tr("Run AI Analysis on Selected Complaint", "चयनित शिकायत का AI विश्लेषण करें"), use_container_width=True):
                if not current_row.empty:
                    with st.spinner("Running Gemini AI complaint & priority analysis..."):
                        try:
                            res = analyze_complaint_with_gemini(current_row.iloc[0].to_dict(), existing_df=df)
                            save_ai_analysis(int(admin_id), res)
                            st.success("Gemini AI triage saved to complaint record!")
                            st.rerun()
                        except Exception as exc:
                            st.error(f"Gemini AI error: {exc}")
                else:
                    st.warning("Complaint ID not found.")
        else:
            st.info(tr("No complaints available to manage.", "प्रबंधन के लिए कोई शिकायत नहीं है।"))


# ==================================================
# 4. AI INTELLIGENCE CENTER (ALL 5 GEMINI AI FEATURES)
# ==================================================

elif page == menu[3]:
    st.subheader(tr("AI Grievance Intelligence Center", "AI शिकायत विश्लेषण केंद्र"))

    if df.empty:
        st.info(tr("Register complaints first to run AI intelligence modules.", "AI विश्लेषण चलाने के लिए पहले शिकायतें दर्ज करें।"))
    else:
        ai_tabs = st.tabs(
            [
                tr("1. Complaint Analysis & Priority", "1. शिकायत विश्लेषण व प्राथमिकता"),
                tr("2. Root Cause & Solutions", "2. मूल कारण व समाधान"),
                tr("3. Duplicate Detection", "3. डुप्लीकेट शिकायत जांच"),
            ]
        )

        # TAB 1: Individual & Batch AI Complaint Analysis + Smart Priority + Solutions
        with ai_tabs[0]:
            st.markdown(
                tr(
                    "Analyze any complaint using **Google Gemini** to extract the actual issue, category, severity, smart priority reasoning, immediate solution, and preventive action.",
                    "**Google Gemini** का उपयोग करके किसी भी शिकायत का वास्तविक मुद्दा, गंभीरता, प्राथमिकता और समाधान प्राप्त करें।",
                )
            )
            options = {
                f"{format_complaint_id(r['id'])} — {r['category']} | {r['location']} ({r['priority']})": int(r["id"])
                for _, r in df.iterrows()
            }
            selected_label = st.selectbox(tr("Select Complaint", "शिकायत चुनें"), list(options.keys()))
            sel_id = options[selected_label]
            sel_row = df[df["id"] == sel_id].iloc[0].to_dict()

            col_btn1, col_btn2 = st.columns(2)
            if col_btn1.button(tr("Analyze Selected Complaint with Gemini", "चयनित शिकायत का Gemini विश्लेषण करें"), use_container_width=True):
                with st.spinner("Running Gemini AI complaint analysis, priority prediction & solution recommendation..."):
                    try:
                        analysis = analyze_complaint_with_gemini(sel_row, existing_df=df)
                        save_ai_analysis(sel_id, analysis)
                        st.success(f"Analysis saved for {format_complaint_id(sel_id)}.")
                        st.rerun()
                    except Exception as exc:
                        st.error(f"Gemini AI error: {exc}")

            if col_btn2.button(tr("Analyze All Unanalyzed Complaints (Batch)", "सभी अनविश्लेषित शिकायतों का विश्लेषण करें"), use_container_width=True):
                unanalyzed = df[df["ai_analyzed_at"].fillna("").str.strip() == ""]
                if unanalyzed.empty:
                    st.info("All complaints already have saved AI analysis.")
                else:
                    progress_bar = st.progress(0)
                    success_cnt = 0
                    for idx, (_, urow) in enumerate(unanalyzed.head(10).iterrows()):
                        try:
                            res = analyze_complaint_with_gemini(urow.to_dict(), existing_df=df)
                            save_ai_analysis(int(urow["id"]), res)
                            success_cnt += 1
                        except Exception as exc:
                            st.error(f"Stopped at {format_complaint_id(urow['id'])}: {exc}")
                            break
                        progress_bar.progress((idx + 1) / min(len(unanalyzed), 10))
                    if success_cnt:
                        st.success(f"Analyzed {success_cnt} complaint(s).")
                        st.rerun()

            st.markdown("---")
            if str(sel_row.get("ai_summary", "")).strip():
                st.markdown(
                    f"""
<div class="gov-card">
  <div class="gov-meta">{format_complaint_id(sel_row['id'])} · Analyzed {sel_row.get('ai_analyzed_at')} · Department: {sel_row.get('department')}</div>
  <div class="gov-card-title">{sel_row.get('ai_issue')}</div>
  <p style="margin:0.35rem 0; color:#334155;">{sel_row.get('ai_summary')}</p>
</div>
""",
                    unsafe_allow_html=True,
                )
                r1, r2, r3 = st.columns(3)
                r1.metric("Predicted Priority", str(sel_row.get("priority", "Medium")))
                r2.metric("Severity Level", str(sel_row.get("severity", "Medium")))
                r3.metric("Suggested Category", str(sel_row.get("ai_category") or sel_row["category"]))

                st.write("**Priority Justification:**", sel_row.get("ai_priority_reason") or "—")
                st.write("**Root Cause Hypothesis:**", sel_row.get("ai_root_cause") or "—")
                st.write("**Recommended Immediate Solution:**", sel_row.get("ai_solution") or "—")
                st.write("**Long-Term Preventive Action:**", sel_row.get("ai_preventive_action") or "—")
            else:
                st.info("This complaint has not been analyzed by Gemini AI yet. Click the button above to generate live AI insights.")

        # TAB 2: Root Cause Intelligence + Solution Recommendations
        with ai_tabs[1]:
            st.markdown(
                tr(
                    "Synthesize recurring complaint patterns across wards and categories using **Google Gemini** to uncover systemic root causes and administrator action plans.",
                    "लगातार आने वाली शिकायतों के मूल कारण और प्रशासनिक समाधान प्राप्त करने के लिए **Google Gemini** का उपयोग करें।",
                )
            )
            grouped = (
                df.groupby(["category", "location"])
                .size()
                .reset_index(name="Count")
                .sort_values("Count", ascending=False)
            )
            repeated_groups = grouped[grouped["Count"] > 1]
            if not repeated_groups.empty:
                st.warning(
                    f"Detected {len(repeated_groups)} recurring Category × Location hotspot(s) in SQLite records."
                )
                st.dataframe(repeated_groups, use_container_width=True, hide_index=True)

            if st.button(tr("Generate Gemini Root Cause & Solution Report", "Gemini मूल कारण व समाधान रिपोर्ट बनाएं"), use_container_width=True):
                with st.spinner("Synthesizing cross-complaint root causes and administrator solutions..."):
                    try:
                        intel = generate_root_cause_intelligence(df)
                        st.session_state["root_cause_intel"] = intel
                    except Exception as exc:
                        st.error(f"Gemini Root Cause Intelligence failed: {exc}")

            intel_data = st.session_state.get("root_cause_intel")
            if intel_data:
                st.markdown(
                    f"""
<div class="gov-card">
  <div class="gov-card-title">Systemic Executive Synthesis</div>
  <p style="margin:0.35rem 0 0 0; color:#1E293B;">{intel_data.get('systemic_overview', '')}</p>
</div>
""",
                    unsafe_allow_html=True,
                )
                st.markdown("#### Identified Systemic Root Causes")
                for rc in intel_data.get("root_causes", []):
                    with st.expander(f"{rc.get('theme')} — {rc.get('affected_area')} [{rc.get('risk_level')}]", expanded=True):
                        st.write("**Why This Is Happening:**", rc.get("why_it_happens"))
                        st.write("**Dataset Evidence:**", rc.get("evidence"))

                st.markdown("#### Administrator Solution Recommendations")
                for sol in intel_data.get("administrator_solutions", []):
                    with st.expander(f"{sol.get('department')} — Immediate & Preventive Plan", expanded=True):
                        st.write("**Immediate Action (48h):**", sol.get("immediate_action"))
                        st.write("**Preventive Measure:**", sol.get("preventive_measure"))
                        st.write("**Expected Impact:**", sol.get("expected_impact"))

        # TAB 3: Duplicate Complaint Detection
        with ai_tabs[2]:
            st.markdown(
                tr(
                    "Identify duplicate or near-duplicate complaints using TF-IDF text similarity combined with location/category matching and optional Gemini semantic verification.",
                    "TF-IDF टेक्स्ट समानता और Gemini सिमेंटिक जांच का उपयोग करके डुप्लीकेट शिकायतों की पहचान करें।",
                )
            )
            threshold_pct = st.slider(
                tr("Similarity Threshold (%)", "समानता सीमा (%)"),
                min_value=25,
                max_value=90,
                value=42,
                step=5,
            )
            candidates = detect_duplicate_candidates(df, threshold=threshold_pct / 100.0)
            if candidates:
                st.write(f"Found **{len(candidates)}** similar complaint pair(s) above {threshold_pct}% threshold.")
                cand_df = pd.DataFrame(candidates)[
                    ["original_code", "duplicate_code", "category", "location_a", "location_b", "similarity_pct"]
                ]
                st.dataframe(cand_df, use_container_width=True, hide_index=True)

                if st.button(tr("Verify Top Pairs with Gemini Semantic AI", "Gemini AI से शीर्ष जोड़ियों की पुष्टि करें"), use_container_width=True):
                    with st.spinner("Verifying semantic similarity with Gemini..."):
                        try:
                            assessments = verify_duplicates_with_gemini(candidates)
                            st.session_state["dup_assessments"] = assessments
                        except Exception as exc:
                            st.error(f"Gemini verification failed: {exc}")

                for item in st.session_state.get("dup_assessments", []):
                    orig = item.get("original_id")
                    dup = item.get("duplicate_id")
                    st.markdown(
                        f"""
<div class="gov-card">
  <div class="gov-meta">{format_complaint_id(orig)} ↔ {format_complaint_id(dup)} · {item.get('relationship')} · Duplicate: {item.get('is_duplicate')}</div>
  <p style="margin:0.3rem 0 0 0; color:#334155;">{item.get('reason')}</p>
</div>
""",
                        unsafe_allow_html=True,
                    )
            else:
                st.success(tr("No duplicate or highly similar complaint pairs found at this threshold.", "इस सीमा पर कोई डुप्लीकेट शिकायत नहीं मिली।"))


# ==================================================
# 5. REPORTS & EXPORTS
# ==================================================

elif page == menu[4]:
    st.subheader(tr("Complaint Reports & Official Exports", "शिकायत रिपोर्ट और निर्यात"))

    if not df.empty:
        r1, r2, r3 = st.columns(3)
        r1.metric(tr("Total Records", "कुल रिकॉर्ड"), len(df))
        r2.metric(tr("AI-Analyzed Records", "AI-विश्लेषित रिकॉर्ड"), int((df["ai_analyzed_at"].fillna("") != "").sum()))
        r3.metric(tr("Critical Priority Open", "खुली अति गंभीर शिकायतें"), int(((df["priority"] == "Critical") & (df["status"] != "Solved")).sum()))

        export_df = df.copy()
        export_df["id"] = export_df["id"].apply(format_complaint_id)
        st.dataframe(export_df, use_container_width=True, hide_index=True)

        st.markdown("---")
        d1, d2 = st.columns(2)

        csv_data = export_df.to_csv(index=False).encode("utf-8-sig")
        d1.download_button(
            label=tr("Download Full CSV Report", "पूर्ण CSV रिपोर्ट डाउनलोड करें"),
            data=csv_data,
            file_name=f"grievai_report_{datetime.now().strftime('%Y%m%d')}.csv",
            mime="text/csv",
            use_container_width=True,
        )

        summary_lines = [
            "# GrievAI Executive Grievance Report",
            f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            f"Total Complaints: {total}",
            f"Pending: {pending} | In Progress: {progress} | Solved: {solved} | Resolution Rate: {resolution_rate:.1f}%",
            f"Critical Priority Count: {critical_count}",
            "",
            "## Category Breakdown",
        ]
        for cat, cnt in df["category"].value_counts().items():
            summary_lines.append(f"- {cat}: {cnt}")
        summary_lines.append("")
        summary_lines.append("## Top Locations")
        for loc, cnt in df["location"].value_counts().head(10).items():
            summary_lines.append(f"- {loc}: {cnt}")

        d2.download_button(
            label=tr("Download Executive Summary (.md)", "कार्यकारी सारांश डाउनलोड करें (.md)"),
            data="\n".join(summary_lines).encode("utf-8"),
            file_name=f"grievai_summary_{datetime.now().strftime('%Y%m%d')}.md",
            mime="text/markdown",
            use_container_width=True,
        )

        st.markdown("---")
        s1, s2 = st.columns(2)
        with s1:
            st.subheader(tr("Category Statistics", "श्रेणी के आंकड़े"))
            cat_stats = df["category"].value_counts().reset_index()
            cat_stats.columns = ["Category", "Complaints"]
            st.dataframe(cat_stats, use_container_width=True, hide_index=True)
        with s2:
            st.subheader(tr("Location Statistics", "स्थान के आंकड़े"))
            loc_stats = df["location"].value_counts().reset_index()
            loc_stats.columns = ["Location", "Complaints"]
            st.dataframe(loc_stats, use_container_width=True, hide_index=True)
    else:
        st.info(tr("No data available for reports.", "रिपोर्ट के लिए कोई डेटा उपलब्ध नहीं है।"))

# ==================================================
# FOOTER
# ==================================================

st.markdown("---")
st.caption("🏛️ GrievAI — AI-Powered Grievance Intelligence System | SQLite & Google Gemini")
