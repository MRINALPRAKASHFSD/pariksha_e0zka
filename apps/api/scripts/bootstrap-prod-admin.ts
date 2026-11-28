import {
  bootstrapProductionAdmin,
  runBootstrapProductionAdminCli,
  validateProductionAdminPassword,
} from "../src/cli/bootstrapProdAdmin.js";

export { bootstrapProductionAdmin, validateProductionAdminPassword };

const isEntrypoint = process.argv[1]?.includes("bootstrap-prod-admin");
if (isEntrypoint) {
  void runBootstrapProductionAdminCli(process.argv.slice(2));
}
