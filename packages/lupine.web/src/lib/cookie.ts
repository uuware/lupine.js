export const setCookie = (
  name: string,
  value: string,
  expireDays = 365,
  path?: string,
  domain?: string,
  secure?: string,
  sameSite: 'Lax' | 'Strict' | 'None' = 'Lax'
) => {
  const expires = new Date(new Date().getTime() + expireDays * 24 * 3600000);
  document.cookie =
    name +
    '=' +
    encodeURIComponent(value) +
    ';expires=' +
    expires.toUTCString() +
    ';path=' +
    (path ? path : '/') +
    (domain ? ';domain=' + domain : '') +
    (sameSite ? ';SameSite=' + sameSite : '') +
    (secure ? ';secure' : '');
};

export const getCookie = (key: string) => {
  const cookies = document.cookie.split(';');
  for (let i = 0; i < cookies.length; i++) {
    const c = cookies[i].trim();
    if (c.substring(0, key.length + 1) == key + '=') {
      const raw = c.substring(key.length + 1);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
};

export const clearCookie = (name: string, path?: string, domain?: string, secure?: string) => {
  document.cookie =
    name +
    '=;expires=Fri, 02-Jan-1970 00:00:00 GMT' +
    ';path=' +
    (path ? path : '/') +
    (domain ? ';domain=' + domain : '') +
    (secure ? ';secure' : '');
};

// convinent but not good for tree-shaking
export const cookie = { set: setCookie, get: getCookie, clear: clearCookie };
