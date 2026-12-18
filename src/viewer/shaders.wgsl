struct Look { color: vec4f, light: vec4f }          // color.a is shine; light is glow, heat
struct World {
  viewProj: mat4x4f, sunProj: mat4x4f,
  eye: vec4f,        // w: seconds
  right: vec4f, up: vec4f, forward: vec4f,          // right and up are scaled to the screen's edges
  sun: vec4f,        // direction to the light; w: strength
  sunColor: vec4f,   // w: fog
  skyColor: vec4f,   // w: night
  god: vec4f,        // w: brightness
  work: vec4f,       // centre of the act; w: reach
  act: vec4f,        // x: how strongly something is being made; y: base height; z: sine of the sun's height; w: how far moving clay has slid
  looks: array<Look, 32>,
  trail: array<vec4f, 24>,   // where the god has just been, newest first
}
@group(0) @binding(0) var<uniform> w: World;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSampler: sampler_comparison;

fn hash3(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn noise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3f(1, 0, 0)), u.x), mix(hash3(i + vec3f(0, 1, 0)), hash3(i + vec3f(1, 1, 0)), u.x), u.y),
    mix(mix(hash3(i + vec3f(0, 0, 1)), hash3(i + vec3f(1, 0, 1)), u.x), mix(hash3(i + vec3f(0, 1, 1)), hash3(i + vec3f(1, 1, 1)), u.x), u.y),
    u.z);
}

// The same noise with its slope: xyz is the slope, w the value.
fn noiseSlope(p: vec3f) -> vec4f {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = hash3(i); let b = hash3(i + vec3f(1, 0, 0)); let c = hash3(i + vec3f(0, 1, 0)); let d = hash3(i + vec3f(1, 1, 0));
  let e = hash3(i + vec3f(0, 0, 1)); let g = hash3(i + vec3f(1, 0, 1)); let h = hash3(i + vec3f(0, 1, 1)); let j = hash3(i + vec3f(1, 1, 1));
  let kx = b - a; let ky = c - a; let kz = e - a;
  let kxy = a - b - c + d; let kyz = a - c - e + h; let kzx = a - b - e + g; let kxyz = -a + b + c - d + e - g - h + j;
  return vec4f(
    du * (vec3f(kx, ky, kz) + u.yzx * vec3f(kxy, kyz, kzx) + u.zxy * vec3f(kzx, kxy, kyz) + u.yzx * u.zxy * kxyz),
    a + kx * u.x + ky * u.y + kz * u.z + kxy * u.x * u.y + kyz * u.y * u.z + kzx * u.z * u.x + kxyz * u.x * u.y * u.z);
}

// ---- sky: also used as the color of fog and of the sea's reflection
fn haze(dir: vec3f) -> vec3f {
  let up = max(dir.y, 0.0);
  let toSun = max(dot(dir, w.sun.xyz), 0.0);
  let low = 1.0 - smoothstep(0.0, 0.45, abs(w.act.z));
  let horizon = mix(w.skyColor.rgb, w.sunColor.rgb, 0.18 * low + (0.5 * pow(toSun, 5.0) + 0.16 * toSun) * w.sun.w);
  let zenith = w.skyColor.rgb * mix(0.42, 0.3, low);
  return mix(horizon, zenith, 1.0 - exp(-up * 3.2)) * mix(1.0, 0.07, w.skyColor.w);
}
fn sky(dir: vec3f) -> vec3f {
  var c = haze(dir);
  let toSun = max(dot(dir, w.sun.xyz), 0.0);
  c += w.sunColor.rgb * w.sun.w * (pow(toSun, 900.0) * 9.0 + pow(toSun, 60.0) * 0.35) * (1.0 - w.sunColor.w * 0.5);
  if (dir.y > 0.0) {
    let wind = vec3f(w.eye.w * 0.006, 0.0, w.eye.w * 0.004);
    let p = vec3f(dir.x, 0.0, dir.z) / (dir.y + 0.18) * 1.1 + wind;
    let cloud = smoothstep(0.48, 0.85, noise(p) * 0.6 + noise(p * 2.3) * 0.28 + noise(p * 5.1) * 0.12);
    let cloudColor = mix(w.skyColor.rgb * 0.75, w.sunColor.rgb, 0.25 + 0.6 * toSun) * mix(1.0, 0.06, w.skyColor.w);
    c = mix(c, cloudColor, cloud * 0.5 * smoothstep(0.0, 0.25, dir.y));
    let star = hash3(floor(dir * 260.0));
    c += vec3f(smoothstep(0.9982, 1.0, star)) * w.skyColor.w * (1.0 - cloud) * smoothstep(0.02, 0.3, dir.y);
  }
  return c;
}
fn fogged(color: vec3f, at: vec3f) -> vec3f {
  let ray = at - w.eye.xyz; let far = length(ray); let dir = ray / far;
  // Fog lies low: add up a layer that thins with height, along the line of sight.
  let fall = 0.11; let dy = dir.y * far * fall;
  var along = 1.0;
  if (abs(dy) > 0.001) { along = (1.0 - exp(-dy)) / dy; }
  let layer = exp(-max(w.eye.y, -2.0) * fall) * along;
  let thick = far * w.sunColor.w * (0.0045 + 0.03 * layer);
  return mix(color, haze(vec3f(dir.x, max(dir.y, 0.02), dir.z)), 1.0 - exp(-thick));
}
fn sunlit(at: vec3f, n: vec3f) -> f32 {
  let p = w.sunProj * vec4f(at + n * 0.22, 1.0);
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  var sum = 0.0;
  let turn = hash3(at * 40.0) * 6.283; let c = cos(turn); let s = sin(turn);
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.4; let r = sqrt((f32(i) + 0.5) / 8.0) * 2.4 / 2048.0;
    let o = vec2f(cos(a), sin(a)) * r;
    sum += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(o.x * c - o.y * s, o.x * s + o.y * c), p.z - 0.0006);
  }
  return select(sum / 8.0, 1.0, any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)));
}

