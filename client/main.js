import { TEAM_FAMILIES, shadesForTeam } from '../shared/palettes.js';
import { canPlace, scoreTerritories } from '../shared/rules.js';
import {
  CHARGE_TIMEOUT_MS,
  applyChargeClick,
  clearCharge,
  createCharge,
} from '../shared/charge.js';
import { createMapView } from './mapView.js';
import { isMuted, playCrack, playReject, playTick, playUnlock, setMuted } from './audio.js';

const app = document.getElementById('app');
const state = {
  socket: null,
  name: localStorage.getItem('fourcolor-name') || 'Player',
  lobby: null,
  game: null,
  confirmedGame: null,
  pendingMoves: [],
  shade: 0,
  error: '',
  mapView: null,
  charge: createCharge(),
  chargeTimer: null,
  notice: '',
};

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

function connect() {
  if (state.socket && state.socket.readyState <= 1) return;
  const socket = new WebSocket(wsUrl());
  state.socket = socket;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'error') {
      state.error = message.error;
      if (state.game && state.confirmedGame) {
        state.pendingMoves = [];
        state.game = cloneGame(state.confirmedGame);
        updateGame();
      } else {
        render();
      }
      return;
    }
    if (message.type === 'lobby') {
      state.lobby = message;
      state.game = null;
      state.confirmedGame = null;
      state.pendingMoves = [];
      state.error = '';
      render();
      return;
    }
    if (message.type === 'team_shatter') {
      handleShatter(message);
      return;
    }
    if (message.type === 'tile_crack') {
      handleCrack(message);
      return;
    }
    if (message.type === 'game') {
      const first = !state.game;
      state.confirmedGame = cloneGame(message);
      state.game = reconcileGame(message);
      state.lobby = null;
      state.error = '';
      if (state.shade >= message.colorCount) state.shade = 0;
      if (state.charge.territoryId != null && state.game.owners[state.charge.territoryId]) {
        resetCharge();
      }
      if (first || !document.getElementById('map')) render();
      else updateGame();
      return;
    }
    if (message.type === 'left') {
      state.lobby = null;
      state.game = null;
      state.confirmedGame = null;
      state.pendingMoves = [];
      render();
    }
  });
  socket.addEventListener('close', () => {
    state.error = 'Disconnected. Refresh to reconnect.';
    render();
  });
}

function send(payload) {
  connect();
  const socket = state.socket;
  const go = () => socket.send(JSON.stringify(payload));
  if (socket.readyState === 1) go();
  else socket.addEventListener('open', go, { once: true });
}

function saveName() {
  localStorage.setItem('fourcolor-name', state.name);
}

function cloneGame(game) {
  return {
    ...game,
    owners: game.owners.map((owner) => (owner ? { ...owner } : null)),
    scores: [...game.scores],
  };
}

function reconcileGame(serverGame) {
  const game = cloneGame(serverGame);
  const stillPending = [];
  for (const move of state.pendingMoves) {
    const owner = game.owners[move.territoryId];
    if (owner && owner.teamId === move.teamId && owner.shade === move.shade) continue;
    if (
      canPlace({
        territoryId: move.territoryId,
        teamId: move.teamId,
        shade: move.shade,
        owners: game.owners,
        neighbors: game.map.neighbors,
        colorCount: game.colorCount,
      })
    ) {
      game.owners[move.territoryId] = { teamId: move.teamId, shade: move.shade };
      stillPending.push(move);
    }
  }
  state.pendingMoves = stillPending;
  game.scores = scoreTerritories(game.owners, game.teamCount);
  return game;
}

function render() {
  if (state.game) renderGame();
  else if (state.lobby) renderLobby();
  else renderHome();
}

