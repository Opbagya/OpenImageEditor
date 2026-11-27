import { createHash } from 'node:crypto';

/**
 * Minimal zero-dependency RFC6455 WebSocket broadcaster for live project updates.
 */
export function createWsHub() {
  const clients = new Set();

  function encodeFrame(text) {
    const payload = Buffer.from(text, 'utf8');
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x81;
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payload]);
  }

  function handleUpgrade(req, socket) {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n'
      ].join('\r\n')
    );

    clients.add(socket);

    socket.on('data', (chunk) => {
      if (chunk.length >= 2 && (chunk[0] & 0x0f) === 0x08) {
        clients.delete(socket);
        socket.end();
      } else if (chunk.length >= 2 && (chunk[0] & 0x0f) === 0x09) {
        // Pong frame
        const pong = Buffer.from([0x8a, 0x00]);
        socket.write(pong);
      }
    });

    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => clients.delete(socket));
  }

  function broadcast(event, data = {}) {
    const msg = JSON.stringify({ event, data, ts: Date.now() });
    const frame = encodeFrame(msg);
    for (const sock of clients) {
      if (!sock.destroyed) {
        try {
          sock.write(frame);
        } catch {
          clients.delete(sock);
        }
      }
    }
  }

  return {
    handleUpgrade,
    broadcast,
    clientCount: () => clients.size
  };
}
