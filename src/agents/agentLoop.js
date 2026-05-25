/**
 * Generic agentic loop.
 *
 * Keeps calling the Anthropic API until:
 *   • stop_reason === 'end_turn', OR
 *   • a tool named `exitOnTool` is called (its input becomes the return value)
 *
 * All intermediate `web_search` calls are executed automatically.
 */
import Anthropic from '@anthropic-ai/sdk';
import { executeWebSearch } from '../tools/webSearch.js';
import { MODEL, MAX_TOKENS, MAX_AGENT_ITERATIONS } from '../config.js';

// ── Main loop ─────────────────────────────────────────────────
/**
 * @param {Anthropic} client
 * @param {{
 *   system: string,
 *   tools: object[],
 *   messages: object[],
 *   exitOnTool?: string,
 *   onText?: (text: string) => void,
 *   onToolCall?: (name: string, input: object) => void,
 *   onToolResult?: (name: string, result: object) => void,
 * }} opts
 * @returns {Promise<{ result: object|null, finalText: string }>}
 */
export async function runAgentLoop(client, opts) {
  const {
    system,
    tools,
    messages,
    exitOnTool = null,
    onText = () => {},
    onToolCall = () => {},
    onToolResult = () => {},
  } = opts;

  const history = [...messages];
  let exitResult = null;
  let finalText = '';
  let iterations = 0;

  while (iterations < MAX_AGENT_ITERATIONS) {
    iterations++;

    // ── LLM call (streaming for text, sync for tools) ─────────
    let response;
    try {
      response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system,
        tools,
        messages: history,
      });
    } catch (err) {
      throw new Error(`Anthropic API error: ${err.message}`);
    }

    // ── Collect text blocks ───────────────────────────────────
    for (const block of response.content) {
      if (block.type === 'text' && block.text) {
        finalText += block.text;
        onText(block.text);
      }
    }

    // ── Record assistant turn ─────────────────────────────────
    history.push({ role: 'assistant', content: response.content });

    // ── Terminal conditions ───────────────────────────────────
    if (response.stop_reason === 'end_turn') break;

    if (response.stop_reason === 'tool_use') {
      const toolUses = response.content.filter((b) => b.type === 'tool_use');
      const toolResults = [];

      for (const tu of toolUses) {
        onToolCall(tu.name, tu.input);

        let result;
        try {
          if (tu.name === exitOnTool) {
            // Capture the structured output and keep looping for one
            // more turn so the agent can acknowledge, then we break.
            exitResult = tu.input;
            result = { success: true };
          } else {
            result = await _executeTool(tu.name, tu.input);
          }
        } catch (err) {
          result = { error: err.message };
        }

        onToolResult(tu.name, result);

        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(result),
        });
      }

      history.push({ role: 'user', content: toolResults });

      // Stop after the exit tool has been called
      if (exitResult !== null) break;
    }
  }

  return { result: exitResult, finalText };
}

// ── Tool dispatcher ───────────────────────────────────────────
async function _executeTool(name, input) {
  if (name === 'web_search') {
    return executeWebSearch(input.query, input.num_results);
  }
  throw new Error(`Unknown tool: ${name}`);
}
