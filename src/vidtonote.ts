/**
 * Lightweight, dependency-free helpers for reading public VideoNote pages
 * (https://vidtonote.com). No API key required.
 */

export const BASE_URL = "https://vidtonote.com";
export const VERSION = "0.1.0";
const USER_AGENT = `videonote-mcp/${VERSION} (+https://github.com/JayFang1993/videonote-mcp)`;
const TIMEOUT_MS = 15_000;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,198}[a-z0-9])?$/i;

// ---------------------------------------------------------------------------
// HTML utilities
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  middot: "·",
  copy: "©",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named ?? match;
  });
}

/** Remove tags whose content is never readable text. */
export function stripNonContent(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, "");
}

/** Convert an HTML fragment to plain, whitespace-normalised text. */
export function htmlToText(html: string): string {
  return decodeEntities(stripNonContent(html).replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function getAttr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  if (!m) return undefined;
  return decodeEntities(m[2] ?? m[3] ?? "");
}

function getMeta(html: string, key: string): string | undefined {
  const re = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const n = getAttr(tag, "name") ?? getAttr(tag, "property");
    if (n && n.toLowerCase() === key.toLowerCase()) {
      const c = getAttr(tag, "content");
      if (c) return c.trim();
    }
  }
  return undefined;
}

/**
 * Tiny HTML -> Markdown converter for the limited markup VideoNote renders
 * (headings, paragraphs, blockquotes, nested lists, strong/em, links).
 */
export function htmlToMarkdown(html: string): string {
  const src = stripNonContent(html);
  const out: string[] = [];
  let line = "";
  const listStack: Array<{ ordered: boolean; index: number }> = [];
  let inBlockquote = 0;
  let headingLevel = 0;

  const flush = () => {
    const text = line.replace(/[ \t]+/g, " ").trim();
    if (text) {
      const prefix = inBlockquote > 0 ? "> " : "";
      out.push(prefix + text);
    }
    line = "";
  };
  const blank = () => {
    flush();
    if (out.length && out[out.length - 1] !== "") out.push("");
  };

  const tokenRe = /<\/?([a-z0-9]+)\b[^>]*>|[^<]+|</gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(src))) {
    const token = m[0];
    const tag = m[1]?.toLowerCase();
    if (!tag) {
      line += decodeEntities(token).replace(/\s+/g, " ");
      continue;
    }
    const closing = token.startsWith("</");
    switch (tag) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        if (!closing) {
          blank();
          headingLevel = Number(tag[1]);
          line = "#".repeat(Math.min(6, headingLevel)) + " ";
        } else {
          headingLevel = 0;
          blank();
        }
        break;
      case "p":
      case "div":
      case "section":
      case "article":
        blank();
        break;
      case "br":
        flush();
        break;
      case "blockquote":
        blank();
        inBlockquote += closing ? -1 : 1;
        if (inBlockquote < 0) inBlockquote = 0;
        break;
      case "ul":
      case "ol":
        flush();
        if (!closing) listStack.push({ ordered: tag === "ol", index: 0 });
        else {
          listStack.pop();
          if (listStack.length === 0) blank();
        }
        break;
      case "li":
        flush();
        if (!closing) {
          const depth = Math.max(0, listStack.length - 1);
          const top = listStack[listStack.length - 1];
          let bullet = "- ";
          if (top?.ordered) {
            top.index += 1;
            bullet = `${top.index}. `;
          }
          line = "  ".repeat(depth) + bullet;
        }
        break;
      case "strong":
      case "b":
        if (headingLevel === 0) line += "**";
        break;
      case "em":
      case "i":
        if (headingLevel === 0) line += "_";
        break;
      default:
        break;
    }
  }
  flush();
  return out
    .map((l) => l.replace(/\*\*\s*\*\*/g, "").replace(/^(\s*(?:-|\d+\.)\s*)$/, ""))
    .filter((l, i, arr) => !(l === "" && arr[i - 1] === ""))
    .join("\n")
    .trim();
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function isAllowedVidtonoteUrl(u: URL): boolean {
  return u.protocol === "https:" && (u.hostname === "vidtonote.com" || u.hostname === "www.vidtonote.com") && !u.username && !u.password && (u.port === "" || u.port === "443");
}

