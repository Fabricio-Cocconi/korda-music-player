export function scrollChildIntoViewFast(
  container: HTMLElement | null,
  child: HTMLElement | null,
  margin = 44,
): void {
  if (!container || !child) return;
  const cRect = container.getBoundingClientRect();
  const rRect = child.getBoundingClientRect();
  const relTop = rRect.top - cRect.top;
  const relBottom = rRect.bottom - cRect.top;
  const maxBottom = container.clientHeight - margin;

  if (relTop < margin) {
    container.scrollTop = Math.max(0, container.scrollTop + relTop - margin);
  } else if (relBottom > maxBottom) {
    container.scrollTop = container.scrollTop + (relBottom - maxBottom);
  }
}
