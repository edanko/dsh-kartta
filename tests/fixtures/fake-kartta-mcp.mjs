#!/usr/bin/env node
/**
 * A minimal MCP stdio server for the slim proxy's tests.
 *
 * It speaks newline-delimited JSON-RPC on stdio and answers just enough for the
 * proxy to be exercised: `initialize`, `tools/list` with one verbose tool and
 * one terse tool, and `tools/call`, which echoes the tool name back.
 *
 * @module dsh-kartta/test-fixture
 */

import { createInterface } from 'node:readline'

/** The catalog the fixture serves: one description far longer than any budget. */
const TOOLS = [
  {
    name: 'verbose_tool',
    description:
      'Find where symbols are defined, by keywords matched against the words of their names and file paths. '
      + 'It answers ranked <hit/> records with name, qn, owner, kind, lang, loc and sig, a hit named the query '
      + 'first and generated or vendored code last. Only when no keyword matches does it answer fuzzy=true hits.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Keywords matched against the words of symbol names and of their files\' paths, e.g. "BuildConfig". '
            + 'camelCase and snake_case split into words, and whole words match.',
        },
        limit: { type: 'number', description: 'Most hits across all languages; default 20.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'terse_tool',
    description: 'Bring the index up to date.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
]

/**
 * Answer one request.
 * @param message - the parsed request.
 * @returns the response to write, or undefined for a notification.
 */
function answer(message) {
  if (message.id === undefined) return undefined
  switch (message.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id: message.id,
        result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '0' } },
      }
    case 'tools/list':
      return { jsonrpc: '2.0', id: message.id, result: { tools: TOOLS } }
    case 'tools/call':
      return { jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: message.params.name }] } }
    default:
      return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `no method ${message.method}` } }
  }
}

const requests = createInterface({ input: process.stdin, crlfDelay: Infinity })
requests.on('line', (line) => {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  if (Array.isArray(message)) {
    const answered = message.map(answer).filter(entry => entry !== undefined)
    if (answered.length > 0) process.stdout.write(`${JSON.stringify(answered)}\n`)
    return
  }
  const response = answer(message)
  if (response !== undefined) process.stdout.write(`${JSON.stringify(response)}\n`)
})
