/**
 * Near misses. `temptations` finds moves that look like the motif, `explain` reads the engine's
 * refutation and says why it fails. No sentence without a check on the board: null means drop it.
 */
import type { MotifId } from "../types";
import {
  type Pos,
  attackers,
  attacks,
  balance,
  between,
  captureValue,
  colorOf,
  direction,
  exchange,
  idx,
  inCheck,
  isMate,
  kingOf,
  legalMoves,
  legalTakers,
  movesFrom,
  nameAt,
  other,
  parseFen,
  passTurn,
  play,
  sliderDirs,
  sqName,
  squaresOf,
  typeOf,
  valueAt,
} from "../motifs/board";
import {
  type RoleMap,
  backRankShape,
  discoveredShape,
  doubleCheckShape,
  forkShape,
  hangingShape,
  intermezzoShape,
  isPrize,
  pinShape,
  promotionShape,
  removeDefenderShape,
  skewerShape,
  xrayShapes,
} from "../motifs/shapes";

export interface Temptation {
  uci: string;
  roles: RoleMap;
}

const dest = (uci: string) => idx(uci.slice(2, 4));

/** A guard we could drag away from something we already attack. */
function deflectionShape(pos: Pos, uci: string): RoleMap | null {
  const me = pos.turn;
  const to = dest(uci);
  const after = play(pos, uci);
  if (valueAt(after, to) - valueAt(pos, to) < 2) return null;
  for (const d of legalTakers(after, to, other(me))) {
    for (const t of squaresOf(after, other(me))) {
      if (t === d || t === to || valueAt(after, t) < 3 || typeOf(after.b[t]) === "k") continue;
      if (!attacks(after, d, t) || !attackers(after, t, me).some((a) => a !== to)) continue;
      if (exchange(pos, t, me) > 0 || exchange(after, t, me) > 0) continue;
      const b = after.b.slice();
      b[d] = "";
      if (exchange({ ...after, b }, t, me) > 0) return { lure: [to], defender: [d], target: [t] };
    }
  }
  return null;
}

/** An offer right next to the king. */
function attractionShape(pos: Pos, uci: string): RoleMap | null {
  const me = pos.turn;
  const to = dest(uci);
  const after = play(pos, uci);
  if (valueAt(after, to) - valueAt(pos, to) < 2 || !inCheck(after)) return null;
  const k = kingOf(after, other(me));
  if (!attacks(after, k, to) || !legalTakers(after, to, other(me)).includes(k)) return null;
  // Someone of ours has to be near enough to dream of a follow-up.
  const friends = squaresOf(after, me).filter((s) => s !== to && "qrnb".includes(typeOf(after.b[s])));
  return friends.length >= 2 ? { lure: [to], target: [k], follow: [] } : null;
}

function safeExits(after: Pos, s: number, by: "w" | "b"): string[] {
  const p = passTurn(after, colorOf(after.b[s]) as "w" | "b");
  return movesFrom(p, s).filter((m) => {
    const t = dest(m);
    return exchange(play(p, m), t, by) - valueAt(p, t) <= 0;
  });
}

/** Attacked, few squares, and exactly one of them is safe. */
function nearlyTrapped(pos: Pos, uci: string): RoleMap | null {
  const me = pos.turn;
  const after = play(pos, uci);
  if (inCheck(after)) return null;
  for (const s of squaresOf(after, other(me)).sort((a, b) => valueAt(after, b) - valueAt(after, a))) {
    const v = valueAt(after, s);
    if (v < 3 || v > 9 || !attacks(after, dest(uci), s) || !isPrize(after, s, me) || exchange(pos, s, me) > 0) continue;
    const all = movesFrom(passTurn(after, other(me)), s);
    const safe = safeExits(after, s, me);
    if (safe.length === 1 && all.length >= 2) return { attacker: [dest(uci)], target: [s], exit: [dest(safe[0])] };
  }
  return null;
}

/** Where the opponent's last move captured, if it did. */
export function takenOn(setup?: { fenBefore: string; uci: string }): number | null {
  if (!setup) return null;
  const to = dest(setup.uci);
  return parseFen(setup.fenBefore).b[to] ? to : null;
}

