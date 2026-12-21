/**
 * True when a postMessage came from an <iframe> embedded in this page (the
 * sandboxed Output frame), not from some other window -- a page that opened
 * CodeShare, or a frame it injected. The sandbox frame has an opaque origin,
 * so `event.origin` is "null" and can't be checked; its window identity can.
 */
export function isFromOwnFrame(event: MessageEvent): boolean {
  if (!event.source) return false;
  return Array.from(document.querySelectorAll('iframe')).some(
    (frame) => frame.contentWindow !== null && frame.contentWindow === event.source,
  );
}
