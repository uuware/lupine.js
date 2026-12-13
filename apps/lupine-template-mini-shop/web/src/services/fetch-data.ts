import { JsonObject } from 'lupine.web';

// fetchData of the admin pages (bindRenderPageFunctions). The pages come from the server of the API, so the address is
// the same (WEB.API_BASE_URL of .env is for the native apps), and the session is the httpOnly cookie _token, which the
// browser sends by itself.
export const baseUrl = (urlWithoutHost?: string) => urlWithoutHost || '';

export const fetchData = async (urlWithoutHost: string, postData?: string | JsonObject, returnRawResponse?: boolean, returnHeaders?: boolean) => {
  const url = baseUrl(urlWithoutHost);
  const keepData = typeof postData === 'string' || postData instanceof File || postData instanceof FormData || postData instanceof Blob;
  const option = {
    method: postData ? 'POST' : 'GET',
    credentials: 'include' as RequestCredentials,
    body: postData ? (keepData ? postData : JSON.stringify(postData)) : undefined,
  };
  try {
    const response = await fetch(url, option);
    if (returnRawResponse) {
      return response;
    }
    const text = await response.text();
    const headers: { [key: string]: string } = {};
    if (returnHeaders) {
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
    }
    try {
      const json = JSON.parse(text);
      return returnHeaders ? { json, headers } : { json };
    } catch (e) {
      return returnHeaders ? { text, headers } : { text };
    }
  } catch (e) {
    return { json: { status: 'error', error: e } };
  }
};