/**
 * Fetch a page from vidtonote.com only. Redirects are followed manually and
 * every hop is re-validated so the request can never leave vidtonote.com.
 */
async function fetchVidtonote(url: string, validate: (u: URL) => boolean = isAllowedVidtonoteUrl): Promise<{ url: string; html: string }> {
  let current = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    if (!validate(current)) throw new Error(`Refusing to fetch non-VideoNote URL: ${current.href}`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(current.href, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const reason = (err as Error).name === "AbortError" ? `timed out after ${TIMEOUT_MS / 1000}s` : (err as Error).message;
      throw new Error(`Network error fetching ${current.href}: ${reason}`);
    }
    clearTimeout(timer);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error(`Redirect without location from ${current.href}`);
      current = new URL(loc, current);
      continue;
    }
    if (res.status === 404) throw new Error(`Not found (404): ${current.href}`);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${current.href}`);
    const html = await res.text();
    return { url: current.href, html };
  }
  throw new Error(`Too many redirects fetching ${url}`);
}

// ---------------------------------------------------------------------------
// Public cases
// ---------------------------------------------------------------------------

export interface PublicCase {
  slug: string;
  title: string;
  summary: string;
  url: string;
  platform?: string;
  duration?: string;
  date?: string;
}

/** Verified public cases, used only when live parsing yields nothing. */
export const FALLBACK_CASES: PublicCase[] = [
  {
    slug: "alphafold-protein-folding-ai",
    title: "AlphaFold - The Most Useful Thing AI Has Ever Done",
    summary: "How DeepMind's AlphaFold solved biology's 50-year protein folding challenge and transformed structural science with AI.",
    platform: "YouTube",
  },
  {
    slug: "airtable-founder-yc-hyperagent-smb-ai",
    title: "Why Airtable’s Founder Is Back at YC After a $1B Exit",
    summary: "HyperAgent is a new YC-backed startup offering an operating system for small businesses to coordinate teams of AI agents.",
    platform: "YouTube",
  },
  {
    slug: "manus-final-interview-2025-ai-evolution",
    title: "Manus final interview 2025: AI evolution",
    summary: "A long-form interview on how the Manus agent evolved during 2025 and where general AI agents are heading.",
    platform: "YouTube",
  },
  {
    slug: "vibe-coding-twitch-ai-game-development",
    title: "Vibe coding on Twitch: AI game development",
    summary: "Building a game live with AI coding tools — what works, what breaks and how vibe coding changes development.",
    platform: "YouTube",
  },
].map((c) => ({ ...c, url: `${BASE_URL}/video/${c.slug}` }));

export function parseCases(html: string): PublicCase[] {
  const results: PublicCase[] = [];
  const seen = new Set<string>();
  const anchorRe = /<a\b[^>]*href="\/video\/([^"?#/]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html))) {
    const slug = decodeURIComponent(m[1]);
    if (!SLUG_RE.test(slug) || seen.has(slug)) continue;
    const openTag = m[0].slice(0, m[0].indexOf(">") + 1);
    const inner = m[2];
    const heading = inner.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const title = (heading ? htmlToText(heading[1]) : "") || getAttr(openTag, "aria-label") || slug.replace(/-/g, " ");
    const para = inner.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    let summary = para ? htmlToText(para[1]) : "";
    if (summary.length > 220) summary = summary.slice(0, 217).replace(/\s+\S*$/, "") + "…";
    const time = inner.match(/<time\b[^>]*dateTime="([^"]+)"/i);
    const dur = inner.match(/>(\d{1,2}:\d{2}(?::\d{2})?)</);
    const plat = htmlToText(inner).match(/\b(YouTube|Bilibili|TikTok|X \/ Twitter|Twitter|Instagram|Facebook|Local)\b/);
    seen.add(slug);
    results.push({
      slug,
      title,
      summary,
      url: `${BASE_URL}/video/${slug}`,
      ...(plat ? { platform: plat[1] } : {}),
      ...(dur ? { duration: dur[1] } : {}),
      ...(time ? { date: time[1].slice(0, 10) } : {}),
    });
  }
  return results;
}

export interface ListCasesResult {
  source: "live" | "fallback";
  query?: string;
  total: number;
  cases: PublicCase[];
  showcase: string;
  warning?: string;
}

export async function listPublicCases(opts: { query?: string; limit?: number } = {}): Promise<ListCasesResult> {
  const limit = Math.min(30, Math.max(1, Math.floor(opts.limit ?? 10)));
  const query = opts.query?.trim() || undefined;
  const maxPages = query ? 5 : Math.ceil(limit / 10) + 1;
  let all: PublicCase[] = [];
  let warning: string | undefined;

  try {
    const pages = Array.from({ length: maxPages }, (_, i) => i + 1);
    const settled = await Promise.allSettled(
      pages.map((p) => fetchVidtonote(p === 1 ? `${BASE_URL}/cases` : `${BASE_URL}/cases?page=${p}`)),
    );
    const seen = new Set<string>();
    settled.forEach((r, i) => {
      if (r.status === "fulfilled") {
        for (const c of parseCases(r.value.html)) {
          if (!seen.has(c.slug)) {
            seen.add(c.slug);
            all.push(c);
          }
        }
      } else if (i === 0) {
        warning = (r.reason as Error).message;
      }
    });
  } catch (err) {
    warning = (err as Error).message;
  }

  let source: "live" | "fallback" = "live";
  if (all.length === 0) {
    source = "fallback";
    all = [...FALLBACK_CASES];
  }

  let filtered = all;
  if (query) {
    const q = query.toLowerCase();
    filtered = all.filter((c) => `${c.title} ${c.summary} ${c.slug} ${c.platform ?? ""}`.toLowerCase().includes(q));
  }
  return {
    source,
    ...(query ? { query } : {}),
    total: filtered.length,
    cases: filtered.slice(0, limit),
    showcase: `${BASE_URL}/cases`,
    ...(warning ? { warning } : {}),
  };
}

export function formatCases(r: ListCasesResult): string {
  const header = r.query
    ? `VideoNote public cases matching "${r.query}" (${r.cases.length} of ${r.total}):`
    : `VideoNote public cases (${r.cases.length}):`;
  if (r.cases.length === 0) {
    return `${header}\n\nNo matching cases. Browse the full showcase at ${r.showcase}`;
  }
  const lines = r.cases.map((c, i) => {
    const meta = [c.platform, c.duration, c.date].filter(Boolean).join(" · ");
    return `${i + 1}. ${c.title}${meta ? `  [${meta}]` : ""}\n   ${c.url}${c.summary ? `\n   ${c.summary}` : ""}`;
  });
  const foot = r.source === "fallback" ? `\n\n(Live showcase unavailable${r.warning ? `: ${r.warning}` : ""}; showing verified fallback list.)` : "";
  return `${header}\n\n${lines.join("\n\n")}\n\nMore: ${r.showcase}${foot}`;
}

// ---------------------------------------------------------------------------
// Video notes
// ---------------------------------------------------------------------------

/**
 * Resolve a slug or a vidtonote.com/video/<slug> URL to a canonical URL.
 * Throws for anything else (prevents SSRF to arbitrary hosts).
 */
export function resolveVideoNoteUrl(slugOrUrl: string): { slug: string; url: string } {
  const input = (slugOrUrl ?? "").trim();
  if (!input) throw new Error("slug_or_url is required");
  let slug: string;
  if (/^[a-z][a-z0-9+.-]*:/i.test(input) || input.startsWith("//") || input.includes("/")) {
    let u: URL;
    try {
      u = new URL(input.startsWith("//") ? `https:${input}` : /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`);
    } catch {
      throw new Error(`Invalid URL: ${input}`);
    }
    if (!isAllowedVidtonoteUrl(u)) {
      throw new Error(`Only https://vidtonote.com/video/<slug> URLs are supported (got ${u.protocol}//${u.host}).`);
    }
    const m = u.pathname.match(/^\/(?:(?:en|zh|zh-cn|ja|ko)\/)?video\/([^/]+)\/?$/i);
    if (!m) throw new Error(`Only https://vidtonote.com/video/<slug> URLs are supported (got path ${u.pathname}).`);
    slug = decodeURIComponent(m[1]);
  } else {
    slug = input;
  }
  if (!SLUG_RE.test(slug)) throw new Error(`Invalid VideoNote slug: ${slug}`);
  return { slug, url: `${BASE_URL}/video/${encodeURIComponent(slug)}` };
}

