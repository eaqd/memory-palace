/**
 * Main Application Controller
 * Connects Blender .glb Three.js PalaceEngine + Method of Loci Cognitive Trainer + Free Cloud Storage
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

    // Training session state
    this.routeDrillIndex = 0;
    this.routeDrillStartMs = 0;
    this.routeDrillMistakes = 0;

    this.recallOrder = "forward"; // "forward" | "reverse" | "weak"
    this.recallQueue = [];
    this.recallCursor = 0;
    this.recallRevealed = false;
    this.recallCardStartMs = 0;
    this.recallSessionCorrect = 0;
    this.recallSessionTotal = 0;

    // Speed Athlete mode state
    this.athletePhase = "setup"; // "setup" | "memorize" | "distractor" | "exam" | "results"
    this.athleteTimer = null;
    this.athleteSecondsLeft = 90;
    this.athleteMathQ = { a: 17, b: 28, ans: 45 };
    this.athleteAnswers = {};

    this.cloud = new CloudStorageManager((status) => this.updateCloudPill(status));
    this.engine = null;
  }

  async init() {
    const res = await fetch("assets/palaces_manifest.json");
    this.manifest = await res.json();

    this.state = await this.cloud.loadState(() => createDefaultState(this.manifest));

    this.engine = new PalaceEngine(
      document.getElementById("viewport"),
      document.getElementById("minimap"),
      {
        onLocusClicked: (id, meta) => this.handle3DLocusClick(id, meta),
        onCustomLocusPlaced: (coords) => this.finishCustomLocusPlacement(coords),
        onNavModeChange: (nav) => this.onNavModeChanged(nav),
      }
    );

    this.bindTopUI();
    this.bindCloudModal();
    this.bindBulkDeckModal();

    const syncTopOffset = () => {
      const topbar = document.querySelector(".topbar");
      if (topbar) {
        document.documentElement.style.setProperty("--sidebar-top", `${topbar.offsetHeight + 22}px`);
      }
    };
    syncTopOffset();
    new ResizeObserver(syncTopOffset).observe(document.querySelector(".topbar"));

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

  showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.style.display = "none";
    }, 2800);
  }

  bindTopUI() {
    // Palace Tabs
    const tabsWrap = document.getElementById("palace-tabs");
    tabsWrap.innerHTML = "";
    for (const p of this.manifest.palaces) {
      const btn = document.createElement("button");
      btn.className = "tab-btn";
      btn.dataset.palace = p.id;
      btn.textContent = p.name;
      btn.addEventListener("click", () => this.switchPalace(p.id));
      tabsWrap.appendChild(btn);
    }

    // Mode Tabs
    document.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => this.setTrainingMode(btn.dataset.mode));
    });

    // Tour & Walk buttons
    document.getElementById("btn-tour").addEventListener("click", () => {
      if (this.engine.isTouring) {
        this.engine.stopGuidedTour();
        document.getElementById("btn-tour").textContent = "▶ Auto-Walk";
      } else {
        document.getElementById("btn-tour").textContent = "⏹ Stop Walk";
        this.engine.startGuidedTour(this.allCurrentLoci, (loc) => {
          this.selectedLocusId = loc.id;
          this.renderSidebar();
          if (this.mode === "encode") this.renderRightPanel();
        });
      }
    });

    document.getElementById("btn-fp").addEventListener("click", () => {
      this.engine.toggleWalkMode();
    });

    document.getElementById("btn-add-locus").addEventListener("click", () => {
      this.engine.placeCustomLocusMode = !this.engine.placeCustomLocusMode;
      this.showToast(
        this.engine.placeCustomLocusMode
          ? "Click any 3D surface inside the palace to drop a new Custom Locus!"
          : "Custom Locus placement canceled"
      );
    });

    // Starter Deck Switcher
    const deckSel = document.getElementById("deck-select");
    deckSel.addEventListener("change", (e) => {
      const val = e.target.value;
      if (!val) return;
      if (val === "__blank__") {
        this.applyBlankDeck();
      } else if (val === "__import__") {
        document.getElementById("bulk-modal").classList.add("open");
      } else if (STARTER_DECKS[val]) {
        this.applyStarterDeck(STARTER_DECKS[val]);
      }
      e.target.value = "";
    });
  }

  onNavModeChanged(nav) {
    const btn = document.getElementById("btn-fp");
    const cross = document.getElementById("crosshair");
    if (nav === "walk") {
      btn.textContent = "Esc Exit Walk";
      btn.classList.add("active");
      cross.style.display = "block";
    } else {
      btn.textContent = "🚶 Walk (F)";
      btn.classList.remove("active");
      cross.style.display = "none";
    }
  }

  async switchPalace(palaceId) {
    clearInterval(this.athleteTimer);
    this.state.activePalaceId = palaceId;
    document.querySelectorAll("[data-palace]").forEach((b) => {
      b.classList.toggle("active", b.dataset.palace === palaceId);
    });
    document.getElementById("btn-tour").textContent = "▶ Auto-Walk";

    const meta = this.currentPalaceMeta;
    const pState = this.currentPalaceState;
    document.getElementById("brand-sub").textContent = `${meta.subtitle} • ${meta.era}`;

    await this.engine.loadPalace(meta, pState);
    const first = this.allCurrentLoci[0];
    this.selectedLocusId = first ? first.id : null;
    this.setTrainingMode("encode");
  }

  setTrainingMode(mode) {
    clearInterval(this.athleteTimer);
    this.engine.stopGuidedTour();
    document.getElementById("btn-tour").textContent = "▶ Auto-Walk";
    this.mode = mode;

    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });

    if (mode === "encode") {
      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
        hideSpoilers: false,
        hideNumbers: false,
        showRoute: true,
      });
    } else if (mode === "route_drill") {
      this.routeDrillIndex = 0;
      this.routeDrillMistakes = 0;
      this.routeDrillStartMs = performance.now();
      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
        hideSpoilers: true,
        hideNumbers: true,
        showRoute: false,
      });
      this.showToast("Route Order Drill: Click Locus #1 in the 3D room to begin!");
    } else if (mode === "recall") {
      this.startRecallSession(this.recallOrder);
    } else if (mode === "speed_athlete") {
      this.athletePhase = "setup";
      this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState, {
        hideSpoilers: false,
        hideNumbers: false,
        showRoute: true,
      });
    }

    this.renderSidebar();
    this.renderRightPanel();
  }

  handle3DLocusClick(locusId, locusMeta) {
    if (this.mode === "route_drill") {
      const expected = this.allCurrentLoci[this.routeDrillIndex];
      if (!expected) return;
      if (locusId === expected.id) {
        this.routeDrillIndex++;
        this.engine.flyToLocus(locusMeta, 750);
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
        this.showToast(`Out of order! Looking for Locus #${expected.index} (${expected.zone})`);
      }
      this.renderRightPanel();
      return;
    }

    this.selectedLocusId = locusId;
    this.engine.flyToLocus(locusMeta, 950);
    this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState);
    this.renderSidebar();
    if (this.mode === "encode") {
      this.renderRightPanel();
    }
  }

  finishCustomLocusPlacement(coords) {
    const nextIdx = this.allCurrentLoci.length + 1;
    const id = `custom_locus_${Date.now()}`;
    const newLocus = {
      index: nextIdx,
      id,
      title: `Custom Architectural Spot #${nextIdx}`,
      zone: "Custom Placed Locus",
      sensoryCue: "Distinct spatial spot you anchored directly in 3D space",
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
    this.engine.flyToLocus(newLocus, 900);
    this.cloud.saveState(this.state);
    this.renderSidebar();
    this.renderRightPanel();
    this.showToast(`Added Custom Locus #${nextIdx}!`);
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
    this.renderRightPanel();
    this.showToast(`Loaded "${deck.name}" across 12 loci!`);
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
    this.renderRightPanel();
    this.showToast("Cleared loci — ready for your custom associations!");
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
            hideSpoilers
              ? "Hidden during Recall"
              : escapeHtml(entry?.concept || "(Empty — Click to encode)")
          }</div>
          <div class="locus-landmark">${escapeHtml(loc.title)}</div>
        </div>
      `;
      row.addEventListener("click", () => {
        if (this.mode === "route_drill") {
          this.handle3DLocusClick(loc.id, loc);
          return;
        }
        this.selectedLocusId = loc.id;
        this.engine.flyToLocus(loc, 900);
        this.engine.rebuildLociMarkers(this.currentPalaceMeta, this.currentPalaceState);
        this.renderSidebar();
        if (this.mode === "encode") this.renderRightPanel();
      });
      listEl.appendChild(row);
    }
  }

  renderRightPanel() {
    const panel = document.getElementById("right-panel");
    if (this.mode === "encode") {
      this.renderEncodePanel(panel);
    } else if (this.mode === "route_drill") {
      this.renderRouteDrillPanel(panel);
    } else if (this.mode === "recall") {
      this.renderRecallPanel(panel);
    } else if (this.mode === "speed_athlete") {
      this.renderSpeedAthletePanel(panel);
    }
  }

  // ---------------------------------------------------------------------------
  // MODE 1: VIVID ENCODING STUDIO (SMASHIN' SCOPE + 3D TOTEM + IMAGE ANCHOR)
  // ---------------------------------------------------------------------------
  renderEncodePanel(panel) {
    const all = this.allCurrentLoci;
    const loc = all.find((l) => l.id === this.selectedLocusId) || all[0];
    if (!loc) return;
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
      ? `Interval: ${srs.intervalDays}d • Ease: ${srs.ease} • Reps: ${srs.reps}`
      : "Not yet tested in Active Recall";

    panel.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-kicker">Locus #${loc.index} • ${escapeHtml(loc.zone)}</div>
          <div class="panel-title">${escapeHtml(loc.title)}</div>
        </div>
        <div style="display:flex;gap:4px;">
          <button class="action-btn" id="btn-prev-loc" title="Previous Locus">←</button>
          <button class="action-btn" id="btn-next-loc" title="Next Locus">→</button>
        </div>
      </div>

      <div class="sensory-box">
        <strong>Spatial Sensory Hook:</strong> ${escapeHtml(loc.sensoryCue)}
      </div>

      <div class="field-group">
        <label>Target Concept / Cue</label>
        <input class="text-input" id="inp-concept" placeholder="e.g. Hippocampus, Rule #1, Foreign Word..." value="${escapeAttr(
          entry.concept
        )}" />
      </div>

      <div class="field-group">
        <label>Definition / Fact to Recall</label>
        <textarea class="textarea-input" id="inp-answer" placeholder="What exact fact, formula, or speech point must this trigger?">${escapeHtml(
          entry.answer
        )}</textarea>
      </div>

      <div class="field-group">
        <label>
          <span>Vivid Bizarre Action (SMASHIN' SCOPE)</span>
          <button class="link-btn" id="btn-auto-mnemonic">✨ Generate Bizarre Scene</button>
        </label>
        <textarea class="textarea-input" id="inp-mnemonic" placeholder="Make it oversized, colliding, noisy, absurd, and interacting physically with the ${escapeAttr(
          loc.title
        )}!">${escapeHtml(entry.mnemonic)}</textarea>
      </div>

      <div class="field-group">
        <label>3D Visual Totem Anchored on Locus</label>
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
          <span>Optional 3D Floating Image Billboard</span>
          <label class="link-btn" style="cursor:pointer;">
            📤 Upload Image <input type="file" id="inp-img-file" accept="image/*" style="display:none;" />
          </label>
        </label>
        <input class="text-input" id="inp-img-url" placeholder="Or paste image URL (auto-synced to cloud)" value="${escapeAttr(
          entry.imageUrl || ""
        )}" />
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:2px;">
        <span style="font-size:10.5px;color:var(--text-muted);">${srsSummary}</span>
        <button class="action-btn primary" id="btn-save-locus">Anchor to 3D Locus</button>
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

    document.getElementById("btn-auto-mnemonic").addEventListener("click", () => {
      const c = document.getElementById("inp-concept").value.trim();
      const a = document.getElementById("inp-answer").value.trim();
      document.getElementById("inp-mnemonic").value = generateBizarreMnemonicSuggestion(loc, c, a);
    });

    document.getElementById("inp-img-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.showToast("Processing & syncing mnemonic image...");
      const url = await this.cloud.uploadMnemonicImage(file);
      document.getElementById("inp-img-url").value = url;
      this.showToast("Image ready — click Anchor to 3D Locus!");
    });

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
  // MODE 2: ARCHITECTURAL ROUTE ORDER DRILL (SPATIAL FAMILIARIZATION)
  // ---------------------------------------------------------------------------
  renderRouteDrillPanel(panel) {
    const all = this.allCurrentLoci;
    const done = this.routeDrillIndex >= all.length;
    const best = this.currentPalaceState.routeMasteryBestTimeMs;
    const target = all[this.routeDrillIndex];

    panel.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-kicker">Step 1 of Method of Loci</div>
          <div class="panel-title">Architectural Route Drill</div>
        </div>
      </div>

      <div class="sensory-box">
        Memory champions never encode facts before locking the <strong>exact physical sequence</strong> into hippocampal place cells. All numbers & golden threads are hidden—click the 3D landmarks in order <strong>1 → ${all.length}</strong>!
      </div>

      ${
        done
          ? `<div style="padding:14px;background:rgba(46,229,157,0.12);border:1px solid var(--emerald);border-radius:10px;text-align:center;">
               <div style="font-size:18px;font-weight:800;color:var(--emerald);">Route Sequence Mastered!</div>
               <div style="font-size:12.5px;margin-top:6px;">Mistakes: <strong>${this.routeDrillMistakes}</strong> • Best Time: <strong>${
              best ? (best / 1000).toFixed(1) + "s" : "—"
            }</strong></div>
               <button class="action-btn primary" id="btn-restart-route" style="margin-top:12px;">Run Route Drill Again</button>
             </div>`
          : `<div style="padding:12px;background:rgba(255,255,255,0.04);border-radius:10px;">
               <div style="font-size:12px;color:var(--text-muted);">Next Spatial Checkpoint:</div>
               <div style="font-size:18px;font-weight:800;color:var(--gold);margin:4px 0;">Find Locus #${
                 this.routeDrillIndex + 1
               } of ${all.length}</div>
               <div style="font-size:11.5px;color:#cbd3e6;">Zone Hint: <em>${escapeHtml(target.zone)}</em></div>
               <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;">Mistakes so far: ${
                 this.routeDrillMistakes
               }</div>
             </div>`
      }
    `;

    const restartBtn = document.getElementById("btn-restart-route");
    if (restartBtn) {
      restartBtn.addEventListener("click", () => this.setTrainingMode("route_drill"));
    }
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
        const ea = pState.lociEntries[a.id]?.srs?.ease ?? 2.0;
        const eb = pState.lociEntries[b.id]?.srs?.ease ?? 2.0;
        return ea - eb;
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
      this.engine.flyToLocus(this.recallQueue[0], 1050);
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
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Palace Walk Complete</div>
            <div class="panel-title">Session Recall: ${pct}%</div>
          </div>
        </div>
        <div class="sensory-box">
          Recalled <strong>${this.recallSessionCorrect} / ${this.recallSessionTotal}</strong> loci cleanly. Any missed "Ghost Loci" are now highlighted crimson in 3D—visit Encode mode to exaggerate their bizarre action!
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="action-btn primary" id="btn-rec-fwd">Walk Forward (1→N)</button>
          <button class="action-btn" id="btn-rec-rev">Walk Reverse (N→1)</button>
          <button class="action-btn" id="btn-rec-weak">Drill Weak Loci</button>
        </div>
      `;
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
      <div class="panel-header">
        <div>
          <div class="panel-kicker">Active Recall (${this.recallCursor + 1} / ${this.recallQueue.length})</div>
          <div class="panel-title">Locus #${loc.index}: ${escapeHtml(loc.title)}</div>
        </div>
        <select class="select-input" id="sel-recall-order" style="width:122px;padding:4px 6px;font-size:11px;">
          <option value="forward" ${this.recallOrder === "forward" ? "selected" : ""}>Forward 1→N</option>
          <option value="reverse" ${this.recallOrder === "reverse" ? "selected" : ""}>Reverse N→1</option>
          <option value="weak" ${this.recallOrder === "weak" ? "selected" : ""}>Weak First</option>
        </select>
      </div>

      <div class="sensory-box">
        Look closely at the <strong>${escapeHtml(loc.title)}</strong> in 3D (${escapeHtml(
      loc.sensoryCue
    )}). What bizarre scene & concept happens right here?
      </div>

      <div class="field-group">
        <label>Type Your Recall (Optional Active Testing)</label>
        <input class="text-input" id="inp-recall-guess" placeholder="What concept & fact is anchored here?" />
      </div>

      ${
        !this.recallRevealed
          ? `<button class="action-btn primary" id="btn-reveal-card" style="padding:11px;">👁 Reveal 3D Totem & Answer (Space)</button>`
          : `
            <div style="background:rgba(255,255,255,0.05);border:1px solid var(--gold);border-radius:10px;padding:11px;display:flex;flex-direction:column;gap:6px;">
              <div style="font-size:14px;font-weight:800;color:var(--gold);">${escapeHtml(
                entry?.concept || "(Empty Locus)"
              )}</div>
              <div style="font-size:12.5px;color:#eef2fa;line-height:1.4;">${escapeHtml(
                entry?.answer || "No definition encoded yet."
              )}</div>
              <div style="font-size:11.5px;color:#a5b4cf;font-style:italic;border-top:1px solid rgba(255,255,255,0.08);padding-top:6px;">
                Mnemonic: ${escapeHtml(entry?.mnemonic || "—")}
              </div>
            </div>
            <div style="font-size:11px;color:var(--text-muted);text-align:center;">Grade retrieval effort (updates SM-2 interval):</div>
            <div class="srs-grid">
              <button class="srs-btn srs-again" data-grade="1">Again<br/><span style="font-weight:500;font-size:9.5px;">Ghost</span></button>
              <button class="srs-btn srs-hard" data-grade="2">Hard<br/><span style="font-weight:500;font-size:9.5px;">12h–2d</span></button>
              <button class="srs-btn srs-good" data-grade="3">Good<br/><span style="font-weight:500;font-size:9.5px;">1d–4d+</span></button>
              <button class="srs-btn srs-easy" data-grade="4">Easy<br/><span style="font-weight:500;font-size:9.5px;">3d–7d+</span></button>
            </div>
          `
      }
    `;

    document.getElementById("sel-recall-order").addEventListener("change", (e) => {
      this.startRecallSession(e.target.value);
      this.renderSidebar();
      this.renderRightPanel();
    });

    const revealBtn = document.getElementById("btn-reveal-card");
    if (revealBtn) {
      revealBtn.addEventListener("click", () => {
        this.recallRevealed = true;
        // Temporarily unhide totems so the 3D totem pops onto the locus visually!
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
          this.engine.flyToLocus(nextLoc, 950);
        }

        this.cloud.saveState(this.state);
        this.renderSidebar();
        this.renderRightPanel();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // MODE 4: SPEED MEMORY ATHLETE ARENA (TIMED ENCODE -> DISTRACTOR -> EXAM)
  // ---------------------------------------------------------------------------
  renderSpeedAthletePanel(panel) {
    const all = this.allCurrentLoci;
    const pState = this.currentPalaceState;

    if (this.athletePhase === "setup") {
      panel.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-kicker">World Memory Championship Protocol</div>
            <div class="panel-title">Speed Athlete Challenge</div>
          </div>
        </div>
        <div class="sensory-box">
          1. <strong>Timed Encoding Sprint:</strong> Walk the 3D palace & visualize all ${all.length} loci.<br/>
          2. <strong>15s Interference Buffer:</strong> Quick arithmetic clears short-term phonological loop.<br/>
          3. <strong>Sequential Palace Exam:</strong> Reconstruct every locus in order for an Athlete Score!
        </div>
        <div class="field-group">
          <label>Encoding Sprint Duration</label>
          <select class="select-input" id="sel-athlete-sec">
            <option value="60">60 Seconds (Grandmaster Pace — 5s/locus)</option>
            <option value="120" selected>120 Seconds (Competition Standard — 10s/locus)</option>
            <option value="180">180 Seconds ( Apprentice Pace — 15s/locus)</option>
          </select>
        </div>
        <div style="font-size:12px;color:var(--gold);">Palace High Score: <strong>${
          pState.athleteBestScore || 0
        } pts</strong></div>
        <button class="action-btn primary" id="btn-start-athlete">🔥 Begin Timed Encoding Sprint</button>
      `;
      document.getElementById("btn-start-athlete").onclick = () => {
        this.athleteSecondsLeft = Number(document.getElementById("sel-athlete-sec").value);
        this.athleteStartBudget = this.athleteSecondsLeft;
        this.athletePhase = "memorize";
        this.engine.flyToLocus(all[0], 900);
        this.startAthleteCountdown(() => this.enterAthleteDistractor());
        this.renderRightPanel();
      };
      return;
    }

    if (this.athletePhase === "memorize") {
      panel.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Phase 1 • Rapid Spatial Encoding</div>
            <div class="panel-title" id="athlete-timer-lbl" style="color:var(--gold);font-size:22px;">${this.athleteSecondsLeft}s remaining</div>
          </div>
        </div>
        <div class="sensory-box">
          Click through Loci 1 → ${all.length} (or run Auto-Walk) and lock each 3D totem firmly onto its physical surface!
        </div>
        <button class="action-btn primary" id="btn-finish-early">⚡ Ready Early — Lock & Test Now</button>
      `;
      document.getElementById("btn-finish-early").onclick = () => {
        clearInterval(this.athleteTimer);
        this.enterAthleteDistractor();
      };
      return;
    }

    if (this.athletePhase === "distractor") {
      panel.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Phase 2 • Working-Memory Flush</div>
            <div class="panel-title" id="athlete-timer-lbl" style="color:var(--cyan);">${this.athleteSecondsLeft}s Buffer</div>
          </div>
        </div>
        <div class="sensory-box">
          Solving quick arithmetic clears short-term echoic memory so your recall comes purely from your 3D spatial palace!
        </div>
        <div style="font-size:18px;font-weight:800;text-align:center;padding:8px;">
          ${this.athleteMathQ.a} + ${this.athleteMathQ.b} = ?
        </div>
        <input class="text-input" id="inp-math" placeholder="Type sum..." />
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
        <div class="panel-header">
          <div>
            <div class="panel-kicker">Phase 3 • Sequential Recall Sheet</div>
            <div class="panel-title">Reconstruct All ${all.length} Loci</div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;max-height:56vh;overflow-y:auto;padding-right:4px;">
          ${all
            .map(
              (loc) => `
            <div style="background:rgba(255,255,255,0.04);padding:7px 9px;border-radius:8px;">
              <div style="font-size:11px;color:var(--gold);font-weight:700;">#${loc.index} — ${escapeHtml(
                loc.title
              )}</div>
              <input class="text-input athlete-ans" data-loc="${
                loc.id
              }" placeholder="Concept anchored here..." style="margin-top:4px;padding:6px 8px;" />
            </div>`
            )
            .join("")}
        </div>
        <button class="action-btn primary" id="btn-grade-exam">🏆 Score Memory Palace Exam</button>
      `;

      panel.querySelectorAll(".athlete-ans").forEach((inp) => {
        inp.addEventListener("focus", () => {
          const loc = all.find((l) => l.id === inp.dataset.loc);
          if (loc) this.engine.flyToLocus(loc, 700);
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
        <div class="panel-header">
          <div>
            <div class="panel-kicker">${rank}</div>
            <div class="panel-title">${R.hits}/${R.total} Loci • ${R.score} pts</div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:52vh;overflow-y:auto;">
          ${R.results
            .map(
              (r, i) => `
            <div style="font-size:11.5px;padding:6px 8px;border-radius:7px;background:${
              r.ok ? "rgba(46,229,157,0.12)" : "rgba(255,77,109,0.13)"
            };">
              <strong>#${i + 1}:</strong> ${escapeHtml(r.expected || "(Empty)")}
              <div style="color:var(--text-muted);font-size:10.5px;">Your recall: ${escapeHtml(
                r.guess || "—"
              )}</div>
            </div>`
            )
            .join("")}
        </div>
        <button class="action-btn primary" id="btn-retry-athlete">Run Another Sprint</button>
      `;
      document.getElementById("btn-retry-athlete").onclick = () => {
        this.athletePhase = "setup";
        this.renderRightPanel();
      };
    }
  }

  startAthleteCountdown(onZero) {
    clearInterval(this.athleteTimer);
    this.athleteTimer = setInterval(() => {
      this.athleteSecondsLeft--;
      const lbl = document.getElementById("athlete-timer-lbl");
      if (lbl) lbl.textContent = `${this.athleteSecondsLeft}s remaining`;
      if (this.athleteSecondsLeft <= 0) {
        clearInterval(this.athleteTimer);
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
    this.startAthleteCountdown(() => {
      this.athletePhase = "exam";
      this.renderSidebar();
      this.renderRightPanel();
    });
  }

  // ---------------------------------------------------------------------------
  // FREE ONLINE CLOUD STORAGE MODAL & BULK DECK IMPORTER
  // ---------------------------------------------------------------------------
  updateCloudPill({ state, provider, message }) {
    const pill = document.getElementById("btn-cloud");
    const labelMap = {
      local: "☁️ Connect Free Cloud Storage",
      ready: `☁️ ${provider.toUpperCase()} Ready`,
      syncing: "↻ Syncing Online...",
      synced: `✓ ${provider.toUpperCase()} Cloud Synced`,
      warning: "⚠ Offline Cache",
      error: "✕ Cloud Sync Error",
    };
    pill.textContent = labelMap[state] || message || "☁️ Cloud Storage";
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

    document.getElementById("btn-save-cloud").addEventListener("click", async () => {
      this.cloud.saveConfig({
        provider: document.getElementById("cloud-provider").value,
        githubToken: document.getElementById("gh-token").value.trim(),
        gistId: document.getElementById("gh-gist-id").value.trim(),
        supabaseUrl: document.getElementById("sb-url").value.trim(),
        supabaseAnonKey: document.getElementById("sb-key").value.trim(),
        supabaseProfileId: document.getElementById("sb-profile").value.trim() || "default_athlete",
        supabaseSyncKey: document.getElementById("sb-sync-key").value.trim(),
      });
      if (this.cloud.config.provider !== "local") {
        try {
          await this.cloud.pushToCloud(this.state);
          document.getElementById("gh-gist-id").value = this.cloud.config.gistId || "";
          this.showToast("Synced all memory palaces to free online cloud storage!");
        } catch (err) {
          this.showToast(err.message);
        }
      } else {
        this.showToast("Saved local IndexedDB mode");
      }
    });

    document.getElementById("btn-pull-cloud").addEventListener("click", async () => {
      try {
        const remote = await this.cloud.pullFromCloud();
        if (remote && remote.palaces) {
          this.state = remote;
          await this.switchPalace(this.state.activePalaceId || "library");
          this.showToast("Pulled latest memory palaces from online storage!");
        } else {
          this.showToast("No remote state found yet—click Save & Push first.");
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
            await this.switchPalace(this.state.activePalaceId || "library");
            modal.classList.remove("open");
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
      this.renderRightPanel();
      modal.classList.remove("open");
      this.showToast(`Mapped ${Math.min(lines.length, this.allCurrentLoci.length)} items onto 3D loci!`);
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
