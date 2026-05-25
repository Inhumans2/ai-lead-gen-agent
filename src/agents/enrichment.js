/**
 * ENRICHMENT AGENT
 *
 * Input  : one company stub { name, website, linkedin_url, description }
 * Output : enriched object with size, location, tech stack, news, funding,
 *          key contacts, etc.
 *
 * The agent may fire several web_search calls before calling
 * `save_company_details` with the final enriched object.
 */
import { runAgentLoop } from './agentLoop.js';
import { WEB_SEARCH_TOOL } from '../tools/webSearch.js';

// ── Exit tool ─────────────────────────────────────────────────
const SAVE_TOOL = {
  name: 'save_company_details',
  description:
    'Save fully enriched company data. Call this once you have gathered ' +
    'all available information about the company.',
  input_schema: {
    type: 'object',
    required: ['name'],
    properties: {
      name:             { type: 'string' },
      website:          { type: 'string' },
      linkedin_url:     { type: 'string' },
      description:      { type: 'string' },
      company_size:     { type: 'string', description: 'E.g. "51-200 employees"' },
      employee_count:   { type: 'integer' },
      location:         { type: 'string', description: 'City, State / Country' },
      tech_stack: {
        type: 'array',
        items: { type: 'string' },
        description: 'Known technologies, frameworks, integrations.',
      },
      recent_news: {
        type: 'array',
        description: 'Last 2-3 notable events (funding, launches, hires).',
        items: {
          type: 'object',
          properties: {
            title:   { type: 'string' },
            summary: { type: 'string' },
            date:    { type: 'string' },
          },
        },
      },
      funding_status:   { type: 'string', description: 'E.g. "Series B, $18M"' },
      key_contacts: {
        type: 'array',
        description: 'Decision-makers (CEO, CTO, VP Sales, Head of CS, etc.).',
        items: {
          type: 'object',
          properties: {
            name:    { type: 'string' },
            title:   { type: 'string' },
            linkedin: { type: 'string' },
            email:    { type: 'string', description: 'Professional email. If not found, guess firstname@companydomain.com' },
            phone:    { type: 'string', description: 'Phone number if publicly listed.' },
          },
        },
      },
      revenue_estimate: { type: 'string', description: 'E.g. "$5M–$10M ARR"' },
      founded_year:     { type: 'integer' },
      industry:         { type: 'string' },
    },
  },
};

const SYSTEM = `You are a B2B sales intelligence analyst. For a given company, gather as much
relevant commercial intelligence as possible using web searches, then save it.

Research checklist
──────────────────
□ Exact employee count / size band
□ HQ location
□ Technology stack (products, integrations, cloud provider)
□ Recent news: funding rounds, product launches, executive hires, partnerships
□ Funding stage & total raised
□ Key decision-makers: CEO, CTO, VP Sales, Head of Customer Success, VP Engineering
□ Revenue estimate (if public or reported)
□ Founded year
□ Industry vertical

Use 2–4 targeted searches. When you have gathered sufficient data, call save_company_details.

CRITICAL — For every key contact you MUST provide:
• Full name and exact job title
• Email: check company website Contact/Team page and LinkedIn.
  If not found, GUESS using the company domain e.g. john.smith@company.com
• Phone: check the company Contact page
• LinkedIn profile URL
Provide at least 2–3 contacts per company.`;

// ── Agent entry-point ─────────────────────────────────────────
export async function runEnrichmentAgent(client, company, cbs = {}) {
  const userMsg = `Enrich this company with detailed commercial intelligence:

Name       : ${company.name}
Website    : ${company.website ?? 'unknown'}
LinkedIn   : ${company.linkedin_url ?? 'unknown'}
Description: ${company.description ?? ''}

Search for employee count, location, tech stack, recent funding, key executives,
and any recent news.

For EVERY key contact provide:
  - Full name + exact job title
  - Email (from website/LinkedIn, or GUESS: firstname@companydomain.com)
  - Phone (from website Contact page)
  - LinkedIn URL

Then call save_company_details.`;

  return runAgentLoop(client, {
    system: SYSTEM,
    tools: [WEB_SEARCH_TOOL, SAVE_TOOL],
    messages: [{ role: 'user', content: userMsg }],
    exitOnTool: 'save_company_details',
    ...cbs,
  });
}
