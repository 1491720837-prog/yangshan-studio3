const COLORS = {
  paper: 0xf4e8d2,
  floor: 0xe5dcc6,
  ink: 0x153a30,
  deep: 0x10382e,
  red: 0xc74729,
  gold: 0xefb34e,
  green: 0x55745e,
  pale: 0xfff6e5,
  muted: 0x9ca28d,
  glass: 0xbed0c2
};

const host = document.querySelector('#three-stage');
const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.floor);
scene.fog = new THREE.Fog(0xe5dcc6, 24, 42);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-label', '馆内互动概念场景，可拖动旋转');
host.prepend(renderer.domElement);

const camera = new THREE.OrthographicCamera(-12, 12, 8, -8, 0.1, 100);
let cameraYaw = -0.78;
let cameraPitch = 0.72;
let cameraDistance = 25;
const cameraTarget = new THREE.Vector3(0, 0, 0);
const desiredTarget = new THREE.Vector3(0, 0, 0);
let desiredZoom = 1;

function updateCamera() {
  cameraTarget.lerp(desiredTarget, 0.07);
  camera.zoom += (desiredZoom - camera.zoom) * 0.07;
  const horizontal = Math.cos(cameraPitch) * cameraDistance;
  camera.position.set(
    cameraTarget.x + Math.sin(cameraYaw) * horizontal,
    cameraTarget.y + Math.sin(cameraPitch) * cameraDistance,
    cameraTarget.z + Math.cos(cameraYaw) * horizontal
  );
  camera.lookAt(cameraTarget);
  camera.updateProjectionMatrix();
}

scene.add(new THREE.HemisphereLight(0xfff6df, 0x557064, 2.25));
const sun = new THREE.DirectionalLight(0xffefd0, 3.2);
sun.position.set(-8, 18, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -18;
sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18;
sun.shadow.camera.bottom = -18;
scene.add(sun);

const museum = new THREE.Group();
scene.add(museum);

function material(color, roughness = .78, metalness = .04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(w, h, d, color, x, y, z, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color, options.roughness, options.metalness));
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  return mesh;
}

const floor = box(24, .35, 16, COLORS.floor, 0, -.18, 0, { castShadow: false });
museum.add(floor);
const grid = new THREE.GridHelper(24, 24, 0x9fa58e, 0xc2c1a6);
grid.position.y = .012;
grid.material.opacity = .34;
grid.material.transparent = true;
museum.add(grid);

const wallMat = material(0xf3ead6);
function wall(w, d, x, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, .75, d), wallMat);
  mesh.position.set(x, .36, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  museum.add(mesh);
}
wall(24.4, .24, 0, -8.05);
wall(.24, 16.2, -12.05, 0);
wall(.24, 16.2, 12.05, 0);
wall(5.2, .24, -9.5, 8.05);
wall(5.2, .24, 9.5, 8.05);

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function textSprite(title, subtitle = '', tone = '#153a30', width = 2.7) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 260;
  const ctx = canvas.getContext('2d');
  roundedRect(ctx, 16, 16, 736, 228, 22);
  ctx.fillStyle = 'rgba(255,246,229,.96)';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = tone;
  ctx.stroke();
  ctx.fillStyle = tone;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 82px "Microsoft YaHei", sans-serif';
  ctx.fillText(title, 384, subtitle ? 102 : 130);
  if (subtitle) {
    ctx.font = '700 43px "Microsoft YaHei", sans-serif';
    ctx.fillText(subtitle, 384, 176);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(width, width * 260 / 768, 1);
  return sprite;
}

