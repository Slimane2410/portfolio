const hero = document.querySelector("[data-g1-hero]");
const stage = hero.querySelector("[data-g1-stage]");
const canvas = stage.querySelector("canvas");
const animateButton = hero.querySelector("[data-g1-animate]");
const hint = hero.querySelector("[data-g1-hint]");
const staticLabel = hero.querySelector("[data-g1-static-label]");
const liveLabel = hero.querySelector("[data-g1-live-label]");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(any-hover: hover) and (any-pointer: fine)");
const modelURL = new URL("../models/projects/unitree-g1/g1.glb", import.meta.url);

const restPitch = 0.14;
let scene;
let load;
let failed = false;
let visible = false;
let contextLost = false;
let frame = 0;
let lastTime = 0;
let previewStart = 0;
let yaw = 0;
let pitch = restPitch;
let targetYaw = 0;
let targetPitch = restPitch;
let needsResize = true;

function canRender() {
  return scene && visible && !document.hidden && !motion.matches && !contextLost;
}

function requestFrame() {
  if (!frame && canRender()) {
    frame = requestAnimationFrame(render);
  }
}

function showLiveScene(isLive) {
  stage.classList.toggle("is-live", isLive);
  staticLabel.hidden = isLive;
  liveLabel.hidden = !isLive;
  hint.hidden = !isLive || !finePointer.matches;
}

function render(time) {
  frame = 0;
  if (!canRender()) return;

  if (needsResize) {
    scene.resize(stage.clientWidth, stage.clientHeight);
    needsResize = false;
  }

  let desiredYaw = targetYaw;
  let desiredPitch = targetPitch;
  if (previewStart) {
    const elapsed = (time - previewStart) / 1000;
    if (elapsed < 1.6) {
      // Look up first, then down at the towel before returning to rest.
      desiredYaw = 0.11 * Math.sin(elapsed / 1.6 * Math.PI);
      desiredPitch = restPitch - 0.31 * Math.sin(elapsed * Math.PI / 0.8);
    } else {
      previewStart = 0;
    }
  }

  const delta = lastTime ? Math.min(time - lastTime, 40) : 16;
  const smoothing = 1 - Math.exp(-delta / 103);
  yaw += (desiredYaw - yaw) * smoothing;
  pitch += (desiredPitch - pitch) * smoothing;
  lastTime = time;
  scene.render(yaw, pitch);

  showLiveScene(true);
  if (previewStart || Math.abs(desiredYaw - yaw) + Math.abs(desiredPitch - pitch) > 0.001) {
    requestFrame();
  } else {
    lastTime = 0;
  }
}

function syncControls() {
  animateButton.hidden = failed || motion.matches || contextLost;
  if (motion.matches || contextLost) {
    showLiveScene(false);
    previewStart = 0;
  } else if (finePointer.matches && visible && !document.hidden) {
    startScene();
  }
  requestFrame();
}

function startScene() {
  if (failed || motion.matches || contextLost) return;
  if (!load) {
    load = createScene().then((result) => {
      scene = result;
      requestFrame();
    }).catch(() => {
      failed = true;
      showLiveScene(false);
      syncControls();
    });
  }
  return load;
}

animateButton.addEventListener("click", async () => {
  animateButton.setAttribute("aria-busy", "true");
  await startScene();
  animateButton.removeAttribute("aria-busy");
  if (!canRender()) return;

  targetYaw = 0;
  targetPitch = restPitch;
  previewStart = performance.now();
  requestFrame();
});

hero.addEventListener("pointermove", (event) => {
  if (!finePointer.matches || event.pointerType === "touch" || previewStart) return;

  const bounds = hero.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width;
  const y = (event.clientY - bounds.top) / bounds.height;
  targetYaw = Math.max(-1, Math.min(1, x * 2 - 1)) * 0.31;
  targetPitch = Math.max(-1, Math.min(1, y * 2 - 1)) * 0.19;
  requestFrame();
}, { passive: true });

hero.addEventListener("pointerleave", () => {
  targetYaw = 0;
  targetPitch = restPitch;
  requestFrame();
});

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  if (!visible) {
    previewStart = 0;
    targetYaw = 0;
    targetPitch = restPitch;
  }
  syncControls();
}).observe(stage);

new ResizeObserver(() => {
  needsResize = true;
  requestFrame();
}).observe(stage);

canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  contextLost = true;
  syncControls();
});
canvas.addEventListener("webglcontextrestored", () => {
  contextLost = false;
  needsResize = true;
  syncControls();
});

