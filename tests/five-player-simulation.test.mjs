import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../worker/worker.js";

const names = ["Sim-Host", "Sim-2", "Sim-3", "Sim-4", "Sim-5"];

async function createFivePlayerRoom() {
  const values = new Map();
  const alarms = [];
  const ctx = {
    storage: {
      get: async key => values.get(key),
      put: async (key, value) => values.set(key, structuredClone(value)),
      setAlarm: async at => alarms.push(at),
      getAlarm: async () => alarms.at(-1) ?? null,
      deleteAll: async () => values.clear()
    },
    blockConcurrencyWhile: fn => fn()
  };
  const room = new GameRoom(ctx, {});
  const send = (path, body, token) => room.fetch(new Request("https://room" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }));
  const created = await (await send("/create", { code: "SIM555", name: names[0] })).json();
  assert.equal(created.ok, true);
  const players = [{ id: created.playerId, name: names[0], token: created.hostToken, role: "host" }];
  for (const name of names.slice(1)) {
    const joined = await (await send("/join", { name })).json();
    assert.equal(joined.ok, true);
    players.push({ id: joined.playerId, name, token: joined.playerToken, role: "player" });
  }
  const act = async (player, action) => {
    const response = await send("/action", action, player.token);
    const payload = await response.json();
    assert.equal(response.status, 200, `${action.type}: ${payload.error || response.status}`);
    assert.equal(payload.ok, true, action.type);
    return payload;
  };
  return { room, players, act, values, alarms };
}

async function start(room, players, act, mode, settings = {}) {
  await act(players[0], {
    type: "start",
    mode,
    settings: { rounds: 2, timeLimit: 60, ...settings }
  });
  const state = await room.load();
  assert.equal(state.mode, mode);
  assert.equal(state.players.length, 5);
  assert.equal(state.phase, mode === "quiz" && settings.categoryVote ? "vote" : "playing");
  return state;
}

function answerIndexFor(roomState, player, correct) {
  const order = player.answerOrderRound === roomState.round && Array.isArray(player.answerOrder)
    ? player.answerOrder
    : roomState.question.a.map((_, index) => index);
  return order.indexOf(correct);
}

