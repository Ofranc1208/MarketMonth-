/**
 * Zynava short aliases: DEV/test by default; explicit true opts in for prod;
 * ALLOW_DEV_COMPANY_ALIASES=false is a hard kill-switch.
 */
export function allowDevCompanyAliases(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (env.ALLOW_DEV_COMPANY_ALIASES === "false") return false;
  if (env.ALLOW_DEV_COMPANY_ALIASES === "true") return true;
  return env.NODE_ENV !== "production";
}
