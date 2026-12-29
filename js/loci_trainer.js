/**
 * Method of Loci Cognitive Training Engine
 * - Pre-built Starter Decks with vivid SMASHIN' SCOPE imagery + 3D Totems
 * - SM-2 Spaced Repetition Scheduler (Ease, Interval, Repetitions, Latency, Heatmap)
 * - Route Order Drill, Vivid Encoding Studio, Sequential/Reverse/Weak Recall, Speed Athlete Exam
 */

export const TOTEM_CATALOG = [
  { id: "crown", label: "Golden Crown", color: "#f5c451" },
  { id: "flame", label: "Blazing Torch", color: "#ff6b2b" },
  { id: "crystal", label: "Arcane Crystal", color: "#38e8ff" },
  { id: "sword", label: "Excalibur Blade", color: "#cfd8e8" },
  { id: "hourglass", label: "Time Hourglass", color: "#e5a93c" },
  { id: "lightning", label: "Thunderbolt", color: "#ffe14d" },
  { id: "key", label: "Skeleton Key", color: "#d99b26" },
  { id: "atom", label: "Quantum Atom", color: "#5ef2c2" },
  { id: "orb", label: "Celestial Sphere", color: "#a478ff" },
  { id: "shield", label: "Aegis Shield", color: "#4aa3ff" },
  { id: "heart", label: "Crimson Ruby", color: "#ff3e6c" },
  { id: "ankh", label: "Obelisk Beacon", color: "#ffd479" },
];

