import { readFile, realpath, stat } from "fs/promises";
import { isAbsolute, join, relative } from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function resolveInteractiveRoot(): string | null {
  const explicit = process.env.SELFOPENWIKI_INTERACTIVE_ROOT?.trim();
  if (explicit) return explicit;
  const wikiRoot = process.env.SELFOPENWIKI_WIKI_ROOT?.trim();
  if (!wikiRoot) return null;
  const normalized = wikiRoot.replace(/[\\/]+$/, "");
  return `${normalized}-interactive`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ name: string }> }
) {
  if (process.env.SELFOPENWIKI_ENABLE_LOCAL_INTERACTIVE_HTML !== "1" ||
      !LOCAL_HOST.test(request.headers.get("host") ?? new URL(request.url).host)) {
    return new Response("Local interactive HTML preview is disabled", {
      status: 404,
    });
  }

  const { name } = await context.params;
  if (name !== "vsm-interactive-guide.html") {
    return new Response("Invalid interactive file name", { status: 400 });
  }

  const root = resolveInteractiveRoot();
  if (!root || !isAbsolute(root)) {
    return new Response("An absolute local interactive root is required", {
      status: 503,
    });
  }

  try {
    const resolvedRoot = await realpath(root);
    const targetPath = join(resolvedRoot, name);
    const resolvedTarget = await realpath(targetPath);

    const rel = relative(resolvedRoot, resolvedTarget);
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
      return new Response("Forbidden", { status: 403 });
    }

    const info = await stat(resolvedTarget);
    if (!info.isFile()) {
      return new Response("Not found", { status: 404 });
    }

    const html = await readFile(resolvedTarget, "utf-8");
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Interactive guide not found", { status: 404 });
  }
}