function renderHome() {
  app.innerHTML = `
    <div class="page">
      <h1>4 Color Theorem</h1>
      <p class="subtitle">In 1852 Francis Guthrie colored England's counties and asked why four crayons always seemed enough. The question waited.</p>
      <div class="panel">
        <div class="row">
          <label>Name <input id="name" maxlength="18" value="${escapeHtml(state.name)}" /></label>
        </div>
        <div class="row">
          <button class="primary" id="create">Create room</button>
        </div>
        <div class="row">
          <label>Room code <input id="code" maxlength="5" /></label>
          <button id="join">Join room</button>
        </div>
        <p class="error">${escapeHtml(state.error)}</p>
        <p class="hint">Kempe's 1879 proof lasted eleven years, until Heawood found the hole and kept five colors as a consolation prize. Appel and Haken finished the job in 1976 with a computer, which annoyed anyone who wanted a proof they could read on a train. Martin Gardner later printed a map that needed five colors. It was April 1.</p>
      </div>
    </div>
  `;
  bindName();
  document.getElementById('create').onclick = () => {
    saveName();
    send({ type: 'create', name: state.name, teamCount: 4, colorCount: 4, mapType: 'random' });
  };
  document.getElementById('join').onclick = () => {
    saveName();
    send({ type: 'join', name: state.name, roomCode: document.getElementById('code').value.trim() });
  };
}

function renderLobby() {
  const lobby = state.lobby;
  const teams = Array.from({ length: lobby.teamCount }, (_, teamId) => teamId);
  app.innerHTML = `
    <div class="page">
      <h1>Lobby ${escapeHtml(lobby.roomCode)}</h1>
      <p class="subtitle">Share the room code. Click a team to join it, then start. ${lobby.colorCount === 5 ? "Five colors is Heawood's backup plan, now a game mode." : 'Four is the theorem. Five is just showing off.'}</p>
      <div class="panel">
        <div class="row">
          <label>Name <input id="name" maxlength="18" value="${escapeHtml(state.name)}" /></label>
          <label>Teams
            <select id="team-count" ${lobby.you.host ? '' : 'disabled'}>
              ${[2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${n === lobby.teamCount ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </label>
          <label>Colors
            <select id="color-count" ${lobby.you.host ? '' : 'disabled'}>
              <option value="4" ${lobby.colorCount === 4 ? 'selected' : ''}>4-Color</option>
              <option value="5" ${lobby.colorCount === 5 ? 'selected' : ''}>5-Color</option>
            </select>
          </label>
          <label>Map
            <select id="map-type" ${lobby.you.host ? '' : 'disabled'}>
              <option value="random" ${lobby.mapType === 'random' ? 'selected' : ''}>Random</option>
              <option value="world" ${lobby.mapType === 'world' ? 'selected' : ''}>Real World</option>
            </select>
          </label>
        </div>
        <div class="teams">
          ${teams.map((teamId) => teamCard(lobby, teamId)).join('')}
        </div>
        <div class="row">
          ${lobby.you.host ? '<button class="primary" id="start">Start game</button>' : '<p>Waiting for the host to start.</p>'}
          <button id="leave">Leave</button>
        </div>
        <p class="error">${escapeHtml(state.error)}</p>
      </div>
    </div>
  `;
  bindName();
  if (lobby.you.host) {
    document.getElementById('team-count').onchange = (event) => send({ type: 'setTeams', teamCount: Number(event.target.value) });
    document.getElementById('color-count').onchange = (event) => send({ type: 'setColors', colorCount: Number(event.target.value) });
    document.getElementById('map-type').onchange = (event) => send({ type: 'setMap', mapType: event.target.value });
    document.getElementById('start').onclick = () => send({ type: 'start' });
    document.querySelectorAll('[data-add-bot]').forEach((button) => {
      button.onclick = (event) => {
        event.stopPropagation();
        const teamId = Number(button.dataset.addBot);
        const difficulty = document.querySelector(`[data-diff="${teamId}"]`).value;
        send({ type: 'addBot', teamId, difficulty });
      };
    });
    document.querySelectorAll('[data-remove-bot]').forEach((button) => {
      button.onclick = (event) => {
        event.stopPropagation();
        send({ type: 'removeBot', playerId: button.dataset.removeBot });
      };
    });
    document.querySelectorAll('[data-diff]').forEach((select) => {
      select.onclick = (event) => event.stopPropagation();
      select.onmousedown = (event) => event.stopPropagation();
    });
  }
  document.querySelectorAll('[data-pick-team]').forEach((card) => {
    card.onclick = () => send({ type: 'pickTeam', teamId: Number(card.dataset.pickTeam) });
  });
  document.getElementById('leave').onclick = () => send({ type: 'leave' });
}

