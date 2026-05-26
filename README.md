# 🤖 AI Lead Generation Agent

> A multi-agent AI pipeline that turns a 3-line sales brief into a fully researched, scored, and outreach-ready lead list — in under 10 minutes.

Built with **Anthropic Claude API** · **Node.js** · **SQLite** · **Tavily Search**

---

## The Problem

Outbound sales research is one of the most time-consuming and inconsistent parts of any B2B sales motion:

- Sales reps spend **3–4 hours/day** finding and researching companies manually
- Lead scoring is subjective — different people prioritise different signals
- Outreach quality varies wildly depending on who writes the email
- There's no institutional memory — the same companies get researched again and again across runs

This agent solves all four.

---

## What It Does

Give it 3 inputs:

```
Industry    → "Interior Design"
Company size → "1-20 employees"  
Pain point  → "lead generation and conversion"
```

Get back a fully processed lead list in under 10 minutes:

| Output | Detail |
|---|---|
| 🏢 **8–12 companies** | Real, active companies matching your ICP |
| 👤 **Key contacts** | Name, job title, email, phone, LinkedIn — per company |
| 📊 **Lead scores** | 0–100 composite score with Hot / Warm / Cold label |
| 💡 **Pitch strategy** | Tailored angle for each lead — what to say and how |
| ✉️ **Cold email sequence** | Personalised initial email + 3 follow-ups per qualified lead |
| 💾 **CSV / JSON export** | Ready to import into any CRM |

---

## Architecture

The system runs **4 specialised agents in sequence**. Each has one job and hands off structured data to the next.

```
  ┌─────────────────────────────────────────────────────────────┐
  │                    You provide                              │
  │         Industry · Company Size · Pain Point                │
  └──────────────────────────┬──────────────────────────────────┘
                             │
                             ▼
          ┌──────────────────────────────────┐
          │       PHASE 1 — DISCOVERY        │
          │                                  │
          │  Searches the web with 3–5       │
          │  varied queries to find real     │
          │  companies matching your ICP.    │
          │                                  │
          │  Output: name, website,          │
          │  LinkedIn, one-line description  │
          └──────────────┬───────────────────┘
                         │  8–12 companies
                         ▼
          ┌──────────────────────────────────┐
          │      PHASE 2 — ENRICHMENT        │
          │                                  │
          │  Researches each company with    │
          │  targeted web searches.          │
          │                                  │
          │  Output: funding, headcount,     │
          │  tech stack, recent news,        │
          │  contacts with email + phone     │
          └──────────────┬───────────────────┘
                         │  enriched profiles
                         ▼
          ┌──────────────────────────────────┐
          │     PHASE 3 — QUALIFICATION      │
          │                                  │
          │  Scores each lead across 4       │
          │  dimensions. No web search —     │
          │  pure reasoning over the data.   │
          │                                  │
          │  Output: 0–100 score, category,  │
          │  pain points, buying signals,    │
          │  pitch strategy                  │
          └──────────────┬───────────────────┘
                         │  scored leads
                         ▼
          ┌──────────────────────────────────┐
          │       PHASE 4 — OUTREACH         │
          │                                  │
          │  Writes personalised cold email  │
          │  sequences for Hot + Warm leads. │
          │                                  │
          │  Output: subject line, email     │
          │  body, 3 follow-ups, timing      │
          └──────────────┬───────────────────┘
                         │
                         ▼
  ┌─────────────────────────────────────────────────────────────┐
  │              SQLite DB  +  CSV / JSON Export                │
  └─────────────────────────────────────────────────────────────┘
```

### Scoring Model

```
Overall Score = 0.25 × Size Fit
              + 0.25 × Budget Signals
              + 0.30 × Buying Intent      ← highest weight
              + 0.20 × Tech Compatibility

Hot  ≥ 70  |  Warm 45–69  |  Cold < 45
```

---

## Key Product Decisions

These were deliberate choices — not defaults:

**4 specialised agents over 1 general agent**
Each agent has a focused system prompt and a single exit tool. This gives higher accuracy per phase, easier debugging, and clear separation of concerns. A single "do everything" agent produces worse output across all dimensions.

**Deduplication across runs**
Every run checks the database for companies already discovered under the same ICP parameters. The agent is instructed to skip them, and a safety-net filter catches any that slip through. This makes the tool useful daily — not just once.

**Interactive ICP wizard for non-technical users**
Running with no CLI flags launches a guided menu — 20+ industries, 6 company size bands, 24 pain points — so anyone on the sales team can use it without reading documentation.

**CSV/JSON export from day one**
Output that lives only in a terminal is useless. Every run exports to CSV (for Google Sheets / Excel / CRM import) and JSON (for downstream automation or APIs).

