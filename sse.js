/* 极简 SSE 解析器：只读 data: 行，[DONE] 结束；浏览器与 Node 测试共用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SSE = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  async function parse(stream, onEvent) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;

    const emit = (block) => {
      const data = block.split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n')
        .trim();
      if (!data) return false;
      if (data === '[DONE]') return true;
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        return false;
      }
      onEvent(event);
      return false;
    };

    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        buffer += decoder.decode(part.value, { stream: true }).replace(/\r\n/g, '\n');
        let index;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          if (emit(block)) {
            done = true;
            break;
          }
        }
        if (done) break;
      }
      buffer += decoder.decode();
      if (!done && buffer.trim()) emit(buffer);
    } finally {
      try { await reader.cancel(); } catch {}
    }
    return done;
  }

  return { parse };
});
