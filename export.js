#!/usr/bin/env node
/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  Lead Gen Agent — DB Export                                  ║
 * ║  Exports pipeline run data to CSV and / or JSON              ║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * Usage:
 *   node export.js                          # export latest run (CSV + JSON)
 *   node export.js --run 3                  # specific run ID
 *   node export.js --format csv             # CSV only
 *   node export.js --format json            # JSON only
 *   node export.js --all                    # every run combined
 *   node export.js --list                   # list all runs and exit
 *   node export.js --out ./my-leads         # custom output filename prefix
 */

import 'dotenv/config';
import { Command }  from 'commander';
import fs           from 'fs';
import path         from 'path';
import Database     from 'better-sqlite3';
import chalk        from 'chalk';

// ── DB ────────────────────────────────────────────────────────
const DB_PATH = path.join(import.meta.dirname, 'leads.db');

if (!fs.existsSync(DB_PATH) || fs.statSync(DB_PATH).size === 0) {
  console.error(chalk.red('✖  leads.db is empty or missing. Run the pipeline first.'));
  process.exit(1);
}

const db = new Database(DB_PATH, { readonly: true });

// ── CLI ────────────────────────────────────────────────────────
const program = new Command();
program
  .name('export')
  .description('Export lead-gen pipeline results to CSV / JSON')
  .option('--run <id>',      'Pipeline run ID to export (default: latest)')
  .option('--all',           'Export all runs combined')
  .option('--list',          'List all pipeline runs and exit')
  .option('--format <fmt>',  'Output format: csv | json | both (default: both)', 'both')
  .option('--out <prefix>',  'Output filename prefix (default: leads-run-<id>)')
  .parse(process.argv);

const opts = program.opts();

// ── Helpers ───────────────────────────────────────────────────

function getRuns() {
  return db.prepare('SELECT * FROM pipeline_runs ORDER BY id DESC').all();
}

function getLeadsForRun(runId) {
  return db.prepare(`
    SELECT
      r.id            AS run_id,
      r.industry,
      r.pain_point,
      r.company_size  AS target_size,
      r.started_at    AS run_date,

      c.name, c.website, c.linkedin_url,
      c.location, c.company_size, c.employee_count,
      c.funding_status, c.revenue_estimate, c.founded_year,
      c.tech_stack, c.recent_news, c.key_contacts,

      l.overall_score, l.category,
      l.size_fit_score, l.budget_signal_score,
      l.buying_intent_score, l.tech_compatibility_score,
      l.reasoning, l.key_pain_points, l.buying_signals, l.pitch_strategy,

      o.subject_line, o.email_body,
      o.fu1_subject, o.fu1_body, o.fu1_days,
      o.fu2_subject, o.fu2_body, o.fu2_days,
      o.fu3_subject, o.fu3_body, o.fu3_days,
      o.personalization_notes
    FROM companies c
    JOIN leads       l  ON l.company_id = c.id
    LEFT JOIN outreach o ON o.lead_id   = l.id
    WHERE c.run_id = ?
    ORDER BY l.overall_score DESC
  `).all(runId);
}

function getAllLeads() {
  return db.prepare(`
    SELECT
      r.id            AS run_id,
      r.industry,
      r.pain_point,
      r.company_size  AS target_size,
      r.started_at    AS run_date,

      c.name, c.website, c.linkedin_url,
      c.location, c.company_size, c.employee_count,
      c.funding_status, c.revenue_estimate, c.founded_year,
      c.tech_stack, c.recent_news, c.key_contacts,

      l.overall_score, l.category,
      l.size_fit_score, l.budget_signal_score,
      l.buying_intent_score, l.tech_compatibility_score,
      l.reasoning, l.key_pain_points, l.buying_signals, l.pitch_strategy,

      o.subject_line, o.email_body,
      o.fu1_subject, o.fu1_body, o.fu1_days,
      o.fu2_subject, o.fu2_body, o.fu2_days,
      o.fu3_subject, o.fu3_body, o.fu3_days,
      o.personalization_notes
    FROM companies c
    JOIN leads        l ON l.company_id = c.id
    JOIN pipeline_runs r ON r.id        = c.run_id
    LEFT JOIN outreach o ON o.lead_id   = l.id
    ORDER BY l.overall_score DESC
  `).all();
}

