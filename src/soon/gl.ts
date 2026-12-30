/** The little of WebGL that this world needs: programs, lists of numbers, pictures and places to paint on. */
export type GL = WebGL2RenderingContext;
export type M44Like = Float32Array;
export type Program = { use: () => void; at: (name: string) => WebGLUniformLocation | null };

/** What was begun, and nobody has asked yet whether it came out well. To ask is to wait for it: so all of them are begun first, and the card makes them side by side. */
const begun = new WeakMap<GL, { made: WebGLProgram; ask: () => void }[]>();
export function program(gl: GL, vertex: string, fragment: string): Program {
  const made = gl.createProgram(); const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([kind, source]) => { const one = gl.createShader(kind); if (!one) throw new Error('No shader.'); gl.shaderSource(one, `#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;\n${source}`); gl.compileShader(one); gl.attachShader(made, one); return one; });
  gl.linkProgram(made); const all = begun.get(gl) ?? []; begun.set(gl, all);
  all.push({ made, ask: () => { if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(shaders.map((one) => gl.getShaderInfoLog(one)).join('\n') + gl.getProgramInfoLog(made)); shaders.forEach((one) => gl.deleteShader(one)); } }); const places = new Map<string, WebGLUniformLocation | null>();
  return { use: () => gl.useProgram(made), at: (name) => { let place = places.get(name); if (place === undefined) { place = gl.getUniformLocation(made, name); places.set(name, place); } return place; } };
}

/** Every program that was begun is there, and came out well. Where the card says how far it is nobody stands still meanwhile. */
export async function whole(gl: GL): Promise<void> {
  const all = begun.get(gl) ?? []; begun.delete(gl); const says = gl.getExtension('KHR_parallel_shader_compile');
  for (const { made, ask } of all) { while (says && !gl.isContextLost() && !gl.getProgramParameter(made, says.COMPLETION_STATUS_KHR)) await new Promise((done) => { setTimeout(done, 4); }); ask(); }
}

export type Part = { at: number; size: number; type?: number; /** Whole numbers that mean a part of one. */ part?: boolean; /** Whole numbers that stay so. */ whole?: boolean; step?: number; from?: number; /** Once for each of many. */ each?: boolean };
export function numbers(gl: GL, data: AllowSharedBufferSource | number, often = false): WebGLBuffer { const made = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, made); if (typeof data === 'number') gl.bufferData(gl.ARRAY_BUFFER, data, often ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); else gl.bufferData(gl.ARRAY_BUFFER, data, often ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return made; }
/** How lists of numbers are read when something is painted. */
export function form(gl: GL, lists: readonly (readonly [WebGLBuffer, readonly Part[]])[], order?: Uint16Array | Uint32Array): WebGLVertexArrayObject {
  const made = gl.createVertexArray(); gl.bindVertexArray(made);
  for (const [list, parts] of lists) { gl.bindBuffer(gl.ARRAY_BUFFER, list); for (const { at, size, type = gl.FLOAT, part = false, whole = false, step = 0, from = 0, each = false } of parts) { gl.enableVertexAttribArray(at); if (whole) gl.vertexAttribIPointer(at, size, type, step, from); else gl.vertexAttribPointer(at, size, type, part, step, from); if (each) gl.vertexAttribDivisor(at, 1); } }
  if (order) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW); }
  gl.bindVertexArray(null); return made;
}

type Kept = { repeat?: boolean; /** Every point is already as strong as it can be seen: so its smaller copies are right at the edges. */ thin?: boolean; small?: boolean; sharp?: boolean; /** The smallest copies that are made of it. */ least?: number; fine?: boolean };
export function dress(gl: GL, { repeat = false, small = true, sharp = false, least, fine = false }: Kept = {}) {
  const T = gl.TEXTURE_2D; const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, sharp ? gl.NEAREST : gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : sharp ? gl.NEAREST : gl.LINEAR); if (least !== undefined) gl.texParameteri(T, gl.TEXTURE_MAX_LEVEL, least);
  if (small) gl.generateMipmap(T); const more = fine ? gl.getExtension('EXT_texture_filter_anisotropic') : null; if (more) gl.texParameterf(T, more.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(12, gl.getParameter(more.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
}
export function picture(gl: GL, source: TexImageSource, kept: Kept = {}): WebGLTexture { const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, kept.thin ?? false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); dress(gl, kept); return made; }
export function sheet(gl: GL, width: number, height: number, data: Uint8Array | null, kept: Kept = {}): WebGLTexture { const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); dress(gl, kept); return made; }
/** Surfaces that go on without an end, one under another in one picture: each is folded over where it ends. */
export function layers(gl: GL, source: TexImageSource & { width: number; height: number }): WebGLTexture {
  const T = gl.TEXTURE_2D_ARRAY; const made = gl.createTexture(); const wide = source.width; const many = Math.round(source.height / wide); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, made); gl.texImage3D(T, 0, gl.RGBA8, wide, wide, many, 0, gl.RGBA, gl.UNSIGNED_BYTE, source); for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, way, gl.MIRRORED_REPEAT); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(T); return made;
}
/** A picture that is painted here before it is used. */
export type Easel = { sheet: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number };
export function easel(gl: GL, width: number, height: number, { depth = false, repeat = false } = {}): Easel {
  const made = sheet(gl, width, height, null, { small: false, repeat }); const frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
  if (depth) { const deep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, deep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { sheet: made, frame, width, height };
}
export function show(gl: GL, unit: number, one: WebGLTexture, place: WebGLUniformLocation | null, layered = false) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(layered ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, one); gl.uniform1i(place, unit); }
/** One triangle that covers everything. */
export const WHOLE = 'out vec2 at; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); at = p; gl_Position = vec4(p, 1., 1.); }';
