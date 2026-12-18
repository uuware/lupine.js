// The designer, the labels of the blocks and of the steps of flows, in Chinese: the keys of the code and their texts (the
// English of the code beside each). Another language: a copy of this file (and of zh-site.ts), translated, added with
// addCmsTexts('ja', jaDesigner) where the designer is set up. A key that is missing shows the English.
import type { CmsTexts } from '../shared/i18n';

export const zhDesigner: CmsTexts = {
  bundle: {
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
  },
  collections: {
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
    field: '字段', // Field
    everyRecordHasFields: '每条记录都有：{fields}', // Every record has: {fields}
    sign2: '、', // ,
    aSavedFieldKeeps: '已保存的字段不能改名（会丢数据）', // A saved field keeps its name (its data)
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
  },
  events: {
    goToAPage: '打开页面', // Go to a page
    goBack: '返回', // Go back
    openAnAddress: '打开网址（新窗口）', // Open an address
    showAMessage: '显示提示', // Show a message
    setAValueOf: '设置页面状态', // Set a value of the page
    switchTheLanguage: '切换语言', // Switch the language
    callTheAppS: '调用应用的函数', // Call the app's function
    sendTheFormIt: '提交所在的表单', // Send the form it is in
    loadTheDataOf: '重新载入页面数据', // Load the data of the page again
    runAFlowOn: '运行流程（服务器上）', // Run a flow (on the server)
    signTheMemberOut: '会员退出登录', // Sign the member out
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
  },
  fields: {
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
    choose: '（选择）', // (choose)
    aCollection: '（选择集合）', // (a collection)
    aFlow: '（选择流程）', // (a flow)
    addAStep: '加一步', // Add a step
    case: '情况', // Case
    step: '步骤', // Step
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
    everySomeMinutes5: '每隔几分钟（至少 5），或每天几点（HH:MM）', // Every some minutes (5 at least), or every day at HH:MM
    everyMinutes: '每隔（分钟）', // Every (minutes)
    everyDayAt: '每天', // Every day at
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
      '写入之后在后台运行，不影响写入。输入是整条记录。步骤失败时按它的「重试」再试；失败的可以在运行记录里重跑。', // Runs in the background after the write (which stands). input is the whole record. A step that fails is tried again as its retry says; failed runs can be run again from the log.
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
  },
  designer: {
    site: '网站', // Site
    pages: '页面', // Pages
    data: '数据', // Data
    flows: '流程', // Flows
    members: '会员', // Members
    exportImport: '导出 / 导入', // Export / import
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
    membersAreOffOn: '这个网站没有开会员：服务器上 new CmsApi({ members: true })。', // Members are off on this site: new CmsApi({ members: true }) on the server.
    emailOrName: '邮箱或名字', // Email or name
    search: '搜索', // Search
    signedUp: '注册', // Signed up
    lastSignIn: '最近登录', // Last sign-in
    edit: '编辑', // Edit
    switchOff: '停用', // Switch off
    switchOn: '启用', // Switch on
    deleteEmail: '删除 {email}？他保存的记录留着（created_by 是 m{id}）。', // Delete {email}? The records they saved stay (created_by m{id}).
    inAll: '共 {n} 个', // {n} in all
  },
  menu: {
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
  },
  panels: {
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
    save: '保存', // Save
  },
  style: {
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
    cancel: '取消', // Cancel
    ok: '确定', // OK
    clear: '清除', // Clear
  },
  blocks: {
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
    theAppGivesThe: '应用要提供发信的方式（CmsApi 的 mail）', // The app gives the way to send (mail of CmsApi)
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
  },
};
