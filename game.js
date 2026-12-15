(() => {
      "use strict";
      const $ = (selector) => document.querySelector(selector);
      const boardEl = $("#board");
      const state = {
        players: [],
        order: [],
        target: 1,
        positions: [0, 99],
        claimed: new Map(),
        goldenPosition: 44,
        goldenWinner: null,
        mode: "marathon",
        startedAt: 0,
        targetStartedAt: 0,
        elapsed: 0,
        timerId: null,
        cooldown: [false, false],
        active: false,
        paused: false,
        pausedAt: 0,
        muted: false,
        gameToken: 0,
        audio: null
      };
      const modeDetails = { marathon: { label: "FULL 100 MARATHON" } };

      function makeBoard() {
        boardEl.replaceChildren();
        const count = state.order.length || 100;
        boardEl.classList.remove("alphabet-board");
        boardEl.style.setProperty("--grid-columns", "10");
        boardEl.style.setProperty("--grid-rows", "10");
        for (let i = 0; i < count; i++) {
          const tile = document.createElement("div");
          tile.className = "tile";
          tile.setAttribute("role", "gridcell");
          tile.dataset.index = String(i);
          tile.style.setProperty("--i", String(i));
          const number = document.createElement("span");
          number.className = "tile-number";
          const markers = document.createElement("span");
          markers.className = "contest-markers";
          markers.setAttribute("aria-hidden", "true");
          markers.append(document.createElement("i"), document.createElement("i"));
          tile.append(number, markers);
          boardEl.append(tile);
        }
      }

      function shuffle(values) {
        for (let i = values.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [values[i], values[j]] = [values[j], values[i]];
        }
        return values;
      }

      function renderBoard() {
        const tiles = boardEl.children;
        for (let i = 0; i < tiles.length; i++) {
          const tile = tiles[i];
          const number = state.order[i];
          const winner = state.claimed.get(i);
          const isGoldenTile = state.target === 101 && i === state.goldenPosition ||
            state.goldenWinner !== null && i === state.goldenPosition;
          tile.querySelector(".tile-number").textContent = String(number);
          tile.className = "tile";
          tile.removeAttribute("aria-label");
          tile.classList.toggle("claimed", winner !== undefined && !isGoldenTile);
          if (winner !== undefined && !isGoldenTile) tile.classList.add(`p${winner + 1}`);
          if (isGoldenTile) {
            tile.classList.add("golden-tile");
            if (state.goldenWinner !== null) tile.classList.add(`golden-p${state.goldenWinner + 1}`);
          }
          if (i === state.positions[0] && i === state.positions[1]) tile.classList.add("cursor-both");
          else if (i === state.positions[0]) tile.classList.add("cursor-p1");
          else if (i === state.positions[1]) tile.classList.add("cursor-p2");
          if (i === state.positions[0] && state.players[0]?.streak >= 3) tile.classList.add("streak-p1");
          if (i === state.positions[1] && state.players[1]?.streak >= 3) tile.classList.add("streak-p2");
          if (isGoldenTile) {
            tile.setAttribute("aria-label", state.goldenWinner === null
              ? "Golden tie-breaker 101"
              : `Golden tile 101, claimed by ${state.players[state.goldenWinner].name}`);
          } else if (winner !== undefined) {
            tile.setAttribute("aria-label", `${number}, claimed by ${state.players[winner].name}`);
          }
        }
      }

      function getTargetLabel() {
        if (state.target === 101) return "101";
        return String(state.target);
      }

      function updateColors() {
        const c1 = $("#p1-color").value;
        const c2 = $("#p2-color").value;
        document.documentElement.style.setProperty("--p1", c1);
        document.documentElement.style.setProperty("--p2", c2);
        $("#p1-hex").textContent = c1.toUpperCase();
        $("#p2-hex").textContent = c2.toUpperCase();
        document.querySelectorAll(".player-field")[0].style.setProperty("--field-color", c1);
        document.querySelectorAll(".player-field")[1].style.setProperty("--field-color", c2);
      }

      function setTheme(theme, persist = true) {
        const selectedTheme = theme === "light" ? "light" : "dark";
        const nextTheme = selectedTheme === "light" ? "dark" : "light";
        const label = `Switch to ${nextTheme} mode`;
        document.documentElement.dataset.theme = selectedTheme;
        document.querySelectorAll(".theme-toggle").forEach((button) => {
          button.setAttribute("aria-label", label);
          button.title = label;
          const icon = button.querySelector(".theme-icon");
          if (icon) icon.textContent = selectedTheme === "dark" ? "☼" : "☾";
          const text = button.querySelector(".theme-label");
          if (text) text.textContent = `${nextTheme[0].toUpperCase()}${nextTheme.slice(1)} mode`;
        });
        const themeColor = document.querySelector('meta[name="theme-color"]');
        if (themeColor) themeColor.content = selectedTheme === "light" ? "#edf1ed" : "#090b14";
        if (persist) {
          try {
            window.localStorage.setItem("hundredhunt-theme", selectedTheme);
          } catch (error) {
            console.warn("Could not save the theme preference.", error);
          }
        }
      }

      function initializeTheme() {
        setTheme(document.documentElement.dataset.theme, false);
      }

      function formatTime(seconds) {
        const whole = Math.max(0, Math.floor(seconds));
        return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
      }

      function speakTarget() {
        if (state.muted || !("speechSynthesis" in window)) return;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(`Find ${getTargetLabel()}`);
        utterance.rate = 1.12;
        utterance.pitch = 1.04;
        window.speechSynthesis.speak(utterance);
      }

      function audioTone(frequencies, duration, type = "sine", volume = .08) {
        if (state.muted) return;
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        try {
          state.audio ||= new AudioContext();
          if (state.audio.state === "suspended") state.audio.resume();
          const start = state.audio.currentTime;
          frequencies.forEach((frequency, index) => {
            const oscillator = state.audio.createOscillator();
            const gain = state.audio.createGain();
            oscillator.type = type;
            oscillator.frequency.setValueAtTime(frequency, start + index * .085);
            gain.gain.setValueAtTime(.0001, start + index * .085);
            gain.gain.exponentialRampToValueAtTime(volume, start + index * .085 + .018);
            gain.gain.exponentialRampToValueAtTime(.0001, start + index * .085 + duration);
            oscillator.connect(gain);
            gain.connect(state.audio.destination);
            oscillator.start(start + index * .085);
            oscillator.stop(start + index * .085 + duration + .02);
          });
        } catch (error) {
          console.warn("Audio playback is unavailable.", error);
        }
      }

      function announceNext() {
        state.targetStartedAt = performance.now();
        $("#target").textContent = getTargetLabel();
        $("#target-label").textContent = "Find number";
        speakTarget();
        renderBoard();
      }

      function startCountdown() {
        const token = ++state.gameToken;
        state.active = false;
        state.paused = false;
        $("#setup-overlay").classList.remove("open");
        $("#pause-overlay").classList.remove("open");
        $("#result-overlay").classList.remove("open");
        $("#confetti").replaceChildren();
        $("#countdown").classList.add("show");
        const labels = ["3", "2", "1", "GO!"];
        labels.forEach((label, index) => {
          window.setTimeout(() => {
            if (token !== state.gameToken) return;
            const el = $("#count-number");
            el.textContent = label;
            el.classList.remove("go");
            if (label === "GO!") el.classList.add("go");
            el.style.animation = "none";
            void el.offsetWidth;
            el.style.animation = "";
          }, index * 800);
        });
        window.setTimeout(() => {
          if (token !== state.gameToken) return;
          $("#countdown").classList.remove("show");
          state.active = true;
          state.paused = false;
          state.startedAt = performance.now();
          state.targetStartedAt = state.startedAt;
          state.elapsed = 0;
          $("#timer").textContent = "00:00";
          state.timerId = window.setInterval(() => {
            state.elapsed = (performance.now() - state.startedAt) / 1000;
            $("#timer").textContent = formatTime(state.elapsed);
          }, 250);
          announceNext();
        }, labels.length * 800);
      }

      function setPlayer(name, color, index) {
        return {
          name, color, score: 0, streak: 0, longest: 0, confirms: 0,
          finds: 0, reactionTotal: 0, index
        };
      }

      function resetGame() {
        window.clearInterval(state.timerId);
        state.paused = false;
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        const name1 = $("#p1-input").value.trim() || "Player 1";
        const name2 = $("#p2-input").value.trim() || "Player 2";
        const color1 = $("#p1-color").value;
        const color2 = $("#p2-color").value;
        state.players = [setPlayer(name1, color1, 0), setPlayer(name2, color2, 1)];
        state.mode = "marathon";
        boardEl.setAttribute("aria-label", "Shuffled numbers 1 to 100");
        document.querySelector(".board-wrap").setAttribute("aria-label", "Number board");
        state.order = shuffle(Array.from({ length: 100 }, (_, i) => i + 1));
        state.target = 1;
        state.claimed = new Map();
        state.goldenPosition = 44;
        state.goldenWinner = null;
        state.positions = [0, 99];
        state.cooldown = [false, false];
        state.elapsed = 0;
        state.active = false;
        updateColors();
        $("#p1-name").textContent = name1;
        $("#p2-name").textContent = name2;
        $("#p1-score").textContent = "0";
        $("#p2-score").textContent = "0";
        $("#p1-streak").classList.remove("active");
        $("#p2-streak").classList.remove("active");
        $("#mode-label").textContent = modeDetails.marathon.label;
        makeBoard();
        renderBoard();
        startCountdown();
      }

      function pauseGame() {
        if (!state.active || state.paused) return;
        state.active = false;
        state.paused = true;
        state.pausedAt = performance.now();
        window.clearInterval(state.timerId);
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        $("#pause-overlay").classList.add("open");
        $("#resume-button").focus();
      }

      function resumeGame() {
        if (!state.paused) return;
        const pausedDuration = performance.now() - state.pausedAt;
        state.startedAt += pausedDuration;
        state.targetStartedAt += pausedDuration;
        state.paused = false;
        state.active = true;
        $("#pause-overlay").classList.remove("open");
        state.timerId = window.setInterval(() => {
          state.elapsed = (performance.now() - state.startedAt) / 1000;
          $("#timer").textContent = formatTime(state.elapsed);
        }, 250);
        speakTarget();
      }

      function stopGame() {
        state.gameToken++;
        state.active = false;
        state.paused = false;
        window.clearInterval(state.timerId);
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        $("#countdown").classList.remove("show");
        $("#pause-overlay").classList.remove("open");
        $("#result-overlay").classList.remove("open");
        $("#setup-overlay").classList.add("open");
        $("#confetti").replaceChildren();
        $("#mode-label").textContent = "STOPPED";
        const intro = $(".setup-copy");
        const config = $(".setup-config");
        intro.style.animation = "none";
        config.style.animation = "none";
        void intro.offsetWidth;
        intro.style.animation = "";
        config.style.animation = "";
      }

      function announcePlayer(index) {
        const player = state.players[index];
        const score = $(`#p${index + 1}-score`);
        score.textContent = String(player.score);
        score.classList.remove("bump");
        void score.offsetWidth;
        score.classList.add("bump");
        updateStreak(index);
      }

      function syncScores() {
        state.players.forEach((player) => { player.score = 0; });
        state.claimed.forEach((owner) => { state.players[owner].score++; });
        if (state.goldenWinner !== null) state.players[state.goldenWinner].score++;
      }

      function updateStreak(index) {
        const player = state.players[index];
        const badge = $(`#p${index + 1}-streak`);
        badge.textContent = `🔥 ${player.streak} streak`;
        badge.classList.toggle("active", player.streak >= 3);
      }

      function showWrong(index) {
        const tile = boardEl.children[state.positions[index]];
        tile.classList.add("wrong");
        state.cooldown[index] = true;
        audioTone([180, 130], .13, "sawtooth", .045);
        window.setTimeout(() => {
          tile.classList.remove("wrong");
          state.cooldown[index] = false;
        }, 500);
      }

      function claim(index) {
        if (!state.active || state.cooldown[index]) return;
        const player = state.players[index];
        player.confirms++;
        const cell = state.positions[index];
        const targetValue = state.target;
        if (targetValue === 101) {
          if (cell !== state.goldenPosition) {
            showWrong(index);
            return;
          }
          state.goldenWinner = index;
          player.finds++;
          player.streak++;
          player.longest = Math.max(player.longest, player.streak);
          player.reactionTotal += (performance.now() - state.targetStartedAt) / 1000;
          state.players[1 - index].streak = 0;
          syncScores();
          if ("speechSynthesis" in window) window.speechSynthesis.cancel();
          renderBoard();
          announcePlayer(index);
          updateStreak(1 - index);
          audioTone([523, 659, 784], .3, "sine", .065);
          finish(index, true);
          return;
        }
        if (state.order[cell] !== targetValue || state.claimed.has(cell)) {
          showWrong(index);
          return;
        }

        const claimedNumber = targetValue;
        state.claimed.set(cell, index);
        syncScores();
        player.finds++;
        player.streak++;
        player.longest = Math.max(player.longest, player.streak);
        player.reactionTotal += (performance.now() - state.targetStartedAt) / 1000;
        const opponent = state.players[1 - index];
        opponent.streak = 0;

        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        state.target++;
        renderBoard();
        announcePlayer(index);
        updateStreak(1 - index);
        audioTone([523, 659, 784], .3, "sine", .065);

        if (state.mode === "marathon" && claimedNumber === 100 && state.players[0].score === 50 && state.players[1].score === 50) {
          state.target = 101;
          state.order[state.goldenPosition] = 101;
          state.positions = [state.goldenPosition, state.goldenPosition];
          $("#target").textContent = "101";
          $("#target-label").textContent = "Golden tile";
          state.targetStartedAt = performance.now();
          renderBoard();
          if (!state.muted && "speechSynthesis" in window) {
            const announcement = new SpeechSynthesisUtterance("Sudden death. Golden tile 101");
            window.speechSynthesis.speak(announcement);
          }
          return;
        }
        const remainingNumbers = 100 - state.claimed.size;
        const opponentIndex = 1 - index;
        if (player.score > state.players[opponentIndex].score + remainingNumbers) {
          finish(index);
          return;
        }
        if (state.mode === "marathon" && claimedNumber === 100) {
          finish(state.players[0].score > state.players[1].score ? 0 : 1);
          return;
        }
        announceNext();
      }

      function finish(index, wonGoldenTile = false) {
        state.active = false;
        window.clearInterval(state.timerId);
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        audioTone([523, 659, 784, 1047], .55, "triangle", .1);
        const winner = state.players[index];
        $("#result-label").textContent = wonGoldenTile ? "Golden tile tiebreak" : "Match complete";
        $("#winner-name").textContent = winner.name;
        $("#winner-name").style.setProperty("--winner-color", winner.color);
        $("#metric-head-p1").textContent = state.players[0].name;
        $("#metric-head-p2").textContent = state.players[1].name;
        $("#final-score").innerHTML = state.players.map((player) =>
          `<div style="border-color:${player.color}55"><strong style="color:${player.color}">${player.score}</strong><span>${escapeHtml(player.name)}</span></div>`
        ).join('<span class="versus">VS</span>');
        state.players.forEach((player, i) => {
          const suffix = `p${i + 1}`;
          $(`#metric-finds-${suffix}`).textContent = String(player.finds);
          $(`#metric-accuracy-${suffix}`).textContent = `${player.confirms ? Math.round(player.finds / player.confirms * 100) : 0}%`;
          $(`#metric-longest-${suffix}`).textContent = String(player.longest);
          $(`#metric-reaction-${suffix}`).textContent = `${player.finds ? (player.reactionTotal / player.finds).toFixed(2) : "0.00"} s`;
          $(`#metric-duration-${suffix}`).textContent = formatTime(state.elapsed);
          $(`#metric-finds-${suffix}`).className = i === 0 ? "metric-p1" : "metric-p2";
        });
        launchConfetti();
        window.setTimeout(() => $("#result-overlay").classList.add("open"), 380);
      }

      function escapeHtml(text) {
        return text.replace(/[&<>"']/g, (char) => ({
          "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[char]);
      }

      function launchConfetti() {
        const container = $("#confetti");
        container.replaceChildren();
        const colors = [state.players[0].color, state.players[1].color, "#c8ad83", "#8793ae", "#d9dce4"];
        for (let i = 0; i < 90; i++) {
          const piece = document.createElement("i");
          piece.style.left = `${Math.random() * 100}%`;
          piece.style.background = colors[i % colors.length];
          piece.style.setProperty("--duration", `${2.2 + Math.random() * 2.8}s`);
          piece.style.setProperty("--delay", `${Math.random() * .8}s`);
          piece.style.setProperty("--drift", `${(Math.random() - .5) * 220}px`);
          piece.style.setProperty("--spin", `${Math.random() * 900 - 450}deg`);
          container.append(piece);
        }
      }

      function move(index, rowDelta, colDelta) {
        if (!state.active || state.cooldown[index]) return;
        const columns = 10;
        const rows = 10;
        const current = state.positions[index];
        const row = Math.floor(current / columns);
        const col = current % columns;
        const nextRow = (row + rowDelta + rows) % rows;
        const nextCol = (col + colDelta + columns) % columns;
        state.positions[index] = nextRow * columns + nextCol;
        renderBoard();
      }

      const p1Keys = new Set(["w", "a", "s", "d", "f", "shift"]);
      const p2Keys = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", "enter", "/"]);
      window.addEventListener("keydown", (event) => {
        const key = event.key.toLowerCase();
        if (key === "p" && (state.active || state.paused)) {
          event.preventDefault();
          if (state.paused) resumeGame();
          else pauseGame();
          return;
        }
        const isGameKey = p1Keys.has(key) || p2Keys.has(key);
        if (state.active && isGameKey) event.preventDefault();
        if (state.paused && isGameKey && !(key === "enter" && event.target instanceof HTMLButtonElement)) {
          event.preventDefault();
        }
        if (!state.active || event.repeat) return;
        if (key === "w") move(0, -1, 0);
        else if (key === "s") move(0, 1, 0);
        else if (key === "a") move(0, 0, -1);
        else if (key === "d") move(0, 0, 1);
        else if (key === "f" || key === "shift") claim(0);
        else if (key === "arrowup") move(1, -1, 0);
        else if (key === "arrowdown") move(1, 1, 0);
        else if (key === "arrowleft") move(1, 0, -1);
        else if (key === "arrowright") move(1, 0, 1);
        else if (key === "enter" || key === "/") claim(1);
      }, { passive: false });

      $("#setup-form").addEventListener("submit", (event) => {
        event.preventDefault();
        resetGame();
      });
      $("#play-again").addEventListener("click", resetGame);
      $("#pause-button").addEventListener("click", pauseGame);
      $("#resume-button").addEventListener("click", resumeGame);
      $("#stop-button").addEventListener("click", stopGame);
      $("#paused-stop-button").addEventListener("click", stopGame);
      $("#p1-color").addEventListener("input", updateColors);
      $("#p2-color").addEventListener("input", updateColors);
      document.querySelectorAll(".theme-toggle").forEach((button) => {
        button.addEventListener("click", () => {
          setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
        });
      });
      $("#sound-toggle").addEventListener("click", () => {
        state.muted = !state.muted;
        $("#sound-toggle").textContent = state.muted ? "♪̸" : "♫";
        $("#sound-toggle").setAttribute("aria-label", state.muted ? "Enable voice and sound" : "Mute voice and sound");
        if (state.muted && "speechSynthesis" in window) window.speechSynthesis.cancel();
        else if (state.active) speakTarget();
      });

      makeBoard();
      renderBoard();
      updateColors();
      initializeTheme();
    })();
