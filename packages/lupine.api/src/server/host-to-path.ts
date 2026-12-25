// const request = require('request');
import { Logger } from '../lib';
import { strictHosts } from '../lib/utils/cookie-util';
import { HostToPathProps } from '../models';

const logger = new Logger('HostToPath');

/**
 * 'uuware.com/s' -> { host: 'uuware.com', path: '/s' }: an app at a path of a host (DOMAINS:<app>=uuware.com/s). The app
 * gets the requests of that path and below (/s, /s/..., not /shop); the host's other paths go to the app of the host.
 */
export const splitHostPath = (entry: string): { host: string; path: string } => {
  const value = entry.trim().toLowerCase();
  const slash = value.indexOf('/');
  if (slash < 0) return { host: value, path: '' };
  return { host: value.slice(0, slash), path: '/' + value.slice(slash + 1).replace(/^\/+|\/+$/g, '') };
};

const underPath = (url: string, prefix: string) => {
  const path = url.split(/[?#]/, 1)[0].toLowerCase();
  return path === prefix || path.startsWith(prefix + '/');
};

export class HostToPath {
  static props: HostToPathProps[] = [];

  // this should be initialized before any request
  static setHostToPathList(props: HostToPathProps[]) {
    this.props = props;
  }

  /** the app of a host; url: the path of the request, for the apps at a path of a host (host/path) */
  static findHostPath(host: string, url = ''): HostToPathProps | undefined {
    const normalizedHost = (host || '').trim().toLowerCase();
    // an app at a path of this host (the longest path first)
    let best: { entry: HostToPathProps; length: number } | undefined;
    for (const entry of this.props) {
      if (!entry.webPath) continue;
      for (const raw of entry.hosts) {
        const { host: h, path } = splitHostPath(raw);
        if (!path || path === '/' || !h || !(normalizedHost === h || (!strictHosts() && normalizedHost.endsWith('.' + h)))) continue;
        if (underPath(url, path) && (!best || path.length > best.length)) best = { entry, length: path.length };
      }
    }
    if (best) {
      logger.debug(`Found ${normalizedHost} ${url} in `, best.entry.hosts);
      return best.entry;
    }
    const hostsOf = (entry: HostToPathProps) => entry.hosts.filter((h) => !h.includes('/'));
    for (const entry of this.props) {
      if (entry.webPath && hostsOf(entry).some((h) => h.trim().toLowerCase() === normalizedHost)) {
        logger.debug(`Found ${normalizedHost} in `, entry.hosts);
        return entry;
      }
    }
    for (const entry of this.props) {
      for (const rawDomain of hostsOf(entry)) {
        // ('*.domain' says the same of the subdomains; for CORS it is the way to name them)
        const domain = rawDomain.trim().toLowerCase().replace(/^\*\./, '');
        if (!domain || (strictHosts() && !rawDomain.trim().startsWith('*.'))) continue;
        // if host is 'sub3.sub2.sub1.domain', it matches 'sub2.domain'
        if (entry.webPath && (normalizedHost === domain || normalizedHost.endsWith('.' + domain))) {
          logger.debug(`Found ${normalizedHost} in `, entry.hosts);
          return entry;
        }
      }
    }
    for (const entry of this.props) {
      if (entry.webPath && (entry.hosts.length === 0 || entry.hosts.includes('*'))) {
        logger.debug(`Not found ${normalizedHost} from any domains and use default app: ${entry.appName}`);
        return entry;
      }
    }
    return;
  }
}
