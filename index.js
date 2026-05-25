#!/usr/bin/env node
/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║        AI Lead Generation & Conversion System               ║
 * ║  Orchestrates: Discovery → Enrichment → Qualification →     ║
 * ║                Outreach   → SQLite storage → CLI output      ║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * Usage:
 *   node index.js --industry "SaaS" --company-size "50-200" \
 *                 --pain-point "churn reduction"
 */

import 'dotenv/config';
import { Command } from 'commander';
import Anthropic from '@anthropic-ai/sdk';
import chalk from 'chalk';
import ora from 'ora';
import Table from 'cli-table3';

import { runDiscoveryAgent }     from './src/agents/discovery.js';
import { runEnrichmentAgent }    from './src/agents/enrichment.js';
import { runQualificationAgent } from './src/agents/qualification.js';
import { runOutreachAgent }      from './src/agents/outreach.js';
import {
  createRun, updateRun, saveCompany,
  saveLead, saveOutreach, getLeadsForRun,
  getPreviousCompaniesForICP,
} from './src/database/db.js';
import { log } from './src/utils/logger.js';
import { OUTREACH_MIN_SCORE } from './src/config.js';

// ── CLI ───────────────────────────────────────────────────────
const program = new Command();
program
  .name('lead-gen-agent')
  .description('Multi-agent AI lead generation & conversion system')
  .requiredOption('-i, --industry <industry>',      'Target industry (e.g. "SaaS", "FinTech")')
  .requiredOption('-p, --pain-point <painPoint>',   'Primary pain point (e.g. "churn reduction")')
  .option('-s, --company-size <size>',              'Employee range (e.g. "50-200")', '50-200')
  .option('--icp <description>',                   'Additional ICP description')
  .option('--skip-outreach',                        'Skip outreach generation (faster)')
  .option('--verbose',                              'Show agent reasoning text')
  .option('--output <format>',                      'Output format: table|json', 'table')
  .parse(process.argv);

const opts = program.opts();

// ── Validation ────────────────────────────────────────────────
if (!process.env.ANTHROPIC_API_KEY) {
  log.error('ANTHROPIC_API_KEY is not set. Create a .env file (see .env.example).');
  process.exit(1);
}

// ── Anthropic client ──────────────────────────────────────────
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Helper — agent callbacks ──────────────────────────────────
function makeCallbacks(spinner, verbose = false) {
  return {
    onText     : (t)      => { if (verbose) log.agentText(t); },
    onToolCall : (n, inp) => { spinner.text = chalk.grey(`  ⚙  ${n}: ${_preview(n, inp)}`); log.toolCall(n, inp); },
    onToolResult: (n, r) => { log.toolResult(n, r); },
  };
}

function _preview(name, input) {
  if (name === 'web_search') return `"${input.query}"`;
  return JSON.stringify(input).slice(0, 60) + '…';
}

