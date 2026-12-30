import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// A page only shows in a locale when that locale has every one of the page's keys; one missing key
// and the whole page falls back to English (pageT in i18n.js). So a page dictionary that is mostly
// translated but misses a key or two is the worst case: the work is done and nobody sees it. That is
// what happened to the home page when #1033 added three English-only keys.
const folder = new URL("../site/assets/i18n/pages/", import.meta.url);

function pageTables(name) {
  const context = { globalThis: {} };
  context.globalThis = context;
  vm.runInNewContext(readFileSync(new URL(name, folder), "utf8"), context);
  assert.equal(context.RadarI18nPages?.length, 1, `${name} pushes one table`);
  return context.RadarI18nPages[0];
}

const pages = readdirSync(folder).filter((name) => name.endsWith(".js")).sort();

test("a page translated into a locale has every key of the English table", () => {
  const gaps = [];
  for (const name of pages) {
    const tables = pageTables(name);
    const english = Object.keys(tables.en ?? {});
    for (const [locale, strings] of Object.entries(tables)) {
      if (locale === "en") continue;
      const have = english.filter((key) => Object.hasOwn(strings, key));
      // Below half, the page is not translated into this locale yet and shows in English on purpose.
      if (have.length * 2 <= english.length) continue;
      const missing = english.filter((key) => !Object.hasOwn(strings, key));
      if (missing.length) gaps.push(`${name} ${locale}: ${missing.join(", ")}`);
    }
  }
  assert.deepEqual(gaps, []);
});

test("the home page is translated into every site locale", () => {
  const tables = pageTables("home.js");
  const english = Object.keys(tables.en);
  const runtime = readFileSync(new URL("../site/assets/i18n.js", import.meta.url), "utf8");
  const supported = JSON.parse(runtime.match(/const SUPPORTED = (\[[^\]]*\]);/)[1]);
  for (const locale of supported) {
    assert.ok(tables[locale], `home.js has a ${locale} table`);
    assert.deepEqual(english.filter((key) => !Object.hasOwn(tables[locale], key)), [], `home.js ${locale}`);
  }
});
