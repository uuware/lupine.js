import {
  insertSettingGroups,
  insertSettingItems,
  SettingGroup,
  SettingItem,
  SettingsPage,
} from './admin-setting-props';

const cfgApiGroups: SettingGroup[] = [
  {
    groupName: 'Email Settings',
    items: [
      {
        label: 'Email Sender Type',
        type: 'select',
        name: 'sendEmailType',
        options: [
          { value: 'gmail', label: 'Gmail' },
          { value: 'qq', label: 'QQ' },
        ],
      },
      { label: 'Email Display Name', type: 'text', name: 'sendEmailUser' },
      { label: 'Email Auth User', type: 'text', name: 'sendEmailAuthUser' },
      { label: 'Email Auth Secret', type: 'password', name: 'sendEmailSecret' },
      { label: 'Gets the mails of the site', type: 'text', name: 'siteEmail', tip: 'Only the server knows it (the contact form …).' },
    ],
  },
];

export const settingApiInsertGroup = (groups: SettingGroup[], beforeGroupName?: string) =>
  insertSettingGroups(cfgApiGroups, groups, beforeGroupName);

export const settingApiInsertGroupItem = (targetGroupName: string, items: SettingItem[], beforeItemName?: string) =>
  insertSettingItems(cfgApiGroups, targetGroupName, items, beforeItemName);

export const AdminApiSettingPage = () => SettingsPage({ title: 'API settings', api: 'api', groups: cfgApiGroups });
