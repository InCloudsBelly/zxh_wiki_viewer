export function formatRouteHash(slug, anchor = "") {
  const encodedSlug = encodeURIComponent(slug);
  return anchor ? `#${encodedSlug}::${encodeURIComponent(anchor)}` : `#${encodedSlug}`;
}

/** @param {import("react").MouseEvent<HTMLAnchorElement>} event */
export function plainClick(event) {
  return !event.defaultPrevented && event.button === 0 && !event.ctrlKey &&
    !event.metaKey && !event.shiftKey && !event.altKey;
}

export function decodeFragment(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}
