---
name: pagespeed-insights-optimizer
description: "Measure a page with Lighthouse, find what holds back its Core Web Vitals, fix the largest causes in the code without changing how the page looks or works, and prove the gain with repeated runs. Use when the user wants a better PageSpeed Insights or Lighthouse score, or a faster LCP, INP, CLS or TBT."
---

# PageSpeed and Core Web Vitals

Measure, fix the largest cause, measure again. Keep a change only if the numbers improve.

## Rules

- Keep the design, the content, accessibility and SEO as they are. If a fix needs a visible change, ask first.
- One cause per change, so each gain or loss has a known reason.
- Compare medians of five runs from the same machine. A score moves by several points with no change at all, and the same page can score 75 on one machine and 98 on another.

## 1. Measure

Test a production build or the live page, never a development server. This needs Node 22.19 or later and Chrome.

```bash
mkdir -p lighthouse
for run in 1 2 3 4 5; do
  npx -y lighthouse@13 "https://example.com/" --only-categories=performance --output=json --output-path="lighthouse/before-$run.json" --chrome-flags="--headless=new" --quiet
done
```

This tests a mid-range phone, as PageSpeed Insights does first. For desktop, add `--preset=desktop` and use other file names. A report holds the page's address, its requests and a screenshot, so keep the folder out of version control.

Save this as `lighthouse/summary.mjs`. It prints the median of each metric, then what holds the median run back:

```js
import { readFileSync } from "node:fs";

const runs = process.argv
  .slice(2)
  .map((file) => JSON.parse(readFileSync(file, "utf8")));
const score = (run) => run.categories.performance.score;
runs.sort((a, b) => score(a) - score(b));
const median = runs[Math.floor(runs.length / 2)];

const middle = (values) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const metrics = [
  "largest-contentful-paint",
  "total-blocking-time",
  "cumulative-layout-shift",
  "first-contentful-paint",
  "speed-index",
];
console.log(
  `${median.finalDisplayedUrl}: score ${runs.map((run) => Math.round(score(run) * 100)).join(", ")}`,
);
for (const id of metrics) {
  const value = middle(runs.map((run) => run.audits[id].numericValue));
  console.log(
    `${id}: ${id.endsWith("shift") ? value.toFixed(3) : `${Math.round(value)} ms`}`,
  );
}

// Each saving as a share of what counts as good, so that time and layout shift compare.
const good = { LCP: 2500, FCP: 1800, TBT: 200, INP: 200, CLS: 0.1 };
const saving = (audit) =>
  Math.max(
    0,
    ...Object.entries(audit.metricSavings ?? {}).map(
      ([metric, value]) => value / good[metric],
    ),
  );
console.log("\nCauses in the median run, largest saving first:");
Object.values(median.audits)
  .filter(
    (audit) =>
      audit.score !== null &&
      audit.score < 1 &&
      audit.details &&
      !metrics.includes(audit.id),
  )
  .sort((a, b) => saving(b) - saving(a))
  .forEach((audit) =>
    console.log(
      `- ${audit.id}: ${audit.displayValue ?? audit.title} ${JSON.stringify(audit.metricSavings ?? {})}`,
    ),
  );
```

```bash
node lighthouse/summary.mjs lighthouse/before-*.json
```

Lighthouse does not score third-party scripts, so they are not in the list. Read `third-parties-insight` yourself. The details of a cause name the elements and files behind it, here for the largest paint:

```bash
node -e 'const run = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(JSON.stringify(run.audits[process.argv[2]].details, null, 2))' lighthouse/before-1.json lcp-breakdown-insight
```

### Real visitors

Lab runs do not show what visitors get. If the page has enough traffic, https://pagespeed.web.dev shows the last 28 days. Google fetches the address, so use this for public pages only. From a script this needs the user's own free API key, because requests without one share a quota that is usually used up:

```bash
curl -s "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https%3A%2F%2Fexample.com%2F&strategy=mobile&key=$PAGESPEED_API_KEY" | jq '.error.message // (.loadingExperience | {id, origin_fallback, metrics})'
```

`origin_fallback: true` means that the numbers are for the whole site, because the page itself has too few visits.

Good means that three of four visits have an LCP of at most 2.5 s, an INP of at most 200 ms and a CLS of at most 0.1. INP needs real clicks, so a lab run cannot show it. Total Blocking Time is the lab stand-in.

## 2. Find the cause in the code

| The run points to                                                                 | Look for                                                        | Usual fix                                                                                              |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `document-latency-insight`                                                        | redirects, a slow first byte, no compression                    | cache or prerender the page, link to the final address, turn on compression                            |
| `lcp-discovery-insight`                                                           | the main image is lazy-loaded, or found only by a script or CSS | put it in the HTML, remove `loading="lazy"`, add `fetchpriority="high"`                                |
| `lcp-breakdown-insight`                                                           | which part of the wait is longest                               | fix that part first; a long render delay usually means blocking CSS, JavaScript or a font              |
| `render-blocking-insight`                                                         | stylesheets and scripts in `<head>`                             | `defer` scripts, inline the small critical CSS, load the rest later                                    |
| `image-delivery-insight`                                                          | images larger than shown, or in old formats                     | `srcset` and `sizes`, AVIF or WebP                                                                     |
| `layout-shifts`, `cls-culprits-insight`, `unsized-images`                         | content that moves when an image, ad, banner or font arrives    | `width` and `height` or `aspect-ratio`, reserved space, a fallback font with matching metrics          |
| `unused-javascript`, `duplicated-javascript-insight`, `legacy-javascript-insight` | code the first view does not use                                | split by route, import on demand, drop the second copy of a library, raise the browser target          |
| `bootup-time`, `mainthread-work-breakdown`, `forced-reflow-insight`               | long tasks                                                      | do less before the first paint, break up long tasks, read layout before writing it                     |
| `third-parties-insight`                                                           | analytics, chat, tag managers                                   | load after interaction or when idle; ask before you remove one                                         |
| `cache-insight`                                                                   | static files with a short lifetime                              | `Cache-Control: public, max-age=31536000, immutable` for files with a hash in the name, and only those |
| `font-display-insight`                                                            | hidden text while a font loads                                  | `font-display: swap`, preload the one font the first view needs                                        |

Name the file and line behind each cause before you change anything.

## 3. Fix and measure again

For each cause, largest saving first:

1. Make the smallest change that removes it.
2. Run the project's own checks and look at the page on a phone-sized and a desktop screen.
3. Build, then repeat the five runs in the same way: same machine, same kind of build, nothing else running. Give each change its own files, such as `change-1-*.json`.
4. Keep the change if the median moved by more than the runs differ among themselves, and nothing else got worse. Otherwise revert it.
5. The runs of a change that you keep are the baseline for the next one.

Stop when the targets are met, or when two changes in a row bring nothing. Say so instead of adding complexity.

## 4. Report

| Metric | Before | After | Target |
| ------ | ------ | ----- | ------ |

Give medians and the spread of the runs. List each change with its file and its effect, what you tried and reverted, and what is left that needs a decision, such as a third-party script or a design change. If you measured a local build, say that the live numbers are still to be checked. Field data follows a release over about four weeks.
