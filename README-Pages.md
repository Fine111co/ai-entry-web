# AI 聊天台 · GitHub Pages 静态版

这是没有服务器的纯静态版本：浏览器直接把请求发到 `https://api.deepseek.com`。不需要 Node、不需要构建、不需要银行卡，GitHub Pages 不休眠。

## 文件

把本目录里的这些文件一起放进仓库（共 8 个）：

- `index.html`
- `app.js`
- `sse.js`
- `markdown.js`
- `persona.js`
- `style.css`
- `memory-seed.json`
- 这份 `README-Pages.md`

可以放在仓库根目录，也可以放在 `docs/` 子目录。**不要把 `ai-entry` 服务端版和它混在一起**，这个目录自己就是完整站点。

## 开启 Pages

1. 打开 GitHub 仓库 → **Settings** → 左侧 **Pages**。
2. **Build and deployment → Source** 选 **Deploy from a branch**。
3. **Branch** 选 `main`，目录选：
   - 文件在仓库根目录：`/ (root)`
   - 文件在 `docs/`：`/docs`
4. 点 **Save**，等 1–2 分钟，得到 `https://<用户名>.github.io/<仓库名>/`。

国内可访问性不保证；到学校后一定用学校 Wi-Fi 和手机 4G 各测一次。

## 能做什么

- 多会话：新建、改名、删除、按标题搜索、按更新时间排序；刷新回到上次会话。
- 对话消息存 localStorage；单个会话超过 30 条会提示开新会话。
- 附件：拖拽或点选 `.txt .md .csv .json .html .log .srt`，UTF-8 读取，GBK 兜底；单文件 ≤ 200 KB，每次最多 3 个，总上下文 30000 字，超出截断并提示。
- PDF 和图片**暂不支持**：PDF 需要 pdf.js，vendored 主文件约 352 KB、worker 约 1.38 MB，超过 1 MB 预算；图片 `deepseek-chat` 不吃。界面会明确提示，不假装支持。
- 提示词模板：内置 5 个，可新增/删除；存 localStorage。
- 记忆：面板可单条增删、批量导入（每行一条，`- ` 自动去掉）、导出 `memory-<日期>.md`、二次确认清空；只存当前浏览器 localStorage，不上传。
- 加密种子：首屏要同时填 API Key 和「记忆口令」，两个都对了才进聊天；口令正确后解密 `memory-seed.json` 并自动写入 localStorage。本机已有解密记忆时口令框会自动显示已解锁，不用再输。之后可在记忆面板点「重新解锁」覆盖重来。**记忆是加密的，口令不对解不开，忘了口令只能重设——把口令记牢。** 生成脚本在 `tools/make-memory-seed.mjs`，不属于上传的 8 个文件。
- 导出当前会话 / 全部会话为 `.md`（含时间、模型、附件名、来源链接）。
- 快捷键：Enter 发送，Shift+Enter 换行，Ctrl/Cmd+K 新建会话，Esc 停止生成，`/` 聚焦输入框。
- 联网：默认关闭；开启后使用中文维基百科搜索摘要，或设置里的自定义 SearxNG 实例。只拿摘要/百科条目，读不到整页正文，可能过时或不相关；搜索失败会明确报错，不会假装有结果。
- “清除本站数据”会二次确认，清 localStorage + sessionStorage。

## API Key 风险

静态版没有后端，key 必须在浏览器里：

- 默认只放 `sessionStorage`，关掉标签页就没了；
- 勾“记住这台设备”才写 `localStorage`，公用电脑不要勾；
- 页面源码里没有任何写死的 key；
- 用完点“清密钥”或“清除本站数据”；
- 不要把带 key 的截图/浏览器配置发给别人，也不要把 key 提交到仓库。

## 本地测试

`http://localhost` 下可以测试；直接双击 `index.html`（`file://`）时，浏览器可能因为 CORS 拒绝访问 `api.deepseek.com`。这是环境限制，**部署到 Pages 后再用**。

## 已知边界

- 对话和附件只在当前浏览器；换设备/清缓存就没了。
- 人设来自 `persona.js`，请求时拼成 system 消息；记忆条目和附件也拼在 system 里。
- 不走任何 CDN，Markdown 用本地 `markdown.js`，HTML 先转义。
- 本机测试环境到 DuckDuckGo、中文维基百科和几个公开 SearxNG 实例的连接超时，**未能实测它们的 CORS**；页面因此默认关闭联网，并把搜索失败原样提示。维基百科使用 `origin=*`，如果学校网络能访问，通常可用；SearxNG 需要实例自己允许跨域。
- 如果 DeepSeek 以后收紧 CORS，静态站会整体失效。