function parseJson(val, fallback = []) {
  if (!val) return fallback;
  try { return JSON.parse(val); } catch { return fallback; }
}

// ── LIST mode ─────────────────────────────────────────────────
if (opts.list) {
  const runs = getRuns();
  if (!runs.length) {
    console.log(chalk.yellow('  No pipeline runs found in leads.db.'));
    process.exit(0);
  }

  console.log(chalk.bold.cyan('\n  Pipeline Runs\n'));
  console.log(
    chalk.grey('  ID'.padEnd(6)) +
    chalk.grey('Date'.padEnd(22)) +
    chalk.grey('Industry'.padEnd(20)) +
    chalk.grey('Pain Point'.padEnd(35)) +
    chalk.grey('Leads')
  );
  console.log(chalk.grey('  ' + '─'.repeat(90)));

  for (const r of runs) {
    const date = r.started_at?.slice(0, 16) ?? '—';
    console.log(
      chalk.white(`  ${String(r.id).padEnd(6)}`) +
      chalk.grey(date.padEnd(22)) +
      chalk.white((r.industry ?? '—').slice(0, 18).padEnd(20)) +
      chalk.grey((r.pain_point ?? '—').slice(0, 33).padEnd(35)) +
      chalk.cyan(String(r.qualified ?? 0))
    );
  }
  console.log();
  process.exit(0);
}

// ── Determine which run(s) to export ─────────────────────────
let rows, filePrefix;

if (opts.all) {
  rows       = getAllLeads();
  filePrefix = opts.out ?? 'leads-all';
  console.log(chalk.blue(`ℹ  Exporting ALL runs (${rows.length} leads)…`));
} else {
  const runs = getRuns();
  if (!runs.length) {
    console.error(chalk.red('✖  No pipeline runs found. Run the pipeline first.'));
    process.exit(1);
  }

  let run;
  if (opts.run) {
    run = runs.find((r) => String(r.id) === String(opts.run));
    if (!run) {
      console.error(chalk.red(`✖  Run #${opts.run} not found. Use --list to see available runs.`));
      process.exit(1);
    }
  } else {
    run = runs[0]; // latest
  }

  rows       = getLeadsForRun(run.id);
  filePrefix = opts.out ?? `leads-run-${run.id}`;
  console.log(
    chalk.blue(`ℹ  Exporting run #${run.id}`) +
    chalk.grey(` — ${run.industry} / "${run.pain_point}" — ${rows.length} leads`)
  );
}

if (!rows.length) {
  console.log(chalk.yellow('  No leads found for this run.'));
  process.exit(0);
}

// ── Build enriched JS objects ─────────────────────────────────
const enriched = rows.map((r) => {
  const contacts = parseJson(r.key_contacts);
  return {
    // Run context
    run_id        : r.run_id,
    run_date      : r.run_date,
    industry      : r.industry,
    pain_point    : r.pain_point,
    target_size   : r.target_size,

    // Company
    name          : r.name,
    website       : r.website,
    linkedin_url  : r.linkedin_url,
    location      : r.location,
    company_size  : r.company_size,
    employee_count: r.employee_count,
    funding_status: r.funding_status,
    revenue_estimate: r.revenue_estimate,
    founded_year  : r.founded_year,
    tech_stack    : parseJson(r.tech_stack),
    recent_news   : parseJson(r.recent_news),

    // Contacts (top 3)
    contact_1_name    : contacts[0]?.name     ?? '',
    contact_1_title   : contacts[0]?.title    ?? '',
    contact_1_email   : contacts[0]?.email    ?? '',
    contact_1_phone   : contacts[0]?.phone    ?? '',
    contact_1_linkedin: contacts[0]?.linkedin ?? '',

    contact_2_name    : contacts[1]?.name     ?? '',
    contact_2_title   : contacts[1]?.title    ?? '',
    contact_2_email   : contacts[1]?.email    ?? '',
    contact_2_phone   : contacts[1]?.phone    ?? '',
    contact_2_linkedin: contacts[1]?.linkedin ?? '',

    contact_3_name    : contacts[2]?.name     ?? '',
    contact_3_title   : contacts[2]?.title    ?? '',
    contact_3_email   : contacts[2]?.email    ?? '',
    contact_3_phone   : contacts[2]?.phone    ?? '',
    contact_3_linkedin: contacts[2]?.linkedin ?? '',

    all_contacts  : contacts, // full array — used in JSON, flattened in CSV

    // Qualification
    overall_score          : r.overall_score,
    category               : r.category,
    size_fit_score         : r.size_fit_score,
    budget_signal_score    : r.budget_signal_score,
    buying_intent_score    : r.buying_intent_score,
    tech_compatibility_score: r.tech_compatibility_score,
    key_pain_points        : parseJson(r.key_pain_points),
    buying_signals         : parseJson(r.buying_signals),
    reasoning              : r.reasoning,
    pitch_strategy         : r.pitch_strategy,

    // Outreach
    subject_line          : r.subject_line,
    email_body            : r.email_body,
    fu1_subject           : r.fu1_subject,
    fu1_body              : r.fu1_body,
    fu1_days              : r.fu1_days,
    fu2_subject           : r.fu2_subject,
    fu2_body              : r.fu2_body,
    fu2_days              : r.fu2_days,
    fu3_subject           : r.fu3_subject,
    fu3_body              : r.fu3_body,
    fu3_days              : r.fu3_days,
    personalization_notes : r.personalization_notes,
  };
});

