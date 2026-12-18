import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
const uniforms={time:{value:0},mode:{value:0}};
const mat=new T.ShaderMaterial({uniforms,vertexShader:`varying vec3 p; varying vec3 n; varying float density; attribute float localDensity; void main(){p=position;n=normal;density=localDensity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float time;uniform int mode;varying vec3 p;varying vec3 n;varying float density;void main(){float roof=abs(n.y);float stripe=pow(1.-abs(sin(p.y*.32)),18.);float scan=exp(-abs(mod(p.x+p.z-time*350.+6000.,1800.)-900.)*.025);vec3 c=mix(vec3(.015,.09,.17),vec3(.03,.65,.85),roof*.5+stripe*.22);if(mode==1)c=vec3(.025,.45,.75)*(stripe+.12);if(mode==2)c*=.18;if(mode==3)c=mix(vec3(.03,.12,.55),vec3(1.,.12,.025),density);gl_FragColor=vec4(c+scan*vec3(.1,.6,.8),1.);}`});

const status = document.querySelector('#status');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const flyButton = document.querySelector('#fly');
const reloadButton = document.querySelector('#reload');
const clock = new T.Clock();
const center = [12.9716, 77.5946];
const project = ({lat, lon}) => [(lon - center[1]) * 108500, -(lat - center[0]) * 111320];
const cellAt = point => project(point).map(v => Math.floor(v / 200)).join(',');
const viewHeight = () => Math.max(1, window.innerHeight);
const viewWidth = () => Math.max(1, window.innerWidth);

