/**
 * OUTREACH AGENT
 *
 * Input  : qualified lead (company + scores + ICP)
 * Output : {
 *   subject_line, email_body,
 *   follow_up_1, follow_up_2, follow_up_3,   ← {subject, body, send_after_days}
 *   personalization_notes
 * }
 *
 * Generates a hyper-personalised cold email + 3-touch follow-up
 * sequence anchored in the company's specific context.
 */
import { runAgentLoop } from './agentLoop.js';

// ── Exit tool ─────────────────────────────────────────────────
const SAVE_TOOL = {
  name: 'save_outreach',
  description:
    'Save the complete outreach package for this lead. ' +
    'Call this once all emails have been written.',
  input_schema: {
    type: 'object',
    required: ['subject_line', 'email_body'],
    properties: {
      subject_line: {
        type: 'string',
        description: 'Compelling subject line for the initial cold email (max 60 chars).',
      },
      email_body: {
        type: 'string',
        description:
          'Initial cold email body. Must reference a specific company detail. ' +
          'Structure: personalised opener → pain → value prop → single CTA. Max 150 words.',
      },
      follow_up_1: {
        type: 'object',
        description: 'First follow-up (send ~3 days after initial).',
        properties: {
          subject:          { type: 'string' },
          body:             { type: 'string', description: 'Short, adds new angle. Max 80 words.' },
          send_after_days:  { type: 'integer', default: 3 },
        },
      },
      follow_up_2: {
        type: 'object',
        description: 'Second follow-up (send ~7 days after initial).',
        properties: {
          subject:          { type: 'string' },
          body:             { type: 'string', description: 'Social proof or case-study angle. Max 80 words.' },
          send_after_days:  { type: 'integer', default: 7 },
        },
      },
      follow_up_3: {
        type: 'object',
        description: 'Break-up email (send ~14 days after initial).',
        properties: {
          subject:          { type: 'string' },
          body:             { type: 'string', description: 'Polite close. Leave door open. Max 60 words.' },
          send_after_days:  { type: 'integer', default: 14 },
        },
      },
      personalization_notes: {
        type: 'string',
        description:
          'Internal notes: what company-specific details were used and why they matter.',
      },
    },
  },
};

const SYSTEM = `You are an elite B2B cold-email copywriter. You write personalised outreach that
gets replies because every line shows you did your homework.

Rules
─────
• Reference at least ONE specific detail from the company's recent news, tech stack,
  or growth stage in the opening line.
• Focus on the buyer's pain, not your product's features.
• Every email has ONE clear call-to-action (15-minute call / quick reply / specific question).
• Keep initial email ≤ 150 words. Follow-ups ≤ 80 words. Break-up ≤ 60 words.
• Tone: professional, direct, human. No marketing buzzwords.
• Subject lines: curiosity-driven, personalised, ≤ 60 chars.
• Never use "I hope this email finds you well" or similar filler phrases.

Manufacturing / Industrial companies — additional rules
───────────────────────────────────────────────────────
• Address the right buyer: Operations Director, Plant Manager, VP Manufacturing,
  Head of Digital Transformation, or Chief Operations Officer — NOT a software CTO.
• Use operational language: downtime, OEE, throughput, yield, shift productivity,
  quality escapes, line changeover — not "scalability" or "developer experience".
• Lead with a production metric or operational cost angle (e.g. "unplanned downtime
  costs mid-size plants $250K/year on average").
• CTA should reference a plant walkthrough, a 20-minute ops call, or a free OEE
  assessment — not a generic "product demo".
• Avoid SaaS jargon: no "onboarding", "freemium", "sprint", "agile", "API-first".

After writing all four emails (initial + 3 follow-ups), call save_outreach.`;

// ── Agent entry-point ─────────────────────────────────────────
export async function runOutreachAgent(client, { company, lead, icp }, cbs = {}) {
  const contacts = (company.key_contacts ?? []).slice(0, 3);
  const news     = (company.recent_news   ?? []).slice(0, 2);

  const userMsg = `Write a personalised cold email + 3-touch follow-up sequence for this lead.

── Lead context ──────────────────────────────────
Company      : ${company.name}
Website      : ${company.website ?? 'n/a'}
Size         : ${company.company_size ?? '?'} (${company.employee_count ?? '?'} emp.)
Location     : ${company.location ?? 'unknown'}
Funding      : ${company.funding_status ?? 'unknown'}
Tech stack   : ${JSON.stringify(company.tech_stack ?? [])}
Recent news  : ${JSON.stringify(news)}
Key contacts : ${JSON.stringify(contacts)}

── Qualification summary ─────────────────────────
Score    : ${lead.overall_score}/100 (${lead.category})
Pain pts : ${JSON.stringify(lead.key_pain_points ?? [])}
Signals  : ${JSON.stringify(lead.buying_signals ?? [])}
Reasoning: ${lead.reasoning ?? ''}

── Our product context ───────────────────────────
We solve: ${icp.painPoint ?? 'growth challenges'} for ${icp.industry} companies.
Target  : ${icp.companySize ?? 'mid-market'} employee companies.
${icp.icpDescription ? `Value prop context: ${icp.icpDescription}` : ''}

Write highly personalised emails. Reference specific details. Then call save_outreach.`;

  return runAgentLoop(client, {
    system: SYSTEM,
    tools: [SAVE_TOOL],
    messages: [{ role: 'user', content: userMsg }],
    exitOnTool: 'save_outreach',
    ...cbs,
  });
}
