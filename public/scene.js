// Everything you see: the island, people, guns, loot and effects, all built in code.
import { HALF, SIZE, SEGS, CELL, PLACES, TALL, mulberry, noise } from '/shared/world.js';
import { GUN_IDS, OUTFITS, MODE } from '/shared/data.js';
import { NEAR } from '/shared/camera.js';
const { THREE } = window;
const V3 = THREE.Vector3, C = h => new THREE.Color(h), M4 = THREE.Matrix4;
const rnd = mulberry(7);

// Joins shapes into one coloured geometry: [geometry, colour, [x,y,z], [rx,ry,rz], [sx,sy,sz]]
function merge(parts) {
  const pos = [], nor = [], col = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [g0, c, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g.applyMatrix4(new M4().compose(new V3(...p), q.setFromEuler(e.set(...r)), new V3(...s))); g.computeVertexNormals();
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    const k = C(c); for (let i = 0; i < g.attributes.position.count; i++) col.push(k.r, k.g, k.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
// A limb from one point to another.
function limb(a, b, r, c) {
  const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), l = d.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()));
  const m = A.add(B).multiplyScalar(.5); return [new THREE.CapsuleGeometry(r, l, 3, 8), c, [m.x, m.y, m.z], [e.x, e.y, e.z]];
}

