"use client";

import { memo, useState, useCallback, useRef, useEffect } from "react";
import { Check, Copy } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import { decodeFragment, formatRouteHash, plainClick } from "../lib/wiki-route.mjs";
import { markdownOptions } from "../lib/markdown.mjs";
import type { WikiPage } from "@/lib/github";
import type { Components } from "react-markdown";
import MermaidBlock from "./MermaidBlock";
import ImagePreview from "./ImagePreview";
import {
  PageInteractiveHero,
  DetailsInteractiveCompanion,
} from "./InteractiveWidgets";

function extractText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (node && typeof node === "object" && "props" in node) {
    const props = (node as { props?: { children?: React.ReactNode } }).props;
    return extractText(props?.children);
  }
  return "";
}

function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return fallbackCopy(text);
}

function fallbackCopy(text: string): Promise<void> {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.cssText = "position:fixed;left:-9999px";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
  return Promise.resolve();
}

function CodeCopyButton({ preRef }: { preRef: React.RefObject<HTMLDivElement | null> }) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const handleCopy = useCallback(() => {
    const text = preRef.current?.querySelector("code")?.textContent || "";
    copyToClipboard(text).then(() => {
      if (!mountedRef.current) return;
      setCopied(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setCopied(false), 2000);
    });
  }, [preRef]);
  return (
    <button
      onClick={handleCopy}
      className="absolute top-2 right-2 p-1.5 rounded-md bg-bg-tertiary/80 text-text-tertiary hover:text-text-primary border border-border-primary opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer backdrop-blur-sm"
      title="复制代码"
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function CodeBlock({ children, className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className={`relative group ${className || ""}`} ref={ref} {...props}>
      <CodeCopyButton preRef={ref} />
      {children}
    </div>
  );
}

interface MarkdownContentProps {
  page: WikiPage;
  owner: string;
  repo: string;
  onNavigate: (slug: string, anchor?: string) => void;
  onAnchorChange?: (anchor: string) => void;
  activeAnchor?: string;
  scrollToTopOnMissingAnchor?: boolean;
  companionPage?: WikiPage | null;
  slugByName: Map<string, string>;
  backlinks?: { slug: string; title: string }[];
}

function resolveRelativeUrl(
  href: string,
  pagePath: string,
  owner: string,
  repo: string
): string {
  // Already absolute
  if (/^https?:\/\//.test(href) || href.startsWith("//")) return href;
  // Anchor-only
  if (href.startsWith("#")) return href;

  // Resolve relative to current page's directory
  const pageDir = pagePath.includes("/")
    ? pagePath.slice(0, pagePath.lastIndexOf("/"))
    : "";

  let resolved = href;
  if (href.startsWith("./")) {
    resolved = pageDir ? `${pageDir}/${href.slice(2)}` : href.slice(2);
  } else if (href.startsWith("../")) {
    const parts = pageDir.split("/");
    let h = href;
    while (h.startsWith("../") && parts.length > 0) {
      parts.pop();
      h = h.slice(3);
    }
    resolved = parts.length > 0 ? `${parts.join("/")}/${h}` : h;
  } else if (!href.startsWith("/")) {
    resolved = pageDir ? `${pageDir}/${href}` : href;
  }

  return `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${resolved}`;
}

function normalizeRelativePath(path: string): string {
  const parts: string[] = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join("/");
}

function resolveMarkdownPath(href: string, pagePath: string): string {
  const cleanHref = decodeFragment(href.split(/[?#]/)[0]);
  if (cleanHref.startsWith("/")) return normalizeRelativePath(cleanHref.slice(1));

  const pageDir = pagePath.includes("/")
    ? pagePath.slice(0, pagePath.lastIndexOf("/"))
    : "";
  return normalizeRelativePath(pageDir ? `${pageDir}/${cleanHref}` : cleanHref);
}

// Detect ASCII diagram content (arrows, box-drawing characters)
const ASCII_DIAGRAM_CHARS = /[┌┐└┘├┤┬┴┼─│▼▲►◄↓↑→←╔╗╚╝║═]/;
const ARROW_PATTERN = /[→←↓↑▼▲│┌└├┤]/;

function isAsciiDiagram(code: string): boolean {
  const lines = code.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return false;
  // At least 20% of lines should contain diagram chars
  const diagramLines = lines.filter(
    (l) => ASCII_DIAGRAM_CHARS.test(l) || ARROW_PATTERN.test(l)
  );
  return diagramLines.length / lines.length >= 0.2;
}

function isSourceRefLinkNode(node: React.ReactNode): boolean {
  if (!node || typeof node !== "object" || !("props" in node)) return false;
  const props = (node as { props?: { href?: unknown; children?: React.ReactNode } }).props;
  if (typeof props?.href !== "string" || !/^https?:\/\//i.test(props.href)) return false;
  const label = extractText(props.children).trim();
  return /^Engine\/[^\s]+#L\d+/i.test(label);
}

function isWhitespaceOrBreak(node: React.ReactNode): boolean {
  if (typeof node === "string") return node.trim() === "";
  if (node && typeof node === "object" && "type" in node && (node as React.ReactElement).type === "br") {
    return true;
  }
  return false;
}

function splitTrailingSourceRefs(children: React.ReactNode): {
  body: React.ReactNode[];
  refs: React.ReactNode[];
} | null {
  const arr = Array.isArray(children) ? children : [children];
  const refs: React.ReactNode[] = [];
  let cutIdx = arr.length;

  for (let i = arr.length - 1; i >= 0; i--) {
    const item = arr[i];
    if (isWhitespaceOrBreak(item)) {
      cutIdx = i;
      continue;
    }
    if (isSourceRefLinkNode(item)) {
      refs.unshift(item);
      cutIdx = i;
      continue;
    }
    break;
  }

  if (refs.length < 2) return null;
  const body = arr.slice(0, cutIdx);
  return { body, refs };
}

function MarkdownContent({
  page,
  owner,
  repo,
  onNavigate,
  onAnchorChange,
  activeAnchor = "",
  scrollToTopOnMissingAnchor = false,
  companionPage = null,
  slugByName,
  backlinks = [],
}: MarkdownContentProps) {
  const options = markdownOptions(slugByName);
  const scrollToAnchor = useCallback((fragment: string) => {
    const content = document.getElementById("wiki-content-area");
    const target = document.getElementById(fragment);
    if (!content || !target || target === content || !content.contains(target)) return false;
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === "DETAILS") parent.setAttribute("open", "");
    }
    // Keep the heading visible after the article entrance animation settles.
    content.scrollTo({
      top: content.scrollTop + target.getBoundingClientRect().top - content.getBoundingClientRect().top - 24,
      behavior: "auto",
    });
    return true;
  }, []);

  useEffect(() => {
    if (activeAnchor) {
      const timer = setTimeout(() => {
        if (!scrollToAnchor(activeAnchor) && scrollToTopOnMissingAnchor) {
          document.getElementById("wiki-content-area")?.scrollTo({ top: 0, behavior: "auto" });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
    if (scrollToTopOnMissingAnchor) {
      document.getElementById("wiki-content-area")?.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [page.slug, activeAnchor, scrollToAnchor, scrollToTopOnMissingAnchor]);

  const backlinksClassName =
    page.links.length > 0
      ? "mt-4"
      : "mt-10 pt-6 border-t border-border-primary";

  const isAgentPage = page.path.toLowerCase().startsWith("agent/");

  const shared = companionPage?.frontmatter?.companion_anchors;
  const returnAnchor = Array.isArray(shared) && shared.includes(activeAnchor) ? activeAnchor : "";
  const components: Components = {
    script: () => null,
    p: ({ children, ...props }) => {
      if (!isAgentPage) {
        const split = splitTrailingSourceRefs(children);
        if (split) {
          return (
            <div className="mb-4">
              {split.body.length > 0 && <p {...props} className="mb-1.5">{split.body}</p>}
              <details className="wiki-source-pill">
                <summary>源码行号引用（{split.refs.length} 处）</summary>
                <div className="wiki-source-pill-list">
                  {split.refs.map((refNode, idx) => (
                    <div key={idx} className="truncate">
                      {refNode}
                    </div>
                  ))}
                </div>
              </details>
            </div>
          );
        }
      }
      return <p {...props}>{children}</p>;
    },
    details: ({ children, ...props }) => {
      const childArray = Array.isArray(children) ? children : [children];
      let summaryText = "";
      for (const child of childArray) {
        if (
          child &&
          typeof child === "object" &&
          "type" in child &&
          (child as React.ReactElement).type === "summary"
        ) {
          summaryText = extractText(child);
          break;
        }
      }
      return (
        <details className="wiki-details-card" {...props}>
          {children}
          {owner === "local" && summaryText && (
            <div className="wiki-details-companion">
              <DetailsInteractiveCompanion
                summaryText={summaryText}
                pagePath={page.path}
              />
            </div>
          )}
        </details>
      );
    },
    a: ({ href, id, children, ...rest }) => {
      const legacyName =
        typeof (rest as Record<string, unknown>).name === "string"
          ? ((rest as Record<string, unknown>).name as string)
          : undefined;
      const anchorId = id || legacyName;
      // Preserve explicit anchor targets (<a id="foo"></a> / <a name="foo"></a>) without href
      if (!href) {
        return <a id={anchorId}>{children}</a>;
      }
      const fragment = href.includes("#") ? decodeFragment(href.slice(href.indexOf("#") + 1)) : "";
      const routeLink = (slug: string, anchor: string) => (
        <a id={anchorId} href={formatRouteHash(slug, anchor)}
          onClick={(event) => {
            if (!plainClick(event)) return;
            event.preventDefault();
            if (anchor && slug === page.slug) {
              scrollToAnchor(anchor);
              onAnchorChange?.(anchor);
            } else {
              onNavigate(slug, anchor);
            }
          }}>
          {children}
        </a>
      );
      if (href.startsWith("#wiki:")) {
        return (
          <button type="button" id={anchorId} className="text-text-link hover:brightness-125 cursor-pointer"
            onClick={() => onNavigate(href.slice(6))}>
            {children}
          </button>
        );
      }
      if (href.startsWith("#")) return routeLink(page.slug, fragment);
      if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href) &&
          /\.md$/i.test(decodeFragment(href.split(/[?#]/)[0]))) {
        const resolvedPath = resolveMarkdownPath(href, page.path);
        const key = resolvedPath.toLowerCase();
        // A missing contract must follow the same full-path fallback as a direct URL.
        const targetSlug = slugByName.get(key) ?? (key.startsWith("agent/")
          ? resolvedPath.slice(0, -3).replaceAll("/", "__")
          : slugByName.get(key.split("/").pop()!.slice(0, -3)));
        if (targetSlug) return routeLink(targetSlug, fragment);

        const resolvedUrl = resolveRelativeUrl(href, page.path, owner, repo);
        return (
          <a id={anchorId} href={resolvedUrl} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        );
      }
      return (
        <a id={anchorId} href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    },
    img: ({ src, alt }) => {
      const resolved = typeof src === "string" ? resolveRelativeUrl(src, page.path, owner, repo) : "";
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolved} alt={alt || ""} loading="lazy" />
      );
    },
    pre: ({ children, ...props }) => {
      // Extract code element and its props
      const codeChild = children as React.ReactElement<{
        className?: string;
        children?: string;
      }>;
      const className = codeChild?.props?.className || "";
      const code =
        typeof codeChild?.props?.children === "string"
          ? codeChild.props.children
          : "";

      // Mermaid block
      if (className.includes("language-mermaid")) {
        return <MermaidBlock code={code} />;
      }

      // ASCII diagram detection for text/plain blocks
      if (
        (className.includes("language-text") ||
          className === "" ||
          !className) &&
        code &&
        isAsciiDiagram(code)
      ) {
        return (
          <CodeBlock className="diagram-block ascii-diagram">
            <div className="diagram-label">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
              Architecture Diagram
            </div>
            <pre className="ascii-diagram-pre">
              <code>{code}</code>
            </pre>
          </CodeBlock>
        );
      }

      return <CodeBlock><pre {...props}>{children}</pre></CodeBlock>;
    },
  };

  return (
    <div className={activeAnchor ? undefined : "animate-fade-in"}>
      {/* Frontmatter badges */}
      {page.frontmatter && Object.keys(page.frontmatter).length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {page.frontmatter.type != null && (
            <span className="px-2.5 py-1 bg-accent-purple/10 text-accent-purple border border-accent-purple/20 rounded-md text-xs font-medium">
              {String(page.frontmatter.type)}
            </span>
          )}
          {page.frontmatter.created != null && (
            <span className="px-2.5 py-1 bg-accent-emerald/10 text-accent-emerald border border-accent-emerald/20 rounded-md text-xs font-medium">
              {"创建: " + String(page.frontmatter.created)}
            </span>
          )}
          {page.frontmatter.updated != null && (
            <span className="px-2.5 py-1 bg-accent-amber/10 text-accent-amber border border-accent-amber/20 rounded-md text-xs font-medium">
              {"更新: " + String(page.frontmatter.updated)}
            </span>
          )}
          {Array.isArray(page.frontmatter.tags) &&
            (page.frontmatter.tags as string[]).map((tag) => (
              <span
                key={tag}
                className="px-2.5 py-1 bg-bg-tertiary text-text-tertiary border border-border-primary rounded-md text-xs"
              >
                {"#" + tag}
              </span>
            ))}
        </div>
      )}

      {companionPage && (
        <a className="inline-block mb-4 text-text-link"
          href={formatRouteHash(companionPage.slug, returnAnchor)}
          onClick={(event) => {
            if (!plainClick(event)) return;
            event.preventDefault();
            onNavigate(companionPage.slug, returnAnchor);
          }}>
          返回正文
        </a>
      )}

      {/* Interactive visualization hero for key technical pages */}
      {owner === "local" && <PageInteractiveHero pagePath={page.path} />}

      {/* Markdown content */}
      <ImagePreview key={page.slug}>
        <ReactMarkdown
          remarkPlugins={options.remarkPlugins}
          rehypePlugins={[
            ...(options.rehypePlugins || []),
            [rehypeKatex, { trust: false }],
            rehypeHighlight,
          ]}
          components={components}
        >
          {page.content}
        </ReactMarkdown>
      </ImagePreview>

      {/* Outgoing links */}
      {page.links.length > 0 && (
        <div className="mt-10 pt-6 border-t border-border-primary">
          <h4 className="text-sm font-medium text-text-tertiary mb-3">
            {"相关页面 (" + page.links.length + ")"}
          </h4>
          <div className="flex flex-wrap gap-2">
            {[...new Set(page.links)].map((link) => {
              const targetSlug = slugByName.get(link);
              return (
                <button
                  key={link}
                  type="button"
                  onClick={() => targetSlug && onNavigate(targetSlug)}
                  disabled={!targetSlug}
                  className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                    targetSlug
                      ? "bg-accent-blue/5 text-accent-blue border-accent-blue/20 hover:bg-accent-blue/10 cursor-pointer"
                      : "bg-bg-tertiary text-text-tertiary border-border-primary cursor-default"
                  }`}
                >
                  {link}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Backlinks from pages that reference this page */}
      {backlinks.length > 0 && (
        <div className={backlinksClassName}>
          <h4 className="text-sm font-medium text-text-tertiary mb-3">
            {"被引用 (" + backlinks.length + ")"}
          </h4>
          <div className="flex flex-wrap gap-2">
            {backlinks.map((bl) => (
              <button
                key={bl.slug}
                type="button"
                onClick={() => onNavigate(bl.slug)}
                className="px-3 py-1.5 rounded-lg text-xs border transition-colors bg-accent-vivid/5 text-accent-vivid border-accent-vivid/20 hover:bg-accent-vivid/10 cursor-pointer"
              >
                {bl.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(MarkdownContent);
