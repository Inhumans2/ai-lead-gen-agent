#!/usr/bin/env node
/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║        AI Lead Generation & Conversion System               ║
 * ║  Orchestrates: Discovery → Enrichment → Qualification →     ║
 * ║                Outreach   → SQLite storage → CLI output      ║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * Modes
 * ─────
 *  Interactive (no args):
 *    node index.js
 *    → Launches the ICP wizard, then runs the pipeline.
 *
 *  Direct CLI:
 *    node index.js --industry "SaaS" --company-size "50-200" \
 *                  --pain-point "churn reduction"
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
import { log }                       from './src/utils/logger.js';
import { runWizard, buildAgentPrompt } from './src/utils/wizard.js';
import { OUTREACH_MIN_SCORE }        from './src/config.js';

// ── CLI definition ────────────────────────────────────────────
const program = new Command();
program
  .name('lead-gen-agent')
  .description('Multi-agent AI lead generation & conversion system')
  .option('-i, --industry <industry>',    'Target industry  (e.g. "SaaS", "FinTech")')
  .option('-p, --pain-point <painPoint>', 'Primary pain point (e.g. "churn reduction")')
  .option('-s, --company-size <size>',    'Employee range   (e.g. "50-200")', '50-200')
  .option('--icp <description>',          'Extra ICP context (free text)')
  .option('--skip-outreach',              'Skip outreach generation (faster dry-run)')
  .option('--verbose',                    'Show full agent reasoning text')
  .option('--output <format>',            'Output format: table | json', 'table')
  .allowUnknownOption(false)
  .parse(process.argv);

const cliOpts = program.opts();

// ── API key guard ─────────────────────────────────────────────
if (!process.env.ANTHROPIC_API_KEY) {
  log.error('ANTHROPIC_API_KEY is not set.');
  log.info('Create a .env file (see .env.example) and add your key.');
  process.exit(1);
}

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Agent callbacks ───────────────────────────────────────────
function makeCallbacks(spinner, verbose = false) {
  return {
    onText     : (t)    => { if (verbose) log.agentText(t); },
    onToolCall : (n, i) => {
      const preview = n === 'web_search'
        ? chalk.grey(`"${i.query}"`)
        : chalk.grey(JSON.stringify(i).slice(0, 70) + '…');
      spinner.text = `  ${chalk.magenta('⚙')} ${chalk.magenta(n)} ${preview}`;
      log.toolCall(n, i);
    },
    onToolResult: (n, r) => log.toolResult(n, r),
  };
}