export interface TranscriptLine {
  time: string;
  text: string;
}

export interface VideoNote {
  slug: string;
  url: string;
  canonical_url: string;
  title: string;
  description?: string;
  source_video_url?: string;
  chapters: string[];
  transcript_preview: TranscriptLine[];
  transcript_total_lines: number;
  markdown: string;
}

function extractSummaryHtml(html: string): string | undefined {
  const idx = html.search(/>\s*Full summary\s*<\/h[1-6]>/i);
  if (idx >= 0) {
    const start = html.indexOf("</h", idx);
    const afterHeading = html.indexOf(">", start) + 1;
    const end = html.indexOf("</article>", afterHeading);
    if (end > afterHeading) return html.slice(afterHeading, end);
  }
  return undefined;
}

function extractGenericContent(html: string): string {
  let body = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
  body = stripNonContent(body)
    .replace(/<(nav|header|footer|button|form|aside)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<li class="transcript-row"[\s\S]*?<\/li>/gi, "");
  return body;
}

export function parseVideoNote(html: string, slug: string, url: string): VideoNote {
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const rawTitle =
    (h1 ? htmlToText(h1[1]) : "") ||
    getMeta(html, "og:title") ||
    htmlToText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") ||
    slug;
  const title = rawTitle.replace(/\s*[|–-]\s*VideoNote\.?$/i, "").trim();
  const description = getMeta(html, "description") ?? getMeta(html, "og:description");
  const canonicalTag = html.match(/<link\b[^>]*rel="canonical"[^>]*>/i)?.[0];
  let canonical = canonicalTag ? getAttr(canonicalTag, "href") : undefined;
  try {
    if (!canonical || !isAllowedVidtonoteUrl(new URL(canonical))) canonical = url;
  } catch {
    canonical = url;
  }

  let sourceVideo: string | undefined;
  for (const block of html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(block[1]);
      const about = data?.about?.url ?? data?.about?.[0]?.url;
      if (typeof about === "string" && /^https?:\/\//.test(about) && !about.includes("vidtonote.com")) {
        sourceVideo = about;
        break;
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  }

  const summaryHtml = extractSummaryHtml(html);
  const bodyMarkdown = summaryHtml ? htmlToMarkdown(summaryHtml) : htmlToMarkdown(extractGenericContent(html));

  const chapters = Array.from((summaryHtml ?? "").matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi))
    .map((x) => htmlToText(x[1]))
    .filter(Boolean);

  const transcript: TranscriptLine[] = [];
  for (const row of html.matchAll(/transcript-row__time"[^>]*>([^<]*)<\/span>\s*<span[^>]*transcript-row__text"[^>]*>([\s\S]*?)<\/span>/gi)) {
    const text = htmlToText(row[2]);
    if (text) transcript.push({ time: row[1].trim(), text });
  }

  return {
    slug,
    url,
    canonical_url: canonical,
    title,
    ...(description ? { description } : {}),
    ...(sourceVideo ? { source_video_url: sourceVideo } : {}),
    chapters,
    transcript_preview: transcript,
    transcript_total_lines: transcript.length,
    markdown: bodyMarkdown,
  };
}

