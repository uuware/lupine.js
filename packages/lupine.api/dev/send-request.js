const sanitizeUrlForLog = (rawUrl) => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.searchParams.has('t')) {
      parsed.searchParams.set('t', '***');
    }
    return parsed.toString();
  } catch {
    return String(rawUrl).replace(/([?&]t=)[^&]*/gi, '$1***');
  }
};

exports.sendRequest = async (url, waitSeconds, fetchOptions = {}) => {
  try {
    // need node 18+
    const timeoutMs = (waitSeconds > 0 ? waitSeconds : 5) * 1000;
    const ret = await fetch(url, {
      ...fetchOptions,
      signal: AbortSignal.timeout(timeoutMs),
    });
    waitSeconds > 0 && (await new Promise((r) => setTimeout(r, waitSeconds * 1000)));
    return ret;
  } catch (err) {
    console.error(`sendRequest ${sanitizeUrlForLog(url)} failed: ${err.message}`);
  }
};