export function temptations(motif: MotifId, pos: Pos, setupTo: number | null): Temptation[] {
  const out: Temptation[] = [];
  for (const uci of legalMoves(pos)) {
    if (uci[4] && uci[4] !== "q") continue;
    let roles: RoleMap | null = null;
    switch (motif) {
      case "hanging": {
        roles = hangingShape(pos, uci);
        // Taking something at least as big as the taker is not a trap, it is a trade.
        if (roles && (dest(uci) === setupTo || legalTakers(play(pos, uci), dest(uci), other(pos.turn)).length > 1)) roles = null;
        break;
      }
      case "fork":
        roles = forkShape(pos, uci);
        break;
      case "pin":
        roles = pinShape(pos, uci);
        break;
      case "skewer":
        roles = skewerShape(pos, uci);
        break;
      case "discovered":
        roles = discoveredShape(pos, uci);
        break;
      case "double-check":
        roles = doubleCheckShape(pos, uci);
        break;
      case "remove-defender":
        roles = removeDefenderShape(pos, uci)[0] ?? null;
        break;
      case "deflection":
        roles = deflectionShape(pos, uci);
        break;
      case "attraction":
        roles = attractionShape(pos, uci);
        break;
      case "trapped":
        roles = nearlyTrapped(pos, uci);
        break;
      case "back-rank": {
        roles = backRankShape(pos, uci);
        if (roles && (roles.blocker.length < 2 || isMate(play(pos, uci)))) roles = null;
        break;
      }
      case "intermezzo":
        roles = setupTo === null ? null : intermezzoShape(pos, uci, setupTo);
        break;
      case "xray":
        roles = xrayShapes(pos, uci)[0] ?? null;
        if (roles && valueAt(play(pos, uci), dest(uci)) < 3) roles = null;
        break;
      case "promotion":
        roles = promotionShape(pos, uci);
        break;
    }
    if (roles) out.push({ uci, roles });
  }
  return out;
}

export interface Reason {
  kind: string;
  why: string;
  /** Plies of the refutation needed to see it. */
  plies: number;
  /** How convincing the trap is. Higher is better. */
  score: number;
}

const side = (c: "w" | "b") => (c === "w" ? "White" : "Black");

