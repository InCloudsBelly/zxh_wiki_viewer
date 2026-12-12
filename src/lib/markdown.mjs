import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import { remarkWikiLinks } from "./remark-wiki-links.mjs";

// Keep literal prompt placeholders while preserving actual HTML and SVG.
const HTML_TAGS = new Set([
  "a", "abbr", "address", "area", "article", "aside", "audio", "b", "base",
  "bdi", "bdo", "blockquote", "body", "br", "button", "canvas", "caption",
  "cite", "code", "col", "colgroup", "data", "datalist", "dd", "del", "details",
  "dfn", "dialog", "div", "dl", "dt", "em", "embed", "fieldset", "figcaption",
  "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "head",
  "header", "hgroup", "hr", "html", "i", "iframe", "img", "input", "ins", "kbd",
  "label", "legend", "li", "link", "main", "map", "mark", "menu", "meta",
  "meter", "nav", "noscript", "object", "ol", "optgroup", "option", "output",
  "p", "param", "picture", "pre", "progress", "q", "rp", "rt", "ruby", "s",
  "samp", "script", "section", "select", "slot", "small", "source", "span",
  "strong", "style", "sub", "summary", "sup", "table", "tbody", "td", "template",
  "textarea", "tfoot", "th", "thead", "time", "title", "tr", "track", "u", "ul",
  "var", "video", "wbr",
]);

function rehypeArticleMarkup() {
  return (tree, file) => {
    const source = String(file.value || "");
    const walk = (node, insideSvg, insideLink = false) => {
      if (!Array.isArray(node.children)) return;
      const next = [];
      for (const child of node.children) {
        if (child.type === "element" && child.tagName) {
          const childInSvg = insideSvg || child.tagName === "svg";
          const props = child.properties || {};
          const start = child.position?.start?.offset;
          const end = child.position?.end?.offset;
          // Source HTML must not impersonate the lexer-created intermediate span.
          if (child.tagName === "span" && typeof props.dataSelfwikiRaw === "string" &&
              typeof props.dataSelfwikiLabel === "string" && typeof props.dataSelfwikiSlug === "string" &&
              typeof start === "number" && typeof end === "number" &&
              source.slice(start, start + 2) === "[[" && source.slice(end - 2, end) === "]]") {
            if (insideLink) {
              next.push({ type: "text", value: props.dataSelfwikiRaw });
              continue;
            }
            if (!props.dataSelfwikiSlug) {
              next.push({ type: "element", tagName: "code", properties: {}, children: [{ type: "text", value: props.dataSelfwikiLabel }] });
              continue;
            }
            child.tagName = "a";
            child.properties = { href: `#wiki:${props.dataSelfwikiSlug}` };
          }
          // A rich Wiki alias may itself contain an HTML or Markdown link.
          if (insideLink && child.tagName === "a") {
            walk(child, childInSvg, true);
            next.push(...child.children);
            continue;
          }
          if (!childInSvg && !HTML_TAGS.has(child.tagName)) {
            walk(child, childInSvg, insideLink);
            next.push({ type: "text", value: `<${child.tagName}>` });
            if (child.children) next.push(...child.children);
            continue;
          }
          walk(child, childInSvg, insideLink || child.tagName === "a");
        }
        next.push(child);
      }
      node.children = next;
    };
    walk(tree, false);
  };
}

function extractSingleAnchorId(node) {
  if (!node || node.type !== "element") return null;
  if ((node.tagName === "a" || node.tagName === "span") && !node.properties?.href) {
    if (node.children?.some((child) => child.type !== "text" || child.value.trim())) return null;
    const id = node.properties?.id || (node.tagName === "a" && node.properties?.name);
    if (typeof id === "string" && id.trim()) return id.trim();
  }
  if (node.tagName === "p" && Array.isArray(node.children)) {
    const significant = node.children.filter(
      (c) => !(c.type === "text" && !c.value.trim())
    );
    if (significant.length === 1) {
      return extractSingleAnchorId(significant[0]);
    }
  }
  return null;
}

function stripAnchorId(node) {
  if (!node || node.type !== "element") return;
  if ((node.tagName === "a" || node.tagName === "span") && !node.properties?.href) {
    if (node.properties) {
      delete node.properties.id;
      delete node.properties.name;
    }
    return;
  }
  if (node.tagName === "p" && Array.isArray(node.children)) {
    for (const c of node.children) stripAnchorId(c);
  }
}

