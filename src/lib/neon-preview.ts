export function isNeonStaging() {
  return process.env.NULLYSH_NEON_STAGING === "1";
}

export function isNeonPreview() {
  return isNeonStaging() || (process.env.NODE_ENV === "development" && Boolean(process.env.NULLYSH_NEON_PREVIEW_TOKEN));
}
