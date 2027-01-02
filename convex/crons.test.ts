import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { WATCHED_CRONS } from "../src/lib/utils/features/health-usage";

for (const [enabled, scheduling] of [
  [undefined, undefined],
  ["false", undefined],
  ["true", undefined],
  ["true", "false"],
] as const) {
  void test(`cron registration with automation ${enabled ?? "unset"} and scheduling ${scheduling ?? "unset"}`, () => {
    const env = { ...process.env };
    delete env.GSHL_AUTOMATION_ENABLED;
    delete env.GSHL_SCHEDULED_FUNCTIONS_ENABLED;
    if (enabled !== undefined) env.GSHL_AUTOMATION_ENABLED = enabled;
    if (scheduling !== undefined)
      env.GSHL_SCHEDULED_FUNCTIONS_ENABLED = scheduling;
    // A fresh process exercises deployment-time registration for each setting.
    const output = execFileSync(
      process.execPath,
      ["--import", "tsx", "--input-type=module"],
      {
        cwd: fileURLToPath(new URL("../", import.meta.url)),
        env,
        input:
          'import crons from "./convex/crons.ts"; console.log(crons.export());',
        encoding: "utf8",
      },
    );
    const jobs = JSON.parse(output) as Record<
      string,
      { name: string; schedule: Record<string, number | string> }
    >;
    const shouldRegister = enabled === "true" && scheduling !== "false";
    assert.equal(Object.keys(jobs).length, shouldRegister ? 14 : 0);
    if (shouldRegister) {
      // The admin health page watches every registered cron at its interval.
      assert.deepEqual(
        WATCHED_CRONS.map((cron) => cron.fn as string).sort(),
        [...new Set(Object.values(jobs).map((job) => job.name))].sort(),
      );
      for (const { name, schedule } of Object.values(jobs))
        if (schedule.type === "interval")
          assert.equal(
            WATCHED_CRONS.find((cron) => cron.fn === name)?.every,
            schedule.minutes ?? Number(schedule.hours) * 60,
          );
      assert.ok(jobs["publish due GSHL Weekly editions"]);
      assert.ok(jobs["deliver due notifications"]);
      assert.ok(jobs["resolve due UFA offer groups"]);
      assert.ok(jobs["sync NHL player bios"]);
      assert.deepEqual(jobs["collect RotoWire player news"]?.schedule, {
        minutes: 10,
        type: "interval",
      });
      assert.deepEqual(jobs["deliver due notifications"]?.schedule, {
        minutes: 5,
        type: "interval",
      });
      // Exact timers or triggers do this work. Hourly runs recover missed ones.
      for (const name of [
        "resolve due UFA offer groups",
        "refresh open UFA offer odds",
        "publish due GSHL Weekly editions",
      ])
        assert.deepEqual(jobs[name]?.schedule, { hours: 1, type: "interval" });
    }
  });
}
