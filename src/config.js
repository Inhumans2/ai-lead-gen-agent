// ─────────────────────────────────────────────────────────────
//  Central configuration
// ─────────────────────────────────────────────────────────────
export const MODEL = 'claude-sonnet-4-6';   // latest Sonnet 4.x
export const MAX_TOKENS = 4096;

// How many companies the discovery agent should find
export const DISCOVERY_TARGET = 8;

// Only generate outreach for Hot and Warm leads (score >= threshold)
export const OUTREACH_MIN_SCORE = 45;

// Agentic loop safety: max LLM calls per agent before we give up
export const MAX_AGENT_ITERATIONS = 20;