// ── JSON export ───────────────────────────────────────────────
function exportJson() {
  const outPath = `${filePrefix}.json`;
  fs.writeFileSync(outPath, JSON.stringify(enriched, null, 2), 'utf8');
  console.log(chalk.green(`✔  JSON → ${chalk.bold(outPath)}  (${enriched.length} leads)`));
}

// ── CSV export ────────────────────────────────────────────────
function exportCsv() {
  const CSV_COLUMNS = [
    'run_id', 'run_date', 'industry', 'pain_point', 'target_size',
    'name', 'website', 'linkedin_url', 'location', 'company_size',
    'employee_count', 'funding_status', 'revenue_estimate', 'founded_year',
    // contacts
    'contact_1_name', 'contact_1_title', 'contact_1_email', 'contact_1_phone', 'contact_1_linkedin',
    'contact_2_name', 'contact_2_title', 'contact_2_email', 'contact_2_phone', 'contact_2_linkedin',
    'contact_3_name', 'contact_3_title', 'contact_3_email', 'contact_3_phone', 'contact_3_linkedin',
    // scores
    'overall_score', 'category',
    'size_fit_score', 'budget_signal_score', 'buying_intent_score', 'tech_compatibility_score',
    // intel
    'key_pain_points', 'buying_signals', 'reasoning', 'pitch_strategy',
    // tech
    'tech_stack',
    // outreach
    'subject_line', 'email_body',
    'fu1_subject', 'fu1_body', 'fu1_days',
    'fu2_subject', 'fu2_body', 'fu2_days',
    'fu3_subject', 'fu3_body', 'fu3_days',
    'personalization_notes',
  ];

  function csvCell(val) {
    if (val === null || val === undefined) return '';
    let s = Array.isArray(val) ? val.join(' | ') : String(val);
    // Escape double-quotes, wrap in quotes if it contains comma/quote/newline
    s = s.replace(/"/g, '""');
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      s = `"${s}"`;
    }
    return s;
  }

  const header = CSV_COLUMNS.join(',');
  const lines  = enriched.map((row) =>
    CSV_COLUMNS.map((col) => csvCell(row[col])).join(',')
  );

  const outPath = `${filePrefix}.csv`;
  fs.writeFileSync(outPath, [header, ...lines].join('\n'), 'utf8');
  console.log(chalk.green(`✔  CSV  → ${chalk.bold(outPath)}  (${enriched.length} leads, ${CSV_COLUMNS.length} columns)`));
}

// ── Run exports ───────────────────────────────────────────────
const fmt = (opts.format ?? 'both').toLowerCase();

if (fmt === 'json' || fmt === 'both') exportJson();
if (fmt === 'csv'  || fmt === 'both') exportCsv();

console.log(chalk.grey(`\n  Tip: open the CSV in Excel / Google Sheets, or import the JSON into your CRM.`));
