import { generateMap } from '../shared/map/generate.js';
import {
  MAX_PER_TEAM,
  canPlace,
  clampTeamCount,
  findWinners,
  gameShouldEnd,
  scoreTerritories,
  teamHasRoom,
} from '../shared/rules.js';
import { botDelayMs, pickBotMove } from '../shared/bots.js';
import { applyTrapReset } from '../shared/trap.js';
import { crackSameShadeNeighbors, sameShadeConflicts } from '../shared/crack.js';
import { mulberry32 } from '../shared/rng.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createRoomHub() {
  const rooms = new Map();
  const sockets = new Map();

  function makeCode() {
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return rooms.has(code) ? makeCode() : code;
  }

  function send(socket, payload) {
    if (socket.readyState === 1) socket.send(JSON.stringify(payload));
  }

  function publicPlayer(player) {
    return {
      id: player.id,
      name: player.name,
      teamId: player.teamId,
      host: player.host,
      bot: player.bot,
      difficulty: player.difficulty || null,
    };
  }

  function lobbyState(room, player) {
    return {
      type: 'lobby',
      roomCode: room.code,
      teamCount: room.teamCount,
      colorCount: room.colorCount,
      mapType: room.mapType,
      started: room.started,
      players: room.players.map(publicPlayer),
      you: publicPlayer(player),
    };
  }

  function gameState(room, player) {
    return {
      type: 'game',
      roomCode: room.code,
      teamCount: room.teamCount,
      colorCount: room.colorCount,
      mapType: room.mapType,
      map: room.map,
      owners: room.owners,
      scores: scoreTerritories(room.owners, room.teamCount),
      over: room.over,
      winners: room.winners,
      players: room.players.map(publicPlayer),
      you: publicPlayer(player),
    };
  }

  function broadcastLobby(room) {
    for (const player of room.players) {
      if (player.socket) send(player.socket, lobbyState(room, player));
    }
  }

  function broadcastGame(room) {
    for (const player of room.players) {
      if (player.socket) send(player.socket, gameState(room, player));
    }
  }

  function broadcast(room, payload) {
    for (const player of room.players) {
      if (player.socket) send(player.socket, payload);
    }
  }

  function teamSize(room, teamId) {
    return room.players.filter((player) => player.teamId === teamId).length;
  }

  function firstOpenTeam(room) {
    for (let teamId = 0; teamId < room.teamCount; teamId++) {
      if (teamHasRoom(teamSize(room, teamId))) return teamId;
    }
    return -1;
  }

  function stopBots(room) {
    for (const timer of room.botTimers) clearTimeout(timer);
    room.botTimers = [];
  }

  function finishIfNeeded(room) {
    const teamIds = Array.from({ length: room.teamCount }, (_, i) => i);
    if (!gameShouldEnd({ owners: room.owners, neighbors: room.map.neighbors, teamIds, colorCount: room.colorCount })) {
      return false;
    }
    room.over = true;
    room.winners = findWinners(scoreTerritories(room.owners, room.teamCount));
    stopBots(room);
    return true;
  }

  function applyColor(room, player, territoryId, shade) {
    if (!room.started || room.over) return { error: 'Game is not running.' };
    if (!player) return { error: 'Join a room first.' };
    if (
      !canPlace({
        territoryId,
        teamId: player.teamId,
        shade,
        owners: room.owners,
        neighbors: room.map.neighbors,
        colorCount: room.colorCount,
      })
    ) {
      const conflicts = sameShadeConflicts({
        territoryId,
        teamId: player.teamId,
        shade,
        owners: room.owners,
        neighbors: room.map.neighbors,
      });
      if (!conflicts.length) return { error: 'That color cannot go there.' };
      const crack = crackSameShadeNeighbors({
        owners: room.owners,
        territoryId,
        teamId: player.teamId,
        shade,
        neighbors: room.map.neighbors,
      });
      broadcast(room, {
        type: 'tile_crack',
        teamId: crack.teamId,
        shade: crack.shade,
        territoryId: crack.territoryId,
        cleared: crack.cleared,
      });
      finishIfNeeded(room);
      broadcastGame(room);
      return { ok: true, cracked: true };
    }
    room.owners[territoryId] = { teamId: player.teamId, shade };
    const shatter = applyTrapReset({
      owners: room.owners,
      neighbors: room.map.neighbors,
      teamId: player.teamId,
      colorCount: room.colorCount,
    });
    if (shatter) {
      broadcast(room, {
        type: 'team_shatter',
        teamId: shatter.teamId,
        trappedId: shatter.trappedId,
        cleared: shatter.cleared,
      });
    }
    finishIfNeeded(room);
    broadcastGame(room);
    return { ok: true };
  }

  function scheduleBot(room, bot) {
    if (!room.started || room.over) return;
    const delay = botDelayMs(bot.difficulty, room.rng);
    const timer = setTimeout(() => {
      room.botTimers = room.botTimers.filter((item) => item !== timer);
      if (!room.started || room.over) return;
      const move = pickBotMove({
        owners: room.owners,
        neighbors: room.map.neighbors,
        teamId: bot.teamId,
        colorCount: room.colorCount,
        rng: room.rng,
      });
      if (move) applyColor(room, bot, move.territoryId, move.shade);
      else finishIfNeeded(room) && broadcastGame(room);
      scheduleBot(room, bot);
    }, delay);
    room.botTimers.push(timer);
  }

  function startRoom(room) {
    const seed = (Math.random() * 0xffffffff) >>> 0;
    room.map = generateMap({ seed, mapType: room.mapType });
    room.owners = Array.from({ length: room.map.territories.length }, () => null);
    room.started = true;
    room.over = false;
    room.winners = [];
    room.rng = mulberry32(seed ^ 0x9e3779b9);
    stopBots(room);
    broadcastGame(room);
    for (const player of room.players) {
      if (player.bot) scheduleBot(room, player);
    }
    if (finishIfNeeded(room)) broadcastGame(room);
  }

  function leave(socket) {
    const meta = sockets.get(socket);
    sockets.delete(socket);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    room.players = room.players.filter((player) => player.id !== meta.playerId);
    const humans = room.players.filter((player) => !player.bot);
    if (!humans.length) {
      stopBots(room);
      rooms.delete(room.code);
      return;
    }
    if (!humans.some((player) => player.host)) humans[0].host = true;
    if (room.started) broadcastGame(room);
    else broadcastLobby(room);
  }

  function attach(socket) {
    sockets.set(socket, null);
  }

  function handle(socket, raw) {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      send(socket, { type: 'error', error: 'Bad message.' });
      return;
    }
    const type = message?.type;
    if (type === 'create') {
      leave(socket);
      const name = cleanName(message.name);
      const teamCount = clampTeamCount(message.teamCount ?? 4);
      const colorCount = message.colorCount === 5 ? 5 : 4;
      const mapType = message.mapType === 'world' ? 'world' : 'random';
      const room = {
        code: makeCode(),
        teamCount,
        colorCount,
        mapType,
        started: false,
        over: false,
        winners: [],
        players: [],
        map: null,
        owners: [],
        botTimers: [],
        rng: mulberry32(Date.now() >>> 0),
      };
      const player = {
        id: makeId(),
        name,
        teamId: 0,
        host: true,
        bot: false,
        socket,
      };
      room.players.push(player);
      rooms.set(room.code, room);
      sockets.set(socket, { roomCode: room.code, playerId: player.id });
      send(socket, lobbyState(room, player));
      return;
    }

    if (type === 'join') {
      leave(socket);
      const room = rooms.get(String(message.roomCode || '').toUpperCase());
      if (!room) {
        send(socket, { type: 'error', error: 'Room not found.' });
        return;
      }
      if (room.started) {
        send(socket, { type: 'error', error: 'That game already started.' });
        return;
      }
      const teamId = firstOpenTeam(room);
      if (teamId < 0) {
        send(socket, { type: 'error', error: 'That room is full.' });
        return;
      }
      const player = {
        id: makeId(),
        name: cleanName(message.name),
        teamId,
        host: false,
        bot: false,
        socket,
      };
      room.players.push(player);
      sockets.set(socket, { roomCode: room.code, playerId: player.id });
      broadcastLobby(room);
      return;
    }

    const meta = sockets.get(socket);
    const room = meta ? rooms.get(meta.roomCode) : null;
    const player = room ? room.players.find((item) => item.id === meta.playerId) : null;
    if (!room || !player) {
      send(socket, { type: 'error', error: 'Join a room first.' });
      return;
    }

    if (type === 'pickTeam') {
      if (room.started) return;
      const teamId = Number(message.teamId);
      if (!Number.isInteger(teamId) || teamId < 0 || teamId >= room.teamCount) {
        send(socket, { type: 'error', error: 'Pick a team from the list.' });
        return;
      }
      if (player.teamId !== teamId && !teamHasRoom(teamSize(room, teamId))) {
        send(socket, { type: 'error', error: 'That team is full.' });
        return;
      }
      player.teamId = teamId;
      broadcastLobby(room);
      return;
    }

    if (type === 'setTeams' || type === 'setColors' || type === 'setMap') {
      if (!player.host || room.started) return;
      if (type === 'setTeams') {
        room.teamCount = clampTeamCount(message.teamCount);
        for (const member of room.players) {
          if (member.teamId >= room.teamCount) member.teamId = room.teamCount - 1;
        }
      }
      if (type === 'setColors') room.colorCount = message.colorCount === 5 ? 5 : 4;
      if (type === 'setMap') room.mapType = message.mapType === 'world' ? 'world' : 'random';
      broadcastLobby(room);
      return;
    }

    if (type === 'addBot') {
      if (!player.host || room.started) return;
      const teamId = Number(message.teamId);
      const difficulty = ['slow', 'medium', 'fast'].includes(message.difficulty) ? message.difficulty : 'medium';
      if (!Number.isInteger(teamId) || teamId < 0 || teamId >= room.teamCount) {
        send(socket, { type: 'error', error: 'Pick a team for the bot.' });
        return;
      }
      if (!teamHasRoom(teamSize(room, teamId))) {
        send(socket, { type: 'error', error: 'That team is full.' });
        return;
      }
      const botNumber = room.players.filter((member) => member.bot).length + 1;
      room.players.push({
        id: makeId(),
        name: `Bot ${botNumber}`,
        teamId,
        host: false,
        bot: true,
        difficulty,
        socket: null,
      });
      broadcastLobby(room);
      return;
    }

    if (type === 'removeBot') {
      if (!player.host || room.started) return;
      const index = room.players.findIndex((member) => member.id === message.playerId && member.bot);
      if (index >= 0) room.players.splice(index, 1);
      broadcastLobby(room);
      return;
    }

    if (type === 'start') {
      if (!player.host || room.started) return;
      startRoom(room);
      return;
    }

    if (type === 'color') {
      const result = applyColor(room, player, Number(message.territoryId), Number(message.shade));
      if (result.error) send(socket, { type: 'error', error: result.error });
      return;
    }

    if (type === 'playAgain' || type === 'backLobby') {
      if (!room.over) return;
      stopBots(room);
      room.started = false;
      room.over = false;
      room.map = null;
      room.owners = [];
      room.winners = [];
      if (type === 'playAgain' && player.host) {
        startRoom(room);
      } else {
        broadcastLobby(room);
      }
      return;
    }

    if (type === 'leave') {
      leave(socket);
      send(socket, { type: 'left' });
    }
  }

  function closeAll() {
    for (const room of rooms.values()) stopBots(room);
    rooms.clear();
    sockets.clear();
  }

  return { attach, handle, leave, closeAll, rooms };
}

function cleanName(name) {
  const text = String(name || 'Player').trim().slice(0, 18);
  return text || 'Player';
}

function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

export { MAX_PER_TEAM };
