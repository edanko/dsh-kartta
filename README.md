# dsh-kartta

[![CI](https://github.com/edanko/dsh-kartta/actions/workflows/ci.yml/badge.svg)](https://github.com/edanko/dsh-kartta/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

A DeepSeek Harness bundle that gives the agent a code graph to navigate by, and keeps plain text search for the
files that graph does not cover.

[kartta](https://github.com/GaijinEntertainment/kartta) indexes a repository once and builds a code graph for each
language it ships: where a symbol is defined, who calls it, what it calls, where it is used, what implements a type,
which files import a file, and what an edit reaches. This bundle connects kartta's MCP server and contributes the
routing policy that decides which questions go to the graph and which stay on `grep`, `glob` and `read`.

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
to `kartta-mcp` as server name `kartta`).

## What the agent is told

The bundle registers one system-prompt section, `tool:kartta-navigation`, placed beside the other code-navigation
tool guidance:

- **Supported languages go to kartta.** Go, C, C++, Objective-C, Objective-C++, Rust, Python, TypeScript, TSX,
  JavaScript, Vue, PHP, Ruby, Lua, Bash, Puppet, Java, Kotlin, C#, daslang, Quirrel, BLK, DSHL, HLSL, Jam and
  Protocol Buffers. The section names the kartta tool for each navigation question:
  `find_symbols` and `read_definitions`, `find_callers` and `find_callees`, `find_references`,
  `find_implementations`, `find_importers`, `file_outline`, `find_call_path`, `impact_of_edit`,
  `impact_of_change`, `find_unused`, and `find_files`, `glob_files`, `grep` and `list_dir` for the index itself.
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
| `dsh-kartta-mcp` | `command` / `args` | `kartta-mcp` / none | Server executable |
| `dsh-kartta-mcp` | `toolCallTimeoutMs` | `300000` | Indexing a large repository takes minutes |
| `dsh-kartta-mcp` | `failOnStartupError` | `false` | A missing server must not stop the harness |

kartta's own settings are environment variables on that row, for example `KARTTA_CACHE_DIR` to share per-file data
between builds, `KARTTA_WATCH=off` to take edits only through `refresh`, `KARTTA_MAX_ROOTS` to hold more
repositories at once, or `KARTTA_UPDATE_CHECK=off` to disable the daily release check.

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
- **kartta is 0.5.0.** Its tool set and its language list may change in later releases; `index_stats` is
  authoritative for the languages a root actually holds, and the guidance says so.

## Develop

The plugin's only logic is the policy it contributes, so the tests drive `apply()` through a stub context and assert
the guidance it registers:

```sh
npm test
```

`node --test` runs [tests/index.test.mjs](tests/index.test.mjs); CI runs it on Node 20, 22 and 24.

## Files

| File | Role |
| --- | --- |
| `cordis.patch.yml` | Inserts the guidance row and the MCP row |
| `index.js` | The prompt section and its tool-aware availability check |
| `tests/index.test.mjs` | Guidance, availability and configuration tests |
| `locale/en.json`, `locale/ru.json` | Plugin Manager title, description and detail document |
| `docs/DETAIL.md`, `docs/preview.svg` | Detail page |
| `icon.svg` | Plugin icon |

## Licence

[MIT](LICENSE) © Egor Danko