test("five simulated players complete two full rounds in every authoritative game mode", async t => {
  for (const mode of ["quiz", "blind_map", "drawing", "anagram", "bomb"]) {
    await t.test(mode, async () => {
      const { room, players, act, values } = await createFivePlayerRoom();
      let state = await start(room, players, act, mode);

      for (let round = 1; round <= 2; round++) {
        state = await room.load();
        assert.equal(state.round, round);
        assert.equal(state.phase, "playing");

        if (mode === "quiz") {
          for (let i = 0; i < players.length; i++) {
            state = await room.load();
            const p = state.players.find(x => x.id === players[i].id);
            const correct = i % 2 === 0 ? state.question.correct : (state.question.correct + 1) % state.question.a.length;
            await act(players[i], { type: "answer", answerIndex: answerIndexFor(state, p, correct) });
          }
          state = await room.load();
          assert.equal(state.phase, "reveal");
          assert.equal(state.lastResult.results.length, 5);
        } else if (mode === "blind_map") {
          const [lat, lng] = state.mapTarget.coords;
          for (let i = 0; i < players.length; i++) {
            await act(players[i], {
              type: "map-guess",
              lat: i === 4 ? Math.max(-89, Math.min(89, lat + 0.2)) : lat,
              lng: i === 4 ? Math.max(-179, Math.min(179, lng + 0.2)) : lng
            });
          }
          state = await room.load();
          assert.equal(state.phase, "reveal");
          assert.equal(state.guesses.length, 5);
          assert.equal(new Set(state.guesses.map(g => g.playerId)).size, 5);
        } else if (mode === "drawing") {
          const drawer = players.find(p => p.id === state.drawerId);
          await act(drawer, { type: "stroke", points: [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.9 }], width: 4 });
          const guessers = players.filter(p => p.id !== state.drawerId);
          const answer = state.answer;
          await act(guessers[0], { type: "drawing-guess", text: "zcela špatný tip" });
          await act(guessers[1], { type: "drawing-guess", text: answer });
          state = await room.load();
          assert.equal(state.phase, "reveal");
          assert.equal(state.winnerId, guessers[1].id);
          assert.ok(state.players.find(p => p.id === drawer.id).score >= 50);
        } else if (mode === "anagram") {
          const answer = state.answer;
          await act(players[1], { type: "anagram-guess", text: "špatná odpověď" });
          await act(players[3], { type: "anagram-guess", text: answer });
          state = await room.load();
          assert.equal(state.phase, "reveal");
          assert.equal(state.winnerId, players[3].id);
        } else if (mode === "bomb") {
          const initialHolder = state.holderId;
          for (let pass = 0; pass < 4; pass++) {
            state = await room.load();
            const holder = players.find(p => p.id === state.holderId);
            const index = state.question.correct;
            const result = await act(holder, { type: "answer", answerIndex: index });
            assert.equal(result.result.correct, true);
            state = await room.load();
            assert.notEqual(state.holderId, holder.id);
          }
          state = await room.load();
          const holder = players.find(p => p.id === state.holderId);
          const wrong = (state.question.correct + 1) % state.question.a.length;
          const wrongResult = await act(holder, { type: "answer", answerIndex: wrong });
          assert.equal(wrongResult.result.correct, false);
          assert.equal(wrongResult.result.holderId, holder.id);
          state = await room.load();
          state.detonateAt = Date.now() - 1;
          await values.set("room", state);
          await act(holder, { type: "explode" });
          state = await room.load();
          assert.ok(["exploded", "end"].includes(state.phase));
          if (round === 1) assert.equal(state.phase, "exploded");
          if (round === 2) assert.equal(state.status, "finished");
          if (round === 1) {
            await act(players[0], { type: "next" });
          }
          assert.notEqual(initialHolder, undefined);
        }

        if (round === 1 && mode !== "bomb") {
          await act(players[0], { type: "next" });
        }
      }

      // Every non-bomb mode ends its final round in reveal; the host must
      // explicitly advance once more to close the match.
      if (mode !== "bomb") {
        state = await room.load();
        assert.equal(state.phase, "reveal");
        await act(players[0], { type: "next" });
      }

      state = await room.load();
      assert.equal(state.status, "finished", `${mode} did not finish`);
      assert.equal(state.phase, "end");
      if (mode === "quiz") assert.equal(state.roundHistory.length, 10);
      if (mode === "blind_map") assert.equal(state.roundHistory.length, 10);
      if (mode === "drawing" || mode === "anagram") assert.ok(state.roundHistory.length > 0);
    });
  }
});

test("five-player quiz exercises category voting, earned abilities, risk, pause/resume and early termination", async () => {
  const { room, players, act } = await createFivePlayerRoom();
  let state = await start(room, players, act, "quiz", {
    rounds: 4,
    categoryVote: true,
    riskPoints: true,
    categories: []
  });

  // Three complete correct rounds earn each player's special-ability charge.
  for (let round = 1; round <= 3; round++) {
    assert.equal(state.phase, "vote");
    for (const player of players) {
      await act(player, { type: "vote-category", category: state.voteOptions[0] });
    }
    await act(players[0], { type: "resolve-vote" });
    state = await room.load();
    for (const player of players) {
      state = await room.load();
      const p = state.players.find(x => x.id === player.id);
      await act(player, { type: "answer", answerIndex: answerIndexFor(state, p, state.question.correct) });
    }
    state = await room.load();
    assert.equal(state.phase, "reveal");
    if (round < 3) {
      await act(players[0], { type: "next" });
      state = await room.load();
    }
  }

  state = await room.load();
  assert.ok(state.players.every(p => p.powerReady && p.powerCharge >= 3));
  await act(players[0], { type: "next" });
  state = await room.load();
  assert.equal(state.phase, "vote");
  for (const player of players) {
    await act(player, { type: "vote-category", category: state.voteOptions[0] });
  }
  await act(players[0], { type: "resolve-vote" });
  state = await room.load();

  const richPlayer = state.players.find(p => p.id === players[0].id);
  assert.ok(richPlayer.score > 0);
  await act(players[0], { type: "set-risk", stake: Math.min(100, richPlayer.score) });
  await act(players[1], { type: "activate-second-chance" });
  await act(players[2], { type: "activate-power" });
  await act(players[3], { type: "activate-shield" });
  await act(players[0], { type: "pause" });
  state = await room.load();
  assert.equal(state.phase, "paused");
  await act(players[0], { type: "resume" });
  state = await room.load();
  assert.equal(state.phase, "playing");

  // Second-chance player submits a wrong answer, then retries correctly.
  const secondChanceState = await room.load();
  const secondChancePlayer = secondChanceState.players.find(p => p.id === players[1].id);
  const wrong = (secondChanceState.question.correct + 1) % secondChanceState.question.a.length;
  const wrongIndex = answerIndexFor(secondChanceState, secondChancePlayer, wrong);
  const retry = await act(players[1], { type: "answer", answerIndex: wrongIndex });
  assert.equal(retry.result.secondChance, true);
  state = await room.load();
  const refreshed = state.players.find(p => p.id === players[1].id);
  await act(players[1], { type: "answer", answerIndex: answerIndexFor(state, refreshed, state.question.correct) });

  for (const player of [players[0], players[2], players[3], players[4]]) {
    state = await room.load();
    const p = state.players.find(x => x.id === player.id);
    const chosen = player.id === players[0].id
      ? (state.question.correct + 1) % state.question.a.length
      : state.question.correct;
    await act(player, { type: "answer", answerIndex: answerIndexFor(state, p, chosen) });
  }
  state = await room.load();
  assert.equal(state.phase, "reveal");
  assert.equal(state.lastResult.results.length, 5);
  assert.ok(state.players.find(p => p.id === players[2].id).powerPlays >= 1);

  await act(players[0], { type: "end" });
  state = await room.load();
  assert.equal(state.status, "finished");
  assert.equal(state.endedEarly, true);
});

