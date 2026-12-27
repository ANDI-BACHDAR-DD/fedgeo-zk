import type { Dataset } from "./data";
import { HORIZONS, LAGS } from "./model";

/**
 * The least a model has to beat: the mean of a place's own last steps, pulled towards the usual level. How many steps and how strong the
 * pull are taken from the days for training, one pair for each horizon. It knows no neighbours, no hour and no operator, and carries no noise.
 */
export function simpleError(data: Dataset): number {
  const { deviation, nodes: n } = data;
  const places = data.clients.flatMap((c) => c.nodes);
  const mean = (t: number, i: number, many: number) => { let s = 0; for (let l = 0; l < many; l++) s += deviation[(t - l) * n + i]!; return s / many; };
  let [sum, count] = [0, 0];
  for (const h of HORIZONS) {
    let best = { many: 1, pull: 0, error: Infinity };
    for (let many = 1; many <= LAGS; many++) {
      let [xy, xx, yy] = [0, 0, 0];
      for (const t of data.train) for (const i of places) { const x = mean(t, i, many); const y = deviation[(t + h) * n + i]!; xy += x * y; xx += x * x; yy += y * y; }
      const pull = xx ? xy / xx : 0;
      const error = yy - pull * xy;
      if (error < best.error) best = { many, pull, error };
    }
    for (const t of data.test) for (const i of places) { sum += (best.pull * mean(t, i, best.many) - deviation[(t + h) * n + i]!) ** 2; count++; }
  }
  return Math.sqrt(sum / count);
}
