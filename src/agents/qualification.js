/**
 * QUALIFICATION AGENT
 *
 * Input  : enriched company data + ICP parameters
 * Output : {
 *   overall_score, category (Hot/Warm/Cold),
 *   size_fit_score, budget_signal_score,
 *   buying_intent_score, tech_compatibility_score,
 *   reasoning, key_pain_points, buying_signals
 * }
 *
 * No web search needed — qualification is a reasoning task over
 * the data already collected during enrichment.
 */
import { runAgentLoop } from './agentLoop.js';

// ── Exit tool ─────────────────────────────────────────────────
const QUALIFY_TOOL = {
  name: 'qualify_lead',
  description:
    'Record the qualification result for this lead. ' +
    'Call this after you have analysed all available company data.',
  input_schema: {
    type: 'object',
    required: ['overall_score', 'category', 'reasoning'],
    properties: {
      overall_score: {
        type: 'integer',
        description: 'Composite score 0–100 (weighted average of sub-scores).',
      },
      category: {
        type: 'string',
        enum: ['Hot', 'Warm', 'Cold'],
        description: 'Hot ≥ 70 | Warm 45–69 | Cold < 45',
      },
      size_fit_score: {
        type: 'integer',
        description: '0–100. How well does company size match the ICP?',
      },
      budget_signal_score: {
        type: 'integer',
        description:
          '0–100. Signals of budget availability: funding stage, revenue, spend pattern.',
      },
      buying_intent_score: {
        type: 'integer',
        description:
          '0–100. Signals the company is actively looking to buy: recent hires, job postings, tool reviews, news.',
      },
      tech_compatibility_score: {
        type: 'integer',
        description:
          '0–100. How compatible is their known tech stack with our solution?',
      },
      reasoning: {
        type: 'string',
        description: '2-3 sentence explanation of the overall score.',
      },
      key_pain_points: {
        type: 'array',
        items: { type: 'string' },
        description: 'Top 2-4 pain points this company likely experiences.',
      },
      buying_signals: {
        type: 'array',
        items: { type: 'string' },
        description: 'Specific evidence of buying intent or budget readiness.',
      },
      pitch_strategy: {
        type: 'string',
        description:
          '2-3 sentence pitch strategy for THIS company: what angle to lead with, ' +
          'which pain point to highlight, and what CTA to use to convert them into a paying client.',
      },
    },
  },
};

const SYSTEM = `You are a B2B sales qualification expert. Given enriched company data and an
Ideal Customer Profile (ICP), you score leads on four dimensions (each 0–100):

1. Size Fit           — does headcount / production scale match the target range?
2. Budget Signals     — funding stage, revenue, recent capex / tooling spend, plant expansions
3. Buying Intent      — recent hires in relevant roles, job postings, industry event presence,
                        digital transformation news, ERP/MES upgrade announcements
4. Tech Compatibility — known stack / systems alignment with a solution that addresses the pain point

Overall score = 0.25×size + 0.25×budget + 0.30×intent + 0.20×tech  (weighted)
Category: Hot ≥ 70 | Warm 45–69 | Cold < 45

Manufacturing / Industrial verticals — scoring notes
─────────────────────────────────────────────────────
• Budget Signals: plant expansion, new production line capex, or ERP/MES modernization news
  are strong budget indicators even without venture funding.
• Buying Intent: hiring of operations directors, plant managers, digital transformation leads,
  or Industry 4.0 initiative announcements are strong intent signals.
• Tech Compatibility: use of legacy SCADA/MES, manual quality checks, or Excel-based production
  planning are positive compatibility signals (they need modernization).
• Do NOT penalise manufacturers for lacking SaaS tech stack — that is expected.

Be precise and evidence-based. Reference specific data points in your reasoning.
After scoring, call qualify_lead.`;

// ── Agent entry-point ─────────────────────────────────────────
export async function runQualificationAgent(client, { company, icp }, cbs = {}) {
  const userMsg = `Qualify this company against our ICP.

── ICP ──────────────────────────────────────────
Industry     : ${icp.industry}
Target size  : ${icp.companySize ?? 'any'} employees
Pain point   : ${icp.painPoint ?? 'not specified'}
${icp.icpDescription ? `Additional : ${icp.icpDescription}` : ''}

── Company data ──────────────────────────────────
Name         : ${company.name}
Website      : ${company.website ?? 'n/a'}
Description  : ${company.description ?? 'n/a'}
Size         : ${company.company_size ?? 'unknown'} (${company.employee_count ?? '?'} emp.)
Location     : ${company.location ?? 'unknown'}
Funding      : ${company.funding_status ?? 'unknown'}
Revenue est. : ${company.revenue_estimate ?? 'unknown'}
Tech stack   : ${JSON.stringify(company.tech_stack ?? [])}
Recent news  : ${JSON.stringify(company.recent_news ?? [])}
Key contacts : ${JSON.stringify(company.key_contacts ?? [])}

Score and categorise this lead, then call qualify_lead.`;

  return runAgentLoop(client, {
    system: SYSTEM,
    tools: [QUALIFY_TOOL],
    messages: [{ role: 'user', content: userMsg }],
    exitOnTool: 'qualify_lead',
    ...cbs,
  });
}
