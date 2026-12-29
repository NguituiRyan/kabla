// The camera, the light and the clock. Every frame is a pure function of time.
// Each frame is the average of many quick renders with the lens, the lamp, the sky and the clock moved a little,
// which gives real depth of field, soft shadows, sky shading, smooth edges and motion blur from a plain rasteriser.
import * as THREE from "three";

export const W = 1920, H = 1080, FPS = 30;
// Q draws each quick render smaller (0.667 is 1280 wide). Each one is shifted by part of a pixel and put back at full size, so together
// they still give a full-size picture. Meant for machines without a graphics chip. SH does the same to the shadow maps.
const ask = new URLSearchParams(location.search), Q = Number(ask.get("q") || 1), SH = Number(ask.get("sh") || 1), QW = Math.round(W * Q), QH = Math.round(H * Q);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const E = {
  line: (k) => k, inout: (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2), sine: (k) => 0.5 - Math.cos(Math.PI * k) / 2,
  out: (k) => 1 - (1 - k) ** 4, expo: (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k)), in: (k) => k * k * k, soft: (k) => 1 - (1 - k) ** 2,
  back: (k) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2,
};
/** 0 before a, 1 after b, eased between. */
export const seg = (t, a, b, e = E.inout) => e(clamp((t - a) / (b - a)));
/** A damped spring from 0 to 1 that starts at a. */
export const spring = (t, a, f = 3, z = 0.45) => { const s = t - a; if (s <= 0) return 0; const w = 2 * Math.PI * f, d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * s) * (Math.cos(d * s) + ((z * w) / d) * Math.sin(d * s)); };
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const mixv = (a, b, k) => V(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
/** Camera keys: [time, position, target, options]. Eases between neighbours. */
export function path(keys) {
  return (t) => {
    let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
    const [a, b] = [keys[i], keys[i + 1] ?? keys[i]], k = a === b ? 0 : seg(t, a[0], b[0], (b[3] ?? {}).ease ?? E.sine), o = { fov: 30, lens: 0.03, roll: 0, ...a[3] }, p = { ...o, ...b[3] };
    const pos = mixv(a[1], b[1], k), at = mixv(a[2], b[2], k), lift = (b[3] ?? {}).arc ?? 0; pos.y += Math.sin(Math.PI * k) * lift;
    return { pos, at, fov: lerp(o.fov, p.fov, k), lens: lerp(o.lens, p.lens, k), roll: lerp(o.roll, p.roll, k), focus: o.focus || p.focus ? mixv(o.focus ?? a[2], p.focus ?? b[2], k) : at };
  };
}

export const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("gl"), antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;

const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
const one = new THREE.WebGLRenderTarget(QW, QH, { ...opts, depthBuffer: true, depthTexture: new THREE.DepthTexture(QW, QH, THREE.UnsignedIntType), ...(Q < 1 ? { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } : {}) });
const sum = new THREE.WebGLRenderTarget(W, H, { ...opts, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
const glow = new THREE.WebGLRenderTarget(W / 2, H / 2, { ...opts, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene(); stage.add(quad); quad.frustumCulled = false;
const vs = "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}";
const addMat = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: // The fourth channel gathers how far out of focus each point is, in pixels.
  "uniform sampler2D m,d;uniform float w,k,f;uniform vec2 j;varying vec2 u;void main(){float z=4./(200.01-(texture2D(d,u+j).r*2.-1.)*199.99);gl_FragColor=vec4(clamp(texture2D(m,u+j).rgb,0.,24.),min(k*abs(f-1./z),120.))*w;}", uniforms: { m: { value: one.texture }, d: { value: one.depthTexture }, k: { value: 0 }, f: { value: 1 }, w: { value: 1 }, j: { value: new THREE.Vector2() } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true });
// A few renders through a lens leave gaps in whatever is far out of focus. This pass fills them: each blurred point takes in its blurred neighbours, sharp ones stay out.
const soft = new THREE.WebGLRenderTarget(W, H, { ...opts, depthBuffer: false }), TAPS = 28;
const fillMat = new THREE.ShaderMaterial({ vertexShader: vs, uniforms: { m: { value: sum.texture }, s: { value: 0.4 } }, depthTest: false, depthWrite: false, fragmentShader: `uniform sampler2D m;uniform float s;varying vec2 u;
  void main(){vec4 c=texture2D(m,u),t;vec3 a=c.rgb;float r=c.a*s,q=1.,w;if(r>.6){vec2 p=r/vec2(1920.,1080.);
  ${Array.from({ length: TAPS }, (_, i) => { const l = Math.sqrt((i + 0.5) / TAPS), g = i * 2.399963; return `t=texture2D(m,u+p*vec2(${(l * Math.cos(g)).toFixed(4)},${(l * Math.sin(g)).toFixed(4)}));w=clamp(t.a*s-r*${l.toFixed(4)}+1.,0.,1.);a+=t.rgb*w;q+=w;`; }).join("\n  ")}}
  gl_FragColor=vec4(a/q,1.);}` });
const glowMat = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: "uniform sampler2D m;varying vec2 u;void main(){vec3 c=texture2D(m,u).rgb;gl_FragColor=vec4(c*smoothstep(.75,2.2,max(c.r,max(c.g,c.b))),1.);}", uniforms: { m: { value: soft.texture } }, depthTest: false, depthWrite: false });
const lookMat = new THREE.ShaderMaterial({ vertexShader: vs, depthTest: false, depthWrite: false,
  uniforms: { m: { value: soft.texture }, g: { value: glow.texture }, ex: { value: 1 }, vig: { value: 0.34 }, f: { value: 0 }, dim: { value: 1 }, red: { value: 0 }, grain: { value: 0.022 }, txt: { value: null }, sharp: { value: Q < 1 ? 0.45 : 0 } },
  fragmentShader: `uniform sampler2D m,g,txt;uniform float ex,vig,f,dim,red,grain,sharp;varying vec2 u;
  float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  vec3 neutral(vec3 c){float s=.76,d=.15,x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04;c-=o;float p=max(c.r,max(c.g,c.b));if(p<s)return c;float e=1.-s,n=1.-e*e/(p+e-s);c*=n/p;return mix(c,vec3(n),1.-1./(d*(p-n)+1.));}
  // The glow is read from small copies of the picture. This smooth curve between their points keeps it round; plain reading shows squares.
  vec3 halo(int L){vec2 s=vec2(textureSize(g,L)),p=u*s-.5,r=fract(p);p-=r;vec2 a=1.-r,w0=a*a*a/6.,w1=(4.-6.*r*r+3.*r*r*r)/6.,w3=r*r*r/6.,w2=1.-w0-w1-w3,k0=w0+w1,k1=w2+w3,x0=(p-.5+w1/k0)/s,x1=(p+1.5+w3/k1)/s;float l=float(L);
    return (textureLod(g,x0,l).rgb*k0.x+textureLod(g,vec2(x1.x,x0.y),l).rgb*k1.x)*k0.y+(textureLod(g,vec2(x0.x,x1.y),l).rgb*k0.x+textureLod(g,x1,l).rgb*k1.x)*k1.y;}
  void main(){vec2 q=u-.5;vec3 c=texture2D(m,u).rgb;
    if(sharp>0.){vec2 p=vec2(1./1920.,1./1080.)*1.2;vec3 a=(texture2D(m,u+vec2(p.x,0.)).rgb+texture2D(m,u-vec2(p.x,0.)).rgb+texture2D(m,u+vec2(0.,p.y)).rgb+texture2D(m,u-vec2(0.,p.y)).rgb)*.25;c=max(vec3(0.),c+clamp((c-a)*sharp*1.6,-.12,.12));}
    vec3 b=halo(2)*.4+halo(4)*.35+halo(5)*.25;c+=b*.10;
    c*=ex*dim;c*=1.-vig*smoothstep(.12,.62,dot(q,q)*1.9);
    float q0=dot(c,vec3(.3,.5,.2));c=mix(c,vec3(q0/(1.+.75*q0))*vec3(.95,.1,.06),red);
    c=neutral(c);c=pow(max(c,0.),vec3(1./2.2));
    c=mix(c,c*c*(3.-2.*c),.22);                       // a gentle S curve
    c+=vec3(-.006,.004,.001)*(1.-c)*(1.-c);            // green in the shadows
    float l=dot(c,vec3(.3,.6,.1));c+=(h(gl_FragCoord.xy+f*17.13)+h(gl_FragCoord.yx*1.3+f*5.7)-1.)*grain*(1.-.65*l);
    vec4 w=texture2D(txt,u);c=c*(1.-w.a)+w.rgb;gl_FragColor=vec4(c,1.);}` });
export const setText = (texture) => { lookMat.uniforms.txt.value = texture; };
function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(stage, flat); }

/** Sunflower points in a disc, in an order that stays even for any count. */
const disc = (i, n, turn = 0) => { const r = Math.sqrt((i + 0.5) / n), a = i * 2.399963 + turn; return [r * Math.cos(a), r * Math.sin(a)]; };
const halton = (i, b) => { let f = 1, r = 0; i++; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

/** A lit world. reach = how far shadows matter around the middle. */
export class World {
  constructor({ key = [-0.55, 0.9, 0.35], soft = 0.09, keyColor = 0xfff5e8, keyPower = 3.1, sky = 0xdfeee8, skyPower = 1.5, env = 0.55, back = 0x0b211b, reach = 6, middle = V(0, 0, 0), fog = null, room = false } = {}) {
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(back); this.scene.environment = studio(room); this.scene.environmentIntensity = env; if (fog) this.scene.fog = new THREE.Fog(back, fog[0], fog[1]);
    this.key = new THREE.DirectionalLight(keyColor, keyPower); this.dome = new THREE.DirectionalLight(sky, 1);
    Object.assign(this, { dir: V(...key).normalize(), soft, skyPower, reach, middle: middle.clone(), exposure: 1, dim: 1, red: 0, update() {}, prepare: async () => {} });
    for (const [l, size] of [[this.key, 2048], [this.dome, 1024]]) { l.castShadow = true; l.shadow.mapSize.set(size * SH, size * SH); l.shadow.bias = -0.0004; this.scene.add(l, l.target); }
    this.camera = new THREE.PerspectiveCamera(30, W / H, 0.01, 200);
  }
  add(...o) { this.scene.add(...o); return o[0]; }
  aim(light, dir, reach) {
    const c = light.shadow.camera, far = reach * 6; light.position.copy(this.middle).addScaledVector(dir, reach * 3); light.target.position.copy(this.middle); light.target.updateMatrixWorld();
    if (c.right !== reach) { c.left = c.bottom = -reach; c.right = c.top = reach; c.near = reach * 0.05; c.far = far; c.updateProjectionMatrix(); light.shadow.normalBias = reach * 0.0022; }
  }
  /** Adds n renders of this world at time t to the running sum. The lamp and the sky use the same `base` points in every frame, so light never changes with the speed of the camera. */
  draw(t, look, n, weight, shutter, base = n) {
    const cam = this.camera, side = V(), up = V(), dir = V(), a = V(), b = V();
    a.crossVectors(this.dir, Math.abs(this.dir.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0)).normalize(); b.crossVectors(this.dir, a);
    for (let i = 0; i < n; i++) {
      const ts = t + ((i + 0.5) / n - 0.5) * shutter; this.update(ts); const v = look(ts);
      cam.fov = v.fov; cam.position.copy(v.pos); cam.up.set(Math.sin(v.roll), Math.cos(v.roll), 0); cam.lookAt(v.at); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const [lx, ly] = disc((i * 7) % n, n), far = Math.max(0.01, dir.copy(v.focus).sub(v.pos).dot(cam.getWorldDirection(side))), dx = lx * v.lens, dy = ly * v.lens, e = cam.projectionMatrix.elements;
      side.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1); cam.position.addScaledVector(side, dx).addScaledVector(up, dy); cam.updateMatrixWorld();
      const hx = (halton(i, 2) - 0.5) / QW, hy = (halton(i, 3) - 0.5) / QH; if (Q < 1) addMat.uniforms.j.value.set(-hx, -hy);
      e[8] += (-e[0] * dx) / far + 2 * hx; e[9] += (-e[5] * dy) / far + 2 * hy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const l = i % base, [kx, ky] = disc((l * 5 + 3) % base, base, 1.1); dir.copy(this.dir).addScaledVector(a, kx * this.soft).addScaledVector(b, ky * this.soft).normalize(); this.aim(this.key, dir, this.reach);
      // The sky: directions spread evenly over the half ball, weighted so an open floor gets skyPower.
      const hz = Math.sqrt((((l * 11 + 5) % base) + 0.5) / base), ha = l * 2.399963 + 0.7, hr = Math.sqrt(1 - hz * hz); this.dome.intensity = this.skyPower / hz / 1; dir.set(hr * Math.cos(ha), hz, hr * Math.sin(ha)); this.dome.intensity = Math.min(this.dome.intensity, this.skyPower * 4); this.aim(this.dome, dir, this.reach);
      renderer.setRenderTarget(one); renderer.render(this.scene, cam); addMat.uniforms.w.value = weight / n; addMat.uniforms.k.value = (v.lens * e[0] * W) / 2; addMat.uniforms.f.value = 1 / far; renderer.autoClear = false; pass(addMat, sum); renderer.autoClear = true;
    }
  }
  /** How many pixels the picture moves while the shutter is open: the most that the middle or a side of the view shifts. */
  pace(t, look, shutter) {
    const a = look(t - shutter / 2), b = look(t + shutter / 2), d = a.pos.distanceTo(a.at) * 0.3; let most = this.rush?.(t) ?? 0;
    for (const p of [V(0, 0, 0), V(d, 0, 0), V(-d, 0, 0), V(0, 0, d)]) { p.add(a.at); const [x0, y0] = this.spot(p, a), [x1, y1] = this.spot(p, b); most = Math.max(most, Math.hypot(x1 - x0, y1 - y0)); } return most;
  }
  /** Where a point lands on the picture, in pixels. */
  spot(p, v) { const c = this.probe ??= new THREE.PerspectiveCamera(30, W / H, 0.01, 200); c.fov = v.fov; c.position.copy(v.pos); c.up.set(Math.sin(v.roll), Math.cos(v.roll), 0); c.lookAt(v.at); c.updateProjectionMatrix(); c.updateMatrixWorld(); const q = p.clone().project(c); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2, q.z < 1]; }
  dispose() { this.scene.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { if (!m.keep) for (const k of ["map", "bumpMap", "roughnessMap", "emissiveMap", "alphaMap"]) if (m[k] && !m[k].keep) m[k].dispose(); m.dispose(); } }); this.key.shadow.map?.dispose(); this.dome.shadow.map?.dispose(); }
}
const rooms = {}, walls = { false: 0x1d3a31, true: 0x8a6a44, cold: 0x142a42, clean: 0x9db3a8 };
/** What shiny things reflect: a room with one warm window, one cool strip and cards. true is a warm room, for coins and brass; cold and clean go with those moods. */
export function studio(kind = false) {
  if (rooms[kind]) return rooms[kind]; const warm = kind === true, s = new THREE.Scene(), box = (c, p, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(p) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: walls[kind], side: THREE.BackSide })));
  box(0xfff6ea, 9, 7, 5, -9, 8, 5); box(warm ? 0xfff0da : 0xcfe6ff, 5, 1.2, 9, 11, 5, -6); box(0xffffff, 3, 8, 1, 2, 10, -8); box(0xffe3bd, 2.6, 5, 3, 4, 5, 11); if (warm) { box(0x2a1a0c, 1, 6, 5, -6, -3, 11); box(0xffdcae, 1.6, 9, 2.4, -3, 1.5, 13); box(0x3a2714, 1, 7, 3, 9, -4, 8); } else box(kind === "clean" ? 0x6f877c : kind === "cold" ? 0x07111d : 0x0a1a15, 1, 30, 30, 0, -14, 0);
  const g = new THREE.PMREMGenerator(renderer); rooms[kind] = g.fromScene(s, 0.02).texture; g.dispose(); return rooms[kind];
}