/**
 * Unify explicit anchor IDs (<a id="foo"></a> right before a heading) with heading IDs
 * so TOC, dual-track switching, and deep links share one stable ID while preserving
 * the previous heading-derived ID as a compatibility alias.
 */
function rehypeStableHeadingAnchors() {
  return (tree) => {
    const walk = (node) => {
      if (!Array.isArray(node.children)) return;
      const children = node.children;
      for (let i = 0; i < children.length; i++) {
        const current = children[i];
        if (current.type === "element" && /^h[1-4]$/.test(current.tagName)) {
          // Look back past whitespace text nodes for an explicit anchor node.
          let prevIdx = i - 1;
          while (
            prevIdx >= 0 &&
            children[prevIdx].type === "text" &&
            !children[prevIdx].value.trim()
          ) {
            prevIdx--;
          }
          if (prevIdx >= 0) {
            const explicitId = extractSingleAnchorId(children[prevIdx]);
            if (explicitId) {
              const derivedId =
                typeof current.properties?.id === "string"
                  ? current.properties.id
                  : null;
              current.properties = { ...(current.properties || {}), id: explicitId };
              stripAnchorId(children[prevIdx]);
              if (derivedId && derivedId !== explicitId) {
                current.children = [
                  {
                    type: "element",
                    tagName: "span",
                    properties: { id: derivedId, "aria-hidden": "true" },
                    children: [],
                  },
                  ...(current.children || []),
                ];
              }
            }
          }
        }
        walk(current);
      }
    };
    walk(tree);
  };
}

/**
 * Shared parsing and heading identity; display-only plugins run after this prefix.
 * @param {Map<string, string>} [slugByName]
 * @returns {Pick<import('react-markdown').Options, 'remarkPlugins' | 'rehypePlugins'>}
 */
export function markdownOptions(slugByName = new Map()) {
  return {
    remarkPlugins: [remarkGfm, remarkMath, [remarkWikiLinks, { slugByName }]],
    rehypePlugins: [rehypeRaw, rehypeArticleMarkup, rehypeSlug, rehypeStableHeadingAnchors],
  };
}

/**
 * Read the same IDs as the article, without expanding formulas or highlighting code.
 * @param {string} content
 * @param {Map<string, string>} [slugByName]
 */
export function analyzeMarkdown(content, slugByName) {
  const options = markdownOptions(slugByName);
  const processor = unified()
    .use(remarkParse)
    .use(options.remarkPlugins || [])
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(options.rehypePlugins || []);
  const tree = processor.runSync(processor.parse(content), content);
  const headings = [];
  const text = (node) => node.type === "text" ? node.value : (node.children || []).map(text).join("");
  const anchors = new Set();
  const duplicates = new Set();
  const links = [];
  const walk = (node, inDetails = false, hidden = false) => {
    if (node.type === "element") {
      const { tagName, properties: props = {} } = node;
      const id = props.id || (tagName === "a" && !props.href && props.name);
      inDetails ||= tagName === "details";
      hidden ||= !!props.hidden || ["script", "style", "template", "textarea"].includes(tagName);
      if (typeof id === "string" && id) {
        if (anchors.has(id)) duplicates.add(id);
        anchors.add(id);
        // Slug allocation includes h5/h6 and collapsed sections, the TOC does not.
        if (!inDetails && !hidden && /^h[1-4]$/.test(tagName)) {
          headings.push({ id, text: text(node), level: Number(tagName[1]) });
        }
      }
      // Only rendered Markdown links count. Ignore raw HTML, empty labels and wiki syntax.
      if (!hidden && tagName === "a" && typeof props.href === "string" &&
          content[node.position?.start.offset] === "[" && text(node).trim()) {
        links.push(props.href);
      }
    }
    for (const child of node.children || []) walk(child, inDetails, hidden);
  };
  walk(tree);
  return { headings, anchors, duplicates: [...duplicates], links,
    usableAnchors: new Set(headings.map(({ id }) => id)) };
}

export function extractHeadings(content, slugByName) {
  return analyzeMarkdown(content, slugByName).headings;
}
