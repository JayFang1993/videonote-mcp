#!/usr/bin/env node
import {
  VERSION,
  createVideoNoteLink,
  formatCases,
  formatLink,
  getVideoNote,
  listPublicCases,
  videoNoteToMarkdown,
} from "./vidtonote.js";

const HELP = `videonote-mcp ${VERSION} — MCP server & CLI for VideoNote (https://vidtonote.com/)

Usage:
  videonote-mcp                      Start the MCP server on stdio (same as "mcp")
  videonote-mcp mcp                  Start the MCP server on stdio
  videonote-mcp cases [query]        List public VideoNote cases (optionally filtered)
        --limit <n>                  Max results (default 10, max 30)
        --json                       Print JSON
  videonote-mcp note <slug-or-url>   Print a public VideoNote note as Markdown
        --transcript <n>             Transcript lines to include (default 20)
        --json                       Print JSON
  videonote-mcp link <video-url>     Print the VideoNote workspace link & platform info
        --zh                         Use the Chinese workspace (https://vidtonote.com/zh)
        --json                       Print JSON
  videonote-mcp --help | -h          Show this help
  videonote-mcp --version | -v       Show version

Examples:
  npx -y videonote-mcp cases ai
  npx -y videonote-mcp note alphafold-protein-folding-ai
  npx -y videonote-mcp link "https://www.youtube.com/watch?v=dQw4w9WgXcQ"

No API key required. Showcase: https://vidtonote.com/cases`;

interface Parsed {
  positional: string[];
  flags: Map<string, string | true>;
}

function parseArgs(argv: string[]): Parsed {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  const valued = new Set(["limit", "transcript"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2);
      if (v !== undefined) flags.set(k, v);
      else if (valued.has(k) && argv[i + 1] !== undefined) flags.set(k, argv[++i]);
      else flags.set(k, true);
    } else if (a === "-h") flags.set("help", true);
    else if (a === "-v") flags.set("version", true);
    else positional.push(a);
  }
  return { positional, flags };
}

function num(v: string | true | undefined): number | undefined {
  if (v === undefined || v === true) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

async function main(): Promise<void> {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const json = flags.has("json");

  if (flags.has("help")) {
    console.log(HELP);
    return;
  }
  if (flags.has("version")) {
    console.log(VERSION);
    return;
  }

  const [cmd, ...rest] = positional;
  switch (cmd) {
    case undefined:
    case "mcp":
    case "serve":
    case "server": {
      const { startStdioServer } = await import("./server.js");
      await startStdioServer();
      return;
    }
    case "help":
      console.log(HELP);
      return;
    case "cases": {
      const result = await listPublicCases({ query: rest.join(" ") || undefined, limit: num(flags.get("limit")) });
      console.log(json ? JSON.stringify(result, null, 2) : formatCases(result));
      return;
    }
    case "note": {
      if (!rest[0]) throw new Error("Usage: videonote-mcp note <slug-or-url>");
      const note = await getVideoNote(rest[0], { transcriptLines: num(flags.get("transcript")) });
      console.log(json ? JSON.stringify(note, null, 2) : videoNoteToMarkdown(note));
      return;
    }
    case "link": {
      if (!rest[0]) throw new Error("Usage: videonote-mcp link <video-url> [--zh]");
      const link = createVideoNoteLink(rest[0], flags.has("zh") ? "zh" : "en");
      console.log(json ? JSON.stringify(link, null, 2) : formatLink(link));
      return;
    }
    default:
      console.error(`Unknown command: ${cmd}\n`);
      console.error(HELP);
      process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error(`Error: ${(err as Error)?.message ?? String(err)}`);
  process.exit(1);
});
