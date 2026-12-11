# xplearn

Interactive pages that show how the models in DS4E (ME 365D) work. Pilot stage: one page.

| File | What |
|---|---|
| `kmeans.html` | k-means clustering, step by step (notebook n6). Open it in a browser. No install, no server, no libraries |
| `test-kmeans.js` | Checks the k-means maths and step logic inside the page |

**Run:** double-click `kmeans.html`.

**Test:** `node test-kmeans.js`

## The pattern every page follows

Set by Ilyas, 2026-12-10. Every topic is taught the same way.

| Part | Rule |
|---|---|
| **Data** | Already on screen when the page opens, randomly generated. How it is generated (pattern, size, a far-away point) is an instructor setting, kept in a closed "Instructor settings" box |
| **Student toggles** | Only a few, and only the ones that belong to the model itself (for k-means, in a "1. Set parameters" box: k from a dropdown, and starting centroids either generated randomly, with a button that can be pressed again, or placed by hand with clicks on the picture) |
| **Step through** | Back, Play and Next as icon buttons in a strip under the picture, with a fixed-height description of what the step just did beside them. Each step is one visible piece of the algorithm |
| **Show the work** | Every step draws what it just did (distances, what pulled a centroid) and says it in one or two plain sentences. The numbers table sits in a closed block (on k-means, with the elbow chart) so the lesson screen stays simple |

Extras on the k-means page, likely reusable on others: dragging a data point or a centroid (the points re-assign live and Next re-opens), an elbow chart of spread for each k, in a box the instructor expands when wanted, which starts empty, gains one point for each run the student finishes and has a "Simulate k = 1 to 8" button that adds the rest one k at a time, each with the blue step path of its run (a tick box turns the blue paths off), where clicking a blue dot of the run on screen opens a popup with the work for that step, and where the run on screen is a column of dots at its k, one dot per step, dropping towards the line (the one number the model is minimising, and the link between a single run and tuning k), and data shapes that k-means handles badly (long bands, moons, rings, one big and one small group).

**Games** (Ilyas, 2026-12-11) are hidden behind the menu button at the top right, never on the lesson screen. A game switches the page to a dark look with a GAME badge and its own "Game settings" box, so it cannot be mistaken for the lesson. The lesson also has a Back button that undoes the last step or drag.

| Game | What the student does | Score |
|---|---|---|
| Beat the algorithm | Clicks to place the starting centroids, drags to adjust, then runs k-means from that start | How many of 20 random starts their final spread beat, tied or lost to |
| Predict and reveal | Clicks where they think the ringed centroid will move next, then reveals the real move | How far off the guess was, and the average over all guesses |

Decided against for k-means: a random vs smart (k-means++) start switch, a separate spread-per-step chart, a silhouette score, and a spread progress bar (a bar that shrinks reads as "worse"). The per-step spread lives on the elbow chart instead.

Teaching content starts from Ilyas's course notes. StatQuest's way of explaining a topic is a possible later source for improving the instruction style; not used yet.

## Notes

- Plain HTML, CSS and JavaScript on purpose (Ilyas, 2026-12-10: very simple technologies until the interactions are confirmed). This is a deliberate exception to Vibeguard's React and Tailwind rule.
- Each page keeps its maths in a `<script id="core">` block with no drawing code, so a test can load it. The step logic (`startRun`, `advance`) lives there too, so the page and the test run the same code.
