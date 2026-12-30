/**
 * dsh-kartta — one code-navigation policy over the kartta MCP server.
 *
 * kartta indexes a repository into a code graph for the languages it ships.
 * This plugin contributes no tool of its own: the tools arrive from the kartta
 * MCP server the bundle inserts beside this row, and what this row owns is the
 * model guidance that answers navigation questions in those languages from
 * that graph, while leaving languages kartta does not support — and files that
 * are not code — on the built-in grep, glob and read tools.
 *
 * @module dsh-kartta
 */

/** MCP server whose tools the policy governs; keep in sync with `cordis.patch.yml`. */
const DEFAULT_SERVER = 'kartta'

/** Prompt section name, unique across the profile. */
const SECTION = 'tool:kartta-navigation'

/**
 * Section placement: immediately after the LSP tool guidance (2200) and before
 * session-query (2300), so the code-navigation sections stay together.
 */
const ORDER = 2250

/** Languages the kartta 0.10.0 engine builds a code graph for. */
const SUPPORTED_LANGUAGES = 'Go, C, C++, Objective-C, Objective-C++, Rust, Python, TypeScript, TSX, JavaScript, Vue, '
  + 'PHP, Ruby, Lua, Bash, Puppet, Java, Kotlin, C#, daslang, Quirrel, BLK, DSHL, HLSL, Jam and Protocol Buffers'

/**
 * Guidance shown while the kartta tools are callable.
 * @param prefix - the server-qualified tool-name prefix, `mcp__<serverName>__`.
 * @returns the code-navigation policy section text.
 */
function policy(prefix) {
  return `Code navigation runs through kartta, the code graph this profile builds for ${SUPPORTED_LANGUAGES}. `
    + `Its tools are named ${prefix}<tool>.\n`
    + '\n'
    + 'Answer navigation questions in those languages from the graph instead of searching for a name and reading '
    + 'the matches: find_symbols where a symbol is defined, then read_definitions for its source; find_callers and '
    + 'find_callees for who calls it and what it calls; find_references for every use; find_implementations, '
    + 'find_importers, file_outline, find_call_path, impact_of_edit, impact_of_change and find_unused for the rest; '
    + 'task_files for the files a change described in words concerns; '
    + 'find_files, glob_files, grep and list_dir for paths and text inside the index.\n'
    + '\n'
    + 'Every call but index_root and index_stats names the root it answers from. index_stats with no root lists the '
    + 'indexed roots; index a repository once with index_root and its absolute path, then pass that same root to '
    + 'every later call. index_stats also reports the languages a root holds, and that list wins where it is '
    + 'narrower. Call refresh for changes the watch did not reach.\n'
    + '\n'
    + 'An index_root or index_stats answer may end with a line saying a newer kartta-mcp is released: that is news '
    + 'for the user, not a step for this session.\n'
    + '\n'
    + 'For languages kartta does not support, for files that are not code, and for text that is not a symbol, call '
    + 'or import, use grep, glob and read as before.'
}

/**
 * Guidance shown while the kartta tools are not callable, so a broken or
 * missing server degrades to the previous mechanism instead of silence.
 * @param prefix - the server-qualified tool-name prefix, `mcp__<serverName>__`.
 * @returns the fallback section text.
 */
function unavailable(prefix) {
  return `kartta is configured for code navigation but its tools (${prefix}*) are not callable in this step, so no `
    + 'code graph answers now. Use grep, glob and read for every language, and tell the user that kartta '
    + 'navigation is unavailable.'
}

/**
 * Register the routing guidance.
 * @param ctx - plugin context with the prompt registry and the tool registry.
 * @param config - optional `serverName` overriding {@link DEFAULT_SERVER}.
 * @returns nothing; the section is disposed with the plugin.
 */
export function apply(ctx, config) {
  const configured = config?.serverName
  const serverName = typeof configured === 'string' && configured !== '' ? configured : DEFAULT_SERVER
  const prefix = `mcp__${serverName}__`

  ctx.effect(() => ctx.systemPrompt.section({
    name: SECTION,
    order: ORDER,
    text: (context) => {
      let definitions
      try {
        definitions = ctx.tools.definitions(context?.scope, context?.toolSet)
      } catch {
        // Without a readable tool registry the policy would describe tools that
        // may not exist, so contribute nothing rather than guess.
        return ''
      }
      return definitions.some(definition => definition.name.startsWith(prefix)) ? policy(prefix) : unavailable(prefix)
    },
  }))
}

export const name = 'dsh-kartta'

export const inject = ['systemPrompt', 'tools']
