#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { refresh } = require("./update-openings.js");
const policy = require("../opening-policy.js");

const now = new Date("2026-12-20T16:15:00Z"); // Dec 21, Beijing
const jobs = [
  { id: "past", company: "甲", post: "过期岗位", status: "open", deadline: "2026-12-20", isDaily: true },
  { id: "same", company: "乙", post: "今天截止", status: "open", deadline: "2026-12-21", lastVerifiedAt: "2026-12-18T04:00:00Z",
    verificationStatus: "official_jd_verified", source_url: "https://example.com/role" },
  { id: "closed", company: "丙", post: "关闭岗位", status: "closed" },
  { id: "month", company: "丁", post: "旧月份截止", status: "open", deadlineNote: "2026年11月，具体日期未公布" },
  { id: "unknown", company: "戊", post: "日期未公布", status: "open", deadlineNote: "官网未明确" },
  { id: "soon", company: "己", post: "即将开放", status: "soon" },
];
const current = { openings: jobs };
const noChange = refresh(current, null, now);
assert.equal(policy.chinaDay(now), "2026-12-21");
assert.deepEqual(noChange.openings.map(o => o.id), jobs.map(o => o.id));
assert.deepEqual(noChange.openings.filter(o => o.isDaily).map(o => o.id), ["same", "unknown"]);
assert.deepEqual(noChange.openings.map(o => policy.status(o, "2026-12-21")), ["expired","open","closed","expired","open","soon"]);
assert.equal(noChange.newCount, 0);
assert.equal(policy.officialVerified(noChange.openings[1]), jobs[1].lastVerifiedAt);
assert.equal(policy.officialVerified({ ...jobs[1], verificationStatus:"announcement_verified" }), "");
assert.equal(current.openings[0].isDaily, true);
const candidate = { company: "庚", post: "新岗位", status: "open" };
const reopenWithoutEvidence = { ...jobs[2], status: "open" };
const fresh = refresh(noChange, { openings: [candidate, reopenWithoutEvidence] }, now);
assert.equal(fresh.newCount, 1);
assert.equal(fresh.openings.find(o => o.id === "closed").status, "closed");
assert.equal(refresh(fresh, { openings: [candidate] }, now).newCount, 1);
assert.equal(refresh(fresh, { openings: [candidate] }, new Date("2026-12-21T16:00:00Z")).newCount, 0);

function element() { return { children: [], textContent: "", markup:"", classList: {add(){}, remove(){}},
  appendChild(e) {this.children.push(e);}, set innerHTML(s) {this.markup=s;this.children=[];}, get innerHTML(){return this.markup;} }; }
const dom = new Map();
const storage = new Map();
const document = { createElement: element, getElementById(id) { if (!dom.has(id)) dom.set(id, element()); return dom.get(id); } };
const virtualDate = class extends Date { constructor(...args) { super(...(args.length ? args : [now.toISOString()])); } };
const context = vm.createContext({ document, Date:virtualDate, URL, window:{location:{href:"https://example.com/"}},
  localStorage:{getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k)},
  feed: fresh, fetch:async()=>({ok:true,json:async()=>fresh}), jobs 
});
const root = path.resolve(__dirname, "..");
vm.runInContext(fs.readFileSync(path.join(root,"opening-policy.js"),"utf8"),context);
const ui = fs.readFileSync(path.join(root,"job-board.js"),"utf8").split("/* ================= 初始化 ================= */")[0];
vm.runInContext(ui + '\nrenderDashboard = function(){}; renderCalendar = function(){}; openingRecords = jobs.map(mkOpening); openingRecords.push(mkOpening({id:"personal",company:"本地",post:"我的历史",status:"closed",userAdded:true}));', context);
(async () => {
  await vm.runInContext("fetchRemoteOpenings()",context);
  const state = vm.runInContext("JSON.stringify(openingRecords)",context);
  assert.equal(JSON.parse(state).length, 8);
  assert.equal(JSON.parse(state).find(o=>o.company === "本地").id, "personal");
  const records = JSON.parse(state);
  assert.equal(records.find(o=>o.id === "same").lastVerifiedAt, jobs[1].lastVerifiedAt);
  assert.equal(records.find(o=>o.id === "same").source_url, jobs[1].source_url);
  assert.equal(records.find(o=>o.id === "closed").status, "closed");
  assert.equal(JSON.parse(vm.runInContext("JSON.stringify(loadOpenings())",context)).find(o=>o.id==="same").source_url, jobs[1].source_url);
  const cards = dom.get("openingList").children.map(e=>e.innerHTML);
  assert.equal(cards.length,8);
  const expired = cards.find(e=>e.includes("过期岗位"));
  assert.ok(expired.includes("已过期") && !expired.includes("轮换推荐") && !expired.includes("加入投递"));
  assert.ok(cards.find(e=>e.includes("今天截止")).includes("官网核验时间"));
  assert.ok(cards.find(e=>e.includes("新岗位")).includes("新入库"));
  assert.match(dom.get("openingsMeta").textContent,/轮换时间.*该日新增入库 1 个.*最近官网核验/);
  vm.runInContext('openingQuery = "过期岗位"; renderOpenings();',context);
  assert.equal(dom.get("openingList").children.length,1);
  vm.runInContext('openingOpenOnly = true; renderOpenings();',context);
  assert.equal(dom.get("openingList").children.length,0);
  console.log("OfferFlow: rotation, expiry, merge, storage round-trip, and rendered filters verified");
})().catch(e=>{ console.error(e); process.exitCode=1; });
