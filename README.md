<div align="center">

# VideoNote MCP

**Official MCP server, CLI & Agent Skill for [VideoNote](https://vidtonote.com/)**

Turn YouTube, Bilibili, TikTok & X videos into timestamped AI notes, full transcripts and interactive mind maps — right from Claude, Cursor, Windsurf or your terminal.

[![npm](https://img.shields.io/npm/v/videonote-mcp.svg)](https://www.npmjs.com/package/videonote-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![MCP](https://img.shields.io/badge/MCP-stdio-blue.svg)](https://modelcontextprotocol.io)
![Zero API key](https://img.shields.io/badge/API%20key-not%20required-brightgreen.svg)

[Website](https://vidtonote.com/) · [Live showcase](https://vidtonote.com/cases) · [Sample note](https://vidtonote.com/video/alphafold-protein-folding-ai) · [Issues](https://github.com/JayFang1993/videonote-mcp/issues)

</div>

---

## What is VideoNote?

[VideoNote](https://vidtonote.com/) is an AI video summarizer and note taker. Paste a link from **YouTube, Bilibili, TikTok, X / Twitter, Instagram or Facebook** and get:

- 🕒 **Timestamped chapter notes**: AI summaries with clickable timestamps
- 📝 **Full transcript**, even for videos without built-in captions
- 🧠 **Interactive mind map** of the whole video
- 📤 **Export** to Markdown / Notion
- 🎁 **30 free minutes every month**

See real public notes in the **[live showcase](https://vidtonote.com/cases)**, or open a sample: **[AlphaFold: The Most Useful Thing AI Has Ever Done](https://vidtonote.com/video/alphafold-protein-folding-ai)**.

This package lets AI agents **discover and read public VideoNote notes** and **hand users off to VideoNote** for new videos. It needs **zero API keys**: it only reads public pages on `vidtonote.com`.

## Quick start

Requires Node.js 18+.

### Claude Desktop

Edit `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`, Windows: `%APPDATA%\Claude\`):

```json
{
  "mcpServers": {
    "videonote": {
      "command": "npx",
      "args": ["-y", "videonote-mcp"]
    }
  }
}
```

### Cursor

Add to `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project):

```json
{
  "mcpServers": {
    "videonote": {
      "command": "npx",
      "args": ["-y", "videonote-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add videonote -- npx -y videonote-mcp
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "videonote": {
      "command": "npx",
      "args": ["-y", "videonote-mcp"]
    }
  }
}
```

### Try on Glama

VideoNote MCP is listed on **[Glama](https://glama.ai/mcp/servers/JayFang1993/videonote-mcp)**. There you can try the server before you install it:

- browse the server's tools and check its quality score
- test the server online with the [Glama MCP Inspector](https://glama.ai/mcp/inspector)

[![videonote-mcp on Glama](https://glama.ai/mcp/servers/JayFang1993/videonote-mcp/badge)](https://glama.ai/mcp/servers/JayFang1993/videonote-mcp)

### Any other MCP client

Run `npx -y videonote-mcp` as a **stdio** server. A [`smithery.yaml`](./smithery.yaml) is included for Smithery.

## Tools

| Tool | Parameters | What it does |
| --- | --- | --- |
| `list_public_cases` | `query?: string`, `limit?: number` (default 10, max 30) | Fetches the live [VideoNote showcase](https://vidtonote.com/cases) and returns public notes (title, summary, platform, duration, date, full `https://vidtonote.com/video/<slug>` URL). `query` filters by a case-insensitive keyword. Falls back to a verified list if the showcase can't be parsed. |
| `get_video_note` | `slug_or_url: string`, `transcript_lines?: number` (default 20) | Reads a public note (for example `alphafold-protein-folding-ai` or `https://vidtonote.com/video/alphafold-protein-folding-ai`) and returns clean Markdown: title, description, source video, full summary, chapter notes and a transcript preview. **Only** `https://vidtonote.com/video/<slug>` is accepted (SSRF-safe, and redirects are re-validated). |
| `create_video_note_link` | `video_url: string`, `language?: "en" \| "zh"` (default `"en"`) | Validates an `http(s)` video URL, detects the platform (YouTube, Bilibili, TikTok, X / Twitter, Instagram, Facebook, Other) and returns the VideoNote workspace URL (`https://vidtonote.com/` or `https://vidtonote.com/zh`), capabilities and next steps. |

All tools return readable text plus `structuredContent` JSON.

### Example prompts

- "Show me public VideoNote examples about AI agents."
- "Summarize the VideoNote note for `alphafold-protein-folding-ai` in 5 bullet points."
- "I want notes for https://www.youtube.com/watch?v=dQw4w9WgXcQ. How do I get them?"

## CLI

The same package is a handy CLI:

```bash
# List public cases (optionally filtered)
npx -y videonote-mcp cases
npx -y videonote-mcp cases startup --limit 5

# Print a public note as Markdown
npx -y videonote-mcp note alphafold-protein-folding-ai
npx -y videonote-mcp note https://vidtonote.com/video/alphafold-protein-folding-ai --transcript 50

# Get the VideoNote workspace link for any video
npx -y videonote-mcp link "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
npx -y videonote-mcp link "https://www.bilibili.com/video/BV1xx411c7mD" --zh

# Machine-readable output
npx -y videonote-mcp cases ai --json

# Start the MCP server explicitly / help / version
npx -y videonote-mcp mcp
npx -y videonote-mcp --help
npx -y videonote-mcp --version
```

## Agent Skill

This repo also ships a [`SKILL.md`](./SKILL.md), so agents that support Agent Skills (Claude Code, Cursor, Codex and others) can learn when and how to use VideoNote:

```bash
npx skills add JayFang1993/videonote-mcp
```

## Development

```bash
git clone https://github.com/JayFang1993/videonote-mcp.git
cd videonote-mcp
npm install
npm run build
npm test        # CLI + real MCP stdio JSON-RPC smoke tests (needs network)
```

Debug with the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector node dist/cli.js
```

## Privacy & security

- No API keys, accounts or telemetry.
- Network requests go **only** to `https://vidtonote.com` (public `/cases` and `/video/<slug>` pages).
- `create_video_note_link` makes no network request. It validates the URL and builds a link.

## Related Resources & Engineering Write-ups

- [VideoNote Chrome extension (Chrome Web Store)](https://chromewebstore.google.com/detail/videonote-%E2%80%94-%E4%B8%80%E9%94%AE%E8%A7%86%E9%A2%91%E8%BD%AC-ai-%E7%AC%94%E8%AE%B0%E4%B8%8E%E6%80%9D/nnehjobfdbgjkndkbdhhidbfedblhdnf)
- [Engineering Write-up Part 1: How I built a bilingual AI video-to-notes & mind map workspace (Dev.to)](https://dev.to/tomato_llc_eec99f30056729/how-i-built-a-bilingual-ai-video-to-notes-mind-map-workspace-4f8)
- [Engineering Write-up Part 2: How I built a zero-API-key MCP server + Chrome extension for AI video notes (Dev.to)](https://dev.to/tomato_llc_eec99f30056729/how-i-built-a-zero-api-key-mcp-server-chrome-extension-for-ai-video-notes-3cec)

## License

[MIT](./LICENSE) © JayFang1993