const stations = {};
function createStation(id, subtitle, x, z, w, d, color, interactive = false) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const platformMaterial = new THREE.MeshStandardMaterial({ color, roughness: .72, metalness: .02, emissive: 0x000000 });
  const platform = new THREE.Mesh(new THREE.BoxGeometry(w, .28, d), platformMaterial);
  platform.position.y = .15;
  platform.receiveShadow = true;
  platform.castShadow = true;
  group.add(platform);
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(platform.geometry),
    new THREE.LineBasicMaterial({ color: COLORS.ink })
  );
  edge.position.copy(platform.position);
  group.add(edge);
  const label = textSprite(`${id} 区`, subtitle, interactive ? '#153a30' : '#707763', interactive ? 3 : 2.5);
  label.position.set(0, 2.2, 0);
  group.add(label);
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(w, d) * .47, Math.max(w, d) * .53, 64),
    new THREE.MeshBasicMaterial({ color: COLORS.gold, side: THREE.DoubleSide, transparent: true, opacity: .9 })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = .04;
  marker.visible = false;
  group.add(marker);
  museum.add(group);
  stations[id] = { group, platform, marker, x, z, interactive };
  return group;
}

createStation('1', '人工电话交换机', -7.6, 1.6, 3.2, 5.5, 0xf8eed8, true);
createStation('2', '百年工业长廊', -1.2, -5.7, 11.5, 2.0, 0xf8eed8, false);
createStation('3', '工业装备', 7.7, -4.5, 3.2, 3.5, 0xf8eed8, false);
createStation('4', '洋山发箱', 7.8, 2.9, 3.2, 4.5, 0xe7bd79, true);
createStation('5', '上海光源', .2, -.1, 4.2, 3.5, 0xdde4c8, true);

function cabinet(x, z, w = 2.2, d = .7, rotation = 0) {
  const group = new THREE.Group();
  const base = box(w, .65, d, 0xebe0c7, 0, .34, 0);
  const topMat = new THREE.MeshStandardMaterial({ color: COLORS.glass, transparent: true, opacity: .38, roughness: .2, metalness: .08 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(w * .92, .58, d * .82), topMat);
  top.position.y = .96;
  top.castShadow = true;
  group.add(base, top);
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  museum.add(group);
}
cabinet(-2.7, -2.6, 4.6, .72);
cabinet(-2.3, 3.0, 4.0, .72);
cabinet(3.4, -2.35, 3.2, .72);
cabinet(3.9, 3.85, 3.6, .72);
cabinet(-4.6, 4.5, 2.9, .72);

function buildSwitchboard(parent) {
  const panel = box(1.7, 1.25, .22, COLORS.deep, 0, .92, -.3);
  parent.add(panel);
  const jackMat = material(COLORS.gold, .4, .22);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const jack = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .05, 16), jackMat);
      jack.rotation.x = Math.PI / 2;
      jack.position.set(-.55 + col * .28, 1.15 - row * .28, -.43);
      parent.add(jack);
    }
  }
}
buildSwitchboard(stations['1'].group);

function buildCrane(parent) {
  const red = material(COLORS.red, .66, .05);
  const postGeo = new THREE.BoxGeometry(.16, 1.7, .16);
  [-.7, .7].forEach(x => {
    const post = new THREE.Mesh(postGeo, red);
    post.position.set(x, 1.02, 0);
    parent.add(post);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, .18, .2), red);
  beam.position.set(0, 1.78, 0);
  parent.add(beam);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .75, 8), material(COLORS.ink));
  cable.position.set(.25, 1.34, 0);
  parent.add(cable);
  const hook = box(.45, .28, .32, COLORS.gold, .25, .9, 0);
  parent.add(hook);
}
buildCrane(stations['4'].group);

function buildSynchrotron(parent) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.78, .1, 12, 64), material(COLORS.gold, .38, .24));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = .75;
  parent.add(ring);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(.28, .45, .7, 24), material(COLORS.green));
  core.position.y = .48;
  parent.add(core);
  const beam = box(1.8, .08, .08, COLORS.red, .9, .76, 0, { roughness: .4, metalness: .18 });
  parent.add(beam);
}
buildSynchrotron(stations['5'].group);

