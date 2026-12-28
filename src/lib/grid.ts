/** The grid that shows n posters (2:3) largest in an area, with `gap` between them. */
export function fitGrid(n: number, w: number, h: number, gap: number, maxCell = Infinity) {
  let best = { cols: 1, rows: Math.max(1, n), cell: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cell = Math.min((w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows / 1.5, maxCell);
    if (cell > best.cell) best = { cols, rows, cell };
  }
  return best;
}
