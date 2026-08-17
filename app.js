/* =========================================
 * 网页备忘录 - 核心逻辑（含分类 / 智能分类 / 导入导出）
 * 数据存储在浏览器本地 (localStorage)
 * ========================================= */

const MEMO_KEY = "web_memos";
const CAT_KEY = "web_memos_categories";

// 默认分类及其匹配关键词
const DEFAULT_CATEGORIES = [
  { id: "cat_work", name: "工作", keywords: ["工作", "项目", "会议", "任务", "报告", "邮件", "客户", "汇报", "加班", "deadline", "需求", "上线"] },
  { id: "cat_study", name: "学习", keywords: ["学习", "复习", "课程", "考试", "笔记", "读书", "阅读", "知识", "背诵", "书"] },
  { id: "cat_life", name: "生活", keywords: ["生活", "家务", "做饭", "健身", "睡觉", "日常", "买菜", "锻炼", "休息"] },
  { id: "cat_shop", name: "购物", keywords: ["购物", "买", "购买", "淘宝", "京东", "下单", "清单", "超市", "付款"] },
  { id: "cat_idea", name: "灵感", keywords: ["灵感", "想法", "创意", "点子", "方案"] },
];

// 状态
let memos = loadJSON(MEMO_KEY, []);
let categories = loadJSON(CAT_KEY, null) || DEFAULT_CATEGORIES;
let currentFilter = "all";
let searchKeyword = "";
const memoListEl = document.getElementById("memoList");

/* ---------- 本地存储工具 ---------- */

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.error("读取 " + key + " 失败:", e);
    return fallback;
  }
}

function saveJSON(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.error("保存 " + key + " 失败:", e);
    showToast("保存失败：浏览器存储空间可能已满");
  }
}

function saveAll() {
  saveJSON(MEMO_KEY, memos);
  saveJSON(CAT_KEY, categories);
}

/* ---------- 基础工具 ---------- */

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function formatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  const date = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const time = pad(d.getHours()) + ":" + pad(d.getMinutes());
  return date + " " + time;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCategoryName(id) {
  if (!id) return "";
  const c = categories.find(function (x) { return x.id === id; });
  return c ? c.name : id;
}

