"use strict";

// The domain model has no DOM, I/O, credentials or financial service client.
const Ledger = (() => {
  const categories = ["消耗品費", "会議費", "荷造運賃", "旅費交通費", "通信費", "雑費"];
  const categoryFor = new Map([
    ["orbitpaper", "消耗品費"], ["lumencafe", "会議費"], ["blueparcel", "荷造運賃"],
    ["echodesk", "会議費"], ["looptransit", "旅費交通費"], ["moricloud", "通信費"]
  ]);
  const normalize = s => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  function create(sample) {
    if (new Set(sample.map(s => s.id)).size !== sample.length) throw Error("明細番号が重複しています");
    const rows = sample.map(s => {
      if (!Number.isSafeInteger(s.source) || s.source < 1) throw Error("原本の金額が不正です");
      return {
        ...s,
        // The demo deliberately injects one subtotal error to exercise the review flow.
        amount: s.discount ? s.subtotal : s.source,
        category: categoryFor.get(normalize(s.merchant)) || "雑費",
        credit: s.method === "Card" ? "未払金" : "現金",
        state: "pending"
      };
    });
    return { rows, history: [] };
  }

  function related(rows, row) {
    // Same-source purchases with distinct references must remain separate.
    return rows.filter(other => row.kind !== other.kind && row.method === "Card" &&
      other.method === "Card" && row.date === other.date && row.source === other.source &&
      normalize(row.merchant) === normalize(other.merchant) && other.state !== "excluded");
  }

  function status(rows, row) {
    if (row.state === "excluded") return "excluded";
    if (row.amount !== row.source) return "mismatch";
    if (related(rows, row).length) return "duplicate";
    return row.state === "confirmed" ? "confirmed" : "ready";
  }

  function transition(book, id, action, value) {
    const rows = book.rows.map(row => ({ ...row }));
    const row = rows.find(r => r.id === id);
    if (!row) throw Error("明細がありません");
    const changes = [];
    function set(target, key, next) {
      if (target[key] === next) return;
      changes.push({ id: target.id, key, before: target[key], after: next });
      target[key] = next;
    }
    function requireState(...states) {
      if (!states.includes(row.state)) throw Error("この明細は現在操作できません");
    }
    switch (action) {
      case "edit":
        requireState("pending", "confirmed");
        if (!categories.includes(value.category) || !Number.isSafeInteger(value.amount) ||
            value.amount <= 0 || value.amount > 999999999) throw Error("金額と分類を確認してください");
        set(row, "amount", value.amount);
        set(row, "category", value.category);
        if (changes.length) set(row, "state", "pending");
        break;
      case "confirm":
        requireState("pending");
        if (status(rows, row) !== "ready") throw Error("金額または重複候補の確認が必要です");
        set(row, "state", "confirmed");
        break;
      case "reopen":
        requireState("confirmed");
        set(row, "state", "pending");
        break;
      case "exclude":
        requireState("pending", "confirmed");
        set(row, "state", "excluded");
        break;
      case "restore":
        requireState("excluded");
        set(row, "state", "pending");
        for (const peer of related(rows, row)) set(peer, "state", "pending");
        break;
      default: throw Error("未対応の操作です");
    }
    if (!changes.length) return book;
    return { rows, history: [...book.history, { action, changes }] };
  }

  function confirmed(book) {
    return book.rows.filter(row => status(book.rows, row) === "confirmed");
  }

  function csv(book) {
    const rows = confirmed(book);
    if (!rows.length) throw Error("確認済みの明細がありません");
    const records = [["番号", "日付", "取引先", "借方科目", "借方金額", "貸方科目", "貸方金額", "原本ページ"]];
    for (const r of rows) {
      records.push([r.id, r.date, r.merchant, r.category, r.amount, r.credit, r.amount, r.page]);
    }
    function quote(field) {
      let text = String(field);
      if (/^\s*[=+\-@]/u.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return "\uFEFF" + records.map(line => line.map(quote).join(",")).join("\r\n") + "\r\n";
  }

  return { categories, create, related, status, transition, confirmed, csv };
})();
if (typeof module !== "undefined") module.exports = Ledger;
