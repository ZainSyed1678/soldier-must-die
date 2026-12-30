// Jobbed is the picture itself: a sheet of paper as tall as a man that always has its face to you.
import * as THREE from 'three';

const TALL = 1.95;
let mat = null, geo = null;
export function warmJobbed() {
  if (mat) return;
  const map = new THREE.TextureLoader().load('/img/jobbed.jpeg'); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.035, roughness: 0.9 });
  geo = new THREE.PlaneGeometry(TALL * 479 / 640, TALL);
}

export class JobbedModel {
  constructor(i) { warmJobbed(); this.group = new THREE.Mesh(geo, mat); this.group.rotation.order = 'YXZ'; this.group.visible = false; this.time = i * 1.7; }
  update(dt, x, z, eye) {
    const T = this.time += dt, g = this.group;
    g.position.set(x, TALL / 2 + 0.06 + Math.sin(T * 5.1) * 0.035, z);
    g.rotation.set(Math.sin(T * 7.3) * 0.05, Math.atan2(eye.x - x, eye.z - z), Math.sin(T * 4.3) * 0.045);
  }
}
