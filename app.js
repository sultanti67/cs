(() => {
  const DATA = window.CS2_DATA;
  const STORAGE_KEY = "cs2_tactics_favorites_v1";

  const state = {
    activeMap: "mirage",
    lineupSide: "all",
    lineupType: "all",
    callMap: "all",
    callEcon: "all",
    callSide: "all",
    hackCategory: "all",
    searchQuery: "",
    activeModalLineupId: null,
    favorites: loadFavorites()
  };

  // DOM helpers
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.favorites));
    } catch {
      // ignore storage errors
    }
    updateFavoritesBadge();
  }

  function toggleFavorite(id) {
    const idx = state.favorites.indexOf(id);
    if (idx === -1) {
      state.favorites.push(id);
      showToast("Добавлено в избранное ⭐");
    } else {
      state.favorites.splice(idx, 1);
      showToast("Удалено из избранного");
    }
    saveFavorites();
    renderLineups();
    if (state.activeModalLineupId === id) {
      updateModalFavButton(id);
    }
    if (!$("#favoritesDrawer").hidden) {
      renderFavoritesDrawer();
    }
  }

  function updateFavoritesBadge() {
    $("#favoritesCount").textContent = state.favorites.length;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  async function copyText(text, successMsg = "Скопировано в буфер обмена!") {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast(successMsg);
    }
  }

  function getTypeMeta(type) {
    const map = {
      "spawn-smoke": { label: "⚡ Спавн-смок", badgeClass: "badge-spawn", color: "#f5a623" },
      smoke: { label: "☁️ Смок", badgeClass: "badge-smoke", color: "#9db4d0" },
      flash: { label: "⚡ Флешка", badgeClass: "badge-flash", color: "#fff07c" },
      molotov: { label: "🔥 Молик", badgeClass: "badge-molotov", color: "#ff5757" }
    };
    return map[type] || { label: type, badgeClass: "badge-neutral", color: "#9db4d0" };
  }

  function getEconLabel(econ) {
    const map = { pistol: "Пистолетка", force: "Форс / Эко", full: "Фулл-бай" };
    return map[econ] || econ;
  }

  function getMapName(mapId) {
    const found = DATA.maps.find((m) => m.id === mapId);
    return found ? found.name : mapId;
  }

  function matchesSearch(fields) {
    const q = state.searchQuery.trim().toLowerCase();
    if (!q) return true;
    return fields.some((f) => String(f || "").toLowerCase().includes(q));
  }

  // ================= INIT HERO & TABS =================
  function initHeroAndTabs() {
    $("#statMaps").textContent = DATA.maps.length;
    $("#statLineups").textContent = DATA.lineups.length;
    $("#statCalls").textContent = DATA.calls.length;
    $("#statHacks").textContent = DATA.lifehacks.length;

    const heroPills = $("#heroMapPills");
    const mapTabs = $("#mapTabs");
    const callMapFilters = $("#callMapFilters");

    heroPills.innerHTML = "";
    mapTabs.innerHTML = "";
    callMapFilters.innerHTML = `<button class="filter-chip active" data-cmap="all">Все карты</button>`;

    DATA.maps.forEach((m) => {
      // Hero pill
      const pill = document.createElement("button");
      pill.className = "map-pill";
      pill.textContent = m.name;
      pill.addEventListener("click", () => {
        selectMap(m.id);
        $("#lineups").scrollIntoView({ behavior: "smooth" });
      });
      heroPills.appendChild(pill);

      // Map tab
      const tab = document.createElement("button");
      tab.className = `map-tab ${m.id === state.activeMap ? "active" : ""}`;
      tab.dataset.map = m.id;
      tab.textContent = m.name;
      tab.addEventListener("click", () => selectMap(m.id));
      mapTabs.appendChild(tab);

      // Call map filter
      const cbtn = document.createElement("button");
      cbtn.className = "filter-chip";
      cbtn.dataset.cmap = m.id;
      cbtn.textContent = m.name;
      callMapFilters.appendChild(cbtn);
    });
  }

  function selectMap(mapId) {
    state.activeMap = mapId;
    $$(".map-tab").forEach((t) => t.classList.toggle("active", t.dataset.map === mapId));
    renderLineups();
  }

  // ================= RADAR & LINEUPS =================
  function getFilteredLineups() {
    return DATA.lineups.filter((item) => {
      if (item.map !== state.activeMap) return false;
      if (state.lineupSide !== "all" && item.side !== state.lineupSide) return false;
      if (state.lineupType !== "all" && item.type !== state.lineupType) return false;
      return matchesSearch([
        item.title,
        item.from,
        item.to,
        item.spawnTag,
        item.throwType,
        item.aimHint,
        getMapName(item.map)
      ]);
    });
  }

  function renderRadar(mapObj, items) {
    $("#radarMapTitle").textContent = `${mapObj.name} (${mapObj.code})`;
    $("#radarMapSubtitle").textContent = mapObj.description;

    const zonesSvg = mapObj.radarZones
      .map((z) => {
        const cls = z.type ? `zone-${z.type}` : "";
        return `
          <g>
            <rect class="radar-zone ${cls}" x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" />
            <text class="radar-label" x="${z.x + z.w / 2}" y="${z.y + z.h / 2}">${z.label}</text>
          </g>
        `;
      })
      .join("");

    const trajectoriesSvg = items
      .map((item) => {
        const meta = getTypeMeta(item.type);
        const mx = (item.fromPos.x + item.toPos.x) / 2;
        const my = Math.min(item.fromPos.y, item.toPos.y) - 8;
        return `
          <path
            class="radar-trajectory"
            data-traj-id="${item.id}"
            d="M ${item.fromPos.x} ${item.fromPos.y} Q ${mx} ${my} ${item.toPos.x} ${item.toPos.y}"
            stroke="${meta.color}"
          />
        `;
      })
      .join("");

    const pinsSvg = items
      .map((item) => {
        const meta = getTypeMeta(item.type);
        return `
          <g class="radar-pin" data-pin-id="${item.id}" tabindex="0" role="button" aria-label="${item.title}">
            <title>${item.title} (${item.from} → ${item.to})</title>
            <circle cx="${item.fromPos.x}" cy="${item.fromPos.y}" r="1.4" fill="${meta.color}" opacity="0.6" />
            <circle class="pin-core" cx="${item.toPos.x}" cy="${item.toPos.y}" r="2.4" fill="${meta.color}" />
          </g>
        `;
      })
      .join("");

    $("#radarStage").innerHTML = `
      <svg class="radar-svg" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="radarGrid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(255,255,255,0.035)" stroke-width="0.25"/>
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#radarGrid)" />
        ${zonesSvg}
        ${trajectoriesSvg}
        ${pinsSvg}
      </svg>
    `;

    $$(".radar-pin").forEach((pin) => {
      const id = pin.dataset.pinId;
      pin.addEventListener("mouseenter", () => highlightTrajectory(id, true));
      pin.addEventListener("mouseleave", () => highlightTrajectory(id, false));
      pin.addEventListener("click", () => openLineupModal(id));
      pin.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openLineupModal(id);
        }
      });
    });
  }

  function highlightTrajectory(id, active) {
    const path = document.querySelector(`[data-traj-id="${id}"]`);
    if (path) path.classList.toggle("highlighted", active);
  }

  function renderLineups() {
    const mapObj = DATA.maps.find((m) => m.id === state.activeMap) || DATA.maps[0];
    const items = getFilteredLineups();

    renderRadar(mapObj, items);
    $("#lineupResultCount").textContent = items.length;

    const grid = $("#lineupGrid");
    if (!items.length) {
      grid.innerHTML = `<div class="empty-state">На карте <strong>${mapObj.name}</strong> по текущим фильтрам раскидки не найдены. Попробуй сбросить фильтр или поиск.</div>`;
      return;
    }

    grid.innerHTML = items
      .map((item) => {
        const meta = getTypeMeta(item.type);
        const isFav = state.favorites.includes(item.id);
        return `
          <article class="lineup-card" data-lineup-id="${item.id}">
            <div class="card-top">
              <div class="badge-row">
                <span class="badge ${item.side === "T" ? "badge-t" : "badge-ct"}">${item.side}</span>
                <span class="badge ${meta.badgeClass}">${meta.label}</span>
              </div>
              <button class="btn-icon fav-inline-btn ${isFav ? "is-fav" : ""}" data-fav-id="${item.id}" title="В избранное" aria-label="В избранное">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                </svg>
              </button>
            </div>
            <h4>${item.title}</h4>
            <div class="route-line">
              <span>${item.from}</span> → <strong>${item.to}</strong>
            </div>
            ${item.spawnTag ? `<div class="muted" style="font-size:0.8rem;color:var(--accent)">📍 ${item.spawnTag}</div>` : ""}
            <div class="lineup-meta">
              <span class="throw-tag">${item.throwType}</span>
              <span>Сложность: ${item.difficulty}</span>
            </div>
          </article>
        `;
      })
      .join("");

    $$(".lineup-card").forEach((card) => {
      const id = card.dataset.lineupId;
      card.addEventListener("mouseenter", () => highlightTrajectory(id, true));
      card.addEventListener("mouseleave", () => highlightTrajectory(id, false));
      card.addEventListener("click", (e) => {
        if (e.target.closest(".fav-inline-btn")) return;
        openLineupModal(id);
      });
    });

    $$(".fav-inline-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavorite(btn.dataset.favId);
      });
    });
  }

  // ================= LINEUP MODAL =================
  function openLineupModal(id) {
    const item = DATA.lineups.find((l) => l.id === id);
    if (!item) return;

    state.activeModalLineupId = id;
    const meta = getTypeMeta(item.type);

    $("#modalBadges").innerHTML = `
      <span class="badge badge-neutral">${getMapName(item.map)}</span>
      <span class="badge ${item.side === "T" ? "badge-t" : "badge-ct"}">${item.side}-Side</span>
      <span class="badge ${meta.badgeClass}">${meta.label}</span>
      <span class="badge badge-neutral">${item.throwType}</span>
    `;
    $("#modalTitle").textContent = item.title;

    $("#modalAimVisual").innerHTML = `
      <svg viewBox="0 0 600 170" width="100%" height="150" xmlns="http://www.w3.org/2000/svg" style="display:block;border-radius:8px;background:linear-gradient(180deg,#132036 0%,#0c121e 65%,#191d26 65%,#12151c 100%);">
        <line x1="0" y1="110" x2="600" y2="110" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
        <rect x="65" y="55" width="90" height="55" fill="#1b2435" stroke="rgba(255,255,255,0.12)"/>
        <rect x="435" y="45" width="110" height="65" fill="#1b2435" stroke="rgba(255,255,255,0.12)"/>
        <path d="M 185 110 L 245 48 L 355 48 L 415 110 Z" fill="#172030" stroke="rgba(255,255,255,0.15)"/>
        <!-- Crosshair target -->
        <circle cx="300" cy="68" r="22" fill="none" stroke="${meta.color}" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.85"/>
        <line x1="286" y1="68" x2="296" y2="68" stroke="#47c97e" stroke-width="2"/>
        <line x1="304" y1="68" x2="314" y2="68" stroke="#47c97e" stroke-width="2"/>
        <line x1="300" y1="54" x2="300" y2="64" stroke="#47c97e" stroke-width="2"/>
        <line x1="300" y1="72" x2="300" y2="82" stroke="#47c97e" stroke-width="2"/>
        <text x="300" y="136" fill="#eef2f8" font-size="13" font-family="Inter, sans-serif" font-weight="600" text-anchor="middle">Ориентир прицела: ${item.aimHint}</text>
        <text x="300" y="156" fill="#93a1b8" font-size="11.5" font-family="JetBrains Mono, monospace" text-anchor="middle">${item.from}  →  ${item.to}  •  ${item.throwType}</text>
      </svg>
    `;

    $("#modalStepsList").innerHTML = item.steps.map((s) => `<li>${s}</li>`).join("");

    if (item.setpos) {
      $("#modalSetposBox").hidden = false;
      $("#modalSetposCode").textContent = item.setpos;
    } else {
      $("#modalSetposBox").hidden = true;
    }

    $("#modalProTip").textContent = item.proTip;
    updateModalFavButton(id);

    $("#lineupModal").hidden = false;
    document.body.style.overflow = "hidden";
  }

  function updateModalFavButton(id) {
    $("#modalFavBtn").classList.toggle("is-fav", state.favorites.includes(id));
  }

  function closeLineupModal() {
    $("#lineupModal").hidden = true;
    state.activeModalLineupId = null;
    document.body.style.overflow = "";
  }

  // ================= ROUND CALLS =================
  function getFilteredCalls() {
    return DATA.calls.filter((c) => {
      if (state.callMap !== "all" && c.map !== state.callMap) return false;
      if (state.callEcon !== "all" && c.economy !== state.callEcon) return false;
      if (state.callSide !== "all" && c.side !== state.callSide) return false;
      return matchesSearch([
        c.title,
        getMapName(c.map),
        c.utility,
        c.quickChat,
        getEconLabel(c.economy),
        ...c.roles
      ]);
    });
  }

  function renderCalls(highlightId = null) {
    const calls = getFilteredCalls();
    const grid = $("#callsGrid");

    if (!calls.length) {
      grid.innerHTML = `<div class="empty-state">По выбранным фильтрам коллы не найдены. Попробуй выбрать «Все карты» или «Любой бай».</div>`;
      return;
    }

    grid.innerHTML = calls
      .map(
        (c) => `
      <article class="call-card ${highlightId === c.id ? "highlight-pulse" : ""}" id="card-${c.id}">
        <div class="badge-row">
          <span class="badge badge-neutral">${getMapName(c.map)}</span>
          <span class="badge ${c.side === "T" ? "badge-t" : "badge-ct"}">${c.side}-Side</span>
          <span class="badge badge-spawn">${getEconLabel(c.economy)}</span>
        </div>
        <h3>${c.title}</h3>
        <div class="call-info-grid">
          <div><strong>⏱ Тайминг:</strong> ${c.timing}</div>
          <div><strong>👥 Роли:</strong> ${c.roles.join(" • ")}</div>
          <div><strong>🎒 Утилита:</strong> ${c.utility}</div>
        </div>
        <ol class="call-steps">
          ${c.steps.map((s) => `<li>${s}</li>`).join("")}
        </ol>
        <div class="call-chat-box">
          <span class="call-chat-text">«${c.quickChat}»</span>
          <button class="btn btn-sm btn-secondary copy-call-btn" data-call-text="${c.quickChat.replace(/"/g, "&quot;")}">Колл</button>
        </div>
      </article>
    `
      )
      .join("");

    $$(".copy-call-btn").forEach((btn) => {
      btn.addEventListener("click", () => copyText(btn.dataset.callText, "Колл скопирован — можно вставлять в чат!"));
    });
  }

  function pickRandomCall(scrollToSection = false) {
    let pool = getFilteredCalls();
    if (!pool.length) {
      pool = DATA.calls;
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    if (scrollToSection) {
      $("#calls").scrollIntoView({ behavior: "smooth" });
    }
    renderCalls(chosen.id);
    setTimeout(() => {
      const card = document.getElementById(`card-${chosen.id}`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    showToast(`🎲 Выбран колл: ${chosen.title} (${getMapName(chosen.map)})`);
  }

  // ================= LIFEHACKS =================
  function renderLifehacks() {
    const items = DATA.lifehacks.filter((h) => {
      if (state.hackCategory !== "all" && h.category !== state.hackCategory) return false;
      return matchesSearch([h.title, h.badge, h.summary, h.details]);
    });

    const grid = $("#lifehacksGrid");
    if (!items.length) {
      grid.innerHTML = `<div class="empty-state">Лайфхаки по запросу не найдены.</div>`;
      return;
    }

    grid.innerHTML = items
      .map(
        (h) => `
      <article class="hack-card">
        <div class="badge-row">
          <span class="badge badge-spawn">${h.badge}</span>
        </div>
        <h3>${h.title}</h3>
        <p class="hack-summary">${h.summary}</p>
        <p class="hack-details">${h.details}</p>
      </article>
    `
      )
      .join("");
  }

  // ================= PRACTICE CONFIG GENERATOR =================
  function updatePracticeConfig() {
    const lines = [
      "sv_cheats 1;",
      "mp_roundtime 60; mp_roundtime_defuse 60; mp_freezetime 0;",
      "mp_maxmoney 60000; mp_startmoney 60000; mp_buytime 9999; mp_buy_anywhere 1;",
      "sv_infinite_ammo 1; ammo_grenade_limit_total 5;",
      "mp_warmup_end; mp_restartgame 1;"
    ];

    if ($("#cfgPip").checked) {
      lines.push("sv_grenade_trajectory_prac_pipreview 1; sv_grenade_trajectory_prac_trailtime 6;");
    }
    if ($("#cfgGod").checked) {
      lines.push("bot_kick; mp_limitteams 0; mp_autoteambalance 0; god;");
    }
    if ($("#cfgBinds").checked) {
      lines.push('bind "alt" "noclip"; bind "n" "sv_rethrow_last_grenade";');
    }

    $("#pracCfgOutput").textContent = lines.join("\n");
  }

  // ================= ECONOMY CALCULATOR =================
  function updateEconomyCalc() {
    const current = Math.max(0, Number($("#econCurrent").value) || 0);
    const lossBonus = Number($("#econLossLevel").value) || 1900;
    const side = $("#econSide").value;
    const targetFullBuy = side === "T" ? 4300 : 4900;

    const nextRoundMoney = current + lossBonus;
    const safeSpend = Math.max(0, nextRoundMoney - targetFullBuy);
    const deficit = Math.max(0, targetFullBuy - nextRoundMoney);

    let verdictText = "";
    let verdictClass = "good";

    if (current >= targetFullBuy) {
      verdictText = "✅ Можно делать Фулл-бай прямо сейчас";
      verdictClass = "good";
    } else if (safeSpend >= 1500) {
      verdictText = `⚡ Полу-бай / Форс до $${(current - safeSpend).toLocaleString()} на балансе`;
      verdictClass = "warn";
    } else if (deficit === 0) {
      verdictText = "🛡️ Полное Эко — в следующем раунде ровно Фулл-бай";
      verdictClass = "warn";
    } else {
      verdictText = `📉 Не хватает $${deficit} до фулл-бая даже после луза — играйте двойное эко или форс`;
      verdictClass = "bad";
    }

    $("#econResults").innerHTML = `
      <div class="econ-verdict ${verdictClass}">${verdictText}</div>
      <div class="econ-row"><span>Денег в следующем раунде (при проигрыше):</span><strong>$${nextRoundMoney.toLocaleString()}</strong></div>
      <div class="econ-row"><span>Цель на фулл-бай (${side}):</span><strong>$${targetFullBuy.toLocaleString()}</strong></div>
      <div class="econ-row"><span>Можно безопасно потратить сейчас:</span><strong style="color:var(--accent)">$${Math.min(current, safeSpend).toLocaleString()}</strong></div>
    `;
  }

  // ================= FAVORITES DRAWER =================
  function renderFavoritesDrawer() {
    const container = $("#favoritesContent");
    const favLineups = DATA.lineups.filter((l) => state.favorites.includes(l.id));

    if (!favLineups.length) {
      container.innerHTML = `<div class="empty-state">Пока пусто. Нажимай на звёздочку ⭐ на любой раскидке, чтобы сохранить её для быстрого доступа в матче.</div>`;
      return;
    }

    container.innerHTML = favLineups
      .map((item) => {
        const meta = getTypeMeta(item.type);
        return `
          <div class="fav-item" data-open-fav="${item.id}">
            <div>
              <div class="badge-row" style="margin-bottom:5px;">
                <span class="badge badge-neutral">${getMapName(item.map)}</span>
                <span class="badge ${meta.badgeClass}">${meta.label}</span>
              </div>
              <strong style="font-size:0.95rem;">${item.title}</strong>
              <div class="muted" style="font-size:0.8rem;">${item.from} → ${item.to}</div>
            </div>
            <button class="btn-icon remove-fav-btn" data-remove-fav="${item.id}" title="Удалить">✕</button>
          </div>
        `;
      })
      .join("");

    $$("[data-open-fav]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".remove-fav-btn")) return;
        const id = el.dataset.openFav;
        const found = DATA.lineups.find((l) => l.id === id);
        if (found) selectMap(found.map);
        $("#favoritesDrawer").hidden = true;
        openLineupModal(id);
      });
    });

    $$(".remove-fav-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavorite(btn.dataset.removeFav);
      });
    });
  }

  // ================= EVENT BINDINGS =================
  function bindEvents() {
    // Side & Grenade filters
    $("#sideFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-side]");
      if (!btn) return;
      state.lineupSide = btn.dataset.side;
      $$("#sideFilters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderLineups();
    });

    $("#grenadeFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-type]");
      if (!btn) return;
      state.lineupType = btn.dataset.type;
      $$("#grenadeFilters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderLineups();
    });

    // Calls filters
    $("#callMapFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cmap]");
      if (!btn) return;
      state.callMap = btn.dataset.cmap;
      $$("#callMapFilters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderCalls();
    });

    $("#callEconFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-econ]");
      if (!btn) return;
      state.callEcon = btn.dataset.econ;
      $$("#callEconFilters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderCalls();
    });

    $("#callSideFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cside]");
      if (!btn) return;
      state.callSide = btn.dataset.cside;
      $$("#callSideFilters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderCalls();
    });

    // Lifehack category filters
    $("#hackCategoryFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-hcat]");
      if (!btn) return;
      state.hackCategory = btn.dataset.hcat;
      $$("#hackCategoryFilters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderLifehacks();
    });

    // Global Search
    $("#globalSearch").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderLineups();
      renderCalls();
      renderLifehacks();
    });

    // Random Call buttons
    $("#randomCallHeroBtn").addEventListener("click", () => pickRandomCall(true));
    $("#randomCallBtn").addEventListener("click", () => pickRandomCall(false));

    // Modal events
    $("#modalCloseBtn").addEventListener("click", closeLineupModal);
    $("#lineupModal").addEventListener("click", (e) => {
      if (e.target === $("#lineupModal")) closeLineupModal();
    });
    $("#modalFavBtn").addEventListener("click", () => {
      if (state.activeModalLineupId) toggleFavorite(state.activeModalLineupId);
    });
    $("#copySetposBtn").addEventListener("click", () => {
      copyText($("#modalSetposCode").textContent, "Команда setpos скопирована!");
    });

    // Favorites Drawer
    $("#favoritesToggleBtn").addEventListener("click", () => {
      renderFavoritesDrawer();
      $("#favoritesDrawer").hidden = false;
    });
    $("#closeDrawerBtn").addEventListener("click", () => {
      $("#favoritesDrawer").hidden = true;
    });
    $("#favoritesDrawer").addEventListener("click", (e) => {
      if (e.target === $("#favoritesDrawer")) $("#favoritesDrawer").hidden = true;
    });

    // Practice Config
    ["#cfgPip", "#cfgBinds", "#cfgGod"].forEach((sel) => {
      $(sel).addEventListener("change", updatePracticeConfig);
    });
    $("#copyPracCfgBtn").addEventListener("click", () => {
      copyText($("#pracCfgOutput").textContent.replace(/\n/g, " "), "Конфиг тренировки скопирован!");
    });

    // Economy Calculator
    ["#econCurrent", "#econLossLevel", "#econSide"].forEach((sel) => {
      $(sel).addEventListener("input", updateEconomyCalc);
      $(sel).addEventListener("change", updateEconomyCalc);
    });

    // Nav active highlight
    $$(".nav-link").forEach((link) => {
      link.addEventListener("click", () => {
        $$(".nav-link").forEach((l) => l.classList.remove("active"));
        link.classList.add("active");
      });
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
        e.preventDefault();
        $("#globalSearch").focus();
      } else if (e.key === "Escape") {
        if (!$("#lineupModal").hidden) closeLineupModal();
        if (!$("#favoritesDrawer").hidden) $("#favoritesDrawer").hidden = true;
      }
    });
  }

  // ================= BOOT =================
  function init() {
    initHeroAndTabs();
    bindEvents();
    updateFavoritesBadge();
    renderLineups();
    renderCalls();
    renderLifehacks();
    updatePracticeConfig();
    updateEconomyCalc();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