function texture(size, draw, rep) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.repeat.set(rep, rep); return t;
}
const speckle = (g, n, S, lo, hi, r = 2) => { for (let i = 0; i < n; i++) { const v = lo + rnd() * (hi - lo) | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * r, 1 + rnd() * r); } };
const TEX = {
  plaster: () => texture(256, (g, S) => { g.fillStyle = '#f1efea'; g.fillRect(0, 0, S, S); speckle(g, 1500, S, 190, 255, 5); g.strokeStyle = 'rgba(120,100,80,.14)'; for (let i = 0; i < 7; i++) { g.beginPath(); let x = rnd() * S, y = rnd() * S; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += (rnd() - .5) * 40, y += rnd() * 22); g.stroke(); } }),
  stone: () => texture(256, (g, S) => { g.fillStyle = '#c9c2b8'; g.fillRect(0, 0, S, S); for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) { const v = 214 + rnd() * 38 | 0; g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28); } speckle(g, 900, S, 170, 255, 3); }),
  wood: () => texture(256, (g, S) => { for (let i = 0; i < 6; i++) { const v = 215 + rnd() * 36 | 0; g.fillStyle = `rgb(${v},${v - 5},${v - 12})`; g.fillRect(0, i * 43, S, 41); g.fillStyle = '#7d6a58'; g.fillRect(0, i * 43 + 41, S, 2); for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(90,60,40,.16)'; g.fillRect(0, i * 43 + rnd() * 40, S, 1); } } }),
  hedge: () => texture(128, (g, S) => { g.fillStyle = '#cfd8c4'; g.fillRect(0, 0, S, S); for (let i = 0; i < 700; i++) { const v = 150 + rnd() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v * .85 | 0})`; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 5, 2.4, rnd() * 3, 0, 7); g.fill(); } }),
  cloth: () => texture(64, (g, S) => { g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.fillStyle = '#f3e3c4'; g.fillRect(0, 0, S / 2, S); }),
  ground: () => texture(256, (g, S) => { g.fillStyle = '#eee'; g.fillRect(0, 0, S, S); speckle(g, 5200, S, 175, 255, 3); }),
  glow: () => texture(64, (g, S) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,230,170,.75)'); r.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = r; g.fillRect(0, 0, S, S); }),
};

const GUN_PARTS = {
  chidiya: [[box(.045, .07, .26), 0x3d4650, [0, .05, -.12]], [box(.04, .15, .06), 0xd8892b, [0, -.04, -.01], [.25, 0, 0]], [cyl(.012, .012, .05), 0x20252b, [0, .055, -.27], [1.57, 0, 0]]],
  makkhi: [[box(.06, .09, .36), 0xf0b429, [0, .05, -.18]], [box(.045, .2, .06), 0x2a2f36, [0, -.09, -.2], [-.15, 0, 0]], [box(.045, .13, .055), 0x2a2f36, [0, -.05, .0], [.3, 0, 0]], [cyl(.016, .016, .14), 0x2a2f36, [0, .055, -.42], [1.57, 0, 0]], [box(.03, .03, .2), 0x2a2f36, [0, .06, .1]], [box(.05, .1, .03), 0x2a2f36, [0, .03, .21]]],
  toofan: [[box(.06, .1, .46), 0x2f6f78, [0, .05, -.2]], [box(.05, .06, .24), 0x8a5a34, [0, .04, -.52]], [cyl(.015, .015, .28), 0x23282e, [0, .06, -.74], [1.57, 0, 0]], [box(.045, .22, .075), 0x23282e, [0, -.1, -.27], [-.3, 0, 0]], [box(.045, .13, .055), 0x23282e, [0, -.05, .0], [.3, 0, 0]], [box(.05, .12, .26), 0x8a5a34, [0, .01, .18]], [box(.02, .05, .02), 0x23282e, [0, .13, -.6]], [box(.03, .04, .12), 0x23282e, [0, .12, -.15]]],
  dhamaka: [[box(.06, .09, .3), 0x4a3a30, [0, .05, -.12]], [cyl(.022, .022, .6), 0x2b2f35, [.024, .07, -.55], [1.57, 0, 0]], [cyl(.022, .022, .6), 0x2b2f35, [-.024, .07, -.55], [1.57, 0, 0]], [box(.07, .055, .2), 0xc0432b, [0, .025, -.5]], [box(.05, .12, .3), 0xc0432b, [0, 0, .16], [-.12, 0, 0]]],
  garud: [[box(.055, .09, .5), 0x4d5a3a, [0, .05, -.2]], [cyl(.016, .02, .7), 0x23282e, [0, .06, -.78], [1.57, 0, 0]], [cyl(.03, .03, .09), 0x23282e, [0, .06, -1.14], [1.57, 0, 0]], [cyl(.032, .032, .26, 12), 0x1c2024, [0, .15, -.18], [1.57, 0, 0]], [cyl(.042, .032, .06, 12), 0x1c2024, [0, .15, -.33], [1.57, 0, 0]], [box(.05, .13, .32), 0x4d5a3a, [0, 0, .2]], [box(.045, .13, .055), 0x23282e, [0, -.05, .02], [.3, 0, 0]], [box(.045, .1, .1), 0x23282e, [0, -.04, -.22]]],
};
const LOOT_PARTS = {
  light: [[box(.3, .16, .2), 0xd9b13b, [0, .08, 0]], [box(.31, .05, .21), 0x6b4f1a, [0, .1, 0]]], heavy: [[box(.34, .19, .22), 0x4b7a4a, [0, .095, 0]], [box(.35, .05, .23), 0x25412a, [0, .12, 0]]],
  shell: [[box(.28, .16, .2), 0xc23c2c, [0, .08, 0]], ...[0, 1, 2].map(i => [cyl(.03, .03, .12), 0xf3d089, [-.08 + i * .08, .2, 0]])],
  chai: [[cyl(.1, .07, .2, 12), 0xb5653a, [0, .1, 0]], [cyl(.088, .088, .02, 12), 0x8a5127, [0, .195, 0]], [new THREE.TorusGeometry(.098, .012, 6, 14), 0xd98d5c, [0, .2, 0], [1.57, 0, 0]]],
  thali: [[cyl(.27, .24, .04, 20), 0xcfd4da, [0, .03, 0]], [ball(.09), 0xf6f0e0, [0, .07, .05], [0, 0, 0], [1, .6, 1]], ...[[-.13, 0xd9861f], [0, 0x4f8a3a], [.13, 0xc23c2c]].map(([x, c]) => [cyl(.055, .045, .05, 10), c, [x, .07, -.12]])],
  vest: [[box(.42, .46, .14), 0x3e6b8c, [0, .24, 0], [-.25, 0, 0]], [box(.12, .12, .15), 0x223c50, [-.12, .5, -.06], [-.25, 0, 0]], [box(.12, .12, .15), 0x223c50, [.12, .5, -.06], [-.25, 0, 0]], [box(.3, .1, .05), 0xf2a11f, [0, .2, .08], [-.25, 0, 0]]],
  bomb: [[ball(.13, 1), 0xc23c2c, [0, .13, 0]], [cyl(.05, .05, .05), 0xf2c14e, [0, .26, 0]], [cyl(.01, .01, .12), 0xf6efdd, [.03, .33, 0], [0, 0, -.5]]],
};
const SKINS = [0x8d5a3a, 0xa86d45, 0x6f452c, 0xc08a5c];

export function createScene(canvas, world, low) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1.25 : 2)); renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, NEAR, 1100);
  const DAY = C(0xbfd9dd), WET = C(0x5d7480), fog = scene.fog = new THREE.Fog(DAY.clone(), 90, low ? 380 : 560);
  scene.add(new THREE.HemisphereLight(0xd6ecff, 0x9a8a62, 1.7));
  const sun = new THREE.DirectionalLight(0xffe2b0, 3.1), SUN = new V3(.55, .72, .42).normalize(); sun.castShadow = !low;
  sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 320 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05;
  scene.add(sun, sun.target);
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true }), leafy = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const cast = m => { m.castShadow = m.receiveShadow = true; return m; };
  const time = { value: 0 };

  // ---- sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: time, h: { value: fog.color }, s: { value: SUN }, wet: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float t,wet;uniform vec3 h,s;
      float r(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(r(i),r(i+vec2(1,0)),f.x),mix(r(i+vec2(0,1)),r(i+vec2(1,1)),f.x),f.y);}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(h,vec3(.07,.27,.47),pow(y,.55));
      float g=max(dot(v,s),0.);c+=vec3(1.,.7,.35)*(pow(g,900.)*6.+pow(g,14.)*.22)*(1.-wet);
      vec2 p=v.xz/(v.y+.14)*1.5+t*.012;float k=n(p)*.5+n(p*2.3)*.3+n(p*5.)*.2;
      c=mix(c,mix(vec3(1.,.96,.9),vec3(.3,.38,.44),wet),smoothstep(.5,.78,k+wet*.25)*smoothstep(.02,.22,v.y)*.75);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; scene.add(sky);

  // ---- ground
  {
    const W = SEGS + 1, pos = new Float32Array(W * W * 3), col = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2), idx = [], k = new THREE.Color();
    const sand = C(0xe3c793), wet = C(0xb59a6c), grass = C(0x86a548), lush = C(0x4f8238), dry = C(0xb9a458), rock = C(0x94836c), path = C(0xc49a68);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const n = j * W + i, x = i * CELL - HALF, z = j * CELL - HALF, h = world.grid[n];
      pos.set([x, h, z], n * 3); uv.set([x / 7, z / 7], n * 2);
      const e = world.height(x + 2, z) - world.height(x - 2, z), f = world.height(x, z + 2) - world.height(x, z - 2), slope = Math.hypot(e, f) / 4;
      const a = noise(x * .035, z * .035), b = noise(x * .15 + 30, z * .15);
      k.copy(grass).lerp(lush, Math.min(1, Math.max(0, a * 1.8 - .5))).lerp(dry, Math.max(0, b - .5) * 1.1);
      for (const p of PLACES) if (p.id !== 'bagan') k.lerp(path, Math.max(0, 1 - Math.hypot(p.x - x, p.z - z) / (p.r * 1.15)) ** .6 * (.55 + b * .4));
      for (const p of world.lone) k.lerp(path, Math.max(0, 1 - Math.hypot(p.x - x, p.z - z) / 14) * .8);
      k.lerp(rock, Math.min(1, Math.max(0, slope - .38) * 3)).lerp(sand, Math.min(1, Math.max(0, (2 + b * .9 - h) / .8))).lerp(wet, Math.min(1, Math.max(0, (.45 - h) / .7)));
      col.set([k.r, k.g, k.b], n * 3);
      if (i < SEGS && j < SEGS) idx.push(n, n + W, n + 1, n + 1, n + W, n + W + 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map: TEX.ground() })); m.receiveShadow = true; scene.add(m);
  }

  // ---- sea
  {
    const W = SEGS + 1, d = new Uint8Array(W * W); for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, (world.grid[i] + 8) / 12 * 255));
    const hm = new THREE.DataTexture(d, W, W, THREE.RedFormat); hm.minFilter = hm.magFilter = THREE.LinearFilter; hm.unpackAlignment = 1; hm.needsUpdate = true;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, uniforms: { t: time, hm: { value: hm }, fc: { value: fog.color }, ff: { value: 700 }, s: { value: SUN } },
      vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: `varying vec3 w;uniform float t,ff;uniform sampler2D hm;uniform vec3 fc,s;
        void main(){vec2 u=(w.xz+${HALF}.)/${SIZE}.;float h=(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)?texture2D(hm,u).r*12.-8.:-8.;float d=-h;
        float a=sin(w.x*.35+t*1.1)+sin(w.z*.42-t*.9)+sin((w.x+w.z)*.9+t*1.7)*.5+sin((w.x-w.z)*1.7-t*2.1)*.3;
        vec3 n=normalize(vec3(cos(w.x*.35+t*1.1)*.07+cos((w.x+w.z)*.9+t*1.7)*.06,1.,cos(w.z*.42-t*.9)*.07+cos((w.x-w.z)*1.7-t*2.1)*.05));
        vec3 v=normalize(cameraPosition-w);float f=pow(1.-max(dot(n,v),0.),4.);
        vec3 c=mix(vec3(.13,.55,.52),vec3(.012,.13,.22),smoothstep(0.,5.5,d));c=mix(c,fc,f*.6);
        c+=vec3(1.,.85,.6)*pow(max(dot(reflect(-v,n),s),0.),160.)*1.6;
        float foam=smoothstep(.55,.05,d+a*.09)+smoothstep(.1,.0,abs(d-1.15-a*.12))*.35;c=mix(c,vec3(.93,.97,.95),clamp(foam,0.,.85));
        float l=length(cameraPosition-w);c=mix(c,fc,smoothstep(120.,ff,l));
        gl_FragColor=vec4(c,mix(.7,.97,smoothstep(0.,3.,d)+f*.3));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` }));
    sea.renderOrder = 1; scene.add(sea);
  }

  // ---- buildings: every box, plus trim nobody can bump into, in chunks
  {
    const extra = [], add = (x0, y0, z0, x1, y1, z1, c, kind = 'wood') => extra.push({ x0: Math.min(x0, x1), y0, z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1, z1: Math.max(z0, z1), c, kind });
    const CREAM = 0xf3ead8, WASH = [0xd8432f, 0xf2a11f, 0x12808f, 0xd12f72, 0xf6efdd, 0x4e6ed1];
    const tallTrim = (h, b, hw, hd, dado, shut) => {
      const top = h.floors * TALL.H;
      for (const s of [-1, 1]) for (const t of [-1, 1]) b(s * hw - .16, 0, t * hd - .16, s * hw + .16, top - TALL.slab, t * hd + .16, CREAM, 'plaster'); // corner pillars
      b(-hw - .03, 0, -hd - .03, -.95, .7, -hd, dado, 'plaster'); b(.95, 0, -hd - .03, hw + .03, .7, -hd, dado, 'plaster'); b(-hw - .03, 0, hd, hw + .03, .7, hd + .03, dado, 'plaster');
      for (const s of [-1, 1]) b(s * hw, 0, -hd, s * (hw + .03), .7, hd, dado, 'plaster');
      for (let n = 0; n < h.floors; n++) {
        const Y = n * TALL.H, sill = Y + .9, lo = Y + 1, hi = Y + 2.4;
        for (const s of [-1, 1]) b(s * .85, Y, -hd - .06, s, Y + 2.45, -hd + .27, CREAM); b(-1, Y + 2.35, -hd - .06, 1, Y + 2.48, -hd + .27, CREAM);
        for (const c of [-3.2, 3.2]) { for (const s of [-1, 1]) b(c + s * .72, lo, -hd - .07, c + s * 1.35, hi, -hd - .01, shut); b(c - .8, sill, -hd - .14, c + .8, lo, -hd + .02, CREAM); }
        for (const c of [-3.4, 3.4]) { for (const s of [-1, 1]) b(c + s * .87, lo, hd + .01, c + s * 1.55, hi, hd + .07, shut); b(c - .95, sill, hd - .02, c + .95, lo, hd + .14, CREAM); }
        for (const c of [-2.3, 2.3]) { for (const s of [-1, 1]) b(-hw - .07, lo, c + s * .87, -hw - .01, hi, c + s * 1.4, shut); b(-hw - .14, sill, c - .95, -hw + .02, lo, c + .95, CREAM); }
        for (const c of [-3.65, 3.5]) b(hw - .02, sill, c - .7, hw + .14, lo, c + .7, CREAM);
        if (!n) continue;
        b(-2.45, Y + .95, -hd - 1.55, 2.45, Y + 1.02, -hd - 1.33, CREAM); // the balcony's top rail, with washing over it
        for (let i = 0; i < 3; i++) { const x = -1.9 + i * 1.35 + (h.x + n * 5 + i) % 3 * .12, w = .55 + (n + i) % 2 * .25; b(x, Y + .3 + (i + n) % 3 * .1, -hd - 1.57, x + w, Y + 1.04, -hd - 1.51, WASH[(h.x + n * 2 + i & 63) % 6], 'cloth'); }
      }
      b(-hw - .3, top + .95, -hd - .3, hw + .3, top + 1.02, -hd, CREAM, 'plaster'); b(-hw - .3, top + .95, hd, hw + .3, top + 1.02, hd + .3, CREAM, 'plaster'); for (const s of [-1, 1]) b(s * hw, top + .95, -hd, s * (hw + .3), top + 1.02, hd, CREAM, 'plaster');
    };
    for (const h of world.houses) {
      const p = (x, z) => h.rot === 0 ? [x, z] : h.rot === 1 ? [-z, x] : h.rot === 2 ? [-x, -z] : [z, -x], hw = h.w / 2, hd = h.d / 2, y = h.y;
      const b = (x0, y0, z0, x1, y1, z1, c, k) => { const [a, d] = p(x0, z0), [e, f] = p(x1, z1); add(h.x + a, y + y0, h.z + d, h.x + e, y + y1, h.z + f, c, k); };
      const dado = C(h.c).multiplyScalar(.5).getHex(), shut = [0x2f6f78, 0x8a3b2a, 0x3f7d4a, 0x40548a][(h.x * 7 + h.z * 3 & 0x7fffffff) % 4];
      if (h.floors) { tallTrim(h, b, hw, hd, dado, shut); continue; }
      b(-hw - .03, 0, -hd - .03, -.95, .7, -hd, dado, 'plaster'); b(.95, 0, -hd - .03, hw + .03, .7, -hd, dado, 'plaster'); b(-hw - .03, 0, hd, hw + .03, .7, hd + .03, dado, 'plaster'); b(-hw - .03, 0, -hd, -hw, .7, hd, dado, 'plaster');
      b(-1, 0, -hd - .06, -.85, 2.45, -hd + .27, 0xf3ead8); b(.85, 0, -hd - .06, 1, 2.45, -hd + .27, 0xf3ead8); b(-1, 2.35, -hd - .06, 1, 2.48, -hd + .27, 0xf3ead8);
      const win = (c) => { for (const s of [-1, 1]) b(c + s * .87, 1, -hd - .07, c + s * 1.62, 2.4, -hd - .01, shut); b(c - .95, .9, -hd - .14, c + .95, 1, -hd + .02, 0xf3ead8); };
      if (h.w >= 9) { win(-hw / 2 - .5); win(hw / 2 + .5); }
      for (const s of [-1, 1]) { b(s * .87, 1, hd + .01, s * 1.62, 2.4, hd + .07, shut); b(-hw - .07, 1, s * .87, -hw - .01, 2.4, s * 1.62, shut); }
      b(-hw - .27, 3.22, -hd - .27, hw + .27, 3.3, -hd - .2, dado, 'plaster');
    }
    const chunks = new Map(), S = 64;
    const F = [[[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]]], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1]]], [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]]], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]]]];
    for (const b of [...world.boxes, ...extra]) {
      const key = `${Math.floor(b.x0 / S)},${Math.floor(b.z0 / S)},${b.kind}`; let k = chunks.get(key); if (!k) chunks.set(key, k = { kind: b.kind, p: [], n: [], c: [], u: [], i: [] });
      const c = C(b.c), j = .93 + rnd() * .1, uvs = b.kind === 'cloth' ? .8 : b.kind === 'stone' ? .4 : .5;
      for (const [n, vs] of F) {
        const at = k.p.length / 3;
        for (const v of vs) {
          const x = v[0] ? b.x1 : b.x0, y = v[1] ? b.y1 : b.y0, z = v[2] ? b.z1 : b.z0, sh = j * (n[1] ? 1 : v[1] ? 1 : .8);
          k.p.push(x, y, z); k.n.push(...n); k.c.push(c.r * sh, c.g * sh, c.b * sh); k.u.push((n[0] ? z : x) * uvs, (n[1] ? z : y) * uvs);
        }
        k.i.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
      }
    }
    const mats = {}; for (const kind of ['plaster', 'stone', 'wood', 'hedge', 'cloth']) mats[kind] = new THREE.MeshLambertMaterial({ vertexColors: true, map: TEX[kind]() });
    for (const k of chunks.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(k.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(k.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(k.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(k.u, 2)); g.setIndex(k.i);
      scene.add(cast(new THREE.Mesh(g, mats[k.kind])));
    }
  }

  // ---- trees, rocks, grass
  const spin = [], chunks = [];
  {
    const put = (geo, all, mat, f, reach = 1e9, shade = 95) => { // reach: how far it is drawn, shade: how far it casts a shadow
      const cells = new Map(); for (const c of all) { const k = `${Math.floor(c.x / 64)},${Math.floor(c.z / 64)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c); }
      for (const list of cells.values()) {
        const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), k = new THREE.Color(); list.forEach((c, i) => { o.rotation.set(0, 0, 0); o.scale.setScalar(1); f(o, c, k.setRGB(1, 1, 1)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, k); });
        m.computeBoundingSphere(); scene.add(cast(m)); chunks.push({ m, x: m.boundingSphere.center.x, z: m.boundingSphere.center.z, r: m.boundingSphere.radius, reach, shade });
      }
    };
    const frond = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(1.2, .5, 3, 0); s.quadraticCurveTo(1.2, -.5, 0, 0); const g = new THREE.ShapeGeometry(s, 8).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, .55 * Math.sin(p.getX(i) * .9) - p.getX(i) ** 2 * .17 - Math.abs(p.getZ(i)) * .4); return g; })();
    const palm = merge([...Array.from({ length: 6 }, (_, i) => [cyl(.15 - i * .008, .18 - i * .008, 1.12, 7), i % 2 ? 0x9a7a55 : 0x8a6b48, [Math.sin(i * .32) * .5 * (i / 5), .55 + i * 1.05, 0], [0, 0, -.07 * (i / 2)]]), ...Array.from({ length: 9 }, (_, i) => [frond, i % 2 ? 0x5f9a3e : 0x4b8436, [.5, 6.3, 0], [0, i / 9 * 6.28, (i % 3 - 1) * .16]]), ...[0, 2, 4].map(a => [ball(.15), 0x7a5a2c, [.5 + Math.cos(a) * .22, 6.1, Math.sin(a) * .22]])]);
    const neem = merge([[cyl(.2, .4, 3, 7), 0x6d5038, [0, 1.3, 0]], [cyl(.1, .16, 1.6, 6), 0x6d5038, [.5, 3, 0], [0, 0, -.7]], [cyl(.1, .16, 1.6, 6), 0x6d5038, [-.45, 2.9, .2], [.2, 0, .7]], [ball(1.7), 0x5c913c, [0, 4.5, 0], [0, 0, 0], [1.15, .82, 1.15]], [ball(1.25), 0x4d8234, [1.35, 3.8, .4], [0, 1, 0], [1, .8, 1]], [ball(1.3), 0x6ba144, [-1.2, 3.9, -.3], [0, 2, 0], [1, .8, 1]], [ball(1.05), 0x7bb04e, [.2, 5.4, -.4], [0, 3, 0], [1, .8, 1]], [ball(1), 0x528a38, [-.2, 3.6, 1.2], [0, 1, 0], [1, .75, 1]]]);
    const T = k => world.cyls.filter(c => c.kind === k);
    const tree = (o, c, k) => { o.position.set(c.x, c.y0 + 1, c.z); o.rotation.y = c.a; o.scale.setScalar(c.s); const v = .85 + (c.a % 1) * .28; k.setRGB(v, v, v * .95); };
    put(palm, T('palm'), leafy, tree); put(neem, T('neem'), solid, tree);
    const rg = new THREE.DodecahedronGeometry(1, 1), rp = rg.attributes.position; for (let i = 0; i < rp.count; i++) { const f = .88 + noise(rp.getX(i) * 3 + 9, rp.getY(i) * 3 + rp.getZ(i) * 2) * .24; rp.setXYZ(i, rp.getX(i) * f, rp.getY(i) * f, rp.getZ(i) * f); }
    put(merge([[rg, 0x9a917f]]), T('rock'), solid, (o, c, k) => { o.position.set(c.x, c.y0 + 1, c.z); o.rotation.y = c.a; o.scale.set(c.s * 1.08, c.s * 1.05, c.s * 1.08); const v = .8 + (c.a % 1) * .35; k.setRGB(v, v, v); });
    const blade = merge([[new THREE.ConeGeometry(.05, .5, 3), 0x86ab4a, [0, .22, 0], [.1, 0, .1]], [new THREE.ConeGeometry(.05, .42, 3), 0x6f9a40, [.12, .18, .05], [0, 0, -.35]], [new THREE.ConeGeometry(.05, .4, 3), 0x9bb858, [-.1, .17, .08], [.3, 0, .35]]]), tufts = [];
    for (let t = 0; tufts.length < (low ? 1500 : 7000) && t < 60000; t++) { const x = (rnd() - .5) * 420, z = (rnd() - .5) * 420, h = world.height(x, z); if (h > 2.3 && noise(x * .035, z * .035) > .36 && !world.houses.some(q => Math.abs(q.x - x) < 7 && Math.abs(q.z - z) < 7) && !PLACES.some(p => p.id !== 'bagan' && Math.hypot(p.x - x, p.z - z) < p.r * .8)) tufts.push({ x, z, h }); }
    put(blade, tufts, solid, (o, c) => { o.position.set(c.x, c.h, c.z); o.rotation.y = rnd() * 6; o.scale.setScalar(.7 + rnd() * .9); }, 60, 0);
  }

  // ---- landmarks
  let beam;
  for (const d of world.decor) {
    const G = new THREE.Group(); G.position.set(d.x, d.y, d.z); scene.add(G); const add = (parts, m = solid) => { const q = cast(new THREE.Mesh(merge(parts), m)); G.add(q); return q; };
    if (d.t === 'tank') add([[cyl(.62, .62, 1.05, 14), d.r < .5 ? 0x24282d : 0xe8e4da, [0, .95, 0]], [cyl(.3, .3, .1, 12), 0x3b4046, [0, 1.52, 0]], [box(1.2, .42, 1.2), 0xa28a6c, [0, .21, 0]]]);
    if (d.t === 'banyan') { const parts = [[cyl(1, 1.6, 5, 10), 0x6b4e37, [0, 2.4, 0]]]; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; parts.push(limb([0, 4, 0], [Math.cos(a) * 3.6, 6.2, Math.sin(a) * 3.6], .3, 0x6b4e37), limb([Math.cos(a) * 3, 5.6, Math.sin(a) * 3], [Math.cos(a) * 3.2, 1.8 + i % 3 * .7, Math.sin(a) * 3.2], .05, 0x8a6a4a), [ball(2.6), [0x4b7c33, 0x5a8f3a, 0x3f6f2e][i % 3], [Math.cos(a) * 4, 7 + i % 2, Math.sin(a) * 4], [0, a, 0], [1, .7, 1]]); } parts.push([ball(3.6), 0x67a043, [0, 8.6, 0], [0, 0, 0], [1.1, .7, 1.1]]); add(parts); }
    if (d.t === 'wheel') {
      const R = 11, hub = 13.4, frame = []; for (const s of [-2.2, 2.2]) frame.push(limb([-4, 0, s], [0, hub, s * .5], .2, 0xe9e2d2), limb([4, 0, s], [0, hub, s * .5], .2, 0xe9e2d2)); add(frame);
      const w = new THREE.Group(); w.position.y = hub; const p = [[cyl(.5, .5, 2.8, 12), 0xf2a11f, [0, 0, 0], [1.57, 0, 0]]];
      for (const z of [-.8, .8]) { p.push([new THREE.TorusGeometry(R, .13, 6, 48), 0xd8432f, [0, 0, z]], [new THREE.TorusGeometry(R * .6, .08, 6, 40), 0xf2a11f, [0, 0, z]]); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; p.push(limb([0, 0, z], [Math.cos(a) * R, Math.sin(a) * R, z], .05, 0xf6efdd)); } }
      w.add(cast(new THREE.Mesh(merge(p), solid))); G.add(w); const cabs = [];
      for (let i = 0; i < 12; i++) { const c = [0x12808f, 0xf2a11f, 0xd12f72, 0x5b9a3c][i % 4], m = cast(new THREE.Mesh(merge([[box(1.3, .6, 1.3), c, [0, -1.3, 0]], [box(1.4, .1, 1.4), 0xf6efdd, [0, -.95, 0]], [new THREE.ConeGeometry(1.05, .5, 8), c, [0, .15, 0]], ...[[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]].map(([x, z]) => [cyl(.03, .03, 1.1), 0xf6efdd, [x, -.45, z]])]), solid)); G.add(m); cabs.push(m); }
      spin.push(t => { const a = t * .13; w.rotation.z = a; cabs.forEach((c, i) => { const b = a + i / 12 * 6.283; c.position.set(Math.cos(b) * R, hub + Math.sin(b) * R, 0); }); });
      const flags = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, x1 = Math.cos(a) * 21, z1 = Math.sin(a) * 21; for (let k = 1; k < 16; k++) { const u = k / 16, y = 9 * (1 - u) + 2.9 * u - Math.sin(u * 3.14) * 1.6; flags.push([new THREE.ConeGeometry(.2, .42, 3), [0xd8432f, 0xf2a11f, 0x12808f, 0xf6efdd, 0xd12f72][k % 5], [x1 * u, y, z1 * u], [3.14, a, 0], [1, 1, .15]]); if (k < 16) flags.push(limb([x1 * (u - 1 / 16), 9 * (1 - u + 1 / 16) + 2.9 * (u - 1 / 16) - Math.sin((u - 1 / 16) * 3.14) * 1.6 + .2, z1 * (u - 1 / 16)], [x1 * u, y + .2, z1 * u], .012, 0x57483a)); } } add(flags);
    }
    if (d.t === 'boat') { const s = new THREE.Shape(); s.moveTo(-3.6, 0); s.quadraticCurveTo(-2, 1.25, 1, 1.1); s.quadraticCurveTo(3, .8, 4.4, 0); s.quadraticCurveTo(3, -.8, 1, -1.1); s.quadraticCurveTo(-2, -1.25, -3.6, 0); const hull = new THREE.ExtrudeGeometry(s, { depth: .9, bevelEnabled: true, bevelSize: .15, bevelThickness: .15, bevelSegments: 1 }).rotateX(-Math.PI / 2); add([[hull, [0x2f6f9a, 0xc0432b, 0x3f7d4a][Math.abs(d.x) % 3], [0, -.4, 0]], [cyl(.07, .09, 5.5), 0x8a5a34, [.4, 3, 0]], [new THREE.ConeGeometry(1.7, 3.8, 3), 0xf0dfb8, [-.5, 3.4, 0], [0, .52, 0], [1, 1, .06]], [box(1.4, .1, 2), 0xb98a55, [-1.8, .66, 0]]]); G.rotation.y = d.r; spin.push(t => { G.position.y = Math.sin(t * .9 + d.x) * .1; G.rotation.z = Math.sin(t * .7 + d.z) * .04; }); }
    if (d.t === 'light') { const p = []; for (let i = 0; i < 6; i++) p.push([cyl(2.9 - (i + 1) * .24, 2.9 - i * .24, 3.4, 20), i % 2 ? 0xc0432b : 0xf6efdd, [0, 1.7 + i * 3.4, 0]]); p.push([cyl(2.3, 2.1, .4, 20), 0x3b4046, [0, 20.6, 0]], [new THREE.TorusGeometry(2.2, .05, 5, 24), 0x3b4046, [0, 21.7, 0], [1.57, 0, 0]], [new THREE.ConeGeometry(1.7, 1.6, 16), 0xc0432b, [0, 24, 0]]); for (let i = 0; i < 8; i++) p.push([cyl(.04, .04, 1.1), 0x3b4046, [Math.cos(i * .785) * 2.2, 21.2, Math.sin(i * .785) * 2.2]]); add(p); const lamp = new THREE.Mesh(cyl(1.1, 1.1, 2.3, 14), new THREE.MeshBasicMaterial({ color: 0xffe9b0 })); lamp.position.y = 22; G.add(lamp); beam = new THREE.Mesh(new THREE.CylinderGeometry(.4, 7, 90, 16, 1, true).translate(0, -45, 0).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); beam.position.y = 22; G.add(beam); spin.push(t => beam.rotation.y = t * .5); }
    if (d.t === 'flag') { add([[cyl(.08, .1, 12), 0xe9e2d2, [0, 6.5, 0]], [ball(.2), 0xf2a11f, [0, 12.6, 0]]]); const f = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.9, 14, 1).translate(1.6, 0, 0), new THREE.MeshLambertMaterial({ color: 0xf2a11f, side: THREE.DoubleSide })); f.position.y = 11.3; f.castShadow = true; G.add(f); const p = f.geometry.attributes.position; spin.push(t => { for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.2 - t * 5) * .13 * p.getX(i)); p.needsUpdate = true; }); }
  }

  // ---- the plane everyone arrives in; its nose points along -z, and the riders sit just under the cabin floor
  const plane = new THREE.Group(); {
    const DARK = 0x22323c, CREAM = 0xf6efdd, GOLD = 0xf2a11f, RED = 0xc0432b, TEAL = 0x12808f, model = new THREE.Group(); model.position.y = 3.6;
    const cabin = new THREE.LatheGeometry([[0, -8.6], [.35, -8.5], [.7, -6.8], [1.2, -4.4], [1.5, -2], [1.55, 0], [1.55, 3.4], [1.4, 4.7], [1, 5.9], [.5, 6.7], [0, 6.9]].map(([x, y]) => new THREE.Vector2(x, y)), 20).rotateX(-Math.PI / 2).toNonIndexed(), p = cabin.attributes.position, col = [];
    for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, k = C(z < -4.7 && z > -5.9 && y > .3 ? DARK : z < -5.9 ? RED : y < -.55 ? TEAL : y < -.1 ? GOLD : CREAM); for (let j = 0; j < 3; j++) col.push(k.r, k.g, k.b); }
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 1.5) p.setY(i, p.getY(i) + (p.getZ(i) - 1.5) ** 2 * .022); // the tail sweeps up
    cabin.computeVertexNormals(); cabin.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const slab = (pts, h) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(q => new THREE.Vector2(...q))), { depth: h, bevelEnabled: false }).translate(0, 0, -h / 2), flat = [Math.PI / 2, 0, 0];
    const parts = [[slab([[-7.6, -1.75], [7.6, -1.75], [7.6, .15], [0, .85], [-7.6, .15]], .26), GOLD, [0, 1.6, 0], flat], [slab([[-3.4, 6.6], [0, 6], [3.4, 6.6], [3.4, 7.7], [-3.4, 7.7]], .16), GOLD, [0, 1.25, 0], flat], [slab([[-4.9, 1], [-7.6, 1.3], [-8.5, 4.1], [-7.3, 4.1]], .2), RED, [0, 0, 0], [0, Math.PI / 2, 0]], [slab([[-7.45, 2.6], [-8.05, 2.7], [-8.5, 4.1], [-7.3, 4.1]], .24), CREAM, [0, 0, 0], [0, Math.PI / 2, 0]]];
    for (const s of [-1, 1]) {
      parts.push([slab([[7.6 * s, -1.75], [9.9 * s, -1.4], [9.9 * s, -.25], [7.6 * s, .15]], .26), RED, [0, 1.6, 0], flat], limb([1.2 * s, -.7, -.7], [4.9 * s, 1.5, -.7], .07, CREAM), [box(.1, 1.75, 1.15), DARK, [1.52 * s, .05, 1.5]]);
      for (let i = 0; i < 4; i++) parts.push([box(.1, .5, .5), DARK, [1.5 * s, .42, -3.2 + i * 1.05]]);
      parts.push([cyl(.55, .42, 2.6, 12), RED, [3.7 * s, 1.45, -1.6], [-Math.PI / 2, 0, 0]], [new THREE.ConeGeometry(.28, .5, 10), CREAM, [3.7 * s, 1.45, -3.2], [-Math.PI / 2, 0, 0]]);
      parts.push(limb([.9 * s, -1.1, -1.2], [1.6 * s, -1.95, -1.2], .08, DARK), [cyl(.42, .42, .28, 12), DARK, [1.7 * s, -2, -1.2], [0, 0, Math.PI / 2]]);
      const prop = new THREE.Group(), disc = new THREE.Mesh(new THREE.CircleGeometry(1.75, 28), new THREE.MeshBasicMaterial({ color: CREAM, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide })); prop.position.set(3.7 * s, 1.45, -3.08);
      prop.add(disc, new THREE.Mesh(merge([0, 1, 2].map(i => [box(.2, 1.7, .05).translate(0, .85, 0), DARK, [0, 0, 0], [0, .3, i * 2.0944]])), solid)); model.add(prop); spin.push(t => { prop.rotation.z = t * 34 * s; });
    }
    model.add(new THREE.Mesh(cabin, solid), new THREE.Mesh(merge(parts), solid)); spin.push(t => { model.rotation.z = Math.sin(t * .8) * .035; model.position.y = 3.6 + Math.sin(t * 1.1) * .15; });
    plane.add(model); plane.visible = false; scene.add(plane);
  }

  // ---- the monsoon wall and the rain inside it
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 170, 96, 1, true).translate(0, 75, 0), new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: time, r: { value: 1 } }, vertexShader: 'varying vec2 u;varying float y;void main(){u=uv;y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;varying float y;uniform float t,r;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){float x=u.x*max(r,4.)*6.283;float s=n(vec2(x*2.2,y*.09+t*5.));float c=n(vec2(x*.07,y*.05+t*.12))*.6+n(vec2(x*.2,y*.11-t*.2))*.4;float a=(.3+c*.42+smoothstep(.62,.95,s)*.35)*smoothstep(160.,50.,y);
      vec3 k=mix(vec3(.10,.19,.27),vec3(.55,.70,.76),smoothstep(.6,1.,s)*.7+c*.2);k+=vec3(.5,.6,.8)*step(.997,h(vec2(floor(t*7.),floor(u.x*14.))))*.5;gl_FragColor=vec4(k,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); wall.renderOrder = 3; wall.frustumCulled = false; wall.visible = false; scene.add(wall);
  const N = low ? 350 : 1100, rp = new Float32Array(N * 6); for (let i = 0; i < N; i++) { const x = rnd() * 30, y = rnd() * 16, z = rnd() * 30; rp.set([x, y, z, x + .05, y + .75, z], i * 6); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); const cols = new Float32Array(N * 2).map((_, i) => i % 2); rg.setAttribute('e', new THREE.BufferAttribute(cols, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: time, o: { value: new V3() }, k: { value: 0 } }, vertexShader: 'attribute float e;uniform float t;uniform vec3 o;varying float a;void main(){vec3 p=position;p.y-=e*.75;p.x-=e*.05;vec3 q=vec3(30.,16.,30.);p=mod(p-vec3(t*1.5,t*24.,0.)-o,q)-q*.5;p.y+=e*.75;p.x+=e*.05;a=e;gl_Position=projectionMatrix*viewMatrix*vec4(p+o,1.);}', fragmentShader: 'uniform float k;varying float a;void main(){gl_FragColor=vec4(.8,.9,.95,k*(.12+a*.35));}' })); rain.frustumCulled = false; rain.visible = false; scene.add(rain);

  // ---- people
  const cache = new Map(), cached = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const gunGeo = id => cached('g' + id, () => merge(GUN_PARTS[id]));
  const headgear = (o) => o.head === 'pagri' ? [[new THREE.TorusGeometry(.125, .065, 8, 14), o.trim, [0, 1.72, 0], [1.45, 0, 0]], [ball(.13), o.trim, [0, 1.75, .01], [0, 0, 0], [1, .75, 1]], [box(.05, .2, .02), o.trim, [.06, 1.6, .17], [.2, 0, .1]]]
    : o.head === 'cap' ? [[new THREE.SphereGeometry(.158, 12, 6, 0, 6.3, 0, 1.5), o.trim, [0, 1.65, 0]], [box(.17, .02, .14), o.trim, [0, 1.67, -.19], [-.1, 0, 0]]]
      : o.head === 'bun' ? [[ball(.155), 0x1d1512, [0, 1.665, .025], [0, 0, 0], [1.02, 1, 1]], [ball(.075), 0x1d1512, [0, 1.74, .15]], [new THREE.TorusGeometry(.06, .015, 5, 10), o.trim, [0, 1.72, .11], [.6, 0, 0]]]
        : [[ball(.158), 0x1d1512, [0, 1.67, .025], [0, 0, 0], [1.03, .98, 1.02]], [box(.2, .05, .06), 0x1d1512, [0, 1.75, -.1], [.3, 0, 0]]];
  // A round parachute: GORES panels in two colours, each bulging between its seams, with cords from the seams to the hands.
  const GORES = 12, cordM = new THREE.LineBasicMaterial({ color: 0xf6efdd }), rim = (a, th, bulge) => { const r = 2.5 * Math.sin(th) * (1 + bulge * .05); return [Math.cos(a) * r, 4.5 + 2.1 * Math.cos(th) + bulge * .16 * Math.max(0, th - .9) * 2, Math.sin(a) * r]; };
  function canopy(c1, c2) {
    const pos = [], col = [], TH = [.13, .45, .8, 1.15, 1.45];
    for (let i = 0; i < GORES * 2; i++) for (let j = 0; j < 4; j++) { const a = i / GORES * Math.PI, b = (i + 1) / GORES * Math.PI, u = i % 2, v = 1 - u, A = rim(a, TH[j], u), B = rim(b, TH[j], v), D = rim(a, TH[j + 1], u), E = rim(b, TH[j + 1], v), k = C((i >> 1) % 2 ? c2 : c1); pos.push(...A, ...B, ...D, ...B, ...E, ...D); for (let n = 0; n < 6; n++) col.push(k.r, k.g, k.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }
  const cords = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: GORES }, (_, i) => { const e = rim(i / GORES * 2 * Math.PI, 1.45, 0); return [...e, e[0] < 0 ? -.27 : .27, 1.93, 0]; }).flat(), 3));
  function makePerson(id, outfit) {
    const o = OUTFITS[outfit % OUTFITS.length], skin = SKINS[id % 4], key = `${outfit}-${id % 4}-`;
    const M = k => cast(new THREE.Mesh(cached(key + k, PARTS[k]), solid));
    const PARTS = {
      body: () => merge([[new THREE.CapsuleGeometry(.19, .3, 4, 12), o.shirt, [0, 1.2, 0], [0, 0, 0], [1.12, 1, .78]], [cyl(.2, .19, .14, 12), o.pants, [0, .95, 0], [0, 0, 0], [1.05, 1, .8]], [cyl(.207, .207, .05, 12), o.trim, [0, 1.02, 0], [0, 0, 0], [1.06, 1, .82]], [cyl(.06, .07, .12), skin, [0, 1.47, 0]], [ball(.145, 2), skin, [0, 1.625, -.01], [0, 0, 0], [.95, 1.1, 1]], [ball(.022), 0x15100d, [-.052, 1.645, -.142]], [ball(.022), 0x15100d, [.052, 1.645, -.142]], [box(.03, .045, .03), skin, [0, 1.615, -.155]], [box(.27, .34, .13), 0x6b5237, [0, 1.23, .2]], [box(.2, .14, .06), o.trim, [0, 1.17, .28]], [box(.04, .4, .02), 0x57432c, [-.12, 1.25, -.15]], [box(.04, .4, .02), 0x57432c, [.12, 1.25, -.15]], ...headgear(o)]),
      hold: () => merge([limb([.24, -.02, 0], [.27, -.2, -.14], .058, o.shirt), limb([.27, -.2, -.14], [.13, -.15, -.33], .044, skin), limb([-.24, -.02, 0], [-.2, -.2, -.24], .058, o.shirt), limb([-.2, -.2, -.24], [.07, -.12, -.55], .044, skin)]),
      arm: () => merge([limb([0, 0, 0], [0, -.24, 0], .058, o.shirt), limb([0, -.26, 0], [0, -.48, -.05], .043, skin)]),
      thigh: () => merge([limb([0, -.02, 0], [0, -.38, 0], .083, o.pants)]), shin: () => merge([limb([0, 0, 0], [0, -.34, 0], .064, o.pants), [box(.11, .09, .25), 0x2a211b, [0, -.42, -.045]]]),
    };
    const root = new THREE.Group(), up = new THREE.Group(), arms = new THREE.Group(); root.add(up); up.add(M('body'), arms); arms.position.y = 1.4;
    const hold = M('hold'), gun = cast(new THREE.Mesh(gunGeo('chidiya'), solid)); gun.position.set(.12, -.1, -.34); arms.add(hold, gun);
    const free = [-1, 1].map(s => { const a = M('arm'); a.position.set(s * .245, 0, 0); arms.add(a); return a; });
    const legs = [-1, 1].map(s => { const g = new THREE.Group(), k = new THREE.Group(); g.position.set(s * .1, .92, 0); k.position.y = -.42; k.add(M('shin')); g.add(M('thigh'), k); root.add(g); return { g, k }; });
    const chute = new THREE.Group(); chute.visible = false; root.add(chute); chute.add(new THREE.Mesh(cached('p' + outfit, () => canopy(o.shirt, o.trim)), leafy), new THREE.LineSegments(cached('cords', cords), cordM));
    scene.add(root);
    let phase = 0, crouch = 0, gid = '', punch = 0, lean = 0, open = 0;
    return {
      root, get phase() { return phase; }, punch() { punch = 1; }, muzzle: out => gun.localToWorld(out.set(0, .06, gid === 'garud' ? -1.2 : gid === 'chidiya' ? -.3 : -.85)),
      dispose() { scene.remove(root); },
      pose(dt, e) { // e: x y z yaw pitch crouch mode gun(id or '') speed fwd ground aim healing reload
        root.position.set(e.x, e.y, e.z); root.rotation.y = e.yaw; crouch += ((e.crouch ? 1 : 0) - crouch) * (1 - Math.exp(-14 * dt)); punch = Math.max(0, punch - dt * 4);
        const air = e.mode === MODE.FALL || e.mode === MODE.CHUTE, drop = crouch * .5; phase += dt * e.speed * (e.crouch ? 2.9 : 2.05) * (e.fwd < -.2 ? -1 : 1);
        const run = Math.min(1, e.speed / 5), sw = Math.sin(phase) * (.25 + run * .55) * Math.min(1, e.speed); lean += ((e.mode === MODE.FALL ? 1.25 : run * .14) - lean) * (1 - Math.exp(-6 * dt));
        root.rotation.x = 0; const tip = Math.max(0, lean - .14); // free fall tips the body over at the hips, where the legs are
        up.rotation.x = -lean - crouch * .22; up.position.set(0, -drop + Math.abs(Math.cos(phase)) * .045 * run + .92 * (1 - Math.cos(tip)), crouch * .1 + .92 * Math.sin(tip));
        legs.forEach((l, i) => { const s = i ? sw : -sw; l.g.position.y = .92 - drop; if (air) { l.g.rotation.x = e.mode === MODE.CHUTE ? .5 + i * .25 : -1.3; l.k.rotation.x = -.7; } else if (!e.ground) { l.g.rotation.x = .7 - i * .5; l.k.rotation.x = -1; } else { l.g.rotation.x = s + crouch * 1.05; l.k.rotation.x = -Math.max(0, -Math.cos(phase + (i ? 0 : Math.PI))) * run * 1.05 - crouch * 1.8 - (.05); } });
        const g = air || e.healing ? '' : e.gun; if (g !== gid) { gid = g; if (g) gun.geometry = gunGeo(g); } gun.visible = hold.visible = !!g; free.forEach((a, i) => { a.visible = !g; const s = i ? 1 : -1; if (e.mode === MODE.CHUTE) a.rotation.set(2.95, 0, s * .12); else if (e.mode === MODE.FALL) a.rotation.set(.3, 0, s * 1.2); else if (e.healing) a.rotation.set(1.9 + Math.sin(performance.now() / 160) * .12, 0, -s * .35); else a.rotation.set((i ? -sw : sw) * 1.1 + punch * (i ? 1.7 : .4), 0, s * .09); });
        arms.rotation.x = g ? e.pitch * .9 + lean + crouch * .22 - (e.reload ? .5 + Math.sin(performance.now() / 110) * .08 : 0) - (run > .85 && !e.aim ? .28 : 0) : 0; arms.position.z = punch * -.08;
        chute.visible = e.mode === MODE.CHUTE; open = chute.visible ? Math.min(1, open + dt * 2) : 0; if (chute.visible) { const w = 1 - .8 * (1 - open) ** 3; chute.scale.set(w, 1, w); chute.rotation.z = Math.sin(performance.now() / 700 + id) * .06; }
      },
    };
  }

  // ---- loot on the ground
  const loot = new Map(), ringG = new THREE.RingGeometry(.3, .4, 24).rotateX(-Math.PI / 2), ringM = {}, RING = { gun: 0xffc14d, vest: 0x59b7ff, heal: 0x7dff9a, ammo: 0xffffff, bomb: 0xff6a55 };
  for (const k in RING) ringM[k] = new THREE.MeshBasicMaterial({ color: RING[k], transparent: true, opacity: .75, depthWrite: false });
  function addLoot([id, k, id2, n, x, y, z]) {
    removeLoot(id); const g = new THREE.Group(); g.position.set(x, y + .02, z); const m = new THREE.Mesh(k === 'gun' ? gunGeo(id2) : cached('l' + (id2 || k), () => merge(LOOT_PARTS[id2 || k])), solid); m.castShadow = true;
    if (k === 'gun') { m.rotation.set(0, id * 2.4, 1.45); m.position.y = .1; m.scale.setScalar(1.25); } else { m.rotation.y = id * 1.7; m.scale.setScalar(1.15); }
    const r = new THREE.Mesh(ringG, ringM[k]); r.position.y = .05; g.add(m, r); g.visible = false; scene.add(g); loot.set(id, { id, k, id2, n, x, y, z, g });
  }
  function removeLoot(id) { const l = loot.get(id); if (l) { scene.remove(l.g); loot.delete(id); } }
  function clearLoot() { for (const id of [...loot.keys()]) removeLoot(id); }

  // ---- effects
  const NP = 900, P = { p: new Float32Array(NP * 3), c: new Float32Array(NP * 3), s: new Float32Array(NP), v: new Float32Array(NP * 3), l: new Float32Array(NP), m: new Float32Array(NP), z: new Float32Array(NP), g: new Float32Array(NP), at: 0 }, pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(P.p, 3)); pg.setAttribute('color', new THREE.BufferAttribute(P.c, 3)); pg.setAttribute('s', new THREE.BufferAttribute(P.s, 1));
  const puffs = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { px: { value: 900 } }, vertexShader: 'attribute float s;attribute vec3 color;varying vec3 c;varying float a;uniform float px;void main(){c=color;vec4 m=modelViewMatrix*vec4(position,1.);a=min(1.,s*9.);gl_PointSize=s*px/max(.1,-m.z);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5);if(d>.5||a<=0.)discard;gl_FragColor=vec4(c,smoothstep(.5,.25,d)*a*.9);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); puffs.frustumCulled = false; puffs.renderOrder = 4; scene.add(puffs);
  const kc = new THREE.Color();
  function puff(x, y, z, colors, n, { speed = 3, size = .16, life = .6, grav = 6, up = 1 } = {}) { for (let i = 0; i < n; i++) { const k = P.at = (P.at + 1) % NP, a = Math.random() * 6.28, b = Math.random() * 2 - 1, r = Math.sqrt(1 - b * b), v = speed * (.3 + Math.random() * .8); P.p.set([x, y, z], k * 3); P.v.set([Math.cos(a) * r * v, b * v + up, Math.sin(a) * r * v], k * 3); kc.set(colors[Math.random() * colors.length | 0]); P.c.set([kc.r, kc.g, kc.b], k * 3); P.l[k] = P.m[k] = life * (.6 + Math.random() * .7); P.z[k] = size * (.6 + Math.random() * .8); P.g[k] = grav; } }
  const tracers = Array.from({ length: 48 }, () => { const m = new THREE.Mesh(box(.028, .028, 1), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); return { m, l: 0, a: new V3(), d: new V3(), len: 0 }; }); let ti = 0;
  function tracer(ax, ay, az, bx, by, bz) { const t = tracers[ti = (ti + 1) % 48]; t.a.set(ax, ay, az); t.d.set(bx - ax, by - ay, bz - az); t.len = t.d.length(); if (t.len < 1.5) return; t.d.divideScalar(t.len); t.at = 0; t.l = 1; t.m.visible = true; t.m.lookAt(0, 0, 0); }
  const glow = TEX.glow(), flashes = Array.from({ length: 12 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.visible = false; scene.add(s); return { s, l: 0 }; }); let fi = 0;
  const lamp = new THREE.PointLight(0xffb45e, 0, 22, 1.6); scene.add(lamp);
  function flash(x, y, z, size = .7, power = 30) { const f = flashes[fi = (fi + 1) % 12]; f.s.position.set(x, y, z); f.s.scale.setScalar(size * (.8 + Math.random() * .4)); f.s.material.rotation = Math.random() * 6; f.l = .055 + size * .02; f.s.visible = true; lamp.position.set(x, y + .2, z); lamp.intensity = power; }
  const GULAL = [0xff5fa2, 0xffb02e, 0x35d0c0, 0xffe14d];
  const fx = {
    tracer, flash, dust: (x, y, z) => puff(x, y, z, [0xd8c7a4, 0xb9a583, 0xf0e4c8], 7, { speed: 1.6, size: .13, life: .45, up: 1.2 }), gulal: (x, y, z, n = 14) => puff(x, y, z, GULAL, n, { speed: 2.4, size: .17, life: .6, up: .8, grav: 4 }),
    fall: (x, y, z) => puff(x, y + .9, z, GULAL, 90, { speed: 4.5, size: .3, life: 1.3, up: 2, grav: 5 }), splash: (x, z) => puff(x, .1, z, [0xe9f6f5, 0xbfe3e0], 10, { speed: 1.5, size: .12, life: .5, up: 2.5, grav: 9 }),
    boom(x, y, z) { flash(x, y + .5, z, 9, 700); puff(x, y + .4, z, [0xffd27a, 0xff8a3c, 0xff4d4d, 0xfff4d0], 120, { speed: 12, size: .3, life: .7, up: 4, grav: 11 }); puff(x, y + .5, z, [0x6b6660, 0x8b857c, 0x514d49], 45, { speed: 3.6, size: 1.2, life: 1.5, up: 1.6, grav: -.6 }); },
  };
  const bombs = new Map(), bombGeo = cached('lbomb', () => merge(LOOT_PARTS.bomb));
  function setBombs(list) { const on = new Set(); for (const [id, x, y, z] of list || []) { on.add(id); let b = bombs.get(id); if (!b) { b = new THREE.Mesh(bombGeo, solid); scene.add(b); bombs.set(id, b); b.position.set(x, y, z); } b.userData.to = [x, y, z]; } for (const [id, b] of bombs) if (!on.has(id)) { scene.remove(b); bombs.delete(id); } }

  let T = 0, wetness = 0, lootT = 0, odd = false, slow = 0, scale = 1, settle = 0; const focus = new V3();
  function update(dt, o) { // o: focus point, storm {x,z,r} or null, inside storm
    T += dt; time.value = T; for (const f of spin) f(T); focus.set(o.x, o.y, o.z);
    sun.position.copy(focus).addScaledVector(SUN, 150); sun.target.position.copy(focus); sky.position.copy(camera.position);
    wetness += ((o.wet ? 1 : 0) - wetness) * (1 - Math.exp(-2.5 * dt)); fog.color.copy(DAY).lerp(WET, wetness); const hi = Math.min(1, Math.max(0, camera.position.y - 30) / 90); fog.near = 90 - wetness * 86 + hi * 120; fog.far = (low ? 380 : 560) - wetness * ((low ? 380 : 560) - 95) + hi * 500; sky.material.uniforms.wet.value = wetness; sun.intensity = 3.1 - wetness * 2.3;
    rain.visible = wetness > .03; rain.material.uniforms.k.value = wetness; rain.material.uniforms.o.value.copy(camera.position);
    wall.visible = !!o.storm && o.storm.r < 900; if (wall.visible) { wall.position.set(o.storm.x, 0, o.storm.z); wall.scale.set(Math.max(.1, o.storm.r), 1, Math.max(.1, o.storm.r)); wall.material.uniforms.r.value = o.storm.r; }
    if (!low && (odd = !odd)) renderer.shadowMap.needsUpdate = true;
    if ((lootT -= dt) < 0) { lootT = .25; for (const c of chunks) { const d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) - c.r; c.m.visible = d < c.reach && camera.position.y < (c.reach < 1e8 ? 45 : 1e9); c.m.castShadow = !low && d < c.shade; } const R = low ? 45 : 75; for (const l of loot.values()) l.g.visible = (l.x - camera.position.x) ** 2 + (l.z - camera.position.z) ** 2 < R * R; }
    for (let i = 0; i < NP; i++) { if (P.l[i] <= 0) { P.s[i] = 0; continue; } P.l[i] -= dt; const k = i * 3, dr = Math.exp(-1.8 * dt); P.v[k] *= dr; P.v[k + 2] *= dr; P.v[k + 1] = P.v[k + 1] * dr - P.g[i] * dt; P.p[k] += P.v[k] * dt; P.p[k + 1] += P.v[k + 1] * dt; P.p[k + 2] += P.v[k + 2] * dt; P.s[i] = P.z[i] * Math.max(0, P.l[i] / P.m[i]) ** .6; }
    pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = pg.attributes.s.needsUpdate = true;
    for (const t of tracers) if (t.m.visible) { t.at += dt * 420; const a = Math.max(0, t.at - 14), b = Math.min(t.len, t.at); if (a >= t.len) { t.m.visible = false; continue; } t.m.position.copy(t.a).addScaledVector(t.d, (a + b) / 2); t.m.scale.z = Math.max(.1, b - a); t.m.lookAt(t.m.position.x + t.d.x, t.m.position.y + t.d.y, t.m.position.z + t.d.z); }
    for (const f of flashes) if (f.s.visible && (f.l -= dt) <= 0) f.s.visible = false; lamp.intensity *= Math.exp(-22 * dt);
    for (const b of bombs.values()) { const [x, y, z] = b.userData.to, k = 1 - Math.exp(-25 * dt); b.position.x += (x - b.position.x) * k; b.position.y += (y - b.position.y) * k; b.position.z += (z - b.position.z) * k; b.rotation.x += dt * 9; if (Math.random() < .5) puff(b.position.x, b.position.y + .2, b.position.z, [0xffe28a, 0xff9a3c], 1, { speed: .8, size: .08, life: .3 }); }
  }
  // Trade sharpness for smoothness when the graphics chip cannot keep up, and take it back when it can.
  const top = renderer.getPixelRatio();
  function pace(dt) {
    if (dt > .09 || document.hidden) return; slow += (dt * 1000 - slow) * .05; if ((settle += dt) < 1) return;
    const to = slow > 20 ? scale * .87 : slow < 12.5 ? scale * 1.08 : scale, v = Math.min(1, Math.max(low ? .6 : .55, to)); if (Math.abs(v - scale) < .02) return; scale = v; settle = 0; renderer.setPixelRatio(top * scale); resize();
  }
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); puffs.material.uniforms.px.value = h * renderer.getPixelRatio() * .7; }
  addEventListener('resize', resize); resize();
  return { THREE, renderer, scene, camera, plane, makePerson, loot, addLoot, removeLoot, clearLoot, fx, setBombs, update, pace, get scale() { return scale; }, render: () => renderer.render(scene, camera) };
}

