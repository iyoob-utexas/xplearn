// Regression check for kmeans.html. Run with:  node test-kmeans.js
// It pulls the "core" script block out of the page and checks the maths,
// using a fixed random seed so the results repeat.

const fs = require("fs");
const path = require("path");
const assert = require("assert");

// Load the core block from the HTML file.
const html = fs.readFileSync(path.join(__dirname, "kmeans.html"), "utf8");
const match = html.match(/<script id="core">([\s\S]*?)<\/script>/);
assert(match, "core script block not found in kmeans.html");
const fakeModule = { exports: {} };
new Function("module", match[1])(fakeModule);
const km = fakeModule.exports;

// Step a run to the end with the page's own advance(), checking each half-step as it goes.
function runToEnd(points, k, rng) {
  let run = km.startRun(points, k, rng);
  assert.strictEqual(run.phase, "placed");
  assert.strictEqual(run.labels, null);
  let lastScore = Infinity;
  for (let i = 0; i < 400; i++) {
    const next = km.advance(points, run);
    // Assign and move must alternate, and only a move counts as an iteration.
    if (run.phase === "assigned") {
      assert.strictEqual(next.phase, "moved");
      assert.strictEqual(next.iteration, run.iteration + 1);
      assert.strictEqual(next.previous, run.centroids);
    } else {
      assert.strictEqual(next.phase, "assigned");
      assert.strictEqual(next.iteration, run.iteration);
      assert.strictEqual(next.previous, null);
    }
    // The score must never go up, on either half-step.
    const score = km.spreadWithinClusters(points, next.labels, next.centroids);
    assert(score <= lastScore + 1e-12, "score went up at half-step " + i);
    lastScore = score;
    run = next;
    if (run.done) return run;
  }
  assert.fail("k-means did not finish within 400 half-steps");
}

// Common settings for the data generator.
function settings(pattern, outlier) {
  return { pattern: pattern, groups: 4, count: 200, outlier: Boolean(outlier) };
}

// Every data shape the instructor can pick.
const ALL_PATTERNS = ["separate", "overlap", "bigsmall", "stretched", "moons", "rings", "none"];

// 0. The page's dropdown offers exactly these shapes, so none is missing from the tests.
{
  const select = html.match(/<select id="pattern">([\s\S]*?)<\/select>/)[1];
  const offered = [...select.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(offered.slice().sort(), ALL_PATTERNS.slice().sort());
}

// 1. Data: right number of points, all inside the square, for every pattern, with and without the far-away point.
for (const pattern of ALL_PATTERNS) {
  for (const outlier of [false, true]) {
    const points = km.generateData(settings(pattern, outlier), km.makeRng(1));
    assert.strictEqual(points.length, 200, pattern + ": wrong point count");
    assert(points.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1), pattern + ": point outside the square");
  }
}

// 1b. The far-away point really is far away: farther from the middle of the data than any other point.
{
  const points = km.generateData(settings("separate", true), km.makeRng(2));
  const rest = points.slice(0, -1), far = points[points.length - 1];
  const mean = { x: rest.reduce((s, p) => s + p.x, 0) / rest.length, y: rest.reduce((s, p) => s + p.y, 0) / rest.length };
  assert(rest.every((p) => km.distance(p, mean) < km.distance(far, mean)));
  // It sits in a corner: both x and y are at an edge of the square.
  assert((far.x < 0.05 || far.x > 0.95) && (far.y < 0.05 || far.y > 0.95), "far-away point is not in a corner");
}

// 1c. Starting centroids are k different data points, never the same point twice.
for (let seed = 1; seed <= 50; seed++) {
  const points = km.generateData(settings("none", false), km.makeRng(seed));
  const picked = km.pickCentroids(points, 8, km.makeRng(seed + 100));
  assert.strictEqual(new Set(picked.map((c) => c.x + "," + c.y)).size, 8, "a starting centroid was picked twice (seed " + seed + ")");
}

// 1d. The spread score by hand: squared distances 0.01 + 0.01 + 0.04 = 0.06.
{
  const points = [{ x: 0.0, y: 0.0 }, { x: 0.2, y: 0.0 }, { x: 0.5, y: 0.7 }];
  const centroids = [{ x: 0.1, y: 0.0 }, { x: 0.5, y: 0.5 }];
  assert(Math.abs(km.spreadWithinClusters(points, [0, 0, 1], centroids) - 0.06) < 1e-12);
}

