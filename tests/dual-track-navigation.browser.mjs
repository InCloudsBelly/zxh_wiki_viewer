import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildWikiData } from "../src/lib/github.ts";

const url = new URL(process.argv[2]);
assert.equal(url.origin, `http://127.0.0.1:${url.port}`);
assert.equal(url.pathname, "/wiki/local");
const artifacts = path.resolve(process.argv[3]);
await mkdir(artifacts, { recursive: true });
const profile = await mkdtemp(path.join(artifacts, "navigation-profile-"));
const chromium = process.env.WIKI_TEST_BROWSER || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);
assert(chromium, "Set WIKI_TEST_BROWSER to an installed Chromium browser");
const browser = spawn(chromium, [
  "--headless=new", "--no-first-run", "--disable-background-networking",
  "--window-size=1440,1000", "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore", windowsHide: true });

const filler = "用于验证实际滚动距离的正文内容。\n\n".repeat(45);
const fixture = buildWikiData("local", "双轨导航测试", [
  { path: "README.md", content: "# 导航回归首页\n\n[打开 Alpha](alpha/reference.md)\n" },
  { path: "alpha/reference.md", content: `# Alpha 人类版\n\n[打开 Beta](../beta/reference.md)\n\n${filler}## 带旧别名的章节\n<span id="old-alias"></span>\n\n${filler}` },
  { path: "beta/reference.md", content: `---\ncompanion_anchors: [focus]\n---\n# Beta 人类版\n\n[打开 Alpha](../alpha/reference.md)\n\n[查看源码](../agent/beta/reference.md#focus)\n\n${filler}## Focus\n\n${filler}` },
  { path: "agent/beta/reference.md", content: `---\ncompanion_anchors: [focus]\n---\n# Beta Agent 契约\n\n[打开 Beta](../../beta/reference.md)\n\n${filler}## Focus\n\n${filler}` },
], { hierarchyMode: "selfwiki" });
const fixtureBody = Buffer.from(JSON.stringify(fixture)).toString("base64");

async function until(probe, message) {
  const expires = Date.now() + 45_000;
  do {
    const result = await probe();
    if (result) return result;
    await delay(250);
  } while (Date.now() < expires);
  throw new Error(message);
}

