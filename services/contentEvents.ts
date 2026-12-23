export const CONTENT_EVENT = 'academy-content-changed';

export function emitContentChange(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CONTENT_EVENT));
}