function teamCard(lobby, teamId) {
  const family = TEAM_FAMILIES[teamId];
  const members = lobby.players.filter((player) => player.teamId === teamId);
  const mine = lobby.you.teamId === teamId;
  const swatches = shadesForTeam(teamId, lobby.colorCount);
  const tint = swatches[0].fill;
  const strong = swatches[1].fill;
  return `
    <div class="team-card ${mine ? 'mine' : ''}" data-pick-team="${teamId}" style="border-color:${family.ink}; background:${mine ? strong : tint}">
      <div class="team-card-head">
        <h3>${family.name}${mine ? ' · you' : ''}</h3>
        <div class="team-swatches">${swatches.map((shade) => `<span style="background:${shade.fill}"></span>`).join('')}</div>
      </div>
      <div class="team-members">
        ${members.map((player) => `
          <div class="player-line">
            <span>${escapeHtml(player.name)}${player.host ? ' (host)' : ''}${player.bot ? ` · ${player.difficulty}` : ''}</span>
            ${lobby.you.host && player.bot ? `<button class="remove-bot" data-remove-bot="${player.id}" title="Remove bot">×</button>` : ''}
          </div>
        `).join('') || '<div class="player-line"><span>Empty</span></div>'}
      </div>
      ${lobby.you.host ? `
        <div class="team-bot-controls">
          <select data-diff="${teamId}">
            <option value="slow">Slow</option>
            <option value="medium" selected>Medium</option>
            <option value="fast">Fast</option>
          </select>
          <button data-add-bot="${teamId}">Add bot</button>
        </div>
      ` : '<div class="team-bot-controls"></div>'}
    </div>
  `;
}

function updateGame() {
  const game = state.game;
  if (!game || !state.mapView) {
    renderGame();
    return;
  }
  state.mapView.setOwners(game.owners);
  const scores = document.querySelector('.scores');
  if (scores) {
    scores.innerHTML = game.scores
      .map((score, id) => `<span class="score-pill" style="border-color:${TEAM_FAMILIES[id].ink}">${TEAM_FAMILIES[id].name}: ${score}</span>`)
      .join('');
  }
  const error = document.querySelector('.bottombar .error');
  if (error) error.textContent = state.error;
  const existing = document.querySelector('.overlay');
  if (game.over && !existing) renderGame();
  if (!game.over && existing) renderGame();
}

function selectShade(shade) {
  if (!state.game || shade < 0 || shade >= state.game.colorCount) return;
  if (state.shade !== shade) resetCharge();
  state.shade = shade;
  document.querySelectorAll('[data-shade]').forEach((button) => {
    button.classList.toggle('selected', Number(button.dataset.shade) === shade);
  });
}

function resetCharge() {
  clearCharge(state.charge);
  if (state.chargeTimer) {
    clearTimeout(state.chargeTimer);
    state.chargeTimer = null;
  }
  state.mapView?.setCharge(null);
}

function armChargeTimer() {
  if (state.chargeTimer) clearTimeout(state.chargeTimer);
  state.chargeTimer = setTimeout(() => {
    resetCharge();
  }, CHARGE_TIMEOUT_MS);
}

function showCharge() {
  const game = state.game;
  if (!game || state.charge.territoryId == null) {
    state.mapView?.setCharge(null);
    return;
  }
  const shade = shadesForTeam(game.you?.teamId ?? 0, game.colorCount)[state.charge.shade];
  state.mapView?.setCharge({
    territoryId: state.charge.territoryId,
    shade: state.charge.shade,
    clicks: state.charge.clicks,
    needed: state.charge.shade + 1,
    color: shade.fill,
    pulsedAt: performance.now(),
  });
}

