import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE_BYTES = 1024 * 1024;

export class WebSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  constructor(socket, initialData = Buffer.alloc(0)) {
    super();
    this.socket = socket;
    this.readyState = WebSocket.OPEN;
    this.buffer = Buffer.alloc(0);
    this.fragmentOpcode = null;
    this.fragments = [];
    this.closeEmitted = false;

    socket.on('data', (chunk) => this.consume(chunk));
    socket.on('close', () => this.finishClose());
    socket.on('error', () => this.finishClose());
    if (initialData.length) this.consume(initialData);
  }

  send(value) {
    if (this.readyState !== WebSocket.OPEN) return false;
    this.writeFrame(0x1, Buffer.from(String(value), 'utf8'));
    return true;
  }

  close(code = 1000, reason = '') {
    if (this.readyState !== WebSocket.OPEN) return;
    this.readyState = WebSocket.CLOSING;
    const reasonBytes = Buffer.from(String(reason), 'utf8').subarray(0, 120);
    const payload = Buffer.alloc(2 + reasonBytes.length);
    payload.writeUInt16BE(code, 0);
    reasonBytes.copy(payload, 2);
    this.writeFrame(0x8, payload);
    this.socket.end();
  }

  writeFrame(opcode, payload) {
    if (this.socket.destroyed) return;
    const length = payload.length;
    let header;
    if (length < 126) {
      header = Buffer.from([0x80 | opcode, length]);
    } else if (length <= 0xffff) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(length), 2);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }

  consume(chunk) {
    if (this.readyState === WebSocket.CLOSED) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;

    while (this.buffer.length >= 2) {
      const first = this.buffer[0];
      const second = this.buffer[1];
      const fin = (first & 0x80) !== 0;
      const rsv = first & 0x70;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let payloadLength = second & 0x7f;
      let offset = 2;

      if (rsv !== 0 || !masked) {
        this.close(1002, 'Protocol error');
        return;
      }
      if (payloadLength === 126) {
        if (this.buffer.length < 4) return;
        payloadLength = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLength === 127) {
        if (this.buffer.length < 10) return;
        const wideLength = this.buffer.readBigUInt64BE(2);
        if (wideLength > BigInt(MAX_MESSAGE_BYTES)) {
          this.close(1009, 'Message too large');
          return;
        }
        payloadLength = Number(wideLength);
        offset = 10;
      }
      if (payloadLength > MAX_MESSAGE_BYTES) {
        this.close(1009, 'Message too large');
        return;
      }
      const frameLength = offset + 4 + payloadLength;
      if (this.buffer.length < frameLength) return;

      const mask = this.buffer.subarray(offset, offset + 4);
      const payload = Buffer.from(this.buffer.subarray(offset + 4, frameLength));
      this.buffer = this.buffer.subarray(frameLength);
      for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index % 4];

      if (opcode === 0x8) {
        if (this.readyState === WebSocket.OPEN) {
          this.readyState = WebSocket.CLOSING;
          this.writeFrame(0x8, payload);
        }
        this.socket.end();
        this.finishClose();
        return;
      }
      if (opcode === 0x9) {
        this.writeFrame(0xA, payload);
        continue;
      }
      if (opcode === 0xA) continue;

      if (opcode === 0x1 || opcode === 0x2) {
        if (this.fragmentOpcode !== null) {
          this.close(1002, 'Unexpected data frame');
          return;
        }
        if (fin) {
          if (opcode === 0x1) this.emit('message', payload.toString('utf8'));
        } else {
          this.fragmentOpcode = opcode;
          this.fragments = [payload];
        }
        continue;
      }
      if (opcode === 0x0) {
        if (this.fragmentOpcode === null) {
          this.close(1002, 'Unexpected continuation');
          return;
        }
        this.fragments.push(payload);
        if (fin) {
          const complete = Buffer.concat(this.fragments);
          const messageOpcode = this.fragmentOpcode;
          this.fragmentOpcode = null;
          this.fragments = [];
          if (messageOpcode === 0x1) this.emit('message', complete.toString('utf8'));
        }
        continue;
      }
      this.close(1002, 'Unknown opcode');
      return;
    }
  }

  finishClose() {
    if (this.closeEmitted) return;
    this.closeEmitted = true;
    this.readyState = WebSocket.CLOSED;
    this.emit('close');
  }
}

export class WebSocketServer extends EventEmitter {
  constructor({ server }) {
    super();
    server.on('upgrade', (request, socket, head) => {
      const key = request.headers['sec-websocket-key'];
      const valid = request.headers.upgrade?.toLowerCase() === 'websocket'
        && request.headers['sec-websocket-version'] === '13'
        && typeof key === 'string';
      if (!valid) {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      const accept = createHash('sha1').update(key + GUID).digest('base64');
      socket.write([
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n'));
      const peer = new WebSocket(socket, head);
      this.emit('connection', peer, request);
    });
  }
}