// ── Main ──────────────────────────────────────────────────────
async function main() {
  // ── Determine ICP: wizard or CLI flags ───────────────────────
  let icp;
  const hasCliArgs = !!(cliOpts.industry || cliOpts.painPoint);

  if (hasCliArgs) {
    if (!cliOpts.industry || !cliOpts.painPoint) {
      log.error('--industry and --pain-point are both required in CLI mode.');
      log.info('Or run without arguments to use the interactive wizard: node index.js');
      process.exit(1);
    }
    icp = {
      industry      : cliOpts.industry,
      companySize   : cliOpts.companySize,
      painPoint     : cliOpts.painPoint,
      icpDescription: cliOpts.icp ?? null,
    };
  } else {
    // ── Interactive wizard mode ───────────────────────────────
    icp = await runWizard();
  }

  // Auto-generate the descriptive prompt all agents will receive
  icp.agentPrompt = buildAgentPrompt(icp);

  // ── Banner ────────────────────────────────────────────────────
  console.log(chalk.bold.cyan('\n╔══════════════════════════════════════════╗'));
  console.log(chalk.bold.cyan('║   🚀  AI Lead Generation Agent            ║'));
  console.log(chalk.bold.cyan('╚══════════════════════════════════════════╝\n'));
  log.info(`Industry    : ${chalk.white.bold(icp.industry)}`);
  log.info(`Company size: ${chalk.white.bold(icp.companySize)} employees`);
  log.info(`Pain point  : ${chalk.white.bold(icp.painPoint)}`);
  if (icp.icpDescription) log.info(`ICP context : ${chalk.white(icp.icpDescription)}`);
  log.info(`Prompt      : ${chalk.italic.grey(icp.agentPrompt)}`);
  log.blank();

  const runId = createRun(icp);
  log.info(`Pipeline run #${chalk.bold(runId)} started — persisting to leads.db\n`);

  // ── Deduplication: load previously seen companies for same ICP ─
  const previousCompanies = getPreviousCompaniesForICP(icp);
  if (previousCompanies.length > 0) {
    log.info(
      `Deduplication: excluding ${chalk.yellow.bold(previousCompanies.length)} ` +
      `companies already found in previous runs with the same parameters.\n`
    );
  }

  // ══════════════════════════════════════════════════════════════
  //  PHASE 1 — DISCOVERY
  // ══════════════════════════════════════════════════════════════
  log.section('PHASE 1 — DISCOVERY AGENT');
  let spinner = ora({ text: 'Searching for companies…', color: 'cyan' }).start();
  let discoveredCompanies = [];

  try {
    const { result } = await runDiscoveryAgent(
      anthropic, icp, makeCallbacks(spinner, cliOpts.verbose), previousCompanies
    );
    const rawCompanies = result?.companies ?? [];

    // ── Safety-net filter: remove any duplicates the agent
    //    may have returned despite the exclusion instruction ──────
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
    process.exit(1);
  }

  if (!discoveredCompanies.length) {
    log.warn('No new companies found for these parameters. All known companies have already been discovered.');
    log.info('Try changing your industry, company size, or pain point to get fresh results.');
    process.exit(0);
  }

  // ══════════════════════════════════════════════════════════════
  //  PHASE 2 — ENRICHMENT
  // ══════════════════════════════════════════════════════════════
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
        anthropic, stub, makeCallbacks(spinner, cliOpts.verbose)
      );
      const enriched  = result ?? stub;
      const companyId = saveCompany(runId, { ...stub, ...enriched });
      enrichedCompanies.push({ ...enriched, _companyId: companyId });
      spinner.succeed(
        `${chalk.bold(stub.name)}` +
        chalk.grey(` — ${enriched.company_size ?? '?'} | ${enriched.funding_status ?? 'funding unknown'}`)
      );
    } catch (err) {
      spinner.warn(`Enrichment failed for ${stub.name}: ${err.message}`);
      const companyId = saveCompany(runId, stub);
      enrichedCompanies.push({ ...stub, _companyId: companyId });
    }
  }

  updateRun(runId, { enriched: enrichedCompanies.length });
  log.success(`Enriched ${enrichedCompanies.length} companies`);

  // ══════════════════════════════════════════════════════════════
  //  PHASE 3 — QUALIFICATION
  // ══════════════════════════════════════════════════════════════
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
        anthropic, { company, icp }, makeCallbacks(spinner, cliOpts.verbose)
      );
      if (result) {
        const leadId = saveLead(runId, company._companyId, result);
        qualifiedLeads.push({ company, lead: { ...result, _leadId: leadId } });
        const col = result.category === 'Hot' ? chalk.red : result.category === 'Warm' ? chalk.yellow : chalk.grey;
        spinner.succeed(
          `${chalk.bold(company.name)} — ` + col(`${result.overall_score}/100  [${result.category}]`)
        );
      } else {
        spinner.warn(`No result for ${company.name}`);
      }
    } catch (err) {
      spinner.warn(`Qualification failed for ${company.name}: ${err.message}`);
    }
  }

  const counts = { Hot: 0, Warm: 0, Cold: 0 };
  qualifiedLeads.forEach(({ lead }) => { counts[lead.category] = (counts[lead.category] ?? 0) + 1; });
  updateRun(runId, { qualified: qualifiedLeads.length, hot: counts.Hot, warm: counts.Warm, cold: counts.Cold });
  log.success(
    `Qualified ${qualifiedLeads.length} leads — ` +
    `${chalk.red(counts.Hot + ' Hot')}  ${chalk.yellow(counts.Warm + ' Warm')}  ${chalk.grey(counts.Cold + ' Cold')}`
  );

  // ══════════════════════════════════════════════════════════════
  //  PHASE 4 — OUTREACH
  // ══════════════════════════════════════════════════════════════
  if (!cliOpts.skipOutreach) {
    log.section('PHASE 4 — OUTREACH AGENT');
    const eligible = qualifiedLeads.filter(({ lead }) => lead.overall_score >= OUTREACH_MIN_SCORE);
    log.info(`Writing emails for ${eligible.length} leads with score ≥ ${OUTREACH_MIN_SCORE}…\n`);

    for (let i = 0; i < eligible.length; i++) {
      const { company, lead } = eligible[i];
      spinner = ora({
        text: `[${i + 1}/${eligible.length}] Writing emails for ${chalk.bold(company.name)}…`,
        color: 'cyan',
      }).start();

      try {
        const { result } = await runOutreachAgent(
          anthropic, { company, lead, icp }, makeCallbacks(spinner, cliOpts.verbose)
        );
        if (result) {
          saveOutreach(runId, lead._leadId, company._companyId, result);
          spinner.succeed(`${chalk.bold(company.name)} — "${result.subject_line}"`);
        } else {
          spinner.warn(`No outreach for ${company.name}`);
        }
      } catch (err) {
        spinner.warn(`Outreach failed for ${company.name}: ${err.message}`);
      }
    }
    log.success('Outreach emails ready');
  }

  // ── Finish ────────────────────────────────────────────────────
  updateRun(runId, { status: 'completed', completed_at: new Date().toISOString() });

  const leads = getLeadsForRun(runId);
  log.blank();
  if (cliOpts.output === 'json') {
    printJson(leads);
  } else {
    printTable(leads, cliOpts);
  }

  log.blank();
  log.success(`All data saved to ${chalk.bold('leads.db')} — pipeline run #${runId}`);
  log.info(`Query: sqlite3 leads.db "SELECT name,overall_score,category FROM companies c JOIN leads l ON l.company_id=c.id WHERE c.run_id=${runId} ORDER BY overall_score DESC"`);
}

