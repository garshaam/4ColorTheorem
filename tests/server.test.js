import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createGameServer } from '../server/index.js';

function waitFor(socket, predicate, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for message')), timeoutMs);
    const onMessage = (raw) => {
      const message = JSON.parse(String(raw));
      if (predicate(message)) {
        clearTimeout(timer);
        socket.off('message', onMessage);
        resolve(message);
      }
    };
    socket.on('message', onMessage);
  });
}

describe('health endpoint', () => {
  let child;
  let port;

  before(async () => {
    port = 19000 + Math.floor(Math.random() * 1000);
    child = spawn(process.execPath, ['server/index.js'], {
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const started = Date.now();
    while (Date.now() - started < 25000) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`);
        if (response.status === 200) return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
    throw new Error('server did not become healthy');
  });

  after(async () => {
    if (!child || child.killed) return;
    child.kill('SIGTERM');
    const timeout = setTimeout(() => child.kill('SIGKILL'), 9000);
    await once(child, 'exit');
    clearTimeout(timeout);
  });

  it('returns HTTP 200 ok with no redirect', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/health`, { redirect: 'manual' });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'ok');
  });
});

describe('websocket multiplayer flow', () => {
  let game;
  let url;

  before(async () => {
    game = await createGameServer({ host: '127.0.0.1', port: 0 });
    url = `ws://127.0.0.1:${game.port}/ws`;
  });

  after(async () => {
    await game.close();
  });

  it('creates a room, joins, starts, and colors a territory', async () => {
    const host = new WebSocket(url);
    await once(host, 'open');
    host.send(JSON.stringify({ type: 'create', name: 'Ada', teamCount: 2, colorCount: 4, mapType: 'random' }));
    const created = await waitFor(host, (message) => message.type === 'lobby');
    assert.equal(created.roomCode.length >= 4, true);
    assert.equal(created.you.host, true);

    const guest = new WebSocket(url);
    await once(guest, 'open');
    guest.send(JSON.stringify({ type: 'join', name: 'Bea', roomCode: created.roomCode }));
    const joined = await waitFor(guest, (message) => message.type === 'lobby');
    guest.send(JSON.stringify({ type: 'pickTeam', teamId: 1 }));
    await waitFor(guest, (message) => message.type === 'lobby' && message.players.some((player) => player.teamId === 1));

    host.send(JSON.stringify({ type: 'start' }));
    const started = await waitFor(host, (message) => message.type === 'game');
    await waitFor(guest, (message) => message.type === 'game');
    assert.ok(started.map.territories.length >= 235);
    assert.equal(started.owners.every((owner) => owner === null), true);

    const open = started.map.territories[0].id;
    host.send(JSON.stringify({ type: 'color', territoryId: open, shade: 0 }));
    const updated = await waitFor(host, (message) => message.type === 'game' && message.owners[open]);
    assert.equal(updated.owners[open].teamId, 0);
    assert.equal(updated.scores[0], 1);

    host.close();
    guest.close();
    assert.equal(joined.roomCode, created.roomCode);
  });

  it('rejects a ninth team and an eleventh player on one team', async () => {
    const host = new WebSocket(url);
    await once(host, 'open');
    host.send(JSON.stringify({ type: 'create', name: 'Cap', teamCount: 9, colorCount: 4, mapType: 'random' }));
    const created = await waitFor(host, (message) => message.type === 'lobby' || message.type === 'error');
    if (created.type === 'lobby') {
      assert.ok(created.teamCount <= 8);
    }

    const roomCode = created.roomCode || (await waitFor(host, (message) => message.type === 'lobby')).roomCode;
    host.send(JSON.stringify({ type: 'setTeams', teamCount: 2 }));
    await waitFor(host, (message) => message.type === 'lobby' && message.teamCount === 2);

    const sockets = [host];
    for (let i = 0; i < 10; i++) {
      const socket = new WebSocket(url);
      sockets.push(socket);
      await once(socket, 'open');
      socket.send(JSON.stringify({ type: 'join', name: `P${i}`, roomCode }));
      const lobby = await waitFor(socket, (message) => message.type === 'lobby' || message.type === 'error');
      if (lobby.type === 'lobby') {
        socket.send(JSON.stringify({ type: 'pickTeam', teamId: 0 }));
        const picked = await waitFor(socket, (message) => message.type === 'lobby' || message.type === 'error');
        if (i < 9) assert.equal(picked.type, 'lobby');
        else assert.equal(picked.type, 'error');
      } else if (i < 9) {
        assert.equal(lobby.type, 'lobby');
      } else {
        assert.equal(lobby.type, 'error');
      }
    }
    for (const socket of sockets) socket.close();
  });
});
