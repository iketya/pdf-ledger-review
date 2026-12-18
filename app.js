"use strict";
const $ = id => document.getElementById(id);
const labels = { all: "すべて", issues: "要対応", ready: "確認待ち", mismatch: "金額差", duplicate: "重複候補", confirmed: "確認済み", excluded: "除外" };
const actions = { edit: "修正", exclude: "除外", restore: "復元", confirm: "確認", reopen: "確認を解除" };
const keys = { state: "状態", amount: "金額", category: "分類" };
const yen = n => "¥" + n.toLocaleString("ja-JP");
const source = row => row.kind === "card" ? "カード明細" : "領収書";
const statusOf = row => Ledger.status(book.rows, row);
const escapeHTML = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const badge = row => `<span class="badge ${statusOf(row)}">${labels[statusOf(row)]}</span>`;
const icon = kind => `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${
  kind === "card" ? '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>' :
  '<path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6m-6 4h6m-6 4h3"/>'}</svg>`;
let book = Ledger.create(window.SAMPLE);
let selected = book.rows[0].id;
let filter = "all";
let toastTimer;
let modalAction;
const selectedRow = () => book.rows.find(r => r.id === selected);
function filtered(name) {
  return book.rows.filter(r => name === "all" || statusOf(r) === name ||
    (name === "issues" && ["mismatch", "duplicate"].includes(statusOf(r))));
}
function notice(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 2900);
}
function showModal(title, html, button, onConfirm) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = html;
  $("cancel").textContent = button ? "キャンセル" : "閉じる";
  $("proceed").hidden = !button;
  $("proceed").textContent = button || "";
  modalAction = onConfirm;
  $("modal").showModal();
}
$("cancel").onclick = () => $("modal").close();
$("proceed").onclick = () => {
  $("modal").close();
  if (modalAction) modalAction();
};

function render() {
  const visible = filtered(filter);
  if (!visible.some(r => r.id === selected)) selected = visible[0]?.id;
  const confirmed = Ledger.confirmed(book);
  $("events").textContent = book.history.length;
  $("sum").textContent = yen(confirmed.reduce((n, r) => n + r.amount, 0));
  $("export").disabled = !confirmed.length;
  $("tabs").innerHTML = ["all", "issues", "confirmed", "excluded"].map(key =>
    `<button data-filter="${key}" aria-pressed="${filter === key}">${labels[key]} <b>${filtered(key).length}</b></button>`).join("");
  $("rows").innerHTML = visible.map(r => `
    <button class="row" data-id="${r.id}" aria-pressed="${r.id === selected}">
      <span class="name"><span class="icon ${r.kind}">${icon(r.kind)}</span>
      <span><strong>${escapeHTML(r.merchant)}</strong><small>${r.date.slice(5).replace("-", "/")} · ${source(r)} ${r.id}</small></span></span>
      <strong class="price">${yen(r.amount)}</strong>${badge(r)}
    </button>`).join("") || '<p class="empty">この状態の明細はありません。</p>';
  $("progress").textContent = `${book.rows.length}件中 ${confirmed.length}件を確認済み`;
  $("batch").disabled = !visible.some(r => statusOf(r) === "ready");
  showRow(selectedRow());
}

