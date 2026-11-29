// Shader assets (including their MIT notices) come from Predidit/Kazumi,
// assets/shaders at 66caffa212ef152f6420c869bca9aaefc17c3b3c.
// The bundled CNN passes operate at source resolution until the final pixel shuffle.
const vertexSource = `#version 300 es
out vec2 pos;
uniform bool displayPass;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  pos = displayPass ? vec2(corner.x, 1.0 - corner.y) : corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export function createUpscaler(canvas: HTMLCanvasElement, source: string) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!context) throw new Error('需要 WebGL2');
  const gl = context;
  // The renderer exclusively owns this context, including partially allocated resources.
  const loseContext = gl.getExtension('WEBGL_lose_context');
  const dispose = () => loseContext?.loseContext();

  function compile(type: number, code: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || '着色器编译失败');
    }
    return shader;
  }

  try {
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('需要浮点渲染目标');
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const textures = new Map<string, WebGLTexture>();
    function addTexture(name: string, filter: number) {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      textures.set(name, texture);
      return texture;
    }
    const input = addTexture('MAIN', gl.LINEAR);
    const passes = source.split(/^\/\/!DESC .*$/m).slice(1).map((pass) => {
      const names = Array.from(pass.matchAll(/^\/\/!BIND (\w+)/gm), (m) => m[1]);
      const output = pass.match(/^\/\/!SAVE (\w+)/m)?.[1];
      if (!output || !names.length) throw new Error('无效的 Anime4K 着色器');
      const inputs = names.map((name) => {
        const texture = textures.get(name);
        if (!texture) throw new Error(`缺少纹理 ${name}`);
        return texture;
      });
      const bindings = names.map((name) => `
uniform sampler2D ${name};
#define ${name}_pos pos
#define ${name}_size vec2(textureSize(${name}, 0))
#define ${name}_pt (1.0 / ${name}_size)
#define ${name}_tex(p) texture(${name}, p)
#define ${name}_texOff(d) texture(${name}, pos + (d) * ${name}_pt)`).join('\n');
      const fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 pos;
out vec4 color;
${bindings}
${pass}
void main() { color = hook(); }`);
      const program = gl.createProgram()!;
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('着色器链接失败');
      gl.useProgram(program);
      names.forEach((name, i) => gl.uniform1i(gl.getUniformLocation(program, name), i));
      const display = output === 'MAIN';
      gl.uniform1i(gl.getUniformLocation(program, 'displayPass'), Number(display));
      const target = display ? null : addTexture(output, gl.NEAREST);
      const framebuffer = display ? null : gl.createFramebuffer();
      return { inputs, program, target, framebuffer };
    });
    if (!passes.length) throw new Error('缺少 Anime4K 着色器');
    const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    let allocated = false;
    function draw(video: HTMLVideoElement) {
      const { videoWidth: w, videoHeight: h } = video;
      if (canvas.width !== w * 2 || canvas.height !== h * 2 || !allocated) {
        // Bound intermediate GPU memory; oversized inputs retain native playback.
        if (w * h > 2560 * 1440 || Math.max(w, h) * 2 > maxSize) throw new Error('画面尺寸过大');
        canvas.width = w * 2;
        canvas.height = h * 2;
        for (const { target, framebuffer } of passes) {
          if (!target) continue;
          gl.bindTexture(gl.TEXTURE_2D, target);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            throw new Error('显存不足');
          }
        }
        allocated = true;
      }
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      for (const { program, target, framebuffer, inputs } of passes) {
        gl.useProgram(program);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.viewport(0, 0, target ? w : w * 2, target ? h : h * 2);
        inputs.forEach((texture, index) => {
          gl.activeTexture(gl.TEXTURE0 + index);
          gl.bindTexture(gl.TEXTURE_2D, texture);
        });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    return { draw, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
