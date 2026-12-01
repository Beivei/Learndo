export function bottomTabMetrics(bottomInset: number) {
  const paddingBottom = Math.max(8, Number.isFinite(bottomInset) ? bottomInset : 0);
  return { height: 56 + paddingBottom, paddingBottom, paddingTop: 6 };
}