// 时间戳 → datetime-local 输入框的值（YYYY-MM-DDTHH:mm）
function formatToLocalInput(ts) {
  const d = new Date(ts);
  const pad = function (n) { return String(n).padStart(2, "0"); };
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

// 卡片上的提醒标签
function buildRemindHtml(memo) {
  if (!memo.remindAt) return "";
  const overdue = memo.remindAt < Date.now();
  return '<div class="reminder' + (overdue ? " overdue" : "") + '">⏰ ' +
    formatTime(memo.remindAt) + (overdue ? "（已到期）" : "") + '</div>';
}

/* ---------- 智能分类（基于关键词） ---------- */

function smartClassify(memo) {
  const title = (memo.title || "").toLowerCase();
  const content = (memo.content || "").toLowerCase();
  let bestId = null;
  let bestScore = 0;

  categories.forEach(function (cat) {
    let score = 0;
    (cat.keywords || []).forEach(function (kw) {
      if (!kw) return;
      const lower = kw.toLowerCase();
      if (title.indexOf(lower) !== -1) score += 2;
      else if (content.indexOf(lower) !== -1) score += 1;
    });
    if (score > bestScore) {
      bestScore = score;
      bestId = cat.id;
    }
  });

  return bestScore > 0 ? bestId : null;
}

function smartClassifyAll() {
  let changed = 0;
  memos.forEach(function (m) {
    const newCat = smartClassify(m);
    if (newCat !== m.category) {
      m.category = newCat;
      changed++;
    }
  });
  saveAll();
  render();
  showToast(changed > 0 ? "✨ 已为 " + changed + " 条备忘录自动分类" : "✨ 所有备忘录已是最佳分类");
}

/* ---------- 渲染：分类筛选栏 ---------- */

function renderCategoryBar() {
  const bar = document.getElementById("categoryBar");
  const countOf = {};
  memos.forEach(function (m) {
    const key = m.category || "none";
    countOf[key] = (countOf[key] || 0) + 1;
  });
  function countNum(id) { return countOf[id] || 0; }

  let html = "";
  html += chip("all", "全部", memos.length, currentFilter === "all");
  html += chip("none", "未分类", countNum("none"), currentFilter === "none");
  categories.forEach(function (cat) {
    html += chip(cat.id, cat.name, countNum(cat.id), currentFilter === cat.id);
  });
  html += '<button class="cat-chip manage" id="manageCatBtn">⚙️ 管理分类</button>';
  bar.innerHTML = html;

  bar.querySelectorAll(".cat-chip[data-filter]").forEach(function (el) {
    el.addEventListener("click", function () {
      currentFilter = el.getAttribute("data-filter");
      renderCategoryBar();
      render();
    });
  });

  function chip(id, label, count, active) {
    const cls = active ? " active" : "";
    return '<button class="cat-chip' + cls + '" data-filter="' + id + '">' +
      escapeHtml(label) + '<span class="cat-count">' + count + '</span></button>';
  }
}

function renderCategoryOptions() {
  const sel = document.getElementById("memoCategory");
  const current = sel.value;
  sel.innerHTML = '<option value="">（未分类）</option>';
  categories.forEach(function (cat) {
    const opt = document.createElement("option");
    opt.value = cat.id;
    opt.textContent = cat.name;
    sel.appendChild(opt);
  });
  sel.value = current;
}

/* ---------- 渲染：备忘录列表 ---------- */

function render() {
  // 排序（最新更新在前）
  const sorted = memos.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });

  // 分类过滤
  let filtered = sorted;
  if (currentFilter === "none") {
    filtered = filtered.filter(function (m) { return !m.category; });
  } else if (currentFilter !== "all") {
    filtered = filtered.filter(function (m) { return m.category === currentFilter; });
  }

  // 搜索过滤
  if (searchKeyword) {
    const kw = searchKeyword.toLowerCase();
    filtered = filtered.filter(function (m) {
      return (m.title || "").toLowerCase().indexOf(kw) !== -1 ||
        (m.content || "").toLowerCase().indexOf(kw) !== -1;
    });
  }

  memoListEl.innerHTML = "";
  document.getElementById("emptyState").classList.toggle("hidden", filtered.length > 0);

  // 统计
  document.getElementById("statsBar").textContent = filtered.length === 0
    ? ""
    : "共 " + memos.length + " 条备忘录，当前显示 " + filtered.length + " 条";

  filtered.forEach(function (memo) {
    const card = document.createElement("div");
    card.className = "memo-card" + (memo.content ? "" : " no-content");
    const title = memo.title || "（无标题）";
    const content = memo.content || "（暂无内容）";
    const catName = getCategoryName(memo.category);
    const badge = catName ? escapeHtml(catName) : "未分类";
    const badgeCls = catName ? "" : " none";
    const remindHtml = buildRemindHtml(memo);

    card.innerHTML =
      '<div class="memo-card-top">' +
        '<div class="memo-card-title">' + escapeHtml(title) + '</div>' +
        '<span class="memo-badge' + badgeCls + '">' + badge + '</span>' +
      '</div>' +
      '<div class="memo-card-content">' + escapeHtml(content) + '</div>' +
      remindHtml +
      '<div class="memo-card-footer">' +
        '<span class="memo-card-time">' + formatTime(memo.updatedAt) + '</span>' +
        '<div class="memo-card-actions">' +
          '<button class="icon-btn edit" title="编辑" data-id="' + memo.id + '">✏️</button>' +
          '<button class="icon-btn delete" title="删除" data-id="' + memo.id + '">🗑️</button>' +
        '</div>' +
      '</div>';
    memoListEl.appendChild(card);
  });
}

/* ---------- 弹窗控制 ---------- */

function openModal(memo) {
  renderCategoryOptions();
  document.getElementById("modalTitle").textContent = memo ? "编辑备忘录" : "新建备忘录";
  document.getElementById("editingId").value = memo ? memo.id : "";
  document.getElementById("memoTitle").value = memo ? memo.title : "";
  document.getElementById("memoCategory").value = memo && memo.category ? memo.category : "";
  document.getElementById("memoContent").value = memo ? memo.content : "";
  document.getElementById("memoRemindAt").value =
    memo && memo.remindAt ? formatToLocalInput(memo.remindAt) : "";
  document.getElementById("modalOverlay").classList.remove("hidden");
  document.getElementById("memoTitle").focus();
}

function closeModal() {
  document.getElementById("modalOverlay").classList.add("hidden");
}

/* ---------- 新增 / 编辑 ---------- */

