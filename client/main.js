import { TEAM_FAMILIES, shadesForTeam } from '../shared/palettes.js';
import { createMapView } from './mapView.js';

const app = document.getElementById('app');
const state = {
  socket: null,
  name: localStorage.getItem('fourcolor-name') || 'Player',
  lobby: null,
  game: null,
  shade: 0,
  error: '',
  mapView: null,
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
      render();
      return;
    }
    if (message.type === 'lobby') {
      state.lobby = message;
      state.game = null;
      state.error = '';
      render();
      return;
    }
    if (message.type === 'game') {
      const first = !state.game;
      state.game = message;
      state.lobby = null;
      state.error = '';
      if (state.shade >= message.colorCount) state.shade = 0;
      if (first || !document.getElementById('map')) render();
      else updateGame();
      return;
    }
    if (message.type === 'left') {
      state.lobby = null;
      state.game = null;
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

function render() {
  if (state.game) renderGame();
  else if (state.lobby) renderLobby();
  else renderHome();
}

function renderHome() {
  app.innerHTML = `
    <div class="page">
      <h1>4 Color Theorem</h1>
      <p class="subtitle">Color the map. Don't match a neighbor from your own team.</p>
      <div class="panel">
        <div class="row">
          <label>Name <input id="name" maxlength="18" value="${escapeHtml(state.name)}" /></label>
        </div>
        <div class="row">
          <button class="primary" id="play-bots">Play vs Bots</button>
          <button id="create">Create room</button>
        </div>
        <div class="row">
          <label>Room code <input id="code" maxlength="5" /></label>
          <button id="join">Join room</button>
        </div>
        <p class="error">${escapeHtml(state.error)}</p>
        <p class="hint">Each team has its own crayons. You can always color next to another team.</p>
      </div>
    </div>
  `;
  bindName();
  document.getElementById('play-bots').onclick = () => {
    saveName();
    send({ type: 'playBots', name: state.name, colorCount: 4, mapType: 'random' });
  };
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
      <p class="subtitle">Share the room code. Pick a team, then start.</p>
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
      button.onclick = () => {
        const teamId = Number(button.dataset.addBot);
        const difficulty = document.querySelector(`[data-diff="${teamId}"]`).value;
        send({ type: 'addBot', teamId, difficulty });
      };
    });
    document.querySelectorAll('[data-remove-bot]').forEach((button) => {
      button.onclick = () => send({ type: 'removeBot', playerId: button.dataset.removeBot });
    });
  }
  document.querySelectorAll('[data-pick-team]').forEach((button) => {
    button.onclick = () => send({ type: 'pickTeam', teamId: Number(button.dataset.pickTeam) });
  });
  document.getElementById('leave').onclick = () => send({ type: 'leave' });
}

function teamCard(lobby, teamId) {
  const family = TEAM_FAMILIES[teamId];
  const members = lobby.players.filter((player) => player.teamId === teamId);
  return `
    <div class="team-card" style="border-color:${family.ink}">
      <h3>${family.name}</h3>
      ${members.map((player) => `
        <div class="player-line">
          <span>${escapeHtml(player.name)}${player.host ? ' (host)' : ''}</span>
          ${lobby.you.host && player.bot ? `<button data-remove-bot="${player.id}">Remove</button>` : ''}
        </div>
      `).join('') || '<div class="player-line"><span>Empty</span></div>'}
      <div class="row">
        <button data-pick-team="${teamId}">Join ${family.name}</button>
        ${lobby.you.host ? `
          <select data-diff="${teamId}">
            <option value="slow">Slow</option>
            <option value="medium" selected>Medium</option>
            <option value="fast">Fast</option>
          </select>
          <button data-add-bot="${teamId}">Add bot</button>
        ` : ''}
      </div>
    </div>
  `;
}

function updateGame() {
  const game = state.game;
  if (!game || !state.mapView) {
    renderGame();
    return;
  }
  state.mapView.setGame(game.map, game.owners, game.colorCount);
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
        <div class="zoom-controls">
          <button id="zoom-in">+</button>
          <button id="zoom-out">−</button>
          <button id="zoom-reset">Reset</button>
        </div>
      </div>
      <div class="map-wrap">
        <canvas id="map"></canvas>
      </div>
      <div class="bottombar">
        <div class="palette" id="palette">
          ${shades.map((shade) => `
            <button class="swatch ${state.shade === shade.index ? 'selected' : ''}" data-shade="${shade.index}" style="background:${shade.fill}">
              <span style="color:${isDarkFill(shade.fill) ? '#fff6df' : '#2b2118'}">${shade.label}</span>
            </button>
          `).join('')}
        </div>
        <div class="hint">Keys 1-${game.colorCount} pick a shade. Drag to pan. Wheel to zoom.</div>
        <button id="leave-game">Leave</button>
        <p class="error">${escapeHtml(state.error)}</p>
      </div>
      ${game.over ? resultsHtml(game) : ''}
    </div>
  `;
  const canvas = document.getElementById('map');
  state.mapView = createMapView(canvas, {
    onPick(territoryId) {
      send({ type: 'color', territoryId, shade: state.shade });
    },
  });
  state.mapView.setGame(game.map, game.owners, game.colorCount);
  document.getElementById('zoom-in').onclick = () => state.mapView.zoomIn();
  document.getElementById('zoom-out').onclick = () => state.mapView.zoomOut();
  document.getElementById('zoom-reset').onclick = () => state.mapView.reset();
  document.getElementById('leave-game').onclick = () => send({ type: 'leave' });
  document.querySelectorAll('[data-shade]').forEach((button) => {
    button.onclick = () => {
      state.shade = Number(button.dataset.shade);
      renderGame();
    };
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
  return `
    <div class="overlay">
      <div class="panel">
        <h2>${title}</h2>
        <p>${game.scores.map((score, id) => `${TEAM_FAMILIES[id].name}: ${score}`).join(' · ')}</p>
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
    state.shade = n - 1;
    renderGame();
  }
});

connect();
render();
