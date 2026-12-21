/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Which draft of the download page to build: a, b or c. */
  readonly PUBLIC_DOWNLOAD_CONCEPT?: string;
}