function saveMemoFromModal() {
  const id = document.getElementById("editingId").value;
  const title = document.getElementById("memoTitle").value.trim();
  const category = document.getElementById("memoCategory").value;
  const content = document.getElementById("memoContent").value.trim();
  const remindRaw = document.getElementById("memoRemindAt").value;
  let remindAt = remindRaw ? new Date(remindRaw).getTime() : null;

  // 提醒时间校验
  if (remindAt && remindAt <= Date.now()) {
    showToast("⏰ 提醒时间已过，将立即提醒");
  }

  if (id) {
    const memo = memos.find(function (m) { return m.id === id; });
    if (memo) {
      memo.title = title;
      memo.category = category;
      memo.content = content;
      memo.remindAt = remindAt;
      memo.updatedAt = Date.now();
    }
  } else {
    memos.push({
      id: generateId(),
      title: title,
      category: category,
      content: content,
      remindAt: remindAt,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  // 若设置了提醒且允许，则请求浏览器通知权限
  if (remindAt && "Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }

  saveAll();
  renderCategoryBar();
  render();
  closeModal();
}

/* ---------- 删除 ---------- */

function deleteMemo(id) {
  if (!window.confirm("确定要删除这条备忘录吗？")) return;
  memos = memos.filter(function (m) { return m.id !== id; });
  saveAll();
  renderCategoryBar();
  render();
}

/* ---------- 分类管理 ---------- */

function openCatManager() {
  renderCatList();
  document.getElementById("catOverlay").classList.remove("hidden");
}

function closeCatManager() {
  document.getElementById("catOverlay").classList.add("hidden");
}

function renderCatList() {
  const list = document.getElementById("catList");
  list.innerHTML = "";
  categories.forEach(function (cat) {
    const item = document.createElement("div");
    item.className = "cat-item";
    const kwText = (cat.keywords || []).join(", ");
    item.innerHTML =
      '<span class="cat-item-name">' + escapeHtml(cat.name) + '</span>' +
      '<input class="keyword-editor" data-id="' + cat.id + '" placeholder="关键词，用逗号分隔" value="' +
        escapeHtml(kwText) + '">' +
      '<button class="icon-btn delete-cat" title="删除分类" data-id="' + cat.id + '">🗑️</button>';
    list.appendChild(item);
  });

  // 关键词编辑：失焦时保存
  list.querySelectorAll(".keyword-editor").forEach(function (input) {
    input.addEventListener("change", function () {
      const cat = categories.find(function (c) { return c.id === input.getAttribute("data-id"); });
      if (!cat) return;
      cat.keywords = input.value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
      saveAll();
      renderCategoryBar();
      showToast("关键词已保存");
    });
  });

  // 删除分类：将该分类下的备忘录设为未分类
  list.querySelectorAll(".delete-cat").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const id = btn.getAttribute("data-id");
      const cat = categories.find(function (c) { return c.id === id; });
      if (!cat) return;
      if (!window.confirm("确定删除分类「" + cat.name + "」吗？该分类下的备忘录将变为未分类。")) return;
      categories = categories.filter(function (c) { return c.id !== id; });
      memos.forEach(function (m) {
        if (m.category === id) m.category = "";
      });
      if (currentFilter === id) currentFilter = "all";
      saveAll();
      renderCatList();
      renderCategoryBar();
      render();
    });
  });
}

function addCategory() {
  const nameInput = document.getElementById("newCatName");
  const name = nameInput.value.trim();
  if (!name) {
    showToast("请输入分类名称");
    return;
  }
  if (categories.some(function (c) { return c.name === name; })) {
    showToast("已存在同名分类");
    return;
  }
  categories.push({ id: "cat_" + generateId(), name: name, keywords: [] });
  nameInput.value = "";
  saveAll();
  renderCatList();
  renderCategoryBar();
  renderCategoryOptions();
  showToast("已添加分类「" + name + "」");
}

/* ---------- 导出 / 导入 ---------- */

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type: type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportData(format) {
  const date = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      categories: categories,
      memos: memos
    };
    downloadFile("备忘录备份_" + date + ".json", JSON.stringify(data, null, 2), "application/json");
    showToast("已导出 JSON 文件（可再次导入）");
  } else if (format === "txt") {
    let txt = "📝 网页备忘录导出\n导出时间：" + new Date().toLocaleString() + "\n";
    txt += "=".repeat(40) + "\n\n";
    const sorted = memos.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    sorted.forEach(function (m, i) {
      txt += "【" + (i + 1) + "】" + (m.title || "（无标题）") + "\n";
      txt += "分类：" + (getCategoryName(m.category) || "未分类") + "\n";
      txt += "时间：" + formatTime(m.updatedAt) + "\n";
      txt += "内容：\n" + (m.content || "（无内容）") + "\n";
      txt += "-".repeat(40) + "\n\n";
    });
    downloadFile("备忘录_" + date + ".txt", txt, "text/plain;charset=utf-8");
    showToast("已导出 TXT 文本文件");
  }
}

function handleImportFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = JSON.parse(e.target.result);
      if (!data || !Array.isArray(data.memos)) {
        throw new Error("格式不正确");
      }
      const existIds = new Set();
      memos.forEach(function (m) { existIds.add(m.id); });
      let added = 0;
      data.memos.forEach(function (m) {
        if (m && m.id && !existIds.has(m.id)) {
          memos.push(m);
          existIds.add(m.id);
          added++;
        }
      });
      if (Array.isArray(data.categories)) {
        const catIds = new Set();
        categories.forEach(function (c) { catIds.add(c.id); });
        data.categories.forEach(function (c) {
          if (c && c.id && !catIds.has(c.id)) {
            categories.push(c);
            catIds.add(c.id);
          }
        });
      }
      saveAll();
      renderCategoryBar();
      renderCategoryOptions();
      render();
      showToast(added > 0 ? "✅ 导入成功，新增 " + added + " 条备忘录" : "✅ 导入完成，没有新增备忘录（可能已存在）");
    } catch (err) {
      showToast("❌ 导入失败：文件不是有效的备忘录 JSON");
      console.error(err);
    }
  };
  reader.readAsText(file);
}