// ── Renderers ─────────────────────────────────────────────────

function printTable(leads, opts) {
  log.section('RESULTS — PRIORITISED LEAD LIST');
  if (!leads.length) { log.warn('No leads to display.'); return; }

  // ── Summary table ──────────────────────────────────────────
  const table = new Table({
    head: ['#', 'Company', 'Score', 'Cat', 'Size', 'Funding', 'Location'].map(h => chalk.bold(h)),
    colWidths: [4, 26, 7, 6, 16, 20, 18],
    style: { head: ['cyan'] },
  });

  leads.forEach((row, idx) => {
    const col = row.category === 'Hot' ? chalk.red : row.category === 'Warm' ? chalk.yellow : chalk.grey;
    table.push([
      chalk.grey(String(idx + 1)),
      chalk.white.bold((row.name ?? '').slice(0, 24)),
      col(String(row.overall_score ?? '?')),
      col(row.category ?? '?'),
      (row.company_size ?? 'unknown').slice(0, 14),
      (row.funding_status ?? 'unknown').slice(0, 18),
      (row.location ?? 'unknown').slice(0, 16),
    ]);
  });
  console.log(table.toString());
  log.section('CONTACT DETAILS');
    leads.forEach((row) => {
      const contacts = parseJson(row.key_contacts, []);
      if (!contacts.length) return;
      const col = row.category === 'Hot' ? chalk.red : row.category === 'Warm' ? chalk.yellow : chalk.grey;
      console.log(`\n${col('●')} ${chalk.white.bold(row.name)} [${col(row.category)} · ${row.overall_score}/100]`);
      contacts.forEach((c, i) => {
        console.log(`  ${i + 1}. ${chalk.white(c.name ?? '—')} — ${chalk.grey(c.title ?? '—')}`);
        if (c.email)    console.log(`     📧 ${chalk.cyan(c.email)}`);
        if (c.phone)    console.log(`     📞 ${chalk.cyan(c.phone)}`);
        if (c.linkedin) console.log(`     🔗 ${chalk.grey(c.linkedin)}`);
      });
    });

  // ── Detailed breakdown per lead ────────────────────────────
  leads.forEach((row) => {
    const col = row.category === 'Hot' ? chalk.red : row.category === 'Warm' ? chalk.yellow : chalk.grey;
    console.log(`\n${col('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')}`);
    console.log(`${col('●')} ${chalk.white.bold(row.name)} [${col(row.category)} · ${row.overall_score}/100]`);
    if (row.website) console.log(chalk.grey(`  🌐 ${row.website}`));

    // Pain points
    const pains = parseJson(row.key_pain_points, []);
    if (pains.length) {
      console.log(chalk.cyan('\n  📌 Pain Points:'));
      pains.forEach(p => console.log(chalk.white(`     • ${p}`)));
    }

    // Buying signals
    const signals = parseJson(row.buying_signals, []);
    if (signals.length) {
      console.log(chalk.cyan('\n  📈 Buying Signals:'));
      signals.forEach(s => console.log(chalk.green(`     ✓ ${s}`)));
    }

    // Pitch strategy
    if (row.pitch_strategy) {
      console.log(chalk.cyan('\n  🎯 Pitch Strategy:'));
      console.log(chalk.yellow(`     ${row.pitch_strategy}`));
    }

    // Qualification reasoning
    if (row.reasoning) {
      console.log(chalk.cyan('\n  💡 Qualification Reasoning:'));
      console.log(chalk.grey(`     ${row.reasoning}`));
    }

    // Key contacts
    const contacts = parseJson(row.key_contacts, []);
    if (contacts.length) {
      console.log(chalk.cyan('\n  👤 Key Contacts:'));
      contacts.forEach((ct, i) => {
        console.log(chalk.white(`     ${i + 1}. ${ct.name ?? '—'} — ${ct.title ?? '—'}`));
        if (ct.email)    console.log(chalk.grey(`        📧 Email   : ${ct.email}`));
        if (ct.phone)    console.log(chalk.grey(`        📞 Phone   : ${ct.phone}`));
        if (ct.linkedin) console.log(chalk.grey(`        🔗 LinkedIn: ${ct.linkedin}`));
      });
    }

    // Outreach emails — full body
    if (row.subject_line && !opts.skipOutreach) {
      console.log(chalk.cyan('\n  ✉️  Outreach Emails:'));

      console.log(chalk.white('\n     ── Initial Email ──'));
      console.log(chalk.white(`     Subject : ${row.subject_line}`));
      if (row.email_body) {
        row.email_body.split('\n').forEach(line => console.log(chalk.grey(`     ${line}`)));
      }

      if (row.fu1_subject) {
        console.log(chalk.white(`\n     ── Follow-up 1 (Day ${row.fu1_days ?? 3}) ──`));
        console.log(chalk.white(`     Subject : ${row.fu1_subject}`));
        if (row.fu1_body) {
          row.fu1_body.split('\n').forEach(line => console.log(chalk.grey(`     ${line}`)));
        }
      }

      if (row.fu2_subject) {
        console.log(chalk.white(`\n     ── Follow-up 2 (Day ${row.fu2_days ?? 7}) ──`));
        console.log(chalk.white(`     Subject : ${row.fu2_subject}`));
        if (row.fu2_body) {
          row.fu2_body.split('\n').forEach(line => console.log(chalk.grey(`     ${line}`)));
        }
      }

      if (row.fu3_subject) {
        console.log(chalk.white(`\n     ── Follow-up 3 (Day ${row.fu3_days ?? 14}) ──`));
        console.log(chalk.white(`     Subject : ${row.fu3_subject}`));
        if (row.fu3_body) {
          row.fu3_body.split('\n').forEach(line => console.log(chalk.grey(`     ${line}`)));
        }
      }
    }
  });
}

function printJson(leads) {
  console.log(JSON.stringify(leads.map((r) => ({
    ...r,
    tech_stack     : parseJson(r.tech_stack, []),
    key_contacts   : parseJson(r.key_contacts, []),
    recent_news    : parseJson(r.recent_news, []),
    key_pain_points: parseJson(r.key_pain_points, []),
    buying_signals : parseJson(r.buying_signals, []),
  })), null, 2));
}

function parseJson(v, fallback) {
  if (!v) return fallback;
  try { return JSON.parse(v); } catch { return fallback; }
}

// ── Entry point ───────────────────────────────────────────────
main().catch((err) => {
  log.error('Fatal: ' + err.message);
  if (process.env.DEBUG) console.error(err.stack);
  process.exit(1);
});
