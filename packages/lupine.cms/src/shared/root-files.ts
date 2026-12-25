/**
 * Files that speak for the domain: .html runs scripts; .xml and the .json of .well-known show who owns it or which apps
 * open its links (BingSiteAuth.xml, assetlinks.json, apple-app-site-association). Only devadmin writes them.
 */
export const devFile = (name: string) => /\.(html|xml)$/.test(name) || /^\.well-known\/.*\.json$/.test(name);