function makeRoute(points, color) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, .23, z)), false, 'catmullrom', .22);
  const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(90));
  const routeMaterial = new THREE.LineDashedMaterial({ color, dashSize: .28, gapSize: .18, transparent: true, opacity: .08 });
  const line = new THREE.Line(geometry, routeMaterial);
  line.computeLineDistances();
  scene.add(line);
  return { curve, line, material: routeMaterial };
}

const routes = {
  pump: makeRoute([[7.8, 2.9], [5.7, 2.4], [3.1, .8], [.2, -.1]], COLORS.red),
  wire: makeRoute([[7.8, 2.9], [7.4, 5.6], [1.2, 5.65], [-4.8, 4.7], [-7.6, 1.6]], COLORS.gold),
  info: makeRoute([[-7.6, 1.6], [-4.7, .8], [-2.2, -.2], [.2, -.1]], COLORS.green),
  return: makeRoute([[.2, -.1], [2.8, -.5], [5.8, 1.2], [7.8, 2.9]], COLORS.green)
};

const loader = new THREE.TextureLoader();
function imageToken(path, width = 2.25, aspect = 2 / 3) {
  const texture = loader.load(path);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    alphaTest: .015,
    depthWrite: false
  }));
  sprite.scale.set(width, width * aspect, 1);
  scene.add(sprite);
  return sprite;
}

const pumpParcel = imageToken('./assets/digital-waybill.png', 2.25);

function visitor(path, label, width = 1.05, aspect = 1.5) {
  const group = new THREE.Group();
  const texture = loader.load(path);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    alphaTest: .015,
    depthWrite: false
  }));
  const height = width * aspect;
  sprite.scale.set(width, height, 1);
  sprite.position.y = height / 2;
  group.add(sprite);
  const tag = textSprite(label, '', '#153a30', 2.05);
  tag.scale.y *= .72;
  tag.position.y = height + .34;
  group.add(tag);
  scene.add(group);
  return { group, sprite, tag, width, height };
}

const playerA = visitor('./assets/player-a.png', '玩家 A', 2.0, 1.5);
const playerB = visitor('./assets/player-b.png', '玩家 B', 1.92, 1.5);
const ambient = [];
[
  [-4.5, -4.6, .82], [4.2, -4.7, .76], [-3.2, 2.2, .76], [3.2, 2.5, .82], [9.4, -1.3, .75], [-9.2, 5.2, .75]
].forEach(([x, z, s], index) => {
  const person = visitor('./assets/visitor-neutral.svg', '', s, 2);
  person.group.position.set(x, 0, z);
  person.tag.visible = false;
  ambient.push(person);
});

const POS = {
  entrance: [0, 6.7],
  exit: [0, 8.8],
  zone1: [-5.55, 1.6],
  zone4: [7.8, 5.55],
  zone5: [.2, 2.3],
  wander: [4.3, -3.4],
  side: [-2.5, 4.5],
  hidden: [0, 18]
};

function phone(player, status, kicker, title, body, data = {}, active = true) {
  return { player, status, kicker, title, body, data, active };
}

