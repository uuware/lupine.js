import { createSignal } from 'lupine.core';

const chinese: Record<string, string> = {
  Console: '控制台',
  Dashboard: '概览',

  Contents: '内容管理',
  'Virtual Albums': '虚拟相册',
  'Public Assets': '公共资源',

  DB: '数据库',
  'Table List': '表',
  'Create Tables': '创建表',
  'Run SQL': '运行 SQL',
  Backups: '备份',

  Test: '测试',
  'Test Themes': '测试主题',
  'Test CSS': '测试样式',
  'Test Component': '测试组件',
  'Test Animations': '测试动画',
  'Test Edit': '测试编辑',

  Access: '管理服务器',
  Release: '发布',
  Tokens: '管理令牌',

  'Server Info': '服务器信息',
  Status: '状态',
  Server: '服务器',
  Logs: '日志',
  'Audit Log': '审计记录',
  Files: '文件',
  Settings: '管理配置',
  'Web Settings': '网站设置',
  'API Settings': 'API设置',
  Shell: '命令终端',
  Maintenance: '维护',

  Help: '帮助',
  Demo: '演示',
  About: '关于',

  Home: '首页',
  Logout: '退出',
  Theme: '主题',
  Menu: '菜单',
  Username: '用户名',
  Password: '密码',
  Login: '登录',
  Welcome: '欢迎',
  'Please choose a page in the menu.': '请在菜单中选择页面。',
  Jobs: '定时任务',
  "Maintenance mode: visitors can't see the site": '维护中：访客看不到网站',
  By: '谁开的',
  Since: '开始',
  'Expected to end': '预计结束',
  'Ends by itself': '最晚自动结束',
};

const [isChinese, setIsChinese] = createSignal(false);
export const setAdminChinese = () => setIsChinese(true);

/** a text of the menu or the frame; the pages themselves are in English */
export const adminText = (text: string) => (isChinese() && chinese[text]) || text;
