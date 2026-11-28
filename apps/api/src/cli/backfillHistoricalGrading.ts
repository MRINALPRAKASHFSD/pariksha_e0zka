import "../config/env.js";
import { disconnectPrisma } from "../lib/prisma.js";
import { backfillHistoricalExamGrading } from "../services/examGrading.js";

function parseArgs(argv: string[]) {
  let dryRun = false;
  let examId: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--exam-id" && argv[i + 1]) {
      examId = argv[++i]!.trim();
    }
  }
  return { dryRun, examId };
}

export async function runBackfillHistoricalGradingCli(argv: string[]): Promise<void> {
  const args = parseArgs(argv);
  try {
    const report = await backfillHistoricalExamGrading({
      dryRun: args.dryRun,
      examId: args.examId,
      actorId: null,
      actorRole: "ADMIN",
    });
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error("[pariksha] Historical grading backfill failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await disconnectPrisma();
  }
}

const isEntrypoint = process.argv[1]?.includes("backfillHistoricalGrading");
if (isEntrypoint) {
  void runBackfillHistoricalGradingCli(process.argv.slice(2));
}