const soloSteps = [
  {
    kicker: '单人游玩 · 01', title: '在洋山展区接下数字运单',
    body: '玩家站在第4区展柜前确认任务，数字运单仍停留在发运站。',
    focus: '4', visitorA: POS.zone4, visitorB: null, pump: 'zone4', routes: [], active: ['4'],
    phones: [phone('当前游客', '准备发运', '4区 · 洋山', '水泵运单 YS-17', '确认随单信息后，把数字运单发往下一处展项。', { '当前位置': '4区展柜前', '下一站': '1区 · 交换机' })]
  },
  {
    kicker: '单人游玩 · 02', title: '数字运单先到第1区',
    body: '只有数字运单直线送达交换机展项，玩家仍停留在第4区展柜前。',
    focus: 'overview', visitorA: POS.zone4, visitorB: null, pump: 'zone1', routes: ['wire'], active: ['1', '4'],
    phones: [phone('当前游客', '等待跟进', '运单已到达', '下一站是第1区', '运单已经先到，玩家尚未移动。', { '玩家位置': '4区', '运单位置': '1区' })]
  },
  {
    kicker: '单人游玩 · 03', title: '玩家沿动线前往第1区',
    body: '数字运单保持在第1区不动，玩家沿展柜外侧的折线路径走到交换机展柜前。',
    focus: '1', visitorA: POS.zone1, visitorB: null, pump: 'zone1', routes: ['wire'], active: ['1'],
    phones: [phone('当前游客', '正在跟进', '1区 · 人工电话交换机', '接通到港电话', '玩家到达运单所在展项，完成电话接线。', { '玩家位置': '1区展柜前', '运单位置': '1区' })]
  },
  {
    kicker: '单人游玩 · 04', title: '数字运单先到第5区',
    body: '只有数字运单直线送达上海光源展项，玩家仍停留在第1区。',
    focus: 'overview', visitorA: POS.zone1, visitorB: null, pump: 'zone5', routes: ['wire', 'info'], active: ['1', '5'],
    phones: [phone('当前游客', '等待跟进', '运单继续传递', '下一站是第5区', '运单已经先到，玩家尚未离开第1区。', { '玩家位置': '1区', '运单位置': '5区' })]
  },
  {
    kicker: '单人游玩 · 05', title: '玩家沿动线前往第5区',
    body: '数字运单保持在第5区不动，玩家沿过道走到展柜前，完成签收并形成完整参观路线。',
    focus: 'overview', visitorA: POS.zone5, visitorB: null, pump: 'zone5', routes: ['wire', 'info'], active: ['1', '4', '5'],
    phones: [phone('当前游客', '任务完成', '机修班签收联', '13:20 · 赶上原定试装', '从发运、接线到签收都由同一名游客完成。', { '参观路径': '4 → 1 → 5', '完成触点': '3个' })]
  }
];

const multiSteps = [
  {
    kicker: '多人游玩 · 01', title: '两名游客位于不同展区',
    body: '玩家A负责发出数字运单，玩家B继续自己的参观，等待某个展区出现待领取任务。',
    focus: 'overview', visitorA: POS.zone4, visitorB: POS.wander, pump: 'zone4', wire: null, routes: [], active: ['4'],
    phones: [
      phone('玩家 A', '准备发出', '4区 · 洋山', '数字运单 YS-17', '确认运单内容和目的展项。', { '目的地': '5区', '状态': '待发运' }, true),
      phone('玩家 B', '自由参观', '展厅漫游', '附近暂无待收箱', '可以继续参观，任务抵达后手机会出现提示。', { '当前位置': '3区附近', '待领取': '0件' }, false)
    ]
  },
  {
    kicker: '多人游玩 · 02', title: '只有运单先到第5区',
    body: '数字运单直线抵达第5区展柜前的交接位置，玩家A和玩家B都保持原位。',
    focus: 'overview', visitorA: POS.zone4, visitorB: POS.wander, pump: 'zone5', wire: null, routes: ['pump'], active: ['4', '5'],
    phones: [
      phone('玩家 A', '传递中', '发运联', '运单正在前往第5区', 'A可以继续参观，签收结果会写回这张发运联。', { '运单号': 'YS-17', '状态': '传递中' }, true),
      phone('玩家 B', '新任务提示', '5区 · 待接运单', '一张数字运单即将抵达', 'B可以前往上海光源展项领取。', { '预计到达': '12:55', '发出地': '4区' }, true)
    ]
  },
  {
    kicker: '多人游玩 · 03', title: '玩家A离开，任务留在原地',
    body: '玩家A沿馆内动线从出口离场；玩家B和数字运单都保持不动，任务继续等待接力。',
    focus: 'overview', visitorA: POS.exit, visitorAExit: true, visitorB: POS.wander, pump: 'zone5', wire: null, routes: ['pump'], active: ['5'],
    phones: [
      phone('玩家 A', '已经离开', '发运联', '任务仍在第5区等待', 'A不必留在现场，系统会在接力完成后回传结果。', { '玩家状态': '已离场', '运单状态': '待接力' }, false),
      phone('玩家 B', '自由参观', '展厅漫游', '第5区有一张待接运单', 'B仍在原地，可以决定是否前往第5区接力。', { '当前位置': '3区附近', '运单位置': '5区' }, true)
    ]
  },
  {
    kicker: '多人游玩 · 04', title: '玩家B前往第5区接手任务',
    body: '数字运单保持在第5区不动，玩家B沿动线抵达展柜前；场景中不再出现玩家A。',
    focus: '5', visitorA: null, visitorB: POS.zone5, pump: 'zone5', wire: null, routes: ['pump'], active: ['5'],
    phones: [
      phone('玩家 A', '后台等待', '发运联', '等待另一端完成', 'A已经离开当前场景，自己的运单仍持续记录进度。', { '当前状态': '签收中', '最后更新': '刚刚' }, false),
      phone('玩家 B', '签收中', '最后两轮', '专人接力 · 提前到岗', 'B替收货班作出决定，预计13:20完成签收。', { '接货': '专人接力', '人员': '提前到岗' }, true)
    ]
  }
];

