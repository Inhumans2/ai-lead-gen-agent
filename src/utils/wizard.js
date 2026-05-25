/**
 * Interactive ICP Wizard
 * ──────────────────────
 * Uses only Node.js built-in `readline` — no extra packages needed.
 *
 * UX flow:
 *   1. Pick Industry   (predefined list OR type custom)
 *   2. Pick Company Size
 *   3. Pick Pain Point
 *   4. Optional free-text ICP context
 *   5. Preview the auto-generated agent prompt
 *   6. Confirm → run pipeline  |  Edit → restart  |  Cancel → exit
 */

import readline from 'readline';
import chalk from 'chalk';

// ── Option catalogues ─────────────────────────────────────────

export const INDUSTRIES = [
  // ── Software / Tech ───────────────────────────────────────────
  { label: 'SaaS / B2B Software',                  value: 'SaaS' },
  { label: 'FinTech / Financial Services',          value: 'FinTech' },
  { label: 'E-commerce / Retail',                   value: 'E-commerce' },
  { label: 'HealthTech / MedTech',                  value: 'HealthTech' },
  { label: 'MarTech / AdTech',                      value: 'MarTech' },
  { label: 'HR Tech / Recruiting',                  value: 'HRTech' },
  { label: 'DevTools / Developer Infrastructure',   value: 'DevTools' },
  { label: 'Cybersecurity',                         value: 'Cybersecurity' },
  { label: 'LegalTech',                             value: 'LegalTech' },
  { label: 'EdTech',                                value: 'EdTech' },
  { label: 'PropTech / Real Estate Tech',           value: 'PropTech' },
  { label: 'Supply Chain / LogisticsTech',          value: 'LogisticsTech' },
  // ── Manufacturing & Industrial ────────────────────────────────
  { label: 'Manufacturing / Industrial (General)',  value: 'Manufacturing' },
  { label: 'Automotive / Auto Parts Manufacturing', value: 'Automotive Manufacturing' },
  { label: 'Food & Beverage Manufacturing',         value: 'Food & Beverage Manufacturing' },
  { label: 'Pharmaceutical / Life Sciences Mfg',   value: 'Pharmaceutical Manufacturing' },
  { label: 'Electronics / Semiconductor Mfg',      value: 'Electronics Manufacturing' },
  { label: 'Textile / Apparel Manufacturing',       value: 'Textile Manufacturing' },
  { label: 'Chemical / Specialty Chemicals Mfg',   value: 'Chemical Manufacturing' },
  { label: 'Aerospace & Defense Manufacturing',     value: 'Aerospace Manufacturing' },
  { label: 'Construction Materials / Building Mfg', value: 'Construction Manufacturing' },
  { label: 'Consumer Goods / FMCG Manufacturing',  value: 'FMCG Manufacturing' },
];

export const COMPANY_SIZES = [
  { label: 'Startup        (1 – 20 employees)',    value: '1-20',      band: 'seed-stage, founder-led' },
  { label: 'Small          (21 – 50 employees)',   value: '21-50',     band: 'early growth' },
  { label: 'Mid-Market S   (51 – 200 employees)',  value: '51-200',    band: 'sweet spot — budget + speed' },
  { label: 'Mid-Market     (201 – 500 employees)', value: '201-500',   band: 'committee decisions' },
  { label: 'Growth         (501 – 1000 employees)',value: '501-1000',  band: 'longer sales cycles' },
  { label: 'Enterprise     (1000+ employees)',     value: '1000+',     band: 'procurement involved' },
];

