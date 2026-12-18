---
title: AI agent（MCP）
---

# AI agent（MCP）

AI agent（Claude Code、Cursor、VS Code 等）可以像编辑在设计器里那样读写网站：页面、集合和记录、流程。它通过 MCP（Model Context Protocol）和网站通信。MCP 是应用 API 的一部分：

```
https://your-site.com/api/cms/mcp
```

不需要另外启动服务器。和 debug 一样，`NODE_ENV=development` 时打开，其它时候关闭。`new CmsApi({ mcp: true })` 在生产环境也打开，`mcp: false` 都关闭。

## 密钥

agent 在请求头 `Authorization: Bearer <密钥>` 里带上密钥，和发布（release）用的是同一种：

- 管理后台 **Access › Tokens** 页面生成的令牌（推荐：可以设置过期，删掉它也不用改密码），或者
- `.env` 里的 `<DEV_ADMIN_USER>:<密码>`。

错误的密钥会计入登录保护：错几次以后，这个地址会被锁一段时间。不接受放在地址里的密钥（`?key=`），因为地址会被写进日志。删掉的令牌在一分钟内失效。

## 连接 agent

Claude Code：

```
claude mcp add --transport http cms https://your-site.com/api/cms/mcp --header "Authorization: Bearer <令牌>"
```

Cursor（`.cursor/mcp.json`）和其它用 JSON 文件配置的客户端：

```json
{
  "mcpServers": {
    "cms": {
      "url": "https://your-site.com/api/cms/mcp",
      "headers": { "Authorization": "Bearer <令牌>" }
    }
  }
}
```

VS Code（`.vscode/mcp.json`）：`{ "servers": { "cms": { "type": "http", "url": "…", "headers": { … } } } }`。

开发时用开发服务器的地址：`http://localhost:11080/api/cms/mcp`（或者应用的主机名，`http://cms-starter.app.localhost:11080/api/cms/mcp`）。带密钥的文件不要提交到 git。

## 能做什么

| | 工具 |
| --- | --- |
| 开始 | `guide`（页面、数据来源、集合和流程的格式：agent 先读它）、`site`、`blocks`（区块和它们的字段、插槽，以及应用的函数） |
| 页面 | `list_pages`、`get_page`（草稿、已发布或某个修订版本）、`check_page`、`save_page`、`publish_page`、`unpublish_page`、`delete_page`、`page_revisions`、`revert_page`、`preview`（一个地址显示什么：状态、参数、数据来源的数据） |
| 数据 | `list_collections`、`save_collection`、`delete_collection`、`list_records`、`get_record`、`create_record`、`update_record`、`delete_record` |
| 流程 | `list_flows`、`get_flow`、`flow_actions`（步骤的种类和选项）、`save_flow`、`delete_flow`、`test_flow`、`flow_runs` |
| 整站一个文件 | `export_bundle`、`import_bundle`（不加 `write` 只检查） |

直接用自己的话说就行，例如：

> 加一个团队成员的集合（名字、职位、照片、中英文的简介），一个用卡片显示他们的 /team 页面，每个成员一个页面。看起来没问题就发布。

## 默认是安全的

- `save_page` 保存的是**草稿**。`publish_page` 之后访客才看得到。每次保存都会留修订版本，`revert_page`（或设计器里的**修订版本**）可以恢复以前的。
- 每次保存都要带上读取时的修订号。如果中间有编辑保存过，agent 会被告知重新读取，谁也不会覆盖谁。
- 页面的检查和设计器一样（区块、插槽、表达式、地址）；流程的检查和保存时一样（写成普通文字的条件会被拒绝）。
- `test_flow` 默认只运行检查；`mode: "save"` 才会真的写记录、发邮件。
- 会删除东西的工具都有标记，客户端可以在运行前先问你。
- agent 改的东西，在修订版本、流程版本和记录里都记为 **mcp**。

## 区块

区块是应用网页端的代码，服务器不加载它们。设计器打开时会把区块列表（包括应用自己的区块和函数）发给服务器。新网站要先打开一次 **网站 › 页面 › 设计**；在那之前 `blocks` 会说明这一点，agent 也可以从已有的页面里了解区块。