test("five-player room rejects unauthorized controls and duplicate submissions under concurrent load", async () => {
  const { room, players, act } = await createFivePlayerRoom();
  await start(room, players, act, "quiz");
  const denied = await room.fetch(new Request("https://room/action", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${players[1].token}` },
    body: JSON.stringify({ type: "pause" })
  }));
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, "HOST_ONLY");

  const state = await room.load();
  const p = state.players.find(x => x.id === players[1].id);
  const index = answerIndexFor(state, p, state.question.correct);
  const rawResults = await Promise.all([1, 2].map(() => room.fetch(new Request("https://room/action", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${players[1].token}` },
    body: JSON.stringify({ type: "answer", answerIndex: index })
  }))));
  const payloads = await Promise.all(rawResults.map(async response => ({ status: response.status, body: await response.json() })));
  assert.equal(payloads.filter(x => x.status === 200).length, 1);
  assert.equal(payloads.filter(x => x.status === 409 && x.body.error === "ALREADY_ANSWERED").length, 1);
  assert.equal((await room.load()).answers[players[1].id] !== undefined, true);
});

test("five-player quiz final duel restricts answers to the two finalists", async () => {
  const { room, players, act } = await createFivePlayerRoom();
  let state = await start(room, players, act, "quiz", {
    rounds: 2,
    finalRounds: 1,
    duelFinal: true
  });

  for (const player of players) {
    state = await room.load();
    const p = state.players.find(x => x.id === player.id);
    await act(player, { type: "answer", answerIndex: answerIndexFor(state, p, state.question.correct) });
  }
  state = await room.load();
  assert.equal(state.phase, "reveal");
  await act(players[0], { type: "next" });

  state = await room.load();
  assert.equal(state.round, 2);
  assert.equal(state.duelPlayerIds.length, 2);
  const finalists = new Set(state.duelPlayerIds);
  for (const player of players.filter(p => !finalists.has(p.id))) {
    const response = await room.fetch(new Request("https://room/action", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${player.token}` },
      body: JSON.stringify({ type: "answer", answerIndex: 0 })
    }));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "FINAL_DUEL_SPECTATOR");
  }

  for (const player of players.filter(p => finalists.has(p.id))) {
    state = await room.load();
    const p = state.players.find(x => x.id === player.id);
    await act(player, { type: "answer", answerIndex: answerIndexFor(state, p, state.question.correct) });
  }
  state = await room.load();
  assert.equal(state.phase, "reveal");
  assert.equal(state.lastResult.results.length, 2);
  await act(players[0], { type: "next" });
  state = await room.load();
  assert.equal(state.status, "finished");
});
