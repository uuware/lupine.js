// The designer, the labels of the blocks and of the steps of flows, in Chinese: the keys of the code and their texts (the
// English of the code beside each). Another language: a copy of this file (and of zh-site.ts), translated, added with
// addCmsTexts('ja', jaDesigner) where the designer is set up. A key that is missing shows the English.
import type { CmsTexts } from '../shared/i18n';

export const zhDesigner: CmsTexts = {
  bundle: {
    dangerZone: '危险区域', // Danger zone
    resetTitle: '恢复默认模板', // Put back the default template
    resetText: '删除网站现在的全部内容：页面、框架、全局区块、集合和记录、流程和运行记录、代码步骤、媒体文件和网站设置；然后导入应用最初的默认模板和数据，和新网站一样。会员账号保留。', // Deletes everything of the site now: … The accounts of members stay.
    resetDevadmin: '只有 devadmin 可以做。', // Only devadmin may do this.
    resetButton: '恢复默认模板…', // Put back the default…
    resetSure1: '导入初始模板将删除当前所有数据，并且不可恢复。是否继续？', // Putting back the default template deletes all the data of the site now, and it can't be undone. Go on?
    resetGoOn: '继续', // Go on
    resetTitle2: '再次确认', // Sure?
    resetSure2: '删除后将不能恢复，最好在开始之前先备份（上面的「导出」）。现在删除全部内容并导入默认模板吗？', // Once deleted, it can't be brought back. Export a copy first (above) if you may need it. Delete everything and put back the default template now?
    resetDelete: '删除并恢复默认', // Delete and put it back
    resetting: '正在删除，然后导入默认模板…', // Deleting, then putting back the default template…
    'kind.step': '步骤', // Step
    theFileWithoutMedia: '文件（不算媒体）有 {size}，超过一次能传的：分开导出（比如记录单独导出）', // The file (without media) is {size}, more than one request takes: export it in parts (records alone, say)
    mediaIN: '媒体 {i} / {n}', // Media {i} / {n}
    tooBig: '文件太大', // Too big
    importing: '导入…', // Importing…
    checking: '检查…', // Checking…
    notAJsonFile: '不是 JSON 文件', // Not a JSON file
    importedAddNewReplace: '导入了：新增 {add}，替换 {replace}，保留 {keep}', // Imported: {add} new, {replace} replaced, {keep} kept
    errorErrors: '，错误 {error}', // , {error} errors
    theImportWouldAdd: '导入会：新增 {add}，替换 {replace}，保留 {keep}', // The import would: add {add}, replace {replace}, keep {keep}
    errorWithErrorsAre: '；{error} 个有错，不导入', // ; {error} with errors are left out
    export: '导出', // Export
    theWholeSiteIn:
      '整个网站存成一个文件，可以在别的服务器或新的应用里导入。文件里没有账号、webhook 的钥匙、运行记录和历史版本。', // The whole site in one file, to import on another server or into a new app. Accounts, keys of webhooks, the logs of runs and old versions are not in it.
    downloadTheFile: '下载文件', // Download the file
    import: '导入', // Import
    checkedFirstWhatHappens:
      '先检查，列出每一项会怎样，确认后再写。集合的记录只导入到还没有记录的集合（保留原来的 id，关联不会错）。', // Checked first: what happens to each thing is listed; written when you confirm. Records go only into collections that have none (with their ids, so references stay right).
    chooseAFile: '选择文件…', // Choose a file…
    replaceWhatHasThe: '同名的替换（不选：保留现有的）', // Replace what has the same name (otherwise kept)
    kind: '类型', // Kind
    name: '名字', // Name
    result: '结果', // Result
    note: '备注', // Note
    nRecords: '{n} 条', // {n} records
    sign1: '、', // ,
    'note.draft': '草稿（没有发布）', // draft
    'note.hasRecords': '集合里已经有记录', // the collection has records
    'note.missing': '只加缺少的（文案、颜色）', // what is missing (texts, colors)
    'part.site': '站点设置和文案', // Settings and texts of the site
    'part.pages': '页面、框架、全局块', // Pages, frames, global blocks
    'part.collections': '集合（定义）', // Collections (their fields and rules)
    'part.records': '集合的记录', // Records of the collections
    'part.flows': '流程', // Flows
    'part.media': '媒体文件', // Media files
    'kind.site': '站点', // Site
    'kind.page': '页面', // Page
    'kind.collection': '集合', // Collection
    'kind.records': '记录', // Records
    'kind.flow': '流程', // Flow
    'kind.media': '媒体', // Media
    'action.add': '新增', // New
    'action.replace': '替换', // Replaced
    'action.keep': '保留', // Kept
    'action.error': '错误', // Error
    nKept: '另外 {n} 项保持不变', // {n} others kept as they are
    'kind.package': '包', // Package
    'action.remove': '删除', // Removed
    'note.keptRecords': '新版本里没有了，但还有记录：请在这里自己删除', // not in the release, but it has records: delete it here yourself
  },
  collections: {
    uploads: '上传', // Uploads
    privateFile: '私有：只有能看这个字段的人才能打开文件（地址一两个小时后失效）；对之后上传的文件生效', // Private: only who may read this field gets the file …
    upload: '上传…', // Upload…
    uploadsHint: '访客在表单里可以上传的类型，比如 .pdf,.docx（空：{list}）；最大多少 MB（最多 4.8）', // Kinds that visitors may upload in a form, such as .pdf,.docx (empty: {list}); the largest in MB (at most 4.8)
    open: '打开', // Open
    manage: '后台：全部记录、添加、修改、发布、删除（在后台菜单里，带流程）', // Admin: all, add one, change, publish, delete (in the admin menu; with its flows)
    adminAddress: '后台地址', // Admin address
    adminAddressHint: '空：/manage 加上地址', // Empty: /manage and the address
    publish: '发布', // Publish
    publishThem: '马上发布这些页面（后台菜单只显示已发布的页面）', // Publish the pages at once (the admin menu shows published pages)
    flow: '流程', // Flow
    collection: '集合', // Collection
    exportSome: '导出…', // Export…
    exportHint: '把集合（也可以带记录）存成一个文件，在「导出 / 导入」里导入', // Collections in a file (their records too, if you like), to import in Site › Export / import
    exportOne: '导出', // Export
    exportOneHint: '把这个集合和它的记录存成一个文件，在「导出 / 导入」里导入', // This collection and its records in a file, to import in Site › Export / import
    dropTheChangesThat: '有没保存的修改，放弃？', // Drop the changes that are not saved?
    theNameOfThe: '集合的名字（a-z、0-9、_，字母开头），例如 news：', // The name of the collection (a-z, 0-9, _, a letter first), e.g. news:
    theNameHasA: '名字只能有 a-z、0-9 和 _，字母开头。', // The name has a-z, 0-9 and _ (a letter first).
    thereIsACollection: '已经有这个集合。', // There is a collection with this name.
    title: '标题', // Title
    deleteTheCollectionName: '删除集合 {name}？', // Delete the collection {name}?
    nameHasNRecords: '{name} 有 {n} 条记录，连记录一起删除？不能恢复。', // {name} has {n} records. Delete them too? This can't be undone.
    name: '名字', // Name
    label: '显示名', // Label
    titleField: '标题字段', // Title field
    whatNamesARecord: '列表和关联里用来称呼一条记录', // What names a record in lists and references
    none: '（无）', // (none)
    order: '排序', // Order
    theOrderOfLists: '列表默认的顺序：字段名，前面加 - 是倒序。例如 -created_at', // The order of lists: field names, - first for the other way. -created_at
    type: '类型', // Type
    mustHaveAValue: '必须填写', // Must have a value
    required: '必填', // Required
    noTwoRecordsWith: '不能和别的记录重复', // No two records with the same value
    unique: '唯一', // Unique
    transitions: '允许的变更', // Allowed changes
    transitionsHint: 'JSON：每个值可以变成哪些值；"" 表示新记录可用的初始值（留空：任意变更）', // JSON: the values it may go to from each value; "" those a new record starts with (empty: any change)
    columns: '列', // Columns
    columnsHint: 'JSON：每列 { name, type（text、int、number、date、select）, label, required, options, min, max, width }', // JSON: each { name, type (text, int, number, date, select), label, required, options, min, max, width }
    history: '历史', // History
    historyHint: '记下每条记录改了什么、谁改的、什么时候改的（页面的数据源“记录的变更”显示它）', // Keep what changed in each record, by whom and when (the data source History of a page shows it)
    historyOn: '保留记录的变更', // Keep the changes of records
    memberDeleted: '会员删除账号时', // When a member deletes the account
    memberDeletedHint: '会员自己删除账号或编辑删除会员时，这个会员建的记录怎么办', // What happens to the records of a member whose account is deleted (by them or by an editor)
    memberDeletedKeep: '保留记录，去掉会员（订单、预约）', // Keep the records without the member (orders, bookings)
    memberDeletedDelete: '一起删除（个人资料、笔记）', // Delete them too (profiles, notes)
    historyFields: '只记这些字段（留空：全部）', // Only these fields (empty: all)
    index: '索引', // Index
    indexHint: '按它过滤或排序的列表在记录很多时也快（引用字段自带索引）', // Lists filtered or sorted by it stay fast with many records (references have one by themselves)
    field: '字段', // Field
    everyRecordHasFields: '每条记录都有：{fields}', // Every record has: {fields}
    sign2: '、', // ,
    renameHint: '改了名：应用到表时，表里的列一起改名，值会保留', // Renamed, its column is renamed when it is applied to the table: the values stay
    pendingChange: '{name}（类型、范围）', // {name} (type, limits)
    onlyTable: '只在表里', // Only in the table
    removed: '已从定义删除', // Removed from the definition
    saveHint: '只保存定义；表要点“应用到表”才会改', // Saves the definition; the table changes only with Apply
    saveFirst: '先保存', // Save first
    table: '表', // Table
    tableN: '表（{n} 处改动）', // Table ({n} changes)
    apply: '应用到表', // Apply to the table
    pendingText: '已保存，还没应用到表：{list}', // Saved, not applied to the table yet: {list}
    discard: '放弃这些改动', // Drop these changes
    discardQ: '放弃已保存但还没应用的改动（{list}）吗？定义会回到表现在对应的那个。', // Drop the saved changes that are not applied ({list})? The definition goes back to the one the table follows.
    ap: {
      intro: '应用会按已保存的定义这样改表：', // Apply changes the table so that it follows the saved definition:
      introDirty: '表和正在编辑的定义比较（先保存，再应用）：', // The table against what is being edited (save it, then apply):
      quiet: '范围或选项：现有的值都合适', // Limits or choices: the values there fit
      renameHint: '改名的字段值会保留。用到旧名的页面、流程和代码要手动改。', // Renamed fields keep their values. Pages, flows and code that use the old names must be changed by hand.
      repeated: '不能应用：{list} 有重复的值（唯一）。先让它们不同。', // Not possible: {list} have values that are there more than once (unique). Make them differ first.
      loses: '有些改动会丢数据。会先把表留作备份（{table}__bak_…），可以在下面恢复。', // Some changes lose data. The table is kept as a backup first ({table}__bak_…): it can be restored below.
      typeName: '输入 {name} 来确认应用', // Type {name} to apply
    },
    wasName: '原名 {name}', // was {name}
    compare: '重新比较', // Compare again
    nRecords: '{n} 条记录', // {n} records
    copy: '复制', // Copy
    dangerZone: '危险操作', // Danger zone
    downloadAll: '下载全部记录（CSV）', // Download all records (CSV)
    uploadCsv: '上传记录（CSV）…', // Upload records (CSV)…
    rebuildDots: '按定义重建表…', // Rebuild the table by the definition…
    dangerHint: '重建时旧表会作为备份留在数据库里（下面可以恢复），所以不必为此先下载；CSV 是留底或用表格软件编辑用的副本。CSV 里带 id 的行修改那条记录，其他行是新记录。', // A rebuild keeps the old table as a backup in the database (restore it below), so a download is not needed for it; a CSV is a copy to keep or to edit in a spreadsheet. A row of a CSV with an id changes that record, others are new.
    backups: '表的备份', // Backups of the table
    noBackups: '没有。', // None.
    rebuildSteps: '按已保存的定义建一张新表，把 {n} 条记录复制过去（id、时间和操作人都保留）。现在的表留作备份，可以在下面恢复。', // A new table is made by the saved definition and the {n} records are copied into it (ids, dates and who stay). The table as it is now is kept as a backup: it can be restored below.
    rebuild: '重建', // Rebuild
    restoreQ: '把 {backup}（{n} 条记录）恢复成 {name} 的表吗？现在的表会变成一个备份。', // Make {backup} ({n} records) the table of {name} again? The table as it is now becomes a backup.
    restore: '恢复', // Restore
    dropBackupQ: '删除备份 {backup}（{n} 条记录）吗？不能撤销。', // Delete the backup {backup} ({n} records)? This can't be undone.
    tbl: {
      noTable: '没有表', // There is no table
      missing: '缺列（定义里有这个字段）', // No column (a field of the definition)
      extra: '多出的列（不是字段）', // A column that is no field
      type: '类型不同：{actual} → {expected}', // Another type: {actual} → {expected}
      values: '有不是 {type} 的值', // Values that are no {type}
      noIndex: '设了唯一，但没有唯一索引', // Unique, without its unique index
      extraIndex: '字段不是唯一的，却有唯一索引', // A unique index of a field that is not unique
      rename: '表里的列叫 {from}：会改名（值保留）', // The column is {from}: renamed (the values stay)
      repeated: '有重复的值：先让它们不同', // Values are there more than once: make them differ first
      unfit: '{all} 个值里有 {n} 个不合适：会变成空', // {n} of {all} values don't fit: they would be empty
      filled: '{n} 条记录有值：会丢掉', // {n} records have values: they would go
      field: '字段 / 列', // Field / column
      difference: '差别', // Difference
      sqlByHand: 'SQL（手动执行）', // SQL (to run by hand)
      safe: '安全：不丢数据', // Safe: nothing is lost
      unsafe: '会丢数据', // Data would be lost
      noSql: '改掉这些值，或者重建（它们会变成空）', // Change the values, or rebuild (they become empty)
    },
    rb: {
      kept: '原样复制', // Copied
      added: '新加（空）', // New, empty
      converted: '转换', // Converted
      unfit: '丢 {n} 个', // {n} lost
      lost: '丢掉（只在备份里）', // Lost (only in the backup)
      values: '{n} 个值', // {n} values
      repeated: '不能重建：{list} 有重复的值（唯一）。', // Not possible: {list} have values that are there more than once (unique).
      typeName: '输入 {name} 来确认重建', // Type {name} to rebuild
    },
    moreHintDefaultLimits: '更多：提示、默认值、范围、选项、关联', // More: hint, default, limits, choices, reference
    removeTheField: '删除字段', // Remove the field
    hint: '提示', // Hint
    default: '默认值', // Default
    forNewRecordsWithout: '新记录没有填时用它', // For new records without a value
    leastMost: '最小 / 最大', // Least / most
    shortestLongest: '最少 / 最多字数', // Shortest / longest
    choices: '选项', // Choices
    oneALineValue: '每行一个：值 = 显示名', // One a line: value = label
    pointsTo: '关联到', // Points to
    views: '计浏览数', // Counts views
    viewsHint: '页面显示一条记录（数据源勾了「算一次浏览」）时加一，同一访客 10 分钟一次', // A page that shows a record (its data source: A view) adds one, once a visitor in 10 minutes
    readRules: '谁能读它', // Who may read it
    readRulesHint: 'JSON 规则，和集合的规则一样：谁、哪些记录（过滤条件）。其他人拿不到这个字段，也不能按它过滤或排序。空：按集合的规则', // JSON rules as those of the collection: who, and of which records (a filter). …
    chooseACollection: '（选择集合）', // (choose a collection)
    rulesOnlyAllowWithout:
      '规则只能放开权限：没有规则就不允许（编辑者总是可以）。角色：public 所有人，login 已登录，或应用的角色。条件例子：创建者 等于 $USER（只能是自己的），已发布 等于 是。', // Rules only allow: without a rule nobody may (editors always may). Roles: public (everybody), login (signed in) or roles of the app. Filters: created by is $USER (their own), published is yes.
    rule: '规则', // Rule
    everybody: '所有人', // Everybody
    signedIn: '登录的人', // Signed in
    theirOwnRecords: '自己的记录', // Their own records
    nobodyOnlyEditors: '不允许（只有编辑者）', // Nobody (only editors)
    rolesWithCommas: '角色，逗号隔开', // Roles, with commas
    who: '谁', // Who
    whichRecordsAFilter: '哪些记录（条件）', // Which records (a filter)
    allFields: '所有字段', // All fields
    fieldsTheySee: '能看到的字段', // Fields they see
    fieldsTheyFillIn: '能填写的字段', // Fields they fill in
    theFileIsToo: '文件太大（最多约 4.5 MB）：请分成几个文件', // The file is too big (4.5 MB at most): split it
    importFile: '导入 {file}', // Import {file}
    importedCreatedNewUpdated: '导入了：新建 {created} 条，修改 {updated} 条', // Imported: {created} new, {updated} changed
    failedRowsNot: '；{failed} 行没有导入', // ; {failed} rows not
    rowsRowsCreatedNew: '共 {rows} 行：新建 {created} 条，修改 {updated} 条（有 id 的行）', // {rows} rows: {created} new, {updated} changed (rows with an id)
    failedWithErrorsLeft: '，{failed} 行有错（不导入）', // , {failed} with errors (left out)
    columnsThatAreNo: '不是字段的列，不导入：{columns}', // Columns that are no field, left out: {columns}
    sign3: '、', // ,
    line: '行', // Line
    error: '错误', // Error
    theFirstLineNames:
      '第一行是字段名（或显示名）。这里检查了格式和必填；不重复、关联、权限在导入时检查，没通过的行不导入。每一行都像在后台新建或修改（钩子和流程照常运行）。', // The first line names the fields (or their labels). Formats and required values are checked here; unique values, references and rules when importing (rows that fail are left out). Each row is like a new or changed record in the admin (hooks and flows run).
    close: '关闭', // Close
    importN: '导入 {n} 条', // Import {n}
    searchField: '搜索 {field}…', // Search {field}…
    newRecord: '新记录', // New record
    exportCsvWithA: '导出 CSV（有搜索时只导出搜到的）', // Export CSV (with a search: what it finds)
    export: '导出', // Export
    importCsvARow: '从 CSV 导入：有 id 的行修改那条记录，没有的新建', // Import CSV: a row with an id changes that record, others are new
    import: '导入…', // Import…
    nRecordsInAll: '共 {n} 条', // {n} records in all
    updated: '更新', // Updated
    choose: '选择…', // Choose…
    deleteRecordId: '删除记录 #{id}？', // Delete record #{id}?
    newRecordName: '新记录：{name}', // New record: {name}
    made: '建立', // Made
    deleteIt: '删除这条', // Delete it
    save: '保存', // Save
    list: '列表', // List
    aRecord: '一条记录', // A record
    new: '新建', // New
    change: '修改', // Change
    pagesForName: '为 {name} 生成页面', // Pages for {name}
    address: '地址', // Address
    pageIds: '页面 id 前缀', // Page ids
    pages: '页面', // Pages
    visitors: '访客', // Visitors
    everybodyMaySeeThem: '允许所有人查看（列表、详情）', // Everybody may see them (list, record)
    saveTheCollectionFirst: '先保存集合', // Save the collection first
    rules: '权限', // Rules
    makeThem: '生成', // Make them
    collections: '集合', // Collections
    noCollectionsYetA: '还没有集合。集合是一张表：新闻、产品、留言……', // No collections yet. A collection is a table: news, products, messages …
    fields: '字段', // Fields
    records: '记录', // Records
    makePages: '生成页面…', // Make pages…
    delete: '删除', // Delete
    chooseACollectionOr: '选择或新建一个集合。', // Choose a collection, or make one.
    'kind.text': '一行文字', // Text (one line)
    'kind.longtext': '多行文字', // Long text
    'kind.i18n': '多语言文字', // Text in languages
    'kind.int': '整数', // Whole number
    'kind.number': '数字', // Number
    'kind.bool': '是 / 否', // Yes / no
    'kind.date': '日期', // Date
    'kind.datetime': '日期时间', // Date and time
    'kind.select': '选项', // Choice
    'kind.image': '图片', // Picture
    'kind.file': '文件', // File
    'kind.card': '卡片', // Card
    'kind.swatch': '背景（色板）', // Background (swatch)
    'kind.email': '邮箱', // Email
    'kind.url': '网址', // Web address
    'kind.ref': '关联', // Reference
    'action.list': '列表', // List
    'action.get': '查看', // See one
    'action.create': '新建', // Add
    'action.update': '修改', // Change
    'action.delete': '删除', // Delete
    'actionHint.list': '查看多条（列表、搜索）', // See many (lists, search)
    'actionHint.get': '按 id 查看一条（详情页）', // One by its id (a page of a record)
    'actionHint.create': '新建记录（表单）', // Add records (forms)
    'actionHint.update': '修改记录', // Change records
    'actionHint.delete': '删除记录', // Delete records
    newCollection: '新建集合', // New collection
    nameRules: 'a-z、0-9 和 _，以字母开头：news、products、messages。以后不能改。', // a-z, 0-9 and _, a letter first: news, products, messages. It stays as it is.
    nameFirst: '请先填名字。', // A name first.
    dropTheNewCollection: '放弃新集合 {name}？它还没有保存。', // Drop the new collection {name}? It is not saved yet.
    deleteAll: '全部删除', // Delete all
    remove: '删除', // Remove
    rollup: '计算自', // Worked out from
    rollupHint: '指向这里的另一个集合的记录：chapter.book count、vote.answer sum value（不填：和普通字段一样写入）', // The records of another collection that point here: chapter.book count, vote.answer sum value (empty: written like any field)
    rollupHint2: '指向这里的另一个集合的记录：chapter.book count、vote.answer sum value、chapter.book last title by n（不填：和普通字段一样写入）', // The records of another collection that point here: chapter.book count, vote.answer sum value, chapter.book last title by n (empty: written like any field)
    comments: '评论', // Comments
    commentsHint: '会员可以评论记录（评论区块）；通知会告诉记录相关的人', // Members comment on a record (the Comments block); a notice tells the people of the record
    commentsOn: '记录可以评论', // Records have comments
    commentsRating: '带评分（1–5 星）', // With a rating (1–5 stars)
    commentsModerate: '新评论要审核后显示', // New comments wait for a moderator
    commentsRoles: '谁能写（角色；login：所有会员）', // Who may write (roles; login: every member)
    commentsModerators: '审核人（角色；编辑总是可以）', // Moderators (roles; editors always)
    commentsNotify: '通知这些字段里的会员', // Tell the members in these fields
    commentsLink: '通知点了去哪', // A notice goes to
    noOverlap: '时间不能重叠', // Times may not overlap
    noOverlapHint: '预约：同一员工的新预约和已有的时间重叠就拒绝（服务器上一个一个检查）', // Bookings: a new one that meets another of the same staff is refused (one at a time on the server)
    noOverlapOn: '时间和别的记录重叠时拒绝', // Refuse a record whose time meets another
    byKey: '按代码读取', // Read by a code
    byKeyHint: '有一条记录代码的人（要跟踪的订单、桌上的二维码）不需要别的权限就能拿到这些字段', // Whoever has the code of a record (an order to follow, the QR code of a table) gets these fields of it, without other rights
    byKeyOn: '记录可以按它的代码读取（唯一的文本字段）', // A record may be read by its code (a unique text field)
    byKeyFieldLong: '编码（至少 8 位随机字符，例如 {{code(10)}}：太短会被猜中）', // The code (at least 8 random characters …
    byKeyField: '代码', // The code
    byKeyFields: '能拿到的字段', // What they get (fields)
    noOverlapStartEnd: '开始 | 结束（日期或时间字段）', // Start | end (date or time fields)
    noOverlapSame: '只和这些字段相同的比（空：所有记录）', // Only with the same (fields; empty: any two)
    noOverlapUnless: '不算在内的（JSON 筛选）', // Those that don't count (JSON filter)
    'action.export': '下载', // Download
    'actionHint.export': '把记录下载成 CSV（页面的动作）', // Download records as CSV (the action of a page)
    'kind.tags': '标签（一组词）', // Tags (a list of words)
    'kind.lines': '明细行（如发票的行）', // Rows (an invoice's lines)
  },
  rules: {
    title: '检查', // Checks
    hint: '记录必须满足的条件，不管谁写入（表单、流程、API）。input：写入后的记录。表单在提交前显示提示；服务器无论如何都会拒绝', // What a record must be, whoever writes it (a form, a flow, the API). input: the record as it will be. A form shows the message before it sends; the server refuses it anyway
    type: {
      required: '必须有值', // Must have a value
      rule: '条件', // A condition
      length: '文字长度', // Length of a text
      range: '数字范围', // A number between
      same: '和另一个字段相同', // The same as another field
      format: '格式', // A format
      email: '邮箱地址', // An email address
    },
    field: '（字段）', // (field)
    fieldsPlace: '字段：name, email', // fields: name, email
    under: '错误显示在它下面', // The error is shown under it
    other: '另一个字段', // The other field
    format: '（格式）', // (format)
    atLeast: '至少', // at least
    atMost: '最多', // at most
    onlyWhen: '仅当', // Only when
    message: '提示（空：默认文字）', // Message (empty: the usual one)
    remove: '删除检查', // Remove the check
    add: '+ 检查', // + A check
  },
  data: {
    theNameNameWon: '名字 {name} 不行：字母、数字和 _', // The name {name} won't do: letters, digits and _
    thereIsNameAlready: '已经有 {name}', // There is {name} already
    collection: '集合', // Collection
    collections: '集合', // Collections
    takes: '取', // Takes
    aListPagesPage: '列表（分页：?page=2）', // A list (pages: ?page=2)
    oneByTheId: '一条：按地址里的 id（/news/:id）', // One: by the id in the address (/news/:id)
    oneTheFirstThat: '一条：条件的第一条', // One: the first that fits the filter
    addressParam: '地址参数', // Address param
    theIdInThe: '页面地址里的 :id', // The :id in the address of the page
    filter: '条件', // Filter
    aValueMayBe: '值可以是 =params.cat（地址参数）、$USER（当前用户）、$NOW、$TODAY', // A value may be =params.cat (from the address), $USER (the visitor), $NOW, $TODAY
    order: '排序', // Order
    createdAtTitleEmpty: '-created_at, title（空：集合的顺序）', // -created_at, title (empty: the collection's)
    aPage: '每页', // A page
    expandReferences: '展开关联', // Expand references
    referenceFieldsAsId: '关联字段给出 { id, title }', // Reference fields as { id, title }
    n404WithoutIt: '没有时 404', // 404 without it
    recordsOfACollection: '集合的记录', // Records of a collection
    fixedValues: '固定的值', // Fixed values
    theAppSFunction: '应用的函数（defineData）', // The app's function (defineData)
    aFlowSAnswer: '流程的回答（只运行读取的步骤）', // A flow's answer (its reading steps only)
    remove: '删除', // Remove
    value: '值', // Value
    edit: '编辑…', // Edit…
    function: '函数', // Function
    arguments: '参数', // Arguments
    arguments2: '参数', // arguments
    theFunctionGaveNothing: '函数什么也没给（null）：页面是「找不到」', // The function gave nothing (null): the page is "not found"
    flow: '流程', // Flow
    aFlowRunBy: '手动运行的流程；访客要在它的「谁能运行」里', // A flow run by hand; visitors must be in its "who may run it"
    input: '输入', // Input
    jsonValuesMayUse: 'JSON；值可以用 {{params.id}}', // JSON; values may use {{params.id}}
    input2: '输入', // input
    theDataOfThe: '页面的数据', // The data of the page
    theServerFetchesThem:
      '服务器在显示页面之前取得这些数据。区块用名字使用：列表的“数据”填 { $bind: "名字" }，列表里用 item.字段。', // The server fetches them before the page is shown. Blocks use them by name: a List takes { $bind: "name" }, inside it item.field.
    noDataYet: '还没有数据。', // No data yet.
    makeACollectionFirst: '先建一个集合', // Make a collection first
    theAppSFunction2: '应用的函数', // The app's function
    aFlow: '流程', // A flow
    anObjectIsNeeded: '需要一个对象', // An object is needed
    ok: '确定', // OK
    oneByKey: '一条：用地址里它自己的代码，谁有代码谁能看（/o/:code）', // One: by a code of its own in the address, for whoever has it (/o/:code)
    keyField: '代码字段', // Its code
    keyFieldHint2: '集合决定哪个字段是代码，以及有代码的人能拿到什么（集合 › 按代码读取）', // The collection says which field is the code and what whoever has it gets (the collection › Read by a code)
    noByKey: '这个集合还不能按代码读取', // The collection is not read by a code yet
    onlyFields: '只给这些字段', // Only these fields
    onlyFieldsHint2: '代码能给的字段中的一部分：字段, 字段 …（空：全部）', // Some of those the code gives: field, field … (empty: all of them)
    search: '搜索', // Search
    searchHint: '地址里的词（?q=）出现在这些字段之一：q | title, author', // Words of the address (?q=) in any of these fields: q | title, author
    neighbors: '上一条和下一条', // Before and after
    countView: '算一次浏览', // A view
    countViewHint: '页面显示这条记录：它计浏览数的字段加一（同一访客 10 分钟一次）', // The page shows the record: its fields that count views add one (once a visitor in 10 minutes)
    neighborsHint: '按一个字段排的 prev 和 next，限定在另一个字段的同一值内：n | book（一本书的章节）', // prev and next by a field, within the same value of another: n | book (the chapters of a book)
    groupBy: '分组', // Group by
    groupByHint: '字段；时间可按 day、week、month、year：status, created_at:day。不填：全部算一行', // Fields; a time by day, week, month, year: status, created_at:day. Empty: one row of the whole
    measures: '计算', // Work out
    measuresHint: '名字 = count | sum:字段 | avg:字段 | min:字段 | max:字段 | distinct:字段，一行一个', // name = count | sum:field | avg:field | min:field | max:field | distinct:field, one a line
    aggregateSortHint: '按分组或计算的结果：-sales', // By a group or what is worked out: -sales
    atMost: '最多', // At most
    countsAndSums: '集合的计数和合计', // Counts and sums of a collection
    countsAndSums2: '计数和合计', // Counts and sums
    live: '实时', // Live
    liveHint: '服务器上集合有变化（别人的操作）就重新加载', // Loaded again when the collection changes on the server (what others do)
    slotsDay: '日期', // Day
    slotsDayHint: '=params.day（地址里的 YYYY-MM-DD）；空：今天', // =params.day (YYYY-MM-DD in the address); empty: today
    slotsHours: '工作时间', // Hours of work
    slotsHoursHint: '每天 09:00-12:00, 13:00-18:00，或者一个字段：{ mon: \'09:00-18:00\', sat: \'10:00-14:00\', \'2026-12-25\': \'\' }：=staff.hours', // 09:00-12:00, 13:00-18:00 every day, or a field with { mon: '09:00-18:00', … }: =staff.hours
    slotsDuration: '时长（分钟）', // Minutes long
    slotsStep: '每隔几分钟一个开始时间', // A start every … minutes
    slotsLead: '至少提前几分钟', // Not sooner than … minutes
    slotsAll: '已约的也列出', // The booked ones too
    slotsAllHint: 'free: false（时间表）；否则只列空闲的', // free: false (a timetable); else only the free ones
    slotsTaken: '已约的记录在', // Booked in
    slotsTakenHint2: '一个时间不能重叠的集合：用它的开始和结束，不算的除外（只读时间）', // A collection whose times may not overlap: its start and end, without those that do not count (only their times are read)
    slotsSame: '同一个资源', // The same resource
    slotsSameHint: '它的「相同」字段（不能重叠的设置）：{ staff: =params.staff }；别的字段不用', // Its fields of the same (noOverlap): { staff: =params.staff }; other fields are not used
    none: '（无）', // (none)
    slots: '可预约的时段', // Times that may be booked
    slots2: '可预约时段', // Times to book
    history: '记录的变更', // The changes of a record
    historyHint: '保留记录历史的集合', // One that keeps the history of its records
    historyId: '哪条记录', // Of the record
  },
  events: {
    if: '如果 …（否则 …）', // If … (otherwise …)
    condition: '条件', // Condition
    then: '成立时', // When it is true
    otherwise: '否则', // Otherwise
    formSet: '设置表单的字段', // Set a field of the form
    formCheck: '检查表单（不提交）', // Check the form (without sending it)
    formReset: '清空表单', // Empty the form
    whenLeft: '离开时', // When it is left
    field: '字段', // Field
    formSetHint: '表达式：form.values.qty * 2。不会触发这个字段自己的"改变时"', // An expression: form.values.qty * 2. It doesn't start the field's own change event
    fields: '字段', // Fields
    formCheckHint: 'name, email（长表单的一步）；空：全部。都正确时才执行后面的动作', // name, email (a step of a long form); empty: all. The next actions run only when they are right
    alsoOnServer: '服务器也检查', // Also on the server
    alsoOnServerHint: '只有服务器知道的（名字已被占用）；不会保存', // What only the server knows (a name that is taken); nothing is saved
    goToAPage: '打开页面', // Go to a page
    goBack: '返回', // Go back
    openAnAddress: '打开网址（新窗口）', // Open an address
    showAMessage: '显示提示', // Show a message
    setAValueOf: '设置页面状态', // Set a value of the page
    switchTheLanguage: '切换语言', // Switch the language
    switchTheColors: '切换配色（浅色、深色）', // Switch the colors (light, dark)
    colors: '配色', // Colors
    lightDarkToggle: '浅色 ⇄ 深色', // Light ⇄ dark
    light: '浅色', // Light
    dark: '深色', // Dark
    asTheDevice: '跟随设备', // As the device
    anchorHint: '#锚点：跳到本页的某个块（它的锚点）；/页面#锚点：另一个页面的', // #anchor: to a block of this page (its anchor); /page#anchor: of another page
    callTheAppS: '调用应用的函数', // Call the app's function
    sendTheFormIt: '提交所在的表单', // Send the form it is in
    loadTheDataOf: '重新载入页面数据', // Load the data of the page again
    runAFlowOn: '运行流程（服务器上）', // Run a flow (on the server)
    signTheMemberOut: '会员退出登录', // Sign the member out
    signInWith: '用 Apple、Google、微信……登录', // Sign in with Apple, Google, WeChat …
    signInWithWhat: '用', // With
    wechatApp: '微信（App）', // WeChat (the app)
    weapp: '微信小程序', // WeChat mini program
    douyin: '抖音小程序', // Douyin mini program
    whenPressed: '点击时', // When pressed
    whenChanged: '改变时', // When changed
    whenSubmitted: '提交时', // When submitted
    whenShown: '显示时', // When shown
    whenItWasSaved: '提交成功后（record：保存的记录）', // When it was saved (record: the record)
    whenItFailedError: '提交失败时（error.message）', // When it failed (error.message)
    up: '上移', // Up
    down: '下移', // Down
    remove: '删除', // Remove
    page: '页面', // Page
    replace: '替换历史', // Replace
    address: '地址', // Address
    text: '文字', // Text
    kind: '类型', // Kind
    info: '信息', // Info
    success: '成功', // Success
    error: '错误', // Error
    name: '名字', // Name
    value: '值', // Value
    anExpressionStateCount: '表达式：state.count + 1', // An expression: state.count + 1
    language: '语言', // Language
    flow: '流程', // Flow
    theNextActionsRun: '后面的动作只在它成功后做', // The next actions run only when it went right
    input: '输入', // Input
    jsonValuesMayUse: 'JSON；值可以用 {{ }}：{"id": "{{item.id}}"}', // JSON; values may use {{ }}: {"id": "{{item.id}}"}
    inputJson: '输入（JSON）', // Input (JSON)
    edit: '编辑…', // Edit…
    askFirst: '先问一句', // Ask first
    function: '函数', // Function
    arguments: '参数', // Arguments
    argumentsJson: '参数（JSON）', // Arguments (JSON)
    selectSomethingOnThe: '选择页面上的一个元素', // Select something on the page
    thisBlockHasNo: '这个元素没有事件。按钮、链接等才有。', // This block has no events: buttons and links have.
    addAnAction: '+ 添加动作…', // + Add an action…
    theActionsRunOne: '动作依次执行。链接字段（如按钮的“链接”）和这里的“打开页面”效果一样。', // The actions run one after another. A link field (the link of a button) is the same as Go to a page.
    changeAList: '修改列表（购物车、已选项）', // Change a list (a cart, things picked)
    nameHint: 'count（页面的 state.count），或 local.size：保存在设备上，所有页面可用', // count (state.count of the page), or local.size: kept on the device for every page
    list: '列表', // List
    listHint: 'local.cart（保存在设备上），或 picked（页面的 state）', // local.cart (kept on the device), or picked (state of the page)
    listOp: '操作', // What
    listAdd: '添加（相同的累加）', // Add (the same one adds up)
    listToggle: '添加或移除', // Add or take out
    listUpdate: '修改一项', // Change one
    listRemove: '移除一项', // Remove one
    listClear: '清空', // Empty it
    item: '项', // Item
    itemHint: '表达式：{ id: item.id, qty: 1 }；修改：要改的值', // An expression: { id: item.id, qty: 1 }; update: the values that change
    sameBy: '按这些字段判断相同', // The same by
    sameByHint: '两项相同的字段：id, options', // Fields that make two items the same: id, options
    addsUp: '累加字段', // Adds up
    addsUpHint: '添加相同项时累加的字段（qty）；0 或更少：移除', // The field that adds up when the same item is added (qty); 0 or less: taken out
    index: '或按位置', // Or by its place
    csv: '下载记录（CSV）', // Download records (CSV)
    print: '打印页面', // Print the page
    collection: '集合', // Collection
    csvHint: '由集合的“下载”规则决定谁可以（会员：自己的记录）', // Its rules of export say who may (a member: their own records)
    filter: '只要', // Only
    csvFilterHint: 'JSON，每个字段一个值；值可以用 {{ }}：{"month": "{{params.month}}"}', // JSON, a value for each field; values may use {{ }}: {"month": "{{params.month}}"}
    filterJson: '只要（JSON）', // Only (JSON)
    fileName: '文件名', // File name
  },
  fields: {
    noCard: '（无）', // (none)
    noSwatch: '无', // None
    insertDataOfThe: '插入数据（页面的数据、地址参数、列表的 item）', // Insert data (of the page, the address, the item of a list)
    data: '数据', // Data
    anExpressionOrData: '用表达式或数据（如 item.name）', // An expression or data (item.name)
    chooseFromTheMedia: '从媒体库选择或上传', // Choose from the media library, or upload
    choose: '选择…', // Choose…
    edit: '编辑…', // Edit…
    noFlow: '（不用流程）', // (no flow)
    flows: '流程', // Flows
    chooseACollection: '（选择集合）', // (choose a collection)
    collections: '集合', // Collections
    chooseAField: '（选择字段）', // (choose a field)
    putItInA: '放在选好了集合的表单里', // Put it in a Form with a collection
    up: '上移', // Up
    down: '下移', // Down
    remove: '删除', // Remove
    addOne: '添加一项', // Add one
    greenHasAText: '绿色：已有这种语言的文字；带框：正在编辑的语言', // Green: has a text in this language; framed: the language being edited
    color: '颜色', // Color
    colorsOfTheTheme: '主题颜色会随浅色/深色模式变化。', // Colors of the theme follow light and dark.
    orAColorOf: '或者自己选一个颜色', // or a color of your own
    icon: '图标', // Icon
    searchHomeArrowUser: '搜索：home, arrow, user …', // Search: home, arrow, user …
    ownItems: '（区块自己的几项）', // (its own items)
    menus: '菜单', // Menus
    swatchDark: '深色模式时（×：相同）', // In dark mode (× : the same)
    swatchSame: '相同', // The same
  },
  filter: {
    yes: '是', // yes
    no: '否', // no
    aValueParamsId: '值；=params.id 取地址参数；$USER 当前用户', // a value; =params.id from the address; $USER the visitor
    aValueUserThe: '值；$USER 当前用户', // a value; $USER the visitor
    thisFilterIsToo: '这个条件太复杂，只能用 JSON', // This filter is too complex for rows: JSON only
    asRows: '按行编辑', // As rows
    allRecords: '所有记录', // All records
    allOfThese: '全部满足', // All of these
    anyOfThese: '任一满足', // Any of these
    condition: '条件', // Condition
    'op._eq': '等于', // is
    'op._neq': '不等于', // is not
    'op._lt': '小于', // less than
    'op._lte': '不大于', // at most
    'op._gt': '大于', // more than
    'op._gte': '不小于', // at least
    'op._contains': '包含', // contains
    'op._starts': '开头是', // starts with
    'op._ends': '结尾是', // ends with
    'op._in': '是其中之一', // is one of
    'op._null': '是空的', // is empty
    'op._nnull': '不是空的', // is not empty
    createdAt: '创建时间', // Created at
    changedAt: '修改时间', // Changed at
    createdBy: '创建者', // Created by
    changedBy: '修改者', // Changed by
  },
  flows: {
    alsoInForms: '表单里也检查', // Also in the form
    alsoInFormsHint: '表单提交前先跑一遍：条件会发给访客（条件里不要有秘密）', // The form runs it before it sends: its condition goes to the visitors (not one with a secret in it)
    flow: '流程', // Flow
    exportSome: '导出…', // Export…
    exportHint: '把流程存成一个文件，在「导出 / 导入」里导入', // Flows in a file, to import in Site › Export / import
    exportOne: '导出', // Export
    exportOneHint: '把这个流程存成一个文件，在「导出 / 导入」里导入', // This flow in a file, to import in Site › Export / import
    dropTheChangesThat: '有没保存的修改，放弃？', // Drop the changes that are not saved?
    theNameOfThe: '流程的名字（a-z、0-9、_、-），例如 contact：', // The name of the flow (a-z, 0-9, _, -), e.g. contact:
    theNameHasA: '名字只能有 a-z、0-9、_ 和 -。', // The name has a-z, 0-9, _ and -.
    thereIsAFlow: '已经有这个流程。', // There is a flow with this name.
    startFrom: '从哪个开始', // Start from
    deleteTheFlowName: '删除流程 {name}？（它的版本、运行记录、等待中的任务也删除）', // Delete the flow {name}? (its versions, runs and waiting jobs too)
    thisIsVersionV: '这是版本 {v}：保存就成为新的版本', // This is version {v}: saving makes it the newest
    insertData: '插入数据', // Insert data
    fieldByField: '按字段填', // Field by field
    field: '字段', // Field
    theWholeInput: '整个输入', // The whole input
    wholeInputHint: '这样运行流程的人可以写入所有字段，包括表单里没有的（价格、状态……）。最好逐个字段填写。', // Who runs the flow may then set every field, also those the form does not have (a price, a status). Better field by field.
    choose: '（选择）', // (choose)
    aCollection: '（选择集合）', // (a collection)
    aFlow: '（选择流程）', // (a flow)
    addAStep: '加一步', // Add a step
    case: '情况', // Case
    step: '步骤', // Step
    module: '代码模块', // Code module
    if: '有条件', // if
    goesOn: '出错继续', // goes on
    up: '上移', // Up
    down: '下移', // Down
    duplicate: '复制一份', // Duplicate
    delete: '删除', // Delete
    noActionType: '没有动作 {type}', // No action {type}
    moreItsNameWhen: '更多：名字、什么时候运行、出错时…', // More: its name, when it runs, errors…
    nameStepsName: '名字（steps.名字）', // Name (steps.name)
    nameAZ0: '名字：a-z 0-9 _，不能重复', // Name: a-z 0-9 _, not used
    runsIn: '运行于', // Runs in
    defaultMode: '默认：{mode}', // Default: {mode}
    onlyWhen: '只在条件成立时', // Only when
    checkGroup: '检查组', // Check group
    theChecksOfA: '同一组的检查都做完再一起报错（检查默认是一组）', // The checks of a group all run, their errors come together (checks are one group by default)
    onAnError: '出错时', // On an error
    stopWritesOfA: '停止（同步运行的写入撤销）', // Stop (writes of a run that answers right away are undone)
    goOnErrorIs: '继续（error 是这个错误）', // Go on (error is the error)
    retry: '重试', // Retry
    inTheBackgroundTries: '后台运行时：失败后再试几次，每次等待加倍', // In the background: tries again, waiting twice as long each time
    times: '次数', // times
    seconds: '等几秒', // seconds
    note: '备注', // Note
    switchedOff: '关闭', // Switched off
    whenTrue: '成立时', // When true
    else: '否则', // Else
    casesTheFirstThat: '情况（第一个对上的运行）', // Cases (the first that matches runs)
    noneMatched: '都不是', // None matched
    then: '这时运行', // Then
    forEach: '对每一项', // For each
    label: '显示名', // Label
    runsWhen: '什么时候运行', // Runs when
    collection: '集合', // Collection
    everyCollection: '* 所有集合', // * every collection
    whichWrites: '哪些写入', // Which writes
    when: '时间', // When
    everySomeMinutes5: '每隔几分钟（5 到 1440，从零点算起），或每天几点（HH:MM）', // Every some minutes (5 to 1440, from midnight), or every day at HH:MM
    everyMinutes: '每隔（分钟）', // Every (minutes)
    everyDayAt: '每天', // Every day at
    onDays: '星期几', // Days of the week
    onDaysHint: '不选：每天', // None: every day
    weekdays: '日 一 二 三 四 五 六', // Sun Mon Tue Wed Thu Fri Sat
    onMonthDays: '每月几号', // Days of the month
    onMonthDaysHint: '1 到 31，-1 是最后一天；不填：每天', // 1 to 31, -1 = the last day; none: every day
    timeZone: '时区', // Time zone
    timeZoneHint: '不填：服务器的时区（Asia/Shanghai、Europe/Berlin …）', // Empty: the server's (Asia/Shanghai, Europe/Berlin …)
    collectionOfTheForm: '表单的集合', // Collection of the form
    theFormShowsAnd: '表单显示和检查它的字段；保存由流程做', // The form shows and checks its fields; the flow saves
    whoMayRunIt: '谁能运行', // Who may run it
    publicEverybodyLoginSigned: 'public 所有人，login 已登录，或应用的角色；空：只有编辑者', // public (everybody), login (signed in) or roles of the app; empty: editors only
    saveItToSee: '保存之后这里显示地址', // Save it to see its address
    address: '地址', // Address
    whoeverHasTheAddress: '有这个地址（钥匙）的都能运行它：只给调用它的服务。也可以把钥匙放在请求头 X-Cms-Key 里', // Whoever has the address (its key) can run it: give it only to the service. The key may go in the header X-Cms-Key instead
    copy: '复制', // Copy
    theOldAddressStops: '旧的地址不再能用', // The old address stops working
    aNewKeyThe: '换一个钥匙？旧的地址马上不能用了。', // A new key? The old address stops working at once.
    newKey: '换钥匙', // New key
    result: '结果', // Result
    gaveError: '给出 / 错误', // Gave / error
    runsTheFlowAs: '用编辑中的流程（不用先保存），以编辑者的身份运行。会真的写入记录、发邮件。', // Runs the flow as it is edited (not saved first), as the editor. It really writes records and sends mail.
    inputJson: '输入（input）JSON', // Input JSON
    mode: '模式', // Mode
    saveEveryStep: '保存（全部步骤）', // Save (every step)
    onlyCheck: '只检查', // Only check
    openReadingOnly: '打开（只读取）', // Open (reading only)
    running: '运行中…', // Running…
    run: '运行', // Run
    done: '完成', // Done
    notValid: '检查没过', // Not valid
    failed: '失败', // Failed
    answer: '回答', // Answer
    runsTheLatestFirst: '运行记录（最近的在前，保留 30 天）', // Runs (the latest first, kept 30 days)
    backgroundJobs: '后台任务', // Background jobs
    tries: '试了', // tries
    againFromTheFailed: '从失败的步骤重跑', // Again from the failed step
    at: '时间', // At
    from: '来自', // From
    who: '谁', // Who
    error: '错误', // Error
    noRunsYet: '还没有运行过。', // No runs yet.
    flows: '流程', // Flows
    new: '新建', // New
    noFlowsYetA: '还没有流程。流程是服务器上的步骤：表单提交后检查并保存、记录写入后发邮件、定时整理数据……', // No flows yet. A flow is steps on the server: check and save a form, mail after a record was written, tidy data at night …
    chooseAFlowOr: '选择或新建一个流程。', // Choose a flow, or make one.
    steps: '步骤', // Steps
    test: '试运行', // Test
    runs: '运行记录', // Runs
    versions: '版本', // Versions
    save: '保存', // Save
    'template.blank': '空白（手动运行）', // Blank (by hand)
    'template.form': '表单：检查后保存，回答保存的记录', // A form: check, save, answer the record
    'template.notify': '记录写入后：发邮件通知', // After a record was written: a mail
    'template.schedule': '每天定时', // Every day
    'group.check': '检查', // Checks
    'group.record': '记录', // Records
    'group.logic': '逻辑', // Logic
    'group.message': '消息', // Messages
    'group.data': '数据', // Data
    'group.other': '其它', // Other
    'mode.default': '默认', // Default
    'mode.any': '每次', // Always
    'mode.init': '只在打开时', // Only to open
    'mode.check': '检查时和保存时', // To check and to save
    'mode.save': '只在保存时', // Only to save
    'trigger.manual': '手动（按钮、页面数据、试运行）', // By hand (a button, the data of a page, a test)
    'trigger.form': '表单提交', // A form is sent
    'trigger.record.before': '记录写入前', // Before a record is written
    'trigger.record.after': '记录写入后（后台）', // After a record was written (in the background)
    'trigger.schedule': '定时（后台）', // At times (in the background)
    'trigger.webhook': '外部调用（webhook）', // Called from outside (a webhook)
    'triggerShort.manual': '手动', // By hand
    'triggerShort.form': '表单提交', // A form
    'triggerShort.record.before': '记录写入前', // Before a write
    'triggerShort.record.after': '记录写入后', // After a write
    'triggerShort.schedule': '定时', // At times
    'triggerShort.webhook': '外部调用', // From outside
    'triggerHint.manual': '页面上按钮的动作「运行流程」、页面数据的「流程」、或这里的试运行。谁能运行见下面的「谁」。', // The action "Run a flow" of a button, a data source "flow" of a page, or a test here. Who may run it: below.
    'triggerHint.form': '表单的「提交给流程」选它：输入（input）就是表单填的值，「回答」给表单的「提交成功后」。', // A form whose "Send to a flow" is this one: input is what was filled in; "Answer" goes to the form's success.
    'triggerHint.record.before':
      '这个集合的记录写入之前（表单、后台、接口、别的流程，所有方式）运行：输入是要写的值；「回答」的对象和记录一起写入；拒绝或检查不过就不写。', // Before a record of the collection is written (any way: forms, the admin, the API, flows): input is the values; the object it answers is written too; a refusal or a failed check stops the write.
    'triggerHint.record.after':
      '写入之后在后台运行，不影响写入。输入是整条记录。步骤失败时按它的「重试」再试；失败的可以在运行记录里重跑。流程里有发邮件的，随写入一起运行：邮件当场发送，不再重试，没发出去会马上告诉写记录的人。', // Runs in the background after the write (which stands). input is the whole record. A step that fails is tried again as its retry says; failed runs can be run again from the log. With a mail in it, it runs with the write: a mail goes out at once, is not tried again, and who wrote the record is told when it failed.
    'triggerHint.schedule': '按时间在后台运行（服务器的时间）。', // Runs in the background at times (the time of the server).
    'triggerHint.webhook':
      '别的服务（支付、别的网站）POST 到下面的地址时运行：输入是请求的内容（JSON、表单或 { text }），trigger.query、trigger.headers、trigger.body 是地址参数、请求头和原文。「回答」是文字时原样返回（有的服务要 success），否则返回 JSON。', // Runs when another service (a payment, another site) POSTs to the address below: input is what it sent (JSON, a form or { text }); trigger.query, trigger.headers and trigger.body are the query, the headers and the text. A text answer is sent as it is (some services want "success"), others as JSON.
    'written.create': '新建', // created
    'written.update': '修改', // changed
    'written.delete': '删除', // deleted
    'status.ok': '完成', // done
    'status.skip': '跳过', // skipped
    'status.invalid': '检查没过', // not valid
    'status.error': '出错', // failed
    newFlow: '新建流程', // New flow
    name: '名字', // Name
    nameRules: 'a-z、0-9、_ 和 -：contact、order-paid。表单和按钮用这个名字调用它。', // a-z, 0-9, _ and -: contact, order-paid. Forms and buttons call it by this name.
    nameFirst: '请先填名字。', // A name first.
    make: '新建', // Make it
    dropTheNewFlow: '放弃新流程 {name}？它还没有保存。', // Drop the new flow {name}? It is not saved yet.
    onlyWhenHint: 'input（记录）和 trigger.old（修改前）的表达式：input.status == \'done\' && trigger.old.status != \'done\'', // An expression of input (the record) and trigger.old (before a change): input.status == 'done' && trigger.old.status != 'done'
  },
  designer: {
    codeModules: '代码模块', // Code modules
    steps: '步骤', // Steps
    manage: '管理', // Manage
    site: '网站', // Site
    pages: '页面', // Pages
    data: '数据', // Data
    flows: '流程', // Flows
    members: '会员', // Members
    exportImport: '导出 / 导入', // Export / import
    menus: '菜单', // Menus
    packages: '包', // Packages
    appPacks: '应用页面包', // App packs
  },
  layers: {
    layout: '布局', // Layout
    basic: '基础', // Basic
    media: '媒体', // Media
    navigation: '导航', // Navigation
    data: '数据', // Data
    form: '表单', // Form
    theAppSBlocks: '应用的块', // The app's blocks
    dragOntoThePage: '拖到页面上，或点击添加', // Drag onto the page, or click to add
    searchBlocks: '搜索块…', // Search blocks…
    readyMadeSections: '现成的部分', // Ready-made sections
    dragOntoThePage2: '拖到页面上，或点击加在选中部分的后面', // Drag onto the page, or click to add it after the selected part
    globalBlocksShared: '全局块（各页共用）', // Global blocks (shared)
    changeItOnceEvery: '改一处，所有用到的页面都变', // Change it once: every page that uses it changes
    locked: '已锁定', // Locked
    shownWhen: '有显示条件', // Shown when …
    shownOnSomeWidths: '只在某些宽度显示', // Shown on some widths only
    removed: '删掉了', // removed
    changed: '改了', // changed
    moved: '移动了', // moved
    dragALayerTo:
      '拖动图层可以移动；Shift 点击多选。键盘：↑↓ 同级，← 上一级，→ 下一级，⌥↑↓ 移动，⌫ 删除，⌘D 复制，⌘Z 撤销。', // Drag a layer to move it; shift-click to select more. Keys: ↑↓ siblings, ← parent, → child, ⌥↑↓ move, ⌫ delete, ⌘D duplicate, ⌘Z undo.
    ofRevision: '版本 {rev} 的图层。之后：', // The layers of revision {rev}. Later:
  },
  media: {
    tooBig5Mb: '太大了（最多 5 MB）', // too big (5 MB at most)
    uploading: '上传中', // Uploading
    notDeleted: '没有删除', // Not deleted
    chooseAPicture: '选择图片', // Choose a picture
    mediaLibrary: '媒体库', // Media library
    useIt: '使用这个', // Use it
    upload: '上传…', // Upload…
    searchNames: '搜索文件名…', // Search names…
    orDropFilesHere: '也可以把文件拖到这里。大照片会先缩小到 2400 像素。', // Or drop files here. Big photos are made 2400 pixels at most first.
    nothingFound: '没有找到', // Nothing found
    noFilesYetUpload: '还没有文件，上传一个吧', // No files yet: upload one
    copyAddress: '复制地址', // Copy address
    delete: '删除', // Delete
    deleteName: '删除 {name}？用到它的页面会显示不出来。', // Delete {name}? Pages that show it will miss it.
  },
  modulesPanel: {
    modules: '代码模块', // Code modules
    module: '模块', // Module
    pages: '页面', // Pages
    new: '新建', // New
    noneYet: '还没有。由 devadmin 编写；页面用「代码模块」区块显示它。', // None yet. Devadmin writes them; pages show them with the block Code module.
    choose: '网站用的带脚本的 HTML：广告、地图、别的网站的组件。devadmin 编写并声明它要什么参数；做页面的人放一个「代码模块」区块，填参数。', // Html with its scripts, for the web site: an ad, a map, the widget of another site. Devadmin writes it and says what it takes; whoever makes pages adds the block Code module and fills that in.
    off: '已停用', // off
    replacedBy: '→ v{v}', // → v{v}
    leaveUnsaved: '模块没有保存，要离开吗？', // The module is not saved. Leave it?
    saved: '已保存为版本 {v}。页面继续用原来的版本，直到在页面里换掉。', // Saved as version {v}. Pages go on with the version they have until it is changed there.
    save: '保存', // Save
    saveVersion: '保存为版本 {v}', // Save as version {v}
    delete: '删除', // Delete
    deleteSure: '删除模块 {id} 和它的所有版本？', // Delete the module {id} with all its versions?
    idHint: 'a-z 0-9 -：ad-banner。页面用它来指定模块', // a-z 0-9 -: ad-banner. Pages know it by this
    label: '名称', // Label
    hint: '用途', // What it is for
    params: '参数', // Parameters
    paramsHint: '页面要填的内容', // What the pages fill in
    addParam: '参数', // Parameter
    name: '名字', // Name
    kind: '类型', // Kind
    default: '默认值', // Default
    takes: '接受', // Takes
    patternHint: '文字：整个值必须匹配的正则表达式。选项：用逗号分开的值。数字：从–到（1-10）', // A text: a regular expression that the whole value must be. A choice: the values, with commas. A number: from–to (1-10)
    needed: '必填', // Needed
    neededHint: '没有它就什么都不显示', // Nothing is shown without it
    howValuesGo: '参数怎么进到 HTML 里', // How the values get into it
    preview: '用默认值预览', // Preview with the defaults
    versions: '版本', // Versions
    usedBy: '{n} 个页面在用：{pages}', // shown by {n}: {pages}
    open: '打开', // Open
    openHint: '放进编辑器（保存后成为最新版本）', // Into the editor (saved, it is the newest version)
    stateHint: '用这个版本的页面显示什么', // What pages with this version show
    shows: '显示自己', // shows itself
    showsNothing: '什么都不显示', // shows nothing
    showsOther: '显示 v{v}', // shows v{v}
    chooseOne: '（选择）', // (choose)
    noModules: '（还没有代码模块：由 devadmin 编写）', // (no code modules yet: devadmin writes them)
    gone: '已经没有模块 {id} v{v}。', // There is no module {id} v{v} any more.
    older: '现在显示 v{v}；已有 v{newest}', // v{v} is shown; v{newest} is there
    useNewest: '改用 v{v}', // Use v{v}
  },
  members: {
    member: '会员', // Member
    newMember: '新会员', // New member
    email: '邮箱', // Email
    name: '名字', // Name
    roles: '角色', // Roles
    commasBetweenMemberStaff: '逗号分开：member, staff, admin（页面和集合的权限用这些名字）', // Commas between: member, staff, admin (the access of pages and collections names them)
    newPassword: '新密码', // New password
    password: '密码', // Password
    emptyNotChangedA: '留空：不改。改了以后他在别处的登录都退出', // Empty: not changed. A new one signs them out everywhere
    atLeast8Characters: '至少 8 个字', // At least 8 characters
    save: '保存', // Save
    deleteTheMember: '删除会员', // Delete the member
    delete: '删除', // Delete
    emailOrName: '邮箱或名字', // Email or name
    search: '搜索', // Search
    signedUp: '注册', // Signed up
    lastSignIn: '最近登录', // Last sign-in
    edit: '编辑', // Edit
    switchOff: '停用', // Switch off
    switchOn: '启用', // Switch on
    deleteEmail: '删除 {email}？他保存的记录留着（created_by 是 m{id}）。', // Delete {email}? The records they saved stay (created_by m{id}).
    inAll: '共 {n} 个', // {n} in all
    offTitle: '这个网站没有开启会员。', // Members are switched off on this site.
    offHow: '访客不能注册和登录，这里也不能新建会员。开启的方法：在应用的 api/src/service/api.ts 里写', // Visitors can not sign up or sign in, and no member can be made here. To switch them on: in api/src/service/api.ts of the app,
    offThen: '，然后重新构建并启动服务器。', // , then build and start the server again.
  },
  menu: {
    saveAsGlobal: '存成全局区块…', // Save as a global block…
    saveAsGlobalTitle: '存成全局区块', // Save as a global block
    saveAsGlobalHint: '字母、数字、- _ .。页面从区块里的「全局区块」放进去；改一次，用到它的页面都变。', // Letters, digits, - _ . …
    idTaken: '已经有这个 id 的页面', // There is a page with this id
    useItHere: '这里', // Here
    useItHereHint: '这里换成这个全局区块', // Put the global block here instead of this block
    save: '保存', // Save
    duplicate: '复制一份', // Duplicate
    copy: '复制', // Copy
    cut: '剪切', // Cut
    pasteAfter: '粘贴到后面', // Paste after
    wrapInABox: '放进一个容器', // Wrap in a box
    wrapInARow: '放进一个横排', // Wrap in a row
    unwrapKeepWhatIs: '拆开（保留里面的块）', // Unwrap (keep what is inside)
    moveUp: '上移', // Move up
    moveDown: '下移', // Move down
    selectTheParent: '选中上一级', // Select the parent
    show: '显示', // Show
    hide: '隐藏', // Hide
    unlock: '解锁', // Unlock
    lockNoMovingNo: '锁定（不能移动和删除）', // Lock (no moving, no deleting)
    delete: '删除', // Delete
  },
  editor: {
    saveAs: '另存为…', // Save as…
    saveAsTitle: '把 {id} 另存为', // Save {id} as
    saveAsPage: '存成页面…', // Save as a page…
    saveAsMenu: '另存为副本、框架或全局区块', // Save as a copy, a frame or a global block
    saveAsHint: '副本包含还没保存的修改；这一个保持上次保存的样子。保存后在这里打开副本。', // The copy has what is not saved yet; this one stays as it was saved. The copy is opened here.
    saveAndOpen: '保存并打开', // Save and open
    phone: '手机', // Phone
    tablet: '平板', // Tablet
    laptop: '电脑', // Laptop
    wide: '宽屏', // Wide
    saved: '已保存', // Saved
    changed: '未保存…', // Changed…
    saving: '保存中…', // Saving…
    notSaved: '不能保存', // Not saved
    conflict: '有冲突', // Conflict
    uploading: '上传中', // Uploading
    uploaded: '已上传', // Uploaded
    problems: '检查结果', // Problems
    noProblems: '没有问题。', // No problems.
    style: '样式', // style
    events: '事件', // events
    widths: '按宽度显示', // widths
    condition: '显示条件', // condition
    hidden: '隐藏', // hidden
    locked: '锁定', // locked
    name: '名字', // name
    globalBlock: '全局块', // global block
    overrides: '修改的内容', // overrides
    titleDescription: '标题和描述', // title, description
    path: '地址', // path
    frame: '框架', // frame
    access: '谁能看', // access
    data: '数据', // data
    exposed: '可修改的内容', // exposed
    type: '类型', // type
    place: '位置', // place
    pageSettings: '页面设置', // Page settings
    new: '新加的', // new
    removed: '删掉了', // removed
    moved: '移动了', // moved
    revisions: '历史版本', // Revisions
    when: '时间', // When
    who: '谁', // Who
    published: '已发布', // Published
    view: '查看', // View
    restore: '恢复', // Restore
    scheduled: '时间定好了', // Scheduled
    publishAtATime: '定时发布…', // Publish at a time…
    takeOfflineAtA: '定时下线…', // Take offline at a time…
    cancelPublishing: '取消定时发布', // Cancel publishing
    cancelGoingOffline: '取消定时下线', // Cancel going offline
    backToThePages: '返回页面列表', // Back to the pages
    noPath: '（无地址）', // (no path)
    frame2: '框架', // Frame
    globalBlock2: '全局块', // Global block
    theLanguageOfThe: '编辑哪种语言的文字', // The language of the texts being edited
    theWidthThePage: '页面显示的宽度', // The width the page is shown at
    lightDark: '浅色 / 深色', // Light / dark
    undoZ: '撤销 ⌘Z', // Undo ⌘Z
    redoZ: '重做 ⇧⌘Z', // Redo ⇧⌘Z
    xRayAnOutline: '透视：给每个块画上虚线框', // X-ray: an outline around every block
    previewThePageWorks: '预览：页面可以点击', // Preview: the page works
    preview: '预览', // Preview
    save: '保存', // Save
    visitorsSeeItOnce: '发布后访客才能看到', // Visitors see it once it is published
    publish: '发布', // Publish
    publishOrTakeOffline: '定时发布、定时下线', // Publish or take offline at a time
    openThePublishedPage: '打开已发布的页面', // Open the published page
    theSameAsNow: '和现在的一样', // The same as now
    changes: '看变化', // Changes
    restoreThisOne: '恢复这个版本', // Restore this one
    backToNow: '回到现在的', // Back to now
    add: '添加', // Add
    layers: '图层', // Layers
    thisPageCouldNot: '打不开这个页面：', // This page could not be opened:
    content: '内容', // Content
    style2: '样式', // Style
    events2: '事件', // Events
    selectSomethingOnThe: '选择页面上的一个元素', // Select something on the page
    page: '页面', // Page
    backToRevision: '已恢复到版本 {rev}', // Back to revision {rev}
    revisionThen: '到时发布的是版本 {rev}，之后的修改不在里面（点这里再定一次）', // Revision {rev} is published then: later changes are not in it (press to set it again)
    revision: '正在看版本 {rev}', // Revision {rev}
    changesSince: '之后改了 {n} 处', // {n} changes since
    selected: '已选 {n} 个', // {n} selected
  },
  pages: {
    card: '卡片', // Card
    cards: '卡片', // Cards
    cardsHint: '列表怎样显示每一项（它的数据：item）；由列表或记录选择用哪一个。', // How a List shows each item (its data: item); a List or a record chooses one.
    status: '状态', // Status
    updated: '更新', // Updated
    saveAsFrame: '存成框架…', // Save as a frame…
    saveAsGlobal: '存成全局区块…', // Save as a global block…
    saveAsFrameTitle: '把 {id} 存成框架', // Save {id} as a frame
    saveAsGlobalTitle: '把 {id} 存成全局区块', // Save {id} as a global block
    saveAsPageTitle: '把 {id} 存成页面', // Save {id} as a page
    asFrameHint: '复制成一个框架（页面外面的部分）。页面放进去的位置是「页面内容」（Slot）：没有的话加在最后，再把它拖到该放的地方。页面在「框架」里选它。', // A copy of it as a frame …
    asGlobalHint: '把里面的内容复制成一个全局区块：页面从区块里的「全局区块」放进去；改一次，用到它的页面都变。', // A copy of what is in it as a global block …
    export: '导出', // Export
    exportSome: '导出…', // Export…
    exportHint: '把页面存成一个文件，在「导出 / 导入」里导入', // Pages in a file, to import in Site › Export / import
    pages: '页面', // Pages
    pagesWithAnAddress: '有地址的页面', // Pages with an address
    frames: '框架', // Frames
    whatIsAroundPages: '页面外面的部分：头部、菜单、底部。页面放在其中的“插槽”里。', // What is around pages: header, menus, footer. The page goes into its Slot.
    globalBlocks: '全局块', // Global blocks
    partsThatPagesShare: '各页共用的部分：改一处，处处都变。', // Parts that pages share: change once, changed everywhere.
    draft: '草稿', // Draft
    publishedChanged: '已发布 · 有修改', // Published · changed
    published: '已发布', // Published
    copy: '复制', // Copy
    newPage: '新页面', // New page
    newFrame: '新框架', // New frame
    newGlobalBlock: '新全局块', // New global block
    lettersDigits: '字母、数字、- _ .', // Letters, digits, - _ .
    path: '地址', // Path
    title: '标题', // Title
    startWith: '从这里开始', // Start with
    theIdMayHave: 'id 只能有字母、数字、- _ .（语言副本：en:home）', // The id may have letters, digits, - _ . (a copy for a language: en:home)
    makeAndOpen: '建立并打开', // Make and open
    page: '页面', // Page
    frame: '框架', // Frame
    globalBlock: '全局块', // Global block
    search: '搜索…', // Search…
    media: '媒体', // Media
    siteSettings: '网站设置', // Site settings
    design: '设计', // Design
    publish: '发布', // Publish
    takeItBackVisitors: '取消发布？访客将看不到它。', // Take it back? Visitors will not see it.
    unpublish: '取消发布', // Unpublish
    publishAtATime: '定时发布…', // Publish at a time…
    takeOfflineAtA: '定时下线…', // Take offline at a time…
    delete: '删除', // Delete
    noneYet: '还没有。', // None yet.
    copyFor: '{lang} 语言的副本', // A copy for {lang}
    copyShown: '访问 {path} 时显示这个副本，而不是用逐字翻译的原页面。适合内容很多的页面。', // {path} shows this copy instead of the texts of the page in {lang}: for pages with much content.
    revisionThen: '到时发布的是版本 {rev}，之后的修改不在里面', // Revision {rev} is published then: later changes are not in it
    deleteId: '删除 {id}？', // Delete {id}?
    copyForLang: '{lang} 语言副本', // Copy for {lang}
    more: '更多', // More
    openIt: '打开页面', // Open it
    exportFiles: '导出为静态网站', // Export as a static site
    exportFilesHint: '把页面导出为静态网站的文件，放到 GitHub Pages 等没有服务器的地方', // Pages as files for GitHub Pages and other hosts without a server
    deleteName: '删除 {name}？', // Delete {name}?
  },
  exportParts: {
    pages: '导出页面', // Export pages
    collections: '导出集合', // Export collections
    flows: '导出流程', // Export flows
    download: '下载（{n}）', // Download ({n})
    nothing: '至少选一个。', // Choose at least one.
    what: '「导出 / 导入」格式的文件：在那里导入，这个服务器或别的服务器都可以。', // A file in the format of Site › Export / import: import it there, on this server or another one.
    chosen: '选了 {n} 个', // {n} chosen
    records: '带上它们的记录', // With their records
  },
  static: {
    title: '导出为静态网站', // Export as a static site
    export: '导出', // Export
    what: '把页面导出为文件，给没有服务器的地方用，比如 GitHub Pages：一个 zip，每个页面一个 index.html，加上网站的脚本和媒体文件。把里面的内容放到那里提供网页的文件夹（GitHub：仓库的 docs/，或者 gh-pages 分支）。', // The pages as files for a host without a server, such as GitHub Pages: …
    folder: '文件夹', // Folder
    folderHint: '网站在那里的位置：仓库的 GitHub Pages 是 /<仓库名>；自己的域名或 <用户名>.github.io 就空着', // Where the site is on its host: …
    languages: '语言', // Languages
    pages: '页面', // Pages
    all: '全选', // all
    none: '全不选', // none
    hasParams: '带参数的地址：它有很多页', // An address with parameters: it has many pages
    notPublished: '还没有发布', // Not published
    follow: '也导出这些页面链接到的带参数的页面（比如列表里的每篇文章）', // Also the pages with parameters that these pages link to (each article of a list)
    serverOnly: '表单、登录和会变的列表需要服务器：导出的文件里显示的是导出时的样子，提交不了。', // Forms, sign-in and lists that change need the server: …
    nothing: '请选择页面和语言。', // Choose pages and languages.
    page: '第 {n} / {all} 页：{address}', // Page {n} of {all}: {address}
    file: '第 {n} / {all} 个文件：{name}', // File {n} of {all}: {name}
    problems: '导出了，但下面这些没有包括进去：', // Exported, but these were left out:
  },
  panels: {
    card: '卡片', // Card
    cardSample: '预览用的数据', // Shown here with
    cardSampleHint: '这里用这个集合的第一条记录作为 item（列表里显示它自己的每一项）', // The first record of this collection is its item here (a List shows its own items)
    noSample: '（无记录）', // (no record)
    adminMenu: '后台菜单', // In the admin menu
    showInTheAdmin: '放在后台菜单', // Show in the admin
    adminMenuHint: '显示在后台菜单的「管理」下面，点开就是这个页面。只有管理员能看（除非「谁能看」另外设置）。只显示已发布的页面。', // Under Manage in the admin menu …
    menuText: '菜单文字', // Text in the menu
    emptyTheTitle: '空：页面的标题', // Empty: the title of the page
    menuIcon: '图标', // Icon
    menuOrder: '顺序', // Order
    smallerFirst: '小的在前', // Smaller first
    pagesCanChangeThis: '页面里可以改这一项（再点一下取消）', // Pages can change this (press to stop)
    letThePagesThat: '让用到这个全局块的页面可以改这一项', // Let the pages that use this global block change this
    globalBlock: '全局块', // Global block
    editThisGlobalBlock: '编辑这个全局块 →', // Edit this global block →
    thisGlobalBlockLets: '这个全局块没有可修改的内容。', // This global block lets nothing be changed.
    goesTo: '链接到', // Goes to
    aPathOfThe: '页面地址或网址', // A path of the site or an address
    whenPressed: '点击时', // When pressed
    severalActionsSeeEvents: '有多个动作：在“事件”里编辑', // Several actions: see Events
    settingsOfThisElement: '元素设置', // Settings of this element
    name: '名字', // Name
    shownInTheLayers: '在图层和路径中显示', // Shown in the layers
    shownWhen: '显示条件', // Shown when
    anExpressionStateCount: '表达式，如 state.count > 0', // An expression: state.count > 0
    shownOn: '在这些宽度显示', // Shown on
    switchedOff: '关闭', // Switched off
    notShownAnywhereKept: '不显示，但保留在页面里', // Not shown anywhere, kept in the page
    locked: '已锁定', // Locked
    notMovedOrDeleted: '不能移动或删除', // Not moved or deleted by mistake
    thisBlockHasNo: '这个块没有内容字段；在“样式”里设置外观。', // This block has no fields: its look is in Style.
    frame: '框架', // Frame
    page: '页面', // Page
    path: '地址', // Path
    shownByIdOnly: '（只能用 id 显示）', // (shown by id only)
    params: '参数：', // Params:
    title: '标题', // Title
    description: '描述', // Description
    forSearchEnginesAnd: '搜索引擎和分享时显示', // For search engines and sharing
    shareImage: '分享图片', // Share image
    theHeaderMenusAnd: '页面外面的头部、菜单、底部', // The header, menus and footer around the page
    noFrame: '无框架', // No frame
    whoMaySeeIt: '谁能看', // Who may see it
    onlySignedIn: '需要登录', // Only signed in
    roles: '角色', // Roles
    separatedByCommasAny: '逗号分开；任一角色可看', // Separated by commas: any of them
    paramsForThePreview: '预览用的参数', // Params for the preview
    whatAUseMay: '可修改的内容', // What a use may change
    whereItIsUsed: '引用这个块的地方可以改这些值', // Where it is used, these may be changed
    exposedJsonNameNode: '可修改的内容（JSON）：名字 → { node, prop, label }', // Exposed (JSON): name → { node, prop, label }
    edit: '编辑…', // Edit…
    data: '数据', // Data
    fetchedOnTheServer: '页面显示前在服务器上取得的数据：集合的记录等', // Fetched on the server before the page is shown: records of collections …
    siteSettings: '网站设置…', // Site settings…
    clickSomethingOnThe: '点页面上的元素来编辑它。', // Click something on the page to edit it.
    unknownBlock: '未知的块：{type}（应用里没有定义）', // Unknown block: {type} (not defined by the app)
    sameAsPage: '和页面 {id} 的地址相同', // The same as page {id}
    defaultFrame: '默认（{frame}）', // Default ({frame})
    none: '无', // none
  },
  schedule: {
    publish: '发布', // publish
    offline: '下线', // offline
    inAnHour: '1 小时后', // In an hour
    tomorrow900: '明天 9:00', // Tomorrow 9:00
    nextMonday900: '下周一 9:00', // Next Monday 9:00
    publishAtATime: '定时发布', // Publish at a time
    takeOfflineAtA: '定时下线', // Take offline at a time
    change: '修改', // Change
    set: '定好', // Set
    aNoteOptional: '说明（可不填）', // A note (optional)
    whatIsPublishedThen:
      '到时发布的是现在的草稿（存好的这一版）。之后再改的内容不在里面：要发布它们，就再定一次时间。现在就发布的话，这个定时会取消。', // What is published then is the draft as it is now (saved). Later changes are not in it: to publish them too, set the time again. Publishing now cancels this.
    thenVisitorsNoLonger: '到时访客就看不到这一页了（草稿还在，可以再发布）。', // Then visitors no longer see it (the draft stays: it can be published again).
    cancelIt: '取消这个定时', // Cancel it
    chooseATime: '请选一个时间', // Choose a time
    theDraftCouldNot: '没能先保存草稿', // The draft could not be saved first
    thatTimeHasPassed: '这个时间已经过了', // That time has passed
    itMustGoOffline: '下线时间要在发布时间之后', // It must go offline after it is published
    thePageWasChanged: '页面在别处被改过，请重新打开', // The page was changed elsewhere: open it again
    setNow: '现在定的是 {at}（{by}）。', // Set now: {at} ({by}).
  },
  siteSettings: {
    swatches: '色板', // Swatches
    swatchesHint: '背景和上面的文字颜色：{ "brand": { "light": "linear-gradient(135deg, #f97316, #db2777)", "dark": "#7c2d12", "text": "#fff" } }', // Backgrounds with their texts: …
    palettes: '配色方案', // Palettes
    palettesHint: '另外几套颜色和色板：{ "warm": { "label": "暖色", "colors": { "brand": "#ea580c" }, "swatches": { … } } }；设备可以选一个（set local.palette）', // Other sets of colors and swatches: …
    palette: '配色方案', // Palette
    paletteHint: '设备没有选择时用这个', // Shown when the device has chosen none
    anObjectIsNeeded: '需要一个对象', // An object is needed
    edit: '编辑…', // Edit…
    siteSettings: '网站设置', // Site settings
    siteName: '网站名', // Site name
    languages: '语言', // Languages
    theFirstIsThe: '第一个是默认语言（地址没有前缀）', // The first is the default (no prefix in the address)
    defaultFrame: '默认框架', // Default frame
    none: '无', // None
    colorsName: '颜色（$名字）', // Colors ($name)
    sharedTextsT: '共用文字（$t）', // Shared texts ($t)
    namesOfTheLanguages: '语言的名字', // Names of the languages
    headCode: 'head 中的代码', // Code in the head
    headCodeHint: '原样放进每个网页的 <head>（广告、统计、验证标签）；应用里不放。只有 devadmin 能修改。', // Put into the <head> of every web page…
    onlyDevadmin: '只有 devadmin 能修改。', // Only devadmin changes it.
    rootFiles: '根目录文件', // Files at the root
    rootFilesHint: 'app-ads.txt、ads.txt、.well-known/security.txt、自己的 robots.txt、google1234.html（devadmin）', // …
    rootFilesIntro: '放在网站根目录：https://your.site/app-ads.txt。名字用字母、数字、. _ -，以 .txt、.html、.xml 或 .json 结尾；.html 文件只有 devadmin 能写。', // Served at the root of the site…
    addFile: '添加文件', // A file
    plugins: '插件', // Plugins
    pluginsHint: '应用的代码带来的数据、流程步骤和路由', // Code of the app that brings data, steps of flows and routes
    pluginData: '数据', // data
    pluginSteps: '步骤', // steps
    pluginCollections: '集合', // collections
    pluginRoutes: '路由', // routes
    save: '保存', // Save
  },
  style: {
    swatch: '色板', // Swatch
    swatchHint: '网站的一个背景和它的文字颜色：里面的内容都用它的颜色', // A background of the site with its text: what is inside takes its colors
    allWidths: '全部宽度', // All widths
    n768Tablet: '≥768 平板', // ≥768 tablet
    n992Laptop: '≥992 电脑', // ≥992 laptop
    n1400Wide: '≥1400 宽屏', // ≥1400 wide
    selectSomethingOnThe: '选择页面上的一个元素', // Select something on the page
    changesApplyTo: '修改应用于：', // Changes apply to:
    whileItIsPressed: '按下时的样式', // While it is pressed
    pressed: '按下', // Pressed
    layout: '布局', // Layout
    direction: '方向', // Direction
    vertical: '竖排', // Vertical
    horizontal: '横排', // Horizontal
    justify: '主轴对齐', // Justify
    start: '开头', // Start
    center: '居中', // Center
    end: '末尾', // End
    spaceBetween: '两端分布', // Space between
    spaceAround: '环绕分布', // Space around
    spaceEvenly: '平均分布', // Space evenly
    alignItems: '交叉对齐', // Align items
    stretch: '拉伸', // Stretch
    wrap: '换行', // Wrap
    noWrap: '不换行', // No wrap
    gap: '间距', // Gap
    inItsContainer: '在父容器中', // In its container
    fillFlex: '占满剩余', // Fill (flex)
    alignSelf: '自身对齐', // Align self
    shrink: '可压缩', // Shrink
    no: '否', // No
    yes: '是', // Yes
    size: '大小', // Size
    width: '宽', // Width
    height: '高', // Height
    minW: '最小宽', // Min W
    minH: '最小高', // Min H
    maxW: '最大宽', // Max W
    maxH: '最大高', // Max H
    ratio: '宽高比', // Ratio
    spacing: '间距', // Spacing
    padding: '内边距', // Padding
    margin: '外边距', // Margin
    padX: '左右内', // Pad X
    padY: '上下内', // Pad Y
    marX: '左右外', // Mar X
    marY: '上下外', // Mar Y
    text: '文字', // Text
    theTextsInsideTake: '容器里的文字会继承这些设置。', // The texts inside take these.
    color: '颜色', // Color
    fontSize: '字号', // Font size
    lineH: '行高', // Line h.
    letterSpacing: '字距', // Letter spacing
    weight: '粗细', // Weight
    light300: '细 300', // Light 300
    normal400: '常规 400', // Normal 400
    medium500: '中 500', // Medium 500
    semibold600: '半粗 600', // Semibold 600
    bold700: '粗 700', // Bold 700
    heavy800: '特粗 800', // Heavy 800
    align: '对齐', // Align
    left: '左', // Left
    right: '右', // Right
    italic: '斜体', // Italic
    normal: '普通', // Normal
    decoration: '装饰线', // Decoration
    none: '无', // None
    under: '下划线', // Under
    through: '删除线', // Through
    font: '字体', // Font
    gradient: '渐变', // Gradient
    background: '背景', // Background
    border: '边框和圆角', // Border
    thickness: '粗细', // Thickness
    radius: '圆角', // Radius
    top: '上', // Top
    bottom: '下', // Bottom
    shadow: '阴影', // Shadow
    effects: '效果', // Effects
    overflow: '超出部分', // Overflow
    visible: '显示', // Visible
    hidden: '裁掉', // Hidden
    opacity: '不透明度', // Opacity
    scale: '缩放', // Scale
    rotate: '旋转°', // Rotate°
    moveX: '移动 X', // Move X
    moveY: '移动 Y', // Move Y
    position: '位置', // Position
    absolute: '绝对', // Absolute
    layer: '层级', // Layer
    numbersArePixels50: '数字是像素；也可以写 50%、auto。颜色可以用主题颜色（$primary），会随深色模式变化。', // Numbers are pixels; 50% and auto work too. Theme colors ($primary) follow dark mode.
  },
  ui: {
    nRows: '共 {n} 个', // {n} in all
    cancel: '取消', // Cancel
    ok: '确定', // OK
    clear: '清除', // Clear
    drop: '放弃', // Drop them / Drop it
    overwriteQ: '它在 {at} 被 {by} 保存过（在你打开之后）。用这里的内容覆盖吗？', // It was saved at {at} by {by}, after you opened it here. Overwrite that with what is here?
    savedMeanwhile: '别人保存过', // Saved by someone else
    overwrite: '覆盖', // Overwrite
    save: '保存', // Save
    delete: '删除', // Delete
  },
  blocks: {
    codeModule: '代码模块', // Code module
    module: '模块', // Module
    moduleHint: 'devadmin 写的网站代码（广告、地图、组件）：网站 › 代码模块', // Code of the web site that devadmin wrote (an ad, a map, a widget): Site › Code modules
    moduleField: '结果写入字段', // Its answer goes to the field
    moduleFieldHint: '在表单里：会给出一个值的模块（验证码、手写签名）', // In a form: a module that gives a value (a captcha, a signature)
    moduleInApps: 'App 里改为显示', // In the apps instead
    chooseModule: '选择一个代码模块', // Choose a code module
    readOnlyWhen: '什么时候只读', // Read only when
    readOnlyWhenHint: '表达式：form.values.kind == \'fixed\'；true：总是', // An expression: form.values.kind == 'fixed'; true: always
    workedOut: '自动计算', // Worked out
    workedOutHint: '表达式：form.values.qty * form.values.price。只用来显示：保存的值由服务器算（集合里这个字段的 compute）', // An expression: form.values.qty * form.values.price. Shown only: what is kept is worked out on the server (compute of the field in its collection)
    optionsFilter: '只列出这些记录', // Only the records with
    optionsFilterHint: '引用字段：{ "province": { "$bind": "form.values.province" } }', // A reference: { "province": { "$bind": "form.values.province" } }
    offWhen: '什么时候不可用', // Off when
    offWhenHint: '表达式：!form.valid', // An expression: !form.valid
    layout: '排列', // Layout
    'layout.grid': '网格（按宽度分列）', // Grid (columns by width)
    'layout.wide': '上下排列', // One under another
    'layout.list': '列表（中间有分隔线）', // A list with lines between
    'layout.rank': '排行榜（1、2、3 …）', // A ranking (1, 2, 3 …)
    'layout.scroll': '横向滚动一行', // A row that scrolls
    'layout.scroll2': '横向滚动两行', // Two rows that scroll
    'layout.scroll3': '三个一组横向滚动', // Lists of three that scroll
    'layout.feature': '大图横向滚动', // Big ones that scroll
    'layout.bento': '一大几小', // One big, then smaller
    'layout.columns': '分栏（一栏内上下排列）', // Columns, one item under another
    'layout.icons': '居中小图标', // Small ones in the middle
    'layout.chips': '并排（按内容宽度）', // Side by side, as wide as they are
    itemWidth: '每项宽度', // Width of an item
    itemWidthHint: '0：用排列的默认值（滚动的行、图标）', // 0: of the layout (rows that scroll, icons)
    card: '卡片', // Card
    cardHint: '每一项用的卡片（网站 › 卡片）；不选：用“每一项”里的区块', // A card for each item (Site › Cards); none: the blocks of Each item
    cardProps: '卡片的值', // Values of the card
    cardPropsHint: '卡片允许修改的属性：{ "showPrice": false }', // The props that the card lets change: { "showPrice": false }
    cardSwatch: '每一项的背景', // Background of each item
    cardRadius: '每一项的圆角', // Corners of each item
    cardPadding: '每一项的内边距', // Space inside each item
    cardPaddingHint: '每一项有背景时', // With a background of each item
    deco: '装饰线', // Decorative line
    decoKind: '样式', // Kind
    'deco.solid': '实线', // Solid
    'deco.gradient': '渐变', // Gradient
    'deco.fade': '两端淡出', // Fading out
    'deco.glow': '发光', // Glowing
    'deco.neon': '霓虹（颜色轮换）', // Neon (its colors in turn)
    'deco.laser': '激光（光点跑过）', // Laser (a light runs along)
    'deco.shine': '渐变加闪光', // Gradient with a shine
    'deco.wave': '流动条纹', // Moving stripes
    'deco.bands': '流动色带', // Moving bands
    'deco.dots': '圆点', // Dots
    'deco.dashes': '虚线', // Dashes
    decoColors: '颜色（色板）', // Colors (of a swatch)
    decoColorsHint: '不选：网站的主色', // None: the color of the site
    decoHeight: '高度', // Height
    decoLength: '长度', // Length
    decoLengthHint: '100%、40%，或数值：64', // 100%, 40%, or points: 64
    decoMove: '动起来', // Moves
    heading: '标题', // Heading
    text: '文字', // Text
    level: '级别', // Level
    oneH1PerPage: '每个页面一个 H1：页面的主标题', // One H1 per page: its main title
    text2: '文本', // Text
    someText: '一段文字。', // Some text.
    atMostLines: '最多行数', // At most lines
    n0All: '0：全部', // 0: all
    canBeCopied: '可选择复制', // Can be copied
    richText: '富文本', // Rich text
    textMarkdown: '文字 (Markdown)', // Text (Markdown)
    aTitleAParagraph: '## 一个标题\n\n一段带有**粗体**和[链接](/)的文字。', // ## A title  A paragraph with **bold** and a [link](/).
    fontSize: '字号', // Font size
    picture: '图片', // Picture
    description: '说明', // Description
    forScreenReadersAnd: '供读屏和搜索引擎使用', // For screen readers and search engines
    widthHeight: '宽高比', // Width / height
    n178Is16: '1.78 为 16:9，1 为正方形；0：按样式的高度', // 1.78 is 16:9, 1 is square; 0: by the height of the style
    fit: '适应', // Fit
    fillCutOff: '填满（裁切）', // Fill (cut off)
    wholePicture: '完整显示', // Whole picture
    stretch: '拉伸', // Stretch
    button: '按钮', // Button
    kind: '类型', // Kind
    main: '主要', // Main
    normal: '普通', // Normal
    outline: '描边', // Outline
    plain: '无边框', // Plain
    danger: '危险', // Danger
    size: '大小', // Size
    small: '小', // Small
    medium: '中', // Medium
    large: '大', // Large
    icon: '图标', // Icon
    fullWidth: '占满宽度', // Full width
    link: '链接', // Link
    aLink: '一个链接', // A link
    goesTo: '链接到', // Goes to
    color: '颜色', // Color
    list: '列表', // List
    data: '数据', // Data
    aDataSourceOf: '页面的数据源（集合的记录），或一个列表', // A data source of the page (records of a collection), or a list
    gap: '间距', // Gap
    atMost: '最多显示', // At most
    pageLinks: '分页链接', // Page links
    whenTheDataHas: '数据有多页时（?page=2）', // When the data has more pages (?page=2)
    pagerLinks: '‹ 上一页  2 / 5  下一页 ›（搜索引擎能跟着走）', // ‹ Previous  2 / 5  Next › (search engines follow them)
    pagerNumbers: '页码', // Page numbers
    pagerNone: '不显示（或者用「换页」区块）', // None (or a Pager block)
    pager: '换页', // Pages
    pagerDataHint: '和列表用同一份数据（记录的数据源）：换的是它的页', // The same data as the List (a data source of records): its pages
    pagerCompact: '‹ 2 / 5 ›（窄）', // ‹ 2 / 5 › (narrow)
    pagerJump: '跳到第几页的输入框', // A box to go to a page
    pagerSizes: '每页几条', // How many on a page
    pagerSizesHint: '可选的条数，如 10, 30, 50（?size=）；空：按数据源', // Choices, as 10, 30, 50 (?size=); empty: as the data source says
    pagerAlways: '只有一页也显示', // Also with one page
    align: '对齐', // Align
    left: '左', // Left
    center: '居中', // Center
    right: '右', // Right
    eachItem: '每一项', // Each item
    whenThereIsNone: '没有数据时', // When there is none
    form: '表单', // Form
    collection: '集合', // Collection
    orAnAccountOf: '或者：会员账号', // Or: an account of a member
    none: '（无）', // (none)
    signInSignUp: '会员登录、注册……（CmsApi 的 members）：字段是 email、password……', // Sign in, sign up … of the members of the site (CmsApi members): its fields are email, password …
    sendToAFlow: '提交给流程', // Send to a flow
    emptySavedInThe: '空：按集合的规则保存。选了流程：由流程检查和保存（它的回答就是 record）', // Empty: saved in the collection by its rules. A flow: it checks and saves (its answer is record)
    recordToChange: '要修改的记录', // Record to change
    n0ANewOne: '0：新建。修改页面上的一条记录：news.id', // 0: a new one. A record of the page: news.id
    valuesAtTheStart: '初始值', // Values at the start
    toChangeARecord: '修改页面上的记录：news', // To change a record of the page: news
    moreValuesForThe: '另外发给流程的值', // More values for the flow
    sentWithTheFields: '和字段一起发送：{ "items": { "$bind": "state.cart" }, "table": "{{params.t}}" }', // Sent with the fields: { "items": { "$bind": "state.cart" }, "table": "{{params.t}}" }
    emptyAfterItIs: '提交后清空', // Empty after it is sent
    field: '字段', // Field
    fieldOfTheCollection: '集合的字段', // Field of the collection
    label: '标签', // Label
    emptyTheNameOf: '留空：用字段的名称', // Empty: the name of the field
    placeholder: '占位文字', // Placeholder
    hint: '提示', // Hint
    shownAs: '显示为', // Shown as
    byItsType: '按字段类型', // By its type
    severalLines: '多行文字', // Several lines
    password: '密码', // Password
    choicesSideBySide: '单选按钮', // Choices side by side
    lines: '行数', // Lines
    sendButton: '提交按钮', // Send button
    send: '提交', // Send
    input: '输入框', // Input
    keptAsState: '保存为 state.', // Kept as state.
    otherBlocksReadIt: '别的块读它：{{state.q}}', // Other blocks read it: {{state.q}}
    valueAtTheStart: '初始值', // Value at the start
    theSearchOfThe: '地址里的搜索词：params.q', // The search of the address: params.q
    search: '搜索', // Search
    kind2: '种类', // Kind
    number: '数字', // Number
    refreshByItself: '自动刷新', // Refresh by itself
    everySeconds: '每隔几秒', // Every … seconds
    tabletAndWider768: '平板及以上 (768+)', // Tablet and wider (768+)
    laptopAndWider992: '笔记本及以上 (992+)', // Laptop and wider (992+)
    largeScreensOnly1400: '仅大屏 (1400+)', // Large screens only (1400+)
    alwaysSideBySide: '总是并排', // Always side by side
    page: '页面', // Page
    scrolls: '可滚动', // Scrolls
    offTheContentIs: '关闭：内容与窗口同高，在里面使用滚动区块', // Off: the content is as high as the window; use Scroll blocks inside
    fixedTop: '固定顶部', // Fixed top
    content: '内容', // Content
    fixedBottom: '固定底部', // Fixed bottom
    section: '区段', // Section
    contentWidth: '内容宽度', // Content width
    centered: '居中', // Centered
    fullWidth2: '全宽', // Full width
    maxWidth: '最大宽度', // Max width
    box: '容器', // Box
    row: '横排', // Row
    columns: '分栏', // Columns
    sideBySideFrom: '并排宽度', // Side by side from
    column: '栏', // Column
    shareOfTheWidth: '宽度比例', // Share of the width
    n1And2The: '1 和 2：第二栏是两倍宽', // 1 and 2: the second is twice as wide
    fixedWidthPx: '固定宽度 (px)', // Fixed width (px)
    n0ByItsShare: '0：按比例', // 0: by its share
    columnsOnPhones: '手机列数', // Columns on phones
    columnsOnTablets768: '平板列数 (768+)', // Columns on tablets (768+)
    columnsOnLaptops992: '笔记本列数 (992+)', // Columns on laptops (992+)
    columnsOnLargeScreens: '大屏列数 (1400+)', // Columns on large screens (1400+)
    grid: '网格', // Grid
    scrollArea: '滚动区域', // Scroll area
    sideways: '横向', // Sideways
    space: '空白', // Space
    fillTheFreeSpace: '占满剩余空间', // Fill the free space
    inARowWhat: '在横排中：把后面的内容推到末尾', // In a row: what comes after it goes to the end
    line: '分隔线', // Line
    pageContent: '页面内容', // Page content
    item: '菜单项', // Item
    menu: '菜单', // Menu
    items: '菜单项', // Items
    home: '首页', // Home
    blog: '博客', // Blog
    about: '关于', // About
    subItems: '子菜单', // Sub items
    direction: '方向', // Direction
    inARow: '横排', // In a row
    inAColumn: '竖排', // In a column
    onNarrowScreens: '窄屏时', // On narrow screens
    alwaysShown: '一直显示', // Always shown
    aButtonOnPhones: '手机上变成 ☰ 按钮 (< 768)', // A ☰ button on phones (< 768)
    aButtonBelow992: '小于 992 变成 ☰ 按钮', // A ☰ button below 992
    colorOfTheCurrent: '当前页的颜色', // Color of the current page
    tabs: '标签页', // Tabs
    look: '样式', // Look
    aLineUnder: '下划线', // A line under
    pills: '胶囊', // Pills
    first: '第一页', // First
    second: '第二页', // Second
    tab: '标签', // Tab
    tab2: '标签页', // Tab
    title: '标题', // Title
    accordion: '折叠面板', // Accordion
    severalOpenAtOnce: '可同时展开多个', // Several open at once
    theFirstIsOpen: '第一项默认展开', // The first is open
    aQuestion: '一个问题', // A question
    theAnswer: '回答。', // The answer.
    anotherQuestion: '另一个问题', // Another question
    itsAnswer: '它的回答。', // Its answer.
    accordionItem: '折叠项', // Accordion item
    carousel: '轮播', // Carousel
    n24AWide: '2.4 是横幅；1.78 是 16:9', // 2.4: a wide banner; 1.78: 16:9
    goesOnByItself: '自动播放', // Goes on by itself
    secondsOnEach: '每张停留秒数', // Seconds on each
    dots: '圆点', // Dots
    arrows: '箭头', // Arrows
    slides: '幻灯片', // Slides
    firstSlide: '第一张', // First slide
    secondSlide: '第二张', // Second slide
    listOnlyFirst: '列表：{n} 项，这里只显示第一项', // List: {n} items, only the first is shown here
    whenNone: '没有数据时：', // When there is none:
    shownWhenNone: '+ 没有数据时显示', // + shown when there is none
    noCollection: '没有集合 {name}', // No collection {name}
    chooseFormCollection: '选择表单的集合', // Choose the collection of the form
    noField: '没有字段 {name}', // No field {name}
    chooseField: '选择集合的字段', // Choose a field of the collection
    refreshesEvery: '每 {n} 秒刷新', // Refreshes every {n} s
    pageGoesHere: '页面的内容在这里', // The page goes here
    dropEachItem: '+ 每一项（用 item 取数据）', // + each item (its data: item)
    dropFixedTop: '+ 固定顶部', // + fixed top
    dropFixedBottom: '+ 固定底部', // + fixed bottom
    siteMenu: '网站的菜单', // Menu of the site
    siteMenuHint: '网站 › 菜单。不选：用下面这几项。', // Site › Menus. None: the items below.
    levels: '显示几级', // Levels shown
    links: '文字链接', // Links
    buttons: '按钮', // Buttons
    panelWidth: '面板宽度', // Width of a panel
    panelWidthHint: '打开全局块（大菜单）的项', // An item that opens a global block (a mega menu)
    sideMenu: '侧边菜单', // Side menu
    docs: '文档', // Docs
    gettingStarted: '入门', // Getting started
    whichItems: '显示哪些', // Which items
    allItems: '全部', // All
    theCurrentSection: '当前栏目下面的', // Those below the current top item
    showTitle: '上面加标题', // A title above
    openAll: '所有层都展开', // All levels open
    filled: '当前项填色', // The current one filled
    aLineAtTheSide: '旁边一条线', // A line at the side
    footerMenu: '页脚菜单', // Footer menu
    contact: '联系我们', // Contact
    help: '帮助', // Help
    faq: '常见问题', // FAQ
    columnWidth: '每栏宽度', // Width of a column
    titleColor: '标题颜色', // Color of the titles
    menuButton: '带菜单的按钮', // Button with a menu
    more: '更多', // More
    menuOpensAt: '菜单出现在', // The menu opens at
    theLeft: '左边', // The left
    theRight: '右边', // The right
    menuWidth: '菜单宽度', // Width of the menu
    breadcrumb: '面包屑', // Breadcrumb
    homeText: '首页', // The home page
    homeTextHint: '空着：不显示', // Empty: not shown
    separator: '分隔', // Between
    showCurrent: '最后显示当前页', // The current page at the end
    langSwitch: '语言切换', // Languages
    aButtonWithAMenu: '按钮加下拉', // A button with a menu
    shown: '显示', // Shown
    langNames: '名称（English、中文）', // Names (English, 中文)
    langCodes: '代码（EN、ZH）', // Codes (EN, ZH)
    menuItem: '菜单项', // Menu item
    withoutPicture: '没有图片时', // Without a picture
    withoutPictureHint: '没有图片时，在专属颜色上显示一段文字（书名、人名）', // A text on a color of its own (the title of a book, a name) when there is no picture
    withoutPictureSmall: '小字', // Its small text
    qrCode: '二维码', // QR code
    minHeight: '最小高度', // Height at least
    minHeightHint: '加载前预留的空间（广告：90）', // Room kept while it comes (an ad: 90)
    appLinks: '应用下载', // App links
    deepLink: '打开应用的地址', // Address that opens the app
    deepLinkHint: 'myapp://share/{{params.id}}（iPhone，以及没有下一项时的 Android）', // …
    androidIntent: 'Android intent', // Android intent
    openText: '打开应用按钮的文字', // Text of the button that opens the app
    autoOpen: '在手机上立即打开应用', // Open the app at once on a phone
    qrOnComputers: '电脑上显示二维码', // QR code on computers
    qrValue2: '二维码的地址', // Address of the QR code
    qrValue2Hint: '留空：本页', // Empty: this page
    soonText: '没有商店时的文字', // Text without a store
    darkBadges: '深色徽章', // Dark badges
    qrValue: '地址或文字', // Address or text
    itemAlsoCalled: '每一项也叫', // Each is also called
    itemAlsoCalledHint: '给每一项起个名字（product）：里面的列表仍能用 product.name', // A name for the item (product): a list inside it still sees product.name
    choice: '选择', // Choice
    keptAs: '保存为', // Kept as
    keptAsHint: 'size（页面的 state.size）、local.size（保存在设备上，所有页面可用）；在列表里：size_{{item.id}}', // size (state.size of the page), local.size (on the device for every page); in a list: size_{{item.id}}
    chips: '标签', // Chips
    segmented: '分段', // Segments
    stepper: '数字加减', // A number with − and +
    switch: '开关', // On or off
    options: '选项', // Options
    optionsHint: '值的列表或 { value, label }，或记录（item.specs、data.sizes）', // A list of values or { value, label }, or records (item.specs, data.sizes)
    valueField: '记录的值字段', // Value of a record
    labelField: '记录的显示字段', // Label of a record
    choiceStartHint: '不填：第一个选项（数字加减：最小值）', // Empty: the first option (a stepper: min)
    min: '最小', // Least
    max: '最大', // Most
    shortcut: '键盘按键', // Key of the keyboard
    key: '按键', // Key
    keyHint: 'ArrowLeft、ArrowRight、ArrowUp、ArrowDown、Enter、Escape、一个字母（j、k）、/ ……', // ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Enter, Escape, a letter (j, k), / …
    board: '看板', // Board
    boardAdd: '列上的 + 去哪', // The + of a column goes to
    boardAddHint: '/tasks/new?status={column}（空：没有 +）', // /tasks/new?status={column} (none: no +)
    boardCard: '每张卡片', // Each card
    boardCollectionHint: '移动卡片后保存到哪', // Where a moved card is saved
    boardColumns: '各列', // Columns
    boardColumnsHint: '代替选项：[{ "id": "todo", "title": "待办", "color": "#888", "limit": 5 }]', // Instead of the options: [{ "id": "todo", "title": "To do", "color": "#888", "limit": 5 }]
    boardField: '分列字段', // Column field
    boardFieldHint: '一个选项字段：每个选项一列', // A select field: a column for each of its options
    boardItemsHint: '记录：{{ tasks }}（页面的数据源）', // The records: {{ tasks }} (a data source of the page)
    boardLink: '点卡片去哪', // A card goes to
    boardLinkHint: '/tasks/{id}（{ } 里是记录的值）', // /tasks/{id} (the values of the record in { })
    boardLocked: '卡片不能移出的列', // Cards stay in
    boardLockedHint: '这些列的卡片不能移走：done', // Columns whose cards may not leave: done
    boardOrder: '排序字段', // Order field
    boardOrderHint: '数字字段，记住在列里的位置（空：不记）', // A number field for the place in a column (none: not kept)
    calendar: '日历', // Calendar
    calendarAdd: '点空白日子去哪', // An empty day goes to
    calendarAddHint: '/events/new?start={date}（空：不做什么）', // /events/new?start={date} (none: nothing)
    calendarCollectionHint: '拖动事件后保存到哪（空：不能拖）', // Where a dragged event is saved (none: they are not dragged)
    calendarColor: '颜色字段', // Color field
    calendarDay: '日', // Day
    calendarEnd: '结束字段', // End field
    calendarEndHint: '空：一小时（日期则一天）', // None: an hour (a day for a date)
    calendarItemsHint: '记录：{{ events }}（页面的数据源）', // The records: {{ events }} (a data source of the page)
    calendarLink: '点事件去哪', // An event goes to
    calendarList: '列表', // List
    calendarMonth: '月', // Month
    calendarPlace: '地点字段', // Place field
    calendarStart: '开始字段', // Start field
    calendarStartHint: '日期（整天）或日期时间', // A date (a whole day) or a datetime
    calendarView: '先显示', // First view
    calendarViews: '可切换的视图', // Views
    calendarWeek: '周', // Week
    height: '高度', // Height
    monday: '周一', // Monday
    sunday: '周日', // Sunday
    titleField: '标题字段', // Title field
    weekStart: '每周从哪天开始', // Weeks start on
    comments: '评论', // Comments
    commentsCollectionHint: '开了评论的集合（数据 › 集合 › 评论）', // One with comments (Data › the collection › Comments)
    commentsLogin: '登录页', // Sign in at
    packPreview: '预览新内容', // Preview of the content
    packPreviewHint: '说明', // Hint
    commentsRecord: '哪条记录', // The record
    commentsRecordHint: '它的 id：{{ record.id }}', // Its id: {{ record.id }}
    iconSize: '大小', // Size
    noticeBell: '通知铃铛', // Notice bell
    noticeBellTo: '点了去哪', // Goes to
    noticeList: '通知', // Notices
    shimmer: '加载时显示闪光', // Shimmer until it comes
    shimmerHint: '图片加载时显示灰色方块和划过的光（卡片的封面）', // A gray box with a band of light going over it while the picture loads (the covers of cards)
    'layout.iconGrid': '一行五个，每页十个可滑动（金刚区）', // Five a row, pages of ten that slide
    chart: '图表', // Chart
    chartDataHint: '数据行：{{ byMonth }}（集合按字段的计数和合计）', // Rows: {{ byMonth }} (counts and sums of a collection, by a field)
    chartKind: '类型', // Kind
    chartColumn: '柱状', // Columns
    chartBar: '条形', // Bars
    chartLine: '折线', // Lines
    chartArea: '面积', // Areas
    chartPie: '饼图', // Pie
    chartDonut: '环形', // Donut
    chartBars: '条形列表', // A list of bars
    chartLabel: '名称字段', // Label field
    chartLabelHint: '每行叫什么：数据的分组（created_at、category）', // What each row is called: a group of the data (created_at, category)
    chartValues: '数值字段', // Value fields
    chartValuesHint: '一个或几个：income, spending（每个一组；饼图用第一个）', // One or more: income, spending (a series each; a pie: the first)
    chartNames: '各组的名字', // Names of the series
    chartNamesHint: '收入, 支出（默认用字段名）；有“分组字段”时：in: 收入, out: 支出', // Income, Spending (default: the fields); with a series field: in: Income, out: Spending
    chartSeries: '分组字段', // Series field
    chartSeriesHint: '按两个字段汇总的行（月份和类型）：每种类型一组；数值字段是合计', // Rows of an aggregate by two fields (month and kind): a series for each kind; the value field: the sum
    chartColors: '颜色', // Colors
    chartColorsHint: '#16a34a, $brand（默认用图表的颜色）', // #16a34a, $brand (default: those of the charts)
    chartPrefix: '数字前面', // Before the numbers
    chartDecimals: '小数位', // Decimals
    chartStacked: '堆叠', // Stacked
    chartShowValues: '显示数字', // Numbers on it
    chartEmpty: '没有数据时', // Without data
    formOffline: '没网也能提交', // Also without a connection
    formOfflineHint: '新记录先存在设备上（local.outbox），联网后再发送', // A new record is kept on the device (local.outbox) and sent when there is a connection
    schedule: '日程（按天）', // Schedule of a day
    scheduleItemsHint: '这一天的记录：{{ bookings }}（页面的数据源）', // The records of the day: {{ bookings }} (a data source of the page)
    scheduleResources: '列', // Columns
    scheduleResourcesHint: '员工、房间…：{{ staff }}；没有就是一列', // The staff, the rooms …: {{ staff }}; none: one column
    scheduleResourceField: '分列的字段', // Field of the column
    scheduleResourceFieldHint: '记录里指明它在哪一列的字段（引用）', // The field of a record that names its column (a ref)
    scheduleResourceTitle: '列标题字段', // Title of a column
    scheduleDay: '日期', // Day
    scheduleDayHint: 'YYYY-MM-DD（地址里的 ?day=）；空：今天', // YYYY-MM-DD (the address: ?day=); empty: today
    scheduleSub: '第二行字段', // Second line field
    scheduleFrom: '从（几点）', // From (hour)
    scheduleTo: '到（几点）', // To (hour)
    scheduleHourHeight: '一小时的高度', // Height of an hour
    scheduleStep: '空闲时段每隔几分钟', // A free time every … minutes
    scheduleAdd: '点空闲时段去', // A free time goes to
    scheduleAddHint: '/book?staff={resource}&start={start}（还有 {date}、{time}；空：不能点）', // /book?staff={resource}&start={start} ({date}, {time} too; none: nothing)
    scheduleDays: '前一天和后一天', // The day before and after
  },
  menus: {
    dropChanges: '放弃这个菜单的修改吗？', // Drop the changes of this menu?
    deleteWithSub: '删除这一项和它下面的项吗？', // Delete this item and the items under it?
    saved: '已保存（草稿：发布后访客才看到）。', // Saved (a draft: Publish makes it the one visitors see).
    published: '已发布：访客现在看到的就是它。', // Published: visitors see it now.
    newMenu: '新建菜单', // New menu
    id: 'ID', // Id
    idHint: '字母、数字、- 和 _：main、footer-menu、docs。区块用它来指定菜单。', // Letters, digits, - and _: main, footer, docs. Blocks name the menu by it.
    idFirst: '先填 ID。', // An id first.
    badId: '字母、数字、- 和 _。', // Letters, digits, - and _.
    idTaken: '已经有这个 ID 的页面或菜单。', // There is a page or a menu with this id.
    noLangLeft: '每种语言都已经有副本了（或者网站只有一种语言）。', // Every language has its copy already (or the site has one language).
    langCopy: '某种语言的副本', // A copy for a language
    langCopyHint: '一般每一项的文字分语言填就够了。副本是这种语言单独的一份菜单（项目可以不同），这种语言的访客看到它。', // Usually the texts of each item are enough. A copy is a menu of its own for that language (other items): visitors in that language see it instead.
    deleteQ: '删除菜单 {id} 吗？用它的区块会改为显示它们自己的几项。', // Delete the menu {id}? Blocks that show it show their own items then.
    title: '菜单名称', // The name of the menu
    addPages: '添加页面', // Add pages
    addPagesHint: '每个选中的页面成为一项（文字是页面标题，可以再改）。地址里有 :id 的要在项上填值。', // Each page chosen is an item (its title, which can be changed). An address with :id needs a value: set it on the item.
    add: '添加', // Add
    noPageYet: '还没选页面', // no page yet
    records: '记录', // Records
    signsOut: '退出登录', // signs out
    noLink: '（不链接）', // (no link)
    noText: '（没有文字）', // (no text)
    guestsShort: '未登录', // not signed in
    membersShort: '已登录', // signed in
    panelShort: '面板', // panel
    offShort: '停用', // off
    up: '上移', // Up
    down: '下移', // Down
    outdent: '移出上一项（升一级）', // Out of the item above (a level up)
    indent: '放进上一项（成为子项）', // Into the item above (a sub item)
    addSub: '加子项', // A sub item
    copy: '复制一份', // A copy
    delete: '删除', // Delete
    empty: '还没有项目：+ 项目，或者 + 页面… 一次选几个页面。', // No items yet: + Item, or + Pages… to take some pages at once.
    pickRecord: '{c} 的一条记录', // A record of {c}
    pickRecordShort: '选一条记录…', // a record…
    choosePage: '（选一个页面）', // (choose a page)
    chooseItem: '选一项来修改。', // Choose an item to change it.
    text: '文字', // Text
    textHint: '每种语言一份；{{user.name}} 显示数据（登录的人）', // In each language; {{user.name}} shows data (who is signed in)
    goesTo: '链接到', // Goes to
    toPage: '页面', // A page
    toUrl: '地址', // An address
    toRecords: '集合的记录（每条一项）', // The records of a collection (an item each)
    toNone: '不链接（下面各项的标题）', // Nowhere (a title of the items under it)
    toLogout: '退出登录', // Sign out
    page: '页面', // Page
    paramHint: '地址里的值（/news/12 的 12）；{{params.id}} 用当前页面的值', // The value in the address (/news/12: 12); {{params.id}} takes the one of the page shown
    query: '? 后面', // After ?
    hash: '# 后面', // After #
    hashHint: '页面上的位置（锚点）', // A place on the page (its anchor)
    url: '地址', // Address
    urlHint: '/about，或者 https://…', // /about, or https://…
    collection: '集合', // Collection
    chooseCollection: '（选一个集合）', // (choose a collection)
    howMany: '几条', // How many
    orderBy: '排序', // In the order of
    defaultOrder: '（集合默认的）', // (the collection's)
    textField: '文字取自', // Text from
    titleField: '（标题字段）', // (the title field)
    filter: '只要这些', // Only these
    filterHint: '条件（JSON）：{"status":"published"}', // A filter (JSON): {"status":"published"}
    recordPage: '记录的页面', // The page of a record
    recordParam: 'id 填到', // Its id goes into
    recordsHint: '有文字时这一项展开是这些记录；没有文字时记录直接替代这一项。', // With a text this item opens to the records; without one the records are items in its place.
    newWindow: '新窗口打开', // In a new window
    icon: '图标', // Icon
    changeIcon: '换一个…', // Change…
    chooseIcon: '选择…', // Choose…
    description: '下面一行说明', // A line under it
    descriptionHint: '在下拉、侧边菜单、面板里显示', // Shown in a dropdown, a side menu, a panel
    badge: '角标', // Badge
    badgeHint: '旁边的短文字：新、3', // A short text beside it: New, 3
    whoSees: '谁能看到', // Who sees it
    everybody: '所有人', // Everybody
    guests: '只有没登录的', // Only those not signed in
    members: '只有登录的', // Only those signed in
    roles: '角色', // With a role
    rolesHint: '只给有这些角色之一的人（逗号分开）：admin, vip', // Only with one of these roles (a comma between): admin, vip
    panel: '打开面板', // Opens a panel
    panelHint: '打开这一项时显示一个全局块（大菜单），代替下面的项', // A global block shown when the item is opened (a mega menu), instead of the items under it
    noPanel: '（不打开面板）', // (no panel)
    off: '停用', // Switched off
    offHint: '保留在这里，不显示', // Kept here, not shown
    preview: '访客看到的（已保存的）', // As a visitor sees it (saved)
    previewHint: '没发布的页面、缺少值的链接，访客看不到。', // Items of pages that are not published, or without a value they need, are not shown to visitors.
    previewEmpty: '（没有）', // (nothing)
    menus: '菜单', // Menus
    new: '新建', // New
    noMenusYet: '还没有菜单。菜单做一次，页面上的区块（页头、侧边、页脚）来显示它。', // No menus yet. A menu is made once and shown by blocks on pages: the header, a side, the footer.
    menu: '菜单', // Menu
    chooseOrMake: '选一个菜单，或者新建一个（+ 新建）。', // Choose a menu, or make one (+ New).
    rename: '名称（每种语言）', // The name (in each language)
    changedSince: '发布后有修改', // changed since published
    publishedState: '已发布', // published
    draft: '草稿', // draft
    langCopyShort: '语言副本…', // Language copy…
    deleteMenu: '删除', // Delete
    save: '保存', // Save
    publish: '发布', // Publish
    item: '项目', // Item
    pagesMany: '页面…', // Pages…
    recordsItem: '记录', // Records
  },
  stepsPanel: {
    step: '步骤', // Step
    source: '来源', // Source
    steps: '步骤', // Steps
    new: '新建', // New
    ofCode: '这里写的', // Written here
    ofTheApp: '应用代码里的', // Of the app (code)
    ofLupineCms: 'lupine.cms 自带', // Of lupine.cms
    srcCode: '这里写的', // Here
    srcApp: '应用代码', // App code
    srcBuiltIn: 'lupine.cms', // lupine.cms
    noneYet: '还没有：「+ 新建」写一个。', // None yet: + New writes one.
    chooseOrWrite: '选一个步骤，或者写一个新的（+ 新建）：流程需要的事情没有合适的步骤时，写几行代码就有了。', // Choose a step, or write a new one …
    leaveUnsaved: '这个步骤还没保存，要离开吗？', // The step is not saved. Leave it?
    savedItIsIn: '已保存：流程里马上就能用。', // Saved: flows may use it now.
    deleteSure: '删除步骤 {type}？用到它的流程会在这一步出错。', // Delete the step {type}? …
    delete: '删除', // Delete
    save: '保存', // Save
    saveFirst: '先保存：测试运行的是保存后的步骤。', // Save it first: the test runs the saved step.
    notJson: '选项和输入要是 JSON。', // The options and the input: JSON.
    optName: '名字', // Name
    optKind: '类型', // Kind
    optLabel: '显示名', // Label
    optRequired: '必填', // Needed
    optRequiredHint: '没填的话流程不能保存', // A flow is not saved without it
    optRaw: '原样', // As written
    optRawHint: '原样传入（不解析 {{ }}），由代码自己读', // Given as written …
    addOption: '选项', // Option
    type: '类型', // Type
    typeHint: 'a-z 0-9 _ -，带一个点：text.slug、shop.points', // a-z 0-9 _ - with a dot …
    label: '在流程里的名字', // Name in Flows
    hint: '做什么', // What it does
    group: '分组', // Group
    whenItRuns: '什么时候运行', // When it runs
    whenHint: 'any：每次；check：只检查时也运行；save：只在保存时（写入）；init：页面或表单打开时', // any: always; …
    options: '选项', // Options
    optionsHint: '在流程里这个步骤要填的内容（代码里是 opts.<名字>）', // What the step asks for in Flows …
    code: '代码', // Code
    whatTheCodeGets: '代码能用什么', // What the code gets
    appStepHint: '应用代码里的步骤（defineAction）：在代码里修改。', // A step of the app's code …
    builtInHint: 'lupine.cms 自带的步骤。', // A step of lupine.cms.
    test: '测试', // Test
    testHint: '在一个只有这一步的流程里运行保存后的步骤。check：不写入（save 模式的步骤跳过）；save：真的运行。', // Runs the saved step …
    testOptions: '选项（JSON）', // Options (JSON)
    testInput: '流程的输入（JSON）', // Input of the flow (JSON)
    run: '运行', // Run
  },
  steps: {
    message: '错误提示', // Message
    emptyTheUsualOne: '空：默认的提示', // Empty: the usual one
    field: '哪个字段', // Field
    theFormShowsThe: '错误显示在表单的这个字段下面', // The form shows the error under this field
    value: '值', // Value
    collection: '集合', // Collection
    checkRequired: '检查：必填', // Check: required
    fields: '字段', // Fields
    namesOfTheInput: '输入的名字：name, email（或路径 input.a.b）', // Names of the input: name, email (or paths: input.a.b)
    checkEmail: '检查：邮箱', // Check: email
    checkLength: '检查：长度', // Check: length
    atLeast: '最少几个字', // At least
    atMost: '最多几个字', // At most
    checkANumberBetween: '检查：数的范围', // Check: a number between
    smallest: '最小', // Smallest
    largest: '最大', // Largest
    checkTheSame: '检查：两个值一样', // Check: the same
    aPasswordAndIts: '密码和确认密码', // A password and its repeat
    theOther: '另一个值', // The other
    checkAFormat: '检查：格式', // Check: a format
    format: '格式', // Format
    digits: '数字', // Digits
    letters: '字母', // Letters
    lettersAndDigits: '字母和数字', // Letters and digits
    phone: '电话', // Phone
    mobileChina: '中国手机号', // Mobile (China)
    postCodeChina: '中国邮编', // Post code (China)
    date20261231: '日期 2026-12-31', // Date 2026-12-31
    time0930: '时间 09:30', // Time 09:30
    dateAndTime2026: '日期时间 2026-12-31 09:30', // Date and time 2026-12-31 09:30
    webAddress: '网址', // Web address
    checkNotTaken: '检查：没有重复', // Check: not taken
    fieldOfTheCollection: '按集合的字段', // Field of the collection
    exceptTheRecord: '除了这条记录', // Except the record
    whenChangingOneInput: '修改时：{{input.id}}', // When changing one: {{input.id}}
    checkACondition: '检查：条件', // Check: a condition
    anErrorWhenIt: '条件不成立时报错：{{ input.end > input.start }}', // An error when it is not true: {{ input.end > input.start }}
    mustBeTrue: '要成立的条件', // Must be true
    createARecord: '新建记录', // Create a record
    data: '数据', // Data
    inputOrAValue: '{{input}}，或每个字段一个值', // {{input}}, or a value for each field
    changeARecord: '修改记录', // Change a record
    newValues: '改成', // New values
    saveARecordChange: '保存记录（有就改，没有就建）', // Save a record (change it, or create it)
    theFilterFindsIt: '按条件找：找到了改第一条，没有就新建（条件里 字段 = 值 的也写进新记录）', // The filter finds it: the first one is changed, or a new one is made (with the field = value of the filter)
    whichOne: '哪一条', // Which one
    deleteARecord: '删除记录', // Delete a record
    expandReferences: '展开关联', // Expand references
    getARecord: '取一条记录', // Get a record
    idOrAFilter: 'id（或用条件）', // id (or a filter)
    filter: '条件', // Filter
    listRecords: '取记录列表', // List records
    order: '排序', // Order
    atMost2: '最多', // At most
    n50ByDefault200: '默认 50，最多 200', // 50 by default, 200 at most
    countRecords: '数记录', // Count records
    if: '如果', // If
    condition: '条件', // Condition
    forEach: '对每一项', // For each
    list: '列表', // List
    eachIsCalled: '每一项叫', // Each is called
    switch: '按值分开', // Switch
    theFirstCaseWhose: '第一个值对上的情况运行；都不是时运行「都不是」', // The first case whose value matches runs; none: the else steps
    value2: '看哪个值', // Value
    case: '情况', // Case
    valueIs: '值是', // Value is
    severalWithCommasPaid: '多个用逗号分开：paid, done', // Several with commas: paid, done
    setAVariable: '设置变量', // Set a variable
    name: '名字', // Name
    varsName: 'vars.名字', // vars.name
    answer: '回答', // Answer
    aFormSSuccess: '表单的「提交成功后」拿到它（record）；记录写入前的流程：和记录一起写入', // A form's success gets it (record); before a record is written: written with it
    refuse: '拒绝', // Refuse
    emptyNotOfA: '空：不是某个字段的错误', // Empty: not of a field
    stop: '结束', // Stop
    runAnotherFlow: '运行另一个流程', // Run another flow
    flow: '流程', // Flow
    itsInput: '给它的输入', // Its input
    sendAMail: '发邮件', // Send a mail
    theAppGivesThe2: '.env 的 CMS_MAIL（smtps://用户:密码@主机:465），或 CmsApi 的 mail', // CMS_MAIL of the .env (smtps://user:password@host:465), or the mail option of CmsApi
    to: '收件人', // To
    commasBetweenEnvSite: '逗号分开；{{env.SITE_MAIL}}', // Commas between; {{env.SITE_MAIL}}
    subject: '标题', // Subject
    text: '正文', // Text
    replyTo: '回复到', // Reply to
    nextNumber: '下一个编号', // Next number
    orderNumbersAPrefix: '订单号：前缀 + 补零的数字（A000123）', // Order numbers: a prefix and a padded number (A000123)
    counter: '计数器', // Counter
    fromTheStartEach: '每天从头开始：pickup-{{today()}}', // From the start each day: pickup-{{today()}}
    startsAt: '从几开始', // Starts at
    prefix: '前缀', // Prefix
    digitsPadded: '位数（补零）', // Digits (padded)
    requestAnotherServer: '请求别的服务器', // Request another server
    publicHttpSAddresses: '只能是公网的 http(s) 地址；最多 1 MB，最长 30 秒', // Public http(s) addresses only; 1 MB, 30 seconds at most
    method: '方法', // Method
    address: '地址', // Address
    headers: '请求头', // Headers
    bodyJson: '内容（JSON）', // Body (JSON)
    timeOutSeconds: '超时（秒）', // Time out (seconds)
    aggregateRecords: '统计记录（计数、求和）', // Count and sum records
    aggregateHint: '不分组：一个对象（{ orders: 3, sales: 42 }）；分组：一个列表，每组一行', // Without groups: one object ({ orders: 3, sales: 42 }); with groups: a list, a row a group
    groupBy: '分组', // Group by
    measures: '计算', // Work out
    sort: '排序', // Sort
    limit: '最多', // At most
    collect: '收集成列表', // Gives the list of
    collectHint: '每次之后的值：{{ { id: item.id, sum: item.qty * item.price } }}（不填：次数）', // {{ { id: item.id, sum: item.qty * item.price } }} after each (none: how many)
    textSections: '把文字分成章节', // Cut a text into sections
    textSectionsHint: '一本书、一份手册：在标题行处切开（"第X章"、"Chapter N"，或一个规则），没有标题就按长度切。得到 { title, vol, body, words } 的列表', // A book, a manual: at the lines that are titles ("第X章", "Chapter N", or a pattern), else by length. A list of { title, vol, body, words }
    titlePattern: '标题（正则表达式）', // Titles (a regular expression)
    titlePatternHint: '空：第X章、第X回、Chapter N、序章……；^The [A-Z]', // Empty: 第X章, 第X回, Chapter N, Preface … ; ^The [A-Z]
    partSize: '没有标题时：每部分的字数', // Without titles: characters a part
    notify: '通知会员', // Tell members (a notice)
    notifyHint: '给每个会员一条通知（网站的铃铛），需要时也发邮件；不发给运行流程的人', // A notice for each member (the bell of the site), and a mail when asked; not to who runs the flow
    notifyLink: '点了去哪', // Where it goes
    notifyLinkHint: '/tasks/{{record.id}}', // /tasks/{{record.id}}
    notifyMail: '也发邮件', // Also by mail
    notifyMailHint: '网站能发邮件时（CMS_MAIL）', // When the site sends mail (CMS_MAIL)
    notifyMe: '也发给运行它的人', // Also to who runs it
    paymentCreate: '发起付款', // Ask for a payment
    paymentCreateHint: '给出付款的地址（{{steps.pay.url}}：页面打开它）；付款成功后，以服务器身份运行指定的流程', // Gives the address where it is paid ({{steps.pay.url}}: the page opens it); when it is paid, the flow runs as the server
    paymentAmount: '金额', // Amount
    paymentTitle: '付款内容', // What it is for
    paymentTitleHint: '订单 {{steps.order.code}}', // Order {{steps.order.code}}
    paymentCurrency: '币种', // Currency
    paymentCollection: '付款对应的记录：集合', // The record it pays: collection
    paymentId: '付款对应的记录：id', // The record it pays: id
    paymentFlow: '付款成功后运行的流程', // Flow when it is paid
    paymentFlowHint: '它的输入：payment、collection、id', // Its input: payment, collection, id
    paymentBack: '付款后回到（路径）', // Back to (a path)
    paymentLang: '付款内容的语言', // Language of the title
    paymentProvider: '付款方式', // Pay with
    paymentProviderHint: 'CMS_PAYMENT 里的一个（wechat、alipay）：{{input.pay}}；不填：第一个', // One of CMS_PAYMENT (wechat, alipay): {{input.pay}}; empty: the first
    notifyTitle: '标题', // Title
    notifyPush: '也推送到他们的 App', // Also to their apps (push)
    notifyPushHint: '网站配了推送钥匙时（lupine.cms/push）', // When the site has the keys of push (lupine.cms/push)
    pushSend: '推送到 App', // Push to the apps
    pushSendHint: '给会员的 App 或所有人的 App 发推送（不在网站上留通知）', // A push notification to the apps of members, or of everybody (no notice on the site)
    pushToHint: '{{record.created_by}}、id 列表（m12），或 all', // {{record.created_by}}, a list of ids (m12), or all
    notifyTo: '会员', // Members
    notifyToHint: '{{record.assignee}}、id 列表（m12）、带 id 的记录', // {{record.assignee}}, a list of ids (m12), records with their ids
    owner: '谁的记录', // Whose record
    ownerHint: '会员号（{{item.created_by}}）：记录属于这个会员（created_by），和会员自己建的一样；默认是运行流程的人', // A member id ({{item.created_by}}): the record is theirs (created_by), as if they made it; default: who runs the flow
  },
  appPacks: {
    withdrawQ: '撤回 {app} {version}？还没拿到它的应用会拿到前一个版本；已经在用它的应用继续用，直到发布更新的版本。', // Withdraw {app} {version}? …
    withdraw: '撤回', // Withdraw
    giveBack: '恢复', // Give back
    minTitle: '{app} 允许使用的最旧版本', // The oldest version of {app} that may be used
    min: '最旧允许版本', // Oldest allowed
    minHint: '包比它旧的应用会立刻加载最新的（不问现在还是下次启动）。空或 0：任何版本都可以。', // An app with an older pack loads the latest at once …
    aVersion: '一个版本号（整数；0：任何）', // A version (a whole number; 0: any)
    save: '保存', // Save
    notAPack: '不是页面包（用 lupine-cms app-pack build 生成）', // Not a pack (lupine-cms app-pack build makes them)
    released: '{app} {version} 已发布：应用下次检查时会拿到它。', // {app} {version} is released: apps take it at their next check.
    latestIs: '最新 {version}', // latest {version}
    noneGiven: '没有给应用的版本', // none given to apps
    minIs: '最旧允许 {version}', // oldest allowed {version}
    changedSince: '{version} 之后：{changed} 个改了，{added} 个新的，{removed} 个没了。发布新的包之前，应用从服务器拿这些。', // Since {version}: …
    changed: '改了的', // Changed
    added: '新的', // New
    removed: '没了的', // Gone
    same: '{version} 里的页面和现在发布的一样。', // The pages in {version} are as published now.
    version: '版本', // Version
    made: '生成', // Made
    releasedAt: '发布', // Released
    by: '发布人', // By
    size: '大小', // Size
    devices: '设备', // Devices
    devicesHint: '最近 30 天来问过的设备，按它们当时的版本', // Devices that asked in the last 30 days, by the version they had
    withdrawn: '已撤回', // withdrawn
    latest: '最新', // latest
    tooOld: '太旧', // too old
    intro: '放进原生应用里的页面。应用启动时用自带的包，过一会儿问有没有更新的；有就下载，现在或下次启动时用。', // The pages packed into native apps. …
    releaseFile: '发布一个包文件…', // Release a pack file…
    reload: '刷新', // Reload
    none: '这里还没有发布过应用的包。在应用的项目里：', // No app has a pack released here yet. In the project of the app:
    howRollback: '回滚到 {version}', // rollback to {version}
    howAdmin: '在这里生成', // made here
    howFile: '文件', // file
    howCli: '命令行', // command line
    keyed: '加密（密钥 {id}）', // encrypted (key {id})
    notKeyed: '不加密', // not encrypted
    keyGoOn: '还是发布吗？', // Release it all the same?
    keyChanged: '换了密钥', // Another key
    buildTitle: '{app} 的新包：{version}', // A new pack of {app}: {version}
    planLine: '{pages} 个页面和框架，{media} 张图片（{size}），语言 {langs}；{key}。', // {pages} pages and frames, …
    planLeft: '{n} 个没放进去（只给部分人看，或没选）。', // {n} left out …
    planMediaLeft: '{n} 张图片没放进去（太大或找不到）。', // {n} pictures left out …
    planChanges: '{version} 之后：{changed} 个改了，{added} 个新的，{removed} 个没了。', // Since {version}: …
    planSame: '页面和 {version} 里的一样。', // The pages are as in {version}.
    keyChangedText: '这次用的密钥（CMS_PACK_KEY）和最新的包不一样：用原来密钥打包的应用读不了这个包，会提示访客更新应用。', // The packs are made with another key …
    keyKnow: '我知道：照样发布', // I know: release it all the same
    kind: '发布为', // Release as
    kindRelease: '正式版（所有应用）', // the release (every app)
    kindPreview: '预览版（输入了预览码的应用）', // a preview (apps with the preview code)
    previewCodeIs: '预览码是 {code}。', // The preview code is {code}.
    previewNoCode: '还没有预览码：先在设置里设一个，不然没有应用拿得到预览版。', // No preview code yet …
    must: '立即使用', // At once
    mustHint: '包比它旧的应用不问用户，立刻加载这个（最旧允许版本变成这个版本）。', // Apps with an older pack load this one at once …
    mustText: '应用立刻加载', // apps load it at once
    note: '备注', // Note
    noteHint: '改了什么：给编辑看的，应用里不显示', // What changed: for the editors …
    keyTick: '先勾上「我知道」：密钥换了。', // Tick "I know" first: the key is another one.
    previewReleased: '{app} {version} 已作为预览版发布。', // {app} {version} is released as a preview.
    buildOk: '生成并发布', // Make and release
    rollbackTitle: '把 {app} 回滚到 {version}', // Roll {app} back to {version}
    rollbackText: '应用只接受更新的版本：{version} 的页面会作为一个新版本发布，所有应用都会重新拿到它们。', // Apps only take newer versions …
    rollbackWithdraw: '撤回', // Withdraw
    rollbackWithdrawHint: '出问题的版本：还没拿到它们的应用不会再拿到。', // The versions that went wrong …
    rolledBack: '{app} {version} 已发布，内容是 {from} 的页面。', // {app} {version} is released with the pages of {from}.
    rollback: '回滚', // Roll back
    deleteQ: '删除 {app} {version} 的文件？记录保留，但不能再下载，也不能再回滚到它。', // Delete the file of {app} {version}? …
    delete: '删除', // Delete
    promoteQ: '把预览版 {version} 转为正式版？所有应用下次检查时都会拿到它。', // Make the preview {version} the release? …
    promote: '转为正式版', // Make it the release
    promoted: '{app} {version} 现在是正式版。', // {app} {version} is the release now.
    detailsTitle: '{app} {version}', // {app} {version}
    how: '来源', // Came
    content: '内容', // In it
    contentText: '{pages} 个页面和框架，{media} 张图片，语言 {langs}', // {pages} pages and frames, …
    key: '密钥', // Key
    devicesText: '{n} 台在用；{c} 台读不了', // {n} use it; {c} can't read it
    downloads: '下载', // Downloads
    downloadsText: '完成 {done} 次，开始 {started} 次（30 天）', // {done} done, {started} started (30 days)
    deleted: '已删除', // deleted
    pruned: '未保留', // not kept
    againstBefore: '和 {version} 比：{changed} 个改了，{added} 个新的，{removed} 个没了', // Against {version}: …
    pagesIn: '页面', // Pages
    rollbackTo: '回滚到这个版本', // Roll back to this
    download: '下载文件', // Download the file
    settingsTitle: '{app} 的包', // The packs of {app}
    addTitle: '新应用', // A new app
    appName: '名称', // Name
    appNameHint: '和应用 package.json 里的 "lupineCms": { "pack": { "name" } } 一样', // As "lupineCms": …
    include: '页面', // Pages
    includeHint: '路径（/menu）、路径开头（/p/*）或 id，一行一个；空：所有人都能看的页面', // Paths (/menu), …
    exclude: '排除', // Not these
    langs: '语言', // Languages
    langsHint: '语言代码（zh、en）；空：网站的所有语言', // Codes (zh, en); …
    media: '图片', // Pictures
    mediaText: '把页面用到的图片放进包里（其他的应用会下载）', // the pictures the pages show go in …
    keep: '保留文件数', // Files kept
    keepHint: '保留最新几个正式版的文件（预览版和已删除的不算），加上设备还在用的版本；更旧的不能再回滚', // The files of the newest releases …
    previewCode: '预览码', // Preview code
    previewCodeHint: '测试人员在应用里输入：6 到 20 位字母和数字（内容里的「预览」块）；空：不发预览版，已经在预览的应用回到正式版', // What testers enter in the app …
    random: '随机', // Random
    codeDigits: '预览码：6 到 20 位字母和数字。', // The preview code: 6 to 20 letters and digits.
    adminsTitle: '谁可以发布包', // Who may release packs
    adminsText: 'devadmin 总是可以。下面是打开过「应用页面包」的编辑；勾上的人可以发布、回滚、撤回、删除包，也可以改设置。', // devadmin always may. …
    adminsNone: '还没有编辑打开过「应用页面包」：打开过的会出现在这里。', // No editor has opened App packs yet …
    previewTag: '预览', // preview
    previewIs: '预览 {version}', // preview {version}
    previewing: '输入了预览码的设备：{n}', // devices with the preview code: {n}
    build: '生成并发布…', // Make and release…
    settings: '设置…', // Settings…
    dailyTitle: '最近 30 天完成的下载：{n}', // Downloads done in the last 30 days: {n}
    cannotHint: '读不了它的设备（用别的密钥打包，或 lupine.cms 太旧）：它们会提示访客更新应用', // Devices that could not read it …
    cannot: '读不了', // Can't read
    downloadsHint: '最近 30 天完成的下载', // Downloads done in the last 30 days
    details: '详情', // Details
    add: '+ 应用', // + App
    admins: '谁可以发布…', // Who may release…
    onlyLook: '你可以查看；发布包的是 devadmin 和 devadmin 允许的编辑。', // You may look; …
    noneAdd: '或者在这里点「+ 应用」，再「生成并发布」。', // Or + App here, then Make and release.
  },
  packages: {
    package: '包', // Package
    newPackage: '新建包', // New package
    name: '名字', // Name
    nameHint: 'a-z、0-9、_ 和 -：shop、blog、core', // a-z, 0-9, _ and -: shop, blog, core
    label: '显示名', // Label
    version: '版本', // Version
    versionHint: '下一次导出或发布的版本（1.0.0、2026-12-19……）；正式站会列出它的发布记录', // What the next export or release is (1.0.0, 2026-12-19 …); the live site lists its releases
    description: '说明', // Description
    requires: '依赖', // Needs
    requiresHint: '正式站上要先有的包：这个包引用的东西可以在它们里面', // Packages that must be on the live site first: what this one points to may be in them
    noOther: '没有别的包', // No other package
    records: '一起发布的记录', // Records that go with it
    recordsHint: '分类、配置……：只写进正式站上还是空的集合', // Categories, settings …: written where the collection is empty on the live site
    noCollections: '包里没有集合', // No collection in it
    site: '网站设置', // Settings of the site
    siteHint: '一起发布：语言、文案、颜色（正式站只补上缺少的）', // Go with it: languages, texts, colors (the live site gets what it lacks)
    badName: '名字：a-z、0-9、_ 和 -，以字母开头', // The name: a-z, 0-9, _ and -, starting with a letter
    deleteSure: '删除包 {name}？里面的东西不会删除，会移到草稿区。', // Delete the package {name}? What is in it stays and goes to the draft area.
    target: '正式站', // Live site
    newTarget: '添加正式站', // New live site
    address: '地址', // Address
    addressHint: '正式站的地址：https://shop.example.com', // Of the live site: https://shop.example.com
    key: '钥匙', // Key
    keyKept: '空：保留原来的', // Empty: the one it has stays
    keyHint: '正式站「访问令牌」页面的一个令牌（或 <DEV_ADMIN_USER>:<密码>）。保存在这个站点上，之后不再显示', // A token of the Access tokens page of the live site (or <DEV_ADMIN_USER>:<password>). Kept on this site, never shown again
    removeTargetSure: '删除正式站 {name}（和它的钥匙）？', // Forget the live site {name} (and its key)?
    comparing: '正在和 {target} 比较……', // Comparing with {target}…
    releaseOf: '{name} {version} 发布到 {target}', // {name} {version} on {target}
    releaseSure: '现在把 {name} {version} 发布到 {target}？列为"删除"的会在那里删掉。', // Release {name} {version} on {target} now? What is listed as removed is deleted there.
    release: '发布', // Release
    releasing: '正在发布……', // Releasing…
    releasedOn: '已发布到 {target}', // Released on {target}
    releaseTo: '把 {name} 发布到', // Release {name} to
    compare: '比较', // Compare
    notAPackage: '不是包的文件（包 › 导出）', // Not the file of a package (Packages › Export)
    fileHere: '{name} {version}（文件）发布到这个站点', // {name} {version} (a file) on this site
    releaseHereSure: '把 {name} {version} 发布到这个站点？列为"删除"的会删掉。', // Release {name} {version} on this site? What is listed as removed is deleted.
    releasedHere: '已发布到这个站点', // Released on this site
    moveTo: '把选中的移到……', // Move the chosen to…
    draftArea: '草稿区', // Draft area
    'problem.draft': '在草稿区里', // is in the draft area
    'problem.other': '在别的包里', // is in another package
    'problem.missing': '不存在（会被忽略）', // is not there (left out)
    checkOf: '检查 {name}', // Check of {name}
    noProblems: '引用的东西都在包里，或者在它依赖的包里。', // Everything it points to is in it or in a package it needs.
    pointsTo: '引用', // points to
    addToIt: '放进 {name}', // Put it in {name}
    needIt: '依赖 {name}', // Needs {name}
    neverPublished: '从没发布过（按草稿发布）：{list}', // Never published (they go as drafts): {list}
    mediaUsed: '一起带上的媒体文件：{n}', // Media files with it: {n}
    intro: '每个页面、框架、全局块、菜单、集合、流程和代码步骤都属于一个包，或者在草稿区。包作为一个整体导出和发布；草稿区（复制的、试做的）永远不会。发布时新增和替换改过的，删除包里已经没有的；正式站的记录保留。', // Each page, frame, global block, menu, collection, flow and step of code is in a package, or in the draft area. A package is exported or released as a whole; the draft area (copies, tries) never is. A release adds and replaces what changed and removes what the package no longer has; the records of the live site stay.
    newGoTo: '新建的东西放进', // New things go to
    copiesDraft: '（复制的放进草稿区）', // (copies go to the draft area)
    releaseFile: '发布一个文件到这里……', // Release a file here…
    items: '项数', // Items
    lastRelease: '这里最近一次发布', // Last release here
    settings: '设置', // Settings
    check: '检查', // Check
    export: '导出', // Export
    releaseDots: '发布……', // Release…
    none: '还没有包：所有东西都在草稿区。', // No package yet: everything is in the draft area.
    fixFirst: '先修正出错的：有错误时什么都不会写入。', // Fix what has errors first: nothing is written while there are any.
    contents: '包里有什么', // What is in them
    all: '全部', // All
    nChosen: '选中 {n} 项', // {n} chosen
    toDraft: '移到草稿区', // To the draft area
    chooseAll: '全选显示的', // All shown
    kindCol: '类型', // Kind
    followsPage: '{name}（跟着它的页面）', // {name} (as its page)
    targets: '正式站', // Live sites
    targetsHint: '发布到哪里。正式站用它「访问令牌」页面的令牌接收发布；命令行 lupine-cms release <文件> --to=<地址> 也一样。', // Where releases go. The live site takes them with a token of its Access tokens page; lupine-cms release <file> --to=<address> does the same from a command line.
    hasKey: '已保存钥匙', // key kept
    noKey: '没有钥匙', // no key
    'kind.page': '页面', // Page
    'kind.frame': '框架', // Frame
    'kind.global': '全局块', // Global block
    'kind.menu': '菜单', // Menu
    'kind.collection': '集合', // Collection
    'kind.flow': '流程', // Flow
    'kind.step': '代码步骤', // Step of code
    'kind.module': '代码模块', // Code module
  },
};
