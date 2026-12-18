// What visitors of a site see (the errors of fields, the answers of forms, the account forms, a page that isn't there), in
// Chinese: the keys of the code and their texts (the English of the code beside each). The designer has these too
// (i18n/zh-designer.ts has the rest). Another language: a copy of this file, translated, added with
// addCmsTexts('ja', jaSite) in the app and in the designer. A key that is missing shows the English.
import type { CmsTexts } from '../shared/i18n';

export const zhSite: CmsTexts = {
  error: {
    required: '必填', // Required
    type: '格式不对', // Not a valid value
    number: '不是数字', // Not a number
    int: '要整数', // Not a whole number
    too_long: '最多 {max} 个字', // At most {max} characters
    too_short: '至少 {min} 个字', // At least {min} characters
    too_small: '不能小于 {min}', // At least {min}
    too_big: '不能大于 {max}', // At most {max}
    email: '邮箱格式不对', // Not an email address
    url: '地址格式不对（https://…）', // Not an address (https://…)
    date: '日期格式不对', // Not a date
    option: '不在可选的值里', // Not one of the choices
    unique: '这个值已经有了', // There is one with this value already
    unknown: '没有这个字段', // No such field
    ref: '没有这条记录', // No such record
    same: '两次不一样', // Not the same
    format: '格式不对', // Not valid
  },
  form: {
    sign_in: '请先登录。', // Sign in first.
    wrong_login: '邮箱或密码不对。', // The email or the password is wrong.
    disabled: '这个账号已停用。', // This account is switched off.
    no_signup: '现在不能注册。', // Signing up is closed.
    no_members: '这个网站没有会员账号。', // This site has no accounts.
    forbidden: '没有权限。', // You may not do this.
    too_many: '提交太频繁，请稍后再试。', // Too many at once. Try again in a minute.
    offline: '无法连接服务器。', // No connection to the site.
    no_record: '这条记录不存在了。', // The record is not there (any more).
    no_collection: '表单没有对应的集合。', // The form has no collection.
    invalid: '有些内容不正确。', // Some values are not valid.
    done: '好了', // Done.
    sent: '已提交', // Sent.
    choose: '请选择', // Choose
  },
  account: {
    email: '邮箱', // Email
    password: '密码', // Password
    passwordAgain: '再输一次密码', // The password again
    name: '名字', // Name
    passwordNow: '现在的密码', // The password now
    newPassword: '新密码', // The new password
    signIn: '登录', // Sign in
    signUp: '注册', // Sign up
    changePassword: '修改密码', // Change the password
    theAccount: '账号资料', // The account
    wrongLogin: '邮箱或密码不对', // The email or the password is wrong
    wrongPassword: '密码不对', // The password is wrong
  },
  site: {
    mayNotSee: '没有权限查看这个页面。', // You may not see this page.
    noSuchPage: '没有这个页面。', // There is no such page.
    home: '首页', // Home
    noAnswer: '无法连接服务器。', // The site does not answer.
    tryAgain: '重试', // Try again
    editPage: '编辑此页', // Edit this page
    previous: '‹ 上一页', // ‹ Previous
    next: '下一页 ›', // Next ›
    yes: '是', // Yes (a cell of a table, CSV)
    no: '否', // No
  },
};
