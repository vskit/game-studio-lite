import { replayReport, testProject } from "./index.js";

async function run() {
  const [command, input, option, output, ...extra] = process.argv.slice(2);
  if (!input || extra.length || !["run", "replay"].includes(command ?? "") ||
      (option !== undefined && (command !== "run" || option !== "--out" || !output))) {
    throw Error("用法：npm run tester -- run <项目目录> [--out <新报告.json>] 或 replay <报告.json>");
  }
  const run = command === "run" ? await testProject(input, output) : await replayReport(input);
  const { ok, passed, total, cases } = run.result;
  const reproduced = "reproduced" in run ? run.reproduced : undefined;
  const failures = cases.filter(c => !c.ok).map(c => ({
    name: c.name, assertion: c.result.ok ? undefined : c.result, difference: c.difference,
  }));
  console.log(JSON.stringify({ ok, passed, total, reproduced, failures, report: run.path }, null, 2));
  if (!ok || reproduced === false) process.exitCode = 1;
}

run().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