/* ---------- 消息提示 ---------- */

let toastTimer = null;
function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 2200);
}

/* ---------- 事件绑定 ---------- */

document.getElementById("addBtn").addEventListener("click", function () { openModal(null); });

document.getElementById("saveBtn").addEventListener("click", saveMemoFromModal);
document.getElementById("cancelBtn").addEventListener("click", closeModal);
document.getElementById("modalOverlay").addEventListener("click", function (e) {
  if (e.target === e.currentTarget) closeModal();
});

// 智能分类
document.getElementById("smartBtn").addEventListener("click", smartClassifyAll);

// 分类管理
document.addEventListener("click", function (e) {
  if (e.target && e.target.id === "manageCatBtn") openCatManager();
});
document.getElementById("catCloseBtn").addEventListener("click", closeCatManager);
document.getElementById("addCatBtn").addEventListener("click", addCategory);
document.getElementById("catOverlay").addEventListener("click", function (e) {
  if (e.target === e.currentTarget) closeCatManager();
});

// 导入
document.getElementById("importBtn").addEventListener("click", function () {
  document.getElementById("importFile").click();
});
document.getElementById("importFile").addEventListener("change", function (e) {
  handleImportFile(e.target.files[0]);
  e.target.value = "";
});

// 导出
document.getElementById("exportBtn").addEventListener("click", function () {
  document.getElementById("exportOverlay").classList.remove("hidden");
});
document.getElementById("exportCloseBtn").addEventListener("click", function () {
  document.getElementById("exportOverlay").classList.add("hidden");
});
document.querySelectorAll(".export-opt").forEach(function (btn) {
  btn.addEventListener("click", function () {
    exportData(btn.getAttribute("data-format"));
    document.getElementById("exportOverlay").classList.add("hidden");
  });
});

// 搜索
document.getElementById("searchInput").addEventListener("input", function (e) {
  searchKeyword = e.target.value.trim();
  render();
});

// 列表事件委托（编辑 / 删除）
memoListEl.addEventListener("click", function (e) {
  const btn = e.target.closest("button");
  if (!btn) return;
  const id = btn.getAttribute("data-id");
  if (btn.classList.contains("edit")) {
    const memo = memos.find(function (m) { return m.id === id; });
    if (memo) openModal(memo);
  } else if (btn.classList.contains("delete")) {
    deleteMemo(id);
  }
});

// ESC 关闭弹窗
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") {
    closeModal();
    closeCatManager();
    closeReminderPopup();
    document.getElementById("exportOverlay").classList.add("hidden");
  }
});

/* ---------- 提醒引擎 ---------- */

const firedReminders = {};

function checkReminders() {
  const now = Date.now();
  memos.forEach(function (m) {
    if (m.remindAt && m.remindAt <= now && firedReminders[m.id] !== m.remindAt) {
      firedReminders[m.id] = m.remindAt;
      fireReminder(m);
    }
  });
}

function fireReminder(memo) {
  showReminderPopup(memo);
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const n = new Notification("⏰ 备忘录提醒：" + (memo.title || "未命名"), {
        body: memo.content ? memo.content.slice(0, 80) : "",
        tag: memo.id
      });
      n.onclick = function () { window.focus(); n.close(); };
    } catch (e) { console.error(e); }
  }
  beep();
}

function showReminderPopup(memo) {
  document.getElementById("remindTitle").textContent = memo.title || "（无标题）";
  document.getElementById("remindBody").textContent = memo.content || "（无内容）";
  document.getElementById("remindOverlay").classList.remove("hidden");
}

function closeReminderPopup() {
  document.getElementById("remindOverlay").classList.add("hidden");
}

document.getElementById("remindOkBtn").addEventListener("click", closeReminderPopup);
document.getElementById("remindOverlay").addEventListener("click", function (e) {
  if (e.target === e.currentTarget) closeReminderPopup();
});

// 提示音
let audioCtx = null;
function beep() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.value = 880;
    gain.gain.value = 0.2;
    osc.start();
    setTimeout(function () { osc.stop(); }, 400);
  } catch (e) { /* 忽略声音错误 */ }
}

// 每 10 秒检查一次提醒
setInterval(checkReminders, 10000);
checkReminders();

/* ---------- 初始化 ---------- */
renderCategoryBar();
render();
