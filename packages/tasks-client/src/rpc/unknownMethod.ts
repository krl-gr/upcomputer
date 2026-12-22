import { describeError } from "@t3tools/client-runtime/errors";

/**
 * A server without a method, such as another computer on an older version, rejects the call as
 * a defect naming the request tag it does not know.
 */
export const isUnknownMethodError = (error: unknown) =>
  describeError(error).detail?.includes("Unknown request tag") === true;
