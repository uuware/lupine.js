// The constants that lupine-build and lupine-native put into a bundle (they replace these names in the code), for
// pages of lupine.web and apps of lupine.native alike. process.env.NODE_ENV is the fourth.
declare global {
  /** lupine-native --variant=... ('' without it, and on the web) */
  const APP_VARIANT: string;
  /** "version" of the package.json of the app (of a native app; otherwise of web/package.json) */
  const APP_VERSION: string;
  /** lupineNative.build: the build number of the stores (1 without it) */
  const APP_BUILD: number;
}

/**
 * The names that lupine.js uses for what the user chose: the cookies of a web page (lupine.web, and the server reads
 * them to render the page) and the stored values of a native app (storage of lupine.native.core). An app on the web
 * uses the cookies, so the server renders the page with the same theme and language.
 */
export const AppKeys = {
  theme: 'theme',
  lang: 'lang',
  /** 'dark' or 'light': the system's, which a browser doesn't send; the web shell of lupine.native writes it */
  colorScheme: 'color-scheme',
} as const;
