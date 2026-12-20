'use strict';

(() => {
  const API_BASE = 'https://api.deepseek.com';
  const SESSION_KEY = 'ai-entry-static-key';
  const LOCAL_KEY = 'ai-entry-static-key-saved';
  const APP_KEY = 'ai-entry-static-v2';
  const MEMORY_KEY = 'ai-entry-static-memory';
  const MEMORY_SEED_URL = 'memory-seed.json';
  const MEMORY_SEED_SKIP_KEY = 'ai-entry-static-seed-skipped';
  const MAX_MEMORY = 200;
  const MAX_MEMORY_LEN = 500;
  const MAX_FILES = 3;
  const MAX_FILE_BYTES = 200 * 1024;
  const MAX_CONTEXT_CHARS = 30000;
  const LONG_SESSION = 30;
  const ALLOWED_EXT = /\.(txt|md|csv|json|html?|log|srt)$/i;
  const BUILTIN_TEMPLATES = [
    { title: '讲清楚一个概念', text: '请用高中生能懂的方式讲清楚这个概念：先给直觉，再给定义，最后举一个具体例子。概念：' },
    { title: '帮我检查这道题', text: '请检查我的解题过程，指出错误和下一步，不要直接替我写完整答案。题目和过程：' },
    { title: '把这段话改短', text: '把下面这段话改得更短、更清楚，保留原意：' },
    { title: '列一个学习计划', text: '请帮我制定一个可执行的学习计划，按天列出，每天不超过 3 件事。目标：' },
    { title: '解释这段代码', text: '请逐段解释这段代码在做什么，指出可能的 bug，并给一个更简单的写法：' }
  ];

  const els = {
    setupView: document.getElementById('setup-view'),
    setupForm: document.getElementById('setup-form'),
    setupKey: document.getElementById('setup-key'),
    setupMemory: document.getElementById('setup-passphrase'),
    setupMemoryStatus: document.getElementById('setup-memory-status'),
    setupModel: document.getElementById('setup-model'),
    setupBtn: document.getElementById('setup-btn'),
    setupError: document.getElementById('setup-error'),
    remember: document.getElementById('remember-key'),
    appView: document.getElementById('app-view'),
    sidebar: document.getElementById('sidebar'),
    backdrop: document.getElementById('backdrop'),
    sessionList: document.getElementById('session-list'),
    sessionSearch: document.getElementById('session-search'),
    newChat: document.getElementById('new-chat'),
    settingsBtn: document.getElementById('settings-btn'),
    sidebarClearBtn: document.getElementById('sidebar-clear-btn'),
    menuBtn: document.getElementById('menu-btn'),
    chatTitle: document.getElementById('chat-title'),
    modelBadge: document.getElementById('model-badge'),
    templateBtn: document.getElementById('template-btn'),
    renameBtn: document.getElementById('rename-btn'),
    messages: document.getElementById('messages'),
    longHint: document.getElementById('long-hint'),
    longNew: document.getElementById('long-new'),
    attachments: document.getElementById('attachments'),
    attachmentList: document.getElementById('attachment-list'),
    clearAttachments: document.getElementById('clear-attachments'),
    attachBtn: document.getElementById('attach-btn'),
    fileInput: document.getElementById('file-input'),
    searchToggle: document.getElementById('search-toggle'),
    searchNote: document.getElementById('search-note'),
    searchStatus: document.getElementById('search-status'),
    errorBanner: document.getElementById('error-banner'),
    errorText: document.getElementById('error-text'),
    errorClose: document.getElementById('error-close'),
    composer: document.getElementById('composer'),
    input: document.getElementById('input'),
    sendBtn: document.getElementById('send-btn'),
    stopBtn: document.getElementById('stop-btn'),
    settingsModal: document.getElementById('settings-modal'),
    settingsClose: document.getElementById('settings-close'),
    settingsModel: document.getElementById('settings-model'),
    searchInstance: document.getElementById('search-instance'),
    settingsSave: document.getElementById('settings-save'),
    clearAllBtn: document.getElementById('clear-all-btn'),
    clearKeyBtn: document.getElementById('clear-key-btn'),
    exportCurrent: document.getElementById('export-current'),
    exportAll: document.getElementById('export-all'),
    memoryList: document.getElementById('memory-list'),
    memoryInput: document.getElementById('memory-input'),
    memoryAddBtn: document.getElementById('memory-add-btn'),
    memoryStatus: document.getElementById('memory-status'),
    memoryImport: document.getElementById('memory-import'),
    memoryImportBtn: document.getElementById('memory-import-btn'),
    memoryExportBtn: document.getElementById('memory-export-btn'),
    memoryClearBtn: document.getElementById('memory-clear-btn'),
    memoryReunlockBtn: document.getElementById('memory-reunlock-btn'),
    memoryUnlockModal: document.getElementById('memory-unlock-modal'),
    memoryUnlockClose: document.getElementById('memory-unlock-close'),
    memoryPassphrase: document.getElementById('memory-passphrase'),
    memoryUnlockError: document.getElementById('memory-unlock-error'),
    memoryUnlockSkip: document.getElementById('memory-unlock-skip'),
    memoryUnlockSubmit: document.getElementById('memory-unlock-submit'),
    templatesModal: document.getElementById('templates-modal'),
    templatesClose: document.getElementById('templates-close'),
    templateList: document.getElementById('template-list'),
    templateInput: document.getElementById('template-input'),
    templateAddBtn: document.getElementById('template-add-btn'),
    templateStatus: document.getElementById('template-status')
  };

  let key = '';
  let memory = [];
  let memoryFromStorage = false;
  let memoryUnlockSkippable = false;
  let seedCache = null;
  let streaming = false;
  let controller = null;
  let streamEl = null;
  let streamAssistant = null;
  let streamTimer = null;
  let firstByteTimer = null;
  let sessionFilter = '';
  let state = {
    sessions: [],
    currentId: null,
    model: 'deepseek-chat',
    templates: BUILTIN_TEMPLATES.map((item) => ({ ...item, id: cryptoId() })),
    searchInstance: '',
    searchEnabled: false
  };

  function cryptoId() {
    return window.crypto && crypto.randomUUID
      ? crypto.randomUUID()
      : 's-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function currentSession() {
    return state.sessions.find((session) => session.id === state.currentId) || null;
  }

  function storageGet(storage, name) {
    try { return storage.getItem(name) || ''; } catch { return ''; }
  }
  function storageSet(storage, name, value) {
    try { storage.setItem(name, value); return true; } catch { return false; }
  }
  function storageRemove(storage, name) {
    try { storage.removeItem(name); } catch {}
  }

  function normalizeSession(raw) {
    if (!raw || typeof raw.id !== 'string') return null;
    const messages = Array.isArray(raw.messages) ? raw.messages
      .filter((msg) => msg && (msg.role === 'user' || msg.role === 'assistant') && typeof msg.content === 'string')
      .filter((msg) => msg.role === 'user' || msg.content.length > 0)
      .slice(-120)
      .map((msg) => ({
        role: msg.role,
        content: msg.content.slice(0, 100000),
        ...(Array.isArray(msg.sources) ? {
          sources: msg.sources.filter((source) => source && typeof source.url === 'string')
            .slice(0, 6).map((source) => ({
              title: String(source.title || '来源').slice(0, 160),
              url: source.url.slice(0, 500)
            }))
        } : {})
      })) : [];
    const attachments = Array.isArray(raw.attachments) ? raw.attachments
      .filter((item) => item && typeof item.name === 'string' && typeof item.content === 'string')
      .slice(0, MAX_FILES)
      .map((item) => ({ id: String(item.id || cryptoId()), name: item.name.slice(0, 120), chars: item.content.length, content: item.content })) : [];
    return {
      id: raw.id,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 60) : '新会话',
      messages,
      attachments,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Date.now()
    };
  }

  function loadState() {
    try {
      const data = JSON.parse(storageGet(localStorage, APP_KEY) || '{}');
      if (data && Array.isArray(data.sessions)) {
        state.sessions = data.sessions.map(normalizeSession).filter(Boolean).slice(0, 100);
        state.currentId = typeof data.currentId === 'string' ? data.currentId : null;
        state.model = ['deepseek-chat', 'deepseek-reasoner'].includes(data.model) ? data.model : 'deepseek-chat';
        state.templates = Array.isArray(data.templates)
          ? data.templates.filter((item) => item && typeof item.title === 'string' && typeof item.text === 'string')
            .slice(0, 50).map((item) => ({ id: String(item.id || cryptoId()), title: item.title.slice(0, 40), text: item.text.slice(0, 500) }))
          : BUILTIN_TEMPLATES.map((item) => ({ ...item, id: cryptoId() }));
        state.searchInstance = typeof data.searchInstance === 'string' ? data.searchInstance : '';
        state.searchEnabled = Boolean(data.searchEnabled);
      }
    } catch {}
    if (!state.sessions.length) state.sessions.push(makeSession());
    if (!state.sessions.some((session) => session.id === state.currentId)) state.currentId = state.sessions[0].id;
  }

  function saveState() {
    if (!storageSet(localStorage, APP_KEY, JSON.stringify(state))) {
      showError('本机浏览器存储已满，请删除一些旧会话或附件。');
    }
  }

  function makeSession() {
    const now = Date.now();
    return { id: cryptoId(), title: '新会话', messages: [], attachments: [], createdAt: now, updatedAt: now };
  }

  function ensureSession() {
    if (!state.sessions.length) state.sessions.push(makeSession());
    if (!state.sessions.some((session) => session.id === state.currentId)) state.currentId = state.sessions[0].id;
  }

  function normalizeMemory(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => typeof item === 'string' && item.trim() && item.trim().length <= MAX_MEMORY_LEN)
      .map((item) => item.trim()).slice(0, MAX_MEMORY);
  }

  function loadMemory() {
    const raw = storageGet(localStorage, MEMORY_KEY);
    if (!raw) { memory = []; memoryFromStorage = false; return; }
    try {
      memory = normalizeMemory(JSON.parse(raw));
      memoryFromStorage = true;
    } catch {
      memory = [];
      memoryFromStorage = false;
    }
  }

  function saveMemory() {
    storageSet(localStorage, MEMORY_KEY, JSON.stringify(memory));
    memoryFromStorage = true;
    storageRemove(localStorage, MEMORY_SEED_SKIP_KEY);
  }

  function base64ToBytes(value) {
    const binary = atob(String(value || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function isValidSeed(seed) {
    if (!seed || seed.v !== 1) return false;
    if (typeof seed.salt !== 'string' || typeof seed.iv !== 'string' || typeof seed.data !== 'string') return false;
    if (!Number.isInteger(seed.iter) || seed.iter < 1 || seed.iter > 1000000) return false;
    try {
      return base64ToBytes(seed.salt).length === 16
        && base64ToBytes(seed.iv).length === 12
        && base64ToBytes(seed.data).length > 16;
    } catch {
      return false;
    }
  }

  async function loadSeed() {
    if (seedCache) return seedCache;
    try {
      const response = await fetch(MEMORY_SEED_URL, { cache: 'no-store' });
      if (!response.ok) return null;
      const seed = await response.json();
      if (!isValidSeed(seed)) return null;
      seedCache = seed;
      return seed;
    } catch {
      return null;
    }
  }

  async function decryptSeed(seed, passphrase) {
    if (!isValidSeed(seed)) throw new Error('bad-seed');
    if (!window.crypto || !window.crypto.subtle) throw new Error('no-webcrypto');
    const salt = base64ToBytes(seed.salt);
    const iv = base64ToBytes(seed.iv);
    const data = base64ToBytes(seed.data);
    const material = await window.crypto.subtle.importKey(
      'raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']
    );
    const key = await window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: seed.iter, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const plaintext = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return JSON.parse(new TextDecoder().decode(plaintext));
  }

  function setMemoryUnlockError(message) {
    els.memoryUnlockError.textContent = message || '';
    els.memoryUnlockError.hidden = !message;
  }

  function openMemoryUnlock(skippable) {
    if (!skippable && memoryFromStorage && memory.length > 0) {
      if (!window.confirm('重新解锁会替换当前记忆，继续？')) return;
    }
    memoryUnlockSkippable = Boolean(skippable);
    els.memoryUnlockModal.hidden = false;
    els.memoryPassphrase.value = '';
    els.memoryUnlockSkip.hidden = !memoryUnlockSkippable;
    setMemoryUnlockError('');
    setTimeout(() => els.memoryPassphrase.focus(), 30);
  }

  function closeMemoryUnlock() {
    els.memoryUnlockModal.hidden = true;
    els.memoryPassphrase.value = '';
    setMemoryUnlockError('');
    memoryUnlockSkippable = false;
  }

  function skipMemoryUnlock() {
    if (memoryUnlockSkippable) storageSet(localStorage, MEMORY_SEED_SKIP_KEY, '1');
    closeMemoryUnlock();
  }

  async function unlockMemory() {
    const passphrase = els.memoryPassphrase.value;
    if (!passphrase) {
      setMemoryUnlockError('请输入记忆口令。');
      els.memoryPassphrase.focus();
      return;
    }
    const seed = await loadSeed();
    if (!seed) {
      setMemoryUnlockError('没有找到可用的 memory-seed.json。');
      return;
    }
    let parsed;
    try {
      parsed = await decryptSeed(seed, passphrase);
    } catch (error) {
      if (error && error.message === 'no-webcrypto') setMemoryUnlockError('当前环境不支持 Web Crypto（需要 HTTPS 或 localhost）。');
      else if (error && error.message === 'bad-seed') setMemoryUnlockError('memory-seed.json 格式不对。');
      else setMemoryUnlockError('口令不对，未保存。');
      return;
    }
    if (!Array.isArray(parsed)) {
      setMemoryUnlockError('记忆种子的内容不是数组。');
      return;
    }
    memory = normalizeMemory(parsed);
    saveMemory();
    memoryFromStorage = true;
    closeMemoryUnlock();
    renderMemory();
    els.memoryStatus.textContent = '已解锁，共 ' + memory.length + ' 条记忆。';
  }

  async function maybePromptMemory() {
    if (memoryFromStorage) return;
    if (storageGet(localStorage, MEMORY_SEED_SKIP_KEY)) return;
    const seed = await loadSeed();
    if (seed) openMemoryUnlock(true);
  }

  function stripFrontmatter(text) {
    const lines = String(text || '').split(/\r?\n/);
    if (!lines.length || lines[0].trim() !== '---') return String(text || '').trim();
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') return lines.slice(i + 1).join('\n').trim();
    }
    return String(text || '').trim();
  }

  function attachmentContext(session) {
    if (!session.attachments.length) return { text: '', truncated: false };
    const parts = [];
    let remaining = MAX_CONTEXT_CHARS;
    let truncated = false;
    for (const attachment of session.attachments) {
      if (remaining <= 0) { truncated = true; break; }
      const body = attachment.content.slice(0, remaining);
      if (body.length < attachment.content.length) truncated = true;
      parts.push('附件：' + attachment.name + '\n' + body);
      remaining -= body.length;
    }
    if (truncated) parts.push('（附件总长超过 30000 字，已截断）');
    return { text: parts.join('\n\n'), truncated };
  }

  function systemPrompt(session, searchText) {
    const parts = [];
    const persona = stripFrontmatter(window.PERSONA_TEXT || '');
    if (persona) parts.push(persona);
    if (memory.length) parts.push('以下是你们之前记得的东西：\n' + memory.map((item) => '- ' + item).join('\n'));
    const attachments = attachmentContext(session);
    if (attachments.text) parts.push(attachments.text);
    if (searchText) parts.push(searchText);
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

  function clearKeys() {
    key = '';
    storageRemove(sessionStorage, SESSION_KEY);
    storageRemove(localStorage, LOCAL_KEY);
  }

  function showSetup(message) {
    closeSettings();
    closeTemplates();
    closeMemoryUnlock();
    els.appView.hidden = true;
    els.setupView.hidden = false;
    els.setupKey.value = '';
    els.setupModel.value = state.model;
    els.remember.checked = Boolean(storageGet(localStorage, LOCAL_KEY));
    if (memoryFromStorage) {
      els.setupMemory.value = '';
      els.setupMemory.disabled = true;
      els.setupMemory.placeholder = '已解锁（本机已有记忆）';
      els.setupMemoryStatus.textContent = '本机已有解密后的记忆，无需再输口令；点开始即可。';
    } else {
      els.setupMemory.disabled = false;
      els.setupMemory.value = '';
      els.setupMemory.placeholder = '输入记忆口令';
      els.setupMemoryStatus.textContent = '首次进入需要输入记忆口令；口令不对解不开。';
    }
    setSetupError(message || '');
    setTimeout(() => els.setupKey.focus(), 30);
  }

  function enterChat() {
    ensureSession();
    els.setupView.hidden = true;
    els.appView.hidden = false;
    els.modelBadge.textContent = state.model;
    els.searchToggle.checked = state.searchEnabled;
    els.searchNote.hidden = !state.searchEnabled;
    renderAll();
    resizeInput();
    setTimeout(() => els.input.focus(), 30);
  }

  function renderAll() {
    renderSessionList();
    renderChat();
  }

  function renderSessionList() {
    els.sessionList.textContent = '';
    const query = sessionFilter.toLowerCase();
    const sessions = [...state.sessions]
      .filter((session) => !query || session.title.toLowerCase().includes(query))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    if (!sessions.length) {
      const empty = document.createElement('div');
      empty.className = 'memory-empty';
      empty.textContent = sessionFilter ? '没有匹配的会话。' : '还没有会话。';
      els.sessionList.appendChild(empty);
      return;
    }
    for (const session of sessions) {
      const row = document.createElement('div');
      row.className = 'session-row';
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'session-item' + (session.id === state.currentId ? ' active' : '');
      select.dataset.id = session.id;
      select.title = session.title;
      const name = document.createElement('span');
      name.className = 'session-name';
      name.textContent = session.title;
      select.appendChild(name);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'session-del';
      remove.dataset.del = session.id;
      remove.title = '删除会话';
      remove.setAttribute('aria-label', '删除会话 ' + session.title);
      remove.textContent = '×';
      row.append(select, remove);
      els.sessionList.appendChild(row);
    }
  }

  function renderChat() {
    const session = currentSession();
    if (!session) return;
    els.chatTitle.textContent = session.title;
    els.modelBadge.textContent = state.model;
    els.messages.textContent = '';
    if (!session.messages.length) {
      const box = document.createElement('div');
      box.className = 'empty-state';
      const title = document.createElement('h3');
      title.textContent = '有什么想聊的？';
      const text = document.createElement('p');
      text.textContent = '输入问题开始。对话和附件只保存在这台浏览器。';
      box.append(title, text);
      els.messages.appendChild(box);
    } else {
      for (const message of session.messages) appendMessage(message);
      scrollToBottom(true);
    }
    renderAttachments();
    els.longHint.hidden = session.messages.length < LONG_SESSION;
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
    if (message.role === 'assistant' && Array.isArray(message.sources) && message.sources.length) {
      const sources = document.createElement('div');
      sources.className = 'sources';
      const label = document.createElement('div');
      label.className = 'sources-label';
      label.textContent = '来源（摘要，不是全文）';
      sources.appendChild(label);
      for (const source of message.sources) {
        let url;
        try { url = new URL(source.url); } catch { continue; }
        if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
        const link = document.createElement('a');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = source.title || url.hostname;
        sources.appendChild(link);
      }
      if (sources.querySelector('a')) bubble.appendChild(sources);
    }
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

  function renderAttachments() {
    const session = currentSession();
    const list = session ? session.attachments : [];
    els.attachments.hidden = !list.length;
    els.attachmentList.textContent = '';
    if (!list.length) return;
    const total = list.reduce((sum, item) => sum + item.chars, 0);
    const note = els.attachments.querySelector('.attachment-note');
    if (note) {
      note.textContent = '单个文本 ≤ 200 KB；每次最多 3 个；PDF / 图片暂不支持。' +
        (total > MAX_CONTEXT_CHARS ? ' ⚠ 附件总计 ' + total + ' 字，超过 30000 字，发送时会截断。' : '');
    }
    for (const attachment of list) {
      const chip = document.createElement('div');
      chip.className = 'attachment-chip';
      const name = document.createElement('span');
      name.className = 'attachment-name';
      name.textContent = attachment.name;
      const count = document.createElement('span');
      count.className = 'attachment-count';
      count.textContent = attachment.chars + ' 字';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'memory-del';
      remove.dataset.attachment = attachment.id;
      remove.title = '删除附件';
      remove.textContent = '×';
      chip.append(name, count, remove);
      els.attachmentList.appendChild(chip);
    }
  }

  function setStreamingUI(active) {
    streaming = active;
    els.sendBtn.hidden = active;
    els.stopBtn.hidden = !active;
    els.sendBtn.disabled = active;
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

  function finishStream() {
    if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
    if (firstByteTimer) { clearTimeout(firstByteTimer); firstByteTimer = null; }
    const session = currentSession();
    if (session) {
      const last = session.messages[session.messages.length - 1];
      if (last && last.role === 'assistant' && !last.content.trim()) session.messages.pop();
      session.updatedAt = Date.now();
      saveState();
    }
    controller = null;
    streamEl = null;
    streamAssistant = null;
    setStreamingUI(false);
    renderSessionList();
    renderChat();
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

  function setSearchStatus(message) {
    els.searchStatus.textContent = message || '';
  }

  function stripHtml(html) {
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    } catch {
      return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  async function searchWeb(query) {
    const instance = state.searchInstance.trim();
    let url;
    if (instance) {
      let parsed;
      try { parsed = new URL(instance); } catch { throw new Error('自定义 SearxNG 地址不合法。'); }
      if (parsed.protocol !== 'https:') throw new Error('自定义 SearxNG 必须是 https:// 地址。');
      url = instance.replace(/\/+$/, '') + '/search?q=' + encodeURIComponent(query) + '&format=json&language=zh-CN';
    } else {
      url = 'https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
        encodeURIComponent(query) + '&format=json&origin=*&utf8=1&srlimit=5';
    }
    let response;
    try {
      response = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      throw new Error(instance
        ? '自定义 SearxNG 连不上或被 CORS 拦住，检查实例地址。'
        : '维基百科连不上或被学校网络拦住；可以关闭联网，或在设置里换 SearxNG 实例。');
    }
    if (!response.ok) throw new Error('搜索源返回 ' + response.status + '，没有拿到摘要。');
    let data;
    try { data = await response.json(); } catch { throw new Error('搜索源返回的不是 JSON。'); }
    let results = [];
    if (instance) {
      results = (Array.isArray(data.results) ? data.results : []).slice(0, 5).map((item) => ({
        title: String(item.title || '搜索结果').slice(0, 160),
        snippet: String(item.content || '').slice(0, 600),
        url: String(item.url || '')
      }));
    } else {
      const rows = (data.query && Array.isArray(data.query.search)) ? data.query.search : [];
      results = rows.slice(0, 5).map((item) => ({
        title: String(item.title || '维基百科条目').slice(0, 160),
        snippet: stripHtml(item.snippet || '').slice(0, 600),
        url: 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(String(item.title || '').replace(/ /g, '_'))
      }));
    }
    results = results.filter((item) => item.url);
    if (!results.length) throw new Error('搜索没有返回可用摘要。');
    return results;
  }

  function searchContext(results) {
    return '联网搜索摘要（只有网页摘要/百科条目，不是整页正文；可能过时或不相关，不要假装读过全文）：\n' +
      results.map((item, index) => (index + 1) + '. ' + item.title + '\n' + item.snippet + '\n' + item.url).join('\n\n');
  }

  async function sendMessage() {
    if (streaming) return;
    const text = els.input.value.trim();
    if (!text) return;
    if (!currentKey()) {
      showSetup('先填 API Key。');
      return;
    }
    const session = currentSession();
    if (!session) return;
    hideError();
    let results = [];
    if (state.searchEnabled) {
      setSearchStatus('正在搜索…');
      els.sendBtn.disabled = true;
      try {
        results = await searchWeb(text);
      } catch (error) {
        setSearchStatus('');
        els.sendBtn.disabled = false;
        showError('联网搜索失败：' + (error && error.message ? error.message : '未知错误'));
        return;
      }
      setSearchStatus('已拿到 ' + results.length + ' 条摘要');
    }

    session.messages.push({ role: 'user', content: text });
    if (session.title === '新会话' || !session.title) {
      const clean = text.replace(/\s+/g, ' ').trim();
      session.title = (clean || '新会话').slice(0, 24) + (clean.length > 24 ? '…' : '');
    }
    const assistant = { role: 'assistant', content: '', ...(results.length ? { sources: results.map(({ title, url }) => ({ title, url })) } : {}) };
    session.messages.push(assistant);
    session.updatedAt = Date.now();
    els.input.value = '';
    resizeInput();
    saveState();
    renderSessionList();
    renderChat();
    streamAssistant = assistant;
    streamEl = els.messages.querySelector('.msg.assistant:last-child .bubble');

    const history = session.messages
      .filter((message) => message.content)
      .map((message) => ({ role: message.role, content: message.content }));
    const system = systemPrompt(session, results.length ? searchContext(results) : '');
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
        headers: {
          'Authorization': 'Bearer ' + currentKey(),
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify({ model: state.model, messages: payload, stream: true }),
        signal: ac.signal
      });
    } catch {
      if (!ac.signal.aborted) {
        showError('网络错误或浏览器 CORS 拦截：连不上 api.deepseek.com。部署到 GitHub Pages 后再试；file:// 可能被 CORS 拦。');
      }
      setSearchStatus('');
      finishStream();
      return;
    }

    if (!response.ok) {
      const error = await readError(response);
      showError(friendlyError(response.status, error));
      setSearchStatus('');
      finishStream();
      return;
    }
    if (!response.body) {
      showError('没有收到可读取的流式响应。');
      setSearchStatus('');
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
            if (firstByteTimer) { clearTimeout(firstByteTimer); firstByteTimer = null; }
            hideError();
          }
          scheduleStreamRender();
        }
      });
      if (!assistant.content.trim()) showError('上游没有返回内容。检查模型名，或稍后再试。');
    } catch (error) {
      if (!ac.signal.aborted) {
        showError(error && error.userFacing ? error.message : '网络中断，回答可能不完整。');
      }
    } finally {
      setSearchStatus('');
      finishStream();
    }
  }

  async function setup(event) {
    event.preventDefault();
    const value = els.setupKey.value.trim();
    if (!/^sk-[A-Za-z0-9._-]{8,200}$/.test(value)) {
      setSetupError('API Key 格式不对：需要以 sk- 开头，后面至少 8 位。');
      els.setupKey.focus();
      return;
    }
    if (!memoryFromStorage) {
      const passphrase = els.setupMemory.value;
      if (!passphrase) {
        setSetupError('请输入记忆口令。');
        els.setupMemory.focus();
        return;
      }
      const seed = await loadSeed();
      if (!seed) {
        setSetupError('找不到 memory-seed.json（离线或 file:// 可能取不到），无法解锁记忆。');
        return;
      }
      let parsed;
      try {
        parsed = await decryptSeed(seed, passphrase);
      } catch (error) {
        if (error && error.message === 'no-webcrypto') setSetupError('当前环境不支持 Web Crypto（需要 HTTPS 或 localhost）。');
        else if (error && error.message === 'bad-seed') setSetupError('memory-seed.json 格式不对。');
        else setSetupError('记忆口令不对，未进入。');
        els.setupMemory.focus();
        return;
      }
      if (!Array.isArray(parsed)) {
        setSetupError('记忆种子的内容不是数组。');
        return;
      }
      memory = normalizeMemory(parsed);
      saveMemory();
      memoryFromStorage = true;
    }
    state.model = els.setupModel.value;
    saveKey(value, els.remember.checked);
    saveState();
    els.setupKey.value = '';
    els.setupMemory.value = '';
    setSetupError('');
    enterChat();
  }

  function newSession() {
    if (streaming) { showError('正在回答，先停止再新建会话。'); return; }
    const session = makeSession();
    state.sessions.unshift(session);
    state.currentId = session.id;
    saveState();
    renderAll();
    closeSidebar();
    els.input.focus();
  }

  function switchSession(id) {
    if (streaming) { showError('正在回答，先停止再切换。'); return; }
    if (!state.sessions.some((session) => session.id === id)) return;
    state.currentId = id;
    saveState();
    renderAll();
    closeSidebar();
    els.input.focus();
  }

  function deleteSession(id) {
    if (streaming) { showError('正在回答，先停止再删除。'); return; }
    const session = state.sessions.find((item) => item.id === id);
    if (!session) return;
    if (!window.confirm('删除会话「' + session.title + '」？')) return;
    state.sessions = state.sessions.filter((item) => item.id !== id);
    if (!state.sessions.length) state.sessions.push(makeSession());
    if (!state.sessions.some((item) => item.id === state.currentId)) state.currentId = state.sessions[0].id;
    saveState();
    renderAll();
  }

  function renameSession() {
    const session = currentSession();
    if (!session) return;
    const name = window.prompt('新的会话名称', session.title);
    if (name === null) return;
    const clean = name.trim().slice(0, 40);
    if (!clean) { showError('会话名称不能为空。'); return; }
    session.title = clean;
    session.updatedAt = Date.now();
    saveState();
    renderAll();
  }

  function addFiles(files) {
    const session = currentSession();
    if (!session) return;
    const incoming = Array.from(files || []);
    if (!incoming.length) return;
    if (session.attachments.length + incoming.length > MAX_FILES) {
      showError('每次最多 3 个附件，当前已有 ' + session.attachments.length + ' 个。');
      return;
    }
    let index = 0;
    const next = async () => {
      if (index >= incoming.length) {
        session.updatedAt = Date.now();
        saveState();
        renderAttachments();
        return;
      }
      const file = incoming[index++];
      const name = file.name || '未命名';
      const lower = name.toLowerCase();
      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        showError('暂不支持 PDF：需要 pdf.js，未打包进静态站。');
        return next();
      }
      if (/^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(lower)) {
        showError('暂不支持图片：deepseek-chat 不吃图，这个静态版也没有图片输入。');
        return next();
      }
      if (!ALLOWED_EXT.test(lower)) {
        showError('不支持这个文件类型：' + name + '。只收 txt/md/csv/json/html/log/srt。');
        return next();
      }
      if (file.size > MAX_FILE_BYTES) {
        showError(name + ' 超过 200 KB，没有加入。');
        return next();
      }
      try {
        const buffer = await file.arrayBuffer();
        let text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
        catch {
          try { text = new TextDecoder('gbk').decode(buffer); }
          catch { throw new Error('无法按 UTF-8/GBK 读取'); }
        }
        session.attachments.push({ id: cryptoId(), name: name.slice(0, 120), chars: text.length, content: text });
        renderAttachments();
      } catch (error) {
        showError(name + ' 读取失败：' + (error.message || '未知错误'));
      }
      return next();
    };
    next();
  }

  function openSettings() {
    els.settingsModel.value = state.model;
    els.searchInstance.value = state.searchInstance;
    renderMemory();
    els.memoryStatus.textContent = '记忆只在本机，共 ' + memory.length + ' 条。';
    els.settingsModal.hidden = false;
  }
  function closeSettings() { els.settingsModal.hidden = true; }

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

  function saveSettings() {
    state.model = els.settingsModel.value;
    const instance = els.searchInstance.value.trim();
    if (instance) {
      try {
        const u = new URL(instance);
        if (u.protocol !== 'https:') { showError('SearxNG 地址必须是 https://。'); return; }
      } catch { showError('SearxNG 地址格式不对。'); return; }
    }
    state.searchInstance = instance;
    saveState();
    els.modelBadge.textContent = state.model;
    closeSettings();
  }

  function addMemory() {
    const text = els.memoryInput.value.trim();
    if (!text) return;
    if (text.length > MAX_MEMORY_LEN) { els.memoryStatus.textContent = '单条最多 500 字。'; return; }
    if (memory.length >= MAX_MEMORY) { els.memoryStatus.textContent = '最多 200 条，先删几条。'; return; }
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

  function importMemory() {
    const raw = els.memoryImport.value;
    const seen = new Set(memory);
    const candidates = [];
    let duplicates = 0;
    let tooLong = 0;
    let truncated = false;
    for (const line of raw.split(/\r?\n/)) {
      let item = line.trim();
      if (item.startsWith('- ')) item = item.slice(2).trim();
      if (!item) continue;
      if (item.length > MAX_MEMORY_LEN) { tooLong += 1; continue; }
      if (seen.has(item)) { duplicates += 1; continue; }
      if (memory.length + candidates.length >= MAX_MEMORY) { truncated = true; continue; }
      seen.add(item);
      candidates.push(item);
    }
    if (!candidates.length && !duplicates && !tooLong && !truncated) {
      els.memoryStatus.textContent = '没有可导入的内容。';
      return;
    }
    memory.push(...candidates);
    els.memoryImport.value = '';
    saveMemory();
    renderMemory();
    let message = '已导入 ' + candidates.length + ' 条（共 ' + memory.length + ' 条）';
    if (duplicates) message += '，跳过重复 ' + duplicates + ' 条';
    if (tooLong) message += '，跳过超过 500 字 ' + tooLong + ' 条';
    if (truncated) message += '，超过 200 条的部分已截断';
    els.memoryStatus.textContent = message + '。';
  }

  function exportMemory() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    const date = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    const filename = 'memory-' + date + '.md';
    const text = memory.map((item) => '- ' + item).join('\n') + (memory.length ? '\n' : '');
    downloadText(filename, text);
    els.memoryStatus.textContent = memory.length
      ? '已导出 ' + memory.length + ' 条到 ' + filename + '。'
      : '当前没有记忆，已下载空文件 ' + filename + '。';
  }

  function clearMemory() {
    if (!memory.length) {
      els.memoryStatus.textContent = '当前没有记忆。';
      return;
    }
    if (!window.confirm('清空全部记忆（共 ' + memory.length + ' 条）？')) return;
    if (!window.confirm('确认清空？导出的 memory-*.md 不会被删除，可以重新导入。')) return;
    memory = [];
    saveMemory();
    renderMemory();
    els.memoryStatus.textContent = '全部记忆已清空。';
  }

  function clearAllData() {
    if (!window.confirm('清除本站数据：会话、附件、记忆、模板、模型和密钥？')) return;
    if (!window.confirm('确认清除？这个操作不能撤销。')) return;
    try { localStorage.clear(); } catch {}
    try { sessionStorage.clear(); } catch {}
    key = '';
    memory = [];
    state = {
      sessions: [makeSession()],
      currentId: null,
      model: 'deepseek-chat',
      templates: BUILTIN_TEMPLATES.map((item) => ({ ...item, id: cryptoId() })),
      searchInstance: '',
      searchEnabled: false
    };
    state.currentId = state.sessions[0].id;
    saveState();
    storageRemove(localStorage, MEMORY_KEY);
    memoryFromStorage = false;
    closeSettings();
    showSetup('本站数据已清除。');
  }

  function clearKeyOnly() {
    if (!window.confirm('清除 API Key 并返回配置页？会话还会保留在本机。')) return;
    clearKeys();
    closeSettings();
    showSetup('已清除 API Key。');
  }

  function formatSession(session) {
    const lines = ['# ' + session.title, '', '- 导出时间：' + new Date().toISOString(), '- 模型：' + state.model, '- 最后更新：' + new Date(session.updatedAt).toISOString(), ''];
    if (session.attachments.length) {
      lines.push('## 附件');
      for (const attachment of session.attachments) lines.push('- ' + attachment.name + '（' + attachment.chars + ' 字）');
      lines.push('');
    }
    for (const message of session.messages) {
      lines.push('## ' + (message.role === 'user' ? '用户' : '助手'), '', message.content, '');
      if (Array.isArray(message.sources) && message.sources.length) {
        lines.push('来源：');
        for (const source of message.sources) lines.push('- [' + source.title + '](' + source.url + ')');
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCurrent() {
    const session = currentSession();
    if (!session) return;
    const safe = session.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || '会话';
    downloadText('ai-entry-' + safe + '.md', formatSession(session));
  }

  function exportAll() {
    const text = '# AI 聊天台 · 全部会话\n\n- 导出时间：' + new Date().toISOString() +
      '\n- 模型：' + state.model + '\n\n' +
      [...state.sessions].sort((a, b) => b.updatedAt - a.updatedAt).map(formatSession).join('\n\n---\n\n');
    downloadText('ai-entry-all-sessions.md', text);
  }

  function openTemplates() {
    renderTemplates();
    els.templateStatus.textContent = '';
    els.templatesModal.hidden = false;
  }
  function closeTemplates() { els.templatesModal.hidden = true; }

  function renderTemplates() {
    els.templateList.textContent = '';
    for (const template of state.templates) {
      const row = document.createElement('div');
      row.className = 'template-item';
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'template-use';
      use.dataset.use = template.id;
      const title = document.createElement('strong');
      title.textContent = template.title;
      const text = document.createElement('span');
      text.textContent = template.text;
      use.append(title, text);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'memory-del';
      remove.dataset.template = template.id;
      remove.title = '删除模板';
      remove.textContent = '×';
      row.append(use, remove);
      els.templateList.appendChild(row);
    }
    if (!state.templates.length) {
      const empty = document.createElement('div');
      empty.className = 'memory-empty';
      empty.textContent = '还没有模板。';
      els.templateList.appendChild(empty);
    }
  }

  function addTemplate() {
    const text = els.templateInput.value.trim();
    if (!text) return;
    if (text.length > 500) { els.templateStatus.textContent = '模板最多 500 字。'; return; }
    state.templates.push({ id: cryptoId(), title: text.slice(0, 24), text: text.slice(0, 500) });
    els.templateInput.value = '';
    saveState();
    renderTemplates();
    els.templateStatus.textContent = '已添加。';
  }

  function removeTemplate(id) {
    state.templates = state.templates.filter((template) => template.id !== id);
    saveState();
    renderTemplates();
  }

  function useTemplate(id) {
    const template = state.templates.find((item) => item.id === id);
    if (!template) return;
    els.input.value = template.text;
    closeTemplates();
    resizeInput();
    els.input.focus();
    els.input.setSelectionRange(els.input.value.length, els.input.value.length);
  }

  function openSidebar() {
    if (window.innerWidth <= 760) {
      els.sidebar.classList.add('open');
      els.backdrop.hidden = false;
    } else {
      els.appView.classList.toggle('sidebar-collapsed');
    }
  }

  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.backdrop.hidden = true;
  }

  function bindEvents() {
    els.setupForm.addEventListener('submit', setup);
    els.composer.addEventListener('submit', (event) => { event.preventDefault(); sendMessage(); });
    els.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        sendMessage();
      }
    });
    els.input.addEventListener('input', resizeInput);
    els.stopBtn.addEventListener('click', () => { if (controller) controller.abort(); });
    els.newChat.addEventListener('click', newSession);
    els.longNew.addEventListener('click', newSession);
    els.sessionList.addEventListener('click', (event) => {
      const remove = event.target.closest('.session-del');
      if (remove) { deleteSession(remove.dataset.del); return; }
      const select = event.target.closest('.session-item');
      if (select) switchSession(select.dataset.id);
    });
    els.sessionSearch.addEventListener('input', () => { sessionFilter = els.sessionSearch.value.trim(); renderSessionList(); });
    els.renameBtn.addEventListener('click', renameSession);
    els.menuBtn.addEventListener('click', openSidebar);
    els.backdrop.addEventListener('click', closeSidebar);
    els.settingsBtn.addEventListener('click', openSettings);
    els.settingsClose.addEventListener('click', closeSettings);
    els.settingsSave.addEventListener('click', saveSettings);
    els.clearAllBtn.addEventListener('click', clearAllData);
    els.sidebarClearBtn.addEventListener('click', clearAllData);
    els.clearKeyBtn.addEventListener('click', clearKeyOnly);
    els.settingsModal.addEventListener('click', (event) => { if (event.target === els.settingsModal) closeSettings(); });
    els.exportCurrent.addEventListener('click', exportCurrent);
    els.exportAll.addEventListener('click', exportAll);
    els.memoryAddBtn.addEventListener('click', addMemory);
    els.memoryInput.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addMemory(); } });
    els.memoryList.addEventListener('click', (event) => {
      const remove = event.target.closest('.memory-del');
      if (remove) removeMemory(Number(remove.dataset.index));
    });
    els.memoryImportBtn.addEventListener('click', importMemory);
    els.memoryExportBtn.addEventListener('click', exportMemory);
    els.memoryClearBtn.addEventListener('click', clearMemory);
    els.memoryReunlockBtn.addEventListener('click', () => openMemoryUnlock(false));
    els.memoryUnlockSubmit.addEventListener('click', unlockMemory);
    els.memoryUnlockSkip.addEventListener('click', skipMemoryUnlock);
    els.memoryUnlockClose.addEventListener('click', () => {
      if (memoryUnlockSkippable) skipMemoryUnlock();
      else closeMemoryUnlock();
    });
    els.memoryPassphrase.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        unlockMemory();
      }
    });
    els.memoryUnlockModal.addEventListener('click', (event) => {
      if (event.target === els.memoryUnlockModal) {
        if (memoryUnlockSkippable) skipMemoryUnlock();
        else closeMemoryUnlock();
      }
    });
    els.templateBtn.addEventListener('click', openTemplates);
    els.templatesClose.addEventListener('click', closeTemplates);
    els.templateAddBtn.addEventListener('click', addTemplate);
    els.templateInput.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addTemplate(); } });
    els.templateList.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-template]');
      if (remove) { removeTemplate(remove.dataset.template); return; }
      const use = event.target.closest('[data-use]');
      if (use) useTemplate(use.dataset.use);
    });
    els.templatesModal.addEventListener('click', (event) => { if (event.target === els.templatesModal) closeTemplates(); });
    els.attachBtn.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', () => { addFiles(els.fileInput.files); els.fileInput.value = ''; });
    els.clearAttachments.addEventListener('click', () => {
      const session = currentSession();
      if (!session || !session.attachments.length) return;
      session.attachments = [];
      session.updatedAt = Date.now();
      saveState();
      renderAttachments();
    });
    els.attachmentList.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-attachment]');
      if (!remove) return;
      const session = currentSession();
      if (!session) return;
      session.attachments = session.attachments.filter((item) => item.id !== remove.dataset.attachment);
      session.updatedAt = Date.now();
      saveState();
      renderAttachments();
    });
    els.searchToggle.addEventListener('change', () => {
      state.searchEnabled = els.searchToggle.checked;
      els.searchNote.hidden = !state.searchEnabled;
      saveState();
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
    els.appView.addEventListener('dragover', (event) => { event.preventDefault(); });
    els.appView.addEventListener('drop', (event) => {
      if (!event.dataTransfer || !event.dataTransfer.files.length) return;
      event.preventDefault();
      addFiles(event.dataTransfer.files);
    });
    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        newSession();
        return;
      }
      if (event.key === 'Escape') {
        if (streaming) { if (controller) controller.abort(); return; }
        closeSettings();
        closeTemplates();
        closeSidebar();
        return;
      }
      if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        els.input.focus();
      }
    });
    window.addEventListener('resize', () => { if (window.innerWidth > 760) closeSidebar(); });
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
    loadState();
    loadMemory();
    key = currentKey();
    if (key && memoryFromStorage) enterChat();
    else showSetup();
  }

  boot();
})();
