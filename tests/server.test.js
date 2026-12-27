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

  it('names bots Bot 1, Bot 2 without difficulty words', async () => {
    const host = new WebSocket(url);
    await once(host, 'open');
    host.send(JSON.stringify({ type: 'create', name: 'Ada', teamCount: 2, colorCount: 4, mapType: 'random' }));
    const created = await waitFor(host, (message) => message.type === 'lobby');
    host.send(JSON.stringify({ type: 'addBot', teamId: 1, difficulty: 'slow' }));
    const one = await waitFor(host, (message) => message.type === 'lobby' && message.players.some((player) => player.bot));
    host.send(JSON.stringify({ type: 'addBot', teamId: 1, difficulty: 'fast' }));
    const two = await waitFor(host, (message) => message.type === 'lobby' && message.players.filter((player) => player.bot).length === 2);
    const names = two.players.filter((player) => player.bot).map((player) => player.name);
    assert.deepEqual(names, ['Bot 1', 'Bot 2']);
    assert.equal(names.some((name) => /slow|medium|fast/i.test(name)), false);
    assert.equal(one.players.find((player) => player.bot).name, 'Bot 1');
    host.close();
    assert.equal(created.you.host, true);
  });

  it('cracks and resets a same-shade neighbor while enemy neighbors stay legal', async () => {
    const host = new WebSocket(url);
    await once(host, 'open');
    host.send(JSON.stringify({ type: 'create', name: 'Ada', teamCount: 2, colorCount: 4, mapType: 'random' }));
    const created = await waitFor(host, (message) => message.type === 'lobby');
    const guest = new WebSocket(url);
    await once(guest, 'open');
    guest.send(JSON.stringify({ type: 'join', name: 'Bea', roomCode: created.roomCode }));
    await waitFor(guest, (message) => message.type === 'lobby');
    guest.send(JSON.stringify({ type: 'pickTeam', teamId: 1 }));
    await waitFor(guest, (message) => message.type === 'lobby' && message.you.teamId === 1);
    host.send(JSON.stringify({ type: 'start' }));
    const started = await waitFor(host, (message) => message.type === 'game');
    await waitFor(guest, (message) => message.type === 'game');

    const first = 0;
    const neighbor = started.map.neighbors[first][0];
    const colored = waitFor(host, (message) => message.type === 'game' && message.owners[first]);
    host.send(JSON.stringify({ type: 'color', territoryId: first, shade: 0 }));
    await colored;

    const crackWait = waitFor(host, (message) => message.type === 'tile_crack');
    const afterWait = waitFor(host, (message) => message.type === 'game' && message.owners[first] == null);
    host.send(JSON.stringify({ type: 'color', territoryId: neighbor, shade: 0 }));
    const cracked = await crackWait;
    const afterCrack = await afterWait;
    assert.equal(cracked.territoryId, neighbor);
    assert.equal(cracked.cleared.some((item) => item.territoryId === first), true);
    assert.equal(afterCrack.owners[neighbor], null);
    assert.equal(afterCrack.scores[0], 0);

    const enemyWait = waitFor(guest, (message) => message.type === 'game' && message.owners[first]?.teamId === 1);
    guest.send(JSON.stringify({ type: 'color', territoryId: first, shade: 0 }));
    const enemy = await enemyWait;
    const legalWait = waitFor(host, (message) => message.type === 'game' && message.owners[neighbor]?.teamId === 0);
    host.send(JSON.stringify({ type: 'color', territoryId: neighbor, shade: 0 }));
    const legal = await legalWait;
    assert.equal(enemy.owners[first].shade, 0);
    assert.equal(legal.owners[first].teamId, 1);
    assert.equal(legal.owners[neighbor].shade, 0);

    host.close();
    guest.close();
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
