/** Shared by zod validators and Mongoose schemas so both sides enforce the same rules. */

/** Lowercase kebab-case, e.g. "checkout-api". */
export const SERVICE_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SERVICE_NAME_MAX = 63;

/** Abbreviated or full git SHA, lowercase hex. */
export const COMMIT_SHA_RE = /^[0-9a-f]{7,40}$/;

/** True for absolute http:// or https:// URLs only. */
export function isHttpUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === 'http:' || protocol === 'https:';
}