// ── Main pipeline ─────────────────────────────────────────────
async function main() {
  const icp = {
    industry:       opts.industry,
    companySize:    opts.companySize,
    painPoint:      opts.painPoint,
    icpDescription: opts.icp,
  };

  // Banner
  console.log(chalk.bold.cyan('\n╔══════════════════════════════════════╗'));
  console.log(chalk.bold.cyan('║   AI Lead Generation Agent  🚀        ║'));
  console.log(chalk.bold.cyan('╚══════════════════════════════════════╝\n'));
  log.info(`Industry    : ${chalk.white.bold(icp.industry)}`);
  log.info(`Company size: ${chalk.white.bold(icp.companySize)} employees`);
  log.info(`Pain point  : ${chalk.white.bold(icp.painPoint)}`);
  log.blank();

  // Create pipeline run record
  const runId = createRun(icp);
  log.info(`Pipeline run #${runId} started — results will be saved to leads.db\n`);

  // ── Deduplication: load previously seen companies for same ICP ─
  const previousCompanies = getPreviousCompaniesForICP(icp);
  if (previousCompanies.length > 0) {
    log.info(
      `Deduplication: excluding ${chalk.yellow.bold(previousCompanies.length)} ` +
      `companies already found in previous runs with the same parameters.\n`
    );
  }

  // ── PHASE 1: DISCOVERY ──────────────────────────────────────
  log.section('PHASE 1 — DISCOVERY AGENT');
  let spinner = ora({ text: 'Searching for companies…', color: 'cyan' }).start();

  let discoveredCompanies = [];
  try {
    const { result } = await runDiscoveryAgent(
      anthropic,
      icp,
      makeCallbacks(spinner, opts.verbose),
      previousCompanies,
    );

    const rawCompanies = result?.companies ?? [];

    // Safety-net filter: remove any duplicates the agent
    // may have returned despite the exclusion instruction
    const seenNames    = new Set(previousCompanies.map((c) => c.name.toLowerCase().trim()));
    const seenWebsites = new Set(
      previousCompanies.map((c) => (c.website ?? '').toLowerCase().trim()).filter(Boolean)
    );

    discoveredCompanies = rawCompanies.filter((c) => {
      const nameMatch    = seenNames.has((c.name ?? '').toLowerCase().trim());
      const websiteMatch = c.website && seenWebsites.has(c.website.toLowerCase().trim());
      return !nameMatch && !websiteMatch;
    });

    const duplicatesRemoved = rawCompanies.length - discoveredCompanies.length;
    spinner.succeed(
      chalk.green(`Discovered ${discoveredCompanies.length} new companies`) +
      (duplicatesRemoved > 0
        ? chalk.grey(` (${duplicatesRemoved} duplicate${duplicatesRemoved > 1 ? 's' : ''} removed)`)
        : '')
    );
    updateRun(runId, { discovered: discoveredCompanies.length });
  } catch (err) {
    spinner.fail('Discovery failed: ' + err.message);
    log.error(err.stack);
    process.exit(1);
  }

  if (discoveredCompanies.length === 0) {
    log.warn('No new companies found for these parameters. All known companies have already been discovered.');
    log.info('Try changing your industry, company size, or pain point to get fresh results.');
    process.exit(0);
  }

  // ── PHASE 2: ENRICHMENT ─────────────────────────────────────
  log.section('PHASE 2 — ENRICHMENT AGENT');
  const enrichedCompanies = [];

  for (let i = 0; i < discoveredCompanies.length; i++) {
    const stub = discoveredCompanies[i];
    spinner = ora({
      text: `[${i + 1}/${discoveredCompanies.length}] Enriching ${chalk.bold(stub.name)}…`,
      color: 'cyan',
    }).start();

    try {
      const { result } = await runEnrichmentAgent(
        anthropic,
        stub,
        makeCallbacks(spinner, opts.verbose)
      );

      const enriched = result ?? stub; // fallback to stub if agent returned nothing
      const companyId = saveCompany(runId, { ...stub, ...enriched });
      enrichedCompanies.push({ ...enriched, _companyId: companyId });
      spinner.succeed(
        `${chalk.bold(stub.name)} — ${enriched.company_size ?? '?'} employees | ${enriched.funding_status ?? 'funding unknown'}`
      );
    } catch (err) {
      spinner.warn(`Enrichment failed for ${stub.name}: ${err.message}`);
      // Save stub anyway so we have something to qualify
      const companyId = saveCompany(runId, stub);
      enrichedCompanies.push({ ...stub, _companyId: companyId });
    }
  }

  updateRun(runId, { enriched: enrichedCompanies.length });
  log.success(`Enriched ${enrichedCompanies.length} companies`);

  // ── PHASE 3: QUALIFICATION ──────────────────────────────────
  log.section('PHASE 3 — QUALIFICATION AGENT');
  const qualifiedLeads = [];

  for (let i = 0; i < enrichedCompanies.length; i++) {
    const company = enrichedCompanies[i];
    spinner = ora({
      text: `[${i + 1}/${enrichedCompanies.length}] Scoring ${chalk.bold(company.name)}…`,
      color: 'cyan',
    }).start();

    try {
      const { result } = await runQualificationAgent(
        anthropic,
        { company, icp },
        makeCallbacks(spinner, opts.verbose)
      );

      if (result) {
        const leadId = saveLead(runId, company._companyId, result);
        qualifiedLeads.push({ company, lead: { ...result, _leadId: leadId } });

        const cat = result.category;
        const color = cat === 'Hot' ? chalk.red : cat === 'Warm' ? chalk.yellow : chalk.grey;
        spinner.succeed(
          `${chalk.bold(company.name)} — Score: ${color(result.overall_score + '/100')} [${color(cat)}]`
        );
      } else {
        spinner.warn(`No qualification result for ${company.name}`);
      }
    } catch (err) {
      spinner.warn(`Qualification failed for ${company.name}: ${err.message}`);
    }
  }

  const counts = { Hot: 0, Warm: 0, Cold: 0 };
  qualifiedLeads.forEach(({ lead }) => { counts[lead.category] = (counts[lead.category] ?? 0) + 1; });
  updateRun(runId, {
    qualified: qualifiedLeads.length,
    hot: counts.Hot,
    warm: counts.Warm,
    cold: counts.Cold,
  });
  log.success(
    `Qualified ${qualifiedLeads.length} leads — ` +
    `${chalk.red(counts.Hot + ' Hot')} | ${chalk.yellow(counts.Warm + ' Warm')} | ${chalk.grey(counts.Cold + ' Cold')}`
  );

  // ── PHASE 4: OUTREACH ───────────────────────────────────────
  if (!opts.skipOutreach) {
    log.section('PHASE 4 — OUTREACH AGENT');
    const outreachLeads = qualifiedLeads.filter(
      ({ lead }) => lead.overall_score >= OUTREACH_MIN_SCORE
    );
    log.info(`Generating outreach for ${outreachLeads.length} leads (score ≥ ${OUTREACH_MIN_SCORE})…\n`);

    for (let i = 0; i < outreachLeads.length; i++) {
      const { company, lead } = outreachLeads[i];
      spinner = ora({
        text: `[${i + 1}/${outreachLeads.length}] Writing emails for ${chalk.bold(company.name)}…`,
        color: 'cyan',
      }).start();

      try {
        const { result } = await runOutreachAgent(
          anthropic,
          { company, lead, icp },
          makeCallbacks(spinner, opts.verbose)
        );

        if (result) {
          saveOutreach(runId, lead._leadId, company._companyId, result);
          spinner.succeed(
            `${chalk.bold(company.name)} — "${result.subject_line}"`
          );
        } else {
          spinner.warn(`No outreach generated for ${company.name}`);
        }
      } catch (err) {
        spinner.warn(`Outreach failed for ${company.name}: ${err.message}`);
      }
    }
    log.success('Outreach emails generated');
  }

  // ── Mark run complete ────────────────────────────────────────
  updateRun(runId, {
    status: 'completed',
    completed_at: new Date().toISOString(),
  });

  // ── RESULTS OUTPUT ───────────────────────────────────────────
  const leads = getLeadsForRun(runId);
  log.blank();

  if (opts.output === 'json') {
    printJson(leads);
  } else {
    printTable(leads, opts);
  }

  log.blank();
  log.success(`Full results saved to ${chalk.bold('leads.db')} (pipeline run #${runId})`);
  log.info(`Query them: sqlite3 leads.db "SELECT name,overall_score,category FROM companies c JOIN leads l ON l.company_id=c.id WHERE c.run_id=${runId} ORDER BY overall_score DESC"`);
}

