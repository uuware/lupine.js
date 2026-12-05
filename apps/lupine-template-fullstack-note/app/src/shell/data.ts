import * as icons from 'lupine.core/icons';
/** sample content for the template pages (replace with API data) */
export const FEATURED = [
  { id: '1', title: 'Getting started', subtitle: 'Pages live in src/pages', color: '#1677ff' },
  { id: '2', title: 'Themes', subtitle: 'Light, dark and derived themes', color: '#7a5af8' },
  { id: '3', title: 'Everywhere', subtitle: 'iOS · Android · Web · Desktop', color: '#12b886' },
];

export const RECENT = [
  { id: '11', title: 'Quarterly report', when: '2 hours ago', icon: icons.file },
  { id: '12', title: 'Team photos', when: 'Yesterday', icon: icons.image },
  { id: '13', title: 'Release checklist', when: 'Monday', icon: icons.list },
];

export const MESSAGES = [
  { id: 'm1', from: 'Lupine', text: 'Welcome to Lupine Notes!', unread: true, when: '09:12' },
  { id: 'm2', from: 'Build bot', text: 'Web build finished in 18 s', unread: true, when: '08:40' },
  { id: 'm3', from: 'Ada', text: 'Can you review the new settings page?', unread: true, when: 'Yesterday' },
  { id: 'm4', from: 'Grace', text: 'Desktop app runs on Windows too.', unread: false, when: 'Monday' },
];