**Auto-backup before every run**
The database is snapshotted to `backups/leads-<timestamp>.db` before any write. The last 10 backups are kept automatically. A sales tool that loses data loses trust permanently.

---

## Quick Start

### Prerequisites
- Node.js 18+
- An [Anthropic API key](https://console.anthropic.com/)
- *(Optional)* A [Tavily API key](https://app.tavily.com/) for live web search

### Install

```bash
git clone https://github.com/Inhumans2/ai-lead-gen-agent.git
cd ai-lead-gen-agent
npm install
```

### Configure

```bash
cp .env.example .env
# Open .env and add your ANTHROPIC_API_KEY
```

### Run

```bash
# Interactive wizard (recommended for first run)
node index_new.js

# Or direct CLI
node index_new.js \
  --industry "Interior Design" \
  --company-size "1-20" \
  --pain-point "lead generation and conversion" \
  --icp "Solo studios in India offering Vastu-compliant design services"
```

---

## Usage Options

```bash
# Skip outreach generation (faster, for testing)
node index_new.js --industry "SaaS" --pain-point "churn reduction" --skip-outreach

# Output as JSON instead of table
node index_new.js --industry "FinTech" --pain-point "compliance" --output json

# Show full agent reasoning
node index_new.js --industry "Architecture" --pain-point "lead generation" --verbose
```

---

## Export Your Leads

```bash
# List all pipeline runs
node export.js --list

# Export latest run to CSV + JSON
node export.js

# Export specific run
node export.js --run 3

# Export all runs combined
node export.js --all --out all-leads

# CSV only (for Google Sheets / Excel)
node export.js --format csv
```

---

## Web Search

The agent works in three modes depending on your `.env`:

| Mode | How to enable | Quality |
|---|---|---|
| **Tavily** *(recommended)* | Set `TAVILY_API_KEY` | Best — built for AI agents |
| **Brave Search** | Set `BRAVE_SEARCH_API_KEY` | Good — live web results |
| **Demo mode** | No key needed | Mock data — good for testing |

---

## Project Structure

```
├── index_new.js          # Main entry point (wizard + CLI)
├── export.js             # CSV / JSON export tool
├── src/
│   ├── agents/
│   │   ├── agentLoop.js      # Generic agentic loop (tool use + exit signal)
│   │   ├── discovery.js      # Phase 1 — find companies
│   │   ├── enrichment.js     # Phase 2 — research each company
│   │   ├── qualification.js  # Phase 3 — score and categorise
│   │   └── outreach.js       # Phase 4 — write email sequences
│   ├── database/
│   │   └── db.js             # SQLite layer (schema, CRUD, auto-backup)
│   ├── tools/
│   │   └── webSearch.js      # Tavily / Brave / mock search
│   ├── utils/
│   │   ├── wizard.js         # Interactive ICP wizard
│   │   └── logger.js         # Colour terminal output
│   └── config.js             # Model, token limits, thresholds
├── backups/                  # Auto-generated DB snapshots
└── leads.db                  # SQLite database (git-ignored)
```

---

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| AI / Agents | Anthropic Claude API (`claude-sonnet-4-6`) | Best tool-use reliability for structured output |
| Agent loop | Custom agentic loop with exit-tool pattern | Deterministic exit signal — no runaway loops |
| Web search | Tavily Search API | Purpose-built for AI agents, returns clean snippets |
| Database | SQLite via `better-sqlite3` | Zero-config, fast, portable — right for a CLI tool |
| CLI | Commander.js + Chalk + Ora | Clean developer UX without a framework |
| Export | Built-in CSV writer + JSON | No extra dependencies |

---

## Real-World Use Case

Built to solve a real sourcing problem: finding **interior designers, architects, and real estate brokers in India** for a Vastu scanner software product.

```bash
# Interior designers
node index_new.js --industry "Interior Design" --company-size "1-20" \
  --pain-point "lead generation and conversion" \
  --icp "Solo studios in India offering Vastu-compliant design services"

# Architects  
node index_new.js --industry "Architecture" --company-size "1-20" \
  --pain-point "lead generation and conversion" \
  --icp "Small architecture firms in India doing residential projects, Vastu-compliant layouts"

# Realtors
node index_new.js --industry "Real Estate" --company-size "1-50" \
  --pain-point "lead generation and conversion" \
  --icp "Independent property dealers in India selling residential properties"
```

---

## License

MIT — use it, fork it, ship it.

---

*Built with [Anthropic Claude API](https://anthropic.com) · [Tavily Search](https://tavily.com) · Node.js*
