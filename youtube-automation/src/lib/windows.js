// Splits scenes into `count` contiguous groups (one Short each) so every Short starts and
// ends on a scene boundary. Minimizes the longest group; groups longer than maxSeconds are
// not allowed (a Short must fit), so a video that cannot fit is trimmed from the end.
function planWindows(timings, count, maxSeconds) {
  const n = timings.length;
  const len = (i, j) => timings[j - 1].end - timings[i].start; // scenes [i, j)
  const groups = Math.min(count, n);
  // dp[g][j]: best (smallest) longest-group for the first j scenes in g groups
  const dp = Array.from({ length: groups + 1 }, () => Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: groups + 1 }, () => Array(n + 1).fill(0));
  dp[0][0] = 0;
  for (let g = 1; g <= groups; g++) {
    for (let j = g; j <= n; j++) {
      for (let i = g - 1; i < j; i++) {
        if (len(i, j) > maxSeconds) continue;
        const worst = Math.max(dp[g - 1][i], len(i, j));
        if (worst < dp[g][j]) { dp[g][j] = worst; cut[g][j] = i; }
      }
    }
  }
  // Use as many scenes as can be covered; prefer covering all, else the longest covered prefix.
  for (let j = n; j >= groups; j--) {
    if (dp[groups][j] < Infinity) {
      const out = [];
      for (let g = groups, end = j; g >= 1; g--) {
        const start = cut[g][end];
        out.unshift({ from: start, to: end, start: timings[start].start, end: timings[end - 1].end });
        end = start;
      }
      return out;
    }
  }
  return [];
}

module.exports = { planWindows };
