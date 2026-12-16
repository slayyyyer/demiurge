@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var soft: sampler;
@group(0) @binding(2) var glow: texture_2d<f32>;

struct Screen { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@vertex fn screenVertex(@builtin(vertex_index) i: u32) -> Screen {
  let p = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  return Screen(vec4f(p, 0.0, 1.0), p * vec2f(0.5, -0.5) + 0.5);
}

@fragment fn brightFragment(v: Screen) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(picture));
  var c = vec3f(0.0);
  for (var y = -1; y <= 1; y += 2) {
    for (var x = -1; x <= 1; x += 2) {
      c += min(textureSampleLevel(picture, soft, v.uv + vec2f(f32(x), f32(y)) * px, 0.0).rgb, vec3f(12.0));
    }
  }
  c *= 0.25;
  return vec4f(c * smoothstep(0.8, 2.4, max(c.r, max(c.g, c.b))), 1.0);
}

fn blur(uv: vec2f, dir: vec2f) -> vec4f {
  let px = dir / vec2f(textureDimensions(picture));
  var c = vec3f(0.0); var total = 0.0;
  for (var i = -6; i <= 6; i++) {
    let k = exp(-f32(i * i) / 14.0);
    c += textureSampleLevel(picture, soft, uv + px * f32(i) * 1.6, 0.0).rgb * k;
    total += k;
  }
  return vec4f(c / total, 1.0);
}
@fragment fn acrossFragment(v: Screen) -> @location(0) vec4f { return blur(v.uv, vec2f(1, 0)); }
@fragment fn downFragment(v: Screen) -> @location(0) vec4f { return blur(v.uv, vec2f(0, 1)); }

@fragment fn finishFragment(v: Screen) -> @location(0) vec4f {
  var c = textureSampleLevel(picture, soft, v.uv, 0.0).rgb + textureSampleLevel(glow, soft, v.uv, 0.0).rgb * 0.8;
  let edge = v.uv - 0.5;
  c *= 1.0 - dot(edge, edge) * 0.55;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  c = pow(c, vec3f(1.0 / 2.2));
  let grain = fract(sin(dot(floor(v.clip.xy), vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4f(c + grain * 0.012, 1.0);
}
