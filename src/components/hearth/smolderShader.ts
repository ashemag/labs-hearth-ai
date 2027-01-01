export const VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`;

/** Shared by both shaders. */
export const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
`;

/** A pill of charred paper. Heat creeps around its edge, scorches the page just
 *  outside it, and lifts a little smoke. Output is premultiplied alpha. */
export const FRAGMENT = `
precision highp float;
uniform vec2 size;     // button size in css px
uniform vec2 origin;   // button centre in css px, from the canvas bottom left
uniform float dpr;
uniform float time;
uniform float heat;    // 0 banked, 1 stoked
uniform float pointer; // pointer x relative to the centre, in css px

${NOISE}vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }

void main() {
  vec2 p = gl_FragCoord.xy / dpr - origin;
  float r = size.y * 0.5;
  float d = length(vec2(max(abs(p.x) - (size.x * 0.5 - r), 0.0), p.y)) - r;
  // laid down like one loaded brush stroke: wavy along its length, bristly where
  // the brush lands and lifts
  float ends = smoothstep(size.x * 0.34, size.x * 0.5, abs(p.x));
  d += (fbm(p * 0.16) - 0.47) * 1.9 + (noise(vec2(p.x * 0.022, 3.0)) - 0.5) * 3.0;
  d += (noise(vec2(p.y * 0.34, sign(p.x) * 7.0)) - 0.45) * 5.5 * ends;

  // slow patches of heat wandering along the edge
  float near = heat * exp(-pow((p.x - pointer) / 46.0, 2.0));
  float patch_ = fbm(p * 0.021 + vec2(time * 0.045, -time * 0.03));
  float breath = 0.5 + 0.5 * sin(time * 0.8 + p.x * 0.02);
  float glow = smoothstep(0.40 - 0.13 * heat - 0.16 * near, 0.68, patch_ + 0.035 * breath);
  float crackle = 0.55 + 0.9 * fbm(p * 0.30 + vec2(0.0, time * 0.22));

  // char
  float body = smoothstep(0.7, -0.7, d);
  float ash = fbm(p * 0.55) * 0.35 + fbm(vec2(p.x * 0.016, p.y * 0.62)) * 0.75;
  vec3 color = mix(vec3(0.130, 0.084, 0.062), vec3(0.300, 0.205, 0.155), ash * ash * 1.5);

  // ember: a thin bright line at the rim, with duller heat soaking inward
  float depth = max(-d, 0.0);
  float line = exp(-pow((depth - 1.3) / 1.05, 2.0)) * (0.07 + glow * 0.95) * crackle;
  float soak = exp(-depth / (5.0 + 5.0 * heat)) * glow * crackle;
  color += vec3(0.55, 0.11, 0.015) * soak * 0.8;
  color += vec3(0.98, 0.30, 0.05) * line;
  color += vec3(0.50, 0.42, 0.22) * pow(line, 3.0) * 0.3;
  vec4 result = vec4(min(color, 1.0), 1.0) * body;

  // scorched paper, and warm light falling on it
  float out_ = max(d, 0.0);
  float scorch = (0.48 * exp(-out_ / 2.2) + 0.17 * exp(-out_ / 10.0)) * (0.55 + 0.75 * fbm(p * 0.07 + 9.0));
  vec4 page = vec4(vec3(0.27, 0.13, 0.045) * scorch, scorch);
  float light = exp(-out_ / 11.0) * glow * (0.17 + 0.17 * heat);
  page = over(vec4(vec3(0.88, 0.38, 0.12) * light, light), page);

  // smoke: thin strands that loosen as they climb
  float climb = p.y - r;
  if (climb > -6.0) {
    float h = clamp(climb / 84.0, 0.0, 1.0);
    vec2 q = vec2(p.x * 0.026, p.y * 0.011 - time * 0.13);
    q.x += (fbm(q * 1.4 + vec2(0.0, -time * 0.05)) - 0.5) * (0.6 + 2.2 * h);
    float strand = 1.0 - abs(2.0 * fbm(q + 4.0) - 0.96) * 2.6;
    float smoke = pow(max(strand, 0.0), 2.0);
    smoke *= smoothstep(-6.0, 12.0, climb) * pow(1.0 - h, 1.5);
    smoke *= smoothstep(size.x * 0.5, size.x * 0.22, abs(p.x));
    smoke *= 0.13 + 0.09 * heat;
    page = over(page, vec4(vec3(0.36, 0.32, 0.29) * smoke, smoke));
  }

  result = over(result, page);
  result.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0 * result.a;
  gl_FragColor = result;
}
`;
