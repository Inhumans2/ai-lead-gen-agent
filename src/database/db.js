/**
 * SQLite persistence layer (better-sqlite3 — synchronous API).
 *
 * Tables
 * ──────
 *  pipeline_runs   — one row per CLI invocation
 *  companies       — raw data from Discovery + Enrichment agents
 *  leads           — Qualification scores
 *  outreach        — Email drafts produced by Outreach agent
 */
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH    = path.join(__dirname, '../../leads.db');
const BACKUP_DIR = path.join(__dirname, '../../backups');

let _db = null;

// ── Auto-backup ───────────────────────────────────────────────
/**
 * Copies leads.db → backups/leads-YYYY-MM-DDTHH-MM-SS.db
 * Called once per process (before the first write).
 */
function _maybeBackup() {
  try {
    if (!fs.existsSync(DB_PATH) || fs.statSync(DB_PATH).size === 0) return;
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

    const stamp  = new Date().toISOString().replace(/:/g, '-').slice(0, 19);
    const dest   = path.join(BACKUP_DIR, `leads-${stamp}.db`);
    fs.copyFileSync(DB_PATH, dest);

    // Keep only the 10 most recent backups
    const files = fs.readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('leads-') && f.endsWith('.db'))
      .sort()
      .reverse();
    files.slice(10).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  } catch (_) { /* backup failure is non-fatal */ }
}

// ── Singleton ─────────────────────────────────────────────────
export function getDb() {
  if (_db) return _db;
  _maybeBackup();           // snapshot existing DB before touching it
  _db = new Database(DB_PATH);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  _initSchema(_db);
  return _db;
}

