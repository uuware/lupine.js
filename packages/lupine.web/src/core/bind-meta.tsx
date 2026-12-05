// import { bindPageResetEvent } from '../core/page-reset-events';

import { setMeta } from 'lupine.core';
import { appData, getRequestContext } from './use-request-context';
// import { bindPageResetEvent } from '../core/page-reset-events';

export const setPageTitle = (title: string) => {
  getRequestContext().pageTitle = title;
};

export const getPageTitle = () => {
  return getRequestContext().pageTitle || appData.defaultPageTitle;
};

export const setDefaultPageTitle = (title: string) => {
  appData.defaultPageTitle = title;
};

/** A meta tag of the page: setMeta of lupine.core (name and content are text; undefined removes it). It was the html of
 * the tag as it is, which put a text from data into the head as html. */
export const addMetaDataTags = (key: string, value: string | undefined) => setMeta(key, value);

export const getMetaDataTags = () => {
  return Object.values(getMetaDataObject()).join('\n');
};

export const getMetaDataObject = () => {
  return getRequestContext().metaData;
};
