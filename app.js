// めんどくさいメモ：追加・一覧（未対応／全部）・検索・自動化した・やらない・削除・書き出し・バックアップと復元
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

/** 書いた日時の新しい順（同じ日時なら番号の大きい順）。復元した古いメモも、書いた日時の位置に並ぶ */
function newestFirst(a, b) {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  return b.id - a.id;
}

/** 未対応のメモを、ボットの書き出しと同じ形の文字にする（無ければ null） */
function exportText() {
  const rows = data.memos.filter((m) => m.status === PENDING).sort(newestFirst);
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
    .sort(newestFirst);

  const list = $("memo-list");
  list.replaceChildren(...rows.map(memoItem));
  renderBackupStatus();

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

// ---------- バックアップと復元 ----------

const BACKUP_KEY = "mendo-memo.lastBackup"; // 最後にバックアップした時刻（ミリ秒）
const BACKUP_WARN_DAYS = 7; // これ以上あいたら目立たせる
const STATUSES = [PENDING, DONE, SKIPPED];

/** 「最後のバックアップ：〜」の表示を更新する */
function renderBackupStatus() {
  const el = $("backup-status");
  const last = Number(localStorage.getItem(BACKUP_KEY)) || 0;
  let days = null;
  if (last) {
    days = Math.floor((Date.now() - last) / 86400000);
    el.textContent = `最後のバックアップ：${days === 0 ? "今日" : `${days}日前`}`;
  } else {
    el.textContent = "最後のバックアップ：まだ一度もしていません";
  }
  // メモがあるのに、一度もしていないか7日以上あいていたら赤くする
  const needed = data.memos.length > 0 && (days === null || days >= BACKUP_WARN_DAYS);
  el.classList.toggle("warn", needed);
}

/** 全部のメモをファイルにして、共有（iPhone）かダウンロード（PC）で外に出す */
async function backup() {
  if (data.memos.length === 0) return showMessage("メモがまだ無いので、バックアップするものがありません。");

  const stamp = now(); // 2026-12-17 10:30
  const json = JSON.stringify({ app: "mendo-memo", version: 1, exported_at: stamp, ...data }, null, 2);
  const name = `mendo-memo-backup-${stamp.slice(0, 10)}-${stamp.slice(11).replace(":", "")}.json`;
  const file = new File([json], name, { type: "application/json" });

  // 指で操作する画面（iPhoneなど）で、ファイルの共有ができるなら共有画面を出す
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
    } catch (e) {
      if (e.name === "AbortError") return; // 共有画面を閉じただけ
      return showMessage("共有できませんでした。もう一度試してください。");
    }
  } else {
    // PCなどはダウンロードにする
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  localStorage.setItem(BACKUP_KEY, String(Date.now()));
  renderBackupStatus();
  showMessage(`💾 メモ ${data.memos.length} 件をバックアップしました（${name}）`);
}

/** ファイルの中身を確かめて、使えるメモだけの配列にする（ダメなら null） */
function readBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return null;
  }
  if (!obj || obj.app !== "mendo-memo" || !Array.isArray(obj.memos)) return null;
  return obj.memos.filter(
    (m) =>
      m &&
      Number.isInteger(m.id) &&
      typeof m.content === "string" && m.content.trim() !== "" &&
      typeof m.created_at === "string" &&
      STATUSES.includes(m.status) &&
      (m.done_at === null || m.done_at === undefined || typeof m.done_at === "string")
  );
}

/** 同じメモかどうかの目印（日時と内容が同じなら同じメモとみなす） */
const memoKey = (m) => `${m.created_at}\n${m.content}`;

/** ファイルを読んで、今のメモに無いものだけ足す */
async function restore(file) {
  const text = await file.text();
  const incoming = readBackup(text);
  if (incoming === null) {
    return showMessage("このファイルは、めんどくさいメモのバックアップではないようです。何も変えていません。");
  }

  const have = new Set(data.memos.map(memoKey));
  const seen = new Set();
  const toAdd = [];
  for (const m of [...incoming].sort((a, b) => a.id - b.id)) {
    const key = memoKey(m);
    if (have.has(key) || seen.has(key)) continue;
    seen.add(key);
    toAdd.push(m);
  }

  if (toAdd.length === 0) {
    return showMessage(`ファイルのメモ ${incoming.length} 件は、全部もうアプリに入っています。`);
  }
  const same = incoming.length - toAdd.length;
  const ok = confirm(
    `ファイルのメモ ${incoming.length} 件のうち、アプリに無い ${toAdd.length} 件を追加します。` +
      (same ? `\n（同じメモ ${same} 件はそのままにします）` : "") +
      `\n今のメモは消えません。よろしいですか？`
  );
  if (!ok) return;

  if (data.memos.length === 0) {
    // アプリが空なら、番号もファイルのまま戻す
    data.memos = toAdd.map((m) => ({ ...m, done_at: m.done_at ?? null }));
    data.nextId = Math.max(data.nextId, ...data.memos.map((m) => m.id + 1));
  } else {
    // すでにメモがあるときは、番号がぶつからないように新しい番号をつける
    for (const m of toAdd) {
      data.memos.push({ ...m, id: data.nextId, done_at: m.done_at ?? null });
      data.nextId += 1;
    }
  }
  saveData();
  render();
  showMessage(`📂 メモ ${toAdd.length} 件を復元しました。`);
}

$("backup-button").addEventListener("click", backup);
$("restore-button").addEventListener("click", () => $("restore-input").click());
$("restore-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = ""; // 同じファイルをもう一度選べるように
  if (file) await restore(file);
});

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