export function explain(motif: MotifId, pos: Pos, { uci, roles }: Temptation, pv: string[], mated: boolean): Reason | null {
  const me = pos.turn;
  const foe = other(me);
  const from = idx(uci);
  const to = dest(uci);
  const after = play(pos, uci);
  const reply = pv[0];
  if (!reply || !legalMoves(after).includes(reply)) return null;
  const rf = idx(reply);
  const rt = dest(reply);
  const next = play(after, reply);
  const rn = nameAt(after, rf);
  const mover = nameAt(after, to);
  const On = (p: Pos, s: number) => `The ${nameAt(p, s)} on ${sqName(s)}`;
  const on = (p: Pos, s: number) => `the ${nameAt(p, s)} on ${sqName(s)}`;
  const targets = roles.target ?? roles.pinned ?? roles.front ?? [];
  const far = (between(rf, to)?.length ?? 0) >= 2;
  const lost = captureValue(pos, uci) < 0;
  const taken = rt === to;
  const end = pv.slice(0, 6).reduce(play, after);
  const netLoss = balance(pos, me) - balance(end, me);

  // Pictures that belong to one motif come first.
  switch (motif) {
    case "back-rank":
      if (taken) return { kind: "guarded", plies: 1, score: far ? 5 : 3, why: `${On(after, rf)} guards the back rank and takes the ${mover} on ${sqName(to)}.` };
      if (rn === "king")
        return { kind: "luft", plies: 1, score: 5, why: `It is check, but not mate. The king has an escape square on ${sqName(rt)}.` };
      return { kind: "block", plies: 1, score: 5, why: `It is check, but not mate. ${On(after, rf)} steps in between on ${sqName(rt)}.` };

    case "trapped":
      if (rf === roles.target[0] && rt === roles.exit[0])
        return { kind: "exit", plies: 1, score: 5, why: `${On(after, rf)} still has one safe square. It goes to ${sqName(rt)}.` };
      break;

    case "promotion":
      if (taken && !legalTakers(next, to, me).length)
        return {
          kind: "guarded",
          plies: 1,
          score: far ? 5 : 3,
          why: `${On(after, rf)} takes the new queen on ${sqName(to)}, and nothing of yours can take back.`,
        };
      break;

    case "xray": {
      const p = roles.through[0];
      if (taken && rf !== p && next.b[p] && !attackers(next, to, me).length && lost)
        return {
          kind: "other-guard",
          plies: 1,
          score: 5,
          why: `${On(after, rf)} takes instead. ${On(after, p)} stays where it is, so your line to ${sqName(to)} never opens.`,
        };
      if (taken && rf === p && pv.length >= 3 && dest(pv[1]) === to && dest(pv[2]) === to) {
        const third = play(next, pv[1]);
        return {
          kind: "one-more",
          plies: 3,
          score: 6,
          why: `There is one more guard than it seems. After both captures on ${sqName(to)}, ${on(third, idx(pv[2]))} takes as well.`,
        };
      }
      break;
    }

    case "deflection": {
      const [d] = roles.defender;
      const [t] = roles.target;
      if (taken && rf === d && attacks(next, to, t))
        return { kind: "still-guards", plies: 1, score: 6, why: `${On(after, d)} takes on ${sqName(to)} and still guards ${on(next, t)} from there.` };
      if (taken && rf !== d && attacks(next, d, t) && lost)
        return { kind: "other-taker", plies: 1, score: 5, why: `${On(after, rf)} takes instead, so ${on(after, d)} stays and keeps guarding ${sqName(t)}.` };
      if (taken && rf === d && exchange(next, t, me) <= 0) {
        const g = legalTakers(next, t, foe).filter((s) => s !== to);
        if (attackers(next, t, me).length && attackers(next, t, foe).length && netLoss >= 2)
          return { kind: "second-guard", plies: 1, score: 5, why: `${On(after, d)} takes on ${sqName(to)}, but ${on(next, t)} has a second guard${g.length ? `, ${on(next, g[0])}` : ""}.` };
      }
      break;
    }

    case "attraction":
      if (taken && rf === roles.target[0] && netLoss >= 2)
        return { kind: "no-follow-up", plies: 1, score: 4, why: `The king takes the ${mover} on ${sqName(to)} and there is no strong follow-up, so the ${mover} is simply lost.` };
      if (taken && rf !== roles.target[0] && lost)
        return { kind: "other-taker", plies: 1, score: 5, why: `${On(after, rf)} takes on ${sqName(to)}, so the king does not have to come out.` };
      break;

    case "remove-defender": {
      const [t] = roles.target;
      if (taken && next.b[t] && exchange(next, t, me) <= 0 && captureValue(pos, uci) <= 0) {
        if (attacks(next, to, t))
          return { kind: "new-guard", plies: 1, score: 6, why: `${On(after, rf)} takes back on ${sqName(to)}, and from there it guards ${on(next, t)}.` };
        const g = attackers(next, t, foe).filter((s) => s !== to);
        if (g.length) return { kind: "second-guard", plies: 1, score: 6, why: `${On(after, rf)} takes back, and ${on(next, t)} has a second guard, ${on(next, g[0])}.` };
      }
      if (rf === t && !taken) {
        return captureValue(pos, uci) <= 0
          ? { kind: "runs", plies: 1, score: 4, why: `${On(after, t)} does not wait. It leaves for ${sqName(rt)}${inCheck(next) ? " with check" : ""}.` }
          : null;
      }
      break;
    }

    case "intermezzo": {
      const [w] = roles.waiting;
      if (rf === w && !taken)
        return {
          kind: "escapes",
          plies: 1,
          score: 6,
          why: `${On(after, w)} is the piece you wanted to take, and it answers ${inCheck(after) ? "the check" : "your threat"} by going to ${sqName(rt)}${
            valueAt(after, rt) ? `, taking your ${nameAt(after, rt)}` : ""
          }.`,
        };
      if (!taken && rf !== w && exchange(after, w, me) > 0 && exchange(next, w, me) <= 0 && attackers(next, w, me).length)
        return {
          kind: "guards",
          plies: 1,
          score: 6,
          why: `${side(foe)} answers with the ${rn} to ${sqName(rt)}, and now ${on(next, w)} is guarded.`,
        };
      if (!taken && attackers(after, w, me).length && !attackers(next, w, me).length && inCheck(after))
        return { kind: "chance-gone", plies: 1, score: 4, why: `${side(foe)} answers with the ${rn} to ${sqName(rt)}, and you can no longer take on ${sqName(w)}.` };
      break;
    }

    case "double-check":
      if (rn === "king" && (rt === to || roles.slider.includes(rt)))
        return { kind: "king-takes", plies: 1, score: 5, why: `The king can take ${on(after, rt)}, because nothing guards it.` };
      if (rn === "king" && pv.length >= 3) {
        const p2 = play(next, pv[1]);
        const t = dest(pv[2]);
        const v = valueAt(p2, t);
        if (v >= 3 && colorOf(p2.b[t]) === me && exchange(p2, t, foe) >= 3)
          return {
            kind: "king-walks",
            plies: 3,
            score: 5,
            why: `The king steps to ${sqName(rt)} and there is no mate. Then ${on(p2, idx(pv[2]))} takes your ${nameAt(p2, t)} on ${sqName(t)}.`,
          };
      }
      return null;
  }

  // Shared reasons.
  if (taken && captureValue(pos, uci) === 0 && valueAt(pos, to) >= 3 && ["fork", "pin", "skewer", "discovered", "remove-defender"].includes(motif))
    return {
      kind: "even-trade",
      plies: 1,
      score: 2.5,
      why: `${On(after, rf)} takes back on ${sqName(to)}. You have traded one piece for another, and the threat is gone.`,
    };
  if (taken && lost && inCheck(next))
    return { kind: "guarded", plies: 1, score: 4, why: `${On(after, rf)} takes the ${mover} on ${sqName(to)}, and it comes with check.` };
  if (taken && lost) {
    if (targets.includes(rf) || roles.behind?.includes(rf))
      return {
        kind: "target-takes",
        plies: 1,
        score: mover === "queen" ? 2.5 : rn === "king" ? 3 : 5,
        why:
          motif === "pin" && rf === roles.pinned[0]
            ? `${On(after, rf)} is not stuck. It can move along the line and take the ${mover} on ${sqName(to)}.`
            : `${On(after, rf)} is one of the pieces you attack, and it simply takes the ${mover} on ${sqName(to)}.`,
      };
    const guard = far ? `guards ${sqName(to)} from far away and takes the ${mover}` : `can take the ${mover}, because this time ${sqName(to)} is guarded`;
    return { kind: "guarded", plies: 1, score: (far ? 4 : rn === "pawn" ? 0 : 2) - (mover === "queen" ? 1.5 : 0), why: `${On(after, rf)} ${guard}.` };
  }

  if (motif === "discovered" && rf === roles.target[0] && rt === roles.slider[0])
    return { kind: "hits-back", plies: 1, score: 6, why: `The line works both ways. ${On(after, rf)} takes your ${nameAt(after, rt)} on ${sqName(rt)}.` };
  if (motif === "pin" && rf === roles.pinned[0] && inCheck(next))
    return { kind: "leaves-with-check", plies: 1, score: 7, why: `${On(after, rf)} can leave after all, because it goes to ${sqName(rt)} with check.` };

  if (taken) return null;
  if (!mated && targets.includes(rf) && typeOf(after.b[rf]) !== "k") {
    const rest = [...targets, ...(roles.behind ?? [])].filter((t) => t !== rf && next.b[t] && typeOf(next.b[t]) !== "k");
    if (inCheck(next)) {
      const other1 = rest[0];
      // If we can take it anyway, the sentence would be wrong.
      if (pv[1] && rest.includes(dest(pv[1]))) return null;
      return {
        kind: "leaves-with-check",
        plies: 1,
        score: 7,
        why: `${On(after, rf)} leaves with check on ${sqName(rt)}${other1 !== undefined ? `, so there is no time to take ${on(next, other1)}` : ", so your threat comes too late"}.`,
      };
    }
    if (rest.length && rest.every((t) => exchange(next, t, me) <= 0)) {
      const held = rest.find((t) => attacks(next, rt, t));
      if (held !== undefined && exchange(after, held, me) > 0)
        return { kind: "guards-other", plies: 1, score: 7, why: `${On(after, rf)} goes to ${sqName(rt)}, and from there it guards ${on(next, held)} as well.` };
    }
    const queen = squaresOf(next, me).find((s) => typeOf(next.b[s]) === "q" && attacks(next, rt, s) && exchange(next, s, foe) > 0 && exchange(after, s, foe) <= 0);
    if (queen !== undefined && !valueAt(after, rt))
      return { kind: "hits-queen", plies: 1, score: 6, why: `${On(after, rf)} moves to ${sqName(rt)} and hits your queen on ${sqName(queen)}, so you have no time to collect.` };
  }

  const got = valueAt(after, rt);
  if (!mated && got >= 3 && !taken && exchange(after, rt, foe) >= 2) {
    if (attacks(pos, from, rt) && exchange(pos, rt, foe) <= 0 && !attacks(after, to, rt))
      return {
        kind: "left-its-job",
        plies: 1,
        score: 7,
        why: `Your ${nameAt(pos, from)} was guarding ${on(pos, rt)}. Once it leaves ${sqName(from)}, ${on(after, rf)} takes there.`,
      };
    const d = direction(rf, rt);
    if (exchange(pos, rt, foe) <= 0 && sliderDirs(after.b[rf]).includes(d) && between(rf, rt)?.includes(from))
      return { kind: "opens-line", plies: 1, score: 7, why: `Your ${nameAt(pos, from)} was shutting the line. Once it leaves ${sqName(from)}, ${on(after, rf)} takes your ${nameAt(after, rt)} on ${sqName(rt)}.` };
    if (exchange(pos, rt, foe) >= 2 && got >= valueAt(pos, to) + 1 && got >= 5)
      return { kind: "ignores", plies: 1, score: 3, why: `Your ${nameAt(after, rt)} on ${sqName(rt)} was under attack. ${side(foe)} ignores your move and takes it.` };
  }

  if (mated && pv.length <= 5) {
    const last = pv.reduce(play, after);
    if (!isMate(last) || last.turn !== me) return null;
    if (pv.length === 1)
      return { kind: "mate", plies: 1, score: 6, why: `Your own king is not safe. ${On(after, rf)} goes to ${sqName(rt)} and that is mate.` };
    return {
      kind: "mate",
      plies: pv.length,
      score: 5,
      why: `Your own king is not safe. ${On(after, rf)} goes to ${sqName(rt)}, and mate follows.`,
    };
  }
  return null;
}

