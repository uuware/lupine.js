import { WebConfig } from 'lupine.web';
import {
  insertSettingGroups,
  insertSettingItems,
  SettingGroup,
  SettingItem,
  SettingsPage,
} from './admin-setting-props';

const cfgGroups: SettingGroup[] = [
  {
    groupName: 'CMS Settings',
    items: [
      {
        label: 'Languages',
        type: 'text',
        name: 'siteLangs',
        tip: 'Languages separated by commas. Format: code:title,code:title. First is default language. Example: en:English,cn:Chinese,ja:Japanese',
      },
      { label: 'Maintenance Mode', type: 'checkbox', name: 'cmsMaintenanceMode' },
      { label: 'Maintenance Message', type: 'html', name: 'cmsMaintenanceMsg' },
    ],
  },
  {
    groupName: 'Paging Settings',
    items: [{ label: 'Page Limit', type: 'number', name: 'pageLimit' }],
  },
  {
    groupName: 'Email Sending Info',
    items: [
      { label: 'Email address shown on the site', type: 'text', name: 'siteEmail', tip: 'Every visitor can read it. The address that gets the mails of the site is in API settings.' },
      { label: 'Website Url', type: 'text', name: 'siteUrl' },
    ],
  },
];

export const settingWebInsertGroup = (groups: SettingGroup[], beforeGroupName?: string) =>
  insertSettingGroups(cfgGroups, groups, beforeGroupName);

export const settingWebInsertGroupItem = (targetGroupName: string, items: SettingItem[], beforeItemName?: string) =>
  insertSettingItems(cfgGroups, targetGroupName, items, beforeItemName);

export const AdminWebSettingPage = () =>
  SettingsPage({ title: 'Web settings', api: 'web', groups: cfgGroups, onSaved: () => WebConfig.init(true) });