// The island drawn from above, for the minimap and the full map.
export function drawMap(world, S = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), im = g.createImageData(S, S), k = SIZE / S;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i * k - HALF, z = j * k - HALF, h = world.height(x, z), sh = 1 + (h - world.height(x - 2, z - 2)) * .16, n = (j * S + i) * 4;
    let r, gr, b; if (h < 0) { const d = Math.min(1, -h / 6); r = 70 - d * 48; gr = 158 - d * 82; b = 160 - d * 56; } else if (h < 1.9) { r = 226; gr = 203; b = 154; } else { const q = Math.min(1, h / 14), a = noise(x * .035, z * .035); r = 132 + q * 50 - a * 34; gr = 164 - q * 12 - a * 14; b = 86 + q * 20 - a * 20; }
    im.data[n] = r * (h < 0 ? 1 : sh); im.data[n + 1] = gr * (h < 0 ? 1 : sh); im.data[n + 2] = b * (h < 0 ? 1 : sh); im.data[n + 3] = 255;
  }
  g.putImageData(im, 0, 0); const px = v => (v + HALF) / k;
  for (const t of world.cyls) { if (t.kind === 'none') continue; g.fillStyle = t.kind === 'rock' ? '#8f8878' : '#4f7a38'; g.beginPath(); g.arc(px(t.x), px(t.z), t.kind === 'rock' ? t.r / k : 1.5 / k, 0, 7); g.fill(); }
  for (const b of world.boxes) { if (b.kind === 'hedge') g.fillStyle = '#47752f'; else if (b.kind === 'stone' || b.kind === 'wood') g.fillStyle = '#8d6b4e'; else g.fillStyle = '#f4ecdc'; g.fillRect(px(b.x0), px(b.z0), (b.x1 - b.x0) / k, (b.z1 - b.z0) / k); }
  for (const h of world.houses) { const [w, d] = h.rot % 2 ? [h.d, h.w] : [h.w, h.d]; g.fillStyle = h.floors ? '#ffc98a' : '#f4ecdc'; g.strokeStyle = '#7a4a30'; g.lineWidth = h.floors ? 4 : 2; g.fillRect(px(h.x - w / 2), px(h.z - d / 2), w / k, d / k); g.strokeRect(px(h.x - w / 2), px(h.z - d / 2), w / k, d / k); }
  return c;
}
