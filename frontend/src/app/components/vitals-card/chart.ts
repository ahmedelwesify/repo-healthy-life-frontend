/**
 * Turns a run of readings into the coordinates an SVG line needs.
 *
 * Kept apart from the card so it can be tested without a browser: one point
 * sits in the middle of the plot, equal values draw a flat line instead of
 * dividing by zero, and the newest reading is always on the right.
 */

export interface ChartInputPoint {
  date: string;
  value: number;
}

export interface ChartLine {
  /** The `d` attribute of the polyline. */
  path: string;
  points: { x: number; y: number }[];
}

export interface Chart {
  width: number;
  height: number;
  min: number;
  max: number;
  lines: ChartLine[];
  firstDate: string;
  lastDate: string;
}

export function buildChart(
  series: ChartInputPoint[][],
  width = 320,
  height = 120,
  padding = 10
): Chart | null {
  const all = series.flat().filter((point) => Number.isFinite(point.value));

  if (!all.length) {
    return null;
  }

  let min = Math.min(...all.map((point) => point.value));
  let max = Math.max(...all.map((point) => point.value));

  if (min === max) {
    min -= 1;
    max += 1;
  }

  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;

  const xFor = (index: number, count: number): number => {
    if (count <= 1) {
      return padding + innerWidth / 2;
    }
    return padding + (innerWidth * index) / (count - 1);
  };

  const yFor = (value: number): number =>
    height - padding - ((value - min) / (max - min)) * innerHeight;

  const lines: ChartLine[] = series
    .filter((line) => line.length)
    .map((line) => {
      const points = line.map((point, index) => ({
        x: xFor(index, line.length),
        y: yFor(point.value),
      }));

      return {
        points,
        path: points
          .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
          .join(' '),
      };
    });

  const dated = series.filter((line) => line.length);

  return {
    width,
    height,
    min,
    max,
    lines,
    firstDate: all[0].date,
    lastDate: dated.length ? dated[dated.length - 1][0].date : all[all.length - 1].date,
  };
}
