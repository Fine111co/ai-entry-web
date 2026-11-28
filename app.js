'use strict';

(() => {
  const API_BASE = 'https://api.deepseek.com';
  const SESSION_KEY = 'ai-entry-static-key';
  const LOCAL_KEY = 'ai-entry-static-key-saved';
  const MODEL_KEY = 'ai-entry-static-model';
  const MEMORY_KEY = 'ai-entry-static-memory';
  const MAX_MEMORY = 200;
  const MAX_MEMORY_LEN = 500;

  const els = {
    setupView: document.getElementById('setup-view'),
    setupForm: document.getElementById('setup-form'),
    setupKey: document.getElementById('setup-key'),
    setupModel: document.getElementById('setup-model'),
    setupBtn: document.getElementById('setup-btn'),
    setupError: document.getElementById('setup-error'),
    remember: document.getElementById('remember-key'),
    appView: document.getElementById('app-view'),
    modelBadge: document.getElementById('model-badge'),
    messages: document.getElementById('messages'),
    errorBanner: document.getElementById('error-banner'),
    errorText: document.getElementById('error-text'),
    errorClose: document.getElementById('error-close'),
    composer: document.getElementById('composer'),
    input: document.getElementById('input'),
    sendBtn: document.getElementById('send-btn'),
    stopBtn: document.getElementById('stop-btn'),
    settingsBtn: document.getElementById('settings-btn'),
    clearKeyBtn: document.getElementById('clear-key-btn'),
    settingsModal: document.getElementById('settings-modal'),
    settingsClose: document.getElementById('settings-close'),
    settingsModel: document.getElementById('settings-model'),
    settingsSave: document.getElementById('settings-save'),
    clearAllBtn: document.getElementById('clear-all-btn'),
    memoryList: document.getElementById('memory-list'),
    memoryInput: document.getElementById('memory-input'),
    memoryAddBtn: document.getElementById('memory-add-btn'),
    memoryStatus: document.getElementById('memory-status')
  };

  let key = '';
  let model = 'deepseek-chat';
  let memory = [];
  let messages = [];
  let streaming = false;
  let controller = null;
  let streamEl = null;
  let streamAssistant = null;
  let streamTimer = null;
  let firstByteTimer = null;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function storageGet(storage, name) {
    try { return storage.getItem(name) || ''; } catch { return ''; }
  }
  function storageSet(storage, name, value) {
    try { storage.setItem(name, value); } catch {}
  }
  function storageRemove(storage, name) {
    try { storage.removeItem(name); } catch {}
  }

  function normalizeMemory(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => typeof item === 'string' && item.trim() && item.trim().length <= MAX_MEMORY_LEN)
      .map((item) => item.trim()).slice(0, MAX_MEMORY);
  }

  function loadMemory() {
    try {
      return normalizeMemory(JSON.parse(storageGet(localStorage, MEMORY_KEY) || '[]'));
    } catch {
      return [];
    }
  }

  function saveMemory() {
    storageSet(localStorage, MEMORY_KEY, JSON.stringify(memory));
  }

  function stripFrontmatter(text) {
    const lines = String(text || '').split(/\r?\n/);
    if (!lines.length || lines[0].trim() !== '---') return String(text || '').trim();
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') return lines.slice(i + 1).join('\n').trim();
    }
    return String(text || '').trim();
  }

  function systemPrompt() {
    const parts = [];
    const persona = stripFrontmatter(window.PERSONA_TEXT || '');
    if (persona) parts.push(persona);
    if (memory.length) parts.push('以下是你们之前记得的东西：\n' + memory.map((item) => '- ' + item).join('\n'));
    return parts.join('\n\n').trim();
  }

  function setSetupError(message) {
    els.setupError.textContent = message || '';
    els.setupError.hidden = !message;
  }

  function showError(message) {
    els.errorText.textContent = message;
    els.errorBanner.hidden = false;
  }

  function hideError() {
    els.errorBanner.hidden = true;
  }

  function currentKey() {
    if (key) return key;
    key = storageGet(sessionStorage, SESSION_KEY) || storageGet(localStorage, LOCAL_KEY);
    return key;
  }

  function saveKey(value, remember) {
    key = value;
    storageSet(sessionStorage, SESSION_KEY, value);
    if (remember) storageSet(localStorage, LOCAL_KEY, value);
    else storageRemove(localStorage, LOCAL_KEY);
  }

  function clearStorageKeys() {
    key = '';
    storageRemove(sessionStorage, SESSION_KEY);
    storageRemove(localStorage, LOCAL_KEY);
  }

  function showSetup(message) {
    closeSettings();
    els.appView.hidden = true;
    els.setupView.hidden = false;
    els.setupKey.value = '';
    els.setupModel.value = model;
    els.remember.checked = Boolean(storageGet(localStorage, LOCAL_KEY));
    setSetupError(message || '');
    setTimeout(() => els.setupKey.focus(), 30);
  }

  function enterChat() {
    els.setupView.hidden = true;
    els.appView.hidden = false;
    els.modelBadge.textContent = model;
    renderMessages();
    resizeInput();
    setTimeout(() => els.input.focus(), 30);
  }

  function renderMessages() {
    els.messages.textContent = '';
    if (!messages.length) {
      const box = document.createElement('div');
      box.className = 'empty-state';
      const title = document.createElement('h3');
      title.textContent = '有什么想聊的？';
      const text = document.createElement('p');
      text.textContent = '输入问题开始。这个静态页没有服务器，对话只在当前标签页里。';
      box.append(title, text);
      els.messages.appendChild(box);
      return;
    }
    for (const message of messages) appendMessage(message);
    scrollToBottom(true);
  }

  function appendMessage(message) {
    const row = document.createElement('div');
    row.className = 'msg ' + message.role;
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    if (message.role === 'user') {
      bubble.textContent = message.content;
    } else if (message.content) {
      bubble.innerHTML = SafeMarkdown.render(message.content);
    } else {
      bubble.innerHTML = '<span class="typing" aria-label="正在输入"><i></i><i></i><i></i></span>';
    }
    row.appendChild(bubble);
    els.messages.appendChild(row);
    return bubble;
  }

  function scrollToBottom(force) {
    const box = els.messages;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    if (force || near) box.scrollTop = box.scrollHeight;
  }

  function resizeInput() {
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight || 44, 160) + 'px';
  }

  function scheduleStreamRender() {
    if (streamTimer || !streamEl || !streamAssistant) return;
    streamTimer = setTimeout(() => {
      streamTimer = null;
      if (!streamEl || !streamAssistant) return;
      const near = els.messages.scrollHeight - els.messages.scrollTop - els.messages.clientHeight < 140;
      streamEl.innerHTML = SafeMarkdown.render(streamAssistant.content) + '<span class="cursor" aria-hidden="true"></span>';
      if (near) els.messages.scrollTop = els.messages.scrollHeight;
    }, 60);
  }

  function setStreamingUI(active) {
    streaming = active;
    els.sendBtn.hidden = active;
    els.stopBtn.hidden = !active;
    els.sendBtn.disabled = active;
  }

  function finishStream() {
    if (streamTimer) {
      clearTimeout(streamTimer);
      streamTimer = null;
    }
    if (firstByteTimer) {
      clearTimeout(firstByteTimer);
      firstByteTimer = null;
    }
    const last = messages[messages.length - 1];
    if (last && last.role === 'assistant' && !last.content.trim()) messages.pop();
    controller = null;
    streamEl = null;
    streamAssistant = null;
    setStreamingUI(false);
    renderMessages();
    els.input.focus();
  }

  function friendlyError(status, error) {
    const code = error && error.code;
    if (status === 401 || code === 'authentication_error') {
      return 'API Key 无效（401）。检查是否复制完整，或去 DeepSeek 控制台重新生成。';
    }
    if (status === 429) return '请求太频繁或额度不足（429），等一会儿再试。';
    if (status === 402) return '账户余额不足（402），去 DeepSeek 控制台充值后再试。';
    if (status === 400) return '请求被上游拒绝（400）：' + ((error && error.message) || '检查模型名。');
    if (status >= 500) return 'DeepSeek 服务暂时出错（' + status + '），等一会儿再试。';
    return (error && error.message) || ('请求失败（' + status + '）。');
  }

  async function readError(response) {
    try {
      const data = await response.json();
      return (data && data.error) || {};
    } catch {
      return {};
    }
  }

  async function sendMessage() {
    if (streaming) return;
    const text = els.input.value.trim();
    if (!text) return;
    if (!currentKey()) {
      showSetup('先填 API Key。');
      return;
    }
    hideError();
    messages.push({ role: 'user', content: text });
    const assistant = { role: 'assistant', content: '' };
    messages.push(assistant);
    els.input.value = '';
    resizeInput();
    renderMessages();
    streamAssistant = assistant;
    streamEl = els.messages.querySelector('.msg.assistant:last-child .bubble');

    const history = messages
      .filter((message) => message.content)
      .map((message) => ({ role: message.role, content: message.content }));
    const system = systemPrompt();
    const payload = system ? [{ role: 'system', content: system }, ...history] : history;

    const ac = new AbortController();
    controller = ac;
    setStreamingUI(true);
    let response;
    try {
      response = await fetch(API_BASE + '/chat/completions', {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          'Authorization': 'Bearer ' + currentKey(),
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify({ model, messages: payload, stream: true }),
        signal: ac.signal
      });
    } catch (error) {
      if (!ac.signal.aborted) {
        showError('网络错误或浏览器 CORS 拦截：连不上 api.deepseek.com。部署到 GitHub Pages 后再试；file:// 可能被 CORS 拦。');
      }
      finishStream();
      return;
    }

    if (!response.ok) {
      const error = await readError(response);
      showError(friendlyError(response.status, error));
      finishStream();
      return;
    }
    if (!response.body) {
      showError('没有收到可读取的流式响应。');
      finishStream();
      return;
    }

    hideError();
    firstByteTimer = setTimeout(() => {
      if (!assistant.content.trim()) {
        showError('首字节超过 15 秒还没有输出。换手机 4G 对比一下，或稍后重试。');
      }
    }, 15000);

    try {
      await window.SSE.parse(response.body, (event) => {
        if (event && event.error) {
          const err = new Error(event.error.message || '上游返回错误。');
          err.userFacing = true;
          throw err;
        }
        const choice = event.choices && event.choices[0];
        const delta = (choice && choice.delta) || {};
        const content = typeof delta.content === 'string' ? delta.content : '';
        if (content) {
          const first = !assistant.content;
          assistant.content += content;
          if (first) {
            if (firstByteTimer) {
              clearTimeout(firstByteTimer);
              firstByteTimer = null;
            }
            hideError();
          }
          scheduleStreamRender();
        }
      });
      if (!assistant.content.trim()) {
        showError('上游没有返回内容。检查模型名，或稍后再试。');
      }
    } catch (error) {
      if (!ac.signal.aborted) {
        showError(error && error.userFacing
          ? error.message
          : '网络中断，回答可能不完整。');
      }
    } finally {
      finishStream();
    }
  }

  function setup(event) {
    event.preventDefault();
    const value = els.setupKey.value.trim();
    if (!/^sk-[A-Za-z0-9._-]{8,200}$/.test(value)) {
      setSetupError('API Key 格式不对：需要以 sk- 开头，后面至少 8 位。');
      els.setupKey.focus();
      return;
    }
    model = els.setupModel.value;
    saveKey(value, els.remember.checked);
    storageSet(localStorage, MODEL_KEY, model);
    els.setupKey.value = '';
    setSetupError('');
    enterChat();
  }

  function openSettings() {
    els.settingsModel.value = model;
    renderMemory();
    els.memoryStatus.textContent = '记忆只在本机，共 ' + memory.length + ' 条。';
    els.settingsModal.hidden = false;
  }

  function closeSettings() {
    els.settingsModal.hidden = true;
  }

  function renderMemory() {
    els.memoryList.textContent = '';
    if (!memory.length) {
      const empty = document.createElement('div');
      empty.className = 'memory-empty';
      empty.textContent = '还没有记忆。';
      els.memoryList.appendChild(empty);
      return;
    }
    memory.forEach((entry, index) => {
      const row = document.createElement('div');
      row.className = 'memory-item';
      const text = document.createElement('span');
      text.textContent = entry;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'memory-del';
      remove.dataset.index = String(index);
      remove.title = '删除这条记忆';
      remove.textContent = '×';
      row.append(text, remove);
      els.memoryList.appendChild(row);
    });
  }

  function saveModel() {
    model = els.settingsModel.value;
    storageSet(localStorage, MODEL_KEY, model);
    els.modelBadge.textContent = model;
    closeSettings();
  }

  function addMemory() {
    const text = els.memoryInput.value.trim();
    if (!text) return;
    if (text.length > MAX_MEMORY_LEN) {
      els.memoryStatus.textContent = '单条最多 500 字。';
      return;
    }
    if (memory.length >= MAX_MEMORY) {
      els.memoryStatus.textContent = '最多 200 条，先删几条。';
      return;
    }
    memory.push(text);
    els.memoryInput.value = '';
    saveMemory();
    renderMemory();
    els.memoryStatus.textContent = '已加一条（' + memory.length + ' 条）。';
  }

  function removeMemory(index) {
    if (!Number.isInteger(index) || index < 0 || index >= memory.length) return;
    memory.splice(index, 1);
    saveMemory();
    renderMemory();
    els.memoryStatus.textContent = '已删除一条。';
  }

  function clearAll() {
    if (!window.confirm('清除 API Key、当前对话和本机记忆？')) return;
    clearStorageKeys();
    storageRemove(localStorage, MEMORY_KEY);
    storageRemove(localStorage, MODEL_KEY);
    memory = [];
    messages = [];
    closeSettings();
    showSetup('本机数据已清除，请重新填 API Key。');
  }

  function bindEvents() {
    els.setupForm.addEventListener('submit', setup);
    els.composer.addEventListener('submit', (event) => {
      event.preventDefault();
      sendMessage();
    });
    els.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        sendMessage();
      }
    });
    els.input.addEventListener('input', resizeInput);
    els.stopBtn.addEventListener('click', () => { if (controller) controller.abort(); });
    els.settingsBtn.addEventListener('click', openSettings);
    els.settingsClose.addEventListener('click', closeSettings);
    els.settingsSave.addEventListener('click', saveModel);
    els.settingsModal.addEventListener('click', (event) => {
      if (event.target === els.settingsModal) closeSettings();
    });
    els.clearKeyBtn.addEventListener('click', () => {
      if (!window.confirm('清除 API Key 并清空当前对话？')) return;
      clearStorageKeys();
      messages = [];
      showSetup('已清除密钥。');
    });
    els.clearAllBtn.addEventListener('click', clearAll);
    els.memoryAddBtn.addEventListener('click', addMemory);
    els.memoryInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        addMemory();
      }
    });
    els.memoryList.addEventListener('click', (event) => {
      const remove = event.target.closest('.memory-del');
      if (remove) removeMemory(Number(remove.dataset.index));
    });
    els.errorClose.addEventListener('click', hideError);
    els.messages.addEventListener('click', async (event) => {
      const button = event.target.closest('.copy-btn');
      if (!button) return;
      const block = button.closest('.code-block');
      const code = block && block.querySelector('code');
      if (!code) return;
      try {
        await copyText(code.textContent);
        button.textContent = '已复制';
        setTimeout(() => { button.textContent = '复制'; }, 1200);
      } catch {
        button.textContent = '复制失败';
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeSettings();
    });
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } finally { area.remove(); }
    if (!ok) throw new Error('copy failed');
  }

  function boot() {
    bindEvents();
    model = storageGet(localStorage, MODEL_KEY) || 'deepseek-chat';
    if (!['deepseek-chat', 'deepseek-reasoner'].includes(model)) model = 'deepseek-chat';
    memory = loadMemory();
    key = currentKey();
    if (key) enterChat();
    else showSetup();
  }

  boot();
})();
