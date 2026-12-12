import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildWikiData } from "../src/lib/github.ts";
import { analyzeMarkdown } from "../src/lib/markdown.mjs";
import { GET } from "../src/app/api/interactive/[name]/route.ts";

test("full-path contracts stay out of recommendations, short names, categories and graphs", () => {
  const wiki = buildWikiData("local", "example", [
    { path: "agent/prt/page.md", content: "# Agent" },
    { path: "prt/page.md", content: "[reference](../agent/prt/page.md#focus)" },
    { path: "README.md", content: "[[page]]" },
  ], { hierarchyMode: "selfwiki" });
  assert.equal(wiki.pages.length, 3);
  assert.deepEqual(wiki.pages.find(p => p.path === "prt/page.md").links, []);
  assert.deepEqual(wiki.graph.links, [{ source: "README", target: "prt__page" }]);
  assert.doesNotMatch(JSON.stringify([wiki.graph, Object.values(wiki.categories).flat().map(p => p.path), wiki.hierarchy]), /agent[\/_]/i);
});

test("stable headings keep historical aliases, detect collisions and respect hidden sections", () => {
  const doc = analyzeMarkdown([
    '<a id="stable"></a>', "## Old", "", "<details>", "", "## More", "", "</details>", "",
    "## More", '<span id="old"></span>', "", "## End",
  ].join("\n"));
  assert.deepEqual([...doc.usableAnchors], ["stable", "more-1", "old"]);
  assert.deepEqual(doc.duplicates, ["old"]);
  assert.ok(doc.anchors.has("more"));
});

test("external HTML is limited to explicit local preview, the named asset and a sandbox", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "viewer-preview-"));
  const env = { ...process.env };
  t.after(async () => {
    process.env = env;
    await rm(root, { recursive: true, force: true });
  });
  const file = "vsm-interactive-guide.html";
  const get = (name = file, host = "localhost") =>
    GET(new Request("http://" + host), { params: Promise.resolve({ name }) });
  process.env.SELFOPENWIKI_INTERACTIVE_ROOT = root;
  delete process.env.SELFOPENWIKI_ENABLE_LOCAL_INTERACTIVE_HTML;
  await writeFile(path.join(root, file), "<p>example</p>");
  assert.equal((await get()).status, 404);
  process.env.SELFOPENWIKI_ENABLE_LOCAL_INTERACTIVE_HTML = "1";
  assert.equal((await get(file, "example.com")).status, 404);
  assert.equal((await get("other.html")).status, 400);
  const result = await get();
  assert.equal(result.status, 200);
  const policy = result.headers.get("Content-Security-Policy");
  assert.match(policy, /sandbox allow-scripts;/);
  assert.doesNotMatch(policy, /allow-same-origin/);
  assert.match(policy, /connect-src 'none'/);
});
