(() => {
  const canvas = document.getElementById("bouquet-canvas");
  const ctx = canvas.getContext("2d");

  const noteCard = document.getElementById("note-card");
  const noteRecipientEl = document.getElementById("note-recipient");
  const noteTextEl = document.getElementById("note-text");
  const controlsEl = document.getElementById("controls");
  const btnReplay = document.getElementById("btn-replay");
  const btnEdit = document.getElementById("btn-edit");
  const btnSound = document.getElementById("btn-sound");
  const btnClean = document.getElementById("btn-clean");
  const btnInstall = document.getElementById("btn-install");
  const btnShowUi = document.getElementById("btn-show-ui");
  const iosInstallDialog = document.getElementById("ios-install-dialog");
  const btnCloseIos = document.getElementById("btn-close-ios");

  const editDialog = document.getElementById("edit-dialog");
  const editForm = document.getElementById("edit-form");
  const inputRecipient = document.getElementById("input-recipient");
  const inputNote = document.getElementById("input-note");
  const btnCopyLink = document.getElementById("btn-copy-link");
  const btnCancel = document.getElementById("btn-cancel");
  const copyFeedback = document.getElementById("copy-feedback");

  // --- Utilities ---
  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    const p = 1 - clamp01(t);
    return 1 - p * p * p;
  }

  function easeOutBack(t) {
    const x = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function quadPoint(p0, p1, p2, t) {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    };
  }

  function quadTangent(p0, p1, p2, t) {
    return {
      x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
      y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
    };
  }

  // --- Sound Engine (gentle optional music-box notes) ---
  let soundEnabled = false;
  let audioCtx = null;
  let lastChimeIndex = -1;
  const chimeScale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 987.77, 783.99];

  function playNote(freq, duration = 1.2, volume = 0.04) {
    if (!soundEnabled) return;
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioCtx = new AudioContext();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // --- Bouquet Blueprint (normalized around center 0,0, scaled to viewport) ---
  let bouquet = null;
  let sparkles = [];
  let floatingDots = [];
  const MAX_BLOOM_TIME = 5.3;
  let bloomTime = 0;
  let direction = 1; // 1: blooming open, -1: closing in reverse
  let lastFrameTime = performance.now();
  let width = 0;
  let height = 0;
  let dpr = 1;

  function buildBouquet() {
    const rand = mulberry32(20261204);

    // Coordinate space: base unit = 1, tie point at (0, 130), bouquet head centered around (0, -65)
    const tieY = 128;
    const bottomY = 236;

    // Stems fanning gracefully from tie point up to rose & foliage positions
    const stemTargets = [
      // Back & outer foliage stems
      { tx: -170, ty: -145, cx: -65, cy: 15, bx: 18, thickness: 4.0, color: "#4e7a48" },
      { tx: -135, ty: -190, cx: -52, cy: -15, bx: 14, thickness: 4.2, color: "#55854e" },
      { tx: -88, ty: -218, cx: -32, cy: -30, bx: 9, thickness: 4.3, color: "#4b7646" },
      { tx: -35, ty: -232, cx: -14, cy: -35, bx: 4, thickness: 4.4, color: "#5c8c53" },
      { tx: 30, ty: -234, cx: 14, cy: -32, bx: -4, thickness: 4.4, color: "#517f49" },
      { tx: 88, ty: -216, cx: 34, cy: -26, bx: -10, thickness: 4.3, color: "#5c8c53" },
      { tx: 138, ty: -186, cx: 56, cy: -12, bx: -15, thickness: 4.2, color: "#4c7847" },
      { tx: 172, ty: -142, cx: 68, cy: 16, bx: -19, thickness: 4.0, color: "#588750" },
      // Mid-layer stems
      { tx: -142, ty: -82, cx: -58, cy: 36, bx: 12, thickness: 4.5, color: "#5f9156" },
      { tx: -92, ty: -132, cx: -36, cy: 10, bx: 7, thickness: 4.7, color: "#54834c" },
      { tx: -42, ty: -162, cx: -16, cy: -10, bx: 3, thickness: 4.8, color: "#619458" },
      { tx: 0, ty: -175, cx: 0, cy: -14, bx: 0, thickness: 5.0, color: "#598a50" },
      { tx: 46, ty: -160, cx: 18, cy: -8, bx: -3, thickness: 4.8, color: "#619458" },
      { tx: 96, ty: -128, cx: 38, cy: 12, bx: -8, thickness: 4.7, color: "#52814a" },
      { tx: 144, ty: -78, cx: 60, cy: 38, bx: -13, thickness: 4.5, color: "#5d8f54" },
      // Front lower stems
      { tx: -68, ty: -56, cx: -28, cy: 48, bx: 6, thickness: 4.6, color: "#63965a" },
      { tx: 0, ty: -68, cx: 2, cy: 42, bx: 0, thickness: 4.9, color: "#598951" },
      { tx: 72, ty: -54, cx: 30, cy: 48, bx: -6, thickness: 4.6, color: "#63965a" },
    ];

    const stems = stemTargets.map((s, idx) => {
      const p0 = { x: s.bx * 0.25, y: tieY };
      const p1 = { x: s.cx, y: s.cy };
      const p2 = { x: s.tx, y: s.ty };

      // Lower cut-stem segment below ribbon tie
      const lowerP0 = { x: s.bx * 0.22, y: tieY - 4 };
      const lowerP1 = { x: s.bx * 0.65, y: (tieY + bottomY) * 0.52 };
      const lowerP2 = { x: s.bx * 1.15, y: bottomY + (rand() - 0.5) * 14 };

      // Generate leaves along the upper stem
      const leaves = [];
      const leafCount = 3 + (idx % 3);
      for (let i = 0; i < leafCount; i++) {
        const t = 0.24 + (i / leafCount) * 0.66 + (rand() - 0.5) * 0.06;
        const side = (i + idx) % 2 === 0 ? 1 : -1;
        leaves.push({
          t: Math.min(0.94, Math.max(0.18, t)),
          side,
          length: 26 + rand() * 18,
          width: 10 + rand() * 5,
          angleOffset: side * (0.48 + rand() * 0.35),
          delay: 0.9 + t * 0.8 + rand() * 0.25,
          hueShift: rand(),
        });
      }

      // Small delicate white buds / baby's breath clusters
      const buds = [];
      const budCount = idx < 8 ? 3 : 1;
      for (let b = 0; b < budCount; b++) {
        const bt = 0.65 + rand() * 0.32;
        const pt = quadPoint(p0, p1, p2, bt);
        const spreadAngle = -Math.PI / 2 + (rand() - 0.5) * 1.4;
        const dist = 12 + rand() * 20;
        buds.push({
          bx: pt.x,
          by: pt.y,
          tx: pt.x + Math.cos(spreadAngle) * dist,
          ty: pt.y + Math.sin(spreadAngle) * dist,
          radius: 3.4 + rand() * 2.8,
          delay: 1.75 + rand() * 0.55,
        });
      }

      return {
        p0,
        p1,
        p2,
        lowerP0,
        lowerP1,
        lowerP2,
        thickness: s.thickness,
        color: s.color,
        delay: 0.15 + (idx / stemTargets.length) * 0.55,
        leaves,
        buds,
      };
    });

    // Extra lush crown leaves framing the bouquet
    const crownLeaves = [];
    for (let i = 0; i < 16; i++) {
      const a = lerp(-Math.PI * 0.9, -Math.PI * 0.1, i / 15) + (rand() - 0.5) * 0.08;
      const dist = 115 + rand() * 55;
      crownLeaves.push({
        x: Math.cos(a) * dist * 0.92,
        y: -78 + Math.sin(a) * dist * 0.85,
        angle: a,
        length: 34 + rand() * 16,
        width: 13 + rand() * 5,
        delay: 1.35 + rand() * 0.45,
        hueShift: rand(),
      });
    }

    // Lush layered white roses (sorted back-to-front visually, but bloom center-first then outward)
    const roseSpecs = [
      // Center hero rose (blooms first like in the video!)
      { x: 0, y: -78, r: 44, delay: 2.35, z: 4, rot: 0.1 },
      // Inner halo roses
      { x: -56, y: -102, r: 39, delay: 2.75, z: 3, rot: -0.4 },
      { x: 56, y: -98, r: 40, delay: 2.88, z: 3, rot: 0.5 },
      { x: -34, y: -32, r: 40, delay: 3.0, z: 5, rot: 0.25 },
      { x: 38, y: -30, r: 39, delay: 3.12, z: 5, rot: -0.3 },
      { x: 2, y: -138, r: 38, delay: 3.24, z: 2, rot: 0.8 },
      // Outer ring roses forming full lush dome
      { x: -106, y: -74, r: 36, delay: 3.4, z: 2, rot: -0.7 },
      { x: 108, y: -70, r: 36, delay: 3.52, z: 2, rot: 0.9 },
      { x: -84, y: -152, r: 34, delay: 3.64, z: 1, rot: 0.4 },
      { x: 86, y: -148, r: 34, delay: 3.76, z: 1, rot: -0.5 },
      { x: -42, y: -182, r: 33, delay: 3.88, z: 1, rot: 1.1 },
      { x: 46, y: -180, r: 33, delay: 4.0, z: 1, rot: -1.0 },
      { x: -78, y: -16, r: 34, delay: 4.12, z: 4, rot: 0.6 },
      { x: 80, y: -14, r: 34, delay: 4.24, z: 4, rot: -0.6 },
      { x: 2, y: 12, r: 35, delay: 4.35, z: 6, rot: 0.15 },
    ];

    const roses = roseSpecs
      .map((spec, idx) => {
        // Pre-generate organic petal variation per rose
        const layers = [
          { count: 7, radiusScale: 1.0, aspect: 1.04, shade: 0 },
          { count: 6, radiusScale: 0.82, aspect: 0.98, shade: 1 },
          { count: 5, radiusScale: 0.62, aspect: 0.92, shade: 2 },
          { count: 4, radiusScale: 0.42, aspect: 0.86, shade: 3 },
        ].map((layer, lIdx) => {
          const petals = [];
          const phase = spec.rot + lIdx * 0.58;
          for (let p = 0; p < layer.count; p++) {
            const angle = phase + (p / layer.count) * Math.PI * 2 + (rand() - 0.5) * 0.28;
            petals.push({
              angle,
              scale: 0.88 + rand() * 0.24,
              widthScale: 0.9 + rand() * 0.22,
              curl: (rand() - 0.5) * 0.3,
              offsetX: (rand() - 0.5) * 4,
              offsetY: (rand() - 0.5) * 4,
            });
          }
          return { ...layer, petals };
        });

        return {
          ...spec,
          centerShiftX: (rand() - 0.5) * 4,
          centerShiftY: -2 + (rand() - 0.5) * 4,
          idx,
          layers,
        };
      })
      .sort((a, b) => a.z - b.z);

    // Sparkles & light motes around the bouquet
    sparkles = Array.from({ length: 28 }, () => {
      const angle = rand() * Math.PI * 2;
      const dist = 95 + rand() * 195;
      return {
        x: Math.cos(angle) * dist * 1.1,
        y: -55 + Math.sin(angle) * dist * 0.95,
        size: 3.5 + rand() * 6.5,
        speed: 1.4 + rand() * 2.2,
        phase: rand() * Math.PI * 2,
        appearAt: 1.6 + rand() * 2.5,
      };
    });

    floatingDots = Array.from({ length: 34 }, () => ({
      x: (rand() - 0.5) * 520,
      y: -260 + rand() * 480,
      r: 1.2 + rand() * 2.4,
      driftX: (rand() - 0.5) * 10,
      driftY: -6 - rand() * 12,
      alpha: 0.18 + rand() * 0.38,
      phase: rand() * Math.PI * 2,
    }));

    return { stems, crownLeaves, roses, tieY, bottomY };
  }

  // --- Drawing Helpers ---
  function drawLeaf(x, y, angle, length, width, progress, hueShift) {
    if (progress <= 0.01) return;
    const s = easeOutCubic(progress);
    const L = length * s;
    const W = width * s;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    const grad = ctx.createLinearGradient(0, 0, L, 0);
    grad.addColorStop(0, hueShift > 0.5 ? "#3d6639" : "#44703f");
    grad.addColorStop(0.55, hueShift > 0.5 ? "#639659" : "#6ea263");
    grad.addColorStop(1, "#86b879");

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(L * 0.42, -W, L, 0);
    ctx.quadraticCurveTo(L * 0.42, W, 0, 0);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle midrib vein
    ctx.beginPath();
    ctx.moveTo(L * 0.08, 0);
    ctx.lineTo(L * 0.86, 0);
    ctx.strokeStyle = "rgba(218, 240, 205, 0.35)";
    ctx.lineWidth = Math.max(0.8, W * 0.09);
    ctx.stroke();

    ctx.restore();
  }

  function drawPartialQuadCurve(p0, p1, p2, progress, lineWidth, color) {
    if (progress <= 0) return;
    const steps = 18;
    const maxStep = Math.max(1, Math.ceil(steps * clamp01(progress)));
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i <= maxStep; i++) {
      const t = (i / steps) * clamp01(progress) * (steps / maxStep);
      const pt = quadPoint(p0, p1, p2, Math.min(progress, t));
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  function drawRibbon(tieY, progress) {
    if (progress <= 0.01) return;
    const s = easeOutBack(progress);

    ctx.save();
    ctx.translate(0, tieY);
    ctx.scale(s, s);

    // Trailing ribbon tails
    const tailGrad = ctx.createLinearGradient(0, 0, 0, 62);
    tailGrad.addColorStop(0, "#f3c7c3");
    tailGrad.addColorStop(1, "#d99d99");

    // Left tail
    ctx.beginPath();
    ctx.moveTo(-4, 4);
    ctx.quadraticCurveTo(-22, 34, -26, 62);
    ctx.lineTo(-14, 54);
    ctx.lineTo(-9, 64);
    ctx.quadraticCurveTo(-5, 34, 2, 6);
    ctx.closePath();
    ctx.fillStyle = tailGrad;
    ctx.fill();

    // Right tail
    ctx.beginPath();
    ctx.moveTo(4, 4);
    ctx.quadraticCurveTo(22, 34, 27, 61);
    ctx.lineTo(15, 53);
    ctx.lineTo(10, 63);
    ctx.quadraticCurveTo(6, 34, -1, 6);
    ctx.closePath();
    ctx.fillStyle = tailGrad;
    ctx.fill();

    // Ribbon wrap band around stems
    const bandGrad = ctx.createLinearGradient(-18, -8, 18, 8);
    bandGrad.addColorStop(0, "#e6b0ab");
    bandGrad.addColorStop(0.5, "#fbe0dc");
    bandGrad.addColorStop(1, "#df9f9b");

    ctx.beginPath();
    ctx.roundRect(-18, -8, 36, 15, 6);
    ctx.fillStyle = bandGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(130, 58, 66, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Bow loops
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.scale(dir, 1);

      const loopGrad = ctx.createRadialGradient(18, -4, 3, 22, -2, 28);
      loopGrad.addColorStop(0, "#fff2ef");
      loopGrad.addColorStop(0.6, "#f5cac6");
      loopGrad.addColorStop(1, "#dc9e99");

      ctx.beginPath();
      ctx.moveTo(4, -2);
      ctx.bezierCurveTo(22, -26, 44, -16, 42, 0);
      ctx.bezierCurveTo(40, 14, 18, 12, 4, 3);
      ctx.closePath();
      ctx.fillStyle = loopGrad;
      ctx.fill();
      ctx.strokeStyle = "rgba(140, 62, 70, 0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Inner fold shadow
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.quadraticCurveTo(22, -4, 31, -1);
      ctx.strokeStyle = "rgba(176, 102, 104, 0.35)";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.restore();
    }

    // Center knot
    const knotGrad = ctx.createRadialGradient(-2, -3, 1, 0, 0, 11);
    knotGrad.addColorStop(0, "#fff8f6");
    knotGrad.addColorStop(0.65, "#f5cbc6");
    knotGrad.addColorStop(1, "#d59691");

    ctx.beginPath();
    ctx.roundRect(-8, -7, 16, 14, 6);
    ctx.fillStyle = knotGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(140, 62, 70, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }

  function drawRose(rose, elapsed) {
    const raw = (elapsed - rose.delay) / 0.85;
    if (raw <= 0) return;

    const bloom = easeOutBack(Math.min(1, raw));
    const petalOpen = easeOutCubic(Math.min(1, raw * 1.05));

    ctx.save();
    ctx.translate(rose.x, rose.y);

    // Soft drop shadow behind each rose to separate overlapping blooms
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 4, rose.r * bloom * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(42, 10, 20, 0.22)";
    ctx.fill();
    ctx.restore();

    const palettes = [
      // Outer petals: crisp pure white -> delicate warm ivory base
      { light: "#ffffff", mid: "#fdf9f6", base: "#f0e1dc" },
      // Second ring: bright ivory -> soft creamy shadow
      { light: "#fffefc", mid: "#faf2ec", base: "#ead4ce" },
      // Third ring: creamy white -> gentle warm blush-ivory
      { light: "#fffaf6", mid: "#f5e6df", base: "#e2c2ba" },
      // Inner petals: soft creamy rose-ivory heart
      { light: "#fdf3ee", mid: "#f0d8d0", base: "#d9b0a8" },
    ];

    rose.layers.forEach((layer, lIdx) => {
      const layerDelay = lIdx * 0.08;
      const layerProg = easeOutCubic(clamp01((raw - layerDelay) / 0.72));
      if (layerProg <= 0.01) return;

      const pal = palettes[layer.shade];
      const baseR = rose.r * layer.radiusScale * lerp(0.32, 1, layerProg);

      layer.petals.forEach((petal) => {
        ctx.save();
        ctx.translate(petal.offsetX, petal.offsetY);
        ctx.rotate(petal.angle + (1 - petalOpen) * 0.35);

        const pLen = baseR * petal.scale;
        const pWidth = pLen * layer.aspect * petal.widthScale;

        const grad = ctx.createRadialGradient(0, -pLen * 0.2, pLen * 0.06, 0, -pLen * 0.45, pLen);
        grad.addColorStop(0, pal.base);
        grad.addColorStop(0.45, pal.mid);
        grad.addColorStop(1, pal.light);

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(
          -pWidth * 0.9,
          -pLen * 0.28,
          -pWidth * (0.76 + petal.curl),
          -pLen * 0.98,
          0,
          -pLen
        );
        ctx.bezierCurveTo(
          pWidth * (0.76 - petal.curl),
          -pLen * 0.98,
          pWidth * 0.9,
          -pLen * 0.28,
          0,
          0
        );
        ctx.fillStyle = grad;
        ctx.fill();

        // Very soft petal edge definition
        ctx.strokeStyle = "rgba(205, 168, 162, 0.2)";
        ctx.lineWidth = 0.75;
        ctx.stroke();

        ctx.restore();
      });
    });

    // Cozy spiral center bud
    const coreProg = easeOutCubic(clamp01((raw - 0.12) / 0.65));
    if (coreProg > 0.01) {
      const coreR = rose.r * 0.2 * coreProg;
      const coreGrad = ctx.createRadialGradient(
        rose.centerShiftX - coreR * 0.2,
        rose.centerShiftY - coreR * 0.2,
        1,
        rose.centerShiftX,
        rose.centerShiftY,
        coreR
      );
      coreGrad.addColorStop(0, "#fffcfa");
      coreGrad.addColorStop(0.6, "#f2dcd5");
      coreGrad.addColorStop(1, "#dfb8b0");

      ctx.beginPath();
      ctx.arc(rose.centerShiftX, rose.centerShiftY, coreR, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      // Delicate inner swirl
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 2.7; a += 0.2) {
        const sr = (a / (Math.PI * 2.7)) * coreR * 0.78;
        const sx = rose.centerShiftX + Math.cos(a + rose.rot) * sr;
        const sy = rose.centerShiftY + Math.sin(a + rose.rot) * sr;
        if (a === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = "rgba(182, 134, 128, 0.34)";
      ctx.lineWidth = 1.0;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawSparkle(x, y, size, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = `rgba(255, 246, 224, ${alpha.toFixed(3)})`;

    ctx.beginPath();
    const inner = size * 0.22;
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(inner * 0.4, -inner * 0.4, size, 0);
    ctx.quadraticCurveTo(inner * 0.4, inner * 0.4, 0, size);
    ctx.quadraticCurveTo(-inner * 0.4, inner * 0.4, -size, 0);
    ctx.quadraticCurveTo(-inner * 0.4, -inner * 0.4, 0, -size);
    ctx.fill();
    ctx.restore();
  }

  // --- Main Render Loop ---
  function render(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const speed = direction === 1 ? 1.0 : 1.25;
    bloomTime = Math.max(0, Math.min(MAX_BLOOM_TIME, bloomTime + direction * dt * speed));

    const elapsed = bloomTime;
    const ambientTime = now / 1000;

    ctx.clearRect(0, 0, width, height);

    // Subtle radial glow behind bouquet
    const cx = width * 0.5;
    const isPortraitPhone = width < 520 && height > width;
    const cy = height * (isPortraitPhone ? 0.43 : 0.41);
    const scale = isPortraitPhone
      ? Math.min(width / 430, height / 680, 1.15)
      : Math.min(width / 580, height / 700, 1.18);

    const glow = ctx.createRadialGradient(cx, cy - 35 * scale, 10, cx, cy - 20 * scale, 290 * scale);
    glow.addColorStop(0, "rgba(255, 222, 226, 0.18)");
    glow.addColorStop(0.55, "rgba(255, 195, 205, 0.05)");
    glow.addColorStop(1, "rgba(255, 195, 205, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Ambient floating dust motes
    floatingDots.forEach((dot) => {
      const t = ambientTime;
      const dx = cx + (dot.x + Math.sin(t * 0.7 + dot.phase) * 14) * scale;
      const rawY = ((dot.y + t * dot.driftY) % 500 + 500) % 500 - 250;
      const dy = cy + rawY * scale;
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.8 + dot.phase);
      ctx.beginPath();
      ctx.arc(dx, dy, dot.r * scale, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 238, 230, ${(dot.alpha * pulse).toFixed(3)})`;
      ctx.fill();
    });

    // Gentle sway once stems grow
    const swayStrength = clamp01((elapsed - 1.2) / 2.0);
    const swayAngle = Math.sin(ambientTime * 1.15) * 0.018 * swayStrength;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Pivot sway around bottom of stems
    ctx.translate(0, bouquet.bottomY);
    ctx.rotate(swayAngle);
    ctx.translate(0, -bouquet.bottomY);

    // 1. Lower stems (below the ribbon)
    bouquet.stems.forEach((stem) => {
      const p = clamp01((elapsed - stem.delay * 0.6) / 0.55);
      drawPartialQuadCurve(stem.lowerP0, stem.lowerP1, stem.lowerP2, p, stem.thickness * 0.92, stem.color);
    });

    // 2. Upper stems
    bouquet.stems.forEach((stem) => {
      const p = clamp01((elapsed - stem.delay) / 0.95);
      drawPartialQuadCurve(stem.p0, stem.p1, stem.p2, p, stem.thickness, stem.color);
    });

    // 3. Stem leaves & tiny white buds
    bouquet.stems.forEach((stem) => {
      stem.leaves.forEach((leaf) => {
        const lp = clamp01((elapsed - leaf.delay) / 0.65);
        if (lp <= 0) return;
        const pt = quadPoint(stem.p0, stem.p1, stem.p2, leaf.t);
        const tan = quadTangent(stem.p0, stem.p1, stem.p2, leaf.t);
        const baseAngle = Math.atan2(tan.y, tan.x);
        drawLeaf(pt.x, pt.y, baseAngle + leaf.angleOffset, leaf.length, leaf.width, lp, leaf.hueShift);
      });

      stem.buds.forEach((bud) => {
        const bp = clamp01((elapsed - bud.delay) / 0.55);
        if (bp <= 0) return;
        const s = easeOutCubic(bp);
        const cxBud = lerp(bud.bx, bud.tx, s);
        const cyBud = lerp(bud.by, bud.ty, s);

        ctx.beginPath();
        ctx.moveTo(bud.bx, bud.by);
        ctx.lineTo(cxBud, cyBud);
        ctx.strokeStyle = "#629457";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        const bScale = easeOutBack(clamp01((bp - 0.25) / 0.75));
        if (bScale > 0) {
          ctx.beginPath();
          ctx.arc(cxBud, cyBud, bud.radius * bScale, 0, Math.PI * 2);
          ctx.fillStyle = "#fff9f5";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cxBud - bud.radius * 0.2, cyBud - bud.radius * 0.2, bud.radius * 0.45 * bScale, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
        }
      });
    });

    // 4. Outer framing crown leaves
    bouquet.crownLeaves.forEach((leaf) => {
      const lp = clamp01((elapsed - leaf.delay) / 0.65);
      drawLeaf(leaf.x, leaf.y, leaf.angle, leaf.length, leaf.width, lp, leaf.hueShift);
    });

    // 5. Ribbon tie
    const ribbonProgress = clamp01((elapsed - 1.05) / 0.7);
    drawRibbon(bouquet.tieY, ribbonProgress);

    // 6. Roses blooming in staggered waves
    bouquet.roses.forEach((rose) => {
      drawRose(rose, elapsed);
    });

    // Optional chime trigger when roses open or close
    if (soundEnabled) {
      const bloomedCount = bouquet.roses.filter((r) => elapsed >= r.delay).length;
      if (direction === 1 && bloomedCount > lastChimeIndex + 1 && bloomedCount <= bouquet.roses.length) {
        lastChimeIndex = bloomedCount - 1;
        playNote(chimeScale[lastChimeIndex % chimeScale.length], 1.35, 0.038);
      } else if (direction === -1 && bloomedCount < lastChimeIndex && bloomedCount >= 0) {
        lastChimeIndex = bloomedCount;
        playNote(chimeScale[lastChimeIndex % chimeScale.length], 1.1, 0.03);
      }
    }

    // 7. Twinkling star sparkles around the bouquet
    sparkles.forEach((sp) => {
      const fade = clamp01((elapsed - sp.appearAt) / 0.6);
      if (fade <= 0) return;
      const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(ambientTime * sp.speed + sp.phase), 2);
      drawSparkle(sp.x, sp.y, sp.size * twinkle, fade * twinkle * 0.92);
    });

    ctx.restore();

    // Reveal romantic note only if a custom note/recipient was provided
    const hasCustomNote = noteRecipientEl.textContent.trim() !== "" || noteTextEl.textContent.trim() !== "";
    if (hasCustomNote && elapsed > 3.6) {
      noteCard.classList.add("visible");
    } else {
      noteCard.classList.remove("visible");
    }

    requestAnimationFrame(render);
  }

  // --- Resize & State Management ---
  function handleResize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function replay() {
    bloomTime = 0;
    direction = 1;
    lastChimeIndex = -1;
    noteCard.classList.remove("visible");
  }

  function toggleSwitch() {
    if (navigator.vibrate) {
      navigator.vibrate(12);
    }
    if (bloomTime <= 0.05) {
      direction = 1;
      lastChimeIndex = -1;
    } else if (bloomTime >= MAX_BLOOM_TIME - 0.05) {
      direction = -1;
    } else {
      direction = direction === 1 ? -1 : 1;
    }
  }

  function applyNoteFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const recipient = params.get("isim") || "";
    const note = params.get("not") || "";
    noteRecipientEl.textContent = recipient.trim();
    noteTextEl.textContent = note.trim();
    inputRecipient.value = recipient;
    inputNote.value = note;
  }

  function setCleanMode(enabled) {
    document.body.classList.toggle("clean-mode", enabled);
    controlsEl.classList.toggle("hidden", enabled);
    btnShowUi.classList.toggle("hidden", !enabled);
  }

  // --- Event Listeners ---
  window.addEventListener("resize", handleResize);

  canvas.addEventListener("click", () => {
    toggleSwitch();
  });

  btnReplay.addEventListener("click", replay);

  btnSound.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    btnSound.textContent = soundEnabled ? "♪ Ses: Açık" : "♪ Ses: Kapalı";
    if (soundEnabled) {
      playNote(659.25, 1.0, 0.04);
    }
  });

  btnClean.addEventListener("click", () => setCleanMode(true));
  btnShowUi.addEventListener("click", () => setCleanMode(false));

  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "h" && !editDialog.open) {
      setCleanMode(!controlsEl.classList.contains("hidden"));
    }
  });

  btnEdit.addEventListener("click", () => {
    copyFeedback.textContent = "";
    editDialog.showModal();
  });

  btnCancel.addEventListener("click", () => {
    editDialog.close();
  });

  editForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const recipient = inputRecipient.value.trim();
    const note = inputNote.value.trim();
    noteRecipientEl.textContent = recipient;
    noteTextEl.textContent = note;

    if (recipient || note) {
      noteCard.classList.add("visible");
    } else {
      noteCard.classList.remove("visible");
    }

    const url = new URL(window.location.href);
    if (recipient) url.searchParams.set("isim", recipient);
    else url.searchParams.delete("isim");
    if (note) url.searchParams.set("not", note);
    else url.searchParams.delete("not");
    try {
      window.history.replaceState({}, "", url);
    } catch {}

    editDialog.close();
  });

  btnCopyLink.addEventListener("click", async () => {
    const url = new URL(window.location.href);
    const recipient = inputRecipient.value.trim();
    const note = inputNote.value.trim();
    if (recipient) url.searchParams.set("isim", recipient);
    else url.searchParams.delete("isim");
    if (note) url.searchParams.set("not", note);
    else url.searchParams.delete("not");

    try {
      await navigator.clipboard.writeText(url.toString());
      copyFeedback.textContent = "Kişiselleştirilmiş link panoya kopyalandı!";
    } catch {
      copyFeedback.textContent = url.toString();
    }
  });

  // --- PWA Install & Service Worker ---
  let deferredPrompt = null;
  const isApk = new URLSearchParams(window.location.search).get("apk") === "1";
  const isStandalone =
    isApk ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (!isStandalone && btnInstall) {
    btnInstall.classList.remove("hidden");
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!isStandalone && btnInstall) {
      btnInstall.classList.remove("hidden");
    }
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    if (btnInstall) btnInstall.classList.add("hidden");
  });

  if (btnInstall) {
    btnInstall.addEventListener("click", async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
      } else if (iosInstallDialog) {
        iosInstallDialog.showModal();
      }
    });
  }

  if (btnCloseIos && iosInstallDialog) {
    btnCloseIos.addEventListener("click", () => iosInstallDialog.close());
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // --- Init ---
  applyNoteFromUrl();
  handleResize();
  bouquet = buildBouquet();
  requestAnimationFrame(render);
})();
