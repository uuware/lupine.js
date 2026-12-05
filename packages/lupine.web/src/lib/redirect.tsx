import { onCleanup, onMount } from 'lupine.core';
import { refreshPage } from '../core/render';

/** Goes to url (after delaySeconds), showing title meanwhile. */
export const Redirect = ({ title = 'redirect...', url, delaySeconds = 0 }: { title?: string; url: string; delaySeconds?: number }) => {
  onMount(() => {
    const timer = setTimeout(() => refreshPage(url), delaySeconds * 1000);
    onCleanup(() => clearTimeout(timer));
  });
  return <div>{title}</div>;
};
