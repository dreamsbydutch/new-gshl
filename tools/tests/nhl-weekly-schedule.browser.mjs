import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "tailwindcss";
import puppeteer from "puppeteer-core";

const source = await fs.readFile(
  "src/components/schedule/NHLSchedule.tsx",
  "utf8",
);
const css = await postcss([
  tailwind({
    content: [{ raw: source, extension: "tsx" }],
    corePlugins: { preflight: true },
  }),
]).process("@tailwind base; @tailwind utilities;", { from: undefined });
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `import {createRoot} from "react-dom/client"; import {NHLSchedule} from "./src/components/schedule/NHLSchedule"; createRoot(document.querySelector("main")).render(<NHLSchedule />);`,
  },
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "fixtures",
      setup(b) {
        const stub = (filter, contents, loader = "tsx") => {
          b.onResolve({ filter }, (args) => ({
            path: args.path,
            namespace: "fixture",
          }));
          b.onLoad({ filter, namespace: "fixture" }, () => ({
            contents,
            loader,
            resolveDir: process.cwd(),
          }));
        };
        stub(
          /^next\/link$/,
          "export default ({prefetch, ...props}) => <a {...props} />",
        );
        stub(
          /\/player\/NHLLogo$/,
          'export const NHLLogo = ({team,size,className}) => <span className={className} style={{width:size,height:size,display:"inline-block",flexShrink:0}} aria-label={team.name+" logo"}>{team.name}</span>',
        );
        stub(
          /^@gshl-skeletons$/,
          "export const WeeklyScheduleSkeleton = () => <p>Loading</p>",
        );
        stub(
          /\/features\/useNHLScheduleData$/,
          `
      const team = abbrev => ({abbrev, placeName: {default: abbrev}});
      const game = (id,hour) => ({id, season:20262027, gameType:2, startTimeUTC:"2026-11-30T"+hour+":00:00Z",gameState:"FUT",gameScheduleState:"OK",awayTeam:team("TOR"),homeTeam:team("BOS")});
      export const useNHLScheduleData = () => ({week:{}, teams:["BOS","MTL","TOR"], data:{published:true,gameWeek:Array.from({length:7},(_,i)=>({date:new Date(Date.UTC(2026,10,30+i)).toISOString().slice(0,10), games:i===0?[game(2,"23"),game(1,"18")]:[]}))}, getMatchupHref:id=>"/nhl/matchup/"+id});
    `,
        );
      },
    },
  ],
});
const browser = await puppeteer.launch({
  executablePath:
    process.env.TV_TEST_BROWSER ||
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 1000 });
  await page.setContent('<main style="max-width:1600px;margin:auto"></main>');
  await page.addStyleTag({ content: css.css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.waitForSelector("section");
  const sections = await page.$$eval("section", (els) =>
    els.map((e) => ({
      x: e.offsetLeft,
      y: e.offsetTop,
      title: e.querySelector("h2").textContent,
    })),
  );
  assert.equal(sections.length, 7);
  assert.equal(new Set(sections.map((s) => s.y)).size, 1);
  assert.match(sections[0].title, /Monday/);
  assert.match(sections[6].title, /Sunday/);
  assert.deepEqual(
    await page.$$eval("section:first-child a", (els) =>
      els.map((e) => e.getAttribute("href")),
    ),
    ["/nhl/matchup/1", "/nhl/matchup/2"],
  );
  await page.screenshot({ path: "nhl-schedule-desktop.png", fullPage: true });
  await page.setViewport({ width: 390, height: 844 });
  assert.equal(
    new Set(await page.$$eval("section", (els) => els.map((e) => e.offsetLeft)))
      .size,
    1,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: "nhl-schedule-mobile.png", fullPage: true });
  await page.click('button[aria-pressed="false"]');
  await page.waitForSelector("table");
  assert.equal(await page.$$eval("thead th", (els) => els.length), 9);
  assert.equal(await page.$$eval("tbody tr", (els) => els.length), 3);
  assert.equal(
    await page.$eval("tbody th a", (e) => e.getAttribute("href")),
    "https://www.dailyfaceoff.com/teams/boston-bruins/line-combinations",
  );
  assert.equal(
    await page.$eval(
      "tbody th a",
      (e) => getComputedStyle(e).textDecorationLine,
    ),
    "none",
  );
  const rows = await page.$$eval("tbody tr", (els) =>
    els.map((e) => e.textContent),
  );
  assert.match(rows[0], /vs.*TOR/);
  assert.match(rows[2], /@.*BOS/);
  assert.equal(
    await page.$eval(
      "tbody tr:nth-child(2)",
      (e) => e.querySelectorAll("td a").length,
    ),
    0,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  assert.equal(
    await page.$eval('[role="region"]', (e) => e.scrollWidth <= e.clientWidth),
    true,
  );
  assert.equal(
    await page.$eval(
      "tbody tr:first-child th > a > span:last-child",
      (e) => getComputedStyle(e).position,
    ),
    "absolute",
  );
  assert.equal(
    await page.$eval(
      "tbody td a > span:last-child",
      (e) => getComputedStyle(e).display,
    ),
    "none",
  );
  const rowTeams = () =>
    page.$$eval("tbody th a", (els) =>
      els.map((e) => e.getAttribute("aria-label").split(" ")[0]),
    );
  await page.click("thead th:nth-child(2) button");
  assert.deepEqual(await rowTeams(), ["BOS", "TOR", "MTL"]);
  await page.click("thead th:last-child button");
  assert.deepEqual(await rowTeams(), ["BOS", "TOR", "MTL"]);
  assert.equal(
    await page.$eval(
      "tbody tr:first-child td:last-child",
      (e) => e.textContent,
    ),
    "2",
  );
  await page.click("thead th:last-child button");
  assert.deepEqual(await rowTeams(), ["MTL", "BOS", "TOR"]);
  await page.click("thead th:first-child button");
  assert.deepEqual(await rowTeams(), ["BOS", "MTL", "TOR"]);
  await page.screenshot({
    path: "nhl-schedule-teams-mobile.png",
    fullPage: true,
  });
  await page.setViewport({ width: 1440, height: 1000 });
  assert.equal(
    await page.$eval("table", (e) => e.getBoundingClientRect().width < 1000),
    true,
  );
  assert.notEqual(
    await page.$eval(
      "tbody a > span:last-child",
      (e) => getComputedStyle(e).display,
    ),
    "none",
  );
  await page.screenshot({ path: "nhl-schedule-teams.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log(
    "PASS: Monday-Sunday desktop columns, chronological games, mobile stacking, team opponents/off days, compact desktop width, and logo-only mobile cells.",
  );
} finally {
  await browser.close();
}
