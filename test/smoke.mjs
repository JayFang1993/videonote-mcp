// End-to-end smoke tests: CLI commands + a real MCP stdio JSON-RPC session.
// Requires network access to https://vidtonote.com. Run: npm test
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err?.stack ?? err}`);
  }
}

function cli(...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 60_000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

console.log("CLI");
await test("--help", () => {
  const r = cli("--help");
  assert.equal(r.code, 0);
  assert.match(r.out, /videonote-mcp/);
  assert.match(r.out, /cases \[query\]/);
});
await test("--version", () => {
  const r = cli("--version");
  assert.equal(r.code, 0);
  assert.match(r.out.trim(), /^\d+\.\d+\.\d+$/);
});
await test("cases", () => {
  const r = cli("cases");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /https:\/\/vidtonote\.com\/video\/[a-z0-9-]+/);
});
await test("cases --json with query", () => {
  const r = cli("cases", "alphafold", "--json");
  assert.equal(r.code, 0, r.err);
  const data = JSON.parse(r.out);
  assert.ok(data.cases.some((c) => c.slug === "alphafold-protein-folding-ai"));
});
await test("note alphafold-protein-folding-ai", () => {
  const r = cli("note", "alphafold-protein-folding-ai");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^# AlphaFold/);
  assert.match(r.out, /https:\/\/vidtonote\.com\/video\/alphafold-protein-folding-ai/);
  assert.match(r.out, /^### /m);
  assert.doesNotMatch(r.out, /<script|<\/?div/);
});
await test("note rejects non-vidtonote hosts (SSRF guard)", () => {
  for (const bad of ["https://example.com/video/x", "http://vidtonote.com/video/x", "https://vidtonote.com.evil.io/video/x", "https://vidtonote.com/cases", "file:///etc/passwd", "../../etc"]) {
    const r = cli("note", bad);
    assert.notEqual(r.code, 0, `should reject ${bad}`);
  }
});
await test("link YouTube", () => {
  const r = cli("link", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Platform: YouTube/);
  assert.match(r.out, /https:\/\/vidtonote\.com\//);
});
await test("link --zh Bilibili", () => {
  const r = cli("link", "https://www.bilibili.com/video/BV1xx411c7mD", "--zh", "--json");
  assert.equal(r.code, 0, r.err);
  const d = JSON.parse(r.out);
  assert.equal(d.platform, "Bilibili");
  assert.equal(d.workspace_url, "https://vidtonote.com/zh");
});
await test("link rejects invalid URL", () => {
  assert.notEqual(cli("link", "not a url").code, 0);
  assert.notEqual(cli("link", "ftp://example.com/v.mp4").code, 0);
});

console.log("MCP stdio");
await test("initialize, tools/list, tools/call x3", async () => {
  const child = spawn(process.execPath, [CLI], { stdio: ["pipe", "pipe", "pipe"] });
  const pending = new Map();
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  let nextId = 1;
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const t = setTimeout(() => reject(new Error(`timeout: ${method}`)), 60_000);
      pending.set(id, (m) => {
        clearTimeout(t);
        resolve(m);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  const notify = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");

  try {
    const init = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "smoke-test", version: "0.0.0" },
    });
    assert.equal(init.result.serverInfo.name, "videonote-mcp");
    notify("notifications/initialized", {});

    const list = await rpc("tools/list", {});
    const names = list.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["create_video_note_link", "get_video_note", "list_public_cases"]);
    console.log(`    tools: ${names.join(", ")}`);

    const cases = await rpc("tools/call", { name: "list_public_cases", arguments: { limit: 5 } });
    assert.ok(!cases.result.isError, JSON.stringify(cases.result));
    assert.ok(cases.result.structuredContent.cases.length > 0);
    assert.ok(cases.result.structuredContent.cases.length <= 5);
    console.log(`    list_public_cases → ${cases.result.structuredContent.cases.length} cases (${cases.result.structuredContent.source})`);

    const note = await rpc("tools/call", { name: "get_video_note", arguments: { slug_or_url: "https://vidtonote.com/video/alphafold-protein-folding-ai" } });
    assert.ok(!note.result.isError, JSON.stringify(note.result));
    assert.match(note.result.content[0].text, /^# AlphaFold/);
    assert.equal(note.result.structuredContent.canonical_url, "https://vidtonote.com/video/alphafold-protein-folding-ai");
    console.log(`    get_video_note → ${note.result.structuredContent.chapters.length} chapters, ${note.result.content[0].text.length} chars`);

    const bad = await rpc("tools/call", { name: "get_video_note", arguments: { slug_or_url: "http://169.254.169.254/latest/meta-data" } });
    assert.equal(bad.result.isError, true);

    const link = await rpc("tools/call", { name: "create_video_note_link", arguments: { video_url: "https://x.com/user/status/123", language: "zh" } });
    assert.ok(!link.result.isError, JSON.stringify(link.result));
    assert.equal(link.result.structuredContent.platform, "X / Twitter");
    assert.equal(link.result.structuredContent.workspace_url, "https://vidtonote.com/zh");
    console.log(`    create_video_note_link → ${link.result.structuredContent.platform}, ${link.result.structuredContent.workspace_url}`);
  } finally {
    child.kill();
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
