// めんどくさいメモ：追加・一覧（未対応／全部）・検索・自動化した・やらない・削除・書き出し
// メモはこのブラウザ（iPhoneならホーム画面のアプリ）の localStorage にだけ保存する。

"use strict";

const STORAGE_KEY = "mendo-memo.memos"; // 保存場所の名前（変えると今までのメモが見えなくなるので注意）

// メモの状態（Discordボットと同じ）
const PENDING = "未対応";
const DONE = "自動化した";
const SKIPPED = "やらない";
const STATUS_EMOJI = { [PENDING]: "⬜", [DONE]: "✅", [SKIPPED]: "🚫" };

// ---------- 保存と読み込み ----------

/** 保存してあるデータ { nextId, memos } を読む */
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data.memos) && Number.isInteger(data.nextId)) return data;
    }
  } catch (e) {
    console.error("メモの読み込みに失敗しました", e);
  }
  return { nextId: 1, memos: [] };
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

let data = loadData();

/** 日本時間の「2026-12-16 10:30」 */
function now() {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// ---------- メモの操作 ----------

function addMemo(content) {
  const memo = { id: data.nextId, content, created_at: now(), status: PENDING, done_at: null };
  data.nextId += 1;
  data.memos.push(memo);
  saveData();
  return memo;
}

function setStatus(id, status) {
  const memo = data.memos.find((m) => m.id === id);
  if (!memo || memo.status === status) return;
  memo.status = status;
  memo.done_at = status === PENDING ? null : now();
  saveData();
}

function deleteMemo(id) {
  data.memos = data.memos.filter((m) => m.id !== id);
  saveData();
}

/** 未対応のメモを、ボットの書き出しと同じ形の文字にする（無ければ null） */
function exportText() {
  const rows = data.memos.filter((m) => m.status === PENDING).sort((a, b) => b.id - a.id);
  if (rows.length === 0) return null;
  const lines = rows.map((m) => `- ${m.created_at}｜${m.content.split(/\r?\n/).join(" ")}`);
  return `# めんどくさいメモ（未対応 ${rows.length} 件・${now()} 書き出し）\n\n${lines.join("\n")}\n`;
}

// ---------- 画面 ----------

const $ = (id) => document.getElementById(id);
const input = $("memo-input");
const searchInput = $("search-input");
let show = "pending"; // "pending"（未対応だけ）か "all"（全部）
let messageTimer = null;

function showMessage(text) {
  $("message").textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => ($("message").textContent = ""), 4000);
}

/** 一覧を描き直す */
function render() {
  const keyword = searchInput.value.trim().toLowerCase();
  const pendingCount = data.memos.filter((m) => m.status === PENDING).length;
  $("count-pending").textContent = pendingCount;
  $("count-all").textContent = data.memos.length;

  const rows = data.memos
    .filter((m) => show === "all" || m.status === PENDING)
    .filter((m) => !keyword || m.content.toLowerCase().includes(keyword))
    .sort((a, b) => b.id - a.id); // 新しい順

  const list = $("memo-list");
  list.replaceChildren(...rows.map(memoItem));

  const empty = $("empty");
  empty.hidden = rows.length > 0;
  if (keyword) {
    empty.textContent = `「${searchInput.value.trim()}」を含むメモは見つかりませんでした。`;
  } else if (show === "pending" && data.memos.length > 0) {
    empty.textContent = "未対応のメモはありません。片づけたメモは「全部」で見られます。";
  } else {
    empty.textContent = "メモはまだありません。上の欄に書いて「メモする」で記録できます。";
  }
}

