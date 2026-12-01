// A headless-browser smoke test of the DCS frontend.
//
// Usage: node etc/smoke-test.mjs <frontend-url> [screenshot-dir]
//
// The frontend must be able to reach a running DCS (set REACT_APP_DCS_SERVICE_URL
// when the frontend is served by the dev server).
//
// Requests to public search engines (eTools, PubMed) are answered with the
// fixtures bundled with the application, so that the test does not query
// (and get blocked by) the live services. Set SMOKE_LIVE=true to let these
// requests through.
//
// Set SMOKE_IGNORE to a regular expression to ignore matching console errors.
//
// The test avoids selectors specific to the UI component library, so that it
// survives library upgrades.
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../app/src/carrot2/service/sources"
);
const examplesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../app/public/workbench/examples"
);

const base = (process.argv[2] || "http://localhost:3000/").replace(/#.*$/, "");
const shots = process.argv[3];
if (shots) {
  mkdirSync(shots, { recursive: true });
}

const browser = await chromium.launch({
  channel: process.env.SMOKE_BROWSER_CHANNEL || "chrome"
});
const context = await browser.newContext({
  viewport: { width: 1400, height: 900 },
  acceptDownloads: true,
  colorScheme: "light"
});
if (process.env.SMOKE_LIVE !== "true") {
  const cors = { "Access-Control-Allow-Origin": "*" };
  const fixture = name => readFileSync(join(fixturesDir, name), "utf8");
  await context.route(/^https:\/\/www\.etools\.ch\//, route =>
    route.fulfill({
      headers: cors,
      contentType: "application/json",
      body: fixture("etools.result.json")
    })
  );
  await context.route(/eutils\.ncbi\.nlm\.nih\.gov.*\/esearch\.fcgi/, route =>
    route.fulfill({
      headers: cors,
      contentType: "application/json",
      body: fixture("pubmed.esearch.result.json")
    })
  );
  const { xml } = await import(
    join(fixturesDir, "pubmed.efetch.result.xml.js")
  );
  await context.route(/eutils\.ncbi\.nlm\.nih\.gov.*\/efetch\.fcgi/, route =>
    route.fulfill({ headers: cors, contentType: "text/xml", body: xml })
  );
}

const page = await context.newPage();
page.setDefaultTimeout(20000);

// Console errors and warnings matching this pattern are not treated as failures.
const ignored = process.env.SMOKE_IGNORE
  ? new RegExp(process.env.SMOKE_IGNORE)
  : null;

const problems = [];
page.on("pageerror", e => problems.push(`page error: ${e.message}`));
page.on("console", m => {
  const text = m.text();
  const isProblem =
    m.type() === "error" || (m.type() === "warning" && /\[mobx/i.test(text));
  if (isProblem && !(ignored && ignored.test(text))) {
    problems.push(`console ${m.type()}: ${text.slice(0, 500)}`);
  }
});

const failures = [];
let stepCount = 0;
const step = async (name, fn) => {
  stepCount++;
  const before = problems.length;
  try {
    await fn();
    if (problems.length > before) {
      throw new Error(problems.slice(before).join("; "));
    }
    console.log(`ok    ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(
      `FAIL  ${name}\n      ${e.message.split("\n").join("\n      ")}`
    );
  }
  if (shots) {
    const file = `${String(stepCount).padStart(2, "0")}-${name.replace(
      /[^a-z0-9]+/gi,
      "-"
    )}.png`;
    await page.screenshot({ path: join(shots, file) }).catch(() => {});
  }
};

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const go = async hash => {
  await page.goto(base + "#" + hash);
};

// Waits for search and clustering started by the last action to complete.
const settle = async () => {
  const loading = () => document.querySelectorAll(".Loading.visible").length;
  await page
    .waitForFunction(`(${loading})() > 0`, null, { timeout: 2000 })
    .catch(() => {});
  await page.waitForFunction(`(${loading})() === 0`);
};

// The workbench shares the active cluster view with the search app, so it
// may open with a visualization. Switches the workbench to the cluster list.
const goToWorkbenchClusterList = async () => {
  await go("/workbench");
  const listTab = page.locator(".WorkbenchApp div[data-tab-id='folders']");
  await listTab.first().waitFor();
  await listTab.first().click();
};

const waitForCount = async (selector, min) => {
  await page.waitForFunction(
    ([s, m]) => document.querySelectorAll(s).length >= m,
    [selector, min]
  );
  return page.locator(selector).count();
};

// Waits until a visualization canvas of non-trivial size is mostly covered
// with opaque, multi-colored content and the picture has stopped changing.
const waitForPaintedCanvas = async () => {
  const fingerprint = () =>
    page.evaluate(() => {
      let best = null;
      for (const c of document.querySelectorAll("canvas")) {
        if (c.width < 200 || c.height < 200 || c.offsetParent === null) {
          continue;
        }
        try {
          const data = c
            .getContext("2d")
            .getImageData(0, 0, c.width, c.height).data;
          const colors = new Set();
          let opaque = 0;
          let total = 0;
          let hash = 0;
          for (let i = 0; i < data.length; i += 4 * 101) {
            total++;
            if (data[i + 3] > 200) {
              opaque++;
              const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
              colors.add(color);
              hash = (hash * 31 + color) | 0;
            }
          }
          const coverage = opaque / total;
          if (!best || coverage > best.coverage) {
            best = { coverage, colors: colors.size, hash };
          }
        } catch (e) {
          // Ignore, try the next one.
        }
      }
      return best;
    });

  const deadline = Date.now() + 20000;
  let previous = null;
  while (Date.now() < deadline) {
    const current = await fingerprint();
    if (
      current &&
      current.coverage > 0.5 &&
      current.colors > 16 &&
      previous &&
      previous.hash === current.hash
    ) {
      return;
    }
    previous = current;
    await page.waitForTimeout(500);
  }
  throw new Error(
    `Visualization canvas not painted: ${JSON.stringify(previous)}`
  );
};

const query = "data mining";

await step("start page", async () => {
  await go("/");
  await page.locator(".SearchForm input").first().waitFor();
  assert((await page.title()).length > 0, "Empty page title.");
});

await step("search from start page", async () => {
  await page.locator(".SearchForm input").first().fill(query);
  await page.locator(".SearchForm button[type=submit]").click();
  await page.waitForFunction(() =>
    /#\/search\/[^/]+\/[^/]+/.test(location.hash)
  );
  await waitForCount("a.Result", 20);
});

await step("cluster list", async () => {
  await go(`/search/web/${encodeURIComponent(query)}/folders`);
  await settle();
  const clusters = await waitForCount(".ClusterList .TopCluster", 5);
  const results = await waitForCount("a.Result", 20);
  console.log(`      ${clusters} clusters, ${results} results`);
});

await step("cluster selection", async () => {
  const summary = page.locator(".ClusterSelectionSummary");
  const before = await summary.innerText();
  await page.locator(".ClusterList .TopCluster .labels").first().click();
  await page.waitForFunction(
    b => document.querySelector(".ClusterSelectionSummary")?.innerText !== b,
    before
  );
});

await step("treemap", async () => {
  await go(`/search/web/${encodeURIComponent(query)}/treemap`);
  await waitForPaintedCanvas();
});

await step("pie chart", async () => {
  await go(`/search/web/${encodeURIComponent(query)}/pie-chart`);
  await waitForPaintedCanvas();
});

await step("theme switch persists", async () => {
  const isDark = () =>
    page.evaluate(() => document.body.classList.contains("dark"));
  const before = await isDark();
  await page.locator(".ThemeSwitch label").click();
  await page.waitForFunction(
    b => document.body.classList.contains("dark") !== b,
    before
  );
  await page.reload();
  await page.locator(".ThemeSwitch").waitFor();
  await page.waitForTimeout(500);
  assert((await isDark()) !== before, "Theme not restored after reload.");
  await page.locator(".ThemeSwitch label").click();
  await page.waitForFunction(
    b => document.body.classList.contains("dark") === b,
    before
  );
});

await step("about page", async () => {
  await go("/about");
  await page.locator(".VersionInfo").waitFor();
  const text = await page.locator(".VersionInfo").innerText();
  assert(/version:\s*\S+/.test(text), `Unexpected version info: ${text}`);
  assert(!/undefined/.test(text), `Undefined version info: ${text}`);
});

await step("workbench clustering", async () => {
  await goToWorkbenchClusterList();
  const queryInput = page.locator(".AppSideMain input[type=text]").first();
  await queryInput.waitFor();
  await queryInput.fill(query);
  await page.getByRole("button", { name: "Cluster", exact: true }).click();
  await waitForCount(".ClusterList .TopCluster", 5);
  await waitForCount("a.Result", 20);
});

await step("workbench export", async () => {
  const exportButtons = page.getByRole("button", {
    name: "Export",
    exact: true
  });
  await exportButtons.first().click();
  await page.getByRole("button", { name: "Excel", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportButtons.last().click()
  ]);
  assert(
    /\.(xlsx|json|csv|ods)$/.test(download.suggestedFilename()),
    `Unexpected download: ${download.suggestedFilename()}`
  );
  console.log(`      downloaded ${download.suggestedFilename()}`);
});

await step("pubmed search", async () => {
  await go(`/search/pubmed/${encodeURIComponent("immunization")}/folders`);
  await settle();
  await waitForCount("a.Result", 10);
  assert(
    /#\/search\/pubmed\//.test(page.url()),
    `Unexpected location: ${page.url()}`
  );
  await waitForCount(".ClusterList .TopCluster", 3);
});

await step("search state shared with workbench", async () => {
  const pubmedQuery = "immunization";
  const appLink = app => page.locator(`a[href='#/${app}']`).first();

  // The workbench takes over the source and query of the search app.
  await appLink("workbench").click();
  const selects = page.locator(".WorkbenchSourceAlgorithm select");
  await selects.first().waitFor();
  const source = await selects.first().inputValue();
  assert(source === "pubmed", `Unexpected workbench source: ${source}`);
  const queryInput = page.locator(".AppSideMain input[type=text]:visible");
  const workbenchQuery = await queryInput.first().inputValue();
  assert(
    workbenchQuery === pubmedQuery,
    `Unexpected workbench query: ${workbenchQuery}`
  );
  await waitForCount("a.Result", 10);

  // The search app continues with the search made in the workbench.
  await selects.first().selectOption("web");
  await queryInput.first().fill(query);
  await page.getByRole("button", { name: "Cluster", exact: true }).click();
  await settle();
  await appLink("search").click();
  await page.waitForFunction(
    q =>
      decodeURIComponent(window.location.hash).startsWith(`#/search/web/${q}/`),
    query
  );
  const searchQuery = await page
    .locator(".SearchForm input")
    .first()
    .inputValue();
  assert(searchQuery === query, `Unexpected search app query: ${searchQuery}`);
  await waitForCount("a.Result", 20);
});

await step("result list settings", async () => {
  await go(`/search/web/${encodeURIComponent(query)}/folders`);
  await settle();
  await waitForCount("a.Result", 20);
  const clustersInResults = () => page.locator(".ResultClusters").count();
  const before = await clustersInResults();
  await page.locator("button[title='Result list settings']").click();
  await page.getByText("Show clusters to which results belong").click();
  await page.waitForFunction(
    b => document.querySelectorAll(".ResultClusters").length > 0 !== b,
    before > 0
  );
  await page.getByText("Show clusters to which results belong").click();
  await page.waitForFunction(
    b => document.querySelectorAll(".ResultClusters").length > 0 === b,
    before > 0
  );
  await page.getByText("Show search rank").click();
  await page.getByText("Show search rank").click();
  await page.keyboard.press("Escape");
});

await step("cluster list next to treemap", async () => {
  await go(`/search/web/${encodeURIComponent(query)}/treemap`);
  await waitForPaintedCanvas();
  const visible = () =>
    page.locator(".VisualizationWithList.ListVisible").count();
  const before = await visible();
  const toggle = page.locator(
    "[data-tool-id='treemap.showClusterList'] button"
  );
  await toggle.click();
  await page.waitForFunction(
    b =>
      document.querySelectorAll(".VisualizationWithList.ListVisible").length !==
      b,
    before
  );
  await toggle.click();
});

await step("workbench settings", async () => {
  await goToWorkbenchClusterList();
  const selects = page.locator(".WorkbenchSourceAlgorithm select");
  await selects.nth(1).waitFor();
  const settingCount = () =>
    page.locator(".AppSideMain .Setting:visible").count();

  // Switch the algorithm back and forth, if there is more than one. Builds
  // with a different set of algorithms, such as Lingo3G, may have just one.
  const algorithm = await selects.nth(1).inputValue();
  const other = await selects
    .nth(1)
    .locator("option")
    .evaluateAll(
      (opts, current) => opts.map(o => o.value).find(v => v !== current),
      algorithm
    );
  if (other !== undefined) {
    await selects.nth(1).selectOption(other);
    await page.waitForTimeout(500);
    await selects.nth(1).selectOption(algorithm);
    await page.waitForTimeout(500);
  } else {
    console.log(`      single algorithm: ${algorithm}`);
  }

  // Advanced settings add more settings.
  const basic = await settingCount();
  await page.locator("button[title='Show advanced settings']").click();
  await page.waitForFunction(
    b =>
      document.querySelectorAll(".AppSideMain .Setting").length !== b || true,
    basic
  );
  await page.waitForTimeout(500);
  const advanced = await settingCount();
  assert(
    advanced > basic,
    `Advanced settings not shown: ${basic} vs ${advanced}`
  );
  await page.locator("button[title='Show advanced settings']").click();

  // Setting search narrows down the list of settings.
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByPlaceholder("parameter name").fill("cluster count");
  await page.waitForTimeout(1000);
  const filtered = await settingCount();
  assert(
    filtered > 0 && filtered < basic,
    `Setting search failed: ${filtered} of ${basic}`
  );
  await page.getByPlaceholder("parameter name").fill("");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.waitForTimeout(500);

  // Fold and expand all groups.
  const fold = page.locator("button[title$='all setting groups']");
  await fold.click();
  await page.waitForTimeout(300);
  await fold.click();
  await page.waitForTimeout(300);

  // Change a boolean and a numeric setting, then recluster.
  const checkbox = page
    .locator(".AppSideMain .BooleanSetting:visible input[type=checkbox]")
    .first();
  const checked = await checkbox.isChecked();
  await checkbox.dispatchEvent("click");
  assert((await checkbox.isChecked()) !== checked, "Checkbox did not toggle.");
  await checkbox.dispatchEvent("click");
  const numeric = page
    .locator(".AppSideMain .NumericSetting:visible input[type=text]")
    .first();
  await numeric.fill("10");
  await numeric.press("Enter");

  // Edit a label exclusion dictionary.
  const exclusions = page.locator(".AppSideMain textarea:visible").first();
  await exclusions.fill("data *\nmining");
  assert(
    (await exclusions.inputValue()).includes("mining"),
    "Exclusions not updated."
  );

  await page.getByRole("button", { name: "Cluster", exact: true }).click();
  await waitForCount(".ClusterList .TopCluster", 3);
  await page.locator("button[title='Reset all settings to defaults']").click();
  await page.waitForTimeout(300);
  assert((await exclusions.inputValue()) === "", "Settings not reset.");
});

await step("workbench local file", async () => {
  await goToWorkbenchClusterList();
  const selects = page.locator(".WorkbenchSourceAlgorithm select");
  await selects.first().waitFor();
  const original = await selects.first().inputValue();
  await selects.first().selectOption("file");
  for (const example of [
    "serverfault.json",
    "seattle.xml",
    "serverfault.xlsx"
  ]) {
    await page
      .locator(".AppSideMain input[type=file]")
      .setInputFiles(join(examplesDir, example));
    await page.getByText(/\d+ documents loaded/).waitFor();
    await waitForCount(".FieldList input[type=checkbox]", 1);
    await page.getByRole("button", { name: "Cluster", exact: true }).click();
    await settle();
    await waitForCount(".ClusterList .TopCluster", 3);
    await waitForCount("a.Result", 5);
    console.log(
      `      ${example}: ${await page.locator("a.Result").count()} results`
    );
  }
  await selects.first().selectOption(original);
});

await browser.close();

if (failures.length > 0) {
  console.log(
    `\n${failures.length} of ${stepCount} steps failed: ${failures.join(", ")}`
  );
  process.exit(1);
} else {
  console.log(`\nAll ${stepCount} steps passed.`);
}
