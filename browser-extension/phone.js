'use strict';
const $ = id => document.getElementById(id);
let cursor = 0, revision = 0, sources = [], replySeq = 0, polling = false, timer = null, catalog = [];
let detail = null, detailTimer = null, detailRequest = 0;
let stripeBySeq = new Map(), nextStripe = false, categoryTimer = null, categoryRequest = 0;
let language = 'en';
const browserMode = ['chrome-extension:', 'moz-extension:'].includes(location.protocol);
let alertIcons = {}, roleIcons = {}, browserReplay = false, hasRendered = false;
let browserPort, browserConnected, nextRequest = 0, feedbackTimer;
const pendingRequests = new Map();
if (browserMode) {
  document.documentElement.classList.add('embedded-chat');
  const extension = globalThis.browser || globalThis.chrome;
  browserPort = extension.runtime.connect({name:'live-chat:' + location.hash.slice(1)});
  browserConnected = new Promise(resolve => {
    browserPort.onMessage.addListener(message => {
      if (message.type === 'open') { resolve(message.status === 200); return; }
      const pending = pendingRequests.get(message.request);
      if (!pending) return;
      pendingRequests.delete(message.request); clearTimeout(pending.timer);
      pending.resolve(message);
    });
    browserPort.onDisconnect.addListener(() => {
      resolve(false);
      for (const pending of pendingRequests.values()) {
        clearTimeout(pending.timer); pending.resolve({status:503});
      }
      pendingRequests.clear();
      browserConnected = Promise.resolve(false);
    });
  });
}
const pt = {
  'Enter the six-digit code shown on your computer.':'Digite o código de seis dígitos mostrado no computador.',
  'Pairing code':'Código de pareamento', 'Connect':'Conectar',
  'Use a trusted local network. The computer must remain on with the app open.':'Use uma rede local confiável. O computador deve permanecer ligado com o app aberto.',
  'Disconnect':'Desconectar', 'Send':'Enviar', 'Connection failed.':'Falha na conexão.',
  'Please wait and try again.':'Aguarde e tente novamente.', 'Reply':'Responder',
  'Replying to ':'Respondendo a ', 'Moderate':'Moderar',
  'Delete message':'Excluir mensagem', 'Timeout · 10 minutes':'Timeout · 10 minutos',
  'Ban user':'Banir usuário', 'Unban user':'Desbanir usuário', 'Cancel':'Cancelar',
  'Confirm action for ':'Confirmar ação para ',
  'No open channels':'Nenhum canal aberto', 'Disconnected. Retrying…':'Desconectado. Tentando novamente…',
  'Disconnected.':'Desconectado.', 'Send a message…':'Envie uma mensagem…',
  'Invalid or expired code.':'Código inválido ou expirado.',
  'Pair again on your PC.':'Faça o pareamento novamente no computador.',
  'Invalid channel.':'Canal inválido.', 'Invalid message or reply.':'Mensagem ou resposta inválida.',
  'Moderation is unavailable.':'Moderação indisponível.', 'Please wait.':'Aguarde.',
  'Search emotes':'Buscar emotes', 'Channel':'Canal', 'Message':'Mensagem', 'Choose emote':'Escolher emote',
  'PHONE':'CELULAR', 'Reply thread':'Conversa', 'Message history':'Histórico de mensagens',
  'Only messages retained in this app are available.':'Somente mensagens mantidas neste aplicativo estão disponíveis.',
  'Message is no longer available.':'A mensagem não está mais disponível.', 'No reply thread.':'Não há conversa de resposta.',
  'Copy':'Copiar', 'Copied!':'Copiado!', 'Select the name to copy it.':'Selecione o nome para copiá-lo.',
  'Edit channel':'Editar canal', 'Stream title':'Título da live', 'Search category':'Buscar categoria',
  'Keep current category':'Manter categoria atual', 'Save':'Salvar', 'Choose a category':'Escolha uma categoria',
  'Channel editing is unavailable.':'Edição do canal indisponível.',
  'Enable the required permissions on the computer.':'Ative as permissões necessárias no computador.',
  'Invalid mention.':'Menção inválida.', 'No retained messages.':'Nenhuma mensagem armazenada.',
  'Live channels':'Canais ao vivo', 'Website chat':'Chat do site', 'Link':'Vincular', 'Unlink':'Desvincular',
  'Search again':'Buscar novamente', 'Looking for similar live channels…':'Buscando canais parecidos ao vivo…',
  'Confirm that a match belongs to this creator before linking it.':'Confirme que o canal é deste criador antes de vinculá-lo.',
  'Pinned message':'Mensagem fixada', 'Poll':'Enquete', 'Poll result':'Resultado da enquete',
  'Prediction':'Previsão', 'Hype Train':'Trem do Hype', 'Golden Kappa Train':'Trem do Kappa Dourado',
  'Hide poll':'Ocultar enquete', 'Hide predict':'Ocultar previsão', 'Channel Points':'Pontos do canal',
  'Vote':'Votar', 'Predict':'Prever', 'Confirm':'Confirmar', 'Load prediction choices':'Carregar opções da previsão',
  'Vote confirmed.':'Voto confirmado.', 'Already voted.':'Já votou.', 'Action unavailable.':'Ação indisponível.',
  'Check the website chat to confirm the result.':'Confira o chat do site para confirmar o resultado.',
  'Recent activity':'Atividade recente', 'No activity received yet.':'Nenhuma atividade recebida ainda.',
  'Recipient details unavailable':'Dados de destinatários indisponíveis',
  'No matching live channels found.':'Nenhum canal parecido ao vivo encontrado.',
  'Waiting for channel details.':'Aguardando informações do canal.',
  'Chat actions':'Ações do chat', 'Suggestions':'Sugestões', '↓ Latest':'↓ Últimas'
};
function t(text) { return language === 'pt-BR' ? (pt[text] || text) : text; }
function translate() {
  document.documentElement.lang = language;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $('message').placeholder = t('Send a message…'); $('emote-search').placeholder = t('Search emotes');
  $('channel').setAttribute('aria-label', t('Channel')); $('message').setAttribute('aria-label', t('Message'));
  $('show-emotes').setAttribute('aria-label', t('Choose emote'));
  $('chat-menu-button').setAttribute('aria-label', t('Chat actions'));
  $('completion-suggestions').setAttribute('aria-label', t('Suggestions'));
}
async function request(path, options = {}) {
  let status, data;
  if (browserMode) {
    if (!await browserConnected) status = 503;
    else {
      const id = ++nextRequest;
      const response = await new Promise(resolve => {
        const timer = setTimeout(() => {
          pendingRequests.delete(id); resolve({status:503});
        }, 50000);
        pendingRequests.set(id, {resolve,timer});
        try { browserPort.postMessage({request:id, path, method:options.method || 'GET',
          body:options.body ? JSON.parse(options.body) : undefined}); }
        catch (_) { pendingRequests.delete(id); clearTimeout(timer); resolve({status:503}); }
      });
      status = response.status; data = response.body;
    }
  } else {
    const response = await fetch(path, {credentials:'same-origin', cache:'no-store', ...options});
    status = response.status;
    try { data = await response.json(); } catch (_) {}
  }
  data ||= {};
  if (status < 200 || status >= 300) { const error = new Error(t(data.error || (status === 429 ? 'Please wait and try again.' : 'Connection failed.'))); error.status = status; throw error; }
  return data;
}
function notify(message) {
  if (!browserMode) { alert(message); return; }
  clearTimeout(feedbackTimer);
  const feedback = $('chat-feedback');
  feedback.textContent = message; feedback.hidden = false;
  feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 6000);
}
function confirmAction(message) {
  if (!browserMode) return Promise.resolve(confirm(message));
  const dialog = $('confirm-dialog');
  if (dialog.open) return Promise.resolve(false);
  $('confirm-text').textContent = message;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), {once:true}));
}
function pairView(message = '') {
  clearTimeout(timer); closeDetail();
  for (const id of ['preview-dialog', 'edit-dialog', 'mod-dialog']) if ($(id).open) $(id).close();
  $('chat').hidden = true; $('pairing').hidden = false; $('pair-error').textContent = message;
}
async function pair(code) {
  $('pair-error').textContent = '';
  try {
    await request('/api/pair', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({code})});
    cursor = 0; revision = 0; stripeBySeq.clear(); nextStripe = false; $('messages').replaceChildren(); $('pairing').hidden = true; $('chat').hidden = false; poll();
  } catch (error) { pairView(error.message); }
}
$('pair-form').addEventListener('submit', event => { event.preventDefault(); pair($('code').value); });
function node(tag, text, cls) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; }
function content(parent, message, offset) {
  let position = offset;
  const pieces = [...(message.emotes || []).map(span => ({...span, kind:'emote'})),
                  ...(message.links || []).map(span => ({...span, kind:'link'})),
                  ...(message.mentions || []).map((span, index) => ({...span, kind:'mention', index}))]
                 .sort((a,b) => a.start - b.start || ({emote:0, link:1, mention:2}[a.kind] - {emote:0, link:1, mention:2}[b.kind]));
  for (const span of pieces) {
    if (span.start < position || span.end <= span.start || span.end > message.text.length) continue;
    parent.append(document.createTextNode(message.text.slice(position, span.start)));
    if (span.kind === 'emote') {
      const img = node('img', undefined, 'emote previewable'); img.src = span.url; img.alt = span.name; img.title = span.name;
      img.loading = 'lazy'; img.tabIndex = 0; img.dataset.preview = 'emote'; parent.append(img);
    } else if (span.kind === 'link') {
      let destination;
      try { destination = new URL(span.url); } catch (_) {}
      if (destination && ['http:', 'https:'].includes(destination.protocol)) {
        const link = node('a', message.text.slice(span.start, span.end)); link.href = destination.href;
        link.target = '_blank'; link.rel = 'noopener noreferrer'; parent.append(link);
      } else parent.append(document.createTextNode(message.text.slice(span.start, span.end)));
    } else if (message.seq) {
      const mention = node('button', message.text.slice(span.start, span.end), 'mention-link'); mention.type = 'button';
      mention.addEventListener('click', () => showDetail('user-history', message, span.index)); parent.append(mention);
    } else parent.append(document.createTextNode(message.text.slice(span.start, span.end)));
    position = span.end;
  }
  parent.append(document.createTextNode(message.text.slice(position)));
}
function selectChannel(key) {
  const channel = $('channel'); if ([...channel.options].some(o => o.value === key)) channel.value = key;
  updateEditButton();
  if (browserMode) updateCharacterCount();
}
function updateEditButton() {
  const source = sources.find(s => s.key === $('channel').value);
  $('edit-channel').hidden = !source || !source.editable;
}
function openMessageMenu(event, actions) {
  if (!actions.length || (!window.getSelection()?.isCollapsed)) return;
  event.preventDefault();
  closeChatMenu();
  const menu = $('message-menu');
  menu.replaceChildren();
  for (const [name, run] of actions) {
    const button = node('button', t(name));
    button.type = 'button';
    button.addEventListener('click', () => { menu.hidden = true; run(); });
    menu.append(button);
  }
  menu.hidden = false;
  menu.style.left = Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth)) + 'px';
  menu.style.top = Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight)) + 'px';
}
function channelIcon(source) {
  const icon = source.avatar ? node('img', undefined, 'channel-icon') : node('span', source.name.charAt(0).toUpperCase(), 'channel-fallback');
  if (source.avatar) {
    icon.src = source.avatar; icon.alt = source.name; icon.loading = 'lazy';
    icon.addEventListener('error', () => {
      const fallback = channelIcon({...source, avatar:''}); icon.replaceWith(fallback);
    }, {once:true});
  }
  icon.title = source.name; icon.setAttribute('aria-label', source.name); icon.dataset.channelIcon = source.key;
  return icon;
}
function messageRow(m, inThread = false, stripe = false) {
  const source = sources.find(s => s.key === m.source);
  const isAlert = !m.system && ['alert','member','super'].includes(m.special);
  const row = node('div', undefined, 'row' + (stripe ? ' stripe' : '') + (isAlert ? ' alert' : '') + (source ? ' ' + source.platform : '') + (m.deleted ? ' deleted' : ''));
  row.dataset.seq = String(m.seq || 0);
  if (/^#[0-9a-f]{6}$/i.test(m.highlight || ''))
    row.style.backgroundColor = browserMode ? m.highlight : `color-mix(in srgb, ${m.highlight} 24%, #080808)`;
  const timestamp = m.time ? node('span', m.time + ' ', 'time') : null;
  if (m.system) { if (timestamp) row.append(timestamp); row.append(node('span', m.text, 'system')); return row; }
  const menu = m.seq ? [['Message history', () => showDetail('user-history', m)]] : [];
  if (!inThread && m.seq && (m.reply?.name || m.reply?.login || m.reply?.text)) {
    const preview = node('button', '↪ ' + t('Replying to ') + '@' + (m.reply.name || m.reply.login || '?') + ': ' + (m.reply.text || ''), 'reply-preview');
    preview.type = 'button'; preview.addEventListener('click', () => showDetail('thread', m)); row.append(preview);
    menu.push(['Reply thread', () => showDetail('thread', m)]);
  }
  if (isAlert) {
    const event = node('div', undefined, 'event'); const eventName = node('div', undefined, 'event-name');
    const crown = node('img', undefined, 'event-icon');
    const kind = ['prime', 'subscription', 'reward', 'money', 'gift', 'bits'].includes(m.alertKind) ? m.alertKind : 'other';
    if (browserMode) {
      const src = alertIcons[kind];
      if (typeof src === 'string' && src.startsWith('data:image/png;base64,')) crown.src = src;
      else crown.hidden = true;
    } else crown.src = '/alert-icon/' + kind + '.png';
    crown.alt = '';
    const alertName = node(m.seq ? 'button' : 'span', m.name, m.seq ? 'user-link' : '');
    if (m.seq) { alertName.type = 'button'; alertName.addEventListener('click', () => showDetail('user-history', m)); }
    eventName.append(crown, alertName); event.append(eventName);
    event.append(node('div', m.alert || m.text, 'event-desc')); row.append(event);
  }
  const offset = isAlert && m.alert ? Math.max(0, Math.min(m.alertBodyStart || 0, m.text.length)) : (isAlert ? m.text.length : 0);
  if (offset < m.text.length) {
    const body = node('div', undefined, 'body');
    if (timestamp) body.append(timestamp);
    if (sources.length > 1 && source) body.append(channelIcon(source));
    for (const badge of m.badges || []) {
      const role = source?.platform === 'kick' && ['staff','verified'].includes(badge.role) ? 'kick-' + badge.role : badge.role;
      const fallback = browserMode && Object.hasOwn(roleIcons, role) ? roleIcons[role] : '';
      const url = (source?.platform === 'youtube' && role === 'verified' ? fallback : '') || badge.url || fallback;
      if (!url) continue;
      const img = node('img', undefined, 'badge previewable');
      img.src = url; img.alt = badge.name || 'badge'; img.title = badge.name || 'badge'; img.loading = 'lazy';
      img.tabIndex = 0; img.dataset.preview = 'badge'; body.append(img);
    }
    const name = node(m.seq ? 'button' : 'span', m.name + ': ', m.seq ? 'name user-link' : 'name');
    name.style.color = m.color || '#efeff1';
    if (m.seq) { name.type = 'button'; name.addEventListener('click', () => showDetail('user-history', m)); }
    body.append(name); content(body, m, offset);
    if (m.deletionLabel) body.append(node('span', ' · ' + m.deletionLabel, 'deletion-reason'));
    if (m.seq && source && !source.readOnly && (source.platform === 'twitch' || source.platform === 'kick') && !m.deleted) {
      const reply = () => { closeDetail(); selectChannel(m.source); replySeq = m.seq; $('reply-text').textContent = t('Replying to ') + m.name + ': ' + m.text.slice(offset, 120); $('reply').hidden = false; $('message').focus(); };
      if (browserMode) menu.push(['Reply', reply]);
      else {
        const button = node('button', '↩', 'action'); button.type = 'button'; button.title = t('Reply');
        button.addEventListener('click', reply); body.append(button);
      }
    }
    row.append(body);
  } else if (m.deletionLabel) row.append(node('span', ' · ' + m.deletionLabel, 'deletion-reason'));
  if (m.seq && source && source.canDelete && !m.deleted) {
    const moderate = () => {
      $('mod-target').textContent = m.name; $('mod-dialog').dataset.source = m.source;
      $('mod-dialog').dataset.seq = String(m.seq);
      $('mod-dialog').querySelectorAll('[data-mod="timeout"],[data-mod="ban"]').forEach(button => { button.hidden = !source.canBan; });
      $('mod-dialog').querySelector('[data-mod="delete"]').hidden = !source.canDelete;
      $('mod-dialog').querySelector('[data-mod="unban"]').hidden = !source.canBan || source.platform === 'youtube';
      $('mod-dialog').showModal();
    };
    if (browserMode) menu.push(['Moderate', moderate]);
    else {
      const button = node('button', t('Moderate'), 'action'); button.type = 'button';
      button.addEventListener('click', moderate); row.append(button);
    }
  }
  if (browserMode && menu.length) row.addEventListener('contextmenu', event => openMessageMenu(event, menu));
  return row;
}
function updateSources(next) {
  const select = $('channel'), old = select.value;
  const chooser = list => JSON.stringify(list.map(s => [s.key,s.platform,s.name,s.readOnly]));
  const changed = chooser(next) !== chooser(sources);
  sources = next;
  if (!changed) return updateEditButton();
  select.replaceChildren();
  const writable = sources.filter(source => !source.readOnly);
  for (const source of writable) {
    const platform = ({twitch:'TW',youtube:'YT',kick:'K'})[source.platform] || '';
    const option = node('option', browserMode ? platform + ' · ' + source.name : source.name);
    option.value = source.key; select.append(option);
  }
  if (old && !writable.some(source => source.key === old)) {
    replySeq = 0; $('reply').hidden = true; $('picker').hidden = true;
  }
  select.hidden = writable.length <= 1; $('send-form').hidden = writable.length === 0; selectChannel(old);
}
async function poll() {
  if (polling || $('chat').hidden) return;
  polling = true;
  let failed = false;
  try {
    const data = await request('/api/state?after=' + cursor + '&revision=' + revision + '&wait=1');
    updateSources(data.sources || []);
    if (browserMode) updateBrowserChat(data);
    const box = $('messages'), following = nearLatest();
    if (data.reset) box.replaceChildren();
    const rows = document.createDocumentFragment();
    for (const message of data.messages || []) {
      if (!stripeBySeq.has(message.seq)) { stripeBySeq.set(message.seq, nextStripe); nextStripe = !nextStripe; }
      rows.append(messageRow(message, false, stripeBySeq.get(message.seq)));
    }
    box.append(rows);
    while (box.childElementCount > 250) { stripeBySeq.delete(Number(box.firstElementChild.dataset.seq)); box.firstElementChild.remove(); }
    if (data.reset) {
      const active = new Set([...box.children].map(row => Number(row.dataset.seq)));
      for (const seq of stripeBySeq.keys()) if (!active.has(seq)) stripeBySeq.delete(seq);
    }
    cursor = data.after || 0; revision = data.revision || 0;
    $('status').textContent = browserReplay ? sources[0]?.modes || t('No open channels') :
      sources.map(s => s.name + ': ' + (s.modes || '')).join(browserMode ? '\n' : ' · ') || t('No open channels');
    if (detail && (data.reset || (data.messages || []).some(m => m.source === detail.source))) {
      if (!detailTimer) detailTimer = setTimeout(() => { detailTimer = null; refreshDetail(); }, 150);
    }
    if (following || data.reset) box.scrollTop = box.scrollHeight;
    if (browserMode) {
      $('latest').hidden = nearLatest();
      const ready = !!(data.ready ?? data.live);
      if (ready && !hasRendered) browserPort.postMessage({type:'state-rendered'});
      hasRendered = ready;
    }
  } catch (error) {
    if (error.status === 401) { pairView(error.message); polling = false; return; }
    failed = true;
    $('status').textContent = t('Disconnected. Retrying…');
  }
  polling = false; timer = setTimeout(poll, failed ? 2000 : browserMode ? (document.hidden ? 2000 : 750) : cursor ? 0 : 500);
}
function nearLatest() {
  const box = $('messages');
  return box.scrollHeight - box.scrollTop - box.clientHeight < 80;
}
function closeDetail() {
  detail = null; ++detailRequest; clearTimeout(detailTimer); detailTimer = null;
  if ($('detail-dialog').open) $('detail-dialog').close();
}
async function refreshDetail() {
  if (!detail) return;
  const current = detail, requestId = ++detailRequest;
  try {
    const mention = current.mention === undefined ? '' : '&mention=' + current.mention;
    const data = await request('/api/' + current.kind + '?source=' + encodeURIComponent(current.source) + '&seq=' + current.seq + mention);
    if (detail !== current || requestId !== detailRequest) return;
    $('detail-title').textContent = t(current.kind === 'thread' ? 'Reply thread' : 'Message history') + ' · ' + data.name + ' · ' + data.channel;
    current.name = data.name;
    $('user-actions').hidden = current.kind !== 'user-history' || !data.canModerateUser;
    $('user-actions').querySelector('[data-user-mod="unban"]').hidden = !data.canUnban;
    const box = $('detail-messages'); box.replaceChildren();
    (data.messages || []).forEach((message, index) => box.append(messageRow(message, current.kind === 'thread', index % 2 === 1)));
    if (!box.childElementCount) box.append(node('p', t('No retained messages.'), 'detail-note'));
  } catch (error) {
    if (detail === current && requestId === detailRequest) $('detail-messages').textContent = error.message;
  }
}
function showDetail(kind, message, mention) {
  if (!message.seq) return;
  detail = {kind, source:message.source, seq:message.seq, mention};
  $('detail-title').textContent = t(kind === 'thread' ? 'Reply thread' : 'Message history');
  $('detail-messages').replaceChildren();
  $('user-actions').hidden = true;
  if (!$('detail-dialog').open) $('detail-dialog').showModal();
  refreshDetail();
}
$('detail-close').addEventListener('click', closeDetail);
$('detail-dialog').addEventListener('close', () => { detail = null; ++detailRequest; clearTimeout(detailTimer); detailTimer = null; });
function showPreview(img) {
  const dialog = $('preview-dialog');
  $('preview-name').textContent = img.alt || img.title || '';
  $('preview-image').src = img.src; $('preview-image').alt = img.alt || '';
  $('preview-copy').hidden = img.dataset.preview !== 'emote';
  $('preview-status').textContent = '';
  if (!dialog.open) dialog.showModal();
}
document.addEventListener('click', event => {
  const img = event.target.closest?.('img[data-preview]');
  if (img) showPreview(img);
});
document.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches?.('img[data-preview]')) {
    event.preventDefault(); showPreview(event.target);
  }
});
$('preview-close').addEventListener('click', () => $('preview-dialog').close());
$('preview-copy').addEventListener('click', async () => {
  const value = $('preview-name').textContent;
  let copied = false;
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(value); copied = true; } catch (_) {}
  }
  if (!copied) {
    const field = document.createElement('textarea'); field.value = value; field.readOnly = true;
    field.style.position = 'fixed'; field.style.left = '0'; field.style.top = '0'; field.style.opacity = '0'; $('preview-dialog').append(field);
    field.focus(); field.select(); field.setSelectionRange(0, value.length);
    try { copied = document.execCommand('copy'); } catch (_) {}
    field.remove();
  }
  $('preview-status').textContent = t(copied ? 'Copied!' : 'Select the name to copy it.');
});
document.querySelectorAll('[data-user-mod]').forEach(button => button.addEventListener('click', async () => {
  if (!detail || !detail.name) return;
  const current = detail, action = button.dataset.userMod, duration = Number(button.dataset.duration || 0);
  if (!await confirmAction(t('Confirm action for ') + current.name + ': ' + button.textContent + '?')) return;
  const buttons = [...$('user-actions').querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; });
  const body = {source:current.source, seq:current.seq, action, duration};
  if (current.mention !== undefined) body.mention = current.mention;
  try { await request('/api/moderate', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)}); }
  catch (error) { notify(error.message); }
  finally { buttons.forEach(b => { b.disabled = false; }); }
}));
let editingSource = null;
$('edit-channel').addEventListener('click', () => {
  const source = sources.find(s => s.key === $('channel').value);
  if (!source || !source.editable) return;
  editingSource = source.key; ++categoryRequest; clearTimeout(categoryTimer);
  $('edit-heading').textContent = t('Edit channel') + ' · ' + source.name;
  $('edit-title').value = source.title || ''; $('edit-title').maxLength = source.platform === 'youtube' ? 100 : source.platform === 'twitch' ? 140 : 200;
  $('edit-category-fields').hidden = source.platform === 'youtube';
  $('category-search').value = ''; $('category-search').placeholder = source.category || t('Search category');
  $('category-results').replaceChildren(node('option', t('Keep current category'))); $('category-results').firstElementChild.value = '';
  $('edit-error').textContent = ''; $('edit-save').disabled = false;
  $('edit-dialog').showModal();
});
$('edit-close').addEventListener('click', () => $('edit-dialog').close());
$('edit-dialog').addEventListener('close', () => { editingSource = null; ++categoryRequest; clearTimeout(categoryTimer); });
$('category-search').addEventListener('input', () => {
  clearTimeout(categoryTimer); const term = $('category-search').value.trim(), source = editingSource, requestId = ++categoryRequest;
  $('category-results').replaceChildren(node('option', t('Keep current category'))); $('category-results').firstElementChild.value = '';
  if (term.length < 2 || !source) return;
  categoryTimer = setTimeout(async () => {
    try {
      const data = await request('/api/categories?source=' + encodeURIComponent(source) + '&q=' + encodeURIComponent(term));
      if (requestId !== categoryRequest || editingSource !== source) return;
      for (const item of data.categories || []) { const option = node('option', item.name); option.value = item.id; $('category-results').append(option); }
    } catch (error) { if (requestId === categoryRequest) $('edit-error').textContent = error.message; }
  }, 400);
});
$('edit-form').addEventListener('submit', async event => {
  event.preventDefault();
  const source = sources.find(s => s.key === editingSource);
  if (!source || !source.editable) { $('edit-error').textContent = t('Channel editing is unavailable.'); return; }
  const term = $('category-search').value.trim(), categoryId = $('category-results').value;
  if (source.platform !== 'youtube' && term && !categoryId && term.toLowerCase() !== (source.category || '').toLowerCase()) {
    $('edit-error').textContent = t('Choose a category'); return;
  }
  $('edit-save').disabled = true; $('edit-error').textContent = '';
  try {
    await request('/api/channel', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({source:source.key,title:$('edit-title').value,categoryId})});
    $('edit-dialog').close();
  } catch (error) { $('edit-error').textContent = error.message; }
  finally { $('edit-save').disabled = false; }
});
$('cancel-reply').addEventListener('click', () => { replySeq = 0; $('reply').hidden = true; });
$('channel').addEventListener('change', () => { replySeq = 0; $('reply').hidden = true; $('picker').hidden = true; updateEditButton(); });
$('send-form').addEventListener('submit', async event => {
  event.preventDefault(); const input = $('message'), text = input.value.trim(); if (!text || !sources.length) return;
  input.disabled = true; $('send').disabled = true;
  try { await request('/api/send', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({source:$('channel').value,text,seq:replySeq})}); input.value = ''; replySeq = 0; $('reply').hidden = true; }
  catch (error) { notify(error.message); }
  finally { input.disabled = false; $('send').disabled = false; input.focus(); if (browserMode) updateCharacterCount(); }
});
function drawEmotes() {
  const query = $('emote-search').value.toLowerCase(); $('emotes').replaceChildren();
  for (const item of catalog.filter(x => x.name.toLowerCase().includes(query)).slice(0, 200)) {
    const button = node('button', undefined); button.type = 'button'; button.title = item.name;
    const image = node('img'); image.src = item.url; image.alt = item.name; image.loading = 'lazy'; button.append(image, document.createTextNode(item.name));
    button.addEventListener('click', () => { const field = $('message'); field.value += (field.value && !field.value.endsWith(' ') ? ' ' : '') + item.name + ' '; field.focus(); field.dispatchEvent(new Event('input')); });
    $('emotes').append(button);
  }
}
$('show-emotes').addEventListener('click', async () => {
  $('picker').hidden = !$('picker').hidden; if ($('picker').hidden) return;
  try { const data = await request('/api/emotes?source=' + encodeURIComponent($('channel').value)); catalog = data.emotes || []; drawEmotes(); }
  catch (error) { notify(error.message); }
});
$('emote-search').addEventListener('input', drawEmotes);
$('close-picker').addEventListener('click', () => { $('picker').hidden = true; });
$('mod-cancel').addEventListener('click', () => $('mod-dialog').close());
document.querySelectorAll('[data-mod]').forEach(button => button.addEventListener('click', async () => {
  const dialog = $('mod-dialog'), action = button.dataset.mod, source = dialog.dataset.source, seq = Number(dialog.dataset.seq);
  const name = $('mod-target').textContent; dialog.close();
  if (!await confirmAction(t('Confirm action for ') + name + ': ' + button.textContent + '?')) return;
  try { await request('/api/moderate', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({source,seq,action,duration:600})}); }
  catch (error) { notify(error.message); }
}));
$('disconnect').addEventListener('click', async () => { try { await request('/api/logout', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'}); } catch (_) {} pairView(t('Disconnected.')); });

function platformName(platform) {
  return ({youtube:'YouTube', twitch:'Twitch', kick:'Kick'})[platform] || '';
}
const post = (path, body) => request(path, {method:'POST', body:JSON.stringify(body)});
const cards = new Map(), hiddenCards = new Set();
let relatedSignature = '';

function panelCard(panel, key) {
  const container = node('article', undefined, 'engagement ' + panel.kind);
  const header = node('div', undefined, 'engagement-heading');
  const heading = node('strong');
  header.append(heading); container.append(header);
  if (panel.kind === 'poll' || panel.kind === 'prediction') {
    const hide = node('button', t(panel.kind === 'poll' ? 'Hide poll' : 'Hide predict'), 'hide-engagement');
    hide.type = 'button';
    hide.addEventListener('click', () => {
      hiddenCards.add(key);
      container.remove();
      $('engagements').hidden = !$('engagements').childElementCount;
    });
    header.append(hide);
  }
  const text = node('div', undefined, 'body');
  const progress = node('div', undefined, 'engagement-progress');
  const actions = node('div', undefined, 'engagement-actions');
  container.append(text, progress, actions);
  return {container, heading, text, progress, actions};
}

function panelActions(card, panel, source) {
  const controls = {state:panel.state, choices:panel.choices, ended:panel.ended};
  const signature = JSON.stringify(controls);
  if (card.controls === signature) return;
  card.controls = signature;
  card.actions.replaceChildren();
  if (panel.ended || !['prediction', 'poll'].includes(panel.kind)) return;
  if (panel.state !== 'open' || !panel.choices?.length) {
    if (panel.kind === 'prediction' && source.platform === 'twitch') {
      const open = node('button', t('Load prediction choices'));
      open.addEventListener('click', async () => {
        try {
          const data = await post('/api/open-prediction', {source:panel.source});
          if (!data.ok) notify(t('Action unavailable.'));
        } catch (error) { notify(error.message); }
      });
      card.actions.append(open);
    }
    return;
  }
  const form = node('form'), select = node('select');
  select.setAttribute('aria-label', t(panel.kind === 'poll' ? 'Vote' : 'Predict'));
  for (const choice of panel.choices) {
    const option = node('option', choice.label); option.value = choice.id; select.append(option);
  }
  form.append(select);
  const prediction = panel.kind === 'prediction';
  const points = node('input');
  if (prediction) {
    Object.assign(points, {type:'number', min:'1', max:'250000', step:'1', required:true, placeholder:t('Channel Points')});
    points.setAttribute('aria-label', t('Channel Points')); form.append(points);
  }
  const submit = node('button', t(prediction ? 'Predict' : 'Vote'));
  form.append(submit);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || submit.disabled) return;
    const choice = panel.choices.find(item => item.id === select.value);
    if (!choice) return;
    const amount = Number(points.value);
    submit.disabled = true;
    try {
      if (prediction && !await confirmAction(`${t('Predict')}: ${choice.label} · ${amount} ${t('Channel Points')}?`)) return;
      const result = await post(prediction ? '/api/predict' : '/api/vote',
        {source:panel.source, question:panel.text.trim().replace(/\s+/g,' '), choice:choice.id, label:choice.label, points:amount});
      const status = result.status;
      if (status === 'confirmed' || status === 'already_voted') {
        card.actions.replaceChildren(node('span', t(status === 'confirmed' ? 'Vote confirmed.' : 'Already voted.')));
      } else if (['uncertain','needs_confirmation'].includes(status)) notify(t('Check the website chat to confirm the result.'));
      else notify(t('Action unavailable.'));
    } catch (error) { notify(error.message); }
    finally { submit.disabled = false; }
  });
  card.actions.append(form);
}

function drawEngagements(panels) {
  const root = $('engagements'), current = new Set();
  for (const panel of panels) {
    const source = sources.find(s => s.key === panel.source);
    if (!source) continue;
    const key = JSON.stringify([panel.source, panel.kind, panel.id || panel.text]);
    current.add(key);
    if (hiddenCards.has(key)) continue;
    const card = cards.get(key) || panelCard(panel, key);
    if (!cards.has(key)) { cards.set(key, card); root.append(card.container); }
    const title = {pin:'Pinned message', poll:panel.ended ? 'Poll result' : 'Poll',
      prediction:'Prediction', hype:panel.golden ? 'Golden Kappa Train' : 'Hype Train'}[panel.kind];
    const heading = t(title) + (sources.length > 1 ? ' · ' + source.name : '');
    if (card.heading.textContent !== heading) card.heading.textContent = heading;
    const signature = JSON.stringify([panel.name,panel.text,panel.body]);
    if (card.signature !== signature) {
      card.signature = signature;
      card.text.replaceChildren();
      if (panel.name) card.text.append(node('strong', panel.name + ': '));
      if (panel.body) content(card.text, panel.body, 0);
      else card.text.append(document.createTextNode(panel.text));
    }
    const progress = panel.options || '';
    if (card.progress.textContent !== progress) card.progress.textContent = progress;
    panelActions(card, panel, source);
  }
  for (const [key, card] of cards) if (!current.has(key)) { card.container.remove(); cards.delete(key); }
  for (const key of hiddenCards) if (!current.has(key)) hiddenCards.delete(key);
  root.hidden = !root.childElementCount;
}

function drawRelated(data) {
  const matches = data.matches || [], links = data.linked || [];
  const signature = JSON.stringify([data.anchor, matches, links, sources.map(s => [s.creator,s.name]), data.searching]);
  if (signature === relatedSignature) return;
  relatedSignature = signature;
  const rows = $('related-rows');
  rows.replaceChildren();
  const row = (name, url, action, key) => {
    const item = node('div', undefined, 'related-row');
    if (url) {
      const link = node('a', name); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      item.append(link);
    } else item.append(node('span', name));
    if (action) {
      const button = node('button', t(action));
      button.addEventListener('click', async () => {
        button.disabled = true;
        try { await post('/api/link', {key, add:action === 'Link'}); }
        catch (error) { notify(error.message); button.disabled = false; }
      });
      item.append(button);
    }
    rows.append(item);
  };
  for (const key of links) {
    const source = sources.find(s => s.creator === key);
    const colon = key.indexOf(':');
    row(platformName(key.slice(0, colon)) + ' · ' + (source?.name || key.slice(colon + 1)),
      source?.url, key === data.anchor ? '' : 'Unlink', key);
  }
  for (const match of matches) row(platformName(match.platform) + ' · ' + match.name, match.url, 'Link', match.key);
  $('related-note').textContent = t(data.searching ? 'Looking for similar live channels…' :
    matches.length ? 'Confirm that a match belongs to this creator before linking it.' : 'No matching live channels found.');
  $('related-search').disabled = !!data.searching;
  $('live-channels').textContent = t('Live channels') + (matches.length ? ' · ' + matches.length : '');
}

let titleSignature = '', appearanceSignature = '';
function updateBrowserChat(data) {
  browserReplay = data.replay === true;
  $('live-channels').hidden = browserReplay;
  const view = data.appearance || {}, signature = JSON.stringify(view);
  if (signature !== appearanceSignature) {
    appearanceSignature = signature;
    const root = document.documentElement, style = root.style;
    const number = (key, fallback, min, max) => Math.max(min, Math.min(max, Number(view[key]) || fallback));
    style.setProperty('--message-size', number('message_font_size',12,7,48) * 4/3 + 'px');
    style.setProperty('--name-size', number('username_font_size',12,7,48) * 4/3 + 'px');
    style.setProperty('--time-size', number('timestamp_font_size',12,7,48) * 4/3 + 'px');
    style.setProperty('--badge-size', number('badge_size',18,10,64) + 'px');
    style.setProperty('--emote-size', number('emote_size',36,10,96) + 'px');
    root.classList.toggle('no-timestamps', view.show_timestamps === false);
    root.classList.toggle('plain-rows', view.alternate_rows === false);
    root.classList.toggle('compact-rows', view.compact_spacing === true);
  }
  const titles = JSON.stringify(sources.map(s => [s.key,s.name,s.avatar,s.headerText,s.title]));
  if (titles !== titleSignature) {
    titleSignature = titles;
    const summary = $('stream-titles');
    summary.replaceChildren();
    for (const source of sources) {
      const row = node('div', undefined, 'stream-title');
      const text = source.headerText || source.title || source.name;
      row.title = source.name + (text !== source.name ? ' — ' + text : '');
      row.append(channelIcon(source), node('span', text));
      summary.append(row);
    }
  }
  drawEngagements(data.panels || []);
  if (!browserReplay) drawRelated(data);
}

function closeChatMenu() {
  $('chat-menu').hidden = true;
  $('chat-menu-button').setAttribute('aria-expanded', 'false');
}

function updateCharacterCount() {
  const source = sources.find(s => s.key === $('channel').value);
  const value = $('message').value;
  const cap = source?.platform === 'youtube' ? 200 : 500;
  const count = $('character-count');
  count.hidden = !source || !value;
  count.textContent = Array.from(value).length + '/' + cap;
}

function setupCompletion() {
  const field = $('message'), list = $('completion-suggestions'), channel = $('channel');
  let completion, debounce;
  field.setAttribute('role', 'combobox');
  field.setAttribute('aria-autocomplete', 'list');
  field.setAttribute('aria-controls', list.id);
  function hide() {
    clearTimeout(debounce);
    completion = null;
    list.hidden = true;
    field.setAttribute('aria-expanded', 'false');
    field.removeAttribute('aria-activedescendant');
  }
  function render() {
    const {matches, index} = completion;
    list.replaceChildren();
    const first = Math.max(0, index - 7);
    for (let i = first; i < Math.min(matches.length, first + 8); ++i) {
      const choice = matches[i];
      const item = node('div');
      item.id = 'completion-' + i;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(i === index));
      if (choice.url && choice.url.startsWith('https://')) {
        const icon = node('img'); icon.src = choice.url; icon.alt = ''; item.append(icon);
      }
      item.append(node('span', choice.name));
      item.addEventListener('pointerdown', event => event.preventDefault());
      item.addEventListener('click', () => apply(i));
      list.append(item);
    }
    list.hidden = !matches.length;
    field.setAttribute('aria-expanded', String(!list.hidden));
    if (!list.hidden) field.setAttribute('aria-activedescendant', 'completion-' + index);
  }
  function apply(index) {
    if (!completion?.matches[index]) return;
    const {head, tail, matches} = completion;
    const prefix = head + matches[index].name;
    field.value = prefix + (/^\s/.test(tail) ? '' : ' ') + tail;
    field.setSelectionRange(prefix.length + 1, prefix.length + 1);
    Object.assign(completion, {index, applied:true, value:field.value, caret:field.selectionStart});
    updateCharacterCount();
    render();
  }
  function token() {
    const source = channel.value, value = field.value, caret = field.selectionStart;
    if (document.activeElement !== field || field.selectionEnd !== caret || !source) return null;
    const left = value.slice(0, caret), prefix = left.match(/\S+$/)?.[0];
    if (!prefix || prefix.length > 100 || (prefix.startsWith('/') && left.trim() !== prefix)) return null;
    const boundary = value.slice(caret).search(/\s/);
    return {source, value, caret, prefix, head:left.slice(0, -prefix.length),
      tail:boundary < 0 ? '' : value.slice(caret + boundary), index:0, applied:false, matches:[]};
  }
  function current(ctx) {
    return ctx && document.activeElement === field && ctx.source === channel.value &&
      ctx.value === field.value && ctx.caret === field.selectionStart && ctx.caret === field.selectionEnd;
  }
  async function load(ctx, direction = 0) {
    completion = ctx;
    try {
      const data = await request('/api/completion?source=' + encodeURIComponent(ctx.source) + '&prefix=' + encodeURIComponent(ctx.prefix));
      if (completion !== ctx || !current(ctx)) return;
      ctx.matches = Array.isArray(data.suggestions) ? data.suggestions : (data.matches || []).map(name => ({name}));
      if (direction && ctx.matches.length) apply(direction > 0 ? 0 : ctx.matches.length - 1);
      else render();
    } catch (_) { if (completion === ctx) hide(); }
  }
  function suggest() {
    hide();
    const ctx = token();
    if (ctx) debounce = setTimeout(() => { if (current(ctx)) load(ctx); }, 130);
  }
  hide();
  field.addEventListener('input', event => { updateCharacterCount(); if (!event.isComposing) suggest(); });
  field.addEventListener('compositionend', suggest);
  field.addEventListener('focus', suggest);
  field.addEventListener('blur', hide);
  field.addEventListener('click', () => { if (!current(completion)) suggest(); });
  field.addEventListener('keyup', event => {
    if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key) && !current(completion)) suggest();
  });
  channel.addEventListener('change', () => { hide(); updateCharacterCount(); });
  field.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); hide(); return; }
    if (event.key === 'Enter') { hide(); return; }
    if (['ArrowUp','ArrowDown'].includes(event.key) && current(completion) && completion.matches.length && !list.hidden) {
      event.preventDefault();
      const count = completion.matches.length;
      completion.index = (completion.index + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
      completion.navigated = true;
      render(); return;
    }
    if (event.key !== 'Tab') return;
    const direction = event.shiftKey ? -1 : 1;
    if (current(completion)) {
      const count = completion.matches.length;
      if (!count) return;
      event.preventDefault();
      apply(completion.applied ? (completion.index + direction + count) % count :
        direction > 0 || completion.navigated ? completion.index : count - 1);
      return;
    }
    const ctx = token();
    if (ctx) { event.preventDefault(); hide(); load(ctx, direction); }
  });
}

