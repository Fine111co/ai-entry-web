/* 安全的小型 Markdown 渲染器：先转义，再生成标签；只支持段落/换行/代码/粗体/列表。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SafeMarkdown = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

  function inline(text) {
    return esc(text)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  }

  function render(source) {
    const lines = String(source == null ? '' : source).replace(/\r\n?/g, '\n').split('\n');
    let html = '';
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const fence = line.match(/^```([A-Za-z0-9_+.-]*)\s*$/);
      if (fence) {
        const code = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
        i += 1;
        html += '<div class="code-block"><div class="code-head"><span>' + esc(fence[1] || 'code') +
          '</span><button type="button" class="copy-btn" data-copy>复制</button></div><pre><code>' +
          esc(code.join('\n')) + '</code></pre></div>';
        continue;
      }
      if (!line.trim()) { i += 1; continue; }
      const item = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
      if (item) {
        const ordered = /^\s*\d/.test(line);
        const rows = [];
        while (i < lines.length) {
          const m = lines[i].match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
          if (!m) break;
          rows.push('<li>' + inline(m[1]) + '</li>');
          i += 1;
        }
        html += (ordered ? '<ol>' : '<ul>') + rows.join('') + (ordered ? '</ol>' : '</ul>');
        continue;
      }
      const paragraph = [line];
      i += 1;
      while (i < lines.length && lines[i].trim() &&
             !/^```/.test(lines[i]) && !/^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[i])) {
        paragraph.push(lines[i++]);
      }
      html += '<p>' + paragraph.map(inline).join('<br>') + '</p>';
    }
    return html;
  }

  return { render, escape: esc };
});
