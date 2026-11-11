/* Bomba mode: the Worker owns the timer, holder, questions and scoring. */
(function () {
  "use strict";

  let roomCode = null;
  let playerId = null;
  let isHost = false;
  let state = null;
  let stopWatch = null;

  const setStatus = (id, message) => {
    const node = el(id);
    if (node) node.textContent = message || "";
  };

  function detach() {
    if (stopWatch) stopWatch();
    stopWatch = null;
  }

  function reset() {
    detach();
    if (roomCode) window.ukazCloudflareAPI.clearRoom(roomCode);
    roomCode = null;
    playerId = null;
    isHost = false;
    state = null;
  }

  function scoreRows(players) {
    return [...players]
      .sort((a, b) => (Number(a.penalties) || 0) - (Number(b.penalties) || 0)
        || (Number(b.score) || 0) - (Number(a.score) || 0))
      .map((p, i) => '<div class="board-row"><span class="board-rank">' + (i + 1)
        + '</span><span class="board-name">' + escapeHtml(p.name)
        + '</span><span class="board-score">' + (Number(p.penalties) || 0) + ' 💥</span></div>')
      .join("");
  }

  function render(snapshot) {
    if (!snapshot || snapshot.mode !== "bomb") return;
    state = snapshot;
    const players = Array.isArray(snapshot.players) ? snapshot.players : [];
    const role = snapshot.viewer?.role;
    const holder = players.find(p => p.id === snapshot.holderId);

    if (snapshot.phase === "lobby") {
      showScreen("bomb-lobby-screen");
      el("bomb-lobby-code").textContent = roomCode || snapshot.roomCode || "------";
      el("bomb-lobby-players").innerHTML = scoreRows(players);
      el("bomb-start-btn").style.display = role === "host" ? "inline-flex" : "none";
      el("bomb-start-btn").disabled = players.filter(p => p.connected !== false && !p.kickedAt).length < 2;
      setStatus("bomb-lobby-status", players.length < 2
        ? "Pro spuštění potřebujete alespoň dva hráče."
        : "Čeká se na moderátora…");
      return;
    }

    if (snapshot.phase === "end") {
      showScreen("bomb-end-screen");
      el("bomb-final-scores").innerHTML = scoreRows(players);
      return;
    }

    showScreen("bomb-game-screen");
    el("bomb-round-label").textContent = "Kolo " + (snapshot.round || 1)
      + " / " + (snapshot.settings?.rounds || 8);
    el("bomb-game-scores").innerHTML = scoreRows(players);
    el("bomb-holder-label").textContent = holder
      ? "BOMBA JE U HRÁČE: " + holder.name
      : "BOMBA NEMÁ DRŽITELE";
    el("bomb-question").textContent = snapshot.question?.question || "Čeká se na otázku…";

    const answers = el("bomb-answers");
    answers.innerHTML = "";
    const exploded = snapshot.phase === "exploded";

    if (exploded) {
      el("bomb-reveal").textContent = "💥 BOMBA VYBUCHLA! "
        + (holder ? "U hráče " + holder.name + ". " : "")
        + (snapshot.revealedAnswer ? "Správná odpověď: " + snapshot.revealedAnswer : "");
      setStatus("bomb-status", snapshot.lastMessage || "Konec kola.");
    } else {
      el("bomb-reveal").textContent = "";
      const isHolder = snapshot.holderId === snapshot.viewer?.id;
      setStatus("bomb-status", snapshot.lastMessage
        || (isHolder ? "BOMBA JE U TEBE — odpověz co nejrychleji!"
          : "Čekej, až bomba dorazí k tobě."));
      (snapshot.question?.answers || []).forEach((answer, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "shape-btn opt-" + index;
        button.textContent = answer;
        button.disabled = !isHolder;
        button.addEventListener("click", () => submitAnswer(index));
        answers.appendChild(button);
      });
    }
    el("bomb-next-btn").style.display = exploded && role === "host" ? "inline-flex" : "none";
  }

  function attach() {
    detach();
    stopWatch = window.ukazCloudflareAPI.room.watch((snapshot, error) => {
      if (error) {
        setStatus("bomb-lobby-status", "Spojení se serverem bylo přerušeno.");
        setStatus("bomb-status", "Spojení se serverem bylo přerušeno.");
        return;
      }
      if (snapshot) render(snapshot);
    }, { interval: 850, code: roomCode });
  }

  async function createRoom() {
    const name = el("bomb-name-input").value.trim();
    if (!name) return setStatus("bomb-setup-error", "Zadej prosím své jméno.");
    const button = el("bomb-create-btn");
    button.disabled = true;
    try {
      const created = await window.ukazCloudflareAPI.createRoom(name);
      roomCode = created.roomCode;
      playerId = created.playerId;
      isHost = true;
      await window.ukazCloudflareAPI.room.action("profile", { name, avatar: selectedAvatar });
      attach();
    } catch (error) {
      setStatus("bomb-setup-error", error.message || "Místnost se nepodařilo vytvořit.");
    } finally {
      button.disabled = false;
    }
  }

  async function joinRoom() {
    const code = el("bomb-join-code").value.trim().toUpperCase();
    const name = el("bomb-join-name").value.trim();
    if (!/^[A-Z0-9]{6}$/.test(code)) return setStatus("bomb-join-error", "Zadej platný šestimístný kód.");
    if (!name) return setStatus("bomb-join-error", "Zadej prosím své jméno.");
    const button = el("bomb-join-btn");
    button.disabled = true;
    try {
      const preview = await window.ukazCloudflareAPI.room.preview(code);
      if (preview.status !== "waiting" || preview.phase !== "lobby") {
        throw new Error("Tato místnost už není otevřená.");
      }
      const joined = await window.ukazCloudflareAPI.joinRoom(code, name);
      roomCode = joined.roomCode;
      playerId = joined.playerId;
      isHost = false;
      await window.ukazCloudflareAPI.room.action("profile", { name, avatar: selectedAvatar });
      attach();
    } catch (error) {
      setStatus("bomb-join-error", error.message || "Do místnosti se nepodařilo připojit.");
    } finally {
      button.disabled = false;
    }
  }

  async function submitAnswer(index) {
    if (!state || state.phase !== "playing" || state.holderId !== state.viewer?.id) return;
    const buttons = [...el("bomb-answers").querySelectorAll("button")];
    buttons.forEach(button => button.disabled = true);
    try {
      await window.ukazCloudflareAPI.room.answer(index);
    } catch (error) {
      buttons.forEach(button => button.disabled = false);
      setStatus("bomb-status", error.message || "Odpověď se nepodařilo odeslat.");
    }
  }

  async function start() {
    if (!isHost || !state) return;
    try {
      await window.ukazCloudflareAPI.room.start("bomb", { rounds: 8, timeLimit: 60, categories: [] });
    } catch (error) {
      setStatus("bomb-lobby-status", error.message || "Hru se nepodařilo spustit.");
    }
  }

  async function next() {
    if (!isHost || !state || state.phase !== "exploded") return;
    try {
      await window.ukazCloudflareAPI.room.next();
    } catch (error) {
      setStatus("bomb-status", error.message || "Další kolo se nepodařilo spustit.");
    }
  }

  async function exit() {
    try {
      if (roomCode) await window.ukazCloudflareAPI.room.leave();
    } catch {}
    reset();
    showScreen("game-modes-screen");
  }

  el("gm-bomb").addEventListener("click", () => {
    setStatus("bomb-setup-error", "");
    if (myName) el("bomb-name-input").value = myName;
    showScreen("bomb-setup-screen");
  });
  el("bomb-open-join-btn").addEventListener("click", () => showScreen("bomb-join-screen"));
  el("bomb-create-btn").addEventListener("click", createRoom);
  el("bomb-join-btn").addEventListener("click", joinRoom);
  el("bomb-start-btn").addEventListener("click", start);
  el("bomb-next-btn").addEventListener("click", next);
  el("bomb-copy-code-btn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(roomCode || "");
      setStatus("bomb-lobby-status", "Kód místnosti zkopírován.");
    } catch {
      setStatus("bomb-lobby-status", "Kód místnosti: " + (roomCode || ""));
    }
  });
  el("bomb-lobby-exit-btn").addEventListener("click", exit);
  el("bomb-game-exit-btn").addEventListener("click", exit);
  el("bomb-end-home-btn").addEventListener("click", () => {
    reset();
    showScreen("game-modes-screen");
  });
})();