// ---- clay
struct Clay {
  @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) n: vec3f,
  @location(2) open: f32, @location(3) color: vec4f, @location(4) light: vec2f,
}
// Clay updates arrive a few times a second. In between, each point slides from the old surface to the new one.
fn slid(at: vec3f, n: vec3f, travel: f32, settled: u32) -> vec3f {
  return at - n * travel * (1.0 - max(w.act.w, f32(settled)));
}
@vertex fn clayVertex(@location(0) to: vec3f, @location(1) n: vec3f, @location(2) extra: vec3f, @builtin(instance_index) settled: u32) -> Clay {
  let at = slid(to, n, extra.z, settled);
  let look = w.looks[u32(extra.y + 0.5)];
  return Clay(w.viewProj * vec4f(at, 1.0), at, n, extra.x, look.color, look.light.xy);
}
@vertex fn shadowVertex(@location(0) to: vec3f, @location(1) n: vec3f, @location(2) extra: vec3f, @builtin(instance_index) settled: u32) -> @builtin(position) vec4f {
  return w.sunProj * vec4f(slid(to, n, extra.z, settled), 1.0);
}

@fragment fn clayFragment(v: Clay) -> @location(0) vec4f {
  // Layers of grain, each fading out before it gets finer than a pixel.
  let smoothN = normalize(v.n); let wide = max(length(dpdx(v.at)), length(dpdy(v.at)));
  var grain = 0.5; var slope = vec3f(0.0);
  var size = array<f32, 4>(0.45, 1.5, 4.1, 10.5); var depth = array<f32, 4>(0.42, 0.28, 0.2, 0.1);
  for (var i = 0; i < 4; i++) {
    let keep = depth[i] * (1.0 - smoothstep(0.12, 0.5, wide * size[i]));
    if (keep <= 0.0) { break; }
    let layer = noiseSlope(v.at * size[i] + f32(i) * 17.3);
    grain += (layer.w - 0.5) * keep; slope += layer.xyz * size[i] * keep;
  }
  // Bend the surface by the slope of the grain, so light catches it like worked clay.
  let n = normalize(smoothN - (slope - dot(slope, smoothN) * smoothN) * 0.17);
  let patches = noise(v.at * 0.11 + 5.0) * 0.65 + noise(v.at * 0.31) * 0.35;

  let view = normalize(w.eye.xyz - v.at);
  let wet = 1.0 - smoothstep(0.1, 0.9, v.at.y + (grain - 0.5) * 0.6);
  let steep = smoothstep(0.95, 0.6, smoothN.y);
  let base = v.color.rgb * mix(0.7, 1.25, grain) * mix(0.72, 1.16, patches) * mix(1.0, 0.86, steep) * mix(1.0, 0.45, wet);
  let shine = max(v.color.a, wet * 0.7);

  let shadow = sunlit(v.at, smoothN) * smoothstep(-0.05, 0.15, dot(smoothN, w.sun.xyz));
  let wrapped = max((dot(n, w.sun.xyz) + 0.15) / 1.15, 0.0);
  var lit = w.sunColor.rgb * w.sun.w * wrapped * shadow * 3.1;
  let open = v.open * v.open;
  let night = mix(1.0, 0.16, w.skyColor.w);
  lit += mix(w.skyColor.rgb * vec3f(0.5, 0.46, 0.42), w.skyColor.rgb * 1.15, n.y * 0.5 + 0.5) * open * night * 0.85;
  lit += w.sunColor.rgb * w.sun.w * 0.1 * open * max(-n.y * 0.5 + 0.5, 0.0);

  let toGod = w.god.xyz - v.at; let reach = length(toGod);
  let godLight = vec3f(1.0, 0.78, 0.5) * w.god.w / (1.0 + reach * reach * 0.06);
  lit += godLight * max(dot(n, toGod / reach) * 0.7 + 0.3, 0.0) * mix(0.4, 1.0, open);

  let halfway = normalize(view + w.sun.xyz);
  let fresnel = pow(1.0 - max(dot(n, view), 0.0), 4.0);
  var color = base * lit;
  color += w.sunColor.rgb * w.sun.w * shadow * pow(max(dot(n, halfway), 0.0), mix(8.0, 90.0, shine)) * shine * 1.6;
  color += haze(reflect(-view, n)) * fresnel * mix(0.12, 0.6, shine) * open;
  color += v.color.rgb * v.light.x * mix(1.5, 3.4, pow(max(dot(smoothN, view), 0.0), 1.5));

  // New clay is still hot: light shows through it in veins that close as it cools.
  let flow = v.at * 0.75 - vec3f(0.0, w.eye.w * 0.12, 0.0);
  let vein = 1.0 - abs(noise(flow) * 0.65 + noise(flow * 2.7) * 0.35 - 0.5) * 2.0;
  color *= 1.0 - v.light.y * 0.25;
  color += vec3f(1.0, 0.27, 0.045) * v.light.y * (pow(vein, 34.0) * 3.2 + pow(vein, 7.0) * 0.28 + (1.0 - v.open) * 0.3);
  return vec4f(fogged(color, v.at), 1.0);
}

