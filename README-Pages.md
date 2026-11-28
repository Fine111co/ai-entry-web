# AI 聊天台 · GitHub Pages 静态版

这是没有服务器的纯静态版本：浏览器直接把请求发到 `https://api.deepseek.com`。不需要 Node、不需要构建、不需要银行卡，GitHub Pages 不休眠。

## 1. 放置文件

把本目录里的这些东西一起放进 GitHub 仓库：

- `index.html`
- `app.js`
- `sse.js`
- `markdown.js`
- `persona.js`
- `style.css`
- 这份 `README-Pages.md`

可以放在仓库根目录，也可以放在 `docs/` 子目录。**不要把 `ai-entry` 服务端版和它混在一起**，这个目录自己就是完整站点。

## 2. 开启 Pages

1. 打开 GitHub 仓库 → **Settings** → 左侧 **Pages**。
2. **Build and deployment → Source** 选 **Deploy from a branch**。
3. **Branch** 选 `main`，目录选：
   - 文件在仓库根目录：`/ (root)`
   - 文件在 `docs/`：`/docs`
4. 点 **Save**，等 1–2 分钟。

## 3. 得到网址

```text
https://<你的用户名>.github.io/<仓库名>/
```

例如仓库是 `ai-entry`，地址就是 `https://用户名.github.io/ai-entry/`。

## 4. 国内可访问性

GitHub Pages 的域名在国内不保证稳定，学校网络还可能单独拦截。部署完一定用**学校 Wi-Fi 和手机 4G 各测一次**；打不开不是页面坏了。

## 5. API Key 风险

静态版没有后端，key 必须在浏览器里：

- 默认只放 `sessionStorage`，关掉标签页就没了；
- 勾“记住这台设备”才写 `localStorage`，公用电脑不要勾；
- 页面源码里没有任何写死的 key；
- 用完点“清密钥”或“清除本机数据”；
- 不要把带 key 的截图/浏览器配置发给别人，也不要把 key 提交到仓库。

## 6. 本地测试

`http://localhost` 下可以完整测试；直接双击 `index.html`（`file://`）时，浏览器可能因为 CORS 拒绝访问 `api.deepseek.com`。这是环境限制，**部署到 Pages 后再用**。

## 7. 已知边界

- 对话只在当前标签页内存，刷新就清空；记忆才存 localStorage。
- 人设来自 `persona.js`，请求时拼成 system 消息；记忆条目也拼在 system 里。
- 不走任何 CDN，Markdown 用本地 `markdown.js`，HTML 先转义。
- CORS 已实测：DeepSeek 会回 `Access-Control-Allow-Origin`（反射来源）、`Access-Control-Allow-Headers: authorization,content-type`，所以静态站可行；如果 DeepSeek 以后收紧 CORS，这条路会失效。
