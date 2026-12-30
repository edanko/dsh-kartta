# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.3] - 2026-12-30

### Changed

- Track kartta-mcp 0.10.0. The 0.9 server serves a compact six-tool set by default; the `dsh-kartta-mcp` row now
  sets `KARTTA_TOOLS=explicit` so the server keeps the explicit tool set the guidance is built on. In that set
  0.10.0 adds `task_files` — it ranks the files a change described in words concerns — and the guidance now names
  it; `find_implementations` and `grep` gain `types_under` and `enclosing`, and the input schemas drop the
  `$schema` keyword and `default: null` entries. The 19 tools of 0.8.0 keep their names.
- The description sizes are re-measured against 0.10.0: 43.0 KB, of which 31.0 KB is description text, compacted
  to 27.0 KB — about 10.8K → 6.8K tokens (−37.2%).
- `README.md`, `cordis.patch.yml` and `index.js` now name kartta 0.10.0 and its measured sizes.

## [0.2.2] - 2026-12-10

### Changed

- Track kartta 0.8.0. Its MCP tool surface is unchanged from 0.6.0 — the same 19 tools with the same names, schemas,
  parameter descriptions and language list — and the proxy's compacted `tools/list` is byte-for-byte what 0.6.0
  produced, because the two changed descriptions (`find_callers`, `find_implementations`) only gained clauses after
  their first sentence. The description sizes are re-measured against it: 42.5 KB, of which 29.1 KB is description
  text, compacted to 27.7 KB — about 10.6K → 6.9K tokens (−34.9%).
- The release itself tightens graph binding for C++, Rust, TS/JS and C# and makes `find_symbols` answer keyword
  matches before any fill-up hits; neither changes what the guidance or the proxy does.
- `README.md`, `cordis.patch.yml` and `index.js` now name kartta 0.8.0 and its measured sizes.

## [0.2.1] - 2026-12-08

### Changed

- Track kartta 0.6.0. Its MCP tool surface is unchanged from 0.5.0 — the same 19 tools with the same names, schemas
  and language list — so neither the guidance nor the proxy needed a code change. The description compaction is
  re-measured against it: 42.4 KB → 27.7 KB, about 10.6K → 6.9K tokens (−34.7%).
- `README.md`, `cordis.patch.yml` and `index.js` now name kartta 0.6.0 and its measured sizes.

## [0.2.0] - 2026-12-06

### Added

- `bin/slim.mjs`: a transparent stdio proxy in front of `kartta-mcp` that shortens each tool description in the
  `tools/list` answer to the sentence that decides the call. Names, types, required fields, enums and defaults are
  copied unchanged, so every kartta call behaves as it does without the proxy. Measured on kartta 0.5.0: 42.2 KB →
  27.7 KB, about 10.6K → 6.9K tokens (−34.5%) in the tool table of every request.
- `lib/slim.js`: the compaction as pure functions — first sentence, word-boundary budget, structure-preserving
  schema copy — with an end-to-end proxy test against a fake MCP server.
- `KARTTA_SLIM=off` to forward the server's own descriptions, `KARTTA_SLIM_DESCRIPTION_LIMIT` and
  `KARTTA_SLIM_PARAMETER_LIMIT` to change the budgets, and `KARTTA_MCP_COMMAND` / `KARTTA_MCP_ARGS` to proxy a
  different server binary.

### Changed

- The `dsh-kartta-mcp` row now runs `bin/slim.mjs` with `process.execPath` from the installed bundle instead of
  `kartta-mcp` directly. Replace that row's `command` and `args` with `kartta-mcp` to restore the direct connection.

## [0.1.0] - 2026-12-05

### Added

- One DeepSeek Harness bundle, `dsh-kartta`, that routes code-navigation questions for kartta's supported languages
  through the kartta code graph and leaves every other language, and every file that is not code, on `grep`, `glob`
  and `read`.
- A tool-aware `tool:kartta-navigation` prompt section: it names the kartta tool for each navigation question while
  the server's tools are callable, and falls back to an explicit "kartta unavailable" note when they are not.
- The `dsh-kartta-mcp` row: the kartta MCP server, started as `kartta-mcp` under the server name `kartta`, with a
  five-minute tool-call timeout and a startup failure that degrades the guidance instead of stopping the harness.
- Guidance that names the root once, reports the languages `index_stats` actually holds, and treats a
  newer-kartta-mcp-release line as news for the user rather than a step for the session.
- Plugin Manager metadata in English and Russian, with a detail page.
- Tests for the guidance, the availability fallback and the configurable server name, run by CI on Node 20, 22 and 24.
