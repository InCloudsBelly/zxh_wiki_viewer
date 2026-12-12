type Heading = { id: string; text: string; level: number };
export function markdownOptions(slugByName?: Map<string, string>):
  Pick<import("react-markdown").Options, "remarkPlugins" | "rehypePlugins">;
export function extractHeadings(content: string, slugByName?: Map<string, string>): Heading[];
export function analyzeMarkdown(content: string, slugByName?: Map<string, string>): {
  headings: Heading[];
  anchors: Set<string>;
  duplicates: string[];
  links: string[];
  usableAnchors: Set<string>;
};
