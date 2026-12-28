import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocket, WebSocketServer } from './websocket.js';
import { applyAction, createGame, publicState, removePlayerFromGame } from './game.js';

const PORT = Number(process.env.PORT ?? 8080);
const WEB_ROOT = resolve(fileURLToPath(new URL('../../web/', import.meta.url)));
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  if (url.pathname === '/health') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ ok: true, service: 'durak-server' }));
    return;
  }

  const pathname = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const filePath = resolve(WEB_ROOT, `.${pathname}`);
  if (filePath !== WEB_ROOT && !filePath.startsWith(`${WEB_ROOT}${sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      'content-type': CONTENT_TYPES[extname(filePath)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    response.end(content);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

const wss = new WebSocketServer({ server });
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CHAT_HISTORY_LIMIT = 100;
const CHAT_MESSAGE_MAX_LENGTH = 500;

function roomCode() {
  let code;
  do {
    code = Array.from({ length: 6 }, () => CODE_CHARS[randomBytes(1)[0] % CODE_CHARS.length]).join('');
  } while (rooms.has(code));
  return code;
}

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendError(socket, message) {
  send(socket, { type: 'error', message });
}

function broadcast(room) {
  for (const player of room.players) {
    if (player.socket?.readyState === WebSocket.OPEN) {
      send(player.socket, { type: 'state', state: publicState(room, player.id) });
    }
  }
}

function attachPlayer(socket, room, player) {
  if (player.socket && player.socket !== socket && player.socket.readyState === WebSocket.OPEN) {
    player.socket.close(4001, 'Session connected elsewhere');
  }
  player.socket = socket;
  player.online = true;
  socket.session = { roomCode: room.code, playerId: player.id };
  send(socket, {
    type: 'joined',
    roomCode: room.code,
    playerId: player.id,
    token: player.token,
  });
  send(socket, { type: 'chat-history', messages: room.chat });
  broadcast(room);
}

function handleCreate(socket, message) {
  const name = String(message.name ?? '').trim().slice(0, 18);
  const capacity = Number(message.capacity);
  if (!name) throw new Error('Введите имя');
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 6) throw new Error('Количество игроков должно быть от 2 до 6');

  const id = randomUUID();
  const player = {
    id,
    token: randomBytes(24).toString('hex'),
    name,
    hand: [],
    online: true,
    socket,
  };
  const room = {
    code: roomCode(),
    capacity,
    hostId: id,
    stage: 'lobby',
    players: [player],
    game: null,
    chat: [],
  };
  rooms.set(room.code, room);
  attachPlayer(socket, room, player);
}

function handleJoin(socket, message) {
  const name = String(message.name ?? '').trim().slice(0, 18);
  const code = String(message.code ?? '').trim().toUpperCase();
  if (!name) throw new Error('Введите имя');
  const room = rooms.get(code);
  if (!room) throw new Error('Комната не найдена');
  if (room.stage !== 'lobby') throw new Error('Игра в этой комнате уже началась');
  if (room.players.length >= room.capacity) throw new Error('В комнате нет свободных мест');

  const player = {
    id: randomUUID(),
    token: randomBytes(24).toString('hex'),
    name,
    hand: [],
    online: true,
    socket,
  };
  room.players.push(player);
  attachPlayer(socket, room, player);
}

function handleReconnect(socket, message) {
  const code = String(message.code ?? '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new Error('Комната не найдена');
  const player = room.players.find((item) => item.id === message.playerId && item.token === message.token);
  if (!player) throw new Error('Не удалось восстановить подключение');
  attachPlayer(socket, room, player);
}

function handleStart(socket) {
  const session = socket.session;
  const room = rooms.get(session?.roomCode);
  if (!room) throw new Error('Комната не найдена');
  if (session.playerId !== room.hostId) throw new Error('Начать игру может создатель комнаты');
  if (room.stage !== 'lobby') throw new Error('Игра уже началась');
  if (room.players.length < 2) throw new Error('Нужно минимум два игрока');
  room.game = createGame(room.players);
  room.stage = 'game';
  broadcast(room);
}

function handleAction(socket, message) {
  const session = socket.session;
  const room = rooms.get(session?.roomCode);
  if (!room || room.stage !== 'game' || !room.game) throw new Error('Игра не найдена');
  applyAction(room.game, room.players, session.playerId, message.action ?? {});
  broadcast(room);
}

function handleLeave(socket) {
  const session = socket.session;
  const room = rooms.get(session?.roomCode);
  const player = room?.players.find((item) => item.id === session?.playerId);

  if (!room || !player || player.socket !== socket) {
    throw new Error('Вы не состоите в комнате');
  }

  if (room.stage === 'game' && room.game) {
    removePlayerFromGame(room.game, room.players, player.id);
  } else {
    room.players = room.players.filter((item) => item.id !== player.id);
  }

  if (room.hostId === player.id) room.hostId = room.players[0]?.id ?? null;
  socket.session = null;

  if (room.players.length === 0) rooms.delete(room.code);
  else broadcast(room);

  socket.close(1000, 'Player left the room');
}

function handleKeepalive(socket) {
  const session = socket.session;
  if (!session) return;

  const room = rooms.get(session.roomCode);
  const player = room?.players.find(
      (item) => item.id === session.playerId
  );

  if (player?.socket === socket) {
    send(socket, { type: 'keepalive-ack' });
  }
}

function handleChat(socket, message) {
  const session = socket.session;
  const room = rooms.get(session?.roomCode);
  const player = room?.players.find((item) => item.id === session?.playerId);

  if (!room || !player || player.socket !== socket) {
    throw new Error('Сначала войдите в комнату');
  }

  const text = String(message.text ?? '').trim();
  if (!text) throw new Error('Сообщение не должно быть пустым');
  if (text.length > CHAT_MESSAGE_MAX_LENGTH) {
    throw new Error(`Сообщение не должно превышать ${CHAT_MESSAGE_MAX_LENGTH} символов`);
  }

  const chatMessage = {
    id: randomUUID(),
    playerId: player.id,
    playerName: player.name,
    text,
    sentAt: Date.now(),
  };

  room.chat.push(chatMessage);
  if (room.chat.length > CHAT_HISTORY_LIMIT) {
    room.chat.splice(0, room.chat.length - CHAT_HISTORY_LIMIT);
  }

  for (const roomPlayer of room.players) {
    if (roomPlayer.socket?.readyState === WebSocket.OPEN) {
      send(roomPlayer.socket, { type: 'chat-message', message: chatMessage });
    }
  }
}

wss.on('connection', (socket) => {
  socket.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
      switch (message.type) {
        case 'create': handleCreate(socket, message); break;
        case 'join': handleJoin(socket, message); break;
        case 'reconnect': handleReconnect(socket, message); break;
        case 'start': handleStart(socket); break;
        case 'action': handleAction(socket, message); break;
        case 'leave': handleLeave(socket); break;
        case 'chat': handleChat(socket, message); break;
        case 'keepalive': handleKeepalive(socket); break;
        default: throw new Error('Неизвестная команда');
      }
    } catch (error) {
      sendError(socket, error instanceof Error ? error.message : 'Ошибка сервера');
    }
  });

  socket.on('close', () => {
    const session = socket.session;
    if (!session) return;
    const room = rooms.get(session.roomCode);
    const player = room?.players.find((item) => item.id === session.playerId);
    if (!room || !player || player.socket !== socket) return;
    player.online = false;
    if (room.stage === 'lobby') {
      room.players = room.players.filter((item) => item.id !== player.id);
      if (room.players.length === 0) rooms.delete(room.code);
      else {
        if (room.hostId === player.id) room.hostId = room.players[0].id;
        broadcast(room);
      }
    } else {
      broadcast(room);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Durak server listening on http://0.0.0.0:${PORT}`);
});
