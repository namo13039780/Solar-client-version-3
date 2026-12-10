// Night sky for the Christmas map: a dark gradient dome, twinkling stars, the moon and waving
// aurora curtains. The whole thing follows the camera, so it always looks infinitely far away.
import * as THREE from 'three';
import { glowTexture } from './props.js';

const R = 240;   // dome radius (inside the camera's far plane)

export function makeNightSky() {
  const g = new THREE.Group();
  g.renderOrder = -10;

  // gradient dome: deep navy at the top, a softer blue glow at the horizon
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x040817) }, mid: { value: new THREE.Color(0x0b1638) }, low: { value: new THREE.Color(0x1f3570) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 top, mid, low; varying vec3 vP;
      void main(){ float h = normalize(vP).y;
        vec3 c = h > 0.25 ? mix(mid, top, smoothstep(0.25, 0.9, h)) : mix(low, mid, smoothstep(-0.05, 0.25, h));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  g.add(dome);

  // stars: random points on the upper half, each with its own twinkle
  const n = 1600, pos = new Float32Array(n * 3), ph = new Float32Array(n), sz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = Math.random(), v = Math.random() * 0.95 + 0.05, th = u * Math.PI * 2, y = Math.pow(v, 0.7);
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(th) * r * (R - 5), y * (R - 5), Math.sin(th) * r * (R - 5)], i * 3);
    ph[i] = Math.random() * 6.28; sz[i] = Math.random() < 0.08 ? 3.2 : 1.2 + Math.random() * 1.4;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  sg.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, px: { value: 1 } },
    vertexShader: `attribute float ph; attribute float sz; uniform float t, px; varying float a;
      void main(){ a = 0.55 + 0.45 * sin(t * (1.2 + ph * 0.3) + ph);
        gl_PointSize = sz * px * (0.7 + 0.3 * a);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying float a; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d);
        float k = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * k * a, k * a); }`,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.renderOrder = -9; stars.frustumCulled = false;
  g.add(stars);

  // the moon with a soft halo
  const moonTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(56, 56, 4, 64, 64, 60); gr.addColorStop(0, '#fffdf2'); gr.addColorStop(1, '#d9dfe8');
    x.fillStyle = gr; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill();
    x.fillStyle = 'rgba(150,160,180,0.35)';
    for (const [cx, cy, r] of [[44, 50, 12], [80, 74, 16], [70, 36, 7], [46, 88, 8], [92, 48, 6]]) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const moonDir = new THREE.Vector3(-0.55, 0.62, -0.56).normalize();
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false }));
  moon.scale.setScalar(22); moon.position.copy(moonDir).multiplyScalar(R - 12); moon.renderOrder = -8;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x9fb8ff, transparent: true, opacity: 0.55, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(80); halo.position.copy(moon.position).multiplyScalar(1.01); halo.renderOrder = -9;
  g.add(halo, moon);

  // aurora: tall curved curtains, green at the bottom fading to purple, folding and waving
  const auroraMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 } },
    vertexShader: `varying vec2 vUv; uniform float t;
      void main(){ vUv = uv; vec3 p = position;
        p.y += sin(uv.x * 18. + t * 0.5) * 4. * (1. - uv.y);
        p.x += sin(uv.x * 9. + t * 0.3) * 6.; p.z += cos(uv.x * 7. - t * 0.25) * 6.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec2 vUv; uniform float t;
      void main(){
        float x = vUv.x, y = vUv.y;
        float folds = 0.55 + 0.45 * sin(x * 90. + sin(x * 13. + t * 0.7) * 3. + t * 0.9);
        folds *= 0.6 + 0.4 * sin(x * 31. - t * 1.3);
        float band = smoothstep(0.0, 0.08, y) * pow(1. - y, 1.6);
        float bright = smoothstep(0.12, 0.0, abs(y - 0.06));
        float edges = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.88, x);
        vec3 green = vec3(0.15, 1.0, 0.55), purple = vec3(0.55, 0.25, 1.0), pink = vec3(1.0, 0.35, 0.7);
        vec3 c = mix(green, purple, smoothstep(0.15, 0.75, y));
        c = mix(c, pink, smoothstep(0.75, 1.0, y) * 0.6);
        float a = (band * folds * 0.75 + bright * 0.35) * edges * (0.75 + 0.25 * sin(t * 0.4 + x * 5.));
        gl_FragColor = vec4(c * a, a);
      }`,
  });
  const curtains = [[0.1, 1.5, 95, 150], [2.2, 1.2, 115, 175], [3.9, 1.6, 85, 160]];
  for (const [start, len, h, rad] of curtains) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 64, 1, true, start, len), auroraMat);
    c.position.y = 60 + h / 2; c.renderOrder = -7; c.frustumCulled = false;
    g.add(c);
  }

  g.userData.update = (time, camera, pixelRatio) => {
    g.position.copy(camera.position);
    starMat.uniforms.t.value = time; starMat.uniforms.px.value = pixelRatio;
    auroraMat.uniforms.t.value = time;
  };
  g.userData.moonDir = moonDir;
  return g;
}