// 2. Over many seeds and settings: the run finishes, the score never rises (checked inside runToEnd),
//    and the end state is a true resting point.
for (let seed = 1; seed <= 50; seed++) {
  for (const pattern of ALL_PATTERNS) {
    for (const k of [1, 3, 8]) {
      const rng = km.makeRng(seed);
      const points = km.generateData(settings(pattern, seed % 2 === 0), rng);
      const result = runToEnd(points, k, rng);
      assert.strictEqual(result.phase, "assigned", "a run must finish on an assign");
      assert.strictEqual(result.centroids.length, k);
      assert(result.labels.every((l) => l >= 0 && l < k), "label out of range");
      // Every point sits with its truly nearest centroid.
      points.forEach((p, i) => {
        const own = km.distance(p, result.centroids[result.labels[i]]);
        for (const c of result.centroids) assert(own <= km.distance(p, c) + 1e-12, "point " + i + " is not with its nearest centroid (seed " + seed + ")");
      });
      // Moving again would not move anything.
      const again = km.moveCentroids(points, result.labels, result.centroids);
      again.forEach((c, j) => assert(km.distance(c, result.centroids[j]) < 1e-9, "centroid " + j + " could still move (seed " + seed + ")"));
      // Stepping a finished run changes nothing.
      assert.strictEqual(km.advance(points, result), result);
    }
  }
}

// 3. With k = 1 the centroid ends at the plain average of all points, after exactly one move.
{
  const points = km.generateData(settings("none", false), km.makeRng(7));
  const result = runToEnd(points, 1, km.makeRng(8));
  const meanX = points.reduce((s, p) => s + p.x, 0) / points.length;
  const meanY = points.reduce((s, p) => s + p.y, 0) / points.length;
  assert(Math.abs(result.centroids[0].x - meanX) < 1e-9 && Math.abs(result.centroids[0].y - meanY) < 1e-9);
  assert.strictEqual(result.iteration, 1);
}

// 4. A centroid that owns no points stays where it is.
{
  const points = [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }];
  const centroids = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }];
  const moved = km.moveCentroids(points, [0, 0], centroids);
  assert.deepStrictEqual(moved[1], { x: 0.9, y: 0.9 });
  assert(Math.abs(moved[0].x - 0.15) < 1e-12);
}

// 5. Assignment by hand: three known centroids, each point goes to the closest one.
{
  const centroids = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.5, y: 0.9 }];
  const points = [{ x: 0.15, y: 0.2 }, { x: 0.8, y: 0.05 }, { x: 0.5, y: 0.7 }, { x: 0.6, y: 0.8 }, { x: 0.2, y: 0.3 }];
  assert.deepStrictEqual(km.assignPoints(points, centroids), [0, 1, 2, 2, 0]);
}

// 6. Well-separated blobs are found: two tight blobs, k = 2, split 50/50.
{
  const points = [];
  const rng = km.makeRng(3);
  for (let i = 0; i < 50; i++) points.push({ x: 0.2 + 0.02 * rng(), y: 0.2 + 0.02 * rng() });
  for (let i = 0; i < 50; i++) points.push({ x: 0.8 + 0.02 * rng(), y: 0.8 + 0.02 * rng() });
  const result = runToEnd(points, 2, km.makeRng(4));
  const first = result.labels.slice(0, 50), second = result.labels.slice(50);
  assert(first.every((l) => l === first[0]) && second.every((l) => l === second[0]) && first[0] !== second[0]);
}

// 7. "The work" table by hand: counts, average distance and distance moved.
{
  const points = [{ x: 0.0, y: 0.0 }, { x: 0.2, y: 0.0 }, { x: 1.0, y: 1.0 }];
  const run = { phase: "moved", centroids: [{ x: 0.1, y: 0.0 }, { x: 1.0, y: 1.0 }], labels: [0, 0, 1], previous: [{ x: 0.0, y: 0.0 }, { x: 1.0, y: 1.0 }], iteration: 1, done: false };
  const rows = km.clusterSummary(points, run);
  assert.strictEqual(rows[0].count, 2);
  assert.strictEqual(rows[1].count, 1);
  assert(Math.abs(rows[0].averageDistance - 0.1) < 1e-12);
  assert(Math.abs(rows[0].moved - 0.1) < 1e-12);
  assert.strictEqual(rows[1].moved, 0);
  // Before any assign, the table has a row per centroid with nothing owned.
  const fresh = km.startRun(points, 2, km.makeRng(5));
  assert.deepStrictEqual(km.clusterSummary(points, fresh).map((r) => r.count), [0, 0]);
}

