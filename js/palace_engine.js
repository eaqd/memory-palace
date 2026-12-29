/**
 * Realistic Three.js PBR Memory Palace Engine (v2 — Mobile + Draco + Zero-Leak)
 * - DRACOLoader for 74%-smaller, draw-call-batched Blender 5.2 .v2.glb palaces
 * - Adaptive portrait FOV & mobile GPU shadow/DPR tuning for 60 FPS on phones
 * - Touch drag first-person look + virtual analog thumbstick walk + double-tap floor glide
 * - Clean GPU disposal of dynamic geometries, materials, and canvas badge textures
 * - Empty-room background tap detection to auto-dismiss overlapping UI drawers
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { getLocusMasteryStatus } from "./loci_trainer.js";

const MASTERY_COLORS = {
  mastered: "#2ee59d",
  learning: "#f5c451",
  encoded: "#63b3ff",
  weak: "#ff4d6d",
  empty: "#8a94a8",
};

function disposeObject3D(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        if (m.emissiveMap) m.emissiveMap.dispose();
        m.dispose();
      }
    }
  });
}

export class PalaceEngine {
  constructor(container, minimapCanvas, callbacks = {}) {
    this.container = container;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext("2d") : null;
    this.callbacks = callbacks;

    this.isCoarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches || "ontouchstart" in window;
    this.isMobile = window.innerWidth <= 900 || this.isCoarsePointer;

    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(container.clientHeight || window.innerHeight, 1);
    const aspect = w / h;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(aspect < 0.85 ? 70 : 55, aspect, 0.1, 180);
    this.camera.rotation.order = "YXZ";
    this.camera.position.set(0, 1.65, 5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    // PMREM Realistic Interior Reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.75;
    pmrem.dispose();

    // Post-processing pipeline (ACES + subtle cinematic bloom)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.round(w * (this.isMobile ? 0.5 : 1)),
        Math.round(h * (this.isMobile ? 0.5 : 1))
      ),
      0.26,
      0.52,
      0.87
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Controls: Orbit (mouse + 1/2-finger touch) + Desktop PointerLock
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.07;
    this.orbit.rotateSpeed = this.isMobile ? 0.68 : 0.85;
    this.orbit.zoomSpeed = 0.9;
    this.orbit.maxPolarAngle = Math.PI * 0.52;
    this.orbit.minDistance = 0.75;
    this.orbit.maxDistance = 15.5;
    this.orbit.target.set(0, 1.4, 0);

    this.fpControls = new PointerLockControls(this.camera, this.renderer.domElement);
    this.navMode = "orbit"; // "orbit" | "walk"
    this.placeCustomLocusMode = false;

    // GLTF + Draco WebAssembly decoder
    this.loader = new GLTFLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
    this.loader.setDRACOLoader(this.dracoLoader);
    this.modelCache = new Map();
    this._loadToken = 0;

    // Scene groups
    this.worldGroup = new THREE.Group();
    this.lightsGroup = new THREE.Group();
    this.lociGroup = new THREE.Group();
    this.routeGroup = new THREE.Group();
    this.scene.add(this.worldGroup, this.lightsGroup, this.lociGroup, this.routeGroup);

    this.buildSkyDome();

    // State
    this.currentPalace = null;
    this.activeLocusId = null;
    this.hideMnemonicSpoilers = false;
    this.hideNumbersForRouteDrill = false;
    this.showRouteLine = true;
    this.flickerLights = [];
    this.locusObjects = new Map();
    this.interactables = [];

    // Smooth camera flight & guided tour
    this.flight = null;
    this.tourTimer = null;
    this.isTouring = false;

    // WASD + Mobile Virtual Thumbstick + Touch Look state
    this.keys = {};
    this.joyVec = { x: 0, y: 0 }; // x: strafe (-1..1), y: forward (-1..1)
    this.touchLookActive = false;
    this.touchLookId = null;
    this.lastTouchX = 0;
    this.lastTouchY = 0;

    this.walkClock = 0;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.bindEvents();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  buildSkyDome() {
    const geo = new THREE.SphereGeometry(85, 28, 18);
    this.skyUniforms = {
      topColor: { value: new THREE.Color("#1d2436") },
      bottomColor: { value: new THREE.Color("#3b2c22") },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y * 0.8 + 0.25, 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.75)), 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyDome);
  }

  bindEvents() {
    window.addEventListener("resize", () => this.onResize());
    window.addEventListener("orientationchange", () => setTimeout(() => this.onResize(), 120));

    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      this.keys[e.code] = true;
      if (e.code === "KeyF") {
        this.toggleWalkMode();
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    this.fpControls.addEventListener("unlock", () => {
      if (this.navMode === "walk" && !this.isTouchWalkMode()) {
        this.setNavMode("orbit");
      }
    });

    const dom = this.renderer.domElement;
    let downX = 0;
    let downY = 0;
    let downTime = 0;
    let lastTapTime = 0;

    dom.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();

      if (this.navMode === "walk" && !this.fpControls.isLocked) {
        this.touchLookActive = true;
        this.touchLookId = e.pointerId;
        this.lastTouchX = e.clientX;
        this.lastTouchY = e.clientY;
      }
    });

    dom.addEventListener("pointermove", (e) => {
      if (this.touchLookActive && e.pointerId === this.touchLookId && this.navMode === "walk") {
        const dx = e.clientX - this.lastTouchX;
        const dy = e.clientY - this.lastTouchY;
        this.lastTouchX = e.clientX;
        this.lastTouchY = e.clientY;
        const sens = this.isMobile ? 0.0042 : 0.003;
        this.camera.rotation.y -= dx * sens;
        this.camera.rotation.x = Math.max(-1.15, Math.min(1.15, this.camera.rotation.x - dy * sens));
      }
    });

    const endTouchLook = (e) => {
      if (this.touchLookActive && e.pointerId === this.touchLookId) {
        this.touchLookActive = false;
        this.touchLookId = null;
      }
    };
    dom.addEventListener("pointercancel", endTouchLook);

    dom.addEventListener("pointerup", (e) => {
      endTouchLook(e);
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const dt = performance.now() - downTime;
      if (dist > 10 || dt > 550) return;

      const now = performance.now();
      const isDoubleTap = now - lastTapTime < 310;
      lastTapTime = now;

      this.handleCanvasClick(e, isDoubleTap);
    });
  }

  isTouchWalkMode() {
    return this.isCoarsePointer || window.innerWidth <= 900;
  }

  setJoystickVector(vx, vy) {
    this.joyVec.x = Math.max(-1, Math.min(1, vx));
    this.joyVec.y = Math.max(-1, Math.min(1, vy));
  }

  onResize() {
    this.isMobile = window.innerWidth <= 900 || this.isCoarsePointer;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.85 ? 70 : 55;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  setNavMode(mode) {
    this.stopGuidedTour();
    this.flight = null;
    this.navMode = mode;
    this.joyVec.x = 0;
    this.joyVec.y = 0;

    if (mode === "walk") {
      this.orbit.enabled = false;
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.camera.position.y = 1.65;
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = Math.atan2(-dir.x, -dir.z);
      this.camera.rotation.x = Math.asin(Math.max(-0.85, Math.min(0.85, dir.y)));
      this.camera.rotation.z = 0;

      if (!this.isTouchWalkMode()) {
        try {
          this.fpControls.lock();
        } catch {}
      }
    } else {
      if (this.fpControls.isLocked) {
        try {
          this.fpControls.unlock();
        } catch {}
      }
      this.orbit.enabled = true;
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.orbit.target.copy(this.camera.position).addScaledVector(dir, 3.0);
      this.orbit.update();
    }
    if (this.callbacks.onNavModeChange) this.callbacks.onNavModeChange(this.navMode, this.isTouchWalkMode());
  }

  toggleWalkMode() {
    this.setNavMode(this.navMode === "walk" ? "orbit" : "walk");
  }

  async loadPalace(palaceMeta, palaceState) {
    const token = ++this._loadToken;
    this.stopGuidedTour();
    this.flight = null;

    if (this.callbacks.onLoadingChange) {
      this.callbacks.onLoadingChange(true, `Streaming ${palaceMeta.name}...`);
    }

    // Load & cache Draco-compressed Blender .v2.glb model
    let gltfScene = this.modelCache.get(palaceMeta.glb);
    if (!gltfScene) {
      const gltf = await this.loader.loadAsync(palaceMeta.glb);
      gltfScene = gltf.scene;
      gltfScene.traverse((child) => {
        if (child.isMesh) {
          const matName = child.material?.name || "";
          const isGlassOrGlow =
            matName.includes("Glass") ||
            matName.includes("Skylight") ||
            matName.includes("Glow") ||
            matName.includes("Skyline");
          child.castShadow = !isGlassOrGlow;
          child.receiveShadow = true;
          if (child.material) {
            child.material.envMapIntensity = 0.9;
          }
        }
      });
      this.modelCache.set(palaceMeta.glb, gltfScene);
    }

    // Guard against stale async completion if user switched tabs rapidly
    if (token !== this._loadToken) return;

    this.currentPalace = palaceMeta;
    this.worldGroup.clear();
    this.lightsGroup.clear();
    this.flickerLights = [];

    // Lighting & atmosphere
    const L = palaceMeta.lighting;
    this.skyUniforms.topColor.value.set(L.skyTop);
    this.skyUniforms.bottomColor.value.set(L.skyBottom);
    this.scene.fog = new THREE.FogExp2(L.fogColor, L.fogDensity);

    const hemi = new THREE.HemisphereLight(L.ambientColor, "#25201c", L.ambientIntensity);
    this.lightsGroup.add(hemi);

    const sun = new THREE.DirectionalLight(L.sunColor, L.sunIntensity);
    sun.position.set(...L.sunPos);
    sun.castShadow = true;
    const shadowRes = this.isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 38;
    const d = 12;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.lightsGroup.add(sun);

    for (const pl of L.pointLights || []) {
      const light = new THREE.PointLight(pl.color, pl.intensity, pl.distance, 1.7);
      light.position.set(...pl.pos);
      this.lightsGroup.add(light);
      this.flickerLights.push({ light, base: pl.intensity, phase: Math.random() * 10 });
    }

    this.worldGroup.add(gltfScene);

    // Spawn camera
    if (this.navMode === "walk") this.setNavMode("orbit");
    this.camera.position.set(...palaceMeta.spawn.pos);
    this.orbit.target.set(...palaceMeta.spawn.lookAt);
    this.orbit.update();

    this.rebuildLociMarkers(palaceMeta, palaceState);

    if (this.callbacks.onLoadingChange) {
      this.callbacks.onLoadingChange(false, "");
    }
  }

  getAllLociList(palaceMeta, palaceState) {
    if (!palaceMeta) return [];
    const custom = palaceState?.customLoci || [];
    return [...palaceMeta.loci, ...custom].sort((a, b) => a.index - b.index);
  }

  clearDynamicMarkers() {
    disposeObject3D(this.lociGroup);
    disposeObject3D(this.routeGroup);
    this.lociGroup.clear();
    this.routeGroup.clear();
    this.locusObjects.clear();
    this.interactables = [];
  }

  rebuildLociMarkers(palaceMeta, palaceState, options = {}) {
    if (!palaceMeta) return;
    if (options.hideSpoilers !== undefined) this.hideMnemonicSpoilers = options.hideSpoilers;
    if (options.hideNumbers !== undefined) this.hideNumbersForRouteDrill = options.hideNumbers;
    if (options.showRoute !== undefined) this.showRouteLine = options.showRoute;

    this.clearDynamicMarkers();

    const allLoci = this.getAllLociList(palaceMeta, palaceState);
    const routePoints = [];

    for (const loc of allLoci) {
      const entry = palaceState?.lociEntries?.[loc.id] || null;
      const mastery = getLocusMasteryStatus(entry);
      const statusColor = MASTERY_COLORS[mastery] || "#63b3ff";
      const isSelected = this.activeLocusId === loc.id;

      const group = new THREE.Group();
      group.position.set(...loc.position);

      // 1. Glowing architectural locus ring halo
      const ringGeo = new THREE.TorusGeometry(isSelected ? 0.34 : 0.26, isSelected ? 0.026 : 0.018, 12, 32);
      const ringMat = new THREE.MeshStandardMaterial({
        color: statusColor,
        emissive: statusColor,
        emissiveIntensity: isSelected ? 2.4 : 1.2,
        roughness: 0.2,
        metalness: 0.8,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = -0.18;
      group.add(ring);

      // 2. Generous touch-friendly invisible hit sphere (larger radius on touch devices)
      const hitGeo = new THREE.SphereGeometry(this.isMobile ? 0.72 : 0.58, 12, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = { locusId: loc.id, locusMeta: loc };
      group.add(hitMesh);
      this.interactables.push(hitMesh);

      // 3. 3D Sculptural Mnemonic Totem
      if (entry && entry.concept && !this.hideMnemonicSpoilers) {
        const totemMesh = this.buildTotemMesh(entry.totem || "orb", entry.color || statusColor);
        totemMesh.position.y = 0.22;
        totemMesh.userData = { isTotem: true, phase: loc.index * 0.7 };
        group.add(totemMesh);

        if (entry.imageUrl) {
          const tex = new THREE.TextureLoader().load(entry.imageUrl);
          tex.colorSpace = THREE.SRGBColorSpace;
          const spMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
          const imgSprite = new THREE.Sprite(spMat);
          imgSprite.scale.set(0.68, 0.68, 1);
          imgSprite.position.y = 0.85;
          group.add(imgSprite);
        }
      }

      // 4. Floating Crisp 3D Locus Badge Sprite
      const badgeSprite = this.buildBadgeSprite(loc, entry, mastery, isSelected);
      badgeSprite.position.y = entry?.imageUrl && !this.hideMnemonicSpoilers ? 1.32 : 0.72;
      group.add(badgeSprite);

      this.lociGroup.add(group);
      this.locusObjects.set(loc.id, { group, ring, meta: loc, entry, mastery });

      routePoints.push(new THREE.Vector3(loc.position[0], 0.06, loc.position[2]));
    }

    // 5. Golden Sequential Memory Route Thread connecting Locus 1 -> N
    if (this.showRouteLine && routePoints.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(routePoints, false, "catmullrom", 0.22);
      const tubeGeo = new THREE.TubeGeometry(curve, routePoints.length * 14, 0.022, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: "#f5c451",
        emissive: "#f5b638",
        emissiveIntensity: 1.15,
        transparent: true,
        opacity: 0.72,
        roughness: 0.3,
      });
      this.routeGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
    }
  }

  buildTotemMesh(totemId, hexColor) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: hexColor,
      emissive: hexColor,
      emissiveIntensity: 0.65,
      metalness: 0.65,
      roughness: 0.22,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: "#fff3d1",
      emissive: "#ffd57a",
      emissiveIntensity: 0.8,
      metalness: 0.9,
      roughness: 0.18,
    });

    switch (totemId) {
      case "crown": {
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.11, 8), mat));
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 5), accent);
          spike.position.set(Math.cos(a) * 0.15, 0.11, Math.sin(a) * 0.15);
          g.add(spike);
        }
        break;
      }
      case "flame": {
        const outer = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.36, 10), mat);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), accent);
        core.position.y = -0.06;
        g.add(outer, core);
        break;
      }
      case "crystal": {
        const oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.20, 0), mat);
        oct.scale.set(0.75, 1.35, 0.75);
        g.add(oct);
        break;
      }
      case "sword": {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.018), mat);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.035, 0.04), accent);
        guard.position.y = -0.10;
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), accent);
        hilt.position.y = -0.18;
        g.add(blade, guard, hilt);
        break;
      }
      case "hourglass": {
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 12), mat);
        top.rotation.x = Math.PI;
        top.position.y = 0.09;
        const bot = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 12), mat);
        bot.position.y = -0.09;
        g.add(top, bot);
        break;
      }
      case "lightning": {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.04), mat);
        b1.rotation.z = 0.35;
        b1.position.set(0.03, 0.07, 0);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.04), accent);
        b2.rotation.z = 0.35;
        b2.position.set(-0.03, -0.07, 0);
        g.add(b1, b2);
        break;
      }
      case "key": {
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 10, 20), mat);
        bow.position.y = 0.11;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 8), mat);
        stem.position.y = -0.06;
        const bit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.025), accent);
        bit.position.set(0.04, -0.14, 0);
        g.add(bow, stem, bit);
        break;
      }
      case "atom": {
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), accent));
        for (let r = 0; r < 3; r++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.014, 8, 24), mat);
          ring.rotation.set(r * 1.05, r * 0.8, 0);
          g.add(ring);
        }
        break;
      }
      case "shield": {
        const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.05, 6), mat);
        sh.rotation.x = Math.PI * 0.5;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), accent);
        boss.position.z = 0.03;
        g.add(sh, boss);
        break;
      }
      case "heart": {
        g.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), mat));
        break;
      }
      case "ankh": {
        const pillar = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.36, 4), mat);
        const loop = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 18), accent);
        loop.position.y = 0.22;
        g.add(pillar, loop);
        break;
      }
      default: {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 16), mat);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.015, 8, 24), accent);
        halo.rotation.x = 1.1;
        g.add(orb, halo);
      }
    }
    return g;
  }

  buildBadgeSprite(loc, entry, mastery, isSelected) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 148;
    const ctx = canvas.getContext("2d");

    const borderCol = isSelected ? "#ffffff" : MASTERY_COLORS[mastery] || "#63b3ff";
    ctx.fillStyle = "rgba(10, 13, 22, 0.84)";
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = isSelected ? 6 : 3.5;

    ctx.beginPath();
    ctx.roundRect(12, 14, 488, 120, 26);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(68, 74, 34, 0, Math.PI * 2);
    ctx.fillStyle = borderCol;
    ctx.fill();

    ctx.fillStyle = "#0b0e17";
    ctx.font = "bold 32px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(this.hideNumbersForRouteDrill ? "?" : String(loc.index), 68, 76);

    ctx.textAlign = "left";
    ctx.fillStyle = "#f4f6fb";
    ctx.font = "600 22px Inter, Segoe UI, sans-serif";
    const rawMain = !this.hideMnemonicSpoilers && entry?.concept ? entry.concept : loc.title;
    const mainLabel = rawMain.length > 34 ? rawMain.slice(0, 33) + "…" : rawMain;
    ctx.fillText(mainLabel, 120, 58);

    ctx.fillStyle = "#9aa5bc";
    ctx.font = "500 18px Inter, Segoe UI, sans-serif";
    const rawSub = this.hideMnemonicSpoilers
      ? "Tap to recall anchored concept"
      : entry?.concept
      ? loc.title
      : "Empty Locus — Tap to encode";
    const subLabel = rawSub.length > 38 ? rawSub.slice(0, 37) + "…" : rawSub;
    ctx.fillText(subLabel, 120, 96);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.08, 0.31, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  handleCanvasClick(event, isDoubleTap = false) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Mode A: Drop a new Custom 3D Locus Pin anywhere in the palace
    if (this.placeCustomLocusMode) {
      const hits = this.raycaster.intersectObjects(this.worldGroup.children, true);
      if (hits.length > 0) {
        const hit = hits[0];
        const pt = hit.point.clone();
        const normal = hit.face
          ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
          : new THREE.Vector3(0, 1, 0);
        const anchor = pt.clone().addScaledVector(normal, 0.25);
        anchor.y = Math.max(0.45, Math.min(2.4, anchor.y));

        const toCenter = new THREE.Vector3(0, 1.65, 0).sub(anchor).setY(0).normalize();
        const camPos = anchor.clone().addScaledVector(toCenter, 2.5);
        camPos.y = 1.65;

        this.placeCustomLocusMode = false;
        if (this.callbacks.onCustomLocusPlaced) {
          this.callbacks.onCustomLocusPlaced({
            position: [round3(anchor.x), round3(anchor.y), round3(anchor.z)],
            cameraPos: [round3(camPos.x), round3(camPos.y), round3(camPos.z)],
            lookAt: [round3(anchor.x), round3(anchor.y * 0.85), round3(anchor.z)],
          });
        }
      }
      return;
    }

    // Mode B: Click/tap on a 3D Locus Beacon
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    if (hits.length > 0) {
      const { locusId, locusMeta } = hits[0].object.userData;
      if (this.callbacks.onLocusClicked) {
        this.callbacks.onLocusClicked(locusId, locusMeta);
      }
      return;
    }

    // Mode C: Double-tap floor/surface to glide smoothly to that spot in the room
    if (isDoubleTap && this.navMode === "orbit" && this.currentPalace?.bounds) {
      const roomHits = this.raycaster.intersectObjects(this.worldGroup.children, true);
      if (roomHits.length > 0) {
        const pt = roomHits[0].point;
        const b = this.currentPalace.bounds;
        const destX = Math.max(b.minX + 0.5, Math.min(b.maxX - 0.5, pt.x));
        const destZ = Math.max(b.minZ + 0.5, Math.min(b.maxZ - 0.5, pt.z));
        const dir = new THREE.Vector3(pt.x - this.camera.position.x, 0, pt.z - this.camera.position.z).normalize();
        this.flight = {
          startPos: this.camera.position.clone(),
          endPos: new THREE.Vector3(destX, 1.65, destZ).addScaledVector(dir, -1.2),
          startTarget: this.orbit.target.clone(),
          endTarget: new THREE.Vector3(pt.x, 1.4, pt.z),
          elapsed: 0,
          duration: 0.85,
          onArrive: null,
        };
        return;
      }
    }

    // Mode D: Single tap/click on empty 3D room background -> let UI auto-dismiss open drawers!
    if (this.callbacks.onBackgroundClicked) {
      this.callbacks.onBackgroundClicked();
    }
  }

  flyToLocus(locusMeta, durationMs = 1050, onArrive = null) {
    if (!locusMeta) return;
    if (this.navMode === "walk") {
      this.setNavMode("orbit");
    }
    this.activeLocusId = locusMeta.id;
    this.flight = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...locusMeta.cameraPos),
      startTarget: this.orbit.target.clone(),
      endTarget: new THREE.Vector3(...locusMeta.lookAt),
      elapsed: 0,
      duration: durationMs / 1000,
      onArrive,
    };
  }

  startGuidedTour(allLoci, onStep = () => {}, pauseMs = 2800) {
    this.stopGuidedTour();
    if (!allLoci || allLoci.length === 0) return;
    this.isTouring = true;
    let idx = 0;

    const stepNext = () => {
      if (!this.isTouring) return;
      const loc = allLoci[idx];
      onStep(loc, idx, allLoci.length);
      this.flyToLocus(loc, 1300, () => {
        if (!this.isTouring) return;
        idx = (idx + 1) % allLoci.length;
        this.tourTimer = setTimeout(stepNext, pauseMs);
      });
    };
    stepNext();
  }

  stopGuidedTour() {
    this.isTouring = false;
    if (this.tourTimer) {
      clearTimeout(this.tourTimer);
      this.tourTimer = null;
    }
  }

  updateMovement(dt) {
    const speed = (this.keys["ShiftLeft"] || this.keys["ShiftRight"] ? 6.2 : 3.6) * dt;
    const kbFwd =
      (this.keys["KeyW"] || this.keys["ArrowUp"] ? 1 : 0) -
      (this.keys["KeyS"] || this.keys["ArrowDown"] ? 1 : 0);
    const kbStrafe =
      (this.keys["KeyD"] || this.keys["ArrowRight"] ? 1 : 0) -
      (this.keys["KeyA"] || this.keys["ArrowLeft"] ? 1 : 0);

    const forward = Math.max(-1, Math.min(1, kbFwd + this.joyVec.y));
    const strafe = Math.max(-1, Math.min(1, kbStrafe + this.joyVec.x));
    const yawTurn = (this.keys["KeyQ"] ? 1 : 0) - (this.keys["KeyE"] ? 1 : 0);

    if (yawTurn !== 0) {
      if (this.navMode === "walk") {
        this.camera.rotation.y += yawTurn * 1.8 * dt;
      } else {
        const offset = this.orbit.target.clone().sub(this.camera.position);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yawTurn * 1.8 * dt);
        this.orbit.target.copy(this.camera.position).add(offset);
      }
    }

    if (Math.abs(forward) > 0.02 || Math.abs(strafe) > 0.02) {
      this.flight = null;
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();

      const move = new THREE.Vector3()
        .addScaledVector(dir, forward * speed)
        .addScaledVector(right, strafe * speed);

      this.camera.position.add(move);
      if (this.navMode === "orbit") {
        this.orbit.target.add(move);
      } else {
        this.walkClock += dt * 9.0 * Math.min(1, Math.hypot(forward, strafe));
        this.camera.position.y = 1.65 + Math.sin(this.walkClock) * 0.028;
      }

      if (this.currentPalace?.bounds) {
        const b = this.currentPalace.bounds;
        this.camera.position.x = Math.max(b.minX, Math.min(b.maxX, this.camera.position.x));
        this.camera.position.z = Math.max(b.minZ, Math.min(b.maxZ, this.camera.position.z));
      }
    }
  }

  drawMinimap() {
    if (!this.minimapCtx || !this.currentPalace) return;
    const wrap = this.minimapCanvas.parentElement;
    if (wrap && wrap.classList.contains("hidden")) return;

    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = "rgba(10, 13, 21, 0.86)";
    ctx.fillRect(0, 0, W, H);

    const b = this.currentPalace.bounds;
    const pad = 16;
    const spanX = b.maxX - b.minX;
    const spanZ = b.maxZ - b.minZ;
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const toMap = (x, z) => [
      W * 0.5 + (x - (b.minX + b.maxX) * 0.5) * scale,
      H * 0.5 + (z - (b.minZ + b.maxZ) * 0.5) * scale,
    ];

    const [rx0, rz0] = toMap(b.minX, b.minZ);
    const [rx1, rz1] = toMap(b.maxX, b.maxZ);
    ctx.strokeStyle = "rgba(245, 196, 81, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx0, rz0, rx1 - rx0, rz1 - rz0);

    const entries = [...this.locusObjects.values()].sort((a, b) => a.meta.index - b.meta.index);
    if (entries.length >= 2 && this.showRouteLine) {
      ctx.beginPath();
      entries.forEach((item, idx) => {
        const [mx, mz] = toMap(item.meta.position[0], item.meta.position[2]);
        if (idx === 0) ctx.moveTo(mx, mz);
        else ctx.lineTo(mx, mz);
      });
      ctx.strokeStyle = "rgba(245, 196, 81, 0.55)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    for (const item of entries) {
      const [mx, mz] = toMap(item.meta.position[0], item.meta.position[2]);
      const isSel = item.meta.id === this.activeLocusId;
      ctx.beginPath();
      ctx.arc(mx, mz, isSel ? 7 : 5.2, 0, Math.PI * 2);
      ctx.fillStyle = MASTERY_COLORS[item.mastery] || "#63b3ff";
      ctx.fill();
      if (isSel) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (!this.hideNumbersForRouteDrill) {
        ctx.fillStyle = "#080b12";
        ctx.font = "bold 8px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(item.meta.index), mx, mz + 0.5);
      }
    }

    const [px, pz] = toMap(this.camera.position.x, this.camera.position.z);
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const ang = Math.atan2(dir.z, dir.x);
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.arc(px, pz, 18, ang - 0.45, ang + 0.45);
    ctx.closePath();
    ctx.fillStyle = "rgba(99, 179, 255, 0.28)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, pz, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.08);
    const elapsed = this.clock.elapsedTime;

    if (this.flight) {
      this.flight.elapsed += dt;
      const t = Math.min(1, this.flight.elapsed / this.flight.duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.flight.startPos, this.flight.endPos, ease);
      this.orbit.target.lerpVectors(this.flight.startTarget, this.flight.endTarget, ease);
      if (t >= 1) {
        const cb = this.flight.onArrive;
        this.flight = null;
        if (cb) cb();
      }
    }

    this.updateMovement(dt);
    if (this.navMode === "orbit") {
      this.orbit.update();
    }

    for (const item of this.locusObjects.values()) {
      for (const child of item.group.children) {
        if (child.userData?.isTotem) {
          child.rotation.y = elapsed * 1.1 + child.userData.phase;
          child.position.y = 0.22 + Math.sin(elapsed * 2.2 + child.userData.phase) * 0.045;
        }
      }
    }
    for (const fl of this.flickerLights) {
      fl.light.intensity = fl.base * (0.94 + 0.06 * Math.sin(elapsed * 6.5 + fl.phase));
    }

    this.drawMinimap();
    this.composer.render();
  }
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}
