import { buildPipRows, cardAssetName, displayCardRank } from './cards.js';

const app = document.querySelector('#app');
const saved = JSON.parse(localStorage.getItem('durak-session') || 'null');
let socket = null;
let state = null;
let selectedCardId = null;
let pendingCommand = null;
let reconnectTimer = null;
let chatMessages = [];
const defaultWsPort = location.port ? `:${location.port}` : (location.protocol === 'https:' ? '' : ':8080');
let serverUrl = localStorage.getItem('durak-server') || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname || 'localhost'}${defaultWsPort}`;
let noticeTimer = null;

let keepaliveTimer = null;
const KEEPALIVE_INTERVAL_MS = 5 * 60 * 1000;

const SUIT_RED = ['♥', '♦'];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function showNotice(message, kind = 'info') {
  let node = document.querySelector('.toast');
  if (!node) {
    node = document.createElement('div');
    node.className = 'toast';
    document.body.append(node);
  }
  node.textContent = message;
  node.dataset.kind = kind;
  node.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => node.classList.remove('visible'), 2800);
}

function send(payload) {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    showNotice('Нет соединения с сервером', 'error');
    return false;
  }
  socket.send(JSON.stringify(payload));
  return true;
}

function stopKeepalive() {
  if (keepaliveTimer !== null) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
}

function startKeepalive(ws) {
  stopKeepalive();

  keepaliveTimer = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) {
      stopKeepalive();
      return;
    }

    ws.send(JSON.stringify({ type: 'keepalive' }));
  }, KEEPALIVE_INTERVAL_MS);
}

function connect(command) {
  stopKeepalive();
  pendingCommand = command;
  serverUrl = document.querySelector('#server-url')?.value.trim() || serverUrl;
  localStorage.setItem('durak-server', serverUrl);
  try {
    socket?.close();
    const ws = new WebSocket(serverUrl);
    socket = ws;
  } catch (error) {
    showNotice(`Не удалось подключиться: ${error.message}`, 'error');
    return;
  }
  const ws = socket;
  ws.addEventListener('open', () => {
    if (pendingCommand) {
      send(pendingCommand);
      pendingCommand = null;
    }
    startKeepalive(ws);
  }, { once: true });
  ws.addEventListener('message', (event) => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === 'joined') {
      chatMessages = [];
      localStorage.setItem('durak-session', JSON.stringify({
        roomCode: message.roomCode,
        playerId: message.playerId,
        token: message.token,
      }));
      showNotice(`Вы в комнате ${message.roomCode}`);
    } else if (message.type === 'chat-history') {
      chatMessages = Array.isArray(message.messages) ? message.messages.slice(-100) : [];
      if (state) render();
    } else if (message.type === 'chat-message') {
      appendChatMessage(message.message);
    } else if (message.type === 'state') {
      state = message.state;
      selectedCardId = null;
      render();
    } else if (message.type === 'error') {
      showNotice(message.message, 'error');
    } else if (message.type === 'keepalive-ack') {
    // Подтверждение получения keepalive.
      console.log(`keepalive-ack: ${new Date().toISOString()}`);
    }
  });
  ws.addEventListener('close', (event) => {
    if (socket === ws) stopKeepalive();
    if (socket === ws && event.code !== 4001 && localStorage.getItem('durak-session')) {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(reconnect, 1800);
    }
  });
  ws.addEventListener('error', () => showNotice('Ошибка подключения к серверу', 'error'));
}

function reconnect() {
  const session = JSON.parse(localStorage.getItem('durak-session') || 'null');
  if (!session) return;
  const command = {
    type: 'reconnect', code: session.roomCode,
    playerId: session.playerId, token: session.token,
  };
  connect(command);
}

function cardMarkup(card, options = {}) {
  const red = SUIT_RED.includes(card.suit) ? 'red' : 'black';
  const selected = options.selected ? ' selected' : '';
  const tiny = options.tiny ? ' tiny' : '';
  const tag = options.selectable ? 'button' : 'div';
  const attrs = options.selectable ? `data-card="${escapeHtml(card.id)}" type="button"` : '';
  if (options.back) {
    return `<div class="playing-card back${tiny}" aria-label="Закрытая карта"><img class="card-art" src="/assets/cards/back.svg" alt="" draggable="false"></div>`;
  }

  const asset = cardAssetName(card.rank, card.suit);
  const pipCount = buildPipRows(card.rank, card.suit)?.flat().length;
  const label = `${displayCardRank(card.rank)} ${card.suit}${pipCount ? `, ${pipCount} символов масти` : ''}`;
  return `<${tag} class="playing-card ${red}${selected}${tiny}" ${attrs} aria-label="${escapeHtml(label)}">
    <img class="card-art" src="/assets/cards/${asset}.svg" alt="" draggable="false">
  </${tag}>`;
}

function playerBadge(player, role = '') {
  const isYou = player.id === state.you;
  const playing = role ? ` ${role}` : '';
  return `<div class="player ${isYou ? 'you' : ''}${playing}">
    <div class="avatar ${player.online ? 'online' : 'offline'}">${escapeHtml(player.name.slice(0, 1).toUpperCase())}</div>
    <div class="player-meta"><strong>${escapeHtml(player.name)}${isYou ? ' (вы)' : ''}</strong>
      <span>${player.handCount} карт${player.online ? '' : ' · не в сети'}</span></div>
    ${player.id === state.hostId ? '<span class="host-mark" title="Создатель комнаты">★</span>' : ''}
  </div>`;
}


function formatChatTime(value) {
  const date = new Date(Number(value));
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function chatMessageMarkup(message) {
  const own = message.playerId === state?.you;
  return `<article class="chat-message${own ? ' own' : ''}">
    <div class="chat-message-head">
      <strong>${escapeHtml(message.playerName)}</strong>
      <time>${escapeHtml(formatChatTime(message.sentAt))}</time>
    </div>
    <p>${escapeHtml(message.text)}</p>
  </article>`;
}

function renderChatPanel() {
  const messages = chatMessages.length
      ? chatMessages.map(chatMessageMarkup).join('')
      : '<p class="chat-empty">Сообщений пока нет. Напишите первым.</p>';

  return `<aside class="room-chat" aria-label="Чат комнаты">
    <header class="room-chat-header">
      <div><h2>Чат комнаты</h2><p>Сообщения видны всем участникам</p></div>
      <span class="chat-total">${chatMessages.length}</span>
    </header>
    <div class="chat-messages" aria-live="polite">${messages}</div>
    <form class="chat-form">
      <textarea name="message" rows="2" maxlength="500" placeholder="Написать сообщение…" aria-label="Текст сообщения" required></textarea>
      <button class="primary" type="submit">Отправить</button>
    </form>
  </aside>`;
}

function scrollChatToBottom() {
  const list = app.querySelector('.chat-messages');
  if (list) list.scrollTop = list.scrollHeight;
}

function appendChatMessage(message) {
  if (!message?.id || chatMessages.some((item) => item.id === message.id)) return;
  chatMessages.push(message);
  if (chatMessages.length > 100) chatMessages = chatMessages.slice(-100);

  const list = app.querySelector('.chat-messages');
  if (!list) return;

  const previousScrollTop = list.scrollTop;
  const wasAtBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
  list.innerHTML = chatMessages.map(chatMessageMarkup).join('');
  const count = app.querySelector('.chat-total');
  if (count) count.textContent = String(chatMessages.length);
  if (wasAtBottom) scrollChatToBottom();
  else list.scrollTop = previousScrollTop;
}

function bindChatPanel(draft = '') {
  const form = app.querySelector('.chat-form');
  const input = form?.querySelector('textarea');
  if (!form || !input) return;
  input.value = draft;

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (send({ type: 'chat', text })) {
      input.value = '';
      input.focus();
    }
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  scrollChatToBottom();
}

function leaveRoom() {
  if (!send({ type: 'leave' })) return;
  localStorage.removeItem('durak-session');
  clearTimeout(reconnectTimer);
  state = null;
  selectedCardId = null;
  socket?.close(1000, 'Player left the room');
  renderEntry();
}

function renderLobby() {
  const chatDraft = app.querySelector('.chat-form textarea')?.value ?? '';
  app.innerHTML = `<main class="lobby-screen">
    <header class="brand"><div class="brand-mark">♠</div><div><h1>Подкидной дурак</h1><p>Онлайн-стол на 2–6 игроков</p></div></header>
    <div class="lobby-content">
      <section class="lobby-card">
        <div class="room-line"><div><span class="eyebrow">КОМНАТА</span><div class="room-code">${state.roomCode}</div></div><button class="secondary copy-code" type="button">Копировать код</button></div>
        <p class="lobby-help">Отправьте код друзьям. Они подключатся из браузера.</p>
        <div class="players-heading"><h2>Игроки</h2><span>${state.players.length} / ${state.capacity}</span></div>
        <div class="lobby-players">${state.players.map((player) => playerBadge(player)).join('')}</div>
        ${state.you === state.hostId ? `<button class="primary start-game" type="button" ${state.players.length < 2 ? 'disabled' : ''}>Начать игру</button>` : '<p class="waiting">Ожидаем, пока создатель комнаты начнёт игру…</p>'}
        <button class="text-button leave-room" type="button">Выйти из комнаты</button>
      </section>
      ${renderChatPanel()}
    </div>
    <footer>Классические правила · Колода 36 карт · Козырь</footer>
  </main>`;
  bindChatPanel(chatDraft);
  app.querySelector('.copy-code')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(state.roomCode); showNotice('Код скопирован'); }
    catch { showNotice(`Код комнаты: ${state.roomCode}`); }
  });
  app.querySelector('.start-game')?.addEventListener('click', () => send({ type: 'start' }));
  app.querySelector('.leave-room')?.addEventListener('click', leaveRoom);
}

function renderEntry() {
  const session = JSON.parse(localStorage.getItem('durak-session') || 'null');
  app.innerHTML = `<main class="entry-screen">
    <section class="entry-panel">
      <div class="brand centered"><div class="brand-mark">♠</div><div><h1>Подкидной дурак</h1><p>Играйте с друзьями на телефоне или компьютере</p></div></div>
      <form id="entry-form">
        <label>Ваше имя<input id="player-name" maxlength="18" autocomplete="nickname" placeholder="Например, Макс" required /></label>
        <label>Адрес игрового сервера<input id="server-url" spellcheck="false" value="${escapeHtml(serverUrl)}" required /></label>
        <div class="form-divider"><span>Создать новую комнату</span></div>
        <label>Количество игроков<select id="capacity"><option value="2">2 игрока</option><option value="3">3 игрока</option><option value="4" selected>4 игрока</option><option value="5">5 игроков</option><option value="6">6 игроков</option></select></label>
        <button class="primary" type="submit">Создать комнату</button>
        <div class="form-divider"><span>Или присоединиться</span></div>
        <label>Код комнаты<input id="room-code" maxlength="6" autocapitalize="characters" placeholder="Например, A7K2QF" /></label>
        <button class="secondary join-room" type="button">Войти в комнату</button>
      </form>
      <p class="server-note">Один сервер обслуживает и браузерную, и Android-версию.</p>
      ${session ? '<button class="text-button reconnect-room" type="button">Вернуться в прошлую комнату</button>' : ''}
    </section>
  </main>`;

  const form = app.querySelector('#entry-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = app.querySelector('#player-name').value.trim();
    const capacity = Number(app.querySelector('#capacity').value);
    connect({ type: 'create', name, capacity });
  });
  app.querySelector('.join-room').addEventListener('click', () => {
    const name = app.querySelector('#player-name').value.trim();
    const code = app.querySelector('#room-code').value.trim().toUpperCase();
    if (!name || !code) { showNotice('Введите имя и код комнаты', 'error'); return; }
    connect({ type: 'join', name, code });
  });
  app.querySelector('.reconnect-room')?.addEventListener('click', reconnect);
}

function renderGame() {
  const chatDraft = app.querySelector('.chat-form textarea')?.value ?? '';
  const game = state.game;
  const you = state.players.find((player) => player.id === state.you);
  const isAttacker = game.attackerId === state.you;
  const isDefender = game.defenderId === state.you;
  const allDefended = game.table.length > 0 && game.table.every((pair) => pair.defense);
  const myRole = game.phase === 'finished' ? '' : isDefender ? 'Защищается' : isAttacker ? 'Атакует' : 'Подкидывает';
  const opponents = state.players.filter((player) => player.id !== state.you);
  const playerMarkup = opponents.map((player) => {
    const role = player.id === game.defenderId ? 'defender' : player.id === game.attackerId ? 'attacker' : '';
    const visibleCount = Math.min(player.handCount, 8);
    return `<div class="opponent ${role}">${playerBadge(player, role)}<div class="backs">${Array.from({ length: visibleCount }, () => cardMarkup({}, { back: true, tiny: true })).join('')}</div></div>`;
  }).join('');
  const tableMarkup = game.table.length ? game.table.map((pair) => `<div class="table-pair" data-pair-id="${escapeHtml(pair.id)}">
      ${cardMarkup(pair.attack, { tiny: false })}
      ${pair.defense ? `<div class="defense-card">${cardMarkup(pair.defense, { tiny: false })}</div>` : '<div class="empty-cover"></div>'}
    </div>`).join('') : '<div class="table-empty">Здесь появятся карты атаки и отбоя</div>';
  const handMarkup = game.hand.map((card) => cardMarkup(card, { selected: selectedCardId === card.id, selectable: true })).join('');
  const actionArea = game.phase === 'finished'
      ? `<div class="finished-banner">${game.draw ? 'Ничья!' : game.durakId === state.you ? 'Вы — дурак в этой партии' : 'Вы победили!'}</div><button class="secondary leave-room" type="button">Выйти из комнаты</button>`
      : `<div class="action-buttons">
        ${game.phase === 'attack' && isAttacker ? '<button class="primary attack-action" type="button" disabled>Атаковать выбранной картой</button>' : ''}
        ${game.phase === 'defense' && isDefender ? '<button class="danger take-action" type="button">Беру</button>' : ''}
        ${game.phase === 'defense' && !isDefender ? `<button class="primary throw-action" type="button" disabled>Подкинуть выбранную</button><button class="secondary done-action" type="button" ${allDefended ? '' : 'disabled'}>Бито</button>` : ''}