// 8. The shapes look like what their names say.
{
  // Rings: every point is near one of the two circles (radius 0.12 or 0.36 around the middle).
  const rings = km.generateData({ pattern: "rings", groups: 3, count: 300, outlier: false }, km.makeRng(11));
  assert(rings.every((p) => { const r = km.distance(p, { x: 0.5, y: 0.5 }); return Math.abs(r - 0.12) < 0.1 || Math.abs(r - 0.36) < 0.1; }));
  assert(rings.some((p) => km.distance(p, { x: 0.5, y: 0.5 }) < 0.2) && rings.some((p) => km.distance(p, { x: 0.5, y: 0.5 }) > 0.28));
  // Two long bands: half the points near y = 0.38, half near y = 0.62, spread wide in x.
  const bands = km.generateData({ pattern: "stretched", groups: 3, count: 200, outlier: false }, km.makeRng(12));
  assert.strictEqual(bands.filter((p) => Math.abs(p.y - 0.38) < 0.1).length, 100);
  assert.strictEqual(bands.filter((p) => Math.abs(p.y - 0.62) < 0.1).length, 100);
  assert(Math.max(...bands.map((p) => p.x)) - Math.min(...bands.map((p) => p.x)) > 0.6);
  // Big and small: about one point in seven sits in the small tight group on the right.
  const pair = km.generateData({ pattern: "bigsmall", groups: 3, count: 210, outlier: false }, km.makeRng(13));
  const small = pair.filter((p, i) => i % 7 === 0);
  assert.strictEqual(small.length, 30);
  assert(small.every((p) => km.distance(p, { x: 0.74, y: 0.5 }) < 0.15));
  // Moons: two halves, the upper one sitting higher on average than the lower one.
  const moons = km.generateData({ pattern: "moons", groups: 3, count: 200, outlier: false }, km.makeRng(14));
  const meanY = (list) => list.reduce((s, p) => s + p.y, 0) / list.length;
  assert(meanY(moons.filter((p, i) => i % 2 === 0)) > meanY(moons.filter((p, i) => i % 2 === 1)) + 0.05);
}

// 9. After a drag: reassign() gives every point its nearest centroid and re-opens the run.
{
  const points = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.8, y: 0.8 }];
  const centroids = [{ x: 0.2, y: 0.2 }, { x: 0.85, y: 0.85 }];
  const run = km.reassign(points, centroids, 4);
  assert.deepStrictEqual(run.labels, [0, 1, 1]);
  assert.strictEqual(run.phase, "assigned");
  assert.strictEqual(run.done, false);
  assert.strictEqual(run.iteration, 4);
  assert.strictEqual(run.previous, null);
  // The next step is a move, and the count carries on from where it was.
  const next = km.advance(points, run);
  assert.strictEqual(next.phase, "moved");
  assert.strictEqual(next.iteration, 5);
  assert(Math.abs(next.centroids[0].x - 0.1) < 1e-12 && Math.abs(next.centroids[1].x - 0.85) < 1e-12);
}

// 10. finishRun() ends where stepping by hand ends.
{
  const points = km.generateData(settings("overlap", false), km.makeRng(21));
  const byHand = runToEnd(points, 4, km.makeRng(22));
  const direct = km.finishRun(points, km.startRun(points, 4, km.makeRng(22)));
  assert.strictEqual(direct.done, true);
  assert.deepStrictEqual(direct.centroids, byHand.centroids);
  assert.strictEqual(direct.iteration, byHand.iteration);
}

