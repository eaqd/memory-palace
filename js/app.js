/**
 * Main Application Controller (v2 — Room-First Auto-Hiding UI + Mobile Touch UX)
 * - Drawers start closed so the 3D palace fills 100% of the screen on desktop & mobile
 * - Drawers automatically dismiss when options/decks/encodings are finalized or when tapping the room
 * - Mobile bottom sheet with swipe-down gesture + on-screen analog virtual thumbstick for mobile Walk
 * - Keyboard shortcuts (Space reveal, 1-4 SM-2 grade, H immersive room view, Esc dismiss)
 * - Flush-on-pagehide & override-aware Pull Latest for instant cross-device phone/desktop sync
 */
import { PalaceEngine } from "./palace_engine.js";
import {
  TOTEM_CATALOG,
  STARTER_DECKS,
  createDefaultState,
  gradeLocusRecall,
  getLocusMasteryStatus,
  generateBizarreMnemonicSuggestion,
} from "./loci_trainer.js";
import { CloudStorageManager, SUPABASE_SQL_SNIPPET } from "./cloud_storage.js";

const MASTERY_COLORS = {
  mastered: "#2ee59d",
  learning: "#f5c451",
  encoded: "#63b3ff",
  weak: "#ff4d6d",
  empty: "#8a94a8",
};

class MemoryPalaceApp {
  constructor() {
    this.manifest = null;
    this.state = null;
    this.mode = "encode"; // "encode" | "route_drill" | "recall" | "speed_athlete"
    this.selectedLocusId = null;

    this.leftDrawerOpen = false;
    this.rightSheetOpen = false;
    this.immersiveRoom = false;

    // Route Drill state
    this.routeDrillIndex = 0;
    this.routeDrillStartMs = 0;
    this.routeDrillMistakes = 0;

    // Active Recall state
    this.recallOrder = "forward"; // "forward" | "reverse" | "weak"
    this.recallQueue = [];
    this.recallCursor = 0;
    this.recallRevealed = false;
    this.recallCardStartMs = 0;
    this.recallSessionCorrect = 0;
    this.recallSessionTotal = 0;

    // Speed Athlete state
    this.athletePhase = "setup"; // "setup" | "memorize" | "distractor" | "exam" | "results"
    this.athleteTimer = null;
    this.athleteSecondsLeft = 120;
    this.athleteMathQ = { a: 17, b: 28, ans: 45 };

    this.cloud = new CloudStorageManager((status) => this.updateCloudPill(status));
    this.engine = null;
  }

  async init() {
    const res = await fetch("assets/palaces_manifest.json");
    this.manifest = await res.json();

    this.state = await this.cloud.loadState(() => createDefaultState(this.manifest));

    // Hide radar by default on narrow mobile screens (< 640px) so room stays 100% clean
    if (window.innerWidth < 640) {
      document.getElementById("minimap-wrap").classList.add("hidden");
    }

    this.engine = new PalaceEngine(
      document.getElementById("viewport"),
      document.getElementById("minimap"),
      {
        onLocusClicked: (id, meta) => this.handle3DLocusClick(id, meta),
        onCustomLocusPlaced: (coords) => this.finishCustomLocusPlacement(coords),
        onNavModeChange: (nav, isTouchWalk) => this.onNavModeChanged(nav, isTouchWalk),
        onBackgroundClicked: () => this.handleEmptyRoomTap(),
        onLoadingChange: (loading, text) => this.onPalaceLoading(loading, text),
      }
    );

    this.bindTopUI();
    this.bindVirtualJoystick();
    this.bindSheetSwipeToClose();
    this.bindKeyboardShortcuts();
    this.bindCloudModal();
    this.bindBulkDeckModal();

    const syncTopbarOffset = () => {
      const tb = document.getElementById("topbar");
      if (tb) {
        const bottom = Math.round(tb.getBoundingClientRect().bottom + 10);
        document.documentElement.style.setProperty("--topbar-offset", `${Math.max(bottom, 64)}px`);
      }
    };
    syncTopbarOffset();
    new ResizeObserver(syncTopbarOffset).observe(document.getElementById("topbar"));
    window.addEventListener("resize", syncTopbarOffset);

    window.addEventListener("pagehide", () => this.cloud.flushPendingSync());

    await this.switchPalace(this.state.activePalaceId || "library");
  }

  get currentPalaceMeta() {
    return this.manifest.palaces.find((p) => p.id === this.state.activePalaceId) || this.manifest.palaces[0];
  }

  get currentPalaceState() {
    return this.state.palaces[this.currentPalaceMeta.id];
  }

  get allCurrentLoci() {
    return this.engine.getAllLociList(this.currentPalaceMeta, this.currentPalaceState);
  }

  isMobileLayout() {
    return window.innerWidth <= 900;
  }

  setLeftDrawer(open) {
    this.leftDrawerOpen = Boolean(open);
    document.getElementById("left-drawer").classList.toggle("closed", !this.leftDrawerOpen);
    document.getElementById("btn-toggle-loci").classList.toggle("active", this.leftDrawerOpen);
    document.body.classList.toggle("left-drawer-open", this.leftDrawerOpen && !this.isMobileLayout());
    if (this.leftDrawerOpen && this.isMobileLayout()) {
      // Never stack two drawers simultaneously on mobile
      this.setRightSheet(false);
    }
  }

  setRightSheet(open) {
    this.rightSheetOpen = Boolean(open);
    document.getElementById("right-panel").classList.toggle("closed", !this.rightSheetOpen);
    if (this.rightSheetOpen && this.isMobileLayout()) {
      this.setLeftDrawer(false);
    }
    this.updateRoomPromptPill();
  }

  setImmersiveRoom(enabled) {
    this.immersiveRoom = Boolean(enabled);
    document.body.classList.toggle("immersive-room", this.immersiveRoom);
    if (this.immersiveRoom) {
      this.setLeftDrawer(false);
      this.setRightSheet(false);
    }
  }

  handleEmptyRoomTap() {
    // Tapping empty 3D room space automatically tucks away drawers in Encode / Memorize view!
    if (this.leftDrawerOpen) {
      this.setLeftDrawer(false);
    }
    if (this.rightSheetOpen && this.mode === "encode") {
      this.setRightSheet(false);
    }
  }

  onPalaceLoading(isLoading, text) {
    const banner = document.getElementById("floating-banner");
    if (isLoading) {
      banner.innerHTML = `<span style="color:var(--gold);font-weight:700;">⏳ ${escapeHtml(text)}</span>`;
      banner.classList.add("visible");
    } else if (this.mode !== "route_drill") {
      banner.classList.remove("visible");
    }
  }

  updateRoomPromptPill() {
    const pill = document.getElementById("room-prompt-pill");
    if (!pill) return;
    if (this.rightSheetOpen && this.isMobileLayout()) {
      pill.style.display = "none";
      return;
    }
    pill.style.display = "block";
    if (this.engine?.navMode === "walk") {
      pill.innerHTML = this.engine.isTouchWalkMode()
        ? `Drag right side to look • Use left thumbstick to walk • Tap <strong>🚶</strong> to exit`
        : `<strong>WASD / Arrows</strong> to walk • Mouse to look • Press <strong>Esc</strong> or <strong>F</strong> to exit`;
    } else if (this.mode === "encode") {
      const loc = this.allCurrentLoci.find((l) => l.id === this.selectedLocusId);
      pill.innerHTML = loc
        ? `Viewing <strong>#${loc.index} ${escapeHtml(loc.title)}</strong> — Tap to edit or tap any 3D Locus`
        : `Tap any 3D Locus to encode • Double-tap floor to glide`;
    } else if (this.mode === "recall" && !this.rightSheetOpen) {
      pill.innerHTML = `Recall hidden — Tap here to reopen Recall Card`;
    } else {
      pill.innerHTML = `Drag to orbit • Pinch/Scroll to zoom • Tap any 3D Locus`;
    }
  }

  showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.style.display = "none";
    }, 2600);
  }

  bindTopUI() {
    // Palace Desktop Tabs + Mobile Select
    const tabsWrap = document.getElementById("palace-tabs");
    const compactPalace = document.getElementById("palace-select-compact");
    tabsWrap.innerHTML = "";
    compactPalace.innerHTML = "";

    for (const p of this.manifest.palaces) {
      const btn = document.createElement("button");
      btn.className = "tab-btn";
      btn.dataset.palace = p.id;
      btn.textContent = p.name;
      btn.addEventListener("click", () => this.switchPalace(p.id));
      tabsWrap.appendChild(btn);

      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      compactPalace.appendChild(opt);
    }
    compactPalace.addEventListener("change", (e) => this.switchPalace(e.target.value));

    // Mode Desktop Tabs + Mobile Select
    document.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => this.setTrainingMode(btn.dataset.mode));
    });
    document.getElementById("mode-select-compact").addEventListener("change", (e) => {
      this.setTrainingMode(e.target.value);
    });

    // Left Loci Drawer Toggles
    document.getElementById("btn-toggle-loci").addEventListener("click", () => {
      this.setLeftDrawer(!this.leftDrawerOpen);
    });
    document.getElementById("btn-close-left").addEventListener("click", () => {
      this.setLeftDrawer(false);
    });

    // Bottom prompt pill opens current locus card if tapped
    document.getElementById("room-prompt-pill").addEventListener("click", () => {
      if (this.mode === "encode" || this.mode === "recall" || this.mode === "speed_athlete") {
        this.renderRightPanel();
        this.setRightSheet(true);
      }
    });

    // Auto-Walk Tour (auto-hides overlapping drawers so you watch the 3D tour unobstructed!)
    document.getElementById("btn-tour").addEventListener("click", () => {
      if (this.engine.isTouring) {
        this.engine.stopGuidedTour();
        this.updateTourButton(false);
      } else {
        this.setLeftDrawer(false);
        this.setRightSheet(false);
        this.updateTourButton(true);
        this.engine.startGuidedTour(this.allCurrentLoci, (loc) => {
          this.selectedLocusId = loc.id;
          this.renderSidebar();
          this.updateRoomPromptPill();
        });
      }
    });

    // First-Person Walk (auto-hides drawers so the 3D room is clear!)
    document.getElementById("btn-fp").addEventListener("click", () => {
      this.setLeftDrawer(false);
      this.setRightSheet(false);
      this.engine.toggleWalkMode();
    });

    // Drop Custom 3D Locus Pin
    document.getElementById("btn-add-locus").addEventListener("click", () => {
      this.engine.placeCustomLocusMode = !this.engine.placeCustomLocusMode;
      document.getElementById("btn-add-locus").classList.toggle("active", this.engine.placeCustomLocusMode);
      if (this.engine.placeCustomLocusMode) {
        this.setLeftDrawer(false);
        this.setRightSheet(false);
        this.showToast("Tap any 3D surface in the room to place a new Custom Locus!");
      } else {
        this.showToast("Custom Locus placement canceled");
      }
    });

    // Spatial Radar toggle
    const mapWrap = document.getElementById("minimap-wrap");
    document.getElementById("btn-toggle-map").addEventListener("click", () => {
      mapWrap.classList.toggle("hidden");
    });
    document.getElementById("btn-close-map").addEventListener("click", () => {
      mapWrap.classList.add("hidden");
    });

    // 100% Immersive Room View
    document.getElementById("btn-immersive").addEventListener("click", () => {
      this.setImmersiveRoom(true);
    });
    document.getElementById("btn-restore-hud").addEventListener("click", () => {
      this.setImmersiveRoom(false);
    });

    // Starter Deck Switcher -> AUTO-CLOSES DRAWER ONCE FINALIZED!
    const deckSel = document.getElementById("deck-select");
    deckSel.addEventListener("change", (e) => {
      const val = e.target.value;
      if (!val) return;
      if (val === "__blank__") {
        this.applyBlankDeck();
        this.setLeftDrawer(false);
      } else if (val === "__import__") {
        document.getElementById("bulk-modal").classList.add("open");
      } else if (STARTER_DECKS[val]) {
        this.applyStarterDeck(STARTER_DECKS[val]);
        this.setLeftDrawer(false);
      }
      e.target.value = "";
    });
  }

  updateTourButton(active) {
    const btn = document.getElementById("btn-tour");
    btn.classList.toggle("active", active);
    btn.innerHTML = active
      ? `⏹ <span class="hide-mobile-text">Stop</span>`
      : `▶ <span class="hide-mobile-text">Tour</span>`;
  }

  bindVirtualJoystick() {
    const zone = document.getElementById("touch-joystick");
    const knob = document.getElementById("touch-joystick-knob");
    const maxR = 34;
    let activeId = null;

    const updateStick = (clientX, clientY) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.engine.setJoystickVector(dx / maxR, -dy / maxR);
    };

    const resetStick = () => {
      activeId = null;
      knob.style.transform = "translate(0px, 0px)";
      this.engine.setJoystickVector(0, 0);
    };

    zone.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      activeId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener("pointermove", (e) => {
      if (e.pointerId === activeId) {
        e.stopPropagation();
        updateStick(e.clientX, e.clientY);
      }
    });
    zone.addEventListener("pointerup", resetStick);
    zone.addEventListener("pointercancel", resetStick);
  }

  bindSheetSwipeToClose() {
    const panel = document.getElementById("right-panel");
    let startY = null;
    panel.addEventListener("touchstart", (e) => {
      if (panel.scrollTop <= 0) {
        startY = e.touches[0].clientY;
      } else {
        startY = null;
      }
    }, { passive: true });

    panel.addEventListener("touchend", (e) => {
      if (startY === null) return;
      const dy = e.changedTouches[0].clientY - startY;
      if (dy > 65 && this.isMobileLayout()) {
        this.setRightSheet(false);
      }
      startY = null;
    }, { passive: true });
  }

  bindKeyboardShortcuts() {
    window.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if (e.code === "Escape") {
        document.getElementById("cloud-modal").classList.remove("open");
        document.getElementById("bulk-modal").classList.remove("open");
        if (this.immersiveRoom) this.setImmersiveRoom(false);
        else if (this.rightSheetOpen && this.mode === "encode") this.setRightSheet(false);
        else if (this.leftDrawerOpen) this.setLeftDrawer(false);
        return;
      }

      if (inInput) return;

      if (e.code === "KeyH") {
        this.setImmersiveRoom(!this.immersiveRoom);
        return;
      }

      // Active Recall keyboard flow: Space to reveal, 1-4 to grade SM-2!
      if (this.mode === "recall" && this.recallCursor < this.recallQueue.length) {
        if (e.code === "Space" && !this.recallRevealed) {
          e.preventDefault();
          document.getElementById("btn-reveal-card")?.click();
        } else if (this.recallRevealed && ["Digit1", "Digit2", "Digit3", "Digit4"].includes(e.code)) {
          const g = e.code.replace("Digit", "");
          document.querySelector(`[data-grade="${g}"]`)?.click();
        }
      }
    });
  }

  onNavModeChanged(nav, isTouchWalk) {
    const btn = document.getElementById("btn-fp");
    const cross = document.getElementById("crosshair");
    const joy = document.getElementById("touch-joystick");

    if (nav === "walk") {
      btn.classList.add("active");
      btn.innerHTML = `✕ <span class="hide-mobile-text">Exit Walk</span>`;
      cross.style.display = isTouchWalk ? "none" : "block";
      joy.classList.toggle("active", Boolean(isTouchWalk));
    } else {
      btn.classList.remove("active");
      btn.innerHTML = `🚶 <span class="hide-mobile-text">Walk</span>`;
      cross.style.display = "none";
      joy.classList.remove("active");
    }
    this.updateRoomPromptPill();
  }

  async switchPalace(palaceId) {
    clearInterval(this.athleteTimer);
    this.state.activePalaceId = palaceId;

    document.querySelectorAll("[data-palace]").forEach((b) => {
      b.classList.toggle("active", b.dataset.palace === palaceId);
    });
    document.getElementById("palace-select-compact").value = palaceId;
    this.updateTourButton(false);

    const meta = this.currentPalaceMeta;
    const pState = this.currentPalaceState;
    document.getElementById("brand-sub").textContent = `${meta.subtitle} • ${meta.era}`;

    await this.engine.loadPalace(meta, pState);
    const first = this.allCurrentLoci[0];
    this.selectedLocusId = first ? first.id : null;

    // Start in clean unobstructed room view (drawers closed!)
    this.setLeftDrawer(false);
    this.setTrainingMode("encode", { keepStudioClosed: true });
    this.cloud.saveState(this.state);
  }

  setTrainingMode(mode, opts = {}) {
    clearInterval(this.athleteTimer);
    this.engine.stopGuidedTour();
    this.updateTourButton(false);
    this.mode = mode;

    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
    document.getElementById("mode-select-compact").value = mode;
    document.getElementById("floating-banner").classList.remove("visible");

    // Always tuck away the Left Deck Drawer when entering a training mode
    this.setLeftDrawer(false);

    if (mode === "encode") {
      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
        hideSpoilers: false,
        hideNumbers: false,
        showRoute: true,
      });
      this.renderSidebar();
      this.renderRightPanel();
      this.setRightSheet(!opts.keepStudioClosed && false);
    } else if (mode === "route_drill") {
      this.routeDrillIndex = 0;
      this.routeDrillMistakes = 0;
      this.routeDrillStartMs = performance.now();
      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
        hideSpoilers: true,
        hideNumbers: true,
        showRoute: false,
      });
      // Route Drill uses the slim top floating pill — ZERO side-panel overlap!
      this.setRightSheet(false);
      this.renderSidebar();
      this.updateRouteDrillBanner();
    } else if (mode === "recall") {
      this.startRecallSession(this.recallOrder);
      this.renderSidebar();
      this.renderRightPanel();
      this.setRightSheet(true);
    } else if (mode === "speed_athlete") {
      this.athletePhase = "setup";
      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
        hideSpoilers: false,
        hideNumbers: false,
        showRoute: true,
      });
      this.renderSidebar();
      this.renderRightPanel();
      this.setRightSheet(true);
    }
    this.updateRoomPromptPill();
  }

  handle3DLocusClick(locusId, locusMeta) {
    if (this.mode === "route_drill") {
      const expected = this.allCurrentLoci[this.routeDrillIndex];
      if (!expected) return;
      if (locusId === expected.id) {
        this.routeDrillIndex++;
        this.engine.flyToLocus(locusMeta, 700);
        if (this.routeDrillIndex >= this.allCurrentLoci.length) {
          const elapsedMs = Math.round(performance.now() - this.routeDrillStartMs);
          const prev = this.currentPalaceState.routeMasteryBestTimeMs;
          if (!prev || elapsedMs < prev) {
            this.currentPalaceState.routeMasteryBestTimeMs = elapsedMs;
          }
          this.cloud.saveState(this.state);
          this.showToast(`Route Mastered in ${(elapsedMs / 1000).toFixed(1)}s!`);
        }
      } else {
        this.routeDrillMistakes++;
        this.showToast(`Not #${expected.index}! Hint: ${expected.zone}`);
      }
      this.updateRouteDrillBanner();
      return;
    }

    this.selectedLocusId = locusId;
    this.engine.flyToLocus(locusMeta, 900);
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState);
    this.renderSidebar();

    if (this.mode === "encode") {
      this.renderRightPanel();
      this.setRightSheet(true);
    }
  }

  updateRouteDrillBanner() {
    const banner = document.getElementById("floating-banner");
    const all = this.allCurrentLoci;
    banner.classList.add("visible");

    if (this.routeDrillIndex >= all.length) {
      const best = this.currentPalaceState.routeMasteryBestTimeMs;
      banner.innerHTML = `
        <span style="color:var(--emerald);font-weight:800;">✓ Route Mastered!</span>
        <span>Mistakes: ${this.routeDrillMistakes} • Best: ${best ? (best / 1000).toFixed(1) + "s" : "—"}</span>
        <button class="action-btn primary" id="btn-banner-retry" style="padding:4px 10px;">Again</button>
        <button class="action-btn" id="btn-banner-done" style="padding:4px 9px;">Done</button>
      `;
      document.getElementById("btn-banner-retry").onclick = () => this.setTrainingMode("route_drill");
      document.getElementById("btn-banner-done").onclick = () => this.setTrainingMode("encode", { keepStudioClosed: true });
    } else {
      const target = all[this.routeDrillIndex];
      banner.innerHTML = `
        <span style="color:var(--gold);font-weight:800;">Route Drill (${this.routeDrillIndex + 1}/${all.length}):</span>
        <span>Tap <strong>Locus #${target.index}</strong> <em>(${escapeHtml(target.zone)})</em></span>
        <span style="color:var(--text-muted);">Mistakes: ${this.routeDrillMistakes}</span>
      `;
    }
  }

  finishCustomLocusPlacement(coords) {
    document.getElementById("btn-add-locus").classList.remove("active");
    const nextIdx = this.allCurrentLoci.length + 1;
    const id = `custom_locus_${Date.now()}`;
    const newLocus = {
      index: nextIdx,
      id,
      isCustom: true,
      title: `Custom Spot #${nextIdx}`,
      zone: "Custom Placed Locus",
      sensoryCue: "Distinct spatial anchor you placed directly in 3D space",
      ...coords,
    };
    this.currentPalaceState.customLoci.push(newLocus);
    this.currentPalaceState.lociEntries[id] = {
      locusId: id,
      index: nextIdx,
      concept: "",
      answer: "",
      mnemonic: "",
      sensory: [],
      totem: TOTEM_CATALOG[nextIdx % TOTEM_CATALOG.length].id,
      color: TOTEM_CATALOG[nextIdx % TOTEM_CATALOG.length].color,
      imageUrl: "",
      srs: { reps: 0, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0, lastGrade: null, history: [] },
    };
    this.selectedLocusId = id;
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState);
    this.engine.flyToLocus(newLocus, 850);
    this.cloud.saveState(this.state);
    this.renderSidebar();
    this.renderRightPanel();
    this.setRightSheet(true);
    this.showToast(`Placed Custom Locus #${nextIdx} — encode your item!`);
  }

  deleteCustomLocus(locusId) {
    const pState = this.currentPalaceState;
    pState.customLoci = (pState.customLoci || []).filter((l) => l.id !== locusId);
    delete pState.lociEntries[locusId];
    // Renumber remaining custom loci sequentially
    const baseLen = this.currentPalaceMeta.loci.length;
    pState.customLoci.forEach((cl, i) => {
      cl.index = baseLen + i + 1;
      if (pState.lociEntries[cl.id]) pState.lociEntries[cl.id].index = cl.index;
    });
    this.selectedLocusId = this.allCurrentLoci[0]?.id || null;
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, pState);
    this.cloud.saveState(this.state);
    this.renderSidebar();
    this.setRightSheet(false);
    this.showToast("Removed custom locus pin");
  }

  applyStarterDeck(deck) {
    const pState = this.currentPalaceState;
    pState.activeDeckName = deck.name;
    this.allCurrentLoci.forEach((loc, idx) => {
      const seed = deck.items[idx];
      pState.lociEntries[loc.id] = {
        locusId: loc.id,
        index: loc.index,
        concept: seed ? seed.concept : "",
        answer: seed ? seed.answer : "",
        mnemonic: seed ? seed.mnemonic : "",
        sensory: seed ? [...seed.sensory] : [],
        totem: seed ? seed.totem : TOTEM_CATALOG[idx % TOTEM_CATALOG.length].id,
        color: seed ? seed.color : TOTEM_CATALOG[idx % TOTEM_CATALOG.length].color,
        imageUrl: "",
        srs: { reps: 0, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0, lastGrade: null, history: [] },
      };
    });
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, pState);
    this.cloud.saveState(this.state);
    this.renderSidebar();
    this.setRightSheet(false);
    this.showToast(`Loaded "${deck.name}" — room view ready!`);
  }

  applyBlankDeck() {
    const pState = this.currentPalaceState;
    pState.activeDeckName = "Custom Blank Palace";
    this.allCurrentLoci.forEach((loc, idx) => {
      pState.lociEntries[loc.id] = {
        locusId: loc.id,
        index: loc.index,
        concept: "",
        answer: "",
        mnemonic: "",
        sensory: [],
        totem: TOTEM_CATALOG[idx % TOTEM_CATALOG.length].id,
        color: TOTEM_CATALOG[idx % TOTEM_CATALOG.length].color,
        imageUrl: "",
        srs: { reps: 0, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0, lastGrade: null, history: [] },
      };
    });
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, pState);
    this.cloud.saveState(this.state);
    this.renderSidebar();
    this.setRightSheet(false);
    this.showToast("Cleared palace — tap any 3D locus to encode!");
  }

  renderSidebar() {
    const pState = this.currentPalaceState;
    const all = this.allCurrentLoci;
    document.getElementById("active-deck-title").textContent = pState.activeDeckName || "Memory Deck";

    let mastered = 0;
    let dueCount = 0;
    const now = Date.now();
    for (const loc of all) {
      const entry = pState.lociEntries[loc.id];
      const st = getLocusMasteryStatus(entry);
      if (st === "mastered") mastered++;
      if (entry?.concept && (!entry.srs?.dueAt || new Date(entry.srs.dueAt).getTime() <= now)) {
        dueCount++;
      }
    }

    const acc =
      this.state.stats.totalReviews > 0
        ? Math.round((this.state.stats.correctRecalls / this.state.stats.totalReviews) * 100)
        : 100;

    document.getElementById("stat-mastered").textContent = `${mastered}/${all.length}`;
    document.getElementById("nav-mastery-badge").textContent = `${mastered}/${all.length}`;
    document.getElementById("stat-due").textContent = String(dueCount);
    document.getElementById("stat-acc").textContent = `${acc}%`;

    const listEl = document.getElementById("loci-list");
    listEl.innerHTML = "";
    const hideSpoilers = this.mode === "recall" || (this.mode === "speed_athlete" && this.athletePhase === "exam");

    for (const loc of all) {
      const entry = pState.lociEntries[loc.id];
      const st = getLocusMasteryStatus(entry);
      const row = document.createElement("div");
      row.className = `locus-row ${loc.id === this.selectedLocusId ? "selected" : ""}`;
      row.innerHTML = `
        <div class="locus-num" style="background:${MASTERY_COLORS[st]}">${
        this.mode === "route_drill" ? "?" : loc.index
      }</div>
        <div class="locus-info">
          <div class="locus-concept">${
            hideSpoilers ? "Hidden during Recall" : escapeHtml(entry?.concept || "(Empty — Tap to encode)")
          }</div>
          <div class="locus-landmark">${escapeHtml(loc.title)}</div>
        </div>
      `;
      row.addEventListener("click", () => {
        // Close left drawer automatically after picking a locus so the room stays open!
        this.setLeftDrawer(false);
        if (this.mode === "route_drill") {
          this.handle3DLocusClick(loc.id, loc);
          return;
        }
        this.selectedLocusId = loc.id;
        this.engine.flyToLocus(loc, 900);
        this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState);
        this.renderSidebar();
        if (this.mode === "encode") {
          this.renderRightPanel();
          this.setRightSheet(true);
        }
      });
      listEl.appendChild(row);
    }
  }

  renderRightPanel() {
    const panel = document.getElementById("right-panel");
    if (this.mode === "encode") {
      this.renderEncodePanel(panel);
    } else if (this.mode === "recall") {
      this.renderRecallPanel(panel);
    } else if (this.mode === "speed_athlete") {
      this.renderSpeedAthletePanel(panel);
    }
  }

  // ---------------------------------------------------------------------------
  // MODE 1: VIVID ENCODING STUDIO (AUTO-CLOSES TO FULL ROOM WHEN FINALIZED!)
  // ---------------------------------------------------------------------------
  renderEncodePanel(panel) {
    const all = this.allCurrentLoci;
    const loc = all.find((l) => l.id === this.selectedLocusId) || all[0];
    if (!loc) return;
    const isCustom = loc.isCustom || String(loc.id).startsWith("custom_locus_");
    const entry = this.currentPalaceState.lociEntries[loc.id] || {
      locusId: loc.id,
      index: loc.index,
      concept: "",
      answer: "",
      mnemonic: "",
      totem: "orb",
      color: "#63b3ff",
      imageUrl: "",
    };

    const srs = entry.srs || {};
    const srsSummary = srs.reps
      ? `SM-2: ${srs.intervalDays}d • Ease ${srs.ease}`
      : "Untested";

    panel.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="panel-header">
        <div>
          <div class="panel-kicker">Locus #${loc.index} • ${escapeHtml(loc.zone)}</div>
          <div class="panel-title">${escapeHtml(loc.title)}</div>
        </div>
        <div style="display:flex;gap:4px;align-items:center;">
          <button class="action-btn" id="btn-prev-loc" title="Previous Locus">←</button>
          <button class="action-btn" id="btn-next-loc" title="Next Locus">→</button>
          <button class="icon-close-btn" id="btn-close-studio" title="Hide Panel &amp; View Room">✕</button>
        </div>
      </div>

      <div class="sensory-box">
        <strong>Sensory Hook:</strong> ${escapeHtml(loc.sensoryCue)}
      </div>

      <div class="field-group">
        <label>Target Concept / Cue</label>
        <input class="text-input" id="inp-concept" placeholder="e.g. Hippocampus, Rule #1..." value="${escapeAttr(
          entry.concept
        )}" />
      </div>

      <div class="field-group">
        <label>Definition / Fact to Recall</label>
        <textarea class="textarea-input" id="inp-answer" placeholder="What exact fact or speech point must this trigger?">${escapeHtml(
          entry.answer
        )}</textarea>
      </div>

      <div class="field-group">
        <label>
          <span>Vivid Bizarre Action</span>
          <button class="link-btn" id="btn-auto-mnemonic">✨ Auto-Scene</button>
        </label>
        <textarea class="textarea-input" id="inp-mnemonic" placeholder="Exaggerated, noisy action colliding with the ${escapeAttr(
          loc.title
        )}!">${escapeHtml(entry.mnemonic)}</textarea>
      </div>

      <div class="field-group">
        <label>3D Visual Totem</label>
        <div class="totem-grid" id="totem-grid">
          ${TOTEM_CATALOG.map(
            (t) => `
            <button type="button" class="totem-chip ${entry.totem === t.id ? "active" : ""}" data-totem="${
              t.id
            }" data-color="${t.color}">
              ${t.label.split(" ").pop()}
            </button>`
          ).join("")}
        </div>
      </div>

      <div class="field-group">
        <label>
          <span>Optional 3D Image Billboard</span>
          <label class="link-btn" style="cursor:pointer;">
            📤 Upload <input type="file" id="inp-img-file" accept="image/*" style="display:none;" />
          </label>
        </label>
        <input class="text-input" id="inp-img-url" placeholder="Or paste image URL" value="${escapeAttr(
          entry.imageUrl || ""
        )}" />
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:2px;">
        <div style="display:flex;align-items:center;gap:6px;">
          ${
            isCustom
              ? `<button class="action-btn danger" id="btn-del-custom" title="Delete Custom Locus">🗑</button>`
              : ""
          }
          <span style="font-size:10.5px;color:var(--text-muted);">${srsSummary}</span>
        </div>
        <button class="action-btn primary" id="btn-save-locus">✓ Anchor &amp; View Room</button>
      </div>
    `;

    let chosenTotem = entry.totem || "orb";
    let chosenColor = entry.color || "#63b3ff";

    panel.querySelectorAll("[data-totem]").forEach((chip) => {
      chip.addEventListener("click", () => {
        chosenTotem = chip.dataset.totem;
        chosenColor = chip.dataset.color;
        panel.querySelectorAll("[data-totem]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
      });
    });

    document.getElementById("btn-close-studio").addEventListener("click", () => {
      this.setRightSheet(false);
    });

    const delBtn = document.getElementById("btn-del-custom");
    if (delBtn) {
      delBtn.addEventListener("click", () => this.deleteCustomLocus(loc.id));
    }

    document.getElementById("btn-auto-mnemonic").addEventListener("click", () => {
      const c = document.getElementById("inp-concept").value.trim();
      const a = document.getElementById("inp-answer").value.trim();
      document.getElementById("inp-mnemonic").value = generateBizarreMnemonicSuggestion(loc, c, a);
    });

    document.getElementById("inp-img-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.showToast("Uploading mnemonic image...");
      const url = await this.cloud.uploadMnemonicImage(file);
      document.getElementById("inp-img-url").value = url;
      this.showToast("Image ready — tap Anchor & View Room!");
    });

    // FINALIZING OPTIONS AUTOMATICALLY CLOSES THE DASHBOARD SO THE 3D ROOM OPENS UP!
    document.getElementById("btn-save-locus").addEventListener("click", () => {
      entry.concept = document.getElementById("inp-concept").value.trim();
      entry.answer = document.getElementById("inp-answer").value.trim();
      entry.mnemonic = document.getElementById("inp-mnemonic").value.trim();
      entry.imageUrl = document.getElementById("inp-img-url").value.trim();
      entry.totem = chosenTotem;
      entry.color = chosenColor;
      this.currentPalaceState.lociEntries[loc.id] = entry;

      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState);
      this.cloud.saveState(this.state);
      this.renderSidebar();
      this.setRightSheet(false);
      this.showToast(`Anchored "${entry.concept || "Locus"}" onto #${loc.index}!`);
    });

    const curPos = all.findIndex((l) => l.id === loc.id);
    document.getElementById("btn-prev-loc").addEventListener("click", () => {
      const prev = all[(curPos - 1 + all.length) % all.length];
      this.handle3DLocusClick(prev.id, prev);
    });
    document.getElementById("btn-next-loc").addEventListener("click", () => {
      const next = all[(curPos + 1) % all.length];
      this.handle3DLocusClick(next.id, next);
    });
  }

  // ---------------------------------------------------------------------------
  // MODE 3: ACTIVE RECALL WALK + SM-2 SPACED REPETITION
  // ---------------------------------------------------------------------------
  startRecallSession(order = "forward") {
    this.recallOrder = order;
    const pState = this.currentPalaceState;
    let encoded = this.allCurrentLoci.filter((l) => pState.lociEntries[l.id]?.concept);
    if (encoded.length === 0) encoded = [...this.allCurrentLoci];

    if (order === "reverse") {
      encoded = [...encoded].reverse();
    } else if (order === "weak") {
      encoded = [...encoded].sort((a, b) => {
        const sa = pState.lociEntries[a.id]?.srs || {};
        const sb = pState.lociEntries[b.id]?.srs || {};
        const ga = sa.lastGrade === 1 ? 0 : sa.lastGrade === null ? 1 : 2;
        const gb = sb.lastGrade === 1 ? 0 : sb.lastGrade === null ? 1 : 2;
        if (ga !== gb) return ga - gb;
        return (sa.ease ?? 2.5) - (sb.ease ?? 2.5);
      });
    }

    this.recallQueue = encoded;
    this.recallCursor = 0;
    this.recallRevealed = false;
    this.recallSessionCorrect = 0;
    this.recallSessionTotal = 0;
    this.recallCardStartMs = performance.now();

    this.engine.rebuildLociMarkers(this.currentPalaceMeta, pState, {
      hideSpoilers: true,
      hideNumbers: false,
      showRoute: true,
    });

    if (this.recallQueue[0]) {
      this.selectedLocusId = this.recallQueue[0].id;
      this.engine.flyToLocus(this.recallQueue[0], 950);
    }
  }

  renderRecallPanel(panel) {
    const finished = this.recallCursor >= this.recallQueue.length;
    if (finished) {
      const pct =
        this.recallSessionTotal > 0
          ? Math.round((this.recallSessionCorrect / this.recallSessionTotal) * 100)
          : 100;
      panel.innerHTML = `
        <div class="sheet-handle"></div>
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Palace Walk Complete</div>
            <div class="panel-title">Session Recall: ${pct}%</div>
          </div>
          <button class="icon-close-btn" id="btn-close-recall-done" title="Close &amp; View Room">✕</button>
        </div>
        <div class="sensory-box">
          Recalled <strong>${this.recallSessionCorrect} / ${this.recallSessionTotal}</strong> loci cleanly. Missed "Ghost Loci" glow crimson in 3D!
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="action-btn primary" id="btn-rec-done-room">✓ View Full Room</button>
          <button class="action-btn" id="btn-rec-fwd">Forward 1→N</button>
          <button class="action-btn" id="btn-rec-rev">Reverse N→1</button>
          <button class="action-btn" id="btn-rec-weak">Weak First</button>
        </div>
      `;
      const exitToRoom = () => this.setTrainingMode("encode", { keepStudioClosed: true });
      document.getElementById("btn-close-recall-done").onclick = exitToRoom;
      document.getElementById("btn-rec-done-room").onclick = exitToRoom;
      document.getElementById("btn-rec-fwd").onclick = () => {
        this.startRecallSession("forward");
        this.renderSidebar();
        this.renderRightPanel();
      };
      document.getElementById("btn-rec-rev").onclick = () => {
        this.startRecallSession("reverse");
        this.renderSidebar();
        this.renderRightPanel();
      };
      document.getElementById("btn-rec-weak").onclick = () => {
        this.startRecallSession("weak");
        this.renderSidebar();
        this.renderRightPanel();
      };
      return;
    }

    const loc = this.recallQueue[this.recallCursor];
    const entry = this.currentPalaceState.lociEntries[loc.id];

    panel.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="panel-header">
        <div>
          <div class="panel-kicker">Active Recall (${this.recallCursor + 1} / ${this.recallQueue.length})</div>
          <div class="panel-title">#${loc.index}: ${escapeHtml(loc.title)}</div>
        </div>
        <div style="display:flex;gap:4px;align-items:center;">
          <select class="select-input" id="sel-recall-order" style="width:112px;padding:4px 6px;font-size:11px;">
            <option value="forward" ${this.recallOrder === "forward" ? "selected" : ""}>Forward 1→N</option>
            <option value="reverse" ${this.recallOrder === "reverse" ? "selected" : ""}>Reverse N→1</option>
            <option value="weak" ${this.recallOrder === "weak" ? "selected" : ""}>Weak First</option>
          </select>
          <button class="icon-close-btn" id="btn-peek-room" title="Minimize to Peek at Room">⌄</button>
        </div>
      </div>

      <div class="sensory-box">
        Inspect the <strong>${escapeHtml(loc.title)}</strong> (${escapeHtml(loc.sensoryCue)}). What is anchored here?
      </div>

      <input class="text-input" id="inp-recall-guess" placeholder="Optional: type your recall..." />

      ${
        !this.recallRevealed
          ? `<button class="action-btn primary" id="btn-reveal-card" style="padding:10px;">👁 Reveal 3D Totem &amp; Answer (Space)</button>`
          : `
            <div style="background:rgba(255,255,255,0.05);border:1px solid var(--gold);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:5px;">
              <div style="font-size:13.5px;font-weight:800;color:var(--gold);">${escapeHtml(
                entry?.concept || "(Empty Locus)"
              )}</div>
              <div style="font-size:12px;color:#eef2fa;line-height:1.38;">${escapeHtml(
                entry?.answer || "No definition encoded yet."
              )}</div>
              <div style="font-size:11px;color:#a5b4cf;font-style:italic;border-top:1px solid rgba(255,255,255,0.08);padding-top:5px;">
                Mnemonic: ${escapeHtml(entry?.mnemonic || "—")}
              </div>
            </div>
            <div class="srs-grid">
              <button class="srs-btn srs-again" data-grade="1">1 Again<br/><span style="font-weight:500;font-size:9.5px;">Ghost</span></button>
              <button class="srs-btn srs-hard" data-grade="2">2 Hard<br/><span style="font-weight:500;font-size:9.5px;">12h–2d</span></button>
              <button class="srs-btn srs-good" data-grade="3">3 Good<br/><span style="font-weight:500;font-size:9.5px;">1d–4d+</span></button>
              <button class="srs-btn srs-easy" data-grade="4">4 Easy<br/><span style="font-weight:500;font-size:9.5px;">3d–7d+</span></button>
            </div>
          `
      }
    `;

    document.getElementById("btn-peek-room").onclick = () => this.setRightSheet(false);

    document.getElementById("sel-recall-order").addEventListener("change", (e) => {
      this.startRecallSession(e.target.value);
      this.renderSidebar();
      this.renderRightPanel();
    });

    const revealBtn = document.getElementById("btn-reveal-card");
    if (revealBtn) {
      revealBtn.addEventListener("click", () => {
        this.recallRevealed = true;
        this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
          hideSpoilers: false,
        });
        this.renderRightPanel();
      });
    }

    panel.querySelectorAll("[data-grade]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const grade = Number(btn.dataset.grade);
        const latency = Math.round(performance.now() - this.recallCardStartMs);
        if (entry) {
          gradeLocusRecall(entry, grade, latency);
        }
        this.state.stats.totalReviews++;
        this.recallSessionTotal++;
        if (grade >= 3) {
          this.state.stats.correctRecalls++;
          this.recallSessionCorrect++;
        }

        this.recallCursor++;
        this.recallRevealed = false;
        this.recallCardStartMs = performance.now();

        this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
          hideSpoilers: this.recallCursor < this.recallQueue.length,
        });

        const nextLoc = this.recallQueue[this.recallCursor];
        if (nextLoc) {
          this.selectedLocusId = nextLoc.id;
          this.engine.flyToLocus(nextLoc, 900);
        }

        this.cloud.saveState(this.state);
        this.renderSidebar();
        this.renderRightPanel();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // MODE 4: SPEED MEMORY ATHLETE ARENA
  // ---------------------------------------------------------------------------
  renderSpeedAthletePanel(panel) {
    const all = this.allCurrentLoci;
    const pState = this.currentPalaceState;

    if (this.athletePhase === "setup") {
      panel.innerHTML = `
        <div class="sheet-handle"></div>
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Memory Championship Protocol</div>
            <div class="panel-title">Speed Athlete Challenge</div>
          </div>
          <button class="icon-close-btn" id="btn-close-ath">✕</button>
        </div>
        <div class="sensory-box">
          1. <strong>Timed Sprint:</strong> Panel hides automatically so you can walk &amp; memorize the full 3D room.<br/>
          2. <strong>15s Buffer:</strong> Quick math clears short-term echoic memory.<br/>
          3. <strong>Palace Exam:</strong> Reconstruct all ${all.length} loci!
        </div>
        <div class="field-group">
          <label>Encoding Sprint Duration</label>
          <select class="select-input" id="sel-athlete-sec">
            <option value="60">60s (Grandmaster — 5s/locus)</option>
            <option value="120" selected>120s (Competition — 10s/locus)</option>
            <option value="180">180s (Apprentice — 15s/locus)</option>
          </select>
        </div>
        <div style="font-size:12px;color:var(--gold);">High Score: <strong>${pState.athleteBestScore || 0} pts</strong></div>
        <button class="action-btn primary" id="btn-start-athlete">🔥 Start Sprint (Auto-Hides Panel)</button>
      `;
      document.getElementById("btn-close-ath").onclick = () => this.setRightSheet(false);
      document.getElementById("btn-start-athlete").onclick = () => {
        this.athleteSecondsLeft = Number(document.getElementById("sel-athlete-sec").value);
        this.athleteStartBudget = this.athleteSecondsLeft;
        this.athletePhase = "memorize";
        // Hide the right panel during memorization so the 3D palace is 100% open!
        this.setRightSheet(false);
        this.engine.flyToLocus(all[0], 850);
        this.updateAthleteBanner();
        this.startAthleteCountdown(() => this.enterAthleteDistractor());
      };
      return;
    }

    if (this.athletePhase === "distractor") {
      panel.innerHTML = `
        <div class="sheet-handle"></div>
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Phase 2 • Working-Memory Flush</div>
            <div class="panel-title" id="athlete-timer-lbl" style="color:var(--cyan);">${this.athleteSecondsLeft}s Buffer</div>
          </div>
        </div>
        <div style="font-size:18px;font-weight:800;text-align:center;padding:6px;">
          ${this.athleteMathQ.a} + ${this.athleteMathQ.b} = ?
        </div>
        <input class="text-input" id="inp-math" inputmode="numeric" placeholder="Type sum..." />
      `;
      const inp = document.getElementById("inp-math");
      inp.focus();
      inp.addEventListener("input", () => {
        if (Number(inp.value.trim()) === this.athleteMathQ.ans) {
          const a = 12 + Math.floor(Math.random() * 39);
          const b = 14 + Math.floor(Math.random() * 39);
          this.athleteMathQ = { a, b, ans: a + b };
          this.renderRightPanel();
        }
      });
      return;
    }

    if (this.athletePhase === "exam") {
      panel.innerHTML = `
        <div class="sheet-handle"></div>
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Phase 3 • Sequential Recall</div>
            <div class="panel-title">Reconstruct All ${all.length} Loci</div>
          </div>
          <button class="icon-close-btn" id="btn-peek-ath" title="Peek Room">⌄</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:36dvh;overflow-y:auto;padding-right:3px;">
          ${all
            .map(
              (loc) => `
            <div style="background:rgba(255,255,255,0.04);padding:6px 8px;border-radius:8px;">
              <div style="font-size:11px;color:var(--gold);font-weight:700;">#${loc.index} — ${escapeHtml(
                loc.title
              )}</div>
              <input class="text-input athlete-ans" data-loc="${
                loc.id
              }" placeholder="Concept anchored here..." style="margin-top:3px;" />
            </div>`
            )
            .join("")}
        </div>
        <button class="action-btn primary" id="btn-grade-exam">🏆 Score Memory Palace Exam</button>
      `;
      document.getElementById("btn-peek-ath").onclick = () => this.setRightSheet(false);

      panel.querySelectorAll(".athlete-ans").forEach((inp) => {
        inp.addEventListener("focus", () => {
          const loc = all.find((l) => l.id === inp.dataset.loc);
          if (loc) this.engine.flyToLocus(loc, 650);
        });
      });

      document.getElementById("btn-grade-exam").onclick = () => {
        let hits = 0;
        const results = [];
        panel.querySelectorAll(".athlete-ans").forEach((inp) => {
          const locId = inp.dataset.loc;
          const expected = (pState.lociEntries[locId]?.concept || "").trim();
          const guess = inp.value.trim();
          const ok = isFuzzyConceptMatch(guess, expected);
          if (ok) hits++;
          results.push({ locId, expected, guess, ok });
        });
        const speedBonus = Math.round((180 / Math.max(this.athleteStartBudget || 120, 30)) * 100);
        const score = hits * 100 + (hits > 0 ? speedBonus : 0);
        if (score > (pState.athleteBestScore || 0)) pState.athleteBestScore = score;
        if (score > (this.state.stats.athleteHighScore || 0)) this.state.stats.athleteHighScore = score;
        this.athleteResults = { hits, total: all.length, score, results };
        this.athletePhase = "results";
        this.engine.rebuildLociMarkers(this.currentPalaceMeta, pState, { hideSpoilers: false });
        this.cloud.saveState(this.state);
        this.renderSidebar();
        this.renderRightPanel();
      };
      return;
    }

    if (this.athletePhase === "results") {
      const R = this.athleteResults;
      const rank =
        R.hits >= R.total
          ? "Grandmaster of Memory"
          : R.hits >= R.total * 0.75
          ? "International Master"
          : R.hits >= R.total * 0.5
          ? "Spatial Adept"
          : "Apprentice Architect";

      panel.innerHTML = `
        <div class="sheet-handle"></div>
        <div class="panel-header">
          <div>
            <div class="panel-kicker">${rank}</div>
            <div class="panel-title">${R.hits}/${R.total} Loci • ${R.score} pts</div>
          </div>
          <button class="icon-close-btn" id="btn-ath-done-x">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:34dvh;overflow-y:auto;">
          ${R.results
            .map(
              (r, i) => `
            <div style="font-size:11.5px;padding:6px 8px;border-radius:7px;background:${
              r.ok ? "rgba(46,229,157,0.12)" : "rgba(255,77,109,0.13)"
            };">
              <strong>#${i + 1}:</strong> ${escapeHtml(r.expected || "(Empty)")}
              <div style="color:var(--text-muted);font-size:10.5px;">Recall: ${escapeHtml(r.guess || "—")}</div>
            </div>`
            )
            .join("")}
        </div>
        <div style="display:flex;gap:6px;">
          <button class="action-btn primary" id="btn-ath-room" style="flex:1;">✓ View Room</button>
          <button class="action-btn" id="btn-retry-athlete" style="flex:1;">Retry Sprint</button>
        </div>
      `;
      document.getElementById("btn-ath-done-x").onclick = () => this.setRightSheet(false);
      document.getElementById("btn-ath-room").onclick = () => this.setTrainingMode("encode", { keepStudioClosed: true });
      document.getElementById("btn-retry-athlete").onclick = () => {
        this.athletePhase = "setup";
        this.renderRightPanel();
      };
    }
  }

  updateAthleteBanner() {
    const banner = document.getElementById("floating-banner");
    if (this.athletePhase !== "memorize") {
      banner.classList.remove("visible");
      return;
    }
    banner.classList.add("visible");
    banner.innerHTML = `
      <span style="color:var(--gold);font-weight:800;" id="athlete-timer-lbl">⏱ ${this.athleteSecondsLeft}s</span>
      <span>Walk the unobstructed 3D room &amp; lock all totems!</span>
      <button class="action-btn primary" id="btn-finish-early" style="padding:4px 10px;">⚡ Test Now</button>
    `;
    document.getElementById("btn-finish-early").onclick = () => {
      clearInterval(this.athleteTimer);
      banner.classList.remove("visible");
      this.enterAthleteDistractor();
    };
  }

  startAthleteCountdown(onZero) {
    clearInterval(this.athleteTimer);
    this.athleteTimer = setInterval(() => {
      this.athleteSecondsLeft--;
      const lbl = document.getElementById("athlete-timer-lbl");
      if (lbl) lbl.textContent = `⏱ ${this.athleteSecondsLeft}s`;
      if (this.athleteSecondsLeft <= 0) {
        clearInterval(this.athleteTimer);
        document.getElementById("floating-banner").classList.remove("visible");
        onZero();
      }
    }, 1000);
  }

  enterAthleteDistractor() {
    this.athletePhase = "distractor";
    this.athleteSecondsLeft = 15;
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
      hideSpoilers: true,
      hideNumbers: false,
      showRoute: true,
    });
    this.renderSidebar();
    this.renderRightPanel();
    this.setRightSheet(true);
    this.startAthleteCountdown(() => {
      this.athletePhase = "exam";
      this.renderSidebar();
      this.renderRightPanel();
      this.setRightSheet(true);
    });
  }

  // ---------------------------------------------------------------------------
  // FREE ONLINE CLOUD STORAGE MODAL & BULK DECK IMPORTER
  // ---------------------------------------------------------------------------
  updateCloudPill({ state, provider }) {
    const pill = document.getElementById("btn-cloud");
    const shortMap = {
      local: `☁️ <span class="hide-mobile-text">Local</span>`,
      ready: `☁️ <span class="hide-mobile-text">${provider.toUpperCase()}</span>`,
      syncing: `↻ <span class="hide-mobile-text">Syncing</span>`,
      synced: `✓ <span class="hide-mobile-text">Synced</span>`,
      warning: `⚠ <span class="hide-mobile-text">Offline</span>`,
      error: `✕ <span class="hide-mobile-text">Error</span>`,
    };
    pill.innerHTML = shortMap[state] || `☁️ <span class="hide-mobile-text">Cloud</span>`;
  }

  readCloudModalOverrides() {
    return {
      provider: document.getElementById("cloud-provider").value,
      githubToken: document.getElementById("gh-token").value.trim(),
      gistId: document.getElementById("gh-gist-id").value.trim(),
      supabaseUrl: document.getElementById("sb-url").value.trim(),
      supabaseAnonKey: document.getElementById("sb-key").value.trim(),
      supabaseProfileId: document.getElementById("sb-profile").value.trim() || "default_athlete",
      supabaseSyncKey: document.getElementById("sb-sync-key").value.trim(),
    };
  }

  bindCloudModal() {
    const modal = document.getElementById("cloud-modal");
    document.getElementById("btn-cloud").addEventListener("click", () => {
      const cfg = this.cloud.config;
      document.getElementById("cloud-provider").value = cfg.provider;
      document.getElementById("gh-token").value = cfg.githubToken || "";
      document.getElementById("gh-gist-id").value = cfg.gistId || "";
      document.getElementById("sb-url").value = cfg.supabaseUrl || "";
      document.getElementById("sb-key").value = cfg.supabaseAnonKey || "";
      document.getElementById("sb-profile").value = cfg.supabaseProfileId || "default_athlete";
      document.getElementById("sb-sync-key").value = cfg.supabaseSyncKey || "";
      document.getElementById("sb-sql").textContent = SUPABASE_SQL_SNIPPET;
      this.toggleCloudProviderFields(cfg.provider);
      modal.classList.add("open");
    });

    document.getElementById("cloud-provider").addEventListener("change", (e) => {
      this.toggleCloudProviderFields(e.target.value);
    });

    document.getElementById("btn-close-cloud").addEventListener("click", () => {
      modal.classList.remove("open");
    });

    // Save & Auto-Close Modal so Room is Clear!
    document.getElementById("btn-save-cloud").addEventListener("click", async () => {
      this.cloud.saveConfig(this.readCloudModalOverrides());
      if (this.cloud.config.provider !== "local") {
        try {
          await this.cloud.pushToCloud(this.state);
          document.getElementById("gh-gist-id").value = this.cloud.config.gistId || "";
          modal.classList.remove("open");
          this.showToast("Synced online — viewing room!");
        } catch (err) {
          this.showToast(err.message);
        }
      } else {
        modal.classList.remove("open");
        this.showToast("Saved local IndexedDB mode");
      }
    });

    // Pull Latest uses live form inputs directly (fixing cross-device paste-and-pull!)
    document.getElementById("btn-pull-cloud").addEventListener("click", async () => {
      try {
        const overrides = this.readCloudModalOverrides();
        const remote = await this.cloud.pullFromCloud(overrides);
        if (remote && remote.palaces) {
          this.cloud.saveConfig(overrides);
          this.state = remote;
          await this.cloud.saveState(this.state);
          modal.classList.remove("open");
          await this.switchPalace(this.state.activePalaceId || "library");
          this.showToast("Pulled memory palaces from cloud!");
        } else {
          this.showToast("No cloud record found for that Profile ID & Passkey.");
        }
      } catch (err) {
        this.showToast(err.message);
      }
    });

    document.getElementById("btn-export-json").addEventListener("click", () => {
      this.cloud.exportJSONBackup(this.state);
    });

    document.getElementById("inp-import-json").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (parsed && parsed.palaces) {
            this.state = parsed;
            await this.cloud.saveState(this.state);
            modal.classList.remove("open");
            await this.switchPalace(this.state.activePalaceId || "library");
            this.showToast("Restored backup successfully!");
          }
        } catch {
          this.showToast("Invalid backup JSON file");
        }
      };
      reader.readAsText(file);
    });
  }

  toggleCloudProviderFields(provider) {
    document.getElementById("gist-fields").style.display = provider === "gist" ? "flex" : "none";
    document.getElementById("supabase-fields").style.display = provider === "supabase" ? "flex" : "none";
  }

  bindBulkDeckModal() {
    const modal = document.getElementById("bulk-modal");
    document.getElementById("btn-close-bulk").onclick = () => modal.classList.remove("open");
    document.getElementById("btn-apply-bulk").onclick = () => {
      const deckName = document.getElementById("bulk-name").value.trim() || "Custom Imported Study Deck";
      const lines = document
        .getElementById("bulk-lines")
        .value.split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return;

      const pState = this.currentPalaceState;
      pState.activeDeckName = deckName;
      this.allCurrentLoci.forEach((loc, idx) => {
        const line = lines[idx] || "";
        const parts = line.split(/\s*[-:—|]\s*/);
        const concept = (parts[0] || "").trim();
        const answer = parts.slice(1).join(" — ").trim() || concept;
        pState.lociEntries[loc.id] = {
          locusId: loc.id,
          index: loc.index,
          concept,
          answer,
          mnemonic: concept ? generateBizarreMnemonicSuggestion(loc, concept, answer) : "",
          sensory: [],
          totem: TOTEM_CATALOG[idx % TOTEM_CATALOG.length].id,
          color: TOTEM_CATALOG[idx % TOTEM_CATALOG.length].color,
          imageUrl: "",
          srs: { reps: 0, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0, lastGrade: null, history: [] },
        };
      });

      this.engine.rebuildLociMarkers(this.currentPalaceMeta, pState);
      this.cloud.saveState(this.state);
      this.renderSidebar();
      modal.classList.remove("open");
      // Auto-close both drawers so the newly populated 3D room is 100% unobstructed!
      this.setLeftDrawer(false);
      this.setRightSheet(false);
      this.showToast(`Mapped ${Math.min(lines.length, this.allCurrentLoci.length)} items — explore your 3D room!`);
    };
  }
}

function isFuzzyConceptMatch(guess, expected) {
  if (!expected) return true;
  if (!guess) return false;
  const g = guess.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const e = expected.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  if (!g) return false;
  if (e.includes(g) && g.length >= Math.min(4, e.length)) return true;
  const eWords = e.split(/\s+/).filter((w) => w.length > 3);
  return eWords.some((w) => g.includes(w));
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, "&quot;");
}

window.addEventListener("DOMContentLoaded", () => {
  const app = new MemoryPalaceApp();
  app.init().catch((err) => console.error("Failed to initialize Memory Palace:", err));
});