const modes = { solo: soloSteps, multi: multiSteps };
let currentMode = 'solo';
let currentStep = 0;
let autoplayTimer = null;

function toVector(position, y = 0) {
  if (!position) return null;
  return new THREE.Vector3(position[0], y, position[1]);
}

function parcelPosition(value, routeName) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    const point = routes[routeName].curve.getPoint(value);
    point.y = 1.18;
    return point;
  }
  if (value === 'zone4') return new THREE.Vector3(7.8, 1.28, 4.35);
  if (value === 'zone5') return new THREE.Vector3(.2, 1.28, 1.28);
  if (value === 'zone1') return new THREE.Vector3(-6.2, 1.28, 1.6);
  return null;
}

const tweens = [];
const motionTimers = new Set();

function clearScheduledMotion() {
  motionTimers.forEach(timer => window.clearTimeout(timer));
  motionTimers.clear();
}

function scheduleMotion(callback, delay) {
  const timer = window.setTimeout(() => {
    motionTimers.delete(timer);
    callback();
  }, delay);
  motionTimers.add(timer);
}

function cancelTweensFor(object) {
  for (let index = tweens.length - 1; index >= 0; index -= 1) {
    if (tweens[index].object === object) tweens.splice(index, 1);
  }
}

function tweenPosition(object, target, duration = 680) {
  if (!target) { object.visible = false; return; }
  cancelTweensFor(object);
  object.visible = true;
  const from = object.position.clone();
  tweens.push({ type: 'linear', object, from, target: target.clone(), start: performance.now(), duration });
}

function positionKey(vector) {
  const entries = Object.entries(POS);
  let closest = null;
  let distance = Infinity;
  entries.forEach(([key, point]) => {
    const current = Math.hypot(vector.x - point[0], vector.z - point[1]);
    if (current < distance) {
      closest = key;
      distance = current;
    }
  });
  return distance < 1.7 ? closest : null;
}

