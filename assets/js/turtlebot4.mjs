const preview = document.querySelector("[data-turtlebot-preview]");
const stage = preview.querySelector(".turtlebot-stage");
const canvas = stage.querySelector("canvas");
const button = preview.querySelector("[data-run-route]");
const buttonLabel = button.querySelector("[data-run-label]");
const initialLabel = buttonLabel.textContent;
const status = preview.querySelector("[data-route-status]");
const interactiveCaption = preview.querySelector("[data-interactive-caption]");
const staticCaption = preview.querySelector("[data-static-caption]");
const motion = matchMedia("(prefers-reduced-motion: reduce)");

const driveStart = 1.15;
const driveEnd = 5.85;
const duration = 6.65;
let scene;
let visible = false;
let unavailable = false;
let playing = false;
let loading = false;
let elapsed = 0;
let frame = 0;
let lastTime = null;

function announce(key) {
  const message = status.dataset[key] || "";
  if (status.textContent !== message) status.textContent = message;
}

function showScene(live) {
  stage.classList.toggle("is-live", live);
  interactiveCaption.hidden = !live;
  staticCaption.hidden = live;
}

function queueFrame() {
  if (!frame && scene && visible && !document.hidden && !motion.matches && !unavailable) {
    frame = requestAnimationFrame(render);
  }
}

function render(time) {
  frame = 0;
  if (!visible || document.hidden || motion.matches || unavailable) return;

  if (playing && lastTime !== null) elapsed = Math.min(duration, elapsed + (time - lastTime) / 1000);
  scene.draw(elapsed, stage.clientWidth, stage.clientHeight);
  if (!stage.classList.contains("is-live")) showScene(true);

  if (playing && elapsed < duration) {
    announce(elapsed < driveStart ? "scanning" : elapsed < driveEnd ? "driving" : "arrived");
    lastTime = time;
    queueFrame();
  } else if (playing) {
    announce("arrived");
    playing = false;
    lastTime = null;
    button.removeAttribute("aria-disabled");
    buttonLabel.textContent = button.dataset.replayLabel;
  }
}

function showFallback() {
  unavailable = true;
  showScene(false);
  playing = false;
  button.hidden = true;
  announce("fallback");
}

button.addEventListener("click", async () => {
  if (playing || loading || motion.matches || unavailable) return;

  if (!visible) stage.scrollIntoView({ block: "nearest" });
  button.setAttribute("aria-disabled", "true");
  if (!scene) {
    loading = true;
    announce("loading");
    try {
      scene = await buildScene();
    } catch {
      showFallback();
    } finally {
      loading = false;
    }
  }

  if (!scene || motion.matches || unavailable) {
    button.removeAttribute("aria-disabled");
    return;
  }

  elapsed = 0;
  lastTime = null;
  playing = true;
  queueFrame();
});

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  lastTime = null;
  queueFrame();
}).observe(stage);

new ResizeObserver(queueFrame).observe(stage);

document.addEventListener("visibilitychange", () => {
  lastTime = null;
  queueFrame();
});

motion.addEventListener("change", () => {
  button.hidden = motion.matches || unavailable;
  if (motion.matches) {
    playing = false;
    elapsed = 0;
    lastTime = null;
    showScene(false);
    button.removeAttribute("aria-disabled");
    buttonLabel.textContent = initialLabel;
    announce("");
  }
});
canvas.addEventListener("webglcontextlost", showFallback);
button.hidden = motion.matches;

