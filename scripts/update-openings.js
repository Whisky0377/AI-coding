#!/usr/bin/env node
/* Merge the candidate feed and rotate eligible roles without removing history. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const rules = require("../opening-policy.js");
const ROOT = path.resolve(__dirname, "..");
const DAILY_COUNT = 10;

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function refresh(current, candidates, now = new Date()) {
  const day = rules.chinaDay(now);
  const rotatedAt = now.toISOString();
  const openings = (Array.isArray(current.openings) ? current.openings : []).map((o) => ({ ...o }));
  const existing = new Map(openings.map((o) => [rules.keyOf(o), o]));
  // Preserve additions identified by an earlier same-day run of the workflow.
  const added = new Set(current.version === day && Array.isArray(current.newKeys)
    ? current.newKeys.filter((k) => existing.has(k)) : []);
  for (const c of Array.isArray(candidates?.openings) ? candidates.openings : []) {
    if (!c?.company || !c?.post) continue;
    const key = rules.keyOf(c);
    const prev = existing.get(key);
    if (!prev) {
      const entry = { ...c, boardAddedAt: rotatedAt }; // local discovery, not employer publication
      openings.push(entry);
      existing.set(key, entry);
      added.add(key);
      continue;
    }
    const previousCheck = rules.verifiedDate(prev);
    const incomingCheck = rules.verifiedDate(c);
    const isTerminal = ["closed", "expired"].includes(rules.normalizeStatus(prev.status));
    if ((previousCheck && (!incomingCheck || Date.parse(incomingCheck) < Date.parse(previousCheck))) ||
        (isTerminal && c.status === "open" && (!rules.officialVerified(c) ||
          (previousCheck && Date.parse(incomingCheck) <= Date.parse(previousCheck))))) continue;
    const { boardAddedAt, id } = prev;
    Object.assign(prev, c);
    if (boardAddedAt) prev.boardAddedAt = boardAddedAt;
    if (id) prev.id = id;
  }
  openings.forEach((o) => { delete o.isDaily; delete o.isNew; });
  const pool = openings.filter((o) => rules.recommendable(o, day));
  const dayIndex = Math.floor(Date.parse(day + "T00:00:00Z") / 86400000);
  for (let i = 0; i < Math.min(DAILY_COUNT, pool.length); i++) {
    pool[(dayIndex * DAILY_COUNT + i) % pool.length].isDaily = true;
  }
  return { ...current, version: day, updatedAt: rotatedAt, rotatedAt,
    grad_year: current.grad_year || "2027", dailyCount: Math.min(DAILY_COUNT, pool.length),
    source: added.size ? "candidates+rotate" : "rotate", newCount: added.size, newKeys: [...added], openings };
}
function main() {
  const target = path.join(ROOT, "openings.json");
  const out = refresh(readJson(target, { openings: [] }), readJson(path.join(ROOT, "candidates.json"), null));
  fs.writeFileSync(target, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log("openings.json:", { total: out.openings.length, newlyAdded: out.newCount, rotation: out.dailyCount });
}
if (require.main === module) main();
module.exports = { refresh };
