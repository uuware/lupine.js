// const request = require('request');
import { Logger } from '../lib';
import { HostToPathProps } from '../models';

const logger = new Logger('HostToPath');
export class HostToPath {
  static props: HostToPathProps[] = [];

  // this should be initialized before any request
  static setHostToPathList(props: HostToPathProps[]) {
    this.props = props;
  }

  static findHostPath(host: string): HostToPathProps | undefined {
    const normalizedHost = (host || '').trim().toLowerCase();
    for (const entry of this.props) {
      if (entry.webPath && entry.hosts.some((h) => h.trim().toLowerCase() === normalizedHost)) {
        logger.debug(`Found ${normalizedHost} in `, entry.hosts);
        return entry;
      }
    }
    for (const entry of this.props) {
      for (const rawDomain of entry.hosts) {
        const domain = rawDomain.trim().toLowerCase();
        if (!domain) continue;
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
