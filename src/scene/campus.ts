// 3D 廠區：三座廠、六條產線。它幫人一眼看出「哪一座廠的哪一條線有問題、做了多少」。
// 疊起來的箱子＝這個月的數量，每一層固定代表幾件；三色燈＝和前 6 個月比的狀態。
// 這裡只收 FactoryView，不碰資料表。沒有數字的產線畫成固定大小的灰色空箱，看不到的廠是一塊灰色建築。

import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FactoryView, Light, LineView, PlantView } from '../domain/factory-view.ts';
import { PLANT_WORDS, type PlantId } from '../shared/vocab.ts';
import { html, setHtml } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { lightMark, sizeText } from '../ui/words.ts';

export interface Campus {
  root: HTMLElement;
  update: (view: FactoryView, picked: string | null) => void;
  turn: (step: number) => void;
  dispose: () => void;
}

interface Options {
  onPick: (id: string) => void;
  onFail: () => void;
  /** 使用者要求減少動態：數字直接到位，不做過場。 */
  still: boolean;
}

const PLANT_X: Record<PlantId, number> = { P1: -11.2, P2: 0, P3: 11.2 };
const BAY = 2.35;
const YARD_Z = 2.5;
const LAYER = 0.36;
const MAX_LAYERS = 26;
const GHOST_LAYERS = 3;

const SKY = '#eaeff4';
const STACK: Record<Light, string> = { ok: '#6f93b5', watch: '#f2a600', alert: '#d8393a', none: '#b9c2cb' };
/** 沒亮的燈一律灰色，不然遠看會以為紅燈也亮著。 */
const UNLIT = '#aeb8c2';
const LAMPS = [
  { light: 'ok', y: 2.42, on: '#12b32c' },
  { light: 'watch', y: 2.86, on: '#ffb000' },
  { light: 'alert', y: 3.3, on: '#f0282a' },
] as const;

interface Bay {
  id: string;
  x: number;
  crates: InstancedMesh;
  paint: MeshStandardMaterial;
  pad: MeshStandardMaterial;
  lamps: { light: Light; paint: MeshStandardMaterial; halo: Mesh }[];
  /** 目前畫到幾層、要畫到幾層。過場時從 shown 走到 goal。 */
  shown: number;
  goal: number;
  hit: Mesh;
  tag: HTMLButtonElement;
}

