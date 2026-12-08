export function isNeonStaging() {
  return process.env.NULLYSH_NEON_STAGING === "1";
}

export function isNeonProduction() {
  return process.env.NULLYSH_NEON_PRODUCTION === "1";
}

export function isHostedNeon() {
  return isNeonStaging() || isNeonProduction();
}

export function isNeonPreview() {
  return isHostedNeon() || (process.env.NODE_ENV === "development" && Boolean(process.env.NULLYSH_NEON_PREVIEW_TOKEN));
}