// 11. The elbow curve: one value per k, the k = 1 value is exact, and three clear groups bend at k = 3.
{
  const points = km.generateData({ pattern: "separate", groups: 3, count: 150, outlier: false }, km.makeRng(31));
  const curve = km.elbowCurve(points, 8, 10, km.makeRng(32));
  assert.strictEqual(curve.length, 8);
  assert(curve.every((v) => v >= 0));
  // k = 1 has only one possible answer: every point's squared distance to the overall average.
  const mean = { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
  const expected = points.reduce((s, p) => s + km.distance(p, mean) ** 2, 0);
  assert(Math.abs(curve[0] - expected) < 1e-9);
  // More clusters never give a worse best result on this data.
  for (let i = 1; i < curve.length; i++) assert(curve[i] <= curve[i - 1] + 1e-12, "elbow curve went up at k=" + (i + 1));
  // The bend: going from 2 to 3 clusters helps far more than going from 3 to 4.
  assert(curve[1] - curve[2] > 5 * (curve[2] - curve[3]), "no clear bend at k=3");
  // Each value is the best of the tries, so it can be no worse than one more run from a fresh start.
  const oneMore = km.finishRun(points, km.startRun(points, 3, km.makeRng(33)));
  assert(curve[2] <= km.spreadWithinClusters(points, oneMore.labels, oneMore.centroids) + 1e-12);
}

// 12. Game "Beat the algorithm": the scoring counts wins, ties and losses correctly.
{
  const points = km.generateData({ pattern: "overlap", groups: 4, count: 150, outlier: false }, km.makeRng(41));
  // A perfect (impossible) score of 0 beats every random start.
  const perfect = km.scoreAgainstRandom(points, 0, 4, 20, km.makeRng(42));
  assert.deepStrictEqual([perfect.wins, perfect.ties, perfect.losses], [20, 0, 0]);
  // A hopeless score loses to every random start.
  const hopeless = km.scoreAgainstRandom(points, 1e9, 4, 20, km.makeRng(42));
  assert.deepStrictEqual([hopeless.wins, hopeless.ties, hopeless.losses], [0, 0, 20]);
  // The three summary values are in order, and best/worst really are the extremes of the same 20 runs.
  assert(perfect.best <= perfect.typical && perfect.typical <= perfect.worst);
  const rng = km.makeRng(42), spreads = [];
  for (let t = 0; t < 20; t++) {
    const end = km.finishRun(points, km.startRun(points, 4, rng));
    spreads.push(km.spreadWithinClusters(points, end.labels, end.centroids));
  }
  assert.strictEqual(perfect.best, Math.min(...spreads));
  assert.strictEqual(perfect.worst, Math.max(...spreads));
  // Scoring exactly the best random result ties at least once and loses to nothing.
  const level = km.scoreAgainstRandom(points, perfect.best, 4, 20, km.makeRng(42));
  assert(level.ties >= 1);
  assert.strictEqual(level.losses, 0);
  assert.strictEqual(level.wins + level.ties + level.losses, 20);
  // The "typical" value is the middle one of the 20, in order.
  const sorted = spreads.slice().sort((a, b) => a - b);
  assert.strictEqual(perfect.typical, sorted[10]);
  // A hair's-width difference is a tie, not a win or a loss; everything else is counted strictly.
  for (const nudge of [1e-13, -1e-13]) {
    const near = km.scoreAgainstRandom(points, sorted[10] + nudge, 4, 20, km.makeRng(42));
    assert.strictEqual(near.wins, sorted.filter((v) => v > sorted[10] * (1 + 1e-8)).length);
    assert.strictEqual(near.losses, sorted.filter((v) => v < sorted[10] * (1 - 1e-8)).length);
    assert(near.ties >= 1);
    assert.strictEqual(near.wins + near.ties + near.losses, 20);
  }
  // A real difference, even a small one (0.1% worse than the middle result), is NOT a tie.
  const slightlyWorse = km.scoreAgainstRandom(points, sorted[10] * 1.001, 4, 20, km.makeRng(42));
  assert(slightlyWorse.losses >= 11, "a 0.1% worse spread must lose to the middle result and everything better");
  assert.strictEqual(slightlyWorse.ties, sorted.filter((v) => Math.abs(v - sorted[10] * 1.001) < 1e-8).length);
  // Scoring exactly the worst random result beats nothing.
  const bottom = km.scoreAgainstRandom(points, perfect.worst, 4, 20, km.makeRng(42));
  assert.strictEqual(bottom.wins, 0);
  assert(bottom.ties >= 1);
}

// 13. Game "Predict and reveal": biggestMover names the centroid that travels furthest next.
{
  // Centroid 0 already sits at the middle of its points; centroid 1 is far from its points.
  const points = [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }, { x: 0.8, y: 0.8 }, { x: 0.9, y: 0.9 }];
  const run = km.reassign(points, [{ x: 0.2, y: 0.1 }, { x: 0.6, y: 0.6 }], 0);
  assert.deepStrictEqual(run.labels, [0, 0, 1, 1]);
  assert.strictEqual(km.biggestMover(points, run), 1);
  // Swap the centroids round and the answer swaps too.
  const swapped = km.reassign(points, [{ x: 0.6, y: 0.6 }, { x: 0.2, y: 0.1 }], 0);
  assert.strictEqual(km.biggestMover(points, swapped), 0);
  // On random data it always agrees with actually making the move.
  for (let seed = 1; seed <= 30; seed++) {
    const rng = km.makeRng(seed);
    const data = km.generateData(settings("overlap", false), rng);
    const assigned = km.advance(data, km.startRun(data, 5, rng));
    const moved = km.advance(data, assigned);
    const travel = moved.centroids.map((c, i) => km.distance(c, assigned.centroids[i]));
    assert.strictEqual(travel[km.biggestMover(data, assigned)], Math.max(...travel));
  }
}

