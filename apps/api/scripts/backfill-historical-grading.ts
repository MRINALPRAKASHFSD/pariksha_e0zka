import { runBackfillHistoricalGradingCli } from "../src/cli/backfillHistoricalGrading.js";

const isEntrypoint = process.argv[1]?.includes("backfill-historical-grading");
if (isEntrypoint) {
  void runBackfillHistoricalGradingCli(process.argv.slice(2));
}