function walkwayPoints(from, target) {
  const startKey = positionKey(from);
  const endKey = positionKey(target);
  const key = `${startKey || 'other'}>${endKey || 'other'}`;
  const paths = {
    'entrance>zone4': [[0, 6.7], [4.9, 6.7], [4.9, 5.55], [7.8, 5.55]],
    'zone4>exit': [[7.8, 5.55], [4.9, 5.55], [4.9, 6.7], [0, 6.7], [0, 8.8]],
    'zone4>zone1': [[7.8, 5.55], [4.9, 5.55], [4.9, 6.25], [-5.55, 6.25], [-5.55, 1.6]],
    'zone1>zone5': [[-5.55, 1.6], [-4.55, 1.6], [-4.55, 2.3], [.2, 2.3]],
    'zone4>zone5': [[7.8, 5.55], [5.1, 5.55], [5.1, 2.3], [.2, 2.3]],
    'wander>side': [[4.3, -3.4], [4.3, 4.5], [-2.5, 4.5]],
    'side>zone5': [[-2.5, 4.5], [-2.5, 2.3], [.2, 2.3]],
    'zone5>side': [[.2, 2.3], [-2.5, 2.3], [-2.5, 4.5]]
  };
  const reverseKey = `${endKey || 'other'}>${startKey || 'other'}`;
  const selected = paths[key] || (paths[reverseKey] ? [...paths[reverseKey]].reverse() : null);
  if (selected) return selected.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const aisleZ = Math.max(from.z, target.z, 5.7);
  return [
    from.clone().setY(0),
    new THREE.Vector3(from.x, 0, aisleZ),
    new THREE.Vector3(target.x, 0, aisleZ),
    target.clone().setY(0)
  ];
}

function tweenAlongWalkway(object, points, duration = 1650, onComplete = null) {
  cancelTweensFor(object);
  const path = [object.position.clone().setY(0), ...points.slice(1)];
  const segmentLengths = [];
  let totalLength = 0;
  for (let index = 1; index < path.length; index += 1) {
    const length = path[index - 1].distanceTo(path[index]);
    segmentLengths.push(length);
    totalLength += length;
  }
  if (totalLength < .02) {
    object.position.copy(path.at(-1));
    return;
  }
  tweens.push({
    type: 'path', object, path, segmentLengths, totalLength,
    start: performance.now(), duration, onComplete
  });
}

function placeVisitor(person, position, visible = true, instant = false, delay = 0, hideAfter = false) {
  if (!visible || !position) {
    cancelTweensFor(person.group);
    person.group.visible = false;
    return;
  }
  const target = toVector(position, 0);
  if (person.group.visible && person.group.position.distanceTo(target) < .12) {
    cancelTweensFor(person.group);
    return;
  }
  if (instant) {
    cancelTweensFor(person.group);
    person.group.visible = true;
    person.group.position.copy(target);
    return;
  }
  scheduleMotion(() => {
    person.group.visible = true;
    const points = walkwayPoints(person.group.position, target);
    tweenAlongWalkway(person.group, points, 1650, hideAfter ? () => {
      person.group.visible = false;
    } : null);
  }, delay);
}

function setRoutes(names) {
  Object.entries(routes).forEach(([name, route]) => {
    route.material.opacity = names.includes(name) ? .94 : .07;
    route.material.color.setHex(names.includes(name) ?
      (name === 'wire' ? COLORS.gold : name === 'pump' ? COLORS.red : COLORS.green) : 0x9ca28d);
  });
}

function setStations(activeIds) {
  Object.entries(stations).forEach(([id, station]) => {
    const active = activeIds.includes(id);
    station.marker.visible = active;
    station.platform.material.emissive.setHex(active ? COLORS.gold : 0x000000);
    station.platform.material.emissiveIntensity = active ? .18 : 0;
  });
}