export const PAIN_POINTS = [
  // ── Software / SaaS pain points ───────────────────────────────
  { label: 'Churn reduction / Customer retention',         value: 'churn reduction' },
  { label: 'Sales pipeline visibility',                    value: 'sales pipeline visibility' },
  { label: 'Lead generation & conversion',                 value: 'lead generation and conversion' },
  { label: 'Customer onboarding automation',               value: 'customer onboarding automation' },
  { label: 'Revenue forecasting accuracy',                 value: 'revenue forecasting accuracy' },
  { label: 'Team collaboration & productivity',            value: 'team collaboration and productivity' },
  { label: 'Data silos & system integrations',             value: 'data silos and integrations' },
  { label: 'Compliance & regulatory risk',                 value: 'compliance and regulatory risk' },
  { label: 'Scaling engineering / DevOps',                 value: 'scaling engineering and DevOps' },
  { label: 'Marketing attribution & ROI',                  value: 'marketing attribution and ROI' },
  { label: 'Customer support cost reduction',              value: 'customer support cost reduction' },
  { label: 'Product adoption & feature engagement',        value: 'product adoption and feature engagement' },
  // ── Manufacturing & Factory pain points ───────────────────────
  { label: 'Production downtime & OEE improvement',        value: 'production downtime and OEE improvement' },
  { label: 'Supply chain disruption & visibility',         value: 'supply chain disruption and visibility' },
  { label: 'Inventory management & waste reduction',       value: 'inventory management and waste reduction' },
  { label: 'Quality control & defect reduction',           value: 'quality control and defect reduction' },
  { label: 'Predictive maintenance & equipment uptime',    value: 'predictive maintenance and equipment uptime' },
  { label: 'Workforce safety & factory compliance',        value: 'workforce safety and factory compliance' },
  { label: 'Energy cost reduction & sustainability',       value: 'energy cost reduction and sustainability' },
  { label: 'ERP / MES system modernization',               value: 'ERP and MES system modernization' },
  { label: 'Raw material cost & procurement optimization', value: 'raw material cost and procurement optimization' },
  { label: 'Factory floor digitization (Industry 4.0)',    value: 'factory floor digitization and Industry 4.0' },
  { label: 'Production planning & scheduling accuracy',    value: 'production planning and scheduling accuracy' },
  { label: 'Export compliance & trade documentation',      value: 'export compliance and trade documentation' },
];

// ── Readline helpers ──────────────────────────────────────────

function createRL() {
  return readline.createInterface({
    input:  process.stdin,
    output: process.stdout,
  });
}

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

// ── Menu renderer ─────────────────────────────────────────────

function printMenu(title, options, hint = '') {
  console.log(`\n${chalk.bold.cyan(title)}`);
  if (hint) console.log(chalk.grey(`  ${hint}`));
  console.log();
  options.forEach((opt, i) => {
    const num = chalk.bold.white(`  ${String(i + 1).padStart(2)}.`);
    const lbl = chalk.white(opt.label);
    const sub = opt.band ? chalk.grey(`  ← ${opt.band}`) : '';
    console.log(`${num}  ${lbl}${sub}`);
  });
  const customNum = chalk.bold.white(`  ${String(options.length + 1).padStart(2)}.`);
  console.log(`${customNum}  ${chalk.yellow('✏  Custom (type your own value)')}`);
}

async function pickFromMenu(rl, title, options, hint = '') {
  while (true) {
    printMenu(title, options, hint);
    const raw = await ask(rl, chalk.bold('\n  → Enter number or type a custom value: '));
    const trimmed = raw.trim();

    if (!trimmed) { console.log(chalk.red('  Please enter a number or value.')); continue; }

    const num = parseInt(trimmed, 10);

    // Typed a number within list range → use predefined option
    if (!isNaN(num) && num >= 1 && num <= options.length) {
      const chosen = options[num - 1];
      console.log(chalk.green(`  ✔  ${chosen.label}`));
      return chosen.value;
    }

    // Typed the "Custom" number
    if (!isNaN(num) && num === options.length + 1) {
      const custom = await ask(rl, chalk.yellow('  → Type your custom value: '));
      if (custom.trim()) {
        console.log(chalk.green(`  ✔  ${custom.trim()}`));
        return custom.trim();
      }
      console.log(chalk.red('  Custom value cannot be empty.'));
      continue;
    }

    // Typed free text directly (not a number)
    if (isNaN(num) && trimmed.length >= 2) {
      console.log(chalk.green(`  ✔  "${trimmed}" (custom)`));
      return trimmed;
    }

    console.log(chalk.red('  Invalid input — enter a number from the list or type a custom value.'));
  }
}

// ── Prompt generator ──────────────────────────────────────────

// Industries that are manufacturing / factory / industrial verticals
const MANUFACTURING_INDUSTRIES = new Set([
  'Manufacturing',
  'Automotive Manufacturing',
  'Food & Beverage Manufacturing',
  'Pharmaceutical Manufacturing',
  'Electronics Manufacturing',
  'Textile Manufacturing',
  'Chemical Manufacturing',
  'Aerospace Manufacturing',
  'Construction Manufacturing',
  'FMCG Manufacturing',
]);