export const STARTER_DECKS = {
  neuroscience: {
    id: "neuroscience",
    name: "Neuroscience of Memory (12 Systems)",
    palaceId: "library",
    category: "Science & Medicine",
    items: [
      {
        concept: "Hippocampus",
        answer: "Consolidates spatial maps & episodic short-term memories into long-term cortex storage",
        mnemonic: "A giant glowing SEA-HORSE (hippocampus) violently spinning the brass astrolabe rings with its tail!",
        sensory: ["Sound: Metallic chime", "Motion: Rapid spinning"],
        totem: "orb",
        color: "#38e8ff",
      },
      {
        concept: "Entorhinal Grid Cells",
        answer: "Hexagonal spatial coordinate neurons that map physical room geometry for the Method of Loci",
        mnemonic: "Glowing golden HONEYCOMB HEXAGONS bursting out of the grandfather clock face as the pendulum slices them!",
        sensory: ["Sound: Deep gong", "Sight: Neon honeycomb"],
        totem: "hourglass",
        color: "#f5c451",
      },
      {
        concept: "Amygdala",
        answer: "Almond-shaped emotion & threat center that tags shocking/bizarre memories for instant retention",
        mnemonic: "Two flaming giant ALMONDS orbiting and smashing into the terrestrial globe like meteors!",
        sensory: ["Smell: Roasted almond smoke", "Emotion: Shock"],
        totem: "flame",
        color: "#ff6b2b",
      },
      {
        concept: "Long-Term Potentiation (LTP)",
        answer: "Persistent strengthening of synapses based on repeated synchronous firing ('neurons that fire together wire together')",
        mnemonic: "The marble bust above the fireplace shoots crackling LIGHTNING arcs welding two golden wires together!",
        sensory: ["Sound: Electric crackle", "Heat: Roaring hearth"],
        totem: "lightning",
        color: "#ffe14d",
      },
      {
        concept: "Acetylcholine (ACh)",
        answer: "Neuromodulator essential for focused attention and encoding new sensory associations",
        mnemonic: "A magnifying-glass laser beam from the Tiffany lamp melts emerald velvet into liquid glowing ink!",
        sensory: ["Sight: Blinding amber beam", "Touch: Velvet warmth"],
        totem: "crystal",
        color: "#5ef2c2",
      },
      {
        concept: "Theta Oscillations (4–8 Hz)",
        answer: "Rhythmic hippocampal brainwaves active during spatial navigation and deep memory encoding",
        mnemonic: "The crystal vitrine vibrates at a deep bass hum as turquoise waves ripple through the glass!",
        sensory: ["Sound: 6Hz sub-bass hum", "Motion: Rippling glass"],
        totem: "atom",
        color: "#38e8ff",
      },
      {
        concept: "Prefrontal Cortex (PFC)",
        answer: "Executive control hub managing working memory retrieval, rule switching, and interference suppression",
        mnemonic: "An orchestral conductor wearing a GOLDEN CROWN stands on the illuminated lectern directing flying pages!",
        sensory: ["Sound: Rustling vellum", "Sight: Floating manuscript"],
        totem: "crown",
        color: "#f5c451",
      },
      {
        concept: "Synaptic Pruning & Sleep Spindles",
        answer: "NREM slow-wave sleep replay that clears noise and cements newly encoded palace pathways",
        mnemonic: "A silver sword slides down the rolling library ladder shearing off cobwebs while stars snowfall!",
        sensory: ["Sound: Ringing steel", "Motion: Sliding ladder"],
        totem: "sword",
        color: "#cfd8e8",
      },
      {
        concept: "Dual-Coding Theory (Paivio)",
        answer: "Combining verbal concepts with vivid visual-spatial imagery doubles cortical retrieval pathways",
        mnemonic: "The brass balance scale weighs a glowing EYE on the left pan against a golden QUILL on the right!",
        sensory: ["Sight: Balanced twin pans", "Touch: Cool brass"],
        totem: "key",
        color: "#d99b26",
      },
      {
        concept: "Von Restorff Isolation Effect",
        answer: "Absurd, bizarre, standout stimuli are recalled vastly better than mundane uniform items",
        mnemonic: "A neon-pink flamingo shatters through the stained-glass window seat showering jewel prisms!",
        sensory: ["Sound: Shattering chimes", "Humor: Absurd contrast"],
        totem: "heart",
        color: "#ff3e6c",
      },
      {
        concept: "Testing Effect (Active Recall)",
        answer: "Effortful retrieval from memory strengthens neural traces far more than passive re-reading",
        mnemonic: "Obsidian chess pieces wrestle each other on the board, locking shields until you shout the password!",
        sensory: ["Sound: Stone clashing", "Action: Chess duel"],
        totem: "shield",
        color: "#4aa3ff",
      },
      {
        concept: "Spaced Repetition Curve (Ebbinghaus)",
        answer: "Reviewing right before forgetting exponentially flattens decay and locks memories permanently",
        mnemonic: "Each orbiting planet on the central celestial orrery ignites brighter every time it completes a wider orbit!",
        sensory: ["Sight: Blazing solar flare", "Motion: Planetary orbit"],
        totem: "ankh",
        color: "#ffd479",
      },
    ],
  },

  rhetoric_roman: {
    id: "rhetoric_roman",
    name: "Cicero's Classical Oratory & PAO (12 Pillars)",
    palaceId: "courtyard",
    category: "Classical Rhetoric & PAO",
    items: [
      {
        concept: "01 — Exordium (Magnetic Hook)",
        answer: "Capture immediate attention and establish ethos/credibility in the opening 30 seconds",
        mnemonic: "The bronze lion knockers roar alive, breathing golden sparks as the heavy portal swings wide!",
        sensory: ["Sound: Lion roar", "Heat: Bronze sparks"],
        totem: "flame",
        color: "#ff6b2b",
      },
      {
        concept: "02 — Narratio (Origin Frame)",
        answer: "Set the clear factual context, stakes, and story conflict concisely",
        mnemonic: "Red wine pours out of the terracotta amphorae painting a glowing timeline map across the stone!",
        sensory: ["Smell: Spiced wine", "Sight: Crimson stream"],
        totem: "hourglass",
        color: "#e5a93c",
      },
      {
        concept: "03 — Partitio (3-Point Roadmap)",
        answer: "Foreshadow the exact structure of your argument so the audience's mind has hooks ready",
        mnemonic: "The bronze sundial splits one sunbeam into THREE razor laser beams pointing across the courtyard!",
        sensory: ["Sight: Triple prism beam", "Touch: Warm marble"],
        totem: "ankh",
        color: "#ffd479",
      },
      {
        concept: "04 — Logos (Empirical Proof)",
        answer: "Anchor claims with undeniable quantitative evidence and causal mechanisms",
        mnemonic: "An iron anvil drops onto the marble exedra bench stamping glowing golden numbers into the stone!",
        sensory: ["Sound: Thunderous clang", "Sight: Stamped gold digits"],
        totem: "shield",
        color: "#4aa3ff",
      },
      {
        concept: "05 — Vivid Analogy (Concrete Bridge)",
        answer: "Translate abstract complexity into a familiar physical metaphor listeners immediately see",
        mnemonic: "The twin cypress trees twist together into a living green suspension bridge spanning the urns!",
        sensory: ["Smell: Crushed pine", "Motion: Twisting branches"],
        totem: "atom",
        color: "#5ef2c2",
      },
      {
        concept: "06 — Ethos (Earned Authority)",
        answer: "Demonstrate lived skin-in-the-game and transparent candor about trade-offs",
        mnemonic: "Apollo's marble statue places a glowing golden crown onto its own head and salutes!",
        sensory: ["Sight: Radiant marble", "Emotion: Reverence"],
        totem: "crown",
        color: "#f5c451",
      },
      {
        concept: "07 — Pathos (Emotional Ignition)",
        answer: "Connect the argument to human stakes, urgency, and visceral sensory imagery",
        mnemonic: "The bronze tripod brazier erupts into a 10-footphoenix of swirling ruby fire!",
        sensory: ["Heat: Blazing fire", "Sound: Crackling roar"],
        totem: "heart",
        color: "#ff3e6c",
      },
      {
        concept: "08 — Refutatio (Steel-Man & Counter)",
        answer: "State the strongest objection fairly, then dismantle it cleanly with decisive evidence",
        mnemonic: "A silver broadsword splits a dark shadow shield cleanly in half right on the mosaic star!",
        sensory: ["Sound: Steel ring", "Action: Clean parry"],
        totem: "sword",
        color: "#cfd8e8",
      },
      {
        concept: "09 — Memoria (Palace Cue Retrieval)",
        answer: "Speak unscripted by walking your Roman peristyle loci instead of reading notes",
        mnemonic: "Papyrus scrolls unroll themselves mid-air from the Pompeian fresco rack like flying carpets!",
        sensory: ["Sound: Snapping parchment", "Sight: Crimson wall"],
        totem: "key",
        color: "#d99b26",
      },
      {
        concept: "10 — Elocutio (Cadence & Contrast)",
        answer: "Use tricolon rhythm, antithesis, and strategic silence for memorable phrasing",
        mnemonic: "The lion fountain pulses water in rhythmic three-beat musical chimes into the marble basin!",
        sensory: ["Sound: Musical splash", "Touch: Cold mist"],
        totem: "crystal",
        color: "#38e8ff",
      },
      {
        concept: "11 — Actio (Vocal & Physical Presence)",
        answer: "Align posture, eye contact, and deliberate gesture from the speaker's rostrum",
        mnemonic: "A lightning bolt strikes the wax tablet on the Senator's podium, carving glowing runes!",
        sensory: ["Sound: Thunderclap", "Smell: Ozone & beeswax"],
        totem: "lightning",
        color: "#ffe14d",
      },
      {
        concept: "12 — Peroratio (Unforgettable Close)",
        answer: "Synthesize core insight, circle back to the opening hook, and leave one clear call to action",
        mnemonic: "The turquoise impluvium pool parts as the central marble obelisk launches a beacon into the sky!",
        sensory: ["Sight: Skyward light pillar", "Sound: Rushing water"],
        totem: "orb",
        color: "#a478ff",
      },
    ],
  },

  trading_discipline: {
    id: "trading_discipline",
    name: "Price Action & Risk Execution Protocol (12 Rules)",
    palaceId: "penthouse",
    category: "Market Execution & Risk",
    items: [
      {
        concept: "1. Higher-Timeframe Structure Bias",
        answer: "Mark M15/M5 major swing highs, lows, and directional market structure before looking at M1",
        mnemonic: "The glowing halo ring above the entry console projects a giant holographic mountain range!",
        sensory: ["Sight: Golden hologram", "Touch: Polished walnut"],
        totem: "crown",
        color: "#f5c451",
      },
      {
        concept: "2. Functional Support & Resistance Zones",
        answer: "Identify clean horizontal institutional rejection zones ('maximum levels'), never mid-range chop",
        mnemonic: "The faceted steel sculpture shoots laser barriers creating an impenetrable ceiling and floor!",
        sensory: ["Sound: Laser hum", "Sight: Chrome reflections"],
        totem: "shield",
        color: "#4aa3ff",
      },
      {
        concept: "3. Build-Up Consolidation Compression",
        answer: "Look for tight coil consolidation right against a key level signaling imminent expansion",
        mnemonic: "A coiled golden spring compresses under the black marble waterfall island until the slab trembles!",
        sensory: ["Motion: Vibrating marble", "Sound: Creaking tension"],
        totem: "lightning",
        color: "#ffe14d",
      },
      {
        concept: "4. Clean Impulsive Breakout Close",
        answer: "Wait for a full-bodied momentum candle body close beyond the zone—never front-run wicks",
        mnemonic: "Champagne corks blast cleanly through the wine vitrine glass in unison!",
        sensory: ["Sound: Loud pop", "Sight: Golden spray"],
        totem: "flame",
        color: "#ff6b2b",
      },
      {
        concept: "5. Pullback Retest Patience",
        answer: "Let price return to kiss the broken level instead of chasing extended green/red candles",
        mnemonic: "A boomerang loops across the walnut dining slab and lands gently right back on the center mark!",
        sensory: ["Motion: Smooth arc", "Sight: Dual halo rings"],
        totem: "hourglass",
        color: "#e5a93c",
      },
      {
        concept: "6. Sniper Rejection Wick Confirmation",
        answer: "Execute only after an M1 rejection wick + connecting momentum candle confirms buyers/sellers stepped in",
        mnemonic: "Looking through the brass skyline telescope, a sniper crosshair locks onto a glowing pin-bar star!",
        sensory: ["Sound: Crisp mechanical click", "Sight: Cyan crosshair"],
        totem: "key",
        color: "#38e8ff",
      },
      {
        concept: "7. Hard Risk & Margin Circuit Breaker",
        answer: "Pre-define exact invalidation stop / max session loss so one bad tick never liquidates capital",
        mnemonic: "An armored blue force-field dome wraps around the cream bouclé sofa repelling red fireballs!",
        sensory: ["Sound: Forcefield thrum", "Emotion: Calm safety"],
        totem: "atom",
        color: "#5ef2c2",
      },
      {
        concept: "8. Asymmetric Reward-to-Risk Filter",
        answer: "Only take setups offering clear room to the next opposing resistance/liquidity pool (>= 1:2.5 R:R)",
        mnemonic: "The suspended linear hearth shoots a flame 3x higher than its black marble base!",
        sensory: ["Heat: Rising thermal wave", "Sight: Tall orange ribbon"],
        totem: "ankh",
        color: "#ffd479",
      },
      {
        concept: "9. Red-Folder News Embargo",
        answer: "Stand flat 15 minutes before & after CPI/NFP/FOMC releases when spreads widen violently",
        mnemonic: "The three Rothko canvases flip around into flashing crimson SIREN warning signs!",
        sensory: ["Sound: Submarine klaxon", "Sight: Flashing crimson"],
        totem: "heart",
        color: "#ff3e6c",
      },
      {
        concept: "10. Milestone Profit Locking",
        answer: "Close or scale out systematically into opposing structure zones rather than hoping indefinitely",
        mnemonic: "A heavy steel vault door slams shut on the dual-screen studio desk locking stacks of gold bars!",
        sensory: ["Sound: Heavy vault thud", "Sight: Cyan blueprints"],
        totem: "crystal",
        color: "#38e8ff",
      },
      {
        concept: "11. Zero Revenge-Trading Rule",
        answer: "After 2 consecutive losses or hitting target, step away—emotion destroys statistical edge",
        mnemonic: "The ebony grand piano closes its fallboard gently and plays a calm resonant Zen chord!",
        sensory: ["Sound: Deep C-major chord", "Touch: Cool ivory keys"],
        totem: "orb",
        color: "#a478ff",
      },
      {
        concept: "12. Post-Session Journal & Withdrawal",
        answer: "Pay yourself realized gains and log every entry screenshot, MAE/MFE, and rule adherence score",
        mnemonic: "Golden leaves fall from the ancient Zen bonsai tree, turning into stamped ledger coins on white pebbles!",
        sensory: ["Sound: Clinking gold coins", "Smell: Fresh pine"],
        totem: "sword",
        color: "#cfd8e8",
      },
    ],
  },
};