export function createCampus({ onPick, onFail, still }: Options): Campus {
  const root = document.createElement('div');
  root.className = 'campus';
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  // 畫布本身不讀出來：同樣的內容在標籤按鈕、標題那句話和下面的表格裡都有
  canvas.setAttribute('aria-hidden', 'true');
  const tags = document.createElement('div');
  tags.className = 'tags';
  root.append(canvas, tags);

  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 58, 96);
  const camera = new PerspectiveCamera(24, 2, 1, 200);

  const paints = new Map<string, MeshStandardMaterial>();
  const paint = (color: string, roughness = 0.85): MeshStandardMaterial => {
    const key = `${color}/${roughness}`;
    let found = paints.get(key);
    if (!found) {
      found = new MeshStandardMaterial({ color, roughness });
      paints.set(key, found);
    }
    return found;
  };
  const cube = new BoxGeometry(1, 1, 1);
  const block = (parent: Object3D, size: [number, number, number], at: [number, number, number], material: Material, shadow = true): Mesh => {
    const mesh = new Mesh(cube, material);
    mesh.scale.set(...size);
    mesh.position.set(...at);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  addLight(scene);
  addGround(scene, paint, block);

  const crate = new RoundedBoxGeometry(1.06, LAYER * 0.92, 1.06, 2, 0.05);
  const lampShape = new CylinderGeometry(0.24, 0.24, 0.38, 20);
  const haloShape = new SphereGeometry(0.62, 20, 14);
  const bays = new Map<string, Bay>();
  const plantTags: { el: HTMLElement; at: Vector3 }[] = [];
  let built = '';

  const buildings = new Group();
  scene.add(buildings);

  /** 廠和產線的外形只跟「看得到哪些廠」有關，換身分時才重建。 */
  function build(view: FactoryView): void {
    for (const bay of bays.values()) {
      bay.crates.dispose();
      bay.paint.dispose();
      bay.pad.dispose();
      for (const l of bay.lamps) {
        l.paint.dispose();
        (l.halo.material as Material).dispose();
      }
    }
    bays.clear();
    plantTags.length = 0;
    tags.replaceChildren();
    buildings.traverse((o) => {
      if (o instanceof Mesh && o.userData.own) o.geometry.dispose();
    });
    buildings.clear();
    for (const plant of view.plants) addPlant(plant);
  }

  function addPlant(plant: PlantView): void {
    const x = PLANT_X[plant.id];
    const group = new Group();
    group.position.x = x;
    buildings.add(group);
    const locked = !plant.visible;
    addBuilding(group, plant.id, locked, paint, block);

    const name = document.createElement('p');
    name.className = locked ? 'plant-tag is-locked' : 'plant-tag';
    const words = PLANT_WORDS[plant.id];
    setHtml(name, locked ? html`${icon('lock')}<b>${words.name}</b> 不在你的權限內` : html`<b>${words.name}</b> ${words.line}`);
    tags.append(name);
    plantTags.push({ el: name, at: new Vector3(x, 0, 6.3) });

    plant.lines.forEach((line, i) => {
      bays.set(line.id, addBay(group, line, x, i === 0 ? -BAY : BAY));
    });
  }

  function addBay(group: Group, line: LineView, plantX: number, dx: number): Bay {
    const pad = new MeshStandardMaterial({ color: '#dde3e9', roughness: 0.95 });
    block(group, [3.5, 0.06, 3.9], [dx, 0.33, YARD_Z + 0.35], pad, false);
    // 輸送帶：從廠門把箱子送到堆放區
    block(group, [1, 0.24, 2.2], [dx, 0.5, YARD_Z - 2.35], paint('#8b97a4'));
    block(group, [0.82, 0.05, 2.2], [dx, 0.64, YARD_Z - 2.35], paint('#5c6875'), false);

    const material = new MeshStandardMaterial({ roughness: 0.62 });
    const crates = new InstancedMesh(crate, material, MAX_LAYERS * 4);
    crates.position.set(dx, 0.37, YARD_Z);
    crates.castShadow = true;
    crates.receiveShadow = true;
    crates.frustumCulled = false;
    group.add(crates);

    const poleX = dx + 1.45;
    const poleZ = YARD_Z + 1.75;
    block(group, [0.5, 0.1, 0.5], [poleX, 0.4, poleZ], paint('#46515d'));
    block(group, [0.12, 1.9, 0.12], [poleX, 1.3, poleZ], paint('#7a8693'));
    const lamps = LAMPS.map(({ light, y }) => {
      const lampPaint = new MeshStandardMaterial({ color: UNLIT, roughness: 0.4 });
      const lampMesh = new Mesh(lampShape, lampPaint);
      lampMesh.position.set(poleX, y, poleZ);
      lampMesh.castShadow = true;
      const halo = new Mesh(haloShape, new MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false }));
      halo.position.copy(lampMesh.position);
      halo.visible = false;
      group.add(lampMesh, halo);
      return { light: light as Light, paint: lampPaint, halo };
    });

    const hit = new Mesh(cube, hidden);
    hit.scale.set(4, 8, 5);
    hit.position.set(dx, 4, YARD_Z + 0.4);
    hit.userData.line = line.id;
    group.add(hit);

    const tag = document.createElement('button');
    tag.type = 'button';
    tag.className = 'tag';
    tag.id = `tag-${line.id}`;
    tag.dataset.line = line.id;
    tags.append(tag);
    return { id: line.id, x: plantX + dx, crates, paint: material, pad, lamps, shown: 0, goal: 0, hit, tag };
  }

  const hidden = new MeshBasicMaterial({ visible: false });
  const spot = new Matrix4();

  /** 疊到 layers 層。最上面那一層照比例壓低，所以總高度和數量成正比。 */
  function stack(bay: Bay, layers: number): void {
    let count = 0;
    for (let level = 0; level < Math.min(Math.ceil(layers), MAX_LAYERS); level++) {
      const part = Math.max(Math.min(1, layers - level), 0.12);
      for (const [cx, cz] of CORNERS) {
        spot.makeScale(1, part, 1);
        spot.setPosition(cx, (level + part / 2) * LAYER, cz);
        bay.crates.setMatrixAt(count++, spot);
      }
    }
    bay.crates.count = count;
    bay.crates.instanceMatrix.needsUpdate = true;
  }

  // ---- 鏡頭 ----
  let angle = -0.3;
  let lift = 0.5;
  let angleGoal = angle;
  let size = { width: 1, height: 1 };
  const eye = new Vector3();
  const target = new Vector3(0, 1.35, 0.9);

  function aim(): void {
    const half = Math.tan(MathUtils.degToRad(camera.fov / 2));
    // 三座廠左右都要放得下；轉角度時不會切到邊
    const distance = Math.max(19.6 / (half * camera.aspect), 7.4 / half);
    eye.set(Math.sin(angle) * Math.cos(lift), Math.sin(lift), Math.cos(angle) * Math.cos(lift)).multiplyScalar(distance);
    camera.position.copy(target).add(eye);
    camera.lookAt(target);
  }

  // ---- 標籤 ----
  const point = new Vector3();
  function project(at: Vector3): { x: number; y: number } {
    point.copy(at).project(camera);
    return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height };
  }

  function placeTags(): void {
    const boxes: { left: number; right: number; top: number; bottom: number }[] = [];
    const order = [...bays.values()]
      .map((bay) => ({ bay, ...project(new Vector3(bay.x, 0.37 + bay.shown * LAYER + 0.35, YARD_Z)) }))
      .sort((a, b) => b.y - a.y);
    for (const { bay, x, y } of order) {
      const w = bay.tag.offsetWidth;
      const h = bay.tag.offsetHeight;
      const left = Math.min(Math.max(x - w / 2, 4), size.width - w - 4);
      let top = y - h - 10;
      // 和已經放好的標籤重疊就往上移，用一條細線連回原本的位置
      for (let tries = 0; tries < 6; tries++) {
        const other = boxes.find((b) => left < b.right + 4 && left + w > b.left - 4 && top < b.bottom + 4 && top + h > b.top - 4);
        if (!other) break;
        top = other.top - h - 6;
      }
      top = Math.max(top, 4);
      boxes.push({ left, right: left + w, top, bottom: top + h });
      bay.tag.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      bay.tag.style.setProperty('--stem', `${Math.max(0, Math.round(y - top - h))}px`);
      bay.tag.style.setProperty('--stem-x', `${Math.round(x - left)}px`);
    }
    for (const { el, at } of plantTags) {
      const { x, y } = project(at);
      el.style.transform = `translate(${Math.round(x - el.offsetWidth / 2)}px, ${Math.round(y)}px)`;
    }
  }

  // ---- 畫 ---- 有變化才畫，不會一直佔用顯示卡
  let frame = 0;
  let before = 0;
  function invalidate(): void {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw(now: number): void {
    frame = 0;
    const pace = still ? 1 : 1 - Math.exp(-Math.min(now - before, 60) / 110);
    before = now;
    let moving = false;
    for (const bay of bays.values()) {
      const left = bay.goal - bay.shown;
      if (left === 0) continue;
      bay.shown = Math.abs(left) < 0.02 ? bay.goal : bay.shown + left * pace;
      stack(bay, bay.shown);
      moving ||= bay.shown !== bay.goal;
    }
    if (angle !== angleGoal) {
      const left = angleGoal - angle;
      angle = Math.abs(left) < 0.002 ? angleGoal : angle + left * pace;
      moving ||= angle !== angleGoal;
    }
    aim();
    renderer.render(scene, camera);
    placeTags();
    if (moving) invalidate();
  }

  const watcher = new ResizeObserver(() => {
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) return;
    size = { width, height };
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  });
  watcher.observe(root);

  // ---- 操作：拖曳轉角度，點產線看明細 ----
  const ray = new Raycaster();
  const pointer = new Vector2();
  let drag: { x: number; y: number; moved: boolean } | null = null;
  let over: string | null = null;

  const lineAt = (event: PointerEvent): string | null => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects([...bays.values()].map((b) => b.hit))[0]?.object.userData.line ?? null;
  };
  const hover = (id: string | null): void => {
    if (id === over) return;
    over = id;
    canvas.style.cursor = id ? 'pointer' : 'grab';
    for (const bay of bays.values()) bay.tag.classList.toggle('is-hover', bay.id === id);
  };
  const listeners = new AbortController();
  const { signal } = listeners;
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      drag = { x: event.clientX, y: event.clientY, moved: false };
      canvas.setPointerCapture(event.pointerId);
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!drag) return hover(lineAt(event));
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag = { x: event.clientX, y: event.clientY, moved: true };
      angle = angleGoal = MathUtils.clamp(angle - dx * 0.005, -0.75, 0.75);
      if (event.pointerType !== 'touch') lift = MathUtils.clamp(lift + dy * 0.004, 0.3, 0.95);
      invalidate();
    },
    { signal },
  );
  canvas.addEventListener(
    'pointerup',
    (event) => {
      const id = drag && !drag.moved ? lineAt(event) : null;
      drag = null;
      if (id) onPick(id);
    },
    { signal },
  );
  canvas.addEventListener('pointercancel', () => (drag = null), { signal });
  canvas.addEventListener('pointerleave', () => hover(null), { signal });
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      onFail();
    },
    { signal },
  );

  return {
    root,
    update(view, picked) {
      const shape = view.plants.map((p) => p.visible).join();
      if (shape !== built) {
        build(view);
        built = shape;
      }
      for (const line of view.plants.flatMap((p) => p.lines)) {
        const bay = bays.get(line.id);
        if (!bay) continue;
        const known = line.size !== null;
        bay.goal = known ? Math.min(line.size! / view.layer, MAX_LAYERS) : GHOST_LAYERS;
        if (still) {
          bay.shown = bay.goal;
          stack(bay, bay.shown);
        }
        bay.paint.color.set(known ? STACK[line.light === 'none' ? 'ok' : line.light] : STACK.none);
        bay.pad.color.set(line.id === picked ? '#9fc0e2' : '#dde3e9');
        for (const [i, l] of bay.lamps.entries()) {
          const lit = l.light === line.light;
          const { on } = LAMPS[i];
          l.paint.color.set(lit ? on : UNLIT);
          l.paint.emissive.set(lit ? on : '#000000');
          l.paint.emissiveIntensity = lit ? 0.75 : 0;
          l.halo.visible = lit;
          (l.halo.material as MeshBasicMaterial).color.set(on);
        }
        bay.tag.setAttribute('aria-pressed', String(line.id === picked));
        setHtml(
          bay.tag,
          html`<span class="tag-name">${line.product}</span> ${lightMark(line.light)} <span class="tag-size">${sizeText(view, line)}</span>`,
        );
      }
      invalidate();
    },
    turn(step) {
      angleGoal = MathUtils.clamp(angleGoal + step * 0.25, -0.75, 0.75);
      invalidate();
    },
    dispose() {
      listeners.abort();
      watcher.disconnect();
      cancelAnimationFrame(frame);
      const shapes = new Set<BufferGeometry>();
      const materials = new Set<Material>(paints.values());
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          shapes.add(o.geometry);
          for (const m of [o.material].flat()) materials.add(m);
          if (o instanceof InstancedMesh) o.dispose();
        }
        if (o instanceof DirectionalLight) o.dispose();
      });
      for (const shape of shapes) shape.dispose();
      for (const material of materials) material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
    },
  };
}