<!--        <button class="secondary leave-room" type="button">Покинуть игру</button>-->
      </div>`;

  app.innerHTML = `<main class="game-screen">
    <header class="game-header">
    <div class="mini-brand"><span>♠</span><b>Подкидной дурак</b></div>
    <button class="icon-button leave-room" type="button">[→</button><!--button>Покинуть игру</button-->
    <div class="room-chip">Комната <strong>${state.roomCode}</strong></div>
    <button class="icon-button copy-code" type="button" aria-label="Копировать код">⧉</button>
    </header>
    <div class="game-content">
    <section class="table-layout">
      <div class="opponents">${playerMarkup}</div>
      <div class="middle-area">
        <div class="table-topline"><div class="deck-info"><div class="deck-stack"><div class="back-mini"></div><div class="back-mini"></div><div class="back-mini"></div></div><div><b>${game.deckCount}</b><span>в колоде</span></div></div>
          <div class="trump-info"><span>Козырь</span><b class="${SUIT_RED.includes(game.trumpSuit) ? 'red-text' : ''}">${game.trumpSuit}</b></div>
          <div class="limit-info"><span>Лимит атаки</span><b>${game.table.length} / ${game.attackLimit}</b></div></div>
        <div class="table-felt"><div class="table-caption">${escapeHtml(game.message)}</div><div class="table-cards">${tableMarkup}</div></div>
      </div>
      <section class="my-area">
        <div class="my-player-line">${playerBadge({ ...you, handCount: game.hand.length }, myRole.toLowerCase())}<span class="turn-hint">${game.phase === 'finished' ? 'Партия завершена' : myRole}</span></div>
        ${actionArea}
        <div class="hand-label"><span>Ваши карты</span><span>${game.hand.length} карт</span></div>
        <div class="my-hand">${handMarkup || '<span class="empty-hand">Карт на руках нет</span>'}</div>
        <p class="hint">Выберите карту. Для отбоя сначала выберите свою карту, затем карту атаки на столе.</p>
      </section>
    </section>
    ${renderChatPanel()}
    </div>
  </main>`;
  bindChatPanel(chatDraft);

  app.querySelectorAll('[data-card]').forEach((button) => button.addEventListener('click', () => {
    selectedCardId = button.dataset.card;
    renderGame();
  }));
  // Tap an attack/cover pair after selecting a card to attempt a defence.
  app.querySelectorAll('.table-pair').forEach((pairNode, index) => {
    if (game.table[index].defense) return;
    pairNode.querySelector('.playing-card')?.addEventListener('click', () => {
      if (!isDefender || !selectedCardId) return;
      send({ type: 'action', action: { type: 'defend', cardId: selectedCardId, attackId: pairNode.dataset.pairId } });
    });
  });
  app.querySelector('.attack-action')?.addEventListener('click', () => {
    if (selectedCardId) send({ type: 'action', action: { type: 'attack', cardId: selectedCardId } });
  });
  app.querySelector('.throw-action')?.addEventListener('click', () => {
    if (selectedCardId) send({ type: 'action', action: { type: 'throw', cardId: selectedCardId } });
  });
  app.querySelector('.take-action')?.addEventListener('click', () => send({ type: 'action', action: { type: 'take' } }));
  app.querySelector('.done-action')?.addEventListener('click', () => send({ type: 'action', action: { type: 'done' } }));
  app.querySelector('.copy-code')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(state.roomCode); showNotice('Код скопирован'); }
    catch { showNotice(`Код комнаты: ${state.roomCode}`); }
  });
  // app.querySelector('.leave-room')?.addEventListener('click', leaveRoom);
  app.querySelectorAll('.leave-room').forEach((button) => {
    button.addEventListener('click', leaveRoom);
  });
  const attackButton = app.querySelector('.attack-action, .throw-action');
  if (attackButton) attackButton.disabled = !selectedCardId;
  const selectedIsValidThrow = selectedCardId && game.hand.some((card) => card.id === selectedCardId && game.table.some((pair) => pair.attack.rank === card.rank || pair.defense?.rank === card.rank));
  if (app.querySelector('.throw-action')) app.querySelector('.throw-action').disabled = !selectedIsValidThrow || game.table.length >= game.attackLimit;
}

function render() {
  if (!state) renderEntry();
  else if (state.stage === 'lobby') renderLobby();
  else renderGame();
}

render();
if (saved) reconnect();