function focusStation(id) {
  if (id === 'overview') {
    desiredTarget.set(0, 0, 0);
    desiredZoom = 1;
    return;
  }
  const station = stations[id];
  desiredTarget.set(station.x * .45, 0, station.z * .45);
  desiredZoom = 1.1;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function renderPhones(phones) {
  const stack = document.querySelector('#phone-stack');
  stack.innerHTML = phones.map((item, index) => `
    <article class="phone-card ${index ? 'player-b' : 'player-a'} ${item.active ? '' : 'inactive'}">
      <div class="phone-top"><span class="phone-player"><i></i>${escapeHtml(item.player)}</span><span class="phone-status">${escapeHtml(item.status)}</span></div>
      <div class="phone-content">
        <small>${escapeHtml(item.kicker)}</small>
        <h2>${escapeHtml(item.title)}</h2>
        <p>${escapeHtml(item.body)}</p>
        <div class="phone-data">${Object.entries(item.data).map(([key, value]) => `<span>${escapeHtml(key)}<b>${escapeHtml(value)}</b></span>`).join('')}</div>
      </div>
    </article>`).join('');
}

function renderStepButtons() {
  const steps = modes[currentMode];
  const stepList = document.querySelector('#step-list');
  stepList.style.setProperty('--steps', steps.length);
  stepList.innerHTML = steps.map((step, index) => `
    <button type="button" class="step-button ${index === currentStep ? 'active' : ''}" data-step="${index}" aria-current="${index === currentStep ? 'step' : 'false'}">
      <span>${String(index + 1).padStart(2, '0')}</span>${escapeHtml(step.title.replace(/[，。].*$/u, ''))}
    </button>`).join('');
  document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => {
    stopAutoplay();
    currentStep = Number(button.dataset.step);
    applyStep();
  }));
}

function placeWaybill(target, instant = false) {
  if (!target) {
    cancelTweensFor(pumpParcel);
    pumpParcel.visible = false;
    return false;
  }
  const moved = !pumpParcel.visible || pumpParcel.position.distanceTo(target) > .15;
  if (instant) {
    cancelTweensFor(pumpParcel);
    pumpParcel.visible = true;
    pumpParcel.position.copy(target);
  } else if (moved) {
    tweenPosition(pumpParcel, target, 850);
  }
  return moved;
}

function applyStep(instant = false) {
  clearScheduledMotion();
  const steps = modes[currentMode];
  const step = steps[currentStep];
  document.querySelector('#scene-kicker').textContent = step.kicker;
  document.querySelector('#scene-title').textContent = step.title;
  document.querySelector('#scene-body').textContent = step.body;
  document.querySelector('#step-count').textContent = `${String(currentStep + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')}`;
  document.querySelector('#previous').disabled = currentStep === 0;
  document.querySelector('#next').disabled = currentStep === steps.length - 1;
  renderPhones(step.phones);
  renderStepButtons();

  setRoutes(step.routes);
  setStations(step.active);
  focusStation(step.focus);
  const waybillMoved = placeWaybill(parcelPosition(step.pump, 'pump'), instant);
  const visitorDelay = instant ? 0 : (waybillMoved ? 980 : 180);
  if (step.visitorAExit && !playerA.group.visible) playerA.group.position.copy(toVector(POS.zone4, 0));
  if (step.visitorBExit && !playerB.group.visible) playerB.group.position.copy(toVector(POS.wander, 0));
  placeVisitor(playerA, step.visitorA, Boolean(step.visitorA), instant, visitorDelay, Boolean(step.visitorAExit));
  placeVisitor(playerB, step.visitorB, Boolean(step.visitorB), instant, visitorDelay, Boolean(step.visitorBExit));
}

