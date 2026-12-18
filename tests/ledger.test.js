"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Ledger = require("../ledger.js");
const data = fs.readFileSync(path.resolve(__dirname, "../sample-data.js"), "utf8");
const sample = JSON.parse(data.trim().slice("window.SAMPLE = ".length, -1));
const fresh = () => Ledger.create(sample);
const change = Ledger.transition;
const lookup = (book, id) => book.rows.find(r => r.id === id);
const status = (book, id) => Ledger.status(book.rows, lookup(book, id));

test("subtotal cannot be confirmed; correction retains its before and after values", () => {
  const initial = fresh();
  assert.equal(status(initial, "R01"), "mismatch");
  assert.throws(() => change(initial, "R01", "confirm"));
  const fixed = change(initial, "R01", "edit", { amount: 2380, category: "消耗品費" });
  assert.equal(lookup(initial, "R01").amount, 2800);
  assert.deepEqual(fixed.history[0].changes, [{ id: "R01", key: "amount", before: 2800, after: 2380 }]);
  assert.equal(status(fixed, "R01"), "ready");
});

test("receipt/card overlap is blocked; restoring a peer revokes the earlier approval", () => {
  let book = fresh();
  assert.equal(status(book, "R02"), "duplicate");
  assert.throws(() => change(book, "C01", "confirm"));
  book = change(book, "C01", "exclude");
  book = change(book, "R02", "confirm");
  assert.equal(Ledger.confirmed(book).length, 1);
  book = change(book, "C01", "restore");
  assert.equal(Ledger.confirmed(book).length, 0);
  assert.equal(status(book, "R02"), "duplicate");
  assert.throws(() => Ledger.csv(book));
});

test("two distinct same-day, same-amount transit lines survive", () => {
  const book = change(change(fresh(), "C02", "confirm"), "C03", "confirm");
  assert.deepEqual(Ledger.confirmed(book).map(r => r.id), ["C02", "C03"]);
});

test("reclassification invalidates prior confirmation; invalid edits do not apply", () => {
  const book = change(fresh(), "R03", "confirm");
  for (const amount of [null, 0, -2, 1.2, Infinity, NaN, 1e16]) {
    assert.throws(() => change(book, "R03", "edit", { amount, category: "通信費" }));
  }
  assert.throws(() => change(book, "R03", "edit", { amount: 920, category: "unknown" }));
  const changed = change(book, "R03", "edit", { amount: 920, category: "通信費" });
  assert.equal(status(changed, "R03"), "ready");
  assert.equal(Ledger.confirmed(changed).length, 0);
});

test("only reviewed rows reach the CSV and debit and credit balance", () => {
  let book = fresh();
  book = change(book, "R01", "edit", { amount: 2380, category: "消耗品費" });
  book = change(book, "C01", "exclude");
  for (const row of book.rows) {
    if (status(book, row.id) === "ready") book = change(book, row.id, "confirm");
  }
  const csv = Ledger.csv(book);
  assert.ok(!csv.includes('"C01"'));
  const lines = csv.trim().split("\r\n").slice(1);
  assert.equal(lines.length, 7);
  let total = 0;
  for (const line of lines) {
    const fields = line.slice(1, -1).split('","');
    assert.equal(fields[4], fields[6]);
    total += Number(fields[4]);
  }
  assert.equal(total, 10640);
});

test("spreadsheet formulas are escaped even after whitespace", () => {
  const book = Ledger.create([{ ...sample[2], merchant: ' =SUM(1,2)"' }]);
  assert.ok(Ledger.csv(change(book, "R03", "confirm")).includes('"\' =SUM(1,2)"""'));
});
