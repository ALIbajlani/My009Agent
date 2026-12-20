// The Three.js scene: a transparent WebGL canvas, a camera framed on the character, and soft lights.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export class CompanionScene {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0x000000, 0); // fully transparent background
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    // Feet sit near the bottom edge of the window; the space above the head holds the bubble.
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    this.camera.position.set(0, 1.45, 5.6);
    this.camera.lookAt(0, 1.45, 0);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6f8a, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(2, 4, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfc6ff, 0.7);
    rim.position.set(-3, 2, -2);
    this.scene.add(rim);
    // Soft room reflections, so dark glossy models read as metal and glass instead of flat black.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.7;
    pmrem.dispose();

    this.character = null;
    this.box = new THREE.Box3();
    this.corner = new THREE.Vector3();
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setCharacter(character) {
    if (this.character) {
      this.scene.remove(this.character.root);
      this.character.dispose();
    }
    this.character = character;
    this.scene.add(character.root);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  // The character's rectangle on screen in CSS pixels, used to decide when clicks belong to it.
  characterRect() {
    if (!this.character) { return null; }
    this.box.setFromObject(this.character.root);
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
    for (let i = 0; i < 8; i++) {
      this.corner.set(
        i & 1 ? this.box.max.x : this.box.min.x,
        i & 2 ? this.box.max.y : this.box.min.y,
        i & 4 ? this.box.max.z : this.box.min.z
      ).project(this.camera);
      const x = (this.corner.x + 1) / 2 * this.width;
      const y = (1 - this.corner.y) / 2 * this.height;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return { left, top, right, bottom };
  }

  dispose() {
    if (this.character) { this.character.dispose(); }
    if (this.scene.environment) { this.scene.environment.dispose(); }
    this.renderer.dispose();
  }
}