function showRow(r) {
  const el = $("detail");
  if (!r) {
    el.innerHTML = '<p class="empty">「すべて」から明細を選んでください。</p>';
    return;
  }
  const state = statusOf(r);
  const editable = r.state === "pending";
  const peers = Ledger.related(book.rows, r);
  const issues = {
    mismatch: `<div class="advice orange"><b>${r.discount && r.amount === r.subtotal ? "割引前の小計を拾っています" : "原本の支払額と一致しません"}</b>
      <p>PDFの支払額は ${yen(r.source)} です。差額 ${yen(Math.abs(r.amount-r.source))} を確認してください。</p>
      <button data-action="correct">支払額 ${yen(r.source)} に修正</button></div>`,
    duplicate: `<div class="advice blue"><b>別の書類にも同じ支払いがあります</b>
      <p>同じ取引なら片方を除外してください。両方を同時に確認済みにはできません。</p>
      ${peers.map(p => `<button data-peer="${p.id}">${source(p)} ${p.id} · ${yen(p.amount)} を見る →</button>`).join("")}</div>`,
    ready: '<div class="advice green">原本の支払額と一致しています。分類を確認してください。</div>',
    excluded: '<div class="advice">出力対象から外しました。復元すると重複を再確認します。</div>',
    confirmed: '<div class="advice green">確認済みです。CSVの出力対象に含まれます。</div>'
  };
  el.innerHTML = `
    <div class="detailHeader"><small>${source(r)} / ${r.id}</small>${badge(r)}</div>
    <h2>${escapeHTML(r.merchant)}</h2><p class="date">${r.date.replaceAll("-", "/")}　·　${r.method === "Card" ? "カード払い" : "現金払い"}</p>
    ${issues[state]}
    <div class="evidence">
      <div class="between"><b>原本の読み取り箇所</b><a href="assets/sample.pdf#page=${r.page}" target="_blank" rel="noopener noreferrer">PDF ${r.page}ページ ↗</a></div>
      ${r.kind === "receipt" ? `<div class="pair"><span>小計</span><span>${yen(r.subtotal)}</span></div>
        <div class="pair"><span>割引</span><span>${r.discount ? "−" : ""}${yen(Math.abs(r.discount))}</span></div>` : ""}
      <code>${escapeHTML(r.evidence)}</code>
    </div>
    <div class="fields"><label>金額（円）<input id="amount" value="${r.amount}" inputmode="numeric" maxlength="11" autocomplete="off" ${editable ? "" : "disabled"}></label>
      <label>分類<select id="category" ${editable ? "" : "disabled"}>${Ledger.categories.map(c =>
        `<option ${r.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    </div>
    <p class="entry">借方　<b>${r.category}</b>　 /　 貸方　<b>${r.credit}</b></p>
    <div class="actions">
      ${editable ? `<button data-action="exclude">除外する</button>
          <button class="primary" data-action="save" hidden>修正を保存</button>
          <button class="primary" data-action="confirm" ${state === "ready" ? "" : "disabled"}>確認済みにする ✓</button>` :
      r.state === "excluded" ? '<button data-action="restore">明細を復元</button>' :
      '<button data-action="reopen">確認を解除して編集</button>'}
    </div>`;
}
function draft() {
  const raw = $("amount").value.normalize("NFKC").trim();
  const amount = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw) ? Number(raw.replaceAll(",", "")) : NaN;
  return { amount, category: $("category").value };
}
function dirty() {
  const r = selectedRow();
  if (!r || r.state !== "pending") return false;
  const value = draft();
  return value.amount !== r.amount || value.category !== r.category;
}
function guardDraft() {
  if (!dirty()) return true;
  notice("先に修正を保存するか、入力を元に戻してください。");
  return false;
}
$("detail").oninput = () => {
  const changed = dirty();
  $("detail").querySelector('[data-action="save"]').hidden = !changed;
  $("detail").querySelector('[data-action="confirm"]').hidden = changed;
};
function selectRow(id) {
  selected = id;
  render();
  if (matchMedia("(max-width: 850px)").matches) $("detail").scrollIntoView({block: "start"});
}
$("rows").onclick = e => {
  const b = e.target.closest("[data-id]");
  if (b && guardDraft()) selectRow(b.dataset.id);
};
$("tabs").onclick = e => {
  const b = e.target.closest("[data-filter]");
  if (b && guardDraft()) { filter = b.dataset.filter; render(); }
};
$("detail").onclick = e => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.peer && guardDraft()) { selectRow(b.dataset.peer); return; }
  const action = b.dataset.action;
  if (!action || (action !== "save" && !guardDraft())) return;
  const r = selectedRow();
  const edit = action === "save" || action === "correct";
  try {
    const value = action === "correct" ? { amount: r.source, category: r.category } : draft();
    const command = edit ? "edit" : action;
    book = Ledger.transition(book, r.id, command, value);
    render();
    notice(`${r.id} の${actions[command]}を記録しました。`);
  } catch (error) { notice(error.message); }
};

$("batch").onclick = () => {
  if (!guardDraft()) return;
  const rows = filtered(filter).filter(r => statusOf(r) === "ready");
  const items = rows.map(r => `<li>${r.id} · ${escapeHTML(r.merchant)}　${r.category}　<b>${yen(r.amount)}</b></li>`).join("");
  showModal(`${rows.length}件を確認済みにしますか？`,
    `<p>表示中の「確認待ち」だけが対象です。金額差や重複候補は含みません。</p><ol>${items}</ol>`,
    "まとめて確認", () => {
      book = rows.reduce((state, r) => Ledger.transition(state, r.id, "confirm"), book);
      render();
      notice(`${rows.length}件を確認済みにしました。`);
    });
};
$("reset").onclick = () => showModal("デモを最初に戻しますか？", "<p>このタブで行った変更と操作履歴が消えます。</p>", "リセット", () => {
  book = Ledger.create(window.SAMPLE);
  selected = book.rows[0].id;
  filter = "all";
  render();
});
const valueLabel = value => typeof value === "number" ? yen(value) :
  ({ pending: "未確認", confirmed: "確認済み", excluded: "除外" })[value] || value;
$("history").onclick = () => {
  const log = [...book.history].reverse().map(event => `<li><b>${actions[event.action]}</b>
    ${event.changes.map(c => `<p>${c.id} · ${keys[c.key]}　${escapeHTML(valueLabel(c.before))} → ${escapeHTML(valueLabel(c.after))}</p>`).join("")}</li>`).join("");
  showModal("操作履歴", log ? `<ol>${log}</ol>` : "<p>まだ操作はありません。</p>");
};
$("export").onclick = () => {
  if (!guardDraft()) return;
  const url = URL.createObjectURL(new Blob([Ledger.csv(book)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "ledger-lens-sample.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
render();