export async function getVideoNote(slugOrUrl: string, opts: { transcriptLines?: number } = {}): Promise<VideoNote> {
  const { slug, url } = resolveVideoNoteUrl(slugOrUrl);
  const page = await fetchVidtonote(url, (u) => isAllowedVidtonoteUrl(u) && /^\/(?:[a-z-]{2,5}\/)?video\//i.test(u.pathname));
  const note = parseVideoNote(page.html, slug, url);
  const n = Math.max(0, Math.min(500, Math.floor(opts.transcriptLines ?? 20)));
  note.transcript_preview = note.transcript_preview.slice(0, n);
  return note;
}

export function videoNoteToMarkdown(note: VideoNote): string {
  const parts: string[] = [`# ${note.title}`, ""];
  if (note.description) parts.push(`> ${note.description}`, "");
  parts.push(`- **VideoNote:** ${note.canonical_url}`);
  if (note.source_video_url) parts.push(`- **Source video:** ${note.source_video_url}`);
  if (note.chapters.length) parts.push(`- **Chapters:** ${note.chapters.length}`);
  if (note.transcript_total_lines) parts.push(`- **Transcript lines in public page:** ${note.transcript_total_lines}`);
  parts.push("", "## Summary & chapter notes", "", note.markdown || "_No summary text found on the page._");
  if (note.transcript_preview.length) {
    parts.push("", `## Transcript preview (${note.transcript_preview.length} of ${note.transcript_total_lines} lines on the public page)`, "");
    for (const l of note.transcript_preview) parts.push(`- \`${l.time}\` ${l.text}`);
    parts.push("", `Full transcript, interactive mind map and exports: ${note.canonical_url}`);
  }
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ---------------------------------------------------------------------------
// Workspace links
// ---------------------------------------------------------------------------

export type Platform = "YouTube" | "Bilibili" | "TikTok" | "X / Twitter" | "Instagram" | "Facebook" | "Other";

export function detectPlatform(u: URL): Platform {
  const h = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const is = (...domains: string[]) => domains.some((d) => h === d || h.endsWith(`.${d}`));
  if (is("youtube.com", "youtu.be", "youtube-nocookie.com")) return "YouTube";
  if (is("bilibili.com", "b23.tv", "bilibili.tv")) return "Bilibili";
  if (is("tiktok.com", "douyin.com")) return "TikTok";
  if (is("x.com", "twitter.com")) return "X / Twitter";
  if (is("instagram.com", "instagr.am")) return "Instagram";
  if (is("facebook.com", "fb.watch", "fb.com")) return "Facebook";
  return "Other";
}

export interface VideoNoteLink {
  video_url: string;
  platform: Platform;
  language: "en" | "zh";
  workspace_url: string;
  capabilities: string[];
  next_steps: string[];
  showcase: string;
}

export function createVideoNoteLink(videoUrl: string, language: "en" | "zh" = "en"): VideoNoteLink {
  let u: URL;
  try {
    u = new URL((videoUrl ?? "").trim());
  } catch {
    throw new Error(`Invalid URL: ${videoUrl}. Provide a full http(s) video URL, e.g. https://www.youtube.com/watch?v=...`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error(`Only http(s) URLs are supported (got ${u.protocol})`);
  if (!u.hostname.includes(".")) throw new Error(`Invalid host in URL: ${u.hostname}`);
  const platform = detectPlatform(u);
  const workspace = language === "zh" ? `${BASE_URL}/zh` : `${BASE_URL}/`;
  const zh = language === "zh";
  return {
    video_url: u.href,
    platform,
    language,
    workspace_url: workspace,
    capabilities: zh
      ? [
          "带时间戳的章节笔记（AI 摘要，可点击跳转）",
          "完整逐字稿 —— 即使视频没有内置字幕也能生成",
          "交互式思维导图",
          "导出为 Markdown / Notion",
          "每月 30 分钟免费额度",
        ]
      : [
          "Timestamped chapter notes (AI summary with clickable timestamps)",
          "Full transcript — even for videos without built-in captions",
          "Interactive mind map",
          "Export to Markdown / Notion",
          "30 free minutes every month",
        ],
    next_steps: zh
      ? [
          `打开 ${workspace}`,
          `粘贴视频链接：${u.href}`,
          "点击生成，等待 AI 生成笔记、逐字稿和思维导图",
          "导出为 Markdown / Notion，或分享公开笔记链接",
        ]
      : [
          `Open ${workspace}`,
          `Paste the video link: ${u.href}`,
          "Click generate and wait for the AI notes, transcript and mind map",
          "Export to Markdown / Notion, or share the public note link",
        ],
    showcase: `${BASE_URL}/cases`,
  };
}

export function formatLink(l: VideoNoteLink): string {
  const notOther = l.platform === "Other" ? " (not a recognised platform — VideoNote may still support direct video links)" : "";
  return [
    `VideoNote workspace: ${l.workspace_url}`,
    `Video: ${l.video_url}`,
    `Platform: ${l.platform}${notOther}`,
    "",
    "What VideoNote gives you:",
    ...l.capabilities.map((c) => `  • ${c}`),
    "",
    "Next steps:",
    ...l.next_steps.map((s, i) => `  ${i + 1}. ${s}`),
    "",
    `See examples: ${l.showcase}`,
  ].join("\n");
}