// ── Schema ────────────────────────────────────────────────────
function _initSchema(db) {
  // Migrate: add pitch_strategy if the column doesn't exist yet
  try { db.exec('ALTER TABLE leads ADD COLUMN pitch_strategy TEXT'); } catch (_) {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS pipeline_runs (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      industry         TEXT    NOT NULL,
      company_size     TEXT,
      pain_point       TEXT,
      icp_description  TEXT,
      discovered       INTEGER DEFAULT 0,
      enriched         INTEGER DEFAULT 0,
      qualified        INTEGER DEFAULT 0,
      hot              INTEGER DEFAULT 0,
      warm             INTEGER DEFAULT 0,
      cold             INTEGER DEFAULT 0,
      status           TEXT    DEFAULT 'running',
      started_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at     DATETIME
    );

    CREATE TABLE IF NOT EXISTS companies (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id           INTEGER NOT NULL REFERENCES pipeline_runs(id),
      name             TEXT    NOT NULL,
      website          TEXT,
      linkedin_url     TEXT,
      description      TEXT,
      company_size     TEXT,
      employee_count   INTEGER,
      location         TEXT,
      tech_stack       TEXT,   -- JSON array
      recent_news      TEXT,   -- JSON array of {title,summary,date}
      funding_status   TEXT,
      key_contacts     TEXT,   -- JSON array of {name,title,linkedin}
      revenue_estimate TEXT,
      founded_year     INTEGER,
      industry         TEXT,
      created_at       DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS leads (
      id                      INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id                  INTEGER NOT NULL REFERENCES pipeline_runs(id),
      company_id              INTEGER NOT NULL REFERENCES companies(id),
      overall_score           INTEGER,
      category                TEXT,   -- Hot / Warm / Cold
      size_fit_score          INTEGER,
      budget_signal_score     INTEGER,
      buying_intent_score     INTEGER,
      tech_compatibility_score INTEGER,
      reasoning               TEXT,
      key_pain_points         TEXT,   -- JSON array
      buying_signals          TEXT,   -- JSON array
      created_at              DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS outreach (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id               INTEGER NOT NULL REFERENCES pipeline_runs(id),
      lead_id              INTEGER NOT NULL REFERENCES leads(id),
      company_id           INTEGER NOT NULL REFERENCES companies(id),
      subject_line         TEXT,
      email_body           TEXT,
      fu1_subject          TEXT,
      fu1_body             TEXT,
      fu1_days             INTEGER DEFAULT 3,
      fu2_subject          TEXT,
      fu2_body             TEXT,
      fu2_days             INTEGER DEFAULT 7,
      fu3_subject          TEXT,
      fu3_body             TEXT,
      fu3_days             INTEGER DEFAULT 14,
      personalization_notes TEXT,
      created_at           DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

// ── Pipeline runs ─────────────────────────────────────────────
export function createRun({ industry, companySize, painPoint, icpDescription }) {
  const db = getDb();
  const r = db
    .prepare(
      `INSERT INTO pipeline_runs (industry, company_size, pain_point, icp_description)
       VALUES (?, ?, ?, ?)`
    )
    .run(industry, companySize ?? null, painPoint ?? null, icpDescription ?? null);
  return r.lastInsertRowid;
}

export function updateRun(id, fields) {
  const db = getDb();
  const sets = Object.keys(fields)
    .map((k) => `${k} = ?`)
    .join(', ');
  db.prepare(`UPDATE pipeline_runs SET ${sets} WHERE id = ?`).run(
    ...Object.values(fields),
    id
  );
}

export function getRun(id) {
  return getDb().prepare('SELECT * FROM pipeline_runs WHERE id = ?').get(id);
}

// ── Companies ─────────────────────────────────────────────────
export function saveCompany(runId, data) {
  const db = getDb();
  const r = db
    .prepare(
      `INSERT INTO companies
         (run_id, name, website, linkedin_url, description, company_size,
          employee_count, location, tech_stack, recent_news, funding_status,
          key_contacts, revenue_estimate, founded_year, industry)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      runId,
      data.name,
      data.website ?? null,
      data.linkedin_url ?? null,
      data.description ?? null,
      data.company_size ?? null,
      data.employee_count ?? null,
      data.location ?? null,
      JSON.stringify(data.tech_stack ?? []),
      JSON.stringify(data.recent_news ?? []),
      data.funding_status ?? null,
      JSON.stringify(data.key_contacts ?? []),
      data.revenue_estimate ?? null,
      data.founded_year ?? null,
      data.industry ?? null
    );
  return r.lastInsertRowid;
}

// ── Leads ─────────────────────────────────────────────────────
export function saveLead(runId, companyId, data) {
  const db = getDb();
  const r = db
    .prepare(
      `INSERT INTO leads
         (run_id, company_id, overall_score, category,
          size_fit_score, budget_signal_score, buying_intent_score,
          tech_compatibility_score, reasoning, key_pain_points, buying_signals, pitch_strategy)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      runId,
      companyId,
      data.overall_score,
      data.category,
      data.size_fit_score ?? null,
      data.budget_signal_score ?? null,
      data.buying_intent_score ?? null,
      data.tech_compatibility_score ?? null,
      data.reasoning ?? null,
      JSON.stringify(data.key_pain_points ?? []),
      JSON.stringify(data.buying_signals ?? []),
      data.pitch_strategy ?? null
    );
  return r.lastInsertRowid;
}

// ── Outreach ──────────────────────────────────────────────────
export function saveOutreach(runId, leadId, companyId, data) {
  const db = getDb();
  const fu1 = data.follow_up_1 ?? {};
  const fu2 = data.follow_up_2 ?? {};
  const fu3 = data.follow_up_3 ?? {};
  const r = db
    .prepare(
      `INSERT INTO outreach
         (run_id, lead_id, company_id, subject_line, email_body,
          fu1_subject, fu1_body, fu1_days,
          fu2_subject, fu2_body, fu2_days,
          fu3_subject, fu3_body, fu3_days,
          personalization_notes)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      runId,
      leadId,
      companyId,
      data.subject_line ?? null,
      data.email_body ?? null,
      fu1.subject ?? null,
      fu1.body ?? null,
      fu1.send_after_days ?? 3,
      fu2.subject ?? null,
      fu2.body ?? null,
      fu2.send_after_days ?? 7,
      fu3.subject ?? null,
      fu3.body ?? null,
      fu3.send_after_days ?? 14,
      data.personalization_notes ?? null
    );
  return r.lastInsertRowid;
}

// ── Deduplication helpers ─────────────────────────────────────

/**
 * Returns all company names + websites already discovered for the
 * same ICP parameters (industry + pain_point + company_size) across
 * ALL previous runs. Used to exclude duplicates from new runs.
 */
export function getPreviousCompaniesForICP({ industry, painPoint, companySize }) {
  const db = getDb();
  return db
    .prepare(
      `SELECT DISTINCT c.name, c.website
       FROM companies c
       JOIN pipeline_runs r ON r.id = c.run_id
       WHERE LOWER(TRIM(r.industry))     = LOWER(TRIM(?))
         AND LOWER(TRIM(r.pain_point))   = LOWER(TRIM(?))
         AND LOWER(TRIM(r.company_size)) = LOWER(TRIM(?))
       ORDER BY c.name`
    )
    .all(
      industry   ?? '',
      painPoint  ?? '',
      companySize ?? ''
    );
}

/**
 * Returns all company names + websites discovered across ALL runs
 * regardless of ICP — used for global deduplication.
 */
export function getAllSeenCompanies() {
  return getDb()
    .prepare(`SELECT DISTINCT name, website FROM companies ORDER BY name`)
    .all();
}

// ── Query helpers ─────────────────────────────────────────────
export function getLeadsForRun(runId) {
  return getDb()
    .prepare(
      `SELECT
          c.id AS company_id, c.name, c.website, c.linkedin_url,
          c.location, c.company_size, c.funding_status,
          c.tech_stack, c.key_contacts, c.recent_news,
          l.id AS lead_id, l.overall_score, l.category,
          l.size_fit_score, l.budget_signal_score,
          l.buying_intent_score, l.tech_compatibility_score,
          l.reasoning, l.key_pain_points, l.buying_signals, l.pitch_strategy,
          o.subject_line, o.email_body,
          o.fu1_subject, o.fu1_body, o.fu1_days,
          o.fu2_subject, o.fu2_body, o.fu2_days,
          o.fu3_subject, o.fu3_body, o.fu3_days,
          o.personalization_notes
       FROM companies c
       JOIN leads l ON l.company_id = c.id
       LEFT JOIN outreach o ON o.lead_id = l.id
       WHERE c.run_id = ?
       ORDER BY l.overall_score DESC`
    )
    .all(runId);
}
