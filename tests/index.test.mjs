import assert from 'node:assert/strict'
import test from 'node:test'

import { apply, inject, name } from '../index.js'

/** The languages the guidance routes to the kartta code graph. */
const LANGUAGES = [
  'Go', 'C', 'C++', 'Objective-C', 'Objective-C++',
  'Rust', 'Python', 'TypeScript', 'TSX', 'JavaScript', 'Vue',
  'PHP', 'Ruby', 'Lua', 'Bash', 'Puppet',
  'Java', 'Kotlin', 'C#',
  'daslang', 'Quirrel', 'BLK', 'DSHL', 'HLSL',
  'Jam', 'Protocol Buffers',
]

/** The graph tools the guidance names for a navigation question. */
const TOOLS = [
  'find_symbols', 'read_definitions', 'find_callers', 'find_callees',
  'find_references', 'find_implementations', 'find_importers',
  'file_outline', 'find_call_path', 'impact_of_edit', 'impact_of_change',
  'find_unused', 'task_files', 'find_files', 'glob_files', 'grep', 'list_dir',
]

/** The tools the kartta MCP server contributes under the default name. */
const KARTTA = ['mcp__kartta__index_root']

/**
 * A plugin context that records the prompt sections the plugin registers.
 * @param options - the tool names the registry answers, or `throwing` to make it fail.
 * @returns the context and the sections the plugin pushed.
 */
function context({ tools = [], throwing = false } = {}) {
  const sections = []
  const ctx = {
    effect: run => run(),
    systemPrompt: { section: section => sections.push(section) },
    tools: {
      definitions: () => {
        if (throwing) throw new Error('no tool registry')
        return tools.map(tool => ({ name: tool }))
      },
    },
  }
  return { ctx, sections }
}

/**
 * Registers the plugin and returns the one section it contributes.
 * @param options - the tool names and the plugin config.
 * @returns the registered section.
 */
function section(options = {}) {
  const { ctx, sections } = context(options)
  apply(ctx, options.config)
  assert.equal(sections.length, 1, 'the plugin registers exactly one prompt section')
  return sections[0]
}

/**
 * Registers the plugin and returns the text its section contributes now.
 * @param options - the tool names and the plugin config.
 * @returns the section text.
 */
function guidance(options = {}) {
  return section(options).text({})
}

test('names the plugin and declares the registries it injects', () => {
  assert.equal(name, 'dsh-kartta')
  assert.deepEqual(inject, ['systemPrompt', 'tools'])
})

test('places its section beside the other code-navigation guidance', () => {
  const registered = section({ tools: KARTTA })
  assert.equal(registered.name, 'tool:kartta-navigation')
  assert.equal(registered.order, 2250)
})

test('routes every supported language to the graph', () => {
  const text = guidance({ tools: KARTTA })
  for (const language of LANGUAGES) {
    assert.ok(text.includes(language), `the guidance names ${language}`)
  }
})

test('names every graph tool a navigation question is answered with', () => {
  const text = guidance({ tools: KARTTA })
  for (const tool of TOOLS) {
    assert.ok(text.includes(tool), `the guidance names ${tool}`)
  }
})

test('keeps everything else on grep, glob and read', () => {
  const text = guidance({ tools: KARTTA })
  assert.match(text, /grep, glob and read as before/)
})

test('explains that a root is named once and that index_stats reports the languages held', () => {
  const text = guidance({ tools: KARTTA })
  assert.match(text, /index_root/)
  assert.match(text, /index_stats/)
  assert.match(text, /Call refresh/)
})

test('says a newer-release line is news for the user, not a step for the session', () => {
  const text = guidance({ tools: KARTTA })
  assert.match(text, /newer kartta-mcp is released/)
  assert.match(text, /news for the user, not a step for this session/)
})

test('falls back to the text tools when the kartta tools are absent', () => {
  const text = guidance({ tools: ['grep', 'glob', 'read'] })
  assert.match(text, /not callable in this step/)
  assert.match(text, /Use grep, glob and read for every language/)
  assert.doesNotMatch(text, /Objective-C/)
})

test('answers from the graph when even one kartta tool is callable', () => {
  const text = guidance({ tools: ['grep', 'mcp__kartta__index_root'] })
  assert.match(text, /Code navigation runs through kartta/)
  assert.doesNotMatch(text, /not callable in this step/)
})

test('follows a configured server name into the tool prefix', () => {
  const text = guidance({ tools: ['mcp__kappa__index_root'], config: { serverName: 'kappa' } })
  assert.match(text, /mcp__kappa__<tool>/)
  assert.doesNotMatch(text, /mcp__kartta__/)
})

test('treats a blank server name as the default', () => {
  const text = guidance({ tools: KARTTA, config: { serverName: '' } })
  assert.match(text, /mcp__kartta__<tool>/)
})

test('ignores a server name that is not a string', () => {
  const text = guidance({ tools: KARTTA, config: { serverName: 42 } })
  assert.match(text, /mcp__kartta__<tool>/)
})

test('contributes nothing when the tool registry cannot be read', () => {
  const text = guidance({ tools: KARTTA, throwing: true })
  assert.equal(text, '')
})
