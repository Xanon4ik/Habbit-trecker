(() => {
  "use strict";

  const THEME_KEY = "habitTracker_theme";
  const CUSTOM_UI_KEY = "habitTracker_customUi_v1";
  const SIDEBAR_WIDTH_KEY = "habitTracker_sidebarWidth";
  const SIDEBAR_HIDDEN_KEY = "habitTracker_sidebarHidden";
  const PHONE_MODE_KEY = "habitTracker_phoneMode";
  const CHART_PREFS_KEY = "habitTracker_chartPrefs_v1";
  const HABITS_STORAGE_KEY = "habitTracker_habits_v1";

  let habits = [];
  let expandAll = false;
  let pendingEntryState = "done";
  let justIgnitedHabitId = null;
  let draggedHabitId = null;
  let activeView = "habits"; // "habits" | "grafic"
  const blockViewMonth = new Map(); // habitId -> { year, month, expanded }
  const observers = [];

  const els = {
    appLayout: document.querySelector(".app-layout"),
    sidebar: document.getElementById("sidebar"),
    sidebarResizer: document.getElementById("sidebarResizer"),
    toggleSidebarBtn: document.getElementById("toggleSidebarBtn"),
    topNewHabitBtn: document.getElementById("topNewHabitBtn"),
    quickViewSwitchBtn: document.getElementById("quickViewSwitchBtn"),
    collapseSidebarBtn: document.getElementById("collapseSidebarBtn"),
    sidebarWidthSlider: document.getElementById("sidebarWidthSlider"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    settingsToggleBtn: document.getElementById("settingsToggleBtn"),
    settingsModal: document.getElementById("settingsModal"),
    closeSettingsModalBtn: document.getElementById("closeSettingsModalBtn"),
    customizeTargetSelect: document.getElementById("customizeTargetSelect"),
    customizeColorPicker: document.getElementById("customizeColorPicker"),
    customizeResetBtn: document.getElementById("customizeResetBtn"),
    newHabitBtn: document.getElementById("newHabitBtn"),
    searchInput: document.getElementById("searchInput"),
    habitCountLabel: document.getElementById("habitCountLabel"),
    sidebarHabitList: document.getElementById("sidebarHabitList"),
    todayDateDisplay: document.getElementById("todayDateDisplay"),
    expandAllBtn: document.getElementById("expandAllBtn"),
    phoneModeBtn: document.getElementById("phoneModeBtn"),
    installAppBtn: document.getElementById("installAppBtn"),
    habitBlocksContainer: document.getElementById("habitBlocksContainer"),
    habitsNavBtn: document.getElementById("habitsNavBtn"),
    graficNavBtn: document.getElementById("graficNavBtn"),
    graficView: document.getElementById("graficView"),
    restoreChartsBar: document.getElementById("restoreChartsBar"),
    restoreChartsBtn: document.getElementById("restoreChartsBtn"),
    habitProgressBars: document.getElementById("habitProgressBars"),
    perHabitChartsGrid: document.getElementById("perHabitChartsGrid"),

    chartSettingsModal: document.getElementById("chartSettingsModal"),
    closeChartSettingsBtn: document.getElementById("closeChartSettingsBtn"),
    cancelChartSettingsBtn: document.getElementById("cancelChartSettingsBtn"),
    chartSettingsForm: document.getElementById("chartSettingsForm"),
    chartSettingsKeyInput: document.getElementById("chartSettingsKeyInput"),
    chartSettingsNameInput: document.getElementById("chartSettingsNameInput"),
    chartSettingsTypeInput: document.getElementById("chartSettingsTypeInput"),
    chartSettingsDaysInput: document.getElementById("chartSettingsDaysInput"),
    chartSettingsColorInput: document.getElementById("chartSettingsColorInput"),
    chartSettingsRemoveBtn: document.getElementById("chartSettingsRemoveBtn"),
    noHabitState: document.getElementById("noHabitState"),
    emptyAddBtn: document.getElementById("emptyAddBtn"),

    habitModal: document.getElementById("habitModal"),
    habitModalTitle: document.getElementById("habitModalTitle"),
    closeHabitModalBtn: document.getElementById("closeHabitModalBtn"),
    cancelHabitModalBtn: document.getElementById("cancelHabitModalBtn"),
    habitForm: document.getElementById("habitForm"),
    habitIdInput: document.getElementById("habitIdInput"),
    habitNameInput: document.getElementById("habitNameInput"),
    habitDescInput: document.getElementById("habitDescInput"),
    habitTypeInput: document.getElementById("habitTypeInput"),
    habitStartInput: document.getElementById("habitStartInput"),
    habitFreqModeInput: document.getElementById("habitFreqModeInput"),
    customDaysRow: document.getElementById("customDaysRow"),
    habitEmojiInput: document.getElementById("habitEmojiInput"),
    emojiQuickGrid: document.getElementById("emojiQuickGrid"),
    habitColorPicker: document.getElementById("habitColorPicker"),
    habitColorHex: document.getElementById("habitColorHex"),

    entryModal: document.getElementById("entryModal"),
    closeEntryModalBtn: document.getElementById("closeEntryModalBtn"),
    cancelEntryModalBtn: document.getElementById("cancelEntryModalBtn"),
    entryForm: document.getElementById("entryForm"),
    entryHabitIdInput: document.getElementById("entryHabitIdInput"),
    entryDateInput: document.getElementById("entryDateInput"),
    entryDateLabel: document.getElementById("entryDateLabel"),
    entryStateChoices: document.getElementById("entryStateChoices"),
    entryNoteInput: document.getElementById("entryNoteInput"),

    toast: document.getElementById("toast"),
  };

  function toDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getViewState(habitId) {
    if (!blockViewMonth.has(habitId)) {
      const now = new Date();
      blockViewMonth.set(habitId, {
        year: now.getFullYear(),
        month: now.getMonth(),
        expanded: expandAll,
      });
    }
    return blockViewMonth.get(habitId);
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2300);
  }

  function readStoredHabits() {
    try {
      const value = JSON.parse(localStorage.getItem(HABITS_STORAGE_KEY) || "{}");
      return { nextId: Number(value.nextId) || 1, habits: Array.isArray(value.habits) ? value.habits : [] };
    } catch {
      return { nextId: 1, habits: [] };
    }
  }

  function writeStoredHabits(database) {
    localStorage.setItem(HABITS_STORAGE_KEY, JSON.stringify(database));
  }

  function dateFromKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function addCalendarDay(date, amount) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
  }

  function calculateStats(habit) {
    const today = dateFromKey(toDateKey(new Date()));
    const todayKey = toDateKey(today);
    const entryMap = new Map((habit.entries || []).map((entry) => [entry.date, entry]));
    const todayState = entryMap.get(todayKey)?.state || null;
    let start = dateFromKey(habit.start_date || todayKey);
    if (start > today) start = today;
    for (const entry of entryMap.values()) {
      const entryDate = dateFromKey(entry.date);
      if (entryDate < start) start = entryDate;
    }

    const getStreaks = (days, states, currentState) => {
      let current = 0;
      let cursor = currentState === "done" ? today : currentState == null || currentState === "skipped" ? addCalendarDay(today, -1) : null;
      while (cursor && cursor >= start) {
        const state = states.get(toDateKey(cursor))?.state;
        const weekday = (cursor.getDay() + 6) % 7;
        if (state === "done") {
          current += 1;
          cursor = addCalendarDay(cursor, -1);
        } else if (state === "skipped" || (state == null && !days.has(weekday))) {
          cursor = addCalendarDay(cursor, -1);
        } else break;
      }
      let longest = 0;
      let running = 0;
      for (let scan = start; scan <= today; scan = addCalendarDay(scan, 1)) {
        const state = states.get(toDateKey(scan))?.state;
        const weekday = (scan.getDay() + 6) % 7;
        if (state === "done") {
          running += 1;
          longest = Math.max(longest, running);
        } else if (state === "skipped" || (state == null && !days.has(weekday))) {
          // Skipped and unscheduled days do not break a streak.
        } else running = 0;
      }
      return [current, Math.max(longest, current)];
    };

    if (habit.type === "quit") {
      const effective = new Map(entryMap);
      for (let scan = start; scan <= today; scan = addCalendarDay(scan, 1)) {
        const key = toDateKey(scan);
        if (!effective.has(key)) effective.set(key, { date: key, state: "done", note: "" });
      }
      const effectiveToday = effective.get(todayKey)?.state || todayState;
      const relapses = [...effective.values()]
        .filter((entry) => entry.state === "relapse" && dateFromKey(entry.date) <= today)
        .sort((a, b) => a.date.localeCompare(b.date));
      const [current, longest] = getStreaks(new Set([0, 1, 2, 3, 4, 5, 6]), effective, effectiveToday);
      const cleanDays = [...effective.values()].filter((entry) => entry.state === "done" && dateFromKey(entry.date) <= today).length;
      const totalDays = Math.max(1, Math.round((today - start) / 86400000) + 1);
      return {
        type: "quit", today_state: effectiveToday, current_streak: current, longest_streak: longest,
        total_clean_days: cleanDays, relapse_count: relapses.length,
        relapses: relapses.reverse().map(({ date, note }) => ({ date, note })),
        completion_rate: Math.round((cleanDays / totalDays) * 100),
        summary_badge: `🛡️ ${current}d clean`, summary_sub: `${relapses.length} relapses`,
      };
    }

    const days = new Set(habit.frequency?.days || [0, 1, 2, 3, 4, 5, 6]);
    const [current, longest] = getStreaks(days, entryMap, todayState);
    const rate = (windowStart) => {
      let scheduled = 0;
      let done = 0;
      for (let scan = windowStart; scan <= today; scan = addCalendarDay(scan, 1)) {
        const state = entryMap.get(toDateKey(scan))?.state;
        if (days.has((scan.getDay() + 6) % 7) && state !== "skipped") {
          scheduled += 1;
          if (state === "done") done += 1;
        }
      }
      return scheduled ? Math.round((done / scheduled) * 100) : 0;
    };
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthRate = rate(start > monthStart ? start : monthStart);
    return {
      type: "build", today_state: todayState, current_streak: current, longest_streak: longest,
      total_completed: [...entryMap.values()].filter((entry) => entry.state === "done").length,
      completion_rate: rate(start), month_rate: monthRate,
      summary_badge: `🔥 ${current}d`, summary_sub: `✅ ${monthRate}% this month`,
    };
  }

  async function api(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const database = readStoredHabits();
    if (url === "/api/habits" && method === "GET") {
      const sorted = database.habits.slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
      return { habits: sorted.map((habit) => ({ ...habit, stats: calculateStats(habit) })) };
    }
    if (url === "/api/habits/reorder" && method === "POST") {
      const order = new Map((body.ids || []).map((id, index) => [Number(id), index]));
      database.habits.forEach((habit) => { habit.sort_order = order.get(habit.id) ?? habit.sort_order ?? 0; });
      writeStoredHabits(database);
      return { ok: true };
    }
    if (url === "/api/habits" && method === "POST") {
      if (!String(body.name || "").trim()) throw new Error("Habit name cannot be empty.");
      const habit = { ...body, id: database.nextId++, name: body.name.trim(), description: body.description || "", entries: [], sort_order: database.habits.length, created_at: new Date().toISOString() };
      database.habits.push(habit);
      writeStoredHabits(database);
      return { habit: { ...habit, stats: calculateStats(habit) } };
    }
    const entryMatch = url.match(/^\/api\/habits\/(\d+)\/entries$/);
    if (entryMatch && method === "POST") {
      const habit = database.habits.find((item) => item.id === Number(entryMatch[1]));
      if (!habit) throw new Error("Habit not found.");
      const index = habit.entries.findIndex((entry) => entry.date === body.date);
      if (!body.state) {
        if (index >= 0) habit.entries.splice(index, 1);
      } else {
        const entry = { date: body.date, state: body.state.toLowerCase(), note: String(body.note || "").trim() };
        if (index >= 0) habit.entries[index] = entry;
        else habit.entries.push(entry);
      }
      writeStoredHabits(database);
      return { entries: habit.entries, stats: calculateStats(habit) };
    }
    const habitMatch = url.match(/^\/api\/habits\/(\d+)$/);
    if (habitMatch) {
      const id = Number(habitMatch[1]);
      const index = database.habits.findIndex((item) => item.id === id);
      if (index < 0) throw new Error("Habit not found.");
      if (method === "DELETE") {
        database.habits.splice(index, 1);
        writeStoredHabits(database);
        return { deleted: true };
      }
      if (method === "PUT") {
        database.habits[index] = { ...database.habits[index], ...body, id };
        writeStoredHabits(database);
        return { habit: { ...database.habits[index], stats: calculateStats(database.habits[index]) } };
      }
    }
    throw new Error("Unsupported local operation.");
  }

  // Theme (Dark default) & Top Customize UI Menu (Background, Toolbar/Sidebar, New Habit Button)
  function loadCustomUi() {
    try {
      return JSON.parse(localStorage.getItem(CUSTOM_UI_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function applyCustomUi() {
    const cfg = loadCustomUi();
    const root = document.documentElement.style;
    if (cfg.bg) root.setProperty("--bg", cfg.bg);
    else root.removeProperty("--bg");

    if (cfg.surface) root.setProperty("--surface", cfg.surface);
    else root.removeProperty("--surface");

    if (cfg.btn) root.setProperty("--btn-new-bg", cfg.btn);
    else root.removeProperty("--btn-new-bg");
  }

  function syncCustomizePicker() {
    const cfg = loadCustomUi();
    const target = els.customizeTargetSelect.value;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const defaults = {
      bg: isDark ? "#0b1020" : "#f1f5f9",
      surface: isDark ? "#121a2e" : "#ffffff",
      btn: isDark ? "#6366f1" : "#4f46e5",
    };
    els.customizeColorPicker.value = (cfg[target] || defaults[target]).toLowerCase();
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    els.themeToggleBtn.textContent = theme === "dark" ? "☀️ Light Mode" : "🌙 Dark Mode";
    localStorage.setItem(THEME_KEY, theme);
    syncCustomizePicker();
  }

  applyCustomUi();
  applyTheme(localStorage.getItem(THEME_KEY) || "dark");

  els.themeToggleBtn.addEventListener("click", () => {
    const curr = document.documentElement.getAttribute("data-theme");
    applyTheme(curr === "dark" ? "light" : "dark");
  });

  function openSettingsModal() {
    syncCustomizePicker();
    els.settingsModal.classList.remove("hidden");
  }

  function closeSettingsModal() {
    els.settingsModal.classList.add("hidden");
  }

  els.settingsToggleBtn.addEventListener("click", openSettingsModal);
  els.closeSettingsModalBtn.addEventListener("click", closeSettingsModal);
  els.settingsModal.addEventListener("click", (e) => {
    if (e.target === els.settingsModal) closeSettingsModal();
  });

  els.customizeTargetSelect.addEventListener("change", syncCustomizePicker);

  els.customizeColorPicker.addEventListener("input", (e) => {
    const cfg = loadCustomUi();
    cfg[els.customizeTargetSelect.value] = e.target.value;
    localStorage.setItem(CUSTOM_UI_KEY, JSON.stringify(cfg));
    applyCustomUi();
  });

  els.customizeResetBtn.addEventListener("click", () => {
    localStorage.removeItem(CUSTOM_UI_KEY);
    localStorage.removeItem(SIDEBAR_WIDTH_KEY);
    localStorage.removeItem(SIDEBAR_HIDDEN_KEY);
    applyCustomUi();
    applySidebarHidden(false);
    applySidebarWidth(window.innerWidth <= 600 ? 128 : 270, false);
    syncCustomizePicker();
    showToast("Interface reset");
  });

  // Sidebar Hide/Show & Thin/Wide Resize (Desktop & Mobile)
  function applySidebarWidth(px, persist = true) {
    const clamped = Math.max(72, Math.min(360, Number(px) || 270));
    els.appLayout.style.setProperty("--sidebar-width", `${clamped}px`);
    els.appLayout.classList.toggle("sidebar-thin", clamped <= 110);
    if (els.sidebarWidthSlider) els.sidebarWidthSlider.value = String(clamped);
    if (persist) localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clamped));
  }

  function applySidebarHidden(hidden) {
    els.appLayout.classList.toggle("sidebar-hidden", hidden);
    if (els.toggleSidebarBtn) {
      els.toggleSidebarBtn.textContent = hidden ? "☰ Show Menu" : "☰ Hide Menu";
    }
    localStorage.setItem(SIDEBAR_HIDDEN_KEY, hidden ? "1" : "0");
  }

  const savedWidth = localStorage.getItem(SIDEBAR_WIDTH_KEY);
  if (savedWidth) {
    applySidebarWidth(Number(savedWidth), false);
  } else {
    applySidebarWidth(window.innerWidth <= 600 ? 128 : 270, false);
  }
  applySidebarHidden(localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "1");

  els.toggleSidebarBtn?.addEventListener("click", () => {
    const isHidden = els.appLayout.classList.contains("sidebar-hidden");
    applySidebarHidden(!isHidden);
  });

  els.collapseSidebarBtn?.addEventListener("click", () => applySidebarHidden(true));

  els.sidebarWidthSlider?.addEventListener("input", (e) => {
    applySidebarHidden(false);
    applySidebarWidth(e.target.value, true);
  });

  document.querySelectorAll("[data-menu-width]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applySidebarHidden(false);
      applySidebarWidth(btn.dataset.menuWidth, true);
    });
  });

  // Drag resizer on desktop
  if (els.sidebarResizer) {
    let dragging = false;
    els.sidebarResizer.addEventListener("mousedown", (e) => {
      dragging = true;
      els.sidebarResizer.classList.add("dragging");
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      applySidebarWidth(e.clientX, true);
    });
    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      els.sidebarResizer.classList.remove("dragging");
    });
  }

  function clearObservers() {
    while (observers.length) {
      observers.pop().disconnect();
    }
  }

  function observeCalendarShape(calEl, badgeEl, expanded) {
    const update = () => {
      const rect = calEl.getBoundingClientRect();
      const isWide = expanded || rect.width >= 600;
      calEl.classList.toggle("wide-cells", isWide);
      badgeEl.textContent = isWide ? "Rectangle" : "Square";
    };
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(calEl);
      observers.push(ro);
    }
    requestAnimationFrame(update);
  }

  async function loadHabits() {
    const data = await api("/api/habits");
    habits = data.habits || [];
    renderAll();
  }

  function getFilteredHabits() {
    const q = els.searchInput.value.trim().toLowerCase();
    if (!q) return habits;
    return habits.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        (h.description || "").toLowerCase().includes(q)
    );
  }

  function renderSidebar(list) {
    els.habitCountLabel.textContent = String(list.length);
    els.sidebarHabitList.innerHTML = "";

    for (const h of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sidebar-item";
      btn.style.setProperty("--habit-color", h.color);
      btn.addEventListener("click", () => {
        if (activeView !== "habits") setActiveView("habits");
        const block = document.getElementById(`habit-block-${h.id}`);
        if (block) {
          block.scrollIntoView({ behavior: "smooth", block: "center" });
          block.classList.add("highlight");
          setTimeout(() => block.classList.remove("highlight"), 1200);
        }
      });

      const left = document.createElement("div");
      left.className = "sidebar-item-left";
      const dot = document.createElement("span");
      dot.className = "color-dot";
      const emoji = document.createElement("span");
      emoji.className = "sidebar-emoji";
      emoji.textContent = h.emoji;
      const name = document.createElement("span");
      name.className = "sidebar-name";
      name.textContent = h.name;
      left.append(dot, emoji, name);

      const meta = document.createElement("span");
      meta.className = "sidebar-meta";
      meta.textContent = h.stats.summary_badge;

      btn.append(left, meta);
      els.sidebarHabitList.appendChild(btn);
    }
  }

  function getMonthRate(habit, year, month) {
    const today = new Date();
    const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);
    if (monthStart > todayMid) return 0;

    const winEnd = monthEnd < todayMid ? monthEnd : todayMid;
    const [sy, sm, sd] = (habit.start_date || toDateKey(todayMid)).split("-").map(Number);
    let effectiveStart = new Date(sy, sm - 1, sd);

    const entryMap = new Map(habit.entries.map((e) => [e.date, e.state]));
    for (const key of entryMap.keys()) {
      const [ey, em, ed] = key.split("-").map(Number);
      const edate = new Date(ey, em - 1, ed);
      if (edate < effectiveStart) effectiveStart = edate;
    }

    const winStart = effectiveStart > monthStart ? effectiveStart : monthStart;
    if (winStart > winEnd) return 0;

    const scheduledDays = new Set(habit.frequency?.days || [0, 1, 2, 3, 4, 5, 6]);
    let scheduled = 0;
    let done = 0;
    const cur = new Date(winStart.getFullYear(), winStart.getMonth(), winStart.getDate());

    while (cur <= winEnd) {
      const jsDay = cur.getDay(); // 0=Sun..6=Sat
      const pyWeekday = (jsDay + 6) % 7; // 0=Mon..6=Sun
      const key = toDateKey(cur);
      const rawSt = entryMap.get(key);
      const st =
        habit.type === "quit" && !rawSt && key <= toDateKey(todayMid)
          ? "done"
          : rawSt;
      if (scheduledDays.has(pyWeekday) && st !== "skipped") {
        scheduled += 1;
        if (st === "done") done += 1;
      }
      cur.setDate(cur.getDate() + 1);
    }

    return scheduled === 0 ? 0 : Math.round((done / scheduled) * 100);
  }

  async function persistHabitOrder() {
    try {
      await api("/api/habits/reorder", {
        method: "POST",
        body: JSON.stringify({ ids: habits.map((h) => h.id) }),
      });
    } catch (err) {
      showToast(err.message);
    }
  }

  async function moveHabit(habitId, delta) {
    const idx = habits.findIndex((h) => h.id === habitId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= habits.length) return;
    const [item] = habits.splice(idx, 1);
    habits.splice(nextIdx, 0, item);
    renderAll();
    await persistHabitOrder();
  }

  function buildBlockElement(habit) {
    const vs = getViewState(habit.id);
    const block = document.createElement("article");
    block.id = `habit-block-${habit.id}`;
    block.className = `habit-block${vs.expanded ? " expanded" : ""}`;
    block.style.setProperty("--habit-color", habit.color);
    block.draggable = true;

    block.addEventListener("dragstart", (e) => {
      if (e.target.closest("button, input, select")) {
        e.preventDefault();
        return;
      }
      draggedHabitId = habit.id;
      block.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    block.addEventListener("dragend", () => {
      draggedHabitId = null;
      block.classList.remove("dragging");
      document.querySelectorAll(".habit-block.drag-over").forEach((el) => el.classList.remove("drag-over"));
    });
    block.addEventListener("dragover", (e) => {
      if (draggedHabitId === null || draggedHabitId === habit.id) return;
      e.preventDefault();
      block.classList.add("drag-over");
    });
    block.addEventListener("dragleave", () => {
      block.classList.remove("drag-over");
    });
    block.addEventListener("drop", async (e) => {
      e.preventDefault();
      block.classList.remove("drag-over");
      if (draggedHabitId === null || draggedHabitId === habit.id) return;
      const fromIdx = habits.findIndex((h) => h.id === draggedHabitId);
      const toIdx = habits.findIndex((h) => h.id === habit.id);
      if (fromIdx < 0 || toIdx < 0) return;
      const [moved] = habits.splice(fromIdx, 1);
      habits.splice(toIdx, 0, moved);
      renderAll();
      await persistHabitOrder();
    });

    // Header
    const header = document.createElement("div");
    header.className = "block-header";

    const identity = document.createElement("div");
    identity.className = "block-identity";
    const emojiEl = document.createElement("div");
    emojiEl.className = "block-emoji";
    emojiEl.textContent = habit.emoji;

    const textCol = document.createElement("div");
    const titleRow = document.createElement("div");
    titleRow.className = "block-title-row";
    const title = document.createElement("h3");
    title.className = "block-title";
    title.textContent = habit.name;
    const typeBadge = document.createElement("span");
    typeBadge.className = "type-badge";
    typeBadge.textContent = habit.type === "quit" ? "Quit / Abstain" : "Build / Maintain";
    titleRow.append(title, typeBadge);
    textCol.appendChild(titleRow);

    if (habit.description) {
      const desc = document.createElement("p");
      desc.className = "block-desc";
      desc.textContent = habit.description;
      textCol.appendChild(desc);
    }
    identity.append(emojiEl, textCol);

    const actions = document.createElement("div");
    actions.className = "block-actions";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "btn btn-ghost btn-sm move-btn";
    upBtn.title = "Move up / left";
    upBtn.textContent = "▲";
    upBtn.addEventListener("click", () => moveHabit(habit.id, -1));

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "btn btn-ghost btn-sm move-btn";
    downBtn.title = "Move down / right";
    downBtn.textContent = "▼";
    downBtn.addEventListener("click", () => moveHabit(habit.id, 1));

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-ghost btn-sm";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openHabitModal(habit));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger-ghost btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async () => {
      if (!confirm(`Delete "${habit.name}" and all its entries?`)) return;
      try {
        await api(`/api/habits/${habit.id}`, { method: "DELETE" });
        blockViewMonth.delete(habit.id);
        showToast("Habit deleted");
        await loadHabits();
      } catch (err) {
        showToast(err.message);
      }
    });
    actions.append(upBtn, downBtn, editBtn, delBtn);
    header.append(identity, actions);
    block.appendChild(header);

    // Stats Row
    const statsRow = document.createElement("div");
    statsRow.className = "block-stats";
    const monthRate = getMonthRate(habit, vs.year, vs.month);
    const streak = habit.stats.current_streak;
    const isDoneToday = habit.stats.today_state === "done";
    const flameClass =
      streak === 0
        ? "flame-off"
        : isDoneToday
        ? justIgnitedHabitId === habit.id
          ? "flame-burning flame-ignite"
          : "flame-burning"
        : "flame-pending";

    const streakHtml =
      habit.type === "quit"
        ? `<span class="flame-icon ${flameClass}">🔥</span> ${streak}d`
        : `<span class="flame-icon ${flameClass}">🔥</span> ${streak}d`;

    const statItems =
      habit.type === "quit"
        ? [
            ["Clean Day", streakHtml],
            ["Best Clean", `${habit.stats.longest_streak}d`],
            ["Clean Days", `${habit.stats.total_clean_days}`],
            ["Rate (Month)", `${monthRate}%`],
          ]
        : [
            ["Streak", streakHtml],
            ["Longest", `${habit.stats.longest_streak}d`],
            ["Completed", `${habit.stats.total_completed}`],
            ["Rate (Month)", `${monthRate}%`],
          ];
    for (const [label, val] of statItems) {
      const box = document.createElement("div");
      box.className = "mini-stat";
      box.innerHTML = `<div class="mini-stat-label">${label}</div><div class="mini-stat-val">${val}</div>`;
      statsRow.appendChild(box);
    }
    block.appendChild(statsRow);

    // Calendar Panel
    const calPanel = document.createElement("div");
    calPanel.className = "block-calendar";

    const toolbar = document.createElement("div");
    toolbar.className = "calendar-toolbar";

    const nav = document.createElement("div");
    nav.className = "cal-nav";
    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-icon";
    prevBtn.textContent = "‹";
    prevBtn.addEventListener("click", () => {
      vs.month -= 1;
      if (vs.month < 0) {
        vs.month = 11;
        vs.year -= 1;
      }
      renderBlocks(getFilteredHabits());
    });

    const mLabel = document.createElement("h4");
    mLabel.className = "month-label";
    const firstOfMonth = new Date(vs.year, vs.month, 1);
    mLabel.textContent = firstOfMonth.toLocaleDateString(undefined, { month: "short", year: "numeric" });

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-icon";
    nextBtn.textContent = "›";
    nextBtn.addEventListener("click", () => {
      vs.month += 1;
      if (vs.month > 11) {
        vs.month = 0;
        vs.year += 1;
      }
      renderBlocks(getFilteredHabits());
    });

    const todayBtn = document.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "btn btn-ghost btn-sm";
    todayBtn.textContent = "Today";
    todayBtn.addEventListener("click", () => {
      const now = new Date();
      vs.year = now.getFullYear();
      vs.month = now.getMonth();
      renderBlocks(getFilteredHabits());
    });
    nav.append(prevBtn, mLabel, nextBtn, todayBtn);

    const tools = document.createElement("div");
    tools.className = "cal-tools";
    const shapeBadge = document.createElement("span");
    shapeBadge.className = "shape-badge";
    shapeBadge.textContent = vs.expanded ? "Rectangle" : "Square";

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = "btn btn-ghost btn-sm";
    expandBtn.textContent = vs.expanded ? "⤡ Compact" : "⤢ Expand";
    expandBtn.addEventListener("click", () => {
      vs.expanded = !vs.expanded;
      renderBlocks(getFilteredHabits());
    });
    tools.append(shapeBadge, expandBtn);
    toolbar.append(nav, tools);
    calPanel.appendChild(toolbar);

    const weekdays = document.createElement("div");
    weekdays.className = "calendar-weekdays";
    weekdays.innerHTML = "<span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>";
    calPanel.appendChild(weekdays);

    const grid = document.createElement("div");
    grid.className = "calendar-grid";
    const daysInMonth = new Date(vs.year, vs.month + 1, 0).getDate();
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const todayKey = toDateKey(new Date());
    const entryMap = new Map(habit.entries.map((e) => [e.date, e]));

    for (let i = 0; i < startOffset; i++) {
      const empty = document.createElement("div");
      empty.className = "cal-day empty";
      grid.appendChild(empty);
    }

    const stateLabels = { done: "Done", missed: "Missed", skipped: "Skipped", relapse: "Relapse" };
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(vs.year, vs.month, day);
      const key = toDateKey(d);
      const entry = entryMap.get(key);
      const autoQuitDone = habit.type === "quit" && !entry && key >= habit.start_date && key <= todayKey;
      const effectiveState = entry ? (entry.state === "cleared" ? null : entry.state) : autoQuitDone ? "done" : null;

      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day";
      if (key === todayKey) cell.classList.add("today");
      if (effectiveState) cell.classList.add(`state-${effectiveState}`);
      cell.title = entry?.note ? `${key}: ${entry.state} — ${entry.note}` : key;

      const num = document.createElement("span");
      num.className = "cal-day-num";
      num.textContent = String(day);
      const tag = document.createElement("span");
      tag.className = "cal-day-tag";
      tag.textContent = effectiveState ? stateLabels[effectiveState] || "" : "";

      cell.append(num, tag);
      cell.addEventListener("click", () => openEntryModal(habit.id, key, entry));
      grid.appendChild(cell);
    }
    calPanel.appendChild(grid);

    const legend = document.createElement("div");
    legend.className = "calendar-legend";
    legend.innerHTML = `
      <span class="legend-item"><i class="dot done"></i> Done</span>
      <span class="legend-item"><i class="dot missed"></i> Missed</span>
      <span class="legend-item"><i class="dot skipped"></i> Skipped</span>
      <span class="legend-item"><i class="dot relapse"></i> Relapse</span>
    `;
    calPanel.appendChild(legend);
    block.appendChild(calPanel);

    observeCalendarShape(calPanel, shapeBadge, vs.expanded);

    // Optional recent relapse note for Quit habits
    if (habit.type === "quit" && habit.stats.relapses?.length) {
      const rel = document.createElement("div");
      rel.className = "relapse-mini";
      const latest = habit.stats.relapses[0];
      rel.textContent = `Last relapse: ${latest.date}${latest.note ? ` — ${latest.note}` : ""}`;
      block.appendChild(rel);
    }

    return block;
  }

  function renderBlocks(list) {
    clearObservers();
    els.habitBlocksContainer.innerHTML = "";
    els.habitBlocksContainer.classList.toggle("expanded-all", expandAll);

    const anyExpanded = expandAll || list.some((h) => getViewState(h.id).expanded);
    document.querySelector(".app-layout")?.classList.toggle("has-expanded", anyExpanded);

    if (list.length === 0) {
      els.noHabitState.classList.remove("hidden");
      return;
    }
    els.noHabitState.classList.add("hidden");

    for (const habit of list) {
      els.habitBlocksContainer.appendChild(buildBlockElement(habit));
    }
  }

  function isHabitDoneOnDate(habit, dateKey, todayKey) {
    const entry = habit.entries.find((e) => e.date === dateKey);
    if (entry) return entry.state === "done";
    return habit.type === "quit" && dateKey >= habit.start_date && dateKey <= todayKey;
  }

  function loadJsonMap(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key) || "") ?? fallback;
    } catch {
      return fallback;
    }
  }

  function loadChartPrefs() {
    return loadJsonMap(CHART_PREFS_KEY, {});
  }

  function saveChartPrefs(prefs) {
    localStorage.setItem(CHART_PREFS_KEY, JSON.stringify(prefs));
  }

  function getChartPref(key, fallbackName, fallbackColor, fallbackType = "column") {
    const all = loadChartPrefs();
    const p = all[key] || {};
    return {
      name: p.name || fallbackName,
      color: p.color || fallbackColor,
      type: p.type === "plot" || p.type === "column" ? p.type : fallbackType,
      days: Number(p.days) || 7,
      hidden: Boolean(p.hidden),
    };
  }

  function renderChartSvg({ points, color, chartType, width, height, svgClass, padL = 36, padB = 28 }) {
    const padR = 14;
    const padT = 14;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;

    const gridLines = [0, 50, 100]
      .map((v) => {
        const y = padT + innerH - (v / 100) * innerH;
        const label = padL >= 28 ? `<text x="${padL - 5}" y="${y + 3}" text-anchor="end" font-size="9" fill="#7e8fb3">${v}%</text>` : "";
        return `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="rgba(126,143,179,0.18)" stroke-dasharray="3 3" />${label}`;
      })
      .join("");

    const step = Math.max(1, Math.ceil(points.length / (width > 400 ? 8 : 5)));
    let bodySvg = "";

    if (chartType === "plot") {
      const coords = points.map((p, idx) => {
        const x = padL + (points.length > 1 ? (idx / (points.length - 1)) * innerW : innerW / 2);
        const y = padT + innerH - (p.pct / 100) * innerH;
        return { ...p, x, y };
      });
      const linePath = coords.map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
      const areaPath =
        coords.length > 0
          ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`
          : "";
      const dots = coords
        .map(
          (c) =>
            `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.8" fill="${color}"><title>${c.label}: ${c.pct}%</title></circle>`
        )
        .join("");
      const labels = coords
        .filter((_, i) => i % step === 0 || i === coords.length - 1)
        .map((c) => `<text x="${c.x.toFixed(1)}" y="${height - 5}" text-anchor="middle" font-size="9" fill="#7e8fb3">${c.label}</text>`)
        .join("");

      const gradId = `grad-${Math.random().toString(36).slice(2, 8)}`;
      bodySvg = `
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.42" />
            <stop offset="100%" stop-color="${color}" stop-opacity="0.03" />
          </linearGradient>
        </defs>
        ${areaPath ? `<path d="${areaPath}" fill="url(#${gradId})" />` : ""}
        ${linePath && coords.length > 1 ? `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" />` : ""}
        ${dots}
        ${labels}
      `;
    } else {
      const slot = innerW / Math.max(1, points.length);
      const barW = Math.min(48, Math.max(3, slot * 0.66));
      const rects = points
        .map((p, idx) => {
          const x = padL + idx * slot + (slot - barW) / 2;
          const barH = p.pct > 0 ? Math.max(4, (p.pct / 100) * innerH) : 4;
          const y = padT + innerH - barH;
          const opacity = p.pct > 0 ? "0.95" : "0.18";
          return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${color}" opacity="${opacity}"><title>${p.label}: ${p.pct}%</title></rect>`;
        })
        .join("");
      const labels = points
        .map((p, idx) => {
          if (idx % step !== 0 && idx !== points.length - 1) return "";
          const x = padL + idx * slot + slot / 2;
          return `<text x="${x.toFixed(1)}" y="${height - 5}" text-anchor="middle" font-size="9" fill="#7e8fb3">${p.label}</text>`;
        })
        .join("");
      bodySvg = `${rects}${labels}`;
    }

    return `
      <svg class="${svgClass}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-label="Progress chart">
        ${gridLines}
        ${bodySvg}
      </svg>
    `;
  }

  function renderGrafic(list) {
    const prefs = loadChartPrefs();
    const anyHidden = Object.values(prefs).some((p) => p && p.hidden);
    els.restoreChartsBar?.classList.toggle("hidden", !anyHidden);

    const today = new Date();
    const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const todayKey = toDateKey(todayMid);

    // Per-habit progress bars & individual SVG charts (each with its own type, interval, color, name, remove)
    els.habitProgressBars.innerHTML = "";
    els.perHabitChartsGrid.innerHTML = "";
    if (list.length === 0) {
      els.habitProgressBars.innerHTML = `<p class="muted">No habits yet. Add a habit to see its progress.</p>`;
      return;
    }

    for (const h of list) {
      const hKey = String(h.id);
      const hPref = getChartPref(hKey, h.name, h.color, "column");
      const daysCount = hPref.days;

      let done = 0;
      const dayPoints = [];
      for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() - i);
        const key = toDateKey(d);
        const isDone = isHabitDoneOnDate(h, key, todayKey);
        if (isDone) done += 1;
        dayPoints.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, pct: isDone ? 100 : 0 });
      }
      const pct = Math.round((done / daysCount) * 100);

      const item = document.createElement("div");
      item.className = "grafic-bar-item";
      item.style.setProperty("--habit-color", hPref.color);
      item.innerHTML = `
        <div class="grafic-bar-top">
          <span>${h.emoji} ${hPref.name} (${daysCount}d)</span>
          <span>${done}/${daysCount} (${pct}%)</span>
        </div>
        <div class="grafic-bar-track">
          <div class="grafic-bar-fill" style="width:${pct}%"></div>
        </div>
      `;
      els.habitProgressBars.appendChild(item);

      if (hPref.hidden) continue;

      const card = document.createElement("div");
      card.className = "habit-chart-card";
      card.style.setProperty("--habit-color", hPref.color);

      const head = document.createElement("div");
      head.className = "habit-chart-head";

      const titleSpan = document.createElement("span");
      titleSpan.textContent = `${h.emoji} ${hPref.name}`;

      const headRight = document.createElement("div");
      headRight.className = "block-actions";

      const pctSpan = document.createElement("span");
      pctSpan.className = "muted";
      pctSpan.textContent = `${daysCount}d • ${pct}%`;

      const gearBtn = document.createElement("button");
      gearBtn.type = "button";
      gearBtn.className = "btn btn-ghost btn-sm move-btn";
      gearBtn.title = "Chart Settings";
      gearBtn.textContent = "⚙️";
      gearBtn.addEventListener("click", () => openChartSettings(hKey, h.name, h.color, "column"));

      headRight.append(pctSpan, gearBtn);
      head.append(titleSpan, headRight);

      const svgWrap = document.createElement("div");
      svgWrap.innerHTML = renderChartSvg({
        points: dayPoints,
        color: hPref.color,
        chartType: hPref.type,
        width: 320,
        height: 120,
        svgClass: "mini-chart-svg",
        padL: 28,
        padB: 22,
      });

      card.append(head, svgWrap.firstElementChild);
      els.perHabitChartsGrid.appendChild(card);
    }
  }

  function openChartSettings(key, fallbackName, fallbackColor, fallbackType = "column") {
    const pref = getChartPref(key, fallbackName, fallbackColor, fallbackType);
    els.chartSettingsKeyInput.value = key;
    els.chartSettingsNameInput.value = pref.name;
    els.chartSettingsTypeInput.value = pref.type;
    els.chartSettingsDaysInput.value = String(pref.days);
    els.chartSettingsColorInput.value = (/^#[0-9a-fA-F]{6}$/.test(pref.color) ? pref.color : "#00f0ff").toLowerCase();
    els.chartSettingsModal.classList.remove("hidden");
  }

  function closeChartSettings() {
    els.chartSettingsModal.classList.add("hidden");
  }

  els.closeChartSettingsBtn?.addEventListener("click", closeChartSettings);
  els.cancelChartSettingsBtn?.addEventListener("click", closeChartSettings);
  els.chartSettingsModal?.addEventListener("click", (e) => {
    if (e.target === els.chartSettingsModal) closeChartSettings();
  });

  els.chartSettingsForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const key = els.chartSettingsKeyInput.value;
    const prefs = loadChartPrefs();
    prefs[key] = {
      ...(prefs[key] || {}),
      name: els.chartSettingsNameInput.value.trim() || "Chart",
      type: els.chartSettingsTypeInput.value || "column",
      days: Number(els.chartSettingsDaysInput.value) || 7,
      color: els.chartSettingsColorInput.value,
      hidden: false,
    };
    saveChartPrefs(prefs);
    closeChartSettings();
    renderGrafic(getFilteredHabits());
    showToast("Chart updated");
  });

  els.chartSettingsRemoveBtn?.addEventListener("click", () => {
    const key = els.chartSettingsKeyInput.value;
    const prefs = loadChartPrefs();
    prefs[key] = { ...(prefs[key] || {}), hidden: true };
    saveChartPrefs(prefs);
    closeChartSettings();
    renderGrafic(getFilteredHabits());
    showToast("Chart removed");
  });

  els.restoreChartsBtn?.addEventListener("click", () => {
    const prefs = loadChartPrefs();
    for (const k of Object.keys(prefs)) {
      if (prefs[k]) prefs[k].hidden = false;
    }
    saveChartPrefs(prefs);
    renderGrafic(getFilteredHabits());
    showToast("Charts restored");
  });

  function setActiveView(view) {
    activeView = view;
    els.habitsNavBtn?.classList.toggle("active", view === "habits");
    els.graficNavBtn?.classList.toggle("active", view === "grafic");
    if (els.quickViewSwitchBtn) {
      els.quickViewSwitchBtn.textContent = view === "grafic" ? "📓" : "📊";
      els.quickViewSwitchBtn.title = view === "grafic" ? "Back to Habits" : "Open Grafic";
    }
    renderAll();
  }

  els.quickViewSwitchBtn?.addEventListener("click", () => {
    setActiveView(activeView === "habits" ? "grafic" : "habits");
  });

  els.habitsNavBtn?.addEventListener("click", () => setActiveView("habits"));
  els.graficNavBtn?.addEventListener("click", () => setActiveView("grafic"));

  function renderAll() {
    els.todayDateDisplay.textContent = new Date().toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
    const list = getFilteredHabits();
    document.querySelector(".app-layout")?.classList.toggle("empty-app", habits.length === 0 && activeView === "habits");
    renderSidebar(list);

    if (activeView === "grafic") {
      els.habitBlocksContainer.classList.add("hidden");
      els.noHabitState.classList.add("hidden");
      els.graficView.classList.remove("hidden");
      renderGrafic(list);
    } else {
      els.graficView.classList.add("hidden");
      els.habitBlocksContainer.classList.remove("hidden");
      renderBlocks(list);
    }
  }

  async function saveDayEntry(habitId, dateStr, state, note) {
    try {
      const res = await api(`/api/habits/${habitId}/entries`, {
        method: "POST",
        body: JSON.stringify({ date: dateStr, state, note }),
      });
      const target = habits.find((h) => h.id === habitId);
      if (target) {
        target.entries = res.entries;
        target.stats = res.stats;
      }
      justIgnitedHabitId = state === "done" ? habitId : null;
      renderAll();
      justIgnitedHabitId = null;
      showToast(state ? `Marked ${dateStr} as ${state}` : `Cleared ${dateStr}`);
    } catch (err) {
      showToast(err.message);
    }
  }

  // Global Controls
  els.searchInput.addEventListener("input", renderAll);

  els.expandAllBtn.addEventListener("click", () => {
    expandAll = !expandAll;
    els.expandAllBtn.textContent = expandAll ? "⤡ Compact All" : "⤢ Expand All";
    for (const h of habits) {
      getViewState(h.id).expanded = expandAll;
    }
    renderBlocks(getFilteredHabits());
  });

  function jumpAllToToday() {
    const now = new Date();
    for (const h of habits) {
      const vs = getViewState(h.id);
      vs.year = now.getFullYear();
      vs.month = now.getMonth();
    }
    renderBlocks(getFilteredHabits());
  }

  function applyPhoneMode(enabled) {
    document.body.classList.toggle("phone-preview", enabled);
    if (els.phoneModeBtn) {
      els.phoneModeBtn.textContent = enabled ? "💻 Desktop View" : "📱 Phone View";
    }
    localStorage.setItem(PHONE_MODE_KEY, enabled ? "1" : "0");
    if (!localStorage.getItem(SIDEBAR_WIDTH_KEY)) {
      applySidebarWidth(enabled || window.innerWidth <= 600 ? 128 : 270, false);
    }
  }
  applyPhoneMode(localStorage.getItem(PHONE_MODE_KEY) === "1");
  els.phoneModeBtn?.addEventListener("click", () => {
    applyPhoneMode(!document.body.classList.contains("phone-preview"));
  });

  // PWA Service Worker & Install Prompt
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  let deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    els.installAppBtn?.classList.remove("hidden");
  });

  els.installAppBtn?.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    els.installAppBtn.classList.add("hidden");
  });

  // Habit Modal
  function syncModalColor(hex) {
    const clean = (/^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#6366f1").toLowerCase();
    els.habitColorPicker.value = clean;
    els.habitColorHex.value = clean.toUpperCase();
  }

  function openHabitModal(habit = null) {
    if (habit) {
      els.habitModalTitle.textContent = "Edit Habit";
      els.habitIdInput.value = String(habit.id);
      els.habitNameInput.value = habit.name;
      els.habitDescInput.value = habit.description || "";
      els.habitTypeInput.value = habit.type;
      els.habitStartInput.value = habit.start_date;
      els.habitEmojiInput.value = habit.emoji;
      syncModalColor(habit.color);

      const mode = habit.frequency?.mode || "daily";
      els.habitFreqModeInput.value = mode;
      const days = new Set(habit.frequency?.days || [0, 1, 2, 3, 4, 5, 6]);
      els.customDaysRow.querySelectorAll("input[type=checkbox]").forEach((cb) => {
        cb.checked = days.has(Number(cb.value));
      });
      els.customDaysRow.classList.toggle("hidden", mode !== "custom");
    } else {
      els.habitModalTitle.textContent = "New Habit";
      els.habitForm.reset();
      els.habitIdInput.value = "";
      els.habitStartInput.value = toDateKey(new Date());
      els.habitEmojiInput.value = "⭐";
      syncModalColor("#6366f1");
      els.habitFreqModeInput.value = "daily";
      els.customDaysRow.classList.add("hidden");
    }
    els.habitModal.classList.remove("hidden");
    els.habitNameInput.focus();
  }

  function closeHabitModal() {
    els.habitModal.classList.add("hidden");
  }

  els.newHabitBtn.addEventListener("click", () => openHabitModal());
  els.topNewHabitBtn?.addEventListener("click", () => openHabitModal());
  els.emptyAddBtn?.addEventListener("click", () => openHabitModal());
  els.closeHabitModalBtn.addEventListener("click", closeHabitModal);
  els.cancelHabitModalBtn.addEventListener("click", closeHabitModal);
  els.habitModal.addEventListener("click", (e) => {
    if (e.target === els.habitModal) closeHabitModal();
  });

  els.habitFreqModeInput.addEventListener("change", () => {
    els.customDaysRow.classList.toggle("hidden", els.habitFreqModeInput.value !== "custom");
  });

  els.emojiQuickGrid.addEventListener("click", (e) => {
    const btn = e.target.closest(".emoji-btn");
    if (btn) els.habitEmojiInput.value = btn.textContent;
  });

  els.habitColorPicker.addEventListener("input", (e) => syncModalColor(e.target.value));
  els.habitColorHex.addEventListener("input", (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) syncModalColor(e.target.value.trim());
  });

  els.habitForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const mode = els.habitFreqModeInput.value;
    let days = [0, 1, 2, 3, 4, 5, 6];
    if (mode === "weekdays") days = [0, 1, 2, 3, 4];
    if (mode === "custom") {
      days = Array.from(els.customDaysRow.querySelectorAll("input:checked")).map((cb) => Number(cb.value));
    }

    const payload = {
      name: els.habitNameInput.value.trim(),
      description: els.habitDescInput.value.trim(),
      type: els.habitTypeInput.value,
      start_date: els.habitStartInput.value,
      emoji: els.habitEmojiInput.value.trim() || "⭐",
      color: els.habitColorPicker.value,
      frequency: { mode, days },
    };

    try {
      const id = els.habitIdInput.value;
      if (id) {
        await api(`/api/habits/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        showToast("Habit updated");
      } else {
        await api("/api/habits", { method: "POST", body: JSON.stringify(payload) });
        showToast("Habit created");
      }
      closeHabitModal();
      await loadHabits();
    } catch (err) {
      showToast(err.message);
    }
  });

  // Day Entry Modal
  function setEntryChoice(state) {
    pendingEntryState = state;
    els.entryStateChoices.querySelectorAll(".state-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.state === state);
    });
  }

  function openEntryModal(habitId, dateStr, existingEntry) {
    els.entryHabitIdInput.value = String(habitId);
    els.entryDateInput.value = dateStr;
    els.entryDateLabel.textContent = dateStr;
    els.entryNoteInput.value = existingEntry?.note || "";
    setEntryChoice(existingEntry?.state || "done");
    els.entryModal.classList.remove("hidden");
  }

  function closeEntryModal() {
    els.entryModal.classList.add("hidden");
  }

  els.entryStateChoices.addEventListener("click", (e) => {
    const btn = e.target.closest(".state-pill");
    if (btn) setEntryChoice(btn.dataset.state);
  });

  els.closeEntryModalBtn.addEventListener("click", closeEntryModal);
  els.cancelEntryModalBtn.addEventListener("click", closeEntryModal);
  els.entryModal.addEventListener("click", (e) => {
    if (e.target === els.entryModal) closeEntryModal();
  });

  els.entryForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const habitId = Number(els.entryHabitIdInput.value);
    await saveDayEntry(
      habitId,
      els.entryDateInput.value,
      pendingEntryState || null,
      els.entryNoteInput.value.trim()
    );
    closeEntryModal();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
      e.preventDefault();
      openHabitModal();
      return;
    }
    if (e.key === "Escape") {
      closeHabitModal();
      closeEntryModal();
      closeSettingsModal();
      closeChartSettings();
      return;
    }
    if (!inInput && e.key.toLowerCase() === "t") {
      e.preventDefault();
      jumpAllToToday();
    }
  });

  loadHabits();
})();