document.addEventListener("visibilitychange", syncControls);
motion.addEventListener("change", syncControls);
finePointer.addEventListener("change", syncControls);
syncControls();

async function createScene() {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) throw new Error("WebGL2 is unavailable");

  const {
    ACESFilmicToneMapping, BoxGeometry, CatmullRomCurve3, Color, DirectionalLight,
    Float32BufferAttribute, GLTFLoader, Group, HemisphereLight, Mesh, MeshoptDecoder,
    MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
    RoomEnvironment, Scene, TubeGeometry, Vector3, WebGLRenderer,
  } = await import("./vendor/three-gltf-0.187.0.mjs");

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const world = new Scene();
  const camera = new PerspectiveCamera(35, 8 / 7, 0.05, 8);
  camera.position.set(0.59, 0.37, 1.37);
  camera.lookAt(0, 0.19, 0.23);

  const environment = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(environment, 0.055);
  world.environment = reflections.texture;
  world.environmentIntensity = 0.62;
  environment.dispose();
  pmrem.dispose();

  const key = new DirectionalLight(0xe5f3ff, 2.1);
  key.position.set(-1.3, 2.1, 1.8);
  const rim = new DirectionalLight(0x76ecff, 1.75);
  rim.position.set(1.3, 1.15, -1.2);
  world.add(key, rim, new HemisphereLight(0xe4f6ff, 0x334651, 1.05));

  const silver = new MeshStandardMaterial({ color: 0x33454f, metalness: 0.45, roughness: 0.37 });
  const graphite = new MeshStandardMaterial({ color: 0x101c25, metalness: 0.44, roughness: 0.44 });
  const table = new Group();
  const top = new Mesh(new BoxGeometry(0.76, 0.021, 0.47), silver);
  top.position.set(0, -0.075, 0.4);
  const edge = new Mesh(new BoxGeometry(0.75, 0.029, 0.462), graphite);
  edge.position.set(0, -0.093, 0.4);
  table.add(top, edge);
  world.add(table);

  const towelShape = new PlaneGeometry(0.408, 0.228, 56, 32);
  towelShape.rotateX(-Math.PI / 2);
  const vertices = towelShape.attributes.position;
  const textile = new Color(0x398aaa);
  const stitching = new Color(0x76bdce);
  const colors = [];
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const edgeDistance = Math.min(0.204 - Math.abs(x), 0.114 - Math.abs(z));
    const ripple = 0.003 * Math.sin(x * 49 + z * 31);
    const corner = 0.014 * Math.max(0, (-x + z - 0.19) / 0.128) ** 2;
    vertices.setY(i, 0.006 + ripple + corner);
    const base = edgeDistance > 0.007 && edgeDistance < 0.014 ? stitching : textile;
    const variation = 0.94 + 0.05 * Math.sin(i * 2.41);
    colors.push(base.r * variation, base.g * variation, base.b * variation);
  }
  towelShape.setAttribute("color", new Float32BufferAttribute(colors, 3));
  towelShape.computeVertexNormals();
  const towel = new Mesh(towelShape, new MeshStandardMaterial({ vertexColors: true, roughness: 0.97 }));
  towel.position.set(-0.006, -0.062, 0.435);
  towel.rotation.y = 0.14;
  world.add(towel);

  let robot;
  let head;
  try {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    ({ scene: robot } = await loader.loadAsync(modelURL.href));
    head = robot.getObjectByName("Head");
    if (!head) throw new Error("Missing G1 head pivot");
  } catch (error) {
    renderer.dispose();
    reflections.dispose();
    throw error;
  }
  world.add(robot);

  // The accent follows the head because it is attached at the exported neck pivot.
  const visorArc = new CatmullRomCurve3([
    new Vector3(-0.06, 0.103, 0.039),
    new Vector3(-0.041, 0.095, 0.043),
    new Vector3(0, 0.094, 0.039),
    new Vector3(0.041, 0.095, 0.043),
    new Vector3(0.06, 0.103, 0.039),
  ]);
  head.add(new Mesh(
    new TubeGeometry(visorArc, 24, 0.00155, 6, false),
    new MeshStandardMaterial({ color: 0x7eeeea, emissive: 0x3cd7d8, emissiveIntensity: 1.5 }),
  ));

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
    },
    render(headYaw, headPitch) {
      head.rotation.set(headPitch, headYaw, 0, "YXZ");
      robot.rotation.y = headYaw * 0.14;
      renderer.render(world, camera);
    },
  };
}
