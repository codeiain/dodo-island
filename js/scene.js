// Three.js renderer, camera, lights and a flat-shaded mesh helper.
import { THREE } from './util.js';

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3e8);
scene.fog = new THREE.Fog(0x8fd3e8, 70, 160);

export const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 400);

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.id = 'world';
document.body.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xcfeaff, 0x4d6b3a, 0.55));
const sun = new THREE.DirectionalLight(0xfff1d6, 0.6);
sun.position.set(18, 30, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32 });
scene.add(sun);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const mat = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
export function mesh(geo, color, cast = true) {
  const m = new THREE.Mesh(geo, mat(color));
  m.castShadow = cast; m.receiveShadow = true; return m;
}
