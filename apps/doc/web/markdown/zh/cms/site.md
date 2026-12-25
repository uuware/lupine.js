---
title: 网站设置、媒体、导出
---

# 网站设置、媒体、导出

## 网站设置

**网站设置**（在 网站 › 页面 里，也在设计器的页面面板里）：

<img src="/lupine.js/assets/doc/cms/zh/site-settings.png" width="100%" alt="网站设置">

| | |
| --- | --- |
| 网站名 | 每种语言一个；页面的标题以它结尾 |
| 语言 | `zh, en`：第一个是默认语言（地址没有前缀），其他的在 `/en/...` 下 |
| 默认框架 | 没有选框架的页面用的框架，也可以不用 |
| 颜色（$名字） | 网站的颜色，分浅色和深色：`brand: { light: '#6d28d9', dark: '#a78bfa' }`。样式里写 `$brand`，它会跟随主题 |
| 共用文字（$t） | 在很多地方用到的文字（`readMore`、`contact`），每种语言一份。文字字段按名字使用它 |
| 语言的名字 | 语言切换里显示的名字：`{ zh: '中文', en: 'English' }` |
| head 中的代码 | 原样放进每个网页的 `<head>`：广告联盟的脚本、统计、验证标签。应用里不放。只有 devadmin 能修改（其他人导入时保留原有的） |
| 根目录文件 | 放在网站根目录的文本文件：`app-ads.txt` 和 `ads.txt`（广告联盟会检查）、`.well-known/security.txt`、自己的 `robots.txt`（代替 CMS 生成的）、`google1234.html`（验证网站；`.html`、`.xml` 文件和 `.well-known` 下的 `.json` 文件能证明域名归谁，只有 devadmin 能写；`.html` 以外的文件返回时不会执行任何脚本）。名字用字母、数字、`. _ -`，以 `.txt`、`.html`、`.xml` 或 `.json` 结尾；最多 30 个文件，每个 64 KB。网站导出和静态导出都会带上 |
| 插件 | 应用的插件（`definePlugin`，见 [开发者](code)）以及每个带来的东西：数据、步骤、集合、路由 |

新加到列表里的语言还没有文字：在翻译之前，页面显示默认语言（先用设计器的语言按钮切换，再逐个翻译文字）。

## 媒体

**媒体** 是文件库：图片区块和轮播区块的图片、页面的分享图片、集合里的图片字段。

<img src="/lupine.js/assets/doc/cms/zh/media.png" width="100%" alt="媒体库">

- **上传…**，或把文件拖进去。大照片会先缩小到最多 2400 像素。
- 可以按名字搜索；**复制地址** 得到文件的地址（`/api/cms/media/2026-12/hero-x7k2pq.jpg`），用在文字或样式里。
- **删除** 会先确认：用到它的页面会显示不出来。

需要图片的字段有 **选择…**，它打开媒体库，可以选一个或上传一个。

### 文件存在哪里

默认情况下，媒体和 App 包的文件放在应用的数据目录里（`cms-media/`、`cms-packs/`）。文件在同一个名字下永远不会变，所以返回时带 `Cache-Control: public, max-age=31536000, immutable`：浏览器和 CDN 会一直缓存，不需要清缓存。

多台服务器（pod）必须共用这些文件。要么把数据目录放在共享卷上（NFS、EFS、NAS：什么都不用改），要么把文件放到兼容 S3 的存储（AWS S3、Cloudflare R2、阿里云 OSS、腾讯云 COS、MinIO），在后台选，或写在代码里。

**在后台**（开发管理员）：在 **Cloud Storage** 里添加存储桶（+ S3），再在 **Where files are kept** 里选它。文件先复制过去，然后网站才改用它；数据目录里原来的文件保留不动。换回来也一样。

**在代码里**，给应用的 api 加一行（优先于后台的选择）：

```ts
import { useS3Media } from 'lupine.cms/s3';
useS3Media();
```

| 键（`.env`，`KEY:<app>` 优先） | |
| --- | --- |
| `MEDIA_S3_ENDPOINT` | `https://s3.eu-west-1.amazonaws.com`、`https://<account>.r2.cloudflarestorage.com`、`https://oss-cn-hangzhou.aliyuncs.com` …… |
| `MEDIA_S3_BUCKET`、`MEDIA_S3_KEY_ID`、`MEDIA_S3_SECRET` | |
| `MEDIA_S3_REGION` | 默认 `us-east-1`；R2：`auto` |
| `MEDIA_S3_PREFIX` | 存储桶里给这个网站用的文件夹（`site1/`） |
| `MEDIA_S3_PATH_STYLE` | `1`：存储桶放在路径里（MinIO）；默认放在主机名里，带端口的地址除外 |
| `MEDIA_PUBLIC_URL` | 存储桶（或它的 CDN）作为媒体的公开地址：`https://media.example.com` 对应存储里的 `media/2026-12/……`。页面会直接指向那里；`/api/cms/media/……` 返回重定向 |

不设 `MEDIA_PUBLIC_URL` 时，服务器从存储里取文件返回（支持分段、ETag、304），前面的 CDN 在第一次请求后就缓存下来。用这一行把已有网站搬到 S3 时：把 `cms-media/` 复制到存储桶的 `<prefix>media/`，`cms-packs/` 复制到 `<prefix>packs/`。自己的存储：`defineMediaStore({ put, get, stat, delete, list })`（`lupine.cms/api`）。

整站备份（后台 › Backups、`lupine-backup`：[数据库 › 整站备份](../lupine.api/database)）会把 `cms-media/`、`cms-packs/` 和数据库一起备份；用 S3 时只记下桶里的文件清单（桶请用它自己的工具备份，或打开版本控制）。备份失败会发邮件给 `BACKUP_NOTIFY_EMAIL`。`CmsApi({ backups: false })` 不把 CMS 的文件放进备份。

## 导出 / 导入

**网站 › 导出 / 导入** 把整个网站存成一个文件，可以导入到别的服务器或新的应用里。

<img src="/lupine.js/assets/doc/cms/zh/bundle.png" width="100%" alt="导出 / 导入">

**导出**：选择要包括的内容（网站的设置和文字；页面、框架、全局块；集合和它们的字段、权限；记录；流程；媒体文件），然后 **下载文件**。账号、webhook 的钥匙、运行记录和历史版本不在里面。大的网站可以分几次导出（比如单独导出记录）。只要一部分页面、集合或流程：页面、数据、流程里的 **导出…**（或单个的 **导出**）生成同样格式的文件。

**导入**：**选择文件…**；先检查，列出每一项会怎样（新增、替换、保留）。勾选 **同名的替换（不选：保留现有的）** 会替换同名的，否则保留现有的。确认之后才写入。记录只导入到还没有记录的集合（保留原来的 id，关联不会错）。

### 恢复默认模板

导入下面的 **危险区域**（只有 devadmin）删除网站的全部内容：页面、框架、全局块、集合和记录、流程和运行记录、在后台写的步骤、媒体文件和网站设置，然后导入新网站一开始用的模板（见下面）。会员账号保留。会确认两次；可能还要用的话，先导出。

### 新安装的网站从什么开始

服务器可以用这样的文件来初始化空的数据库：CMS Starter 有 `api/resources/site.cms.json` 时导入它，没有时导入自带的示例网站。想让新安装的网站一开始就是你自己的网站，把它导出，再把文件放到那里。

想把页面放到 GitHub Pages（只要文件，不要服务器），见 [导出为静态网站](static)。
