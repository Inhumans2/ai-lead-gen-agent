/**
 * DISCOVERY AGENT
 *
 * Input  : { industry, companySize, painPoint, icpDescription }
 * Output : { companies: [{name, website, linkedin_url, description}] }
 *
 * Strategy
 * ────────
 * Claude is given the target ICP and allowed to call web_search
 * multiple times to build a diverse list of companies. When satisfied
 * (or after enough searches) it calls `save_discovered_companies` with
 * the final structured list — that tool call is our exit signal.
 */
import { runAgentLoop } from './agentLoop.js';
import { WEB_SEARCH_TOOL } from '../tools/webSearch.js';
import { DISCOVERY_TARGET } from '../config.js';

// ── Exit tool (structured output) ────────────────────────────
const SAVE_TOOL = {
  name: 'save_discovered_companies',
  description:
    'Finalize and save the list of discovered companies. ' +
    'Call this once you have found enough companies matching the ICP.',
  input_schema: {
    type: 'object',
    required: ['companies'],
    properties: {
      companies: {
        type: 'array',
        description: `List of ${DISCOVERY_TARGET}+ discovered companies.`,
        items: {
          type: 'object',
          required: ['name', 'website'],
          properties: {
            name: { type: 'string' },
            website: { type: 'string' },
            linkedin_url: { type: 'string' },
            description: { type: 'string', description: 'One-sentence description.' },
          },
        },
      },
      search_summary: {
        type: 'string',
        description: 'Brief description of the searches you performed.',
      },
    },
  },
};

const SYSTEM = `You are an expert B2B sales researcher specialising in outbound lead generation.
Your job: find ${DISCOVERY_TARGET}–12 real companies that closely match a given Ideal Customer Profile (ICP).

Guidelines
──────────
• Run 3–5 distinct web_search queries to find different companies (vary keywords).
• Prefer companies that are actively growing, have raised funding, or show buying signals.
• Avoid companies that are direct competitors to a typical B2B SaaS vendor.
• For each company capture: exact name, website URL, LinkedIn company page URL, 1-sentence description.
• Once you have ${DISCOVERY_TARGET}+ good matches, call save_discovered_companies with the full list.

Manufacturing / Factory / Industrial verticals — additional guidelines
──────────────────────────────────────────────────────────────────────
• Search for production units, factories, plants, OEMs, tier-1/tier-2 suppliers, and industrial groups.
• Look for companies announcing plant expansions, new production lines, ERP/MES upgrades,
  Industry 4.0 / digital transformation initiatives, or recent capital expenditure news.
• Target operations directors, plant managers, VP of Manufacturing, Chief Operations Officers,
  or Head of Digital Transformation as key contacts.
• Include both large enterprises and mid-market manufacturers (50–5000 employees).
• Use industry-specific terms in searches: OEE, MES, SCADA, PLM, lean manufacturing,
  Six Sigma, predictive maintenance, supply chain, quality management, factory automation.`;

// ── Agent entry-point ─────────────────────────────────────────
/**
 * @param {import('@anthropic-ai/sdk').default} client
 * @param {{ industry, companySize, painPoint, icpDescription }} icp
 * @param {object} cbs          - callbacks (onText, onToolCall, onToolResult)
 * @param {Array<{name:string, website:string}>} excludeCompanies
 *   - companies already seen in previous runs for the same ICP;
 *     the agent is instructed to skip all of them.
 */
export async function runDiscoveryAgent(
  client,
  { industry, companySize, painPoint, icpDescription },
  cbs = {},
  excludeCompanies = [],
) {
  // Build exclusion block shown to the agent
  const exclusionBlock = excludeCompanies.length > 0
    ? `
⛔ IMPORTANT — DO NOT return any of these companies.
They were already found in a previous run and must be excluded.
Find completely different, new companies instead:
${excludeCompanies.map((c) => `  • ${c.name}${c.website ? ` (${c.website})` : ''}`).join('\n')}
`
    : '';

  const userMsg = `Find companies matching this ICP:

Industry      : ${industry}
Company size  : ${companySize ?? 'any'} employees
Key pain point: ${painPoint ?? 'growth / efficiency'}
${icpDescription ? `Additional ICP notes: ${icpDescription}` : ''}
${exclusionBlock}
Search for real, active companies. Use multiple search queries to surface diverse results.
Return a minimum of ${DISCOVERY_TARGET} companies — all must be different from any excluded above.`;

  return runAgentLoop(client, {
    system: SYSTEM,
    tools: [WEB_SEARCH_TOOL, SAVE_TOOL],
    messages: [{ role: 'user', content: userMsg }],
    exitOnTool: 'save_discovered_companies',
    ...cbs,
  });
}
