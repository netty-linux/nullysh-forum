export const VERTEX = `#version 300 es
in vec2 a_pos;
out vec2 v_screen;
void main() {
  v_screen = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_screen;
uniform sampler2D u_art;
uniform vec2 u_crop;
uniform vec2 u_offset;
uniform vec2 u_look;
uniform float u_time;
out vec4 color;
void main() {
  vec2 uv = v_screen * u_crop + u_offset;
  vec2 eye = vec2(0.66, 0.55);
  vec2 ray = uv - eye;
  // Approximate depth from the portal's vanishing point. Near folds respond
  // more strongly than the center, without warping the text above the image.
  float near = smoothstep(0.025, 0.56, length(ray * vec2(1.2, 0.9)));
  float breath = 0.055 + 0.027 * (1.0 - cos(u_time * 0.62));
  vec2 orbit = vec2(sin(u_time * 0.42), sin(u_time * 0.29)) * vec2(0.013, 0.009);
  uv = eye + ray * (1.0 - breath * (0.42 + 0.58 * near));
  uv += (orbit + u_look * vec2(0.025, 0.018)) * near;
  color = texture(u_art, uv);
}`;