function makeLines(ways, color, elevation) {
  const positions = [];
  for (const {geometry} of ways) {
    for (let i = 1; i < geometry.length; i++) {
      for (const point of [geometry[i - 1], geometry[i]]) {
        const [x, z] = project(point);
        positions.push(x, elevation, z);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  return new T.LineSegments(geo, new T.LineBasicMaterial({color, transparent: true, opacity: .8}));
}

function makeCity(data) {
  if (!Array.isArray(data.elements)) throw new Error('Invalid map snapshot');
  const ways = data.elements.filter(w => Array.isArray(w.geometry) && w.geometry.length > 1);
  const buildings = ways.filter(w => w.tags?.building && w.geometry.length > 3);
  const roadWays = ways.filter(w => w.tags?.highway);
  const railWays = ways.filter(w => w.tags?.railway);
  if (!buildings.length || !roadWays.length || !railWays.length) throw new Error('Incomplete map snapshot');

  const cells = new Map();
  for (const w of buildings) {
    const key = cellAt(w.geometry[0]);
    cells.set(key, (cells.get(key) || 0) + 1);
  }
  const group = new T.Group();
  let rendered = 0;
  for (let start = 0; start < buildings.length; start += 256) {
    const batch = [];
    for (const w of buildings.slice(start, start + 256)) {
      const points = w.geometry.slice(0, -1).map(project);
      const area = points.reduce((sum, [x,z], i) => {
        const [nx,nz] = points[(i + 1) % points.length];
        return sum + x * nz - z * nx;
      }, 0);
      if (Math.abs(area) < 1) continue;
      const shape = new T.Shape(points.map(([x,z]) => new T.Vector2(x, -z)));
      const height = Math.min(220, Math.max(3, parseFloat(w.tags.height) ||
        parseFloat(w.tags['building:levels']) * 3.2 || 6 + (w.id % 7) * 3));
      const geometry = new T.ExtrudeGeometry(shape, {depth: height, bevelEnabled: false});
      geometry.rotateX(-Math.PI / 2);
      const density = Math.min(1, cells.get(cellAt(w.geometry[0])) / 35);
      geometry.setAttribute('localDensity', new T.Float32BufferAttribute(
        new Float32Array(geometry.attributes.position.count).fill(density), 1));
      batch.push(geometry);
    }
    if (!batch.length) continue;
    const merged = mergeGeometries(batch);
    batch.forEach(g => g.dispose());
    if (merged) {
      group.add(new T.Mesh(merged, mat));
      rendered += batch.length;
    }
  }
  if (!rendered) throw new Error('No building meshes could be rendered');
  const roads = makeLines(roadWays, 0x167c99, 1);
  const metro = makeLines(railWays, 0x9b36ef, 5);
  group.add(roads, metro,
    makeLines(ways.filter(w => w.tags?.natural === 'water'), 0x217fff, 1),
    makeLines(ways.filter(w => w.tags?.leisure === 'park'), 0x18a56b, 1));
  return {group, roads, metro, rendered, roadCount: roadWays.length, railCount: railWays.length};
}

async function init() {
  const scene = new T.Scene();
  scene.background = new T.Color(0x030810);
  scene.fog = new T.FogExp2(0x030810, .00012);
  const camera = new T.PerspectiveCamera(48, viewWidth() / viewHeight(), 5, 30000);
  camera.position.set(1800, 1750, 2000);
  let renderer;
  try {
    renderer = new T.WebGLRenderer({antialias: true});
  } catch {
    status.textContent = 'WebGL 2 is unavailable. Enable hardware acceleration or try a browser with WebGL 2.';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(viewWidth(), viewHeight());
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D map of Bengaluru');
  document.body.prepend(renderer.domElement);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * .48;
  orbit.minDistance = 100;
  orbit.maxDistance = 11000;
  orbit.listenToKeyEvents(renderer.domElement);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new T.Vector2(viewWidth(), viewHeight()), .75, .5, .3));
  const grid = new T.GridHelper(14000, 140, 0x16576a, 0x102631);
  grid.position.y = -3;
  scene.add(grid);

  let city, flying = false, flyStart = 0, flyAngle = 0;
  const setMode = mode => {
    uniforms.mode.value = mode;
    document.body.dataset.mode = ['cyberpunk', 'hologram', 'metro', 'density'][mode];
    for (const button of modeButtons) {
      const selected = Number(button.dataset.mode) === mode;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    if (!city) return;
    city.roads.material.opacity = mode === 2 ? .15 : .8;
    city.metro.material.color.set(mode === 2 ? 0xff55ff : 0x9b36ef);
  };
  modeButtons.forEach(button => button.addEventListener('click', () => setMode(Number(button.dataset.mode))));
  function setFlying(enabled) {
    flying = enabled;
    orbit.enabled = !enabled;
    flyStart = clock.getElapsedTime();
    flyAngle = Math.atan2(camera.position.z, camera.position.x);
    flyButton.classList.toggle('active', flying);
    flyButton.setAttribute('aria-pressed', String(flying));
  }
  flyButton.addEventListener('click', () => setFlying(!flying));
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && flying) setFlying(false);
  });
  reloadButton.addEventListener('click', () => loadCity(true));

  async function loadCity(reload = false) {
    reloadButton.disabled = true;
    status.textContent = 'Loading OpenStreetMap geometry…';
    try {
      const response = await fetch(new URL('./bengaluru-osm.json', import.meta.url), {
        cache: reload ? 'reload' : 'default', signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`Map HTTP ${response.status}`);
      const next = makeCity(await response.json());
      if (city) {
        scene.remove(city.group);
        city.group.traverse(obj => {
          obj.geometry?.dispose();
          if (obj.material && obj.material !== mat) obj.material.dispose();
        });
      }
      city = next;
      scene.add(city.group);
      setMode(uniforms.mode.value);
      modeButtons.forEach(button => { button.disabled = false; });
      flyButton.disabled = false;
      status.textContent = `${city.rendered.toLocaleString()} buildings · ${city.roadCount.toLocaleString()} road ways · ${city.railCount.toLocaleString()} metro ways`;
    } catch (error) {
      console.error('City data could not load:', error);
      status.textContent = city ? 'Reload failed. Keeping the previous map.' : 'Map could not load. Use Reload map to retry.';
    } finally {
      reloadButton.disabled = false;
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = viewWidth() / viewHeight();
    camera.updateProjectionMatrix();
    renderer.setSize(viewWidth(), viewHeight());
    composer.setSize(viewWidth(), viewHeight());
  });
  renderer.domElement.addEventListener('webglcontextlost', () => {
    status.textContent = 'Graphics context lost. Reload the page to restart the renderer.';
  });
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    uniforms.time.value = t;
    if (flying) {
      const elapsed = t - flyStart;
      const angle = flyAngle + elapsed * .18;
      camera.position.set(Math.cos(angle) * 2700, 1450 + Math.sin(elapsed * .35) * 350, Math.sin(angle) * 2700);
      orbit.target.set(0, 0, 0);
    }
    orbit.update();
    composer.render();
  });
  await loadCity();
}

init().catch(error => {
  console.error('Renderer initialization failed:', error);
  status.textContent = 'Could not initialize the city renderer. Try reloading this page.';
});