export function buildAgentPrompt({ industry, companySize, painPoint, icpDescription }) {
  const sizeHint = COMPANY_SIZES.find((s) => s.value === companySize)?.band ?? 'growing';
  const extra = icpDescription ? ` ${icpDescription}.` : '';
  const isManufacturing = MANUFACTURING_INDUSTRIES.has(industry);

  if (isManufacturing) {
    return (
      `Find ${industry} companies / factories / production units with ${companySize} employees ` +
      `(${sizeHint}) that are actively dealing with "${painPoint}". ` +
      `Focus on manufacturers showing operational buying signals such as: ` +
      `recent plant expansions, new production lines, ERP/MES upgrade announcements, ` +
      `hiring of operations/plant managers or digital transformation leads, ` +
      `or recent news related to ${painPoint}.${extra}`
    );
  }

  return (
    `Find ${industry} companies with ${companySize} employees ` +
    `(${sizeHint}) that are actively dealing with "${painPoint}". ` +
    `Focus on funded companies showing buying signals such as recent hires ` +
    `in relevant roles, tool evaluations, or recent news related to ` +
    `${painPoint}.${extra}`
  );
}

// ── Main wizard export ────────────────────────────────────────

export async function runWizard() {
  const rl = createRL();

  try {
    // Header
    console.log(chalk.bold.cyan('\n╔══════════════════════════════════════════════╗'));
    console.log(chalk.bold.cyan('║   🎯  Build Your Ideal Customer Profile        ║'));
    console.log(chalk.bold.cyan('╚══════════════════════════════════════════════╝'));
    console.log(chalk.grey('\n  Select from the options or type a custom value for each parameter.\n'));

    let params;

    // Loop so user can "Edit" before confirming
    while (true) {
      // ── Step 1: Industry ───────────────────────────────────
      const industry = await pickFromMenu(
        rl,
        '① Target Industry',
        INDUSTRIES,
        'The vertical your ideal customers operate in.'
      );

      // ── Step 2: Company Size ───────────────────────────────
      const companySize = await pickFromMenu(
        rl,
        '② Target Company Size',
        COMPANY_SIZES,
        'Headcount range — drives budget signals and decision-making speed.'
      );

      // ── Step 3: Pain Point ─────────────────────────────────
      const painPoint = await pickFromMenu(
        rl,
        '③ Primary Pain Point You Solve',
        PAIN_POINTS,
        'The core problem your product or service addresses.'
      );

      // ── Step 4: Optional ICP context ──────────────────────
      console.log(chalk.bold.cyan('\n④ Additional ICP Context') + chalk.grey('  (optional — press Enter to skip)'));
      console.log(chalk.grey('  e.g. "Series A-B companies, VP of Sales as buyer, US/EU only"'));
      const icpDescription = (await ask(rl, chalk.bold('\n  → Additional context: '))).trim() || null;

      params = { industry, companySize, painPoint, icpDescription };

      // ── Preview ────────────────────────────────────────────
      const generatedPrompt = buildAgentPrompt(params);

      console.log(chalk.bold.blue('\n  ┌─────────────────────────────────────────────────────┐'));
      console.log(chalk.bold.blue('  │  📋  Your ICP Summary                                │'));
      console.log(chalk.bold.blue('  └─────────────────────────────────────────────────────┘'));
      console.log(`\n  ${chalk.white.bold('Industry    :')} ${chalk.cyan(industry)}`);
      console.log(`  ${chalk.white.bold('Company size:')} ${chalk.cyan(companySize)} employees`);
      console.log(`  ${chalk.white.bold('Pain point  :')} ${chalk.cyan(painPoint)}`);
      if (icpDescription) {
        console.log(`  ${chalk.white.bold('Additional  :')} ${chalk.cyan(icpDescription)}`);
      }
      console.log(`\n  ${chalk.white.bold('Auto-generated prompt:')}`);
      console.log(`  ${chalk.italic.grey(generatedPrompt)}`);

      // ── Confirm ────────────────────────────────────────────
      console.log(chalk.bold.cyan('\n  ⑤ Ready to run?'));
      console.log(chalk.white('     1.  ✅  Yes — start the pipeline'));
      console.log(chalk.white('     2.  ✏   Edit — choose parameters again'));
      console.log(chalk.white('     3.  ❌  Cancel'));

      const choice = (await ask(rl, chalk.bold('\n  → Enter 1 / 2 / 3: '))).trim();

      if (choice === '1') break;
      if (choice === '3') {
        console.log(chalk.yellow('\n  Cancelled.\n'));
        rl.close();
        process.exit(0);
      }
      // choice === '2' → loop again
      console.log(chalk.grey('\n  Let\'s redo the parameters...\n'));
    }

    rl.close();
    return params;

  } catch (err) {
    rl.close();
    throw err;
  }
}