// ---- sky and sea
struct Screen { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@vertex fn screenVertex(@builtin(vertex_index) i: u32) -> Screen {
  let p = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  return Screen(vec4f(p, 1.0, 1.0), p);
}
@fragment fn skyFragment(v: Screen) -> @location(0) vec4f {
  return vec4f(sky(normalize(w.forward.xyz + w.right.xyz * v.uv.x + w.up.xyz * v.uv.y)), 1.0);
}
struct Sea { @builtin(position) clip: vec4f, @location(0) at: vec3f }
@vertex fn seaVertex(@builtin(vertex_index) i: u32) -> Sea {
  var corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(-1, 1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(1, -1));
  let at = vec3f(corners[i].x * 900.0, 0.0, corners[i].y * 900.0);
  return Sea(w.viewProj * vec4f(at, 1.0), at);
}
fn swell(p: vec2f) -> f32 {
  let t = w.eye.w;
  return noise(vec3f(p * 0.22 + vec2f(t * 0.12, t * 0.05), t * 0.1))
    + 0.5 * noise(vec3f(p * 0.6 - vec2f(t * 0.2, t * 0.14), t * 0.2))
    + 0.22 * noise(vec3f(p * 1.7 + vec2f(t * 0.35, -t * 0.3), t * 0.4));
}
@fragment fn seaFragment(v: Sea) -> @location(0) vec4f {
  let far = distance(v.at, w.eye.xyz); let e = 0.3;
  let h = swell(v.at.xz);
  let slope = vec2f(swell(v.at.xz + vec2f(e, 0.0)) - h, swell(v.at.xz + vec2f(0.0, e)) - h) / e * 0.42 / (1.0 + far * 0.018);
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  let view = (w.eye.xyz - v.at) / far; let back = reflect(-view, n);
  let fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
  let deep = w.skyColor.rgb * vec3f(0.07, 0.13, 0.15) * mix(1.0, 0.15, w.skyColor.w);
  var color = mix(deep, haze(vec3f(back.x, abs(back.y), back.z)), fresnel);
  color += w.sunColor.rgb * w.sun.w * pow(max(dot(back, w.sun.xyz), 0.0), 220.0) * 3.0;
  color += vec3f(1.0, 0.75, 0.45) * w.god.w * pow(max(dot(back, normalize(w.god.xyz - v.at)), 0.0), 120.0) * 0.6;
  return vec4f(fogged(color, v.at), mix(0.8, 1.0, max(fresnel, smoothstep(60.0, 120.0, far))));
}

// ---- the god, and the motes that rise where it works
struct Mote { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f }
fn corner(i: u32) -> vec2f {
  var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  return c[i];
}
fn facingEye(at: vec3f, uv: vec2f, size: f32) -> vec4f {
  return w.viewProj * vec4f(at + (normalize(w.right.xyz) * uv.x + normalize(w.up.xyz) * uv.y) * size, 1.0);
}
@vertex fn moteVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Mote {
  let id = f32(i); let life = 2.5 + 3.5 * hash3(vec3f(id, 1.0, 7.0));
  let clock = w.eye.w / life + hash3(vec3f(id, 5.0, 3.0)); let age = fract(clock); let born = floor(clock);
  let a = hash3(vec3f(id, born, 11.0)) * 6.283; let spread = sqrt(hash3(vec3f(id, born, 23.0)));
  let r = w.work.w * mix(0.5, 1.15, spread);
  var at = vec3f(w.work.x + cos(a) * r, w.act.y + hash3(vec3f(born, id, 2.0)) * 1.5 + age * (2.0 + w.work.w * 0.8), w.work.z + sin(a) * r);
  at += (vec3f(noise(at * 0.4 + w.eye.w * 0.2), 0.5, noise(at.zyx * 0.4 - w.eye.w * 0.2)) - 0.5) * 5.0 * age;
  let bright = w.act.x * sin(age * 3.1416) * mix(0.4, 1.0, hash3(vec3f(id, 9.0, 9.0)));
  return Mote(facingEye(at, corner(v), 0.035 + 0.06 * hash3(vec3f(id, 4.0, 4.0))), corner(v), vec3f(1.0, 0.42, 0.11) * bright * 2.2);
}
// Its hands: while it works, sparks pour from it down into the rising clay.
@vertex fn streamVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Mote {
  let id = f32(i); let life = 1.1 + 0.9 * hash3(vec3f(id, 3.0, 8.0));
  let clock = w.eye.w / life + hash3(vec3f(id, 6.0, 2.0)); let age = fract(clock); let born = floor(clock);
  let a = hash3(vec3f(id, born, 13.0)) * 6.283; let r = w.work.w * 0.55 * sqrt(hash3(vec3f(id, born, 29.0)));
  let end = vec3f(w.work.x + cos(a) * r, mix(w.act.y, w.work.y, 0.5 + 0.5 * hash3(vec3f(born, id, 5.0))), w.work.z + sin(a) * r);
  let start = w.god.xyz + (vec3f(hash3(vec3f(id, born, 1.0)), hash3(vec3f(id, born, 2.0)), hash3(vec3f(id, born, 3.0))) - 0.5) * 0.6;
  let bend = mix(start, end, 0.5) + vec3f(0.0, 1.5, 0.0);
  let t = age * age;
  var at = mix(mix(start, bend, t), mix(bend, end, t), t);
  at += (vec3f(noise(at * 0.6 + w.eye.w * 0.5), 0.5, noise(at.zyx * 0.6 - w.eye.w * 0.5)) - 0.5) * 0.8 * sin(age * 3.1416);
  let bright = w.act.x * w.god.w * sin(age * 3.1416) * mix(0.5, 1.0, hash3(vec3f(id, 7.0, 7.0)));
  return Mote(facingEye(at, corner(v), 0.05 + 0.05 * hash3(vec3f(id, 9.0, 1.0))), corner(v), vec3f(1.0, 0.6, 0.25) * bright * 2.4);
}
// A fading wisp behind it, so it reads as something that moves rather than a star.
@vertex fn trailVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Mote {
  let k = f32(i) / 24.0; let fade = (1.0 - k) * (1.0 - k);
  return Mote(facingEye(w.trail[i].xyz, corner(v), mix(0.6, 0.15, k)), corner(v), vec3f(1.0, 0.55, 0.22) * w.god.w * fade * 0.6);
}
@vertex fn godVertex(@builtin(vertex_index) v: u32) -> Mote {
  return Mote(facingEye(w.god.xyz, corner(v), 2.2), corner(v), vec3f(1.0, 0.55, 0.2) * w.god.w);
}
@fragment fn moteFragment(v: Mote) -> @location(0) vec4f {
  return vec4f(v.color * pow(max(1.0 - length(v.uv), 0.0), 2.0), 0.0);
}
@fragment fn godFragment(v: Mote) -> @location(0) vec4f {
  let r = length(v.uv);
  // A bright core about half a metre wide, a softer body around it, and a wide faint halo.
  let flicker = 1.0 + 0.12 * sin(w.eye.w * 9.0 + r * 30.0) * (1.0 - smoothstep(0.0, 0.3, r));
  return vec4f(v.color * flicker * ((1.0 - smoothstep(0.06, 0.13, r)) * 6.0 + (1.0 - smoothstep(0.1, 0.35, r)) * 1.0 + pow(max(1.0 - r, 0.0), 4.0) * 0.3), 0.0);
}
