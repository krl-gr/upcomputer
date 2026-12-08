import { type GT, type GTOptions, mFallback, msg } from "gt-i18n";

/** English `gt` for code and tests outside a GT provider; GT v12 ships only `mFallback`. */
export const gtFallback = ((first: TemplateStringsArray | GTOptions, ...holes: Array<unknown>) => {
  if (Array.isArray(first)) {
    return mFallback((msg as (...args: Array<unknown>) => string)(first, ...holes));
  }
  const tag = msg(first as GTOptions) as (...args: Array<unknown>) => string;
  return (strings: TemplateStringsArray, ...values: Array<unknown>) =>
    mFallback(tag(strings, ...values));
}) as GT;
