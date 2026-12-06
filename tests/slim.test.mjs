import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import test from 'node:test'

import {
  DEFAULT_DESCRIPTION_LIMIT,
  DEFAULT_PARAMETER_LIMIT,
  compactText,
  compactTool,
  compactToolsList,
  firstSentence,
  fit,
} from '../lib/slim.js'

const FIXTURE = fileURLToPath(new URL('./fixtures/fake-kartta-mcp.mjs', import.meta.url))
const PROXY = fileURLToPath(new URL('../bin/slim.mjs', import.meta.url))

/**
 * Build the shape `compactTool` accepts from real server output.
 * @param overrides - fields to replace on the sample tool.
 * @returns a tool definition.
 */
function tool(overrides = {}) {
  return {
    name: 'find_symbols',
    description:
      'Find where symbols are defined by keyword. It answers ranked <hit/> records with name, qn, owner, kind, '
      + 'lang, loc and sig, a hit named the query first and generated or vendored code last. A hitless answer '
      + 'names the query words no definition holds: missing coverage, not absence.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'Absolute path of the repository root. Passed to every later call.' },
        languages: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Graphs to search, by the language names index_stats reports; an unknown name is an error listing '
            + 'the names taken.',
        },
        limit: { type: 'number', description: 'Most hits across all searched languages; default 20.' },
      },
      required: ['root', 'query'],
      additionalProperties: false,
    },
    ...overrides,
  }
}

/**
 * Recursively drop every `description` string, keeping all structure.
 * @param value - any JSON value.
 * @returns the value without descriptions.
 */
function withoutDescriptions(value) {
  if (Array.isArray(value)) return value.map(withoutDescriptions)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'description')
      .map(([key, entry]) => [key, withoutDescriptions(entry)]),
  )
}

test('keeps the first sentence and drops the output-shape prose', () => {
  assert.equal(
    firstSentence('Find where symbols are defined. It answers ranked <hit/> records.'),
    'Find where symbols are defined.',
  )
})

test('does not break a sentence on an abbreviation or a numbered phrase', () => {
  assert.equal(
    firstSentence('Pick only among the symbols that start on this 1-based line, e.g. a <candidate/> loc line; more.'),
    'Pick only among the symbols that start on this 1-based line, e.g. a <candidate/> loc line; more.',
  )
  assert.equal(firstSentence('A query, i.e. a keyword list. Next sentence.'), 'A query, i.e. a keyword list.')
})

test('leaves text without a terminator and non-strings alone', () => {
  assert.equal(firstSentence('no terminator here'), 'no terminator here')
  assert.equal(firstSentence(''), '')
  assert.equal(firstSentence(undefined), '')
})

test('fits text to a budget without splitting a word', () => {
  assert.equal(fit('short', 20), 'short')
  const fitted = fit('alpha beta gamma delta', 16)
  assert.equal(fitted, 'alpha beta…')
  assert.ok(fitted.endsWith('…'))
})

test('leaves a negative or missing budget unlimited', () => {
  const text = 'alpha beta gamma delta'
  assert.equal(fit(text, 0), text)
  assert.equal(fit(text, undefined), text)
})

test('compacts one description to its first sentence', () => {
  assert.equal(
    compactText('Do the thing. Then explain the whole result shape in detail.', DEFAULT_DESCRIPTION_LIMIT),
    'Do the thing.',
  )
})

test('never changes tool names, schemas or any field but description', () => {
  const original = tool()
  const compacted = compactTool(original)
  assert.deepEqual(withoutDescriptions(compacted), withoutDescriptions(original))
  assert.equal(compacted.name, original.name)
  assert.deepEqual(compacted.inputSchema.required, original.inputSchema.required)
  assert.equal(compacted.inputSchema.properties.limit.type, 'number')
  assert.equal(compacted.inputSchema.additionalProperties, false)
})

test('shortens the top-level and every parameter description', () => {
  const original = tool()
  const compacted = compactTool(original)
  assert.ok(compacted.description.length < original.description.length)
  assert.equal(compacted.description, firstSentence(original.description))
  assert.equal(
    compacted.inputSchema.properties.languages.description,
    firstSentence(original.inputSchema.properties.languages.description),
  )
})

test('keeps a description that already fits exactly as it is', () => {
  const compacted = compactTool(tool({ description: 'Brief.', inputSchema: { type: 'object' } }))
  assert.equal(compacted.description, 'Brief.')
})

test('passes through a value that is not a tool definition', () => {
  assert.equal(compactTool(null), null)
  assert.deepEqual(compactTool({ inputSchema: {} }), { inputSchema: {} })
})

test('compacts a tools/list answer and leaves other messages alone', () => {
  const list = { jsonrpc: '2.0', id: 7, result: { tools: [tool(), tool({ name: 'grep' })] } }
  const compacted = compactToolsList(list)
  assert.equal(compacted.result.tools.length, 2)
  assert.equal(compacted.result.tools[1].name, 'grep')

  const call = { jsonrpc: '2.0', id: 8, result: { content: [{ type: 'text', text: 'hi' }] } }
  assert.equal(compactToolsList(call), call)

  const error = { jsonrpc: '2.0', id: 9, error: { code: -1, message: 'nope' } }
  assert.equal(compactToolsList(error), error)
})

