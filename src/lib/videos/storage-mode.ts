export function isR2Disabled(): boolean {
  return process.env.NULLYSH_DISABLE_R2 === "1";
}