// ── Table renderer ────────────────────────────────────────────
function printTable(leads, opts) {
  log.section('RESULTS — PRIORITISED LEAD LIST');

  if (leads.length === 0) {
    log.warn('No leads to display.');
    return;
  }

  const table = new Table({
    head: [
      chalk.bold('Company'),
      chalk.bold('Score'),
      chalk.bold('Cat'),
      chalk.bold('Size'),
      chalk.bold('Funding'),
      chalk.bold('Location'),
      chalk.bold('Top Contact'),
    ],
    colWidths: [24, 7, 6, 14, 18, 18, 22],
    style: { head: ['cyan'] },
  });

  leads.forEach((row) => {
    const cat      = row.category;
    const catColor = cat === 'Hot' ? chalk.red : cat === 'Warm' ? chalk.yellow : chalk.grey;
    const contacts = parseJson(row.key_contacts, []);
    const topContact = contacts[0]
      ? `${contacts[0].name ?? ''} (${contacts[0].title ?? ''})`.slice(0, 20)
      : '—';

    table.push([
      chalk.white.bold((row.name ?? '').slice(0, 22)),
      catColor(String(row.overall_score ?? '?')),
      catColor(cat ?? '?'),
      (row.company_size ?? 'unknown').slice(0, 12),
      (row.funding_status ?? 'unknown').slice(0, 16),
      (row.location ?? 'unknown').slice(0, 16),
      chalk.grey(topContact),
    ]);
  });

  console.log(table.toString());

  // ── Outreach previews ──────────────────────────────────────
  const withOutreach = leads.filter((r) => r.subject_line);
  if (withOutreach.length > 0 && !opts.skipOutreach) {
    log.section('OUTREACH PREVIEWS');
    withOutreach.forEach((row) => {
      const catColor = row.category === 'Hot' ? chalk.red : chalk.yellow;
      console.log(
        `\n${catColor('●')} ${chalk.bold(row.name)} [${catColor(row.category)} · ${row.overall_score}/100]`
      );
      console.log(chalk.white(`  Subject : ${row.subject_line}`));
      console.log(chalk.grey(`  Email   : ${(row.email_body ?? '').split('\n').slice(0, 3).join(' ')}`));
      if (row.fu1_subject) {
        console.log(chalk.grey(`  FU-1    : ${row.fu1_subject} (day ${row.fu1_days ?? 3})`));
      }
      if (row.fu2_subject) {
        console.log(chalk.grey(`  FU-2    : ${row.fu2_subject} (day ${row.fu2_days ?? 7})`));
      }
      if (row.fu3_subject) {
        console.log(chalk.grey(`  FU-3    : ${row.fu3_subject} (day ${row.fu3_days ?? 14})`));
      }
    });
  }
}

function printJson(leads) {
  console.log(JSON.stringify(
    leads.map((r) => ({
      ...r,
      tech_stack  : parseJson(r.tech_stack, []),
      key_contacts: parseJson(r.key_contacts, []),
      recent_news : parseJson(r.recent_news, []),
      key_pain_points: parseJson(r.key_pain_points, []),
      buying_signals : parseJson(r.buying_signals, []),
    })),
    null, 2
  ));
}

function parseJson(val, fallback) {
  if (!val) return fallback;
  try { return JSON.parse(val); } catch { return fallback; }
}

// ── Entry ─────────────────────────────────────────────────────
main().catch((err) => {
  log.error('Fatal: ' + err.message);
  if (process.env.DEBUG) console.error(err.stack);
  process.exit(1);
});
