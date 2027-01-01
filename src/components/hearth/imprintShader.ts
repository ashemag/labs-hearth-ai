import { NOISE } from "./smolderShader";

/** Trail buffer. Red is how deep the paper is pressed, green is how hot it is. */
export const TRAIL = `
precision highp float;
uniform sampler2D previous;
uniform vec2 size;
uniform vec2 from;
uniform vec2 to;
uniform float press;
uniform float dt;
uniform float seed;
${NOISE}
void main() {
  vec2 p = gl_FragCoord.xy * 2.0;
  vec4 was = texture2D(previous, p / size);
  // dithered, because one frame of fading is less than one 8-bit step
  float dither = (hash(gl_FragCoord.xy + seed) - 0.5) / 255.0;
  float depth = max(was.r - dt * 0.36 + dither, 0.0);
  float heat = max(was.g - dt * (0.35 + was.g * 0.9) + dither, 0.0);

  vec2 along = to - from;
  float t = clamp(dot(p - from, along) / max(dot(along, along), 0.001), 0.0, 1.0);
  float d = length(p - from - along * t);
  float width = 7.0 + 3.5 * noise(p * 0.035);
  depth = max(depth, press * smoothstep(width, width * 0.25, d) * 0.9);
  heat = max(heat, press * smoothstep(width * 0.9, 0.0, d));
  gl_FragColor = vec4(depth, heat, 0.0, 1.0);
}
`;

/** Lights the trail as a shallow groove in paper, toasted, with a dying glow. */
export const SHOW = `
precision highp float;
uniform sampler2D previous;
uniform vec2 size;
uniform float dpr;
${NOISE}
float depthAt(vec2 p) { return texture2D(previous, p / size).r; }
void main() {
  vec2 p = gl_FragCoord.xy / dpr;
  p += (vec2(noise(p * 0.22), noise(p * 0.22 + 40.0)) - 0.5) * 3.0; // rough edges
  vec2 trail = texture2D(previous, p / size).rg;
  float grain = 0.55 + 0.9 * fbm(p * 0.35);

  // light from the top left: shadow on the near lip, highlight on the far one
  float slope = depthAt(p + vec2(-1.6, 1.6)) - depthAt(p + vec2(1.6, -1.6));
  float shade = clamp(-slope, 0.0, 1.0) * 0.24;
  float lip = clamp(slope, 0.0, 1.0) * 0.42;

  float toast = trail.r * grain * 0.11;
  float ember = trail.g * trail.g * smoothstep(0.30, 0.65, fbm(p * 0.12)) * 0.5;

  float dark = min(toast + shade, 1.0);
  vec4 color = vec4(vec3(0.45, 0.21, 0.07) * dark, dark);
  color = vec4(vec3(1.0, 0.98, 0.94) * lip, lip) + color * (1.0 - lip);
  color = vec4(vec3(0.86, 0.34, 0.08) * ember, ember) + color * (1.0 - ember);
  gl_FragColor = color;
}
`;