test('compacts a batch and is idempotent', () => {
  const list = { jsonrpc: '2.0', id: 1, result: { tools: [tool()] } }
  const batch = compactToolsList([list, list])
  assert.equal(batch.length, 2)
  assert.deepEqual(compactToolsList(batch), batch)
  assert.deepEqual(compactToolsList(compactToolsList(list)), compactToolsList(list))
})

test('honours a configured budget', () => {
  const compacted = compactTool(tool(), { descriptionLimit: 10, parameterLimit: 10 })
  assert.ok(compacted.description.length <= 11)
  assert.ok(compacted.inputSchema.properties.languages.description.length <= 11)
  assert.equal(DEFAULT_PARAMETER_LIMIT > 0, true)
})

/**
 * Start the proxy in front of the fixture server.
 * @param env - extra environment for the proxy process.
 * @returns the child process and the messages it wrote.
 */
async function startProxy(env = {}) {
  const child = spawn(process.execPath, [PROXY], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      KARTTA_MCP_COMMAND: process.execPath,
      KARTTA_MCP_ARGS: JSON.stringify([FIXTURE]),
      ...env,
    },
  })
  const messages = []
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity })
  reader.on('line', line => messages.push(JSON.parse(line)))
  child.stderr.resume()
  return { child, messages }
}

/**
 * Wait until a parsed message with the given id arrived, including inside a batch.
 * @param messages - the messages collected so far.
 * @param id - the response id to wait for.
 * @returns the matching message.
 */
async function response(messages, id) {
  const find = () => messages
    .flatMap(message => Array.isArray(message) ? message : [message])
    .find(message => message.id === id)
  for (let attempt = 0; attempt < 200; attempt++) {
    const found = find()
    if (found !== undefined) return found
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error(`no response with id ${id}`)
}

test('proxies a real MCP exchange and compacts the tools/list answer', async () => {
  const { child, messages } = await startProxy()
  try {
    child.stdin.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
    })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`)

    const initialized = await response(messages, 1)
    assert.equal(initialized.result.serverInfo.name, 'fixture')

    const listed = await response(messages, 2)
    const verbose = listed.result.tools.find(entry => entry.name === 'verbose_tool')
    assert.equal(verbose.description, firstSentence(verbose.description))
    assert.ok(listed.result.tools.some(entry => entry.name === 'terse_tool'))
    assert.equal(verbose.inputSchema.properties.query.type, 'string')
    assert.deepEqual(verbose.inputSchema.required, ['query'])

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'verbose_tool', arguments: {} } })}\n`)
    const called = await response(messages, 3)
    assert.equal(called.result.content[0].text, 'verbose_tool')

    // A batch answer is compacted per entry, and an error is forwarded untouched.
    child.stdin.write(`${JSON.stringify([
      { jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} },
      { jsonrpc: '2.0', id: 5, method: 'no/such/method' },
    ])}\n`)
    const batched = await response(messages, 4)
    const verboseInBatch = batched.result.tools.find(entry => entry.name === 'verbose_tool')
    assert.equal(
      verboseInBatch.description,
      'Find where symbols are defined, by keywords matched against the words of their names and file paths.',
    )
    assert.ok(!verboseInBatch.description.includes('fuzzy=true'))
    const failed = messages.find(message => Array.isArray(message) && message.some(entry => entry.id === 5))
    assert.equal(failed.find(entry => entry.id === 5).error.code, -32601)
  } finally {
    child.kill()
    await once(child, 'close').catch(() => {})
  }
})

test('forwards the server descriptions untouched when KARTTA_SLIM=off', async () => {
  const { child, messages } = await startProxy({ KARTTA_SLIM: 'off' })
  try {
    child.stdin.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
    })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`)

    const listed = await response(messages, 2)
    const verbose = listed.result.tools.find(entry => entry.name === 'verbose_tool')
    assert.match(verbose.description, /fuzzy=true hits\.$/)
  } finally {
    child.kill()
    await once(child, 'close').catch(() => {})
  }
})

test('honours a description budget taken from the environment', async () => {
  const { child, messages } = await startProxy({ KARTTA_SLIM_DESCRIPTION_LIMIT: '60' })
  try {
    child.stdin.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
    })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`)

    const listed = await response(messages, 2)
    const verbose = listed.result.tools.find(entry => entry.name === 'verbose_tool')
    assert.ok(verbose.description.length <= 61, verbose.description)
    assert.ok(verbose.description.endsWith('…'), verbose.description)
  } finally {
    child.kill()
    await once(child, 'close').catch(() => {})
  }
})

test('never rewrites a description key inside default or enum data', () => {
  const original = {
    name: 'configure',
    description: 'Write the config. Then explain the whole shape.',
    inputSchema: {
      type: 'object',
      properties: {
        config: {
          type: 'object',
          description: 'Config to write. Then explain the whole shape.',
          default: { description: 'a literal data value' },
          enum: [{ description: 'another literal value' }],
        },
      },
    },
  }
  const compacted = compactTool(original)
  assert.equal(compacted.inputSchema.properties.config.description, 'Config to write.')
  assert.equal(compacted.inputSchema.properties.config.default.description, 'a literal data value')
  assert.equal(compacted.inputSchema.properties.config.enum[0].description, 'another literal value')
})