function handleCrack(message) {
  const game = state.game;
  if (!game || !state.mapView) return;
  state.pendingMoves = [];
  resetCharge();
  const shade = shadesForTeam(message.teamId, game.colorCount)[message.shade];
  const fills = { [message.territoryId]: shade?.fill || '#cccccc' };
  for (const item of message.cleared) {
    const itemShade = shadesForTeam(item.teamId, game.colorCount)[item.shade];
    fills[item.territoryId] = itemShade?.fill || '#cccccc';
  }
  playCrack();
  state.mapView.playShatter({
    cleared: [{ territoryId: message.territoryId, shade: message.shade }, ...message.cleared],
    trappedId: message.territoryId,
    fills,
  });
  state.notice = 'Same shade cracked both tiles.';
  const notice = document.querySelector('.notice');
  if (notice) notice.textContent = state.notice;
}

function handleShatter(message) {
  const game = state.game;
  if (!game || !state.mapView) return;
  state.pendingMoves = [];
  resetCharge();
  const fills = {};
  for (const item of message.cleared) {
    const shade = shadesForTeam(message.teamId, game.colorCount)[item.shade];
    fills[item.territoryId] = shade?.fill || '#cccccc';
  }
  playCrack();
  state.mapView.playShatter({
    cleared: message.cleared,
    trappedId: message.trappedId,
    fills,
  });
  const teamName = TEAM_FAMILIES[message.teamId]?.name || 'A team';
  state.notice = `${teamName} trapped a tile! All ${teamName} tiles cracked.`;
  const notice = document.querySelector('.notice');
  if (notice) notice.textContent = state.notice;
}

function tryColor(territoryId) {
  const game = state.game;
  if (!game || game.over) return;
  const teamId = game.you?.teamId ?? 0;
  const shade = state.shade;
  const claimed = Boolean(game.owners[territoryId]);
  const legal = canPlace({
    territoryId,
    teamId,
    shade,
    owners: game.owners,
    neighbors: game.map.neighbors,
    colorCount: game.colorCount,
  });
  if (!claimed && !legal) {
    const conflicts = (game.map.neighbors[territoryId] || []).filter((neighborId) => {
      const owner = game.owners[neighborId];
      return owner && owner.teamId === teamId && owner.shade === shade;
    });
    if (conflicts.length) {
      resetCharge();
      send({ type: 'color', territoryId, shade });
      return;
    }
  }
  const result = applyChargeClick(state.charge, {
    territoryId,
    shade,
    now: Date.now(),
    legal,
    claimed,
  });
  if (result.status === 'rejected' || result.status === 'cancelled') {
    playReject();
    state.mapView?.shakeTerritory(territoryId);
    if (result.status === 'cancelled') resetCharge();
    return;
  }
  if (result.status === 'progress') {
    playTick();
    armChargeTimer();
    showCharge();
    return;
  }
  resetCharge();
  playUnlock();
  game.owners[territoryId] = { teamId, shade };
  game.scores = scoreTerritories(game.owners, game.teamCount);
  state.pendingMoves.push({ territoryId, teamId, shade });
  updateGame();
  send({ type: 'color', territoryId, shade });
}