// 14. The best run for one k, with its step-by-step path.
{
  const points = km.generateData({ pattern: "overlap", groups: 4, count: 120, outlier: true }, km.makeRng(51));
  for (const k of [1, 3, 8]) {
    const best = km.bestRunWithPath(points, k, 10, km.makeRng(52 + k));
    // The path ends at the reported spread and never goes up on the way.
    assert.strictEqual(best.path[best.path.length - 1], best.spread);
    for (let i = 1; i < best.path.length; i++) assert(best.path[i] <= best.path[i - 1] + 1e-12, "path went up");
    // The same ten starts played one by one: the reported spread is the lowest of them,
    // and the path is exactly that run's spread after each half-step.
    const rng = km.makeRng(52 + k);
    let lowest = Infinity, lowestPath = null;
    for (let t = 0; t < 10; t++) {
      let run = km.startRun(points, k, rng);
      const path = [];
      while (!run.done) {
        run = km.advance(points, run);
        path.push(km.spreadWithinClusters(points, run.labels, run.centroids));
      }
      if (path[path.length - 1] < lowest) { lowest = path[path.length - 1]; lowestPath = path; }
    }
    assert.strictEqual(best.spread, lowest);
    assert.deepStrictEqual(best.path, lowestPath);
  }
  // The elbow curve is the same thing for every k in turn.
  const curve = km.elbowCurve(points, 4, 5, km.makeRng(60));
  const rng = km.makeRng(60);
  for (let k = 1; k <= 4; k++) assert.strictEqual(curve[k - 1], km.bestRunWithPath(points, k, 5, rng).spread);
}

// 15. A run that starts from hand-placed centroids.
{
  const points = km.generateData({ pattern: "separate", groups: 3, count: 90, outlier: false }, km.makeRng(71));
  const chosen = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.5, y: 0.2 }];
  const run = km.startRunAt(chosen);
  // It begins exactly where the centroids were put, with nothing assigned yet.
  assert.deepStrictEqual(run.centroids, chosen);
  assert.notStrictEqual(run.centroids, chosen, "the run must keep its own copy of the list");
  assert.deepStrictEqual({ phase: run.phase, labels: run.labels, previous: run.previous, iteration: run.iteration, done: run.done },
    { phase: "placed", labels: null, previous: null, iteration: 0, done: false });
  // Its first step is the assign, to those exact positions.
  const first = km.advance(points, run);
  assert.strictEqual(first.phase, "assigned");
  assert.deepStrictEqual(first.labels, km.assignPoints(points, chosen));
  // And it plays out to a proper end like any other run.
  const end = km.finishRun(points, run);
  assert(end.done);
  assert.deepStrictEqual(km.assignPoints(points, end.centroids), end.labels);
  // A random start is the same thing with randomly picked positions.
  const random = km.startRun(points, 3, km.makeRng(72));
  assert.deepStrictEqual(random, km.startRunAt(km.pickCentroids(points, 3, km.makeRng(72))));
}

console.log("kmeans: all checks passed");
