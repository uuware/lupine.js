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
    overlap: '这个时间已经被约了', // This time is taken already
    unknown: '没有这个字段', // No such field
    ref: '没有这条记录', // No such record
    same: '两次不一样', // Not the same
    format: '格式不对', // Not valid
    too_many: '最多 {max} 个', // At most {max}
    line: '第 {row} 行：{column} 不正确', // Row {row}: {column} is not valid
    bad_transition: '不能从 {from} 变成 {to}', // Can not go from {from} to {to}
  },
  form: {
    sign_in: '请先登录。', // Sign in first.
    sign_in_again: '请重新登录一次，再删除账号。', // Sign in again, then delete the account.
    too_late: '时间太久了，请重新登录。', // It took too long. Sign in again.
    no_sms: '这个网站不能发短信。', // This site can't send SMS.
    two_step: '请输入验证器 App 里的验证码。', // Enter the code of the authenticator app.
    wrong_code: '验证码不对。', // The code is wrong.
    no_login: '这种登录方式还没有设置。', // This way to sign in is not set up.
    wrong_token: '登录没有成功，请再试一次。', // The sign-in is not valid. Try again.
    email_not_shown: '已有使用这个邮箱的账号。请先通过邮件重设密码（忘记密码）来证明邮箱是你的，然后再用这种方式登录。', // There is an account with this email. Set a new password by email (Forgot password) to show it is yours, then sign in this way again.
    provider_down: '连不上登录服务。', // The sign-in service could not be reached.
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
    no_mail: '这个网站不能发邮件。', // This site can't send mail.
    mail_failed: '邮件没有发出去，请稍后再试。', // The mail could not be sent. Try again later.
    saved_no_mail: '已保存，但邮件没有发出去。', // Saved, but the mail could not be sent.
    choosePicture: '选择图片', // Choose a picture
    chooseFile: '选择文件', // Choose a file
    fileTooBig: '文件超过 {mb} MB。', // The file is larger than {mb} MB.
    badFileType: '这里不能上传这种文件（{types}）。', // Files of this kind can't be uploaded here ({types}).
    kept: '已存在本机，联网后自动发送。', // Kept on this device: it is sent when there is a connection.
    tagsHint: '输入后用逗号分开', // Type, then a comma
    addLine: '添加一行', // Add a line
    mdBold: '粗体', // bold
    mdItalic: '斜体', // italic
    mdLink: '链接', // link
    mdEdit: '编辑', // Edit
    mdPreview: '预览', // Preview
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
    forgot: '忘记密码', // Forgot the password
    reset: '设置新密码', // A new password
    code: '邮件里的验证码', // The code from the mail
    codeSent: '如果这个邮箱有账号，验证码已经发过去了。', // If there is an account with this email, a code is on its way.
    wrongCode: '验证码不对或已过期', // The code is wrong or too old
    codeSubject: '{site}：你的验证码 {code}', // {code} is your code for {site}
    codeLine: '设置新密码的验证码：{code}', // Your code to set a new password: {code}
    codeMinutes: '{minutes} 分钟内有效。', // It works for {minutes} minutes.
    codeNotYou: '如果不是你要的，不用理会这封邮件。', // If you didn't ask for it, nothing needs to be done.
    deleteAccount: '删除账号', // Delete the account
    passwordToDelete: '密码（确认删除账号）', // The password (to delete the account)
    deleted: '账号已删除。', // The account is deleted.
    phone: '手机号', // Phone number
    smsCodeField: '短信验证码', // The code from the SMS
    phoneCode: '手机号登录：获取验证码', // Sign in with a phone: get a code
    phoneSignIn: '手机号登录：输入验证码', // Sign in with a phone: the code
    smsSent: '验证码已发送到手机。', // A code is on its way to the phone.
    smsCode: '{code} 是你在 {site} 的验证码，{minutes} 分钟内有效。', // {code} is your code for {site}. It works for {minutes} minutes.
    notAPhone: '不是手机号', // Not a phone number
    twoStepTitle: '两步验证', // Two-step sign-in
    twoStepWrong: '验证码不对，请再试一次。', // The code is wrong. Try again.
    twoStepAsk: '验证器 App 里的验证码，或者一个备用码', // The code of the authenticator app, or a backup code
  },
  site: {
    mayNotSee: '没有权限查看这个页面。', // You may not see this page.
    noSuchPage: '没有这个页面。', // There is no such page.
    home: '首页', // Home
    noAnswer: '无法连接服务器。', // The site does not answer.
    outdated: '这个页面有新版本，加载后才能继续使用。', // This page has a new version. Load it to go on.
    loadNew: '加载新版本', // Load the new version
    updateApp: '这个页面需要更新版本的 App，请更新 App 后使用。', // This page needs a newer version of the app. Update the app to use it.
    tryAgain: '重试', // Try again
    updating: '正在更新…', // Updating…
    offline: '离线 · 联网后自动更新', // Offline · updates when online
    editPage: '编辑此页', // Edit this page
    previous: '‹ 上一页', // ‹ Previous
    next: '下一页 ›', // Next ›
    yes: '是', // Yes (a cell of a table, CSV)
    no: '否', // No
    getItOn: '下载应用', // GET IT ON
    downloadOnThe: '下载于', // Download on the
    openInTheApp: '在应用中打开', // Open in the app
    comingSoon: '即将推出', // Coming soon
    openInBrowser: '要打开应用，请在浏览器中打开此页（点右上角 ⋯）。', // To open the app, open this page in your browser (⋯ at the top).
  },
  comments: {
    commented: '{name} 评论了「{title}」', // {name} commented on "{title}"
    replied: '{name} 回复了「{title}」下的评论', // {name} answered on "{title}"
    title: '评论', // Comments
    placeholder: '写点什么…', // Write a comment
    send: '发送', // Send
    reply: '回复', // Reply
    replyTo: '回复 {name}', // Reply to {name}
    delete: '删除', // Delete
    deleteQ: '删除这条评论？', // Delete this comment?
    show: '显示', // Show
    hide: '隐藏', // Hide
    pending: '等待审核', // waiting for a moderator
    hidden: '已隐藏', // hidden
    none: '还没有评论。', // No comments yet.
    signIn: '登录后评论', // Sign in to comment
    tooMany: '太快了，请过一分钟再试。', // Too many at once: wait a minute.
    empty: '先写点内容。', // Write something first.
    waits: '谢谢！审核后就会显示。', // Thank you: it is shown once a moderator has seen it.
    shownHere: '这里显示记录的评论', // the comments of the record are shown here
    chooseCollection: '选一个开了评论的集合', // Choose a collection with comments
  },
  notices: {
    title: '通知', // Notices
    readAll: '全部已读', // All read
    none: '没有新消息。', // Nothing new.
    signIn: '登录后查看通知。', // Sign in to see your notices.
    shownHere: '登录会员的通知', // The notices of the member who is signed in
  },
  board: {
    forbidden: '你不能修改它。', // You may not change it.
    needColumns: '看板：选一个集合和它的选项字段（或写出各列）', // Board: choose a collection and its select field (or write the columns)
  },
  blocks: {
    chartNoData: '还没有数据', // Nothing yet
  },
  pack: {
    updated: '内容已更新', // The app has new content.
    must: '内容已更新，需要现在重新加载', // The app has new content: it loads it now.
    now: '现在重新加载', // Load it now
    later: '下次启动时', // At the next start
    old: '服务器上的内容已经升级，需要更新 App 才能使用', // The content on the server has been upgraded: update the app to use it.
    preview: '新内容的预览版（{version}）已下载', // A preview of the content ({version}) is here.
    previewTitle: '预览新内容', // Preview of new content
    previewHint: '给测试人员：用网站给的代码，看还没正式发布的内容', // For testers: content not released yet, with the code from the site.
    previewOff: '已关闭：使用正式发布的内容', // Off: the released content.
    previewEnter: '输入网站给的代码，再点确定', // Enter the code from the site, then Apply.
    previewAsking: '正在询问服务器…', // Asking the server…
    previewWrong: '代码不对', // The code is not right.
    previewOn: '正在使用预览版 {version}', // Preview {version} in use.
    previewNone: '代码正确，现在没有预览版', // The code is right: no preview now.
    previewCode: '代码（4 位数字）', // Code (4 digits)
    previewApply: '确定', // Apply
  },
  schedule: {
    today: '今天', // Today
    editing: '日程：一天的记录，按资源分列', // Schedule: the records of a day in the columns of their resource
  },
};