const CORNERS = [
  [-0.56, -0.56],
  [0.56, -0.56],
  [-0.56, 0.56],
  [0.56, 0.56],
] as const;

type Paint = (color: string, roughness?: number) => MeshStandardMaterial;
type Block = (parent: Object3D, size: [number, number, number], at: [number, number, number], material: Material, shadow?: boolean) => Mesh;

function addLight(scene: Scene): void {
  scene.add(new HemisphereLight('#ffffff', '#cfd8e1', 1.9));
  const sun = new DirectionalLight('#fff6e8', 2.3);
  sun.position.set(-16, 26, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 4;
  const { camera } = sun.shadow;
  [camera.left, camera.right, camera.top, camera.bottom, camera.near, camera.far] = [-24, 24, 18, -18, 4, 64];
  scene.add(sun);
}

function addGround(scene: Scene, paint: Paint, block: Block): void {
  const ground = new Mesh(new PlaneGeometry(220, 160), paint('#e2e8ee', 1));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // 廠前面的路
  block(scene, [220, 0.03, 2.6], [0, 0.015, 9.6], paint('#c9d1d9', 1), false);
  for (let x = -40; x <= 40; x += 2.6) block(scene, [1.2, 0.03, 0.09], [x, 0.03, 9.6], paint('#f4f6f8', 1), false);
  const crown = new IcosahedronGeometry(0.62, 1);
  const trunk = paint('#a39a8c');
  const leaf = paint('#a9bfae', 1);
  for (const [x, z, s] of TREES) {
    const tree = new Mesh(crown, leaf);
    tree.position.set(x, 1.15 * s, z);
    tree.scale.setScalar(s);
    tree.castShadow = true;
    scene.add(tree);
    block(scene, [0.12, 0.7 * s, 0.12], [x, 0.35 * s, z], trunk);
  }
}

const TREES = [
  [-17.4, 4.6, 1.1],
  [-17.9, 1.6, 1.4],
  [-17.3, -1.8, 1],
  [-5.6, -4.9, 1.2],
  [-5.6, 5.6, 0.9],
  [5.6, -4.4, 1.3],
  [5.6, 5.4, 1],
  [17.4, 4.9, 1.2],
  [17.8, 1.2, 1],
  [17.5, -2.4, 1.4],
] as const;

/** 三座廠外形不同，轉了角度也認得出來：沖壓廠鋸齒屋頂、組裝廠長天窗、電子廠平屋頂加空調。 */
function addBuilding(group: Group, id: PlantId, locked: boolean, paint: Paint, block: Block): void {
  const wall = paint(locked ? '#c3cbd3' : '#f5f7f9');
  const trim = paint(locked ? '#b7c0c9' : '#dfe5eb');
  const glass = paint(locked ? '#b0bac4' : '#8fb4d6', 0.35);
  const slab = new Mesh(new RoundedBoxGeometry(9.8, 0.3, 11.4, 2, 0.12), paint(locked ? '#ccd3da' : '#eef1f4', 0.95));
  slab.position.set(0, 0.15, 0.4);
  slab.receiveShadow = true;
  slab.castShadow = true;
  slab.userData.own = true;
  group.add(slab);

  const z = -2.7;
  const depth = 4.4;
  const height = id === 'P3' ? 3.1 : 2.6;
  block(group, [9, height, depth], [0, 0.3 + height / 2, z], wall);
  const front = z + depth / 2;
  if (!locked) {
    block(group, [8.4, 0.42, 0.06], [0, height - 0.15, front], glass, false);
    for (const dx of [-BAY, BAY]) block(group, [1.9, 1.35, 0.1], [dx, 0.98, front], paint('#8995a1'), false);
  }
  const top = 0.3 + height;
  if (id === 'P1') {
    const tooth = new Shape();
    tooth.moveTo(0, 0);
    tooth.lineTo(2.25, 0);
    tooth.lineTo(0, 1.1);
    tooth.closePath();
    const roof = new ExtrudeGeometry(tooth, { depth, bevelEnabled: false });
    for (let i = 0; i < 4; i++) {
      const mesh = new Mesh(roof, trim);
      mesh.position.set(-4.5 + i * 2.25, top, z - depth / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.own = true;
      group.add(mesh);
      block(group, [0.05, 0.82, depth - 0.5], [-4.52 + i * 2.25, top + 0.5, z], glass, false);
    }
  } else {
    block(group, [9.2, 0.22, depth + 0.2], [0, top + 0.05, z], trim);
    if (id === 'P2') for (const dx of [-3, 0, 3]) block(group, [1.5, 0.34, depth - 0.9], [dx, top + 0.3, z], glass);
    else {
      for (const [dx, dz] of [
        [-3.2, -0.9],
        [-1.5, -0.9],
        [-3.2, 0.8],
        [-1.5, 0.8],
      ])
        block(group, [1.1, 0.62, 1.1], [dx, top + 0.45, z + dz], paint(locked ? '#b7c0c9' : '#cdd6de'));
      block(group, [2.6, 1.3, 2.6], [2.4, top + 0.75, z], wall);
      block(group, [2.62, 0.36, 2.62], [2.4, top + 0.95, z], glass, false);
    }
  }
}