function setMode(mode) {
  if (!modes[mode]) return;
  stopAutoplay();
  currentMode = mode;
  currentStep = 0;
  document.querySelectorAll('[data-mode]').forEach(button => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelector('#legend-b').hidden = mode !== 'multi';
  document.querySelector('#mode-note-label').textContent = mode === 'solo' ? '单人玩法' : '多人玩法';
  document.querySelector('#mode-note-text').textContent = mode === 'solo'
    ? '一个人完成发箱、移动、接收和签收，剧情成为参观路线。'
    : '一人留下前序选择，另一人在目的展项接手，结果写回共享运单。';
  applyStep(true);
}

function stopAutoplay() {
  if (autoplayTimer) window.clearInterval(autoplayTimer);
  autoplayTimer = null;
  const button = document.querySelector('#autoplay');
  button.classList.remove('playing');
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = '<span>▶</span> 自动播放';
}

function startAutoplay() {
  stopAutoplay();
  const button = document.querySelector('#autoplay');
  button.classList.add('playing');
  button.setAttribute('aria-pressed', 'true');
  button.innerHTML = '<span>■</span> 停止播放';
  autoplayTimer = window.setInterval(() => {
    const length = modes[currentMode].length;
    currentStep = (currentStep + 1) % length;
    applyStep();
  }, 3200);
}

document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
document.querySelector('#previous').addEventListener('click', () => {
  stopAutoplay();
  currentStep = Math.max(0, currentStep - 1);
  applyStep();
});
document.querySelector('#next').addEventListener('click', () => {
  stopAutoplay();
  currentStep = Math.min(modes[currentMode].length - 1, currentStep + 1);
  applyStep();
});
document.querySelector('#autoplay').addEventListener('click', () => autoplayTimer ? stopAutoplay() : startAutoplay());

let dragging = false;
let pointerStart = { x: 0, y: 0, yaw: 0, pitch: 0 };
renderer.domElement.addEventListener('pointerdown', event => {
  dragging = true;
  pointerStart = { x: event.clientX, y: event.clientY, yaw: cameraYaw, pitch: cameraPitch };
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', event => {
  if (!dragging) return;
  cameraYaw = pointerStart.yaw - (event.clientX - pointerStart.x) * .006;
  cameraPitch = THREE.MathUtils.clamp(pointerStart.pitch + (event.clientY - pointerStart.y) * .004, .38, 1.05);
});
renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
renderer.domElement.addEventListener('wheel', event => {
  event.preventDefault();
  desiredZoom = THREE.MathUtils.clamp(desiredZoom - event.deltaY * .0008, .75, 1.45);
}, { passive: false });

function resize() {
  const width = host.clientWidth;
  const height = host.clientHeight;
  const aspect = width / Math.max(height, 1);
  const sceneHalfWidth = 13;
  const sceneHalfHeight = 8.8;
  const sceneAspect = sceneHalfWidth / sceneHalfHeight;
  if (aspect < sceneAspect) {
    camera.left = -sceneHalfWidth;
    camera.right = sceneHalfWidth;
    camera.top = sceneHalfWidth / aspect;
    camera.bottom = -sceneHalfWidth / aspect;
  } else {
    camera.left = -sceneHalfHeight * aspect;
    camera.right = sceneHalfHeight * aspect;
    camera.top = sceneHalfHeight;
    camera.bottom = -sceneHalfHeight;
  }
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
window.addEventListener('resize', resize);
resize();

function animate(now) {
  for (let i = tweens.length - 1; i >= 0; i -= 1) {
    const tween = tweens[i];
    const raw = Math.min(1, (now - tween.start) / tween.duration);
    const eased = 1 - Math.pow(1 - raw, 3);
    if (tween.type === 'path') {
      let remaining = eased * tween.totalLength;
      let segment = 0;
      while (segment < tween.segmentLengths.length - 1 && remaining > tween.segmentLengths[segment]) {
        remaining -= tween.segmentLengths[segment];
        segment += 1;
      }
      const length = Math.max(tween.segmentLengths[segment], .001);
      const amount = Math.min(1, remaining / length);
      tween.object.position.lerpVectors(tween.path[segment], tween.path[segment + 1], amount);
    } else {
      tween.object.position.lerpVectors(tween.from, tween.target, eased);
    }
    if (raw >= 1) {
      tweens.splice(i, 1);
      if (tween.onComplete) tween.onComplete();
    }
  }
  routes.pump.material.dashOffset -= .004;
  routes.wire.material.dashOffset -= .004;
  routes.info.material.dashOffset -= .004;
  routes.return.material.dashOffset += .004;
  updateCamera();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

setMode('solo');
requestAnimationFrame(animate);
window.setTimeout(() => document.querySelector('#loading').classList.add('done'), 480);

