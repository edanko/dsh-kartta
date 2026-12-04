# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
