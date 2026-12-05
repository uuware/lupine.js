/** backgroundColor -> background-color */
export const camelToHyphens = (name: string) => name.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