if (browserMode) {
  $('phone-brand').hidden = true;
  $('disconnect').hidden = true;
  $('stream-titles').hidden = false;
  $('chat-actions').hidden = false;
  $('chat-menu').prepend($('edit-channel'));
  $('chat-menu-button').addEventListener('click', () => {
    const open = $('chat-menu').hidden;
    $('chat-menu').hidden = !open;
    $('chat-menu-button').setAttribute('aria-expanded', String(open));
  });
  $('stream-titles').addEventListener('contextmenu', event => {
    event.preventDefault();
    $('chat-menu').hidden = false;
    $('chat-menu-button').setAttribute('aria-expanded', 'true');
  });
  document.addEventListener('pointerdown', event => {
    if (!$('chat-actions').contains(event.target)) closeChatMenu();
    if (!$('message-menu').contains(event.target)) $('message-menu').hidden = true;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeChatMenu(); $('message-menu').hidden = true; }
  });
  $('edit-channel').addEventListener('click', closeChatMenu);
  $('latest').addEventListener('click', () => { $('messages').scrollTop = $('messages').scrollHeight; });
  $('messages').addEventListener('scroll', () => { $('latest').hidden = nearLatest(); });
  $('related-title').dataset.i18n = 'Live channels'; $('related-search').dataset.i18n = 'Search again';
  $('live-channels').addEventListener('click', () => { closeChatMenu(); $('related-dialog').showModal(); });
  $('related-close').addEventListener('click', () => $('related-dialog').close());
  $('related-search').addEventListener('click', async () => {
    $('related-search').disabled = true;
    $('related-note').textContent = t('Looking for similar live channels…');
    try {
      const data = await post('/api/discover', {});
      if (!data.searching) {
        $('related-search').disabled = false;
        relatedSignature = '';
      }
    } catch (error) {
      $('related-note').textContent = error.message;
      $('related-search').disabled = false;
    }
  });
  $('website-chat').addEventListener('click', () => { closeChatMenu(); browserPort.postMessage({type:'website-chat'}); });
  setupCompletion();
  $('recent-activity').dataset.i18n = 'Recent activity';
  $('activity-title').dataset.i18n = 'Recent activity';
  $('activity-close').addEventListener('click', () => $('activity-dialog').close());
  $('recent-activity').addEventListener('click', async () => {
    $('related-dialog').close();
    const rows = $('activity-rows');
    rows.replaceChildren();
    $('activity-dialog').showModal();
    try {
      const data = await request('/api/activity');
      for (const entry of data.activity || []) {
        const row = node(entry.gift ? 'details' : 'div', undefined, 'activity-entry');
        row.append(node(entry.gift ? 'summary' : 'strong', entry.text),
          node('div', [platformName(entry.platform),entry.channel,entry.time].filter(Boolean).join(' · '), 'muted'));
        if (entry.gift) {
          const recipients = node('ul');
          for (const name of entry.recipients?.length ? entry.recipients : [t('Recipient details unavailable')])
            recipients.append(node('li', name));
          row.append(recipients);
        }
        rows.append(row);
      }
      if (!rows.childElementCount) rows.append(node('p', t('No activity received yet.'), 'detail-note'));
    } catch (error) { rows.append(node('p', error.message, 'detail-note error')); }
  });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('chat').hidden) { clearTimeout(timer); poll(); } });
const params = new URLSearchParams(location.hash.slice(1)); const code = params.get('pair');
if (!browserMode) history.replaceState(null, '', location.pathname);
request('/api/config').then(data => {
  language = data.language || 'en';
  alertIcons = data.alertIcons || {};
  roleIcons = data.roleIcons || {};
}).catch(() => {}).finally(() => {
  translate();
  if (browserMode) { $('chat').hidden = false; poll(); }
  else if (code && /^[0-9]{6}$/.test(code)) { $('code').value = code; pair(code); }
  else request('/api/state?after=0').then(() => { $('pairing').hidden = true; $('chat').hidden = false; poll(); }).catch(() => pairView());
});