export function createDefaultState(manifest) {
  const palaceData = {};
  for (const palace of manifest.palaces) {
    // Map matching starter deck by default so every palace starts alive & trainable immediately!
    const matchingDeck = Object.values(STARTER_DECKS).find((d) => d.palaceId === palace.id);
    const lociEntries = {};
    palace.loci.forEach((loc, idx) => {
      const seed = matchingDeck ? matchingDeck.items[idx] : null;
      lociEntries[loc.id] = {
        locusId: loc.id,
        index: loc.index,
        concept: seed ? seed.concept : "",
        answer: seed ? seed.answer : "",
        mnemonic: seed ? seed.mnemonic : "",
        sensory: seed ? [...seed.sensory] : [],
        totem: seed ? seed.totem : TOTEM_CATALOG[idx % TOTEM_CATALOG.length].id,
        color: seed ? seed.color : TOTEM_CATALOG[idx % TOTEM_CATALOG.length].color,
        imageUrl: "",
        // SM-2 Spaced Repetition Metadata
        srs: {
          reps: 0,
          ease: 2.5,
          intervalDays: 0,
          dueAt: null,
          lapses: 0,
          lastGrade: null, // 1=Again, 2=Hard, 3=Good, 4=Easy
          lastLatencyMs: null,
          history: [],
        },
      };
    });

    palaceData[palace.id] = {
      activeDeckName: matchingDeck ? matchingDeck.name : "Custom Memory Deck",
      customLoci: [], // Extra user-dropped 3D loci pins!
      lociEntries,
      routeMasteryBestTimeMs: null,
      athleteBestScore: 0,
    };
  }

  return {
    version: "1.0.0",
    activePalaceId: "library",
    stats: {
      totalReviews: 0,
      correctRecalls: 0,
      streakDays: 1,
      lastStudyDate: new Date().toISOString().slice(0, 10),
      athleteHighScore: 0,
    },
    palaces: palaceData,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * SM-2 / FSRS Hybrid Spaced Repetition Update
 * grade: 1 (Again), 2 (Hard), 3 (Good), 4 (Easy)
 */
export function gradeLocusRecall(entry, grade, latencyMs) {
  const srs = entry.srs || { reps: 0, ease: 2.5, intervalDays: 0, lapses: 0, history: [] };
  const now = Date.now();

  if (grade === 1) {
    srs.reps = 0;
    srs.lapses = (srs.lapses || 0) + 1;
    srs.intervalDays = 0.01; // ~15 minutes re-step
    srs.ease = Math.max(1.3, srs.ease - 0.2);
  } else {
    if (srs.reps === 0) {
      srs.intervalDays = grade === 4 ? 3 : grade === 3 ? 1 : 0.5;
    } else if (srs.reps === 1) {
      srs.intervalDays = grade === 4 ? 7 : grade === 3 ? 4 : 2;
    } else {
      const mult = grade === 4 ? srs.ease * 1.3 : grade === 2 ? 1.2 : srs.ease;
      srs.intervalDays = Math.round(srs.intervalDays * mult * 10) / 10;
    }
    srs.reps += 1;
    const easeDelta = 0.1 - (4 - grade) * (0.08 + (4 - grade) * 0.02);
    srs.ease = Math.max(1.3, Math.min(3.2, Math.round((srs.ease + easeDelta) * 100) / 100));
  }

  srs.lastGrade = grade;
  srs.lastLatencyMs = latencyMs;
  srs.dueAt = new Date(now + srs.intervalDays * 86400 * 1000).toISOString();
  srs.history = [...(srs.history || []).slice(-19), { t: now, g: grade, ms: latencyMs }];
  entry.srs = srs;
  return srs;
}

export function getLocusMasteryStatus(entry) {
  if (!entry || !entry.concept) return "empty";
  const srs = entry.srs;
  if (!srs || srs.lastGrade === null) return "encoded";
  if (srs.lastGrade === 1 || (srs.lastGrade === 2 && srs.reps <= 1)) return "weak";
  if (srs.lastGrade === 4 || (srs.reps >= 2 && srs.lastGrade >= 3)) return "mastered";
  return "learning";
}

export function generateBizarreMnemonicSuggestion(locusMeta, concept, answer) {
  const verbs = [
    "explodes out of",
    "wrestles violently atop",
    "melts into glowing liquid gold across",
    "shoots crackling lightning bolts into",
    "freezes solid and shatters against",
    "levitates wildly above",
  ];
  const v = verbs[Math.abs((concept || "x").length + locusMeta.index) % verbs.length];
  return `Imagine a giant exaggerated "${concept || "Target Concept"}" (${
    (answer || "key idea").slice(0, 55)
  }) as it ${v} the ${locusMeta.title} — ${locusMeta.sensoryCue.toLowerCase()}!`;
}
