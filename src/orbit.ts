export type Orb = {
  id: string;
  x: number;
  y: number;
  z: number;
  color: string;
};
export type Scene = { nodes: Orb[]; edges: number[]; extent: number };
export type Camera = {
  yaw: number;
  pitch: number;
  zoom: number;
  width: number;
  height: number;
  x: number;
  y: number;
  ratio: number;
  focus: number;
};
export function project(n: Orb, c: Camera, extent: number) {
  const x = n.x * Math.cos(c.yaw) + n.z * Math.sin(c.yaw);
  const z = n.z * Math.cos(c.yaw) - n.x * Math.sin(c.yaw);
  const y = n.y * Math.cos(c.pitch) - z * Math.sin(c.pitch);
  const depth = (z * Math.cos(c.pitch) + n.y * Math.sin(c.pitch)) / extent;
  const perspective = 3 / (3 - depth);
  const scale = (Math.min(c.width, c.height) * 0.43 * c.zoom) / extent;
  return {
    x: c.width / 2 + x * scale * perspective - c.x,
    y: c.height / 2 + y * scale * perspective - c.y,
    perspective,
    depth,
  };
}
const vertex = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 tint;
uniform vec4 rotation;
uniform vec4 viewport;
uniform vec4 lens;
uniform int focus;
out vec3 color;
out float light;
void main(){
 float x=pos.x*rotation.x+pos.z*rotation.y;
 float z=pos.z*rotation.x-pos.x*rotation.y;
 float y=pos.y*rotation.z-z*rotation.w;
 float depth=(z*rotation.z+pos.y*rotation.w)/lens.x;
 float p=3./(3.-depth);
 vec2 center=vec2(x,y)*lens.y*p-viewport.zw;
 gl_Position=vec4(center*vec2(2.,-2.)/viewport.xy,-depth*.9,1.);
 gl_PointSize=lens.z*p*(gl_VertexID==focus?2.15:1.);
 color=tint;
 light=gl_VertexID==focus?1.:.78+depth*.22;
}`;
const fragment = `#version 300 es
precision highp float;
uniform bool points;
uniform bool focused;
in vec3 color;
in float light;
out vec4 result;
void main(){
 if(!points){result=vec4(.75,.66,.95,focused?.10:.27);return;}
 vec2 uv=(gl_PointCoord-.5)*2.;
 float radius=length(uv);
 float edge=max(fwidth(radius),.004);
 if(radius>1.)discard;
 float core=1.-smoothstep(.54-edge,.54+edge,radius);
 float halo=.3*(1.-radius);
 vec3 normal=vec3(uv/.54,sqrt(max(0.,1.-dot(uv,uv)/.2916)));
 float diffuse=max(0.,dot(normal,normalize(vec3(-.45,-.6,.8))));
 vec3 tint=mix(color*(.73+.35*diffuse),vec3(1.),.55*pow(diffuse,12.));
 result=vec4(tint,light*max(core,halo));
}`;

export function renderer(canvas: HTMLCanvasElement, scene: Scene) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return software(canvas, scene);
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) || "shader failed");
  gl.useProgram(program);
  const vertices = new Float32Array(scene.nodes.length * 6);
  scene.nodes.forEach(({ x, y, z, color }, i) => {
    const rgb = parseInt(color.slice(1), 16);
    vertices.set(
      [x, y, z, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255],
      i * 6,
    );
  });
  const buffer = gl.createBuffer(),
    links = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, links);
  gl.bufferData(
    gl.ELEMENT_ARRAY_BUFFER,
    new Uint32Array(scene.edges),
    gl.STATIC_DRAW,
  );
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(
    gl.SRC_ALPHA,
    gl.ONE_MINUS_SRC_ALPHA,
    gl.ONE,
    gl.ONE_MINUS_SRC_ALPHA,
  );
  const uniform = (key: string) => gl.getUniformLocation(program, key);
  const rotation = uniform("rotation"),
    viewport = uniform("viewport"),
    lens = uniform("lens"),
    focus = uniform("focus"),
    points = uniform("points"),
    focused = uniform("focused");
  return {
    draw(c: Camera) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(
        rotation,
        Math.cos(c.yaw),
        Math.sin(c.yaw),
        Math.cos(c.pitch),
        Math.sin(c.pitch),
      );
      gl.uniform4f(viewport, c.width, c.height, c.x, c.y);
      gl.uniform4f(
        lens,
        scene.extent,
        (Math.min(c.width, c.height) * 0.43 * c.zoom) / scene.extent,
        (scene.nodes.length > 500 ? 12 : 24) * Math.sqrt(c.zoom) * c.ratio,
        0,
      );
      gl.uniform1i(focus, c.focus);
      gl.uniform1i(focused, Number(c.focus >= 0));
      gl.uniform1i(points, 0);
      gl.disable(gl.DEPTH_TEST);
      gl.drawElements(gl.LINES, scene.edges.length, gl.UNSIGNED_INT, 0);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(points, 1);
      gl.drawArrays(gl.POINTS, 0, scene.nodes.length);
    },
    destroy() {
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(links);
      gl.deleteProgram(program);
    },
  };
}
function software(canvas: HTMLCanvasElement, scene: Scene) {
  const ctx = canvas.getContext("2d")!;
  return {
    draw(c: Camera) {
      ctx.setTransform(c.ratio, 0, 0, c.ratio, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      const projected = scene.nodes.map((n) => project(n, c, scene.extent));
      ctx.beginPath();
      for (let i = 0; i < scene.edges.length; i += 2) {
        const a = scene.edges[i],
          b = scene.edges[i + 1];
        ctx.moveTo(projected[a].x, projected[a].y);
        ctx.lineTo(projected[b].x, projected[b].y);
      }
      ctx.strokeStyle = c.focus < 0 ? "#bcabed50" : "#bcabed24";
      ctx.stroke();
      const point = (i: number) => {
        const { x, y, perspective, depth } = projected[i];
        const radius =
          (scene.nodes.length > 500 ? 3 : 6) *
          perspective *
          Math.sqrt(c.zoom) *
          (i === c.focus ? 2.15 : 1);
        if (
          x < -radius ||
          x > c.width + radius ||
          y < -radius ||
          y > c.height + radius
        )
          return;
        ctx.globalAlpha = i === c.focus ? 1 : 0.78 + depth * 0.22;
        ctx.fillStyle = scene.nodes[i].color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      };
      for (let i = 0; i < projected.length; i++) if (i !== c.focus) point(i);
      if (c.focus >= 0) point(c.focus);
      ctx.globalAlpha = 1;
    },
    destroy() {},
  };
}