let socket;
try {
  const port = await until(async () => {
    try {
      const record = await readFile(path.join(profile, "DevToolsActivePort"), "utf8");
      return Number(record.split("\n")[0]);
    } catch (error) {
      if (!["ENOENT", "EBUSY"].includes(error.code)) throw error;
      return null;
    }
  }, "Browser debugging port did not open");
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await once(socket, "open");
  let nextId = 0;
  const pending = new Map();
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out: ${method}`));
    }, 45_000);
    pending.set(id, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
  let fixtureFailure;
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method === "Fetch.requestPaused") {
      command("Fetch.fulfillRequest", {
        requestId: message.params.requestId, responseCode: 200, body: fixtureBody,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
      }).catch(error => { fixtureFailure = error; });
    } else if (pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  });
  async function evaluate(expression) {
    if (fixtureFailure) throw fixtureFailure;
    const response = await command("Runtime.evaluate", { expression, returnByValue: true });
    assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  await command("Fetch.enable", { patterns: [{ urlPattern: `${url.origin}/api/wiki/local*` }] });
  const read = () => evaluate(`(() => {
    const area = document.getElementById("wiki-content-area");
    if (!area?.querySelector("h1")) return null;
    const id = decodeURIComponent(location.hash.split("::")[1] || "");
    const anchor = document.getElementById(id);
    return { url: location.href, hash: location.hash, title: area.querySelector("h1").textContent.trim(),
      notice: area.querySelector('[role="status"]')?.textContent.trim() ?? "",
      scrollTop: area.scrollTop, offset: anchor && anchor.getBoundingClientRect().top - area.getBoundingClientRect().top, anchorTag: anchor?.tagName ?? "",
      anchorInView: !!(anchor && area !== anchor && area.contains(anchor) &&
        anchor.getBoundingClientRect().top >= area.getBoundingClientRect().top - 2 &&
        anchor.getBoundingClientRect().top < area.getBoundingClientRect().top + 90),
      documentTime: performance.timeOrigin };
  })()`);
  const results = [];
  async function check(step, hash, title, notice, placement, previousDocument) {
    let lastState;
    const state = await until(async () => {
      const result = await read();
      lastState = result ?? lastState;
      if (!result || result.hash !== hash || result.title !== title || result.documentTime === previousDocument) return null;
      if (notice ? !result.notice.includes(notice) : result.notice) return null;
      if (placement === "top" && result.scrollTop !== 0) return null;
      if (placement === "anchor" && (!result.anchorInView || result.scrollTop < 100)) return null;
      return result;
    }, step).catch(error => {
      throw new Error(`${error.message}: ${JSON.stringify(lastState)}`, { cause: error });
    });
    results.push({ step, ...state });
    return state;
  }
  const setHash = hash => evaluate(`location.hash = ${JSON.stringify(hash)}`);
  async function click(text) {
    assert(await evaluate(`(() => {
      const match = [...document.querySelectorAll("#wiki-content-area button, #wiki-content-area a")].find(button =>
        button.textContent.trim() === ${JSON.stringify(text)});
      match?.click();
      return !!match;
    })()`), text);
  }
  const alpha = "Alpha 人类版";
  const fallback = "已打开对应的人类版";
  const alphaHash = "#agent__alpha__reference";
  const headingHash = `${alphaHash}::${encodeURIComponent("带旧别名的章节")}`;
  await command("Page.navigate", { url: new URL(headingHash, url).href });
  const initial = await check("首屏直达失效伴生页并定位标题", headingHash, alpha, fallback, "anchor");
  assert.equal(initial.anchorTag, "H2");
  await command("Page.reload", { ignoreCache: true });
  await check("刷新保留提示与标题位置", headingHash, alpha, fallback, "anchor", initial.documentTime);
  await setHash(`${alphaHash}::old-alias`);
  const alias = await check("改 hash 后定位显式旧别名", `${alphaHash}::old-alias`, alpha, fallback, "anchor");
  assert.equal(alias.anchorTag, "SPAN");
  await setHash(`${alphaHash}::missing-anchor`);
  await check("缺少锚点时回页首", `${alphaHash}::missing-anchor`, alpha, fallback, "top");
  await setHash(headingHash);
  await check("再次定位标题", headingHash, alpha, fallback, "anchor");
  await setHash(`${alphaHash}::wiki-content-area`);
  await check("正文外的同名 ID 回页首", `${alphaHash}::wiki-content-area`, alpha, fallback, "top");
  await click("打开 Beta");
  await check("正常点击人类页清掉提示", "#beta__reference", "Beta 人类版", "", "top");
  await evaluate("history.back()");
  await check("后退恢复失效伴生页提示", `${alphaHash}::wiki-content-area`, alpha, fallback, "top");
  await evaluate("history.forward()");
  await check("前进到有效页后清掉提示", "#beta__reference", "Beta 人类版", "", "top");
  assert.equal(await evaluate('document.querySelectorAll(\'a[href^="#agent__"]\').length'), 1);
  assert(await evaluate('!!document.querySelector(\'aside a[href="#beta__reference::focus"]\')'));
  await click("查看源码");
  const contract = await check("正文链接直达契约章节", "#agent__beta__reference::focus", "Beta Agent 契约", "", "anchor");
  await command("Page.reload", { ignoreCache: true });
  await check("刷新保留契约章节", "#agent__beta__reference::focus", "Beta Agent 契约", "", "anchor", contract.documentTime);
  await click("返回正文");
  await check("保留共享锚点返回正文", "#beta__reference::focus", "Beta 人类版", "", "anchor");
  await evaluate("history.back()");
  await check("后退恢复契约章节", "#agent__beta__reference::focus", "Beta Agent 契约", "", "anchor");
  await setHash("#agent__beta__reference");
  await check("同 basename 时精确打开有效伴生页", "#agent__beta__reference", "Beta Agent 契约", "", "top");
  await setHash("#agent__gamma__reference::old-alias");
  await check("两页都缺失时显示提示和阅读入口", "#agent__gamma__reference::old-alias", "导航回归首页", "均不存在", "top");
  await click("返回阅读入口");
  await check("点击阅读入口后清掉提示", "#README", "导航回归首页", "", "top");
  await writeFile(path.join(artifacts, "dual-track-navigation.json"), JSON.stringify(results, null, 2) + "\n");
  console.log(JSON.stringify(results));
} finally {
  socket?.close();
  if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
    await once(spawn("taskkill.exe", ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }), "close");
  }
}
