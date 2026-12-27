// The star line at the moments people feel good: once per browser (localStorage radar-star-nudge,
// claimed through site.js), under the merge card's "Your card is ready" and in the tracker the first
// time an issue turns merged. Plus the quiet repo lines on home and /community/ and the PR template.
// The home and community pages are generated, so run `radar.py render` first (CI does).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { i18nSource } from "./i18n_source.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const REPO = "https://github.com/TanbirRamim/open-source-radar";

function chrome() {
  const window = { __radarChromeNoRun: true };
  vm.runInNewContext(read("../site/assets/site.js"), { window, URLSearchParams, Intl });
  return window.RadarChrome;
}
function tracker() {
  const context = {};
  vm.runInNewContext(read("../site/assets/tracker.js"), context);
  return context.RadarTracker;
}
function memoryStorage(initial = {}) {
  const items = { ...initial };
  return {
    items,
    getItem: (key) => (key in items ? items[key] : null),
    setItem: (key, value) => { items[key] = String(value); },
  };
}
function messages() {
  const context = {
    window: {}, navigator: { language: "en" }, localStorage: { getItem: () => null, setItem() {} },
    location: { reload() {} },
    document: { documentElement: {}, getElementById: () => null, querySelectorAll: () => [] },
  };
  vm.runInNewContext(i18nSource().replace("const messages = {", "const messages = globalThis.__m = {"), context);
  return context.__m;
}

// ---- The once-only helper ------------------------------------------------------------------------

test("no star line when the key is already set, by this page or any other", () => {
  const { claimStarNudge } = chrome();
  const storage = memoryStorage({ "radar-star-nudge": "shown" });
  assert.equal(claimStarNudge(storage), false);
  assert.equal(storage.items["radar-star-nudge"], "shown");
});

test("the key is set the first time a line shows, so the second ask is refused", () => {
  const { claimStarNudge, STAR_NUDGE_KEY } = chrome();
  assert.equal(STAR_NUDGE_KEY, "radar-star-nudge");
  const storage = memoryStorage();
  assert.equal(claimStarNudge(storage), true);
  assert.equal(storage.items["radar-star-nudge"], "shown");
  assert.equal(claimStarNudge(storage), false);
});

test("blocked or missing storage never shows a line", () => {
  const { claimStarNudge } = chrome();
  assert.equal(claimStarNudge(null), false);
  assert.equal(claimStarNudge({ getItem() { throw new Error("blocked"); } }), false);
  assert.equal(claimStarNudge({ getItem: () => null, setItem() { throw new Error("quota"); } }), false);
});

// ---- The merged trigger (tracker.js) -------------------------------------------------------------

test("the merged trigger fires on a move to merged, and with the key it fires once", () => {
  const { newlyMerged } = tracker();
  const { claimStarNudge } = chrome();
  const a = "https://github.com/o/r/issues/1";
  const b = "https://github.com/o/r/issues/2";
  const start = { [a]: { status: "pr" }, [b]: { status: "claimed" } };
  const firstMerge = { [a]: { status: "merged" }, [b]: { status: "claimed" } };
  const secondMerge = { [a]: { status: "merged" }, [b]: { status: "merged" } };
  assert.equal(newlyMerged(start, start), false, "no change");
  assert.equal(newlyMerged(start, firstMerge), true);
  assert.equal(newlyMerged(firstMerge, firstMerge), false, "a reload with the same list");
  assert.equal(newlyMerged(firstMerge, secondMerge), true, "a second issue merging is a transition too");

  const storage = memoryStorage();
  const shown = [[start, firstMerge], [firstMerge, firstMerge], [firstMerge, secondMerge]]
    .filter(([before, after]) => newlyMerged(before, after) && claimStarNudge(storage));
  assert.equal(shown.length, 1, "one line, at the first merge");
});

test("imports, done by hand and broken lists never trigger it", () => {
  const { newlyMerged } = tracker();
  const a = "https://github.com/o/r/issues/1";
  assert.equal(newlyMerged({}, { [a]: { status: "merged" } }), false, "arrived already merged");
  assert.equal(newlyMerged({ [a]: { status: "pr" } }, { [a]: { status: "pr", done: true } }), false, "done is not merged");
  assert.equal(newlyMerged(null, { [a]: { status: "merged" } }), false);
  assert.equal(newlyMerged({ [a]: { status: "pr" } }, "nope"), false);
});