async function buildScene() {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) throw new Error("WebGL2 is unavailable");

  const {
    ACESFilmicToneMapping, BoxGeometry, CatmullRomCurve3, DirectionalLight, GLTFLoader,
    Group, HemisphereLight, Mesh, MeshoptDecoder, MeshStandardMaterial, PerspectiveCamera,
    PMREMGenerator, RoomEnvironment, Scene, TubeGeometry, Vector3, WebGLRenderer,
  } = await import("./vendor/three-gltf-0.187.0.mjs");

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const model = new URL("../models/projects/turtlebot4/turtlebot4-lite.glb", import.meta.url);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let robot;
  try {
    ({ scene: robot } = await loader.loadAsync(model.href));
  } catch (error) {
    renderer.dispose();
    throw error;
  }

  const world = new Scene();
  const camera = new PerspectiveCamera(35, 32 / 25, 0.05, 30);
  camera.position.set(1.95, 4.12, 4.15);
  camera.lookAt(0, -0.23, 0.1);

  const environment = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  world.environment = pmrem.fromScene(environment, 0.085).texture;
  world.environmentIntensity = 0.8;
  environment.dispose();
  pmrem.dispose();

  const key = new DirectionalLight(0xf0faff, 2.5);
  key.position.set(-2.2, 4, 3.25);
  const rim = new DirectionalLight(0x78edff, 2.7);
  rim.position.set(2.4, 2.5, -2.35);
  world.add(key, rim, new HemisphereLight(0xc8e5ee, 0x20323d, 1.1));

  function material(color, props = {}) {
    return new MeshStandardMaterial({ color, roughness: 0.72, ...props });
  }

  function box(width, height, depth, finish, x, y, z, parent = world) {
    const mesh = new Mesh(new BoxGeometry(width, height, depth), finish);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  const mapWidth = 3.65;
  const mapDepth = 2.55;
  const floor = material(0x182b33);
  const edge = material(0x38545c, { metalness: 0.19 });
  const grid = material(0x3c5961);
  box(mapWidth, 0.045, mapDepth, floor, 0, -0.0225, 0);
  for (let i = 0; i <= 16; i++) {
    box(0.005, 0.001, mapDepth, grid, mapWidth * (i / 16 - 0.5), 0.002, 0);
  }
  for (let i = 0; i <= 12; i++) {
    box(mapWidth, 0.001, 0.005, grid, 0, 0.002, mapDepth * (i / 12 - 0.5));
  }
  for (const sign of [-1, 1]) {
    box(0.028, 0.04, mapDepth, edge, sign * mapWidth / 2, 0.013, 0);
    box(mapWidth, 0.04, 0.028, edge, 0, 0.013, sign * mapDepth / 2);
  }

  const occupied = material(0x5c8791, { metalness: 0.19 });
  const obstacleWidth = 0.68;
  const obstacleDepth = 0.57;
  const obstacleZ = -0.045;
  box(obstacleWidth, 0.31, obstacleDepth, occupied, 0, 0.155, obstacleZ);
  box(0.625, 0.005, 0.515, material(0x384f5c), 0, 0.313, obstacleZ);
  const padding = material(0x37534c);
  box(0.99, 0.002, 0.86, padding, 0, 0.004, obstacleZ);

  const points = [
    [-1.25, 0.57], [-0.73, 0.76], [-0.11, 0.83], [0.61, 0.72],
    [1.11, 0.40], [1.23, -0.13], [1.16, -0.73],
  ].map(([x, z]) => new Vector3(x, 0.022, z));
  const path = new CatmullRomCurve3(points);
  const routeFinish = material(0x7ef1e3, { emissive: 0x346d69, emissiveIntensity: 0.8 });
  const route = new Mesh(new TubeGeometry(path, 96, 0.017, 8, false), routeFinish);
  world.add(route);
  const guideFinish = material(0x4c8f89);
  world.add(new Mesh(new TubeGeometry(path, 72, 0.009, 6, false), guideFinish));

  function ring(radius, height, finish) {
    const points = Array.from({ length: 28 }, (_, i) => {
      const angle = i / 28 * Math.PI * 2;
      return new Vector3(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    });
    return new Mesh(new TubeGeometry(new CatmullRomCurve3(points, true), 44, 0.012, 7, true), finish);
  }

  const goal = new Group();
  goal.position.copy(points.at(-1));
  const marker = ring(0.20, 0.007, routeFinish);
  goal.add(marker, ring(0.096, 0.006, guideFinish));
  world.add(goal);

  const scanner = new Group();
  const rays = Array.from({ length: 6 }, (_, index) => {
    const finish = material(0x5de9dd, {
      emissive: 0x246e6a, transparent: true, depthWrite: false, opacity: (6 - index) * 0.095,
    });
    const mount = new Group();
    scanner.add(mount);
    const line = box(1, 0.002, 0.017, finish, 0.5, 0, 0, mount);
    return { mount, line };
  });
  const glow = ring(0.385, 0.011, guideFinish);
  world.add(scanner, glow, robot);

  function rayLength(x, z, angle) {
    const dx = Math.cos(angle);
    const dz = -Math.sin(angle);
    const limitX = ((dx > 0 ? 1 : -1) * mapWidth / 2 - x) / dx;
    const limitZ = ((dz > 0 ? 1 : -1) * mapDepth / 2 - z) / dz;
    let length = Math.min(1.22, limitX, limitZ);

    const nearX = ((dx > 0 ? -1 : 1) * obstacleWidth / 2 - x) / dx;
    const nearZ = (obstacleZ + (dz > 0 ? -1 : 1) * obstacleDepth / 2 - z) / dz;
    const entry = Math.max(nearX, nearZ);
    const hitOnX = Math.abs(x + entry * dx) <= obstacleWidth / 2 + 0.0001;
    const hitOnZ = Math.abs(z + entry * dz - obstacleZ) <= obstacleDepth / 2 + 0.0001;
    if (entry > 0 && hitOnX && hitOnZ) length = Math.min(length, entry);
    return length;
  }

  let previousWidth = 0;
  let previousHeight = 0;
  function draw(time, width, height) {
    if (width !== previousWidth || height !== previousHeight) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
      previousWidth = width;
      previousHeight = height;
    }

    const fraction = Math.max(0, Math.min(1, (time - driveStart) / (driveEnd - driveStart)));
    const progress = fraction * fraction * (3 - 2 * fraction);
    const position = path.getPointAt(progress);
    const tangent = path.getTangentAt(progress);
    robot.position.set(position.x, 0, position.z);
    robot.rotation.y = Math.atan2(tangent.x, tangent.z);
    glow.position.set(position.x, 0, position.z);

    const reveal = Math.max(0, Math.min(1, (time - 0.24) / 0.85));
    route.geometry.setDrawRange(0, Math.floor(reveal * 96) * 8 * 6);
    scanner.visible = time < driveEnd;
    scanner.position.set(position.x, 0.029, position.z);
    const scanAngle = time * 6.6;
    for (const [i, ray] of rays.entries()) {
      const angle = scanAngle - i * 0.09;
      ray.mount.rotation.y = angle;
      ray.line.scale.x = rayLength(position.x, position.z, angle);
      ray.line.position.x = ray.line.scale.x / 2;
    }
    const arrived = Math.max(0, time - driveEnd);
    marker.scale.setScalar(1 + 0.2 * Math.sin(Math.PI * Math.min(1, arrived / (duration - driveEnd))));
    renderer.render(world, camera);
  }

  return { draw };
}
