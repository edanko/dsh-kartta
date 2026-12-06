/**
 * Compact kartta tool schemas for the model-visible tool table.
 *
 * The kartta MCP server describes every tool with a paragraph about the shape
 * of its result plus a paragraph per parameter. That prose is priced into the
 * tool table of every request, and most of it repeats what the call result
 * teaches on first use. This module keeps what decides a call — purpose,
 * parameters, constraints — and drops the rest: each description becomes its
 * first sentence, and a sentence that alone exceeds its budget is cut at a
 * word boundary. Structure (names, types, required fields, enums, defaults) is
 * never touched, so a call that validated before still validates.
 *
 * @module dsh-kartta/slim
 */

/** Character budget for a tool's top-level description. */
export const DEFAULT_DESCRIPTION_LIMIT = 400

/** Character budget for one parameter description. */
export const DEFAULT_PARAMETER_LIMIT = 240

/**
 * Abbreviations whose period does not end a sentence, matched against the text
 * up to and including that period.
 */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|no|fig|al|resp|see)\.$/

/** A sentence starts after a terminator, whitespace and one of these. */
const SENTENCE_START = /[A-Z"`'([\u0400-\u04FF]/

/**
 * Return the first sentence of a description.
 *
 * A terminator counts only when whitespace follows and the next non-space
 * character can start a sentence, so `e.g. a <candidate/>` and `1-based line`
 * stay in the sentence they belong to.
 * @param text - the description to shorten.
 * @returns the first sentence, or the whole text when it holds no terminator.
 */
export function firstSentence(text) {
  if (typeof text !== 'string' || text === '') return ''
  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (character !== '.' && character !== '?' && character !== '!') continue
    const next = text[index + 1]
    if (next !== ' ' && next !== '\n' && next !== '\t') continue
    let cursor = index + 1
    while (cursor < text.length && /\s/.test(text[cursor])) cursor++
    const follower = text[cursor]
    if (follower === undefined) return text
    if (!SENTENCE_START.test(follower)) continue
    if (character === '.' && ABBREVIATION.test(text.slice(0, index + 1))) continue
    return text.slice(0, index + 1)
  }
  return text
}

/**
 * Cut text to a character budget without splitting a word.
 * @param text - the text to fit.
 * @param limit - the largest kept length, or a non-positive value for no limit.
 * @returns the text, shortened to the last whole word inside the budget.
 */
export function fit(text, limit) {
  if (typeof text !== 'string' || !Number.isFinite(limit) || limit <= 0) return text
  if (text.length <= limit) return text
  const window = text.slice(0, limit)
  const boundary = window.lastIndexOf(' ')
  return `${text.slice(0, boundary > limit / 2 ? boundary : limit).trimEnd()}…`
}

/**
 * Shorten one description to its first sentence within a budget.
 * @param text - the description.
 * @param limit - the character budget.
 * @returns the shortened description.
 */
export function compactText(text, limit) {
  return fit(firstSentence(text), limit)
}

/** Applicators whose value is one subschema. */
const SUBSCHEMA = ['items', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames']

/** Applicators whose value is a list of subschemas. */
const SUBSCHEMA_LIST = ['anyOf', 'oneOf', 'allOf', 'prefixItems']

/** Applicators whose value maps names to subschemas. */
const SUBSCHEMA_MAP = ['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas']

/**
 * Copy a JSON Schema, shortening the descriptions its keywords carry.
 *
 * Only the branches JSON Schema defines as subschemas are followed, so a
 * `description` key inside a `default` or an `enum` value — data, not schema —
 * is never touched.
 * @param node - any node of the schema.
 * @param limit - the character budget for each description.
 * @returns the copied node; scalars are returned as they are.
 */
function compactSchemaNode(node, limit) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return node
  const copy = {}
  for (const [key, value] of Object.entries(node)) {
    if (key === 'description' && typeof value === 'string') {
      copy[key] = compactText(value, limit)
    } else if (SUBSCHEMA.includes(key)) {
      copy[key] = compactSchemaNode(value, limit)
    } else if (SUBSCHEMA_LIST.includes(key) && Array.isArray(value)) {
      copy[key] = value.map(entry => compactSchemaNode(entry, limit))
    } else if (SUBSCHEMA_MAP.includes(key) && value !== null && typeof value === 'object') {
      copy[key] = Object.fromEntries(
        Object.entries(value).map(([name, entry]) => [name, compactSchemaNode(entry, limit)]),
      )
    } else {
      copy[key] = value
    }
  }
  return copy
}

/**
 * Resolve one positive integer option, falling back to its default.
 * @param value - the configured value.
 * @param fallback - the default to use when the value is not usable.
 * @returns the resolved limit.
 */
function resolveLimit(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}

/**
 * Compact one MCP tool definition.
 *
 * Only `description` fields change; `name`, `inputSchema` structure and any
 * other field the server sent are copied as they are.
 * @param tool - the tool definition from a `tools/list` answer.
 * @param options - description budgets; see {@link DEFAULT_DESCRIPTION_LIMIT}.
 * @returns the compacted definition, or the input when it is not a tool.
 */
export function compactTool(tool, options = {}) {
  if (tool === null || typeof tool !== 'object' || typeof tool.name !== 'string') return tool
  const descriptionLimit = resolveLimit(options.descriptionLimit, DEFAULT_DESCRIPTION_LIMIT)
  const parameterLimit = resolveLimit(options.parameterLimit, DEFAULT_PARAMETER_LIMIT)
  return {
    ...tool,
    ...(typeof tool.description === 'string'
      ? { description: compactText(tool.description, descriptionLimit) }
      : {}),
    ...(tool.inputSchema === undefined
      ? {}
      : { inputSchema: compactSchemaNode(tool.inputSchema, parameterLimit) }),
  }
}

/**
 * Compact a `tools/list` answer, leaving every other JSON-RPC message alone.
 *
 * Idempotent: compacting a compacted answer changes nothing.
 * @param message - one parsed JSON-RPC message, or a batch of them.
 * @param options - description budgets; see {@link DEFAULT_DESCRIPTION_LIMIT}.
 * @returns the message to forward.
 */
export function compactToolsList(message, options = {}) {
  if (Array.isArray(message)) return message.map(entry => compactToolsList(entry, options))
  if (message === null || typeof message !== 'object') return message
  const tools = message.result?.tools
  if (!Array.isArray(tools)) return message
  return {
    ...message,
    result: { ...message.result, tools: tools.map(tool => compactTool(tool, options)) },
  }
}