// ---- The merge card -----------------------------------------------------------------------------

test("both merge cards carry the hidden star line with the repo link, the note and Dismiss", () => {
  for (const page of ["../site/first-pr/index.html", "../site/contributor/index.html"]) {
    const html = read(page);
    const card = html.match(/<section class="merge-card"[\s\S]*?<\/section>/)?.[0];
    assert.ok(card, page);
    const line = card.match(/<p class="star-nudge mc-star" id="mc-star" hidden>[\s\S]*?<\/p>/)?.[0];
    assert.ok(line, `${page} star line`);
    assert.ok(card.indexOf('id="mc-status"') < card.indexOf('id="mc-star"'), "right under the status line");
    assert.match(line, new RegExp(`data-i18n-html="starNudge.merged">Radar is built by people like\\s+you\\. A <a href="${REPO}">star</a>`));
    assert.match(line, /data-i18n="starNudge.never">Starring is never needed for a claim, review or merge\.</);
    assert.match(line, /<button type="button" class="link-button" id="mc-star-dismiss" data-i18n="starNudge.dismiss">Dismiss<\/button>/);
  }
});

test("merge-card.js shows the line only on a card the visitor just made, through the shared key", () => {
  const js = read("../site/assets/merge-card.js");
  assert.match(js, /say\(`Merged on \$\{formatDay\(info\.mergedAt\)\}\. Your card is ready\.`\);\n    if \(!quiet\) offerStar\(\);/);
  assert.match(js, /window\.RadarChrome\?\.claimStarNudge\?\.\(local\)/);
  assert.match(js, /getElementById\("mc-star-dismiss"\)/);
  assert.doesNotMatch(js, /radar-star-nudge/, "the key lives in site.js only");
});

// ---- Home, community, the PR template, strings ---------------------------------------------------

test("home has one quiet open source line by the contributor wall, and no star ask in the hero", () => {
  const home = read("../site/index.html");
  const hero = home.match(/<section class="hero wrap"[\s\S]*?<\/section>/)?.[0];
  assert.ok(hero);
  const crowd = hero.match(/<figcaption class="crowd-cap"[\s\S]*?<\/figcaption>/)?.[0];
  assert.match(crowd, new RegExp(`<p class="crowd-code" data-i18n-html="home.openSource">Radar is open source\\. <a href="${REPO}">See the code on GitHub</a></p>`));
  assert.doesNotMatch(hero.replace(/<header[\s\S]*?<\/header>/, ""), /\bstar\b/i);
});

test("community has one plain star line right after step 3 of Help build Radar", () => {
  const page = read("../site/community/index.html");
  const join = page.match(/<section class="wrap section" id="contribute"[\s\S]*?<\/section>/)?.[0];
  assert.ok(join);
  assert.match(join, /<\/ol>\s*<p class="cm-star" data-i18n-html="community.star">If Radar helped you, a <a href="[^"]+">star on GitHub<\/a>/);
  assert.equal((join.match(/class="cm-star"/g) || []).length, 1);
});

test("the PR template shows the star sentence as its visible last line", () => {
  const template = read("../.github/pull_request_template.md").trimEnd();
  const last = template.split("\n").at(-1);
  assert.equal(last, "If Radar helped you, a star helps other newcomers find it. Totally optional, it has nothing to do with reviews or merging.");
  assert.doesNotMatch(template, /<!--[^>]*star/);
});

test("every new string is in all 17 locales, links the repo where it should, and has no em dash", () => {
  const all = messages();
  assert.equal(Object.keys(all).length, 17);
  for (const [locale, table] of Object.entries(all)) {
    for (const key of ["starNudge.merged", "home.openSource", "community.star"]) {
      assert.ok(table[key], `${locale} ${key}`);
      assert.match(table[key], new RegExp(`<a href="${REPO}">[^<]+</a>`), `${locale} ${key} links the repo`);
    }
    for (const key of ["starNudge.never", "starNudge.dismiss"]) assert.ok(table[key], `${locale} ${key}`);
    for (const key of ["starNudge.merged", "starNudge.never", "home.openSource", "community.star"]) {
      assert.doesNotMatch(table[key], /—/, `${locale} ${key}`);
      if (locale !== "en") assert.notEqual(table[key], all.en[key], `${locale} ${key} is translated`);
    }
  }
});
