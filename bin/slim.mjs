#!/usr/bin/env node
/**
 * The kartta MCP server, with its tool descriptions compacted on the way to the
 * model.
 *
 * This is a transparent stdio proxy: it starts the real server
 * (`KARTTA_MCP_COMMAND`, default `kartta-mcp`) and forwards every JSON-RPC
 * message in both directions unchanged, except that the answer to a
 * `tools/list` request has each tool description shortened by
 * {@link module:dsh-kartta/slim}. Tool names, schemas and results are untouched,
 * so every kartta call behaves exactly as it does without this proxy.
 *
 * Point `dsh-kartta-mcp` at it with the `node` executable and this file's path;
 * `cordis.patch.yml` does that relative to the installed bundle.
 *
 * @module dsh-kartta/slim-mcp
 */

import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import process from 'node:process'

import { compactToolsList, DEFAULT_DESCRIPTION_LIMIT, DEFAULT_PARAMETER_LIMIT } from '../lib/slim.js'

/** The real server to proxy. */
const COMMAND = process.env.KARTTA_MCP_COMMAND?.trim() || 'kartta-mcp'

/** `KARTTA_SLIM=off` forwards the server's own descriptions untouched. */
const ENABLED = process.env.KARTTA_SLIM?.trim().toLowerCase() !== 'off'

/**
 * Read one positive integer budget from the environment.
 * @param value - the raw environment value.
 * @param fallback - the default budget.
 * @returns the budget to use.
 */
function parseBudget(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/** Description budgets, overridable per profile through the environment. */
const OPTIONS = {
  descriptionLimit: parseBudget(process.env.KARTTA_SLIM_DESCRIPTION_LIMIT, DEFAULT_DESCRIPTION_LIMIT),
  parameterLimit: parseBudget(process.env.KARTTA_SLIM_PARAMETER_LIMIT, DEFAULT_PARAMETER_LIMIT),
}

/**
 * Read repeated server arguments from `KARTTA_MCP_ARGS`.
 *
 * A JSON array is taken as it is; anything else is split on whitespace.
 * @param value - the raw environment value.
 * @returns the argument list.
 */
function parseArgs(value) {
  const text = value?.trim()
  if (text === undefined || text === '') return []
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed)) return parsed.map(entry => String(entry))
    } catch {
      // A malformed array is a plain argument string, not a reason to fail.
    }
  }
  return text.split(/\s+/).filter(entry => entry !== '')
}

const child = spawn(COMMAND, parseArgs(process.env.KARTTA_MCP_ARGS), {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: process.env,
})

/** Ids of `tools/list` requests whose answer is still to be compacted. */
const pending = new Set()

/**
 * Record a client request whose answer needs compacting.
 * @param line - one raw request line, which may be a JSON-RPC batch.
 */
function observeRequest(line) {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  for (const entry of Array.isArray(message) ? message : [message]) {
    if (entry?.method === 'tools/list' && entry.id !== undefined && entry.id !== null) {
      pending.add(JSON.stringify(entry.id))
    }
  }
}

/**
 * Compact one server message when it answers a `tools/list` request.
 * @param line - one raw answer line, which may be a JSON-RPC batch.
 * @returns the line to forward.
 */
function compactAnswer(line) {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return line
  }
  if (Array.isArray(message)) {
    let changed = false
    const compacted = message.map((entry) => {
      const next = compactAnswerEntry(entry)
      if (next !== entry) changed = true
      return next
    })
    return changed ? JSON.stringify(compacted) : line
  }
  const compacted = compactAnswerEntry(message)
  return compacted === message ? line : JSON.stringify(compacted)
}

/**
 * Compact one answer object when its id is a pending `tools/list` request.
 * @param message - one parsed JSON-RPC message.
 * @returns the message to forward; the input itself when it is not compacted.
 */
function compactAnswerEntry(message) {
  if (!ENABLED) return message
  if (message?.id === undefined || message.id === null) return message
  if (!pending.delete(JSON.stringify(message.id))) return message
  return compactToolsList(message, OPTIONS)
}

const requests = createInterface({ input: process.stdin, crlfDelay: Infinity })
requests.on('line', (line) => {
  observeRequest(line)
  if (!child.stdin.write(`${line}\n`)) requests.pause()
})
child.stdin.on('drain', () => requests.resume())
child.stdin.on('error', () => {})

const answers = createInterface({ input: child.stdout, crlfDelay: Infinity })
answers.on('line', (line) => {
  if (!process.stdout.write(`${compactAnswer(line)}\n`)) answers.pause()
})
process.stdout.on('drain', () => answers.resume())

// A closed client ends the server, and a server exit ends the proxy with the
// same status so the MCP client reports the real cause.
process.stdin.on('end', () => child.stdin.end())
process.stdin.on('error', () => child.stdin.end())

child.on('error', (error) => {
  process.stderr.write(`dsh-kartta: cannot start ${COMMAND}: ${error.message}\n`)
  process.exit(1)
})

// Let a signal from the MCP client reach the real server, so kartta shuts down
// its watchers and cache cleanly instead of being orphaned.
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => child.kill(signal))
}

child.on('close', (code, signal) => {
  // Closing both readers lets stdout drain before the process exits, so the
  // last message is never truncated by process.exit().
  requests.close()
  answers.close()
  process.stdin.destroy()
  if (signal !== null) {
    process.kill(process.pid, signal)
    return
  }
  process.exitCode = code ?? 1
})