/** The lens, the lamp and the sky step through their points by 5, 7 and 11, so the number of renders must not share a factor with those. */
export const fit = (n) => { n = Math.round(n); while (n % 5 === 0 || n % 7 === 0 || n % 11 === 0) n++; return n; };
/** Draws one frame. A fast move gets two or three times as many renders, so it blurs instead of showing copies. list = [{ world, look, weight }]. */
export const tally = { frames: 0, renders: 0 };
export function expose(t, list, frame, { n = 24, shutter = 0.5 / FPS, dim = 1, red = 0 } = {}) {
  renderer.setClearColor(0, 0); renderer.setRenderTarget(sum); renderer.clear(); let ex = 0, heavy = 0, most = n; tally.frames++;
  const total = list.reduce((a, l) => a + l.weight, 0) || 1;
  for (const l of list) { const px = l.world.pace(t, l.look, shutter), base = fit(n), many = n < 12 ? 1 : px < 20 ? 1 : px < 60 ? 2 : 3; tally.renders += base * many; if (l.weight >= heavy) { heavy = l.weight; most = base * many; } l.world.draw(t, l.look, base * many, l.weight / total, shutter, base); ex += (l.world.exposure * l.weight) / total; }
  fillMat.uniforms.s.value = 1.5 / Math.sqrt(most); pass(fillMat, soft); pass(glowMat, glow); Object.assign(lookMat.uniforms.f, { value: frame % 97 }); lookMat.uniforms.ex.value = ex; lookMat.uniforms.dim.value = dim; lookMat.uniforms.red.value = red; pass(lookMat, null); renderer.info.reset();
}