/** メモ1件分の要素を作る（textContent を使うので、中身に記号があっても安全） */
function memoItem(memo) {
  const li = document.createElement("li");
  li.className = "memo" + (memo.status === DONE ? " is-done" : memo.status === SKIPPED ? " is-skip" : "");

  const meta = document.createElement("div");
  meta.className = "memo-meta";
  let state = `${STATUS_EMOJI[memo.status] ?? ""} ${memo.status}`;
  if (memo.done_at) state += `（${memo.done_at}）`;
  meta.textContent = `${memo.id}｜${memo.created_at}｜${state}`;

  const content = document.createElement("div");
  content.className = "memo-content";
  content.textContent = memo.content;

  const actions = document.createElement("div");
  actions.className = "memo-actions";
  if (memo.status === PENDING) {
    actions.append(
      button("✅ 自動化した", () => changeStatus(memo, DONE)),
      button("🚫 やらない", () => changeStatus(memo, SKIPPED)),
    );
  } else {
    actions.append(button("↩️ 未対応に戻す", () => changeStatus(memo, PENDING)));
  }
  const del = button("🗑️ 削除", () => {
    const preview = memo.content.length > 50 ? memo.content.slice(0, 50) + "…" : memo.content;
    if (confirm(`メモ ${memo.id} を削除しますか？（元に戻せません）\n\n${preview}`)) {
      deleteMemo(memo.id);
      showMessage(`🗑️ メモ ${memo.id} を削除しました。`);
      render();
    }
  });
  del.classList.add("delete");
  actions.append(del);

  li.append(meta, content, actions);
  return li;
}

function button(label, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function changeStatus(memo, status) {
  setStatus(memo.id, status);
  showMessage(`${STATUS_EMOJI[status]} メモ ${memo.id} を「${status}」にしました。`);
  render();
}

// ---------- 画面の操作 ----------

function submitMemo() {
  const content = input.value.trim();
  if (!content) {
    input.focus();
    return;
  }
  const memo = addMemo(content);
  input.value = "";
  showMessage(`📝 メモしました（番号 ${memo.id}・${memo.created_at}）`);
  render();
  input.focus(); // 続けて書けるように
}

$("add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  submitMemo();
});

// 改行キーで保存（Shift+改行は改行）。日本語の変換を確定する改行では保存しない
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    submitMemo();
  }
});

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    show = tab.dataset.show;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    render();
  });
});

searchInput.addEventListener("input", render);

$("share-button").addEventListener("click", async () => {
  const text = exportText();
  if (!text) return showMessage("未対応のメモはありません。");
  if (!navigator.share) return copyText(text); // 共有が使えないブラウザ（PCなど）はコピーにする
  try {
    await navigator.share({ title: "めんどくさいメモ", text });
  } catch (e) {
    if (e.name !== "AbortError") showMessage("共有できませんでした。「コピーする」を使ってください。");
  }
});

$("copy-button").addEventListener("click", () => {
  const text = exportText();
  if (!text) return showMessage("未対応のメモはありません。");
  copyText(text);
});

async function copyText(text) {
  const box = $("export-text");
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch (e) {
    // 新しいやり方が使えないときは、昔のやり方でコピーしてみる
    box.value = text;
    box.hidden = false;
    box.select();
    try {
      copied = document.execCommand("copy");
    } catch (e2) {
      copied = false;
    }
  }
  if (copied) {
    box.hidden = true;
    const count = data.memos.filter((m) => m.status === PENDING).length;
    showMessage(`📋 未対応のメモ ${count} 件をコピーしました。`);
  } else {
    // それでもダメなら、下の欄に出すので手で選んでコピーしてもらう
    box.value = text;
    box.hidden = false;
    box.focus();
    box.select();
    showMessage("自動でコピーできませんでした。下の欄の文字を選んでコピーしてください。");
  }
}

// ほかのタブ（PCで2つ開いたときなど）で変わったら読み直す
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY) {
    data = loadData();
    render();
  }
});

// ---------- 起動 ----------

render();
input.focus();

// メモがブラウザの都合で消されにくいように頼んでおく（効かないブラウザもある）
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

// 圏外でも開けるようにする仕組み（sw.js）を登録
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("service worker の登録に失敗", e));
}