function renderGame() {
  const game = state.game;
  const myTeam = game.you?.teamId ?? 0;
  const shades = shadesForTeam(myTeam, game.colorCount);
  app.innerHTML = `
    <div class="game-shell">
      <div class="topbar">
        <div>
          <strong>Room ${escapeHtml(game.roomCode)}</strong>
          · ${game.colorCount}-Color · ${game.mapType === 'world' ? 'Real World' : 'Random'}
        </div>
        <div class="scores">
          ${game.scores.map((score, id) => `<span class="score-pill" style="border-color:${TEAM_FAMILIES[id].ink}">${TEAM_FAMILIES[id].name}: ${score}</span>`).join('')}
        </div>
        <div class="hud-controls">
          <button id="mute">${isMuted() ? 'Unmute' : 'Mute'}</button>
        </div>
      </div>
      <div class="map-wrap">
        <canvas id="map"></canvas>
        <div class="notice">${escapeHtml(state.notice)}</div>
      </div>
      <div class="bottombar">
        <div class="palette" id="palette">
          ${shades.map((shade) => `
            <button class="swatch ${state.shade === shade.index ? 'selected' : ''}" data-shade="${shade.index}" style="background:${shade.fill}">
              <span style="color:${isDarkFill(shade.fill) ? '#fff6df' : '#2b2118'}">${shade.label}</span>
            </button>
          `).join('')}
        </div>
        <div class="hint">Keys 1-${game.colorCount} pick a shade. Click a territory to color it.</div>
        <button id="leave-game">Leave</button>
        <p class="error">${escapeHtml(state.error)}</p>
      </div>
      ${game.over ? resultsHtml(game) : ''}
    </div>
  `;
  const canvas = document.getElementById('map');
  state.mapView = createMapView(canvas, { onPick: tryColor });
  state.mapView.setGame(game.map, game.owners, game.colorCount);
  document.getElementById('mute').onclick = () => {
    setMuted(!isMuted());
    document.getElementById('mute').textContent = isMuted() ? 'Unmute' : 'Mute';
  };
  document.getElementById('leave-game').onclick = () => send({ type: 'leave' });
  document.querySelectorAll('[data-shade]').forEach((button) => {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      selectShade(Number(button.dataset.shade));
    });
  });
  if (game.over) {
    const again = document.getElementById('play-again');
    const lobbyBtn = document.getElementById('back-lobby');
    if (again) again.onclick = () => send({ type: game.you?.host ? 'playAgain' : 'backLobby' });
    if (lobbyBtn) lobbyBtn.onclick = () => send({ type: 'backLobby' });
  }
}

function resultsHtml(game) {
  const names = game.winners.map((id) => TEAM_FAMILIES[id].name).join(' and ');
  const title = game.winners.length > 1 ? `Tie: ${names}` : `${names} wins`;
  const winner = TEAM_FAMILIES[game.winners[0]] || TEAM_FAMILIES[0];
  const banner = shadesForTeam(game.winners[0] ?? 0, game.colorCount)[1].fill;
  const tie = game.winners.length > 1;
  const quip = tie
    ? 'A tie. Guthrie would have asked for another county.'
    : 'Four colors, one winner, and nobody had to check a computer printout.';
  return `
    <div class="overlay">
      <div class="panel result-card" style="border-color:${winner.ink}; background:${tie ? '#fff8e8' : banner}">
        <div class="result-banner" style="background:${winner.ink}; color:#fff8e8">${title}</div>
        <h2 style="color:${winner.ink}">${title}</h2>
        <div class="result-scores">
          ${game.scores.map((score, id) => `<span class="score-pill" style="border-color:${TEAM_FAMILIES[id].ink}; background:${shadesForTeam(id, game.colorCount)[0].fill}">${TEAM_FAMILIES[id].name}: ${score}</span>`).join('')}
        </div>
        <p class="hint">${quip}</p>
        <div class="row">
          <button class="primary" id="play-again">Play Again</button>
          <button id="back-lobby">Back to Lobby</button>
        </div>
      </div>
    </div>
  `;
}

function bindName() {
  const input = document.getElementById('name');
  if (!input) return;
  input.onchange = () => {
    state.name = input.value.trim() || 'Player';
    saveName();
  };
}

function isDarkFill(hex) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 120;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

window.addEventListener('keydown', (event) => {
  if (!state.game) return;
  const n = Number(event.key);
  if (n >= 1 && n <= state.game.colorCount) {
    event.preventDefault();
    selectShade(n - 1);
  }
});

connect();
render();
