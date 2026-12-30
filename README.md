# dsh-kartta

[![CI](https://github.com/edanko/dsh-kartta/actions/workflows/ci.yml/badge.svg)](https://github.com/edanko/dsh-kartta/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

A DeepSeek Harness bundle that gives the agent a code graph to navigate by, and keeps plain text search for the
files that graph does not cover.

[kartta](https://github.com/GaijinEntertainment/kartta) indexes a repository once and builds a code graph for each
language it ships: where a symbol is defined, who calls it, what it calls, where it is used, what implements a type,
which files import a file, and what an edit reaches. This bundle connects kartta's MCP server and contributes the
routing policy that decides which questions go to the graph and which stay on `grep`, `glob` and `read`. It also
compacts the server's tool descriptions, which are the largest single item in the model's tool table: about 10.8K
tokens for kartta 0.10.0, roughly a third of which is prose that restates the shape of a result the model learns from
the first call. The proxy in front of the server keeps that prose out of every request.

## Requirements

The kartta MCP server on `PATH`:

```sh
cargo install --locked kartta-mcp
```

Rust 1.92 or newer and a C compiler are needed for that build. Without the binary the harness still starts: the
guidance tells the agent that kartta navigation is unavailable and to use the text tools, and the bundle keeps
working as plain search.

## Install

From an agent with `plugin_manager` — the DeepSeek Harness way, which installs the bundle and both of its rows:

```
plugin_manager action=install_bundle target=github:edanko/dsh-kartta
```

In the Web GUI: **Plugins** > **Add plugin** > `github:edanko/dsh-kartta`.

Or add it to the profile yourself:

```sh
pnpm add github:edanko/dsh-kartta
```

To develop against a checkout instead, point the profile at this directory:

```
plugin_manager action=install_bundle target=/path/to/dsh-kartta
```

Both rows are inserted by `cordis.patch.yml`: `dsh-kartta` (the guidance) and `dsh-kartta-mcp` (the MCP connection
to `kartta-mcp` as server name `kartta`, through the description-compacting proxy).

## What the agent is told

The bundle registers one system-prompt section, `tool:kartta-navigation`, placed beside the other code-navigation
tool guidance:

- **Supported languages go to kartta.** Go, C, C++, Objective-C, Objective-C++, Rust, Python, TypeScript, TSX,
  JavaScript, Vue, PHP, Ruby, Lua, Bash, Puppet, Java, Kotlin, C#, daslang, Quirrel, BLK, DSHL, HLSL, Jam and
  Protocol Buffers. The section names the kartta tool for each navigation question:
  `find_symbols` and `read_definitions`, `find_callers` and `find_callees`, `find_references`,
  `find_implementations`, `find_importers`, `file_outline`, `find_call_path`, `impact_of_edit`,
  `impact_of_change`, `find_unused` and `task_files`, and `find_files`, `glob_files`, `grep` and `list_dir` for the
  index itself.
- **Everything else stays on the old mechanism.** Languages kartta does not support, files that are not code, and
  text that is not a symbol, call or import stay on the built-in `grep`, `glob` and `read`.
- **The root is named once.** kartta answers per indexed root, so the agent calls `index_root` with a repository's
  absolute path once, then passes that same root to every later call; `index_stats` lists the roots it already holds
  and the languages each one actually indexed.
- **A newer release is news, not a step.** kartta-mcp checks once a day whether a newer `kartta-mcp` is released and
  appends a line saying so to the first `index_root` answer and the first rootless `index_stats` answer. The guidance
  tells the agent that this line is for the user, not a task for the session.

The section is tool-aware: it is contributed only while the server's tools (`mcp__kartta__*`) are callable in the
step, and it degrades to an explicit "kartta unavailable" note when they are not. With no kartta server the profile
behaves as it did before the bundle: plain search everywhere.

## Configuration

Both rows are in `cordis.patch.yml`; edit and reinstall to change it.

| Row | Field | Default | Meaning |
| --- | --- | --- | --- |
| `dsh-kartta` | `serverName` | `kartta` | MCP server whose tools the guidance governs |
| `dsh-kartta-mcp` | `serverName` | `kartta` | Must equal the row above |
| `dsh-kartta-mcp` | `command` / `args` | `process.execPath` / `bin/slim.mjs` | The proxy that runs `kartta-mcp` |
| `dsh-kartta-mcp` | `toolCallTimeoutMs` | `300000` | Indexing a large repository takes minutes |
| `dsh-kartta-mcp` | `failOnStartupError` | `false` | A missing server must not stop the harness |

kartta's own settings are environment variables on that row, for example `KARTTA_CACHE_DIR` to share per-file data
between builds, `KARTTA_WATCH=off` to take edits only through `refresh`, `KARTTA_MAX_ROOTS` to hold more
repositories at once, or `KARTTA_UPDATE_CHECK=off` to disable the daily release check.

The row also pins `KARTTA_TOOLS=explicit`: kartta-mcp 0.9+ serves a compact six-tool set by default, while this
bundle's guidance is built on the explicit tool set.

## Tool descriptions

Every model request carries the schema of every callable tool, and kartta 0.10.0 describes each of its 20 tools with
a paragraph about the shape of the result plus a paragraph per parameter. That prose is the largest part of the
tool table: 43.0 KB, roughly 10.8K tokens.

`bin/slim.mjs` is a transparent stdio proxy in front of the server. It forwards every JSON-RPC message unchanged,
except that the answer to `tools/list` has each description shortened to its first sentence — the one that says what
the tool does, with the parameters, constraints and valid values kept — and a sentence longer than its budget is cut
at a word boundary. Names, types, required fields, enums and defaults are never touched, so every kartta call
behaves exactly as before. Measured against kartta 0.10.0: **43.0 KB → 27.0 KB, about 10.8K → 6.8K tokens (−37.2%)**.

The proxy is on by default because the trade is in its favour: response-shape prose is learned from the first call
result, so carrying it in every request buys nothing after the first use. Raise or lower the budgets, or turn it off:

| Variable on the `dsh-kartta-mcp` row | Effect |
| --- | --- |
| `KARTTA_SLIM=off` | Forward the server's own descriptions untouched |
| `KARTTA_SLIM_DESCRIPTION_LIMIT` | Character budget for a tool's top-level description (default `400`) |
| `KARTTA_SLIM_PARAMETER_LIMIT` | Character budget for one parameter description (default `240`) |
| `KARTTA_MCP_COMMAND` / `KARTTA_MCP_ARGS` | Server to proxy (default `kartta-mcp`; `KARTTA_MCP_ARGS` is a JSON array or words) |

If you install kartta-mcp somewhere else, or want the older direct connection, replace the row's `command` and
`args` with `kartta-mcp`.


## Limits

- **The routing is guidance, not enforcement.** `grep` still runs when the agent chooses it; nothing here blocks a
  text tool for a supported language. A hard block would refuse legitimate string, log-line and literal searches,
  so the bundle does not apply one.
- **One graph per language family.** TypeScript, TSX, JavaScript and Vue share one graph, and so do C, C++,
  Objective-C and Objective-C++, DSHL and HLSL, and Java and Kotlin; every other language has its own. A call that
  crosses a graph boundary, such as through FFI or a subprocess, stays unresolved and the agent falls back to text
  search for it (though `find_importers` lists C++, DSHL, JS/TS and Jam files whose include, import or `Sources`
  names a file of another language).
- **Nothing is indexed automatically.** Until the agent calls `index_root`, every kartta query answers that the root
  is not held. Large trees take from seconds to minutes, and the first build is the slowest.
- **kartta is 0.10.0.** Its tool set and its language list may change in later releases; `index_stats` is
  authoritative for the languages a root actually holds, and the guidance says so.

## Develop

Two pieces have logic to test: the guidance (driven through a stub context) and the description compaction (pure
functions plus an end-to-end proxy test against a fake MCP server):

```sh
npm test
```

`node --test` runs [tests/index.test.mjs](tests/index.test.mjs) and [tests/slim.test.mjs](tests/slim.test.mjs); CI
runs them on Node 20, 22 and 24.

## Files

| File | Role |
| --- | --- |
| `cordis.patch.yml` | Inserts the guidance row and the MCP row |
| `index.js` | The prompt section and its tool-aware availability check |
| `lib/slim.js` | Description compaction: first sentence, budget, structure-preserving schema copy |
| `bin/slim.mjs` | stdio proxy that runs `kartta-mcp` and compacts its `tools/list` answer |
| `tests/index.test.mjs` | Guidance, availability and configuration tests |
| `tests/slim.test.mjs`, `tests/fixtures/fake-kartta-mcp.mjs` | Compaction and proxy tests, with a fake MCP server |
| `locale/en.json`, `locale/ru.json` | Plugin Manager title, description and detail document |
| `docs/DETAIL.md`, `docs/preview.svg` | Detail page |
| `icon.svg` | Plugin icon |

## Licence

[MIT](LICENSE) © Egor Danko
