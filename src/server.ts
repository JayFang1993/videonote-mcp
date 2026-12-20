import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  VERSION,
  createVideoNoteLink,
  formatCases,
  formatLink,
  getVideoNote,
  listPublicCases,
  videoNoteToMarkdown,
} from "./vidtonote.js";

export * from "./vidtonote.js";

function errorResult(err: unknown) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: `Error: ${(err as Error)?.message ?? String(err)}` }],
  };
}

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "videonote-mcp", version: VERSION },
    {
      instructions:
        "VideoNote (https://vidtonote.com) turns YouTube, Bilibili, TikTok, X and other videos into timestamped AI notes, full transcripts and mind maps. Use list_public_cases to discover public example notes, get_video_note to read one as Markdown, and create_video_note_link to send the user to VideoNote for a new video. No API key required.",
    },
  );

  server.registerTool(
    "list_public_cases",
    {
      title: "List public VideoNote cases",
      description:
        "List public example notes from the VideoNote showcase (https://vidtonote.com/cases). Optionally filter by a case-insensitive keyword. Returns titles, short summaries and full https://vidtonote.com/video/<slug> URLs.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Case-insensitive keyword to filter titles/summaries, e.g. 'AI' or 'startup'"),
        limit: z.number().int().min(1).max(30).optional().describe("Maximum number of cases to return (default 10, max 30)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
    },
    async ({ query, limit }) => {
      try {
        const result = await listPublicCases({ query, limit });
        return {
          content: [
            { type: "text" as const, text: formatCases(result) },
            { type: "text" as const, text: JSON.stringify(result, null, 2) },
          ],
          structuredContent: result as unknown as Record<string, unknown>,
        };
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_video_note",
    {
      title: "Get a public VideoNote note",
      description:
        "Fetch a public VideoNote page (https://vidtonote.com/video/<slug>) and return its title, description, chapter notes and a transcript preview as clean Markdown. Accepts a slug like 'alphafold-protein-folding-ai' or a full vidtonote.com/video URL; other hosts are rejected.",
      inputSchema: {
        slug_or_url: z
          .string()
          .min(1)
          .max(500)
          .describe("Slug (e.g. 'alphafold-protein-folding-ai') or full URL https://vidtonote.com/video/<slug>"),
        transcript_lines: z
          .number()
          .int()
          .min(0)
          .max(500)
          .optional()
          .describe("How many transcript lines to include (default 20, 0 to omit)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
    },
    async ({ slug_or_url, transcript_lines }) => {
      try {
        const note = await getVideoNote(slug_or_url, { transcriptLines: transcript_lines });
        const markdown = videoNoteToMarkdown(note);
        const { markdown: _body, ...meta } = note;
        return {
          content: [{ type: "text" as const, text: markdown }],
          structuredContent: { ...meta, markdown } as Record<string, unknown>,
        };
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "create_video_note_link",
    {
      title: "Create a VideoNote link for a video",
      description:
        "Validate a video URL, detect its platform (YouTube, Bilibili, TikTok, X / Twitter, Instagram, Facebook or Other) and return the VideoNote workspace link plus capabilities and next steps so the user can generate timestamped notes, a full transcript and a mind map.",
      inputSchema: {
        video_url: z.string().min(1).max(2000).describe("Full http(s) URL of the video, e.g. https://www.youtube.com/watch?v=..."),
        language: z.enum(["en", "zh"]).optional().describe("Workspace language: 'en' (default) or 'zh'"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    async ({ video_url, language }) => {
      try {
        const link = createVideoNoteLink(video_url, language ?? "en");
        return {
          content: [{ type: "text" as const, text: formatLink(link) }],
          structuredContent: link as unknown as Record<string, unknown>,
        };
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}

export async function startStdioServer(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`videonote-mcp ${VERSION} running on stdio`);
}
