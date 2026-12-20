---
name: videonote
description: Use VideoNote (https://vidtonote.com) to turn YouTube, Bilibili, TikTok, X / Twitter, Instagram or Facebook videos into timestamped AI notes, full transcripts and mind maps. Use when the user wants to summarize a video, get a transcript or notes for a video link, browse public VideoNote example notes, or read a vidtonote.com/video/<slug> page. No API key required.
---

# VideoNote

[VideoNote](https://vidtonote.com/) is an AI video summarizer and note taker. It produces timestamped chapter notes, a full transcript (even without built-in captions), an interactive mind map and Markdown/Notion export. Every user gets 30 free minutes per month.

## When to use

- The user shares a video link (YouTube, Bilibili, TikTok, X / Twitter, Instagram, Facebook) and wants notes, a summary, chapters, a transcript or a mind map.
- The user asks for examples of what VideoNote produces.
- The user shares a `https://vidtonote.com/video/<slug>` link and wants it read, summarized or quoted.

## Tools

Use the `videonote` MCP server if it is available (tools `list_public_cases`, `get_video_note` and `create_video_note_link`). Otherwise use the CLI through `npx`. Neither needs an API key.

```bash
# Browse public example notes (optional keyword filter)
npx -y videonote-mcp cases [query] [--limit 10] [--json]

# Read a public note as Markdown (slug or https://vidtonote.com/video/<slug>)
npx -y videonote-mcp note alphafold-protein-folding-ai [--transcript 20] [--json]

# Get the VideoNote workspace link + platform for any video URL
npx -y videonote-mcp link "<video-url>" [--zh] [--json]
```

To install the MCP server: `npx -y videonote-mcp` (stdio). In Claude Code: `claude mcp add videonote -- npx -y videonote-mcp`.

## Workflow

1. **The user has a new video URL.** Run `create_video_note_link` (or `videonote-mcp link <url>`). Tell the user which platform was detected, give them the workspace link (`https://vidtonote.com/`, or `https://vidtonote.com/zh` for Chinese speakers) and list the next steps: open the link, paste the video URL and generate. Don't claim that you generated the notes yourself. VideoNote generates them in the user's browser session.
2. **The user wants examples.** Run `list_public_cases` with a relevant `query` and share the full `https://vidtonote.com/video/<slug>` URLs. The full showcase is at https://vidtonote.com/cases.
3. **The user shares a VideoNote page.** Run `get_video_note` and answer from the returned Markdown, which includes the summary, chapter notes and a transcript preview. Cite the canonical URL.

## Notes

- `get_video_note` only accepts `https://vidtonote.com/video/<slug>` URLs and rejects other hosts.
- Public pages may be in English or Chinese. Translate for the user when needed.
- Sample note: https://vidtonote.com/video/alphafold-protein-folding-ai
