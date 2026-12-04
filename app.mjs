const m=[];const t=[];const load=i=>t[i]??=m[i]();
m[0]=()=>{

const ADAPTER_INFO = Object.freeze({
name: 'prism-reference-shadow-webgl2',
version: '0.1.0',
threeJsAvailable: false,
dependencySource: 'none (zero-dependency original WebGL 2)',
limitation:
'Pinned Three.js is unavailable in the local repository/environment and external runtime downloads or installs are prohibited; using an original opt-in WebGL 2 reference shadow-map strip on the exact baseline mesh, camera, and directional light.',
});

const SUN_DIRECTION = Object.freeze([-0.55, 1.0, 0.35]);

const CAMERA_TARGET = Object.freeze([0.0, 0.12, 0.0]);

const SHADOW_PROFILES = Object.freeze({
efficient: Object.freeze({
name: 'efficient',
shadowMapSize: 512,
bias: 0.0022,
slopeBias: 0.0045,
ambientShadowFloor: 0.76,
}),
detailed: Object.freeze({
name: 'detailed',
shadowMapSize: 1024,
bias: 0.0016,
slopeBias: 0.0038,
ambientShadowFloor: 0.76,
}),
});

function normalize3(v) {
const len = Math.hypot(v[0], v[1], v[2]);
if (!len) throw new RangeError('Cannot normalize zero-length vector');
return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a, b) {
return [
a[1] * b[2] - a[2] * b[1],
a[2] * b[0] - a[0] * b[2],
a[0] * b[1] - a[1] * b[0],
];
}

function dot3(a, b) {
return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function buildLightMatrix(
sunDirection = SUN_DIRECTION,
{
target = CAMERA_TARGET,
distance = 2.8,
halfExtent = 1.55,
near = 0.2,
far = 6.0,
} = {},
) {
const toSun = normalize3(sunDirection);
const eye = [
target[0] + toSun[0] * distance,
target[1] + toSun[1] * distance,
target[2] + toSun[2] * distance,
];
const f = [-toSun[0], -toSun[1], -toSun[2]];
const upRef = Math.abs(f[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
const r = normalize3(cross3(f, upRef));
const u = cross3(r, f);

const tx = -dot3(r, eye);
const ty = -dot3(u, eye);
const tz = dot3(f, eye);

const sx = 1 / halfExtent;
const sy = 1 / halfExtent;
const sz = -2 / (far - near);
const oz = -(far + near) / (far - near);

return new Float32Array([
r[0] * sx, u[0] * sy, -f[0] * sz, 0,
r[1] * sx, u[1] * sy, -f[1] * sz, 0,
r[2] * sx, u[2] * sy, -f[2] * sz, 0,
tx * sx, ty * sy, tz * sz + oz, 1,
]);
}

function estimateGpuMemoryBytes({
vertexBytes = 0,
indexBytes = 0,
shadowEnabled = false,
shadowMapSize = SHADOW_PROFILES.detailed.shadowMapSize,
} = {}) {
const geometryBytes = Math.max(0, vertexBytes) + Math.max(0, indexBytes);
const shadowMapBytes = shadowEnabled ? shadowMapSize * shadowMapSize * 4 : 0;
return {
geometryBytes,
shadowMapBytes,
totalEstimatedGpuBytes: geometryBytes + shadowMapBytes,
drawCalls: shadowEnabled ? 2 : 1,
};
}

const parityVertexSource = `#version 300 es
layout(location=0) in vec4 v;
uniform vec3 eye; uniform float aspect;
out vec3 point; out float elevation; out float depth;
void main(){
  vec3 forward = normalize(vec3(0.,.12,0.)-eye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 delta = v.xyz-eye;
  depth=dot(delta,forward);
  point=v.xyz; elevation=v.w;
  float portraitFit=min(1.,aspect);
  gl_Position=vec4(dot(delta,right)*1.9*portraitFit/aspect,dot(delta,up)*1.9*portraitFit,1.02531646*depth-.20253165,depth);
}`;

const parityFragmentSource = `#version 300 es
precision highp float;
in vec3 point; in float elevation; in float depth;
out vec4 color;
void main(){
  vec3 n=normalize(cross(dFdx(point),dFdy(point)));
  n*=sign(n.y);
  float light=.57+.43*max(0.,dot(n,normalize(vec3(-.55,1.,.35))));
  vec3 grass=mix(vec3(.17,.35,.19),vec3(.38,.53,.29),smoothstep(.10,.33,elevation));
  vec3 rock=mix(vec3(.37,.34,.30),vec3(.72,.69,.60),smoothstep(.25,.55,elevation));
  vec3 land=mix(grass,rock,max(smoothstep(.28,.55,elevation),(1.-smoothstep(.23,.65,n.y))));
  land=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation))*light;
  vec3 sea=mix(vec3(.06,.17,.27),vec3(.10,.44,.48),smoothstep(-.42,0.,elevation));
  float ripple = sin(point.x*113.+sin(point.z*33.)*2.+point.z*47.);
  sea+=.024*ripple;
  vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));
  if(elevation>1.5){
    vec3 palette[6]=vec3[6](vec3(.84,.61,.39),vec3(.74,.74,.65),vec3(.87,.79,.55),vec3(.62,.67,.68),vec3(.91,.69,.51),vec3(.63,.54,.46));
    bool roof=elevation>9.;
    int index=clamp(int(floor(elevation+.5))-(roof?10:2),0,5);
    vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
    if(!gl_FrontFacing)normal=-normal;
    float lambert=.63+.37*abs(dot(normal,normalize(vec3(-.55,1.,.35))));
    result=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index])*lambert;
  }
  color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);
}`;

const shadowDepthVertexSource = `#version 300 es
layout(location=0) in vec4 v;
uniform mat4 lightMatrix;
void main(){
  gl_Position = lightMatrix * vec4(v.xyz, 1.0);
}`;

const shadowDepthFragmentSource = `#version 300 es
precision highp float;
void main(){}`;

const shadowMainVertexSource = `#version 300 es
layout(location=0) in vec4 v;
uniform vec3 eye;
uniform float aspect;
uniform mat4 lightMatrix;
out vec3 point;
out float elevation;
out float depth;
out vec3 lightCoord;
void main(){
  vec3 forward = normalize(vec3(0.,.12,0.)-eye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 delta = v.xyz-eye;
  depth=dot(delta,forward);
  point=v.xyz; elevation=v.w;
  vec4 lc = lightMatrix * vec4(v.xyz, 1.0);
  lightCoord = (lc.xyz / lc.w) * 0.5 + 0.5;
  float portraitFit=min(1.,aspect);
  gl_Position=vec4(dot(delta,right)*1.9*portraitFit/aspect,dot(delta,up)*1.9*portraitFit,1.02531646*depth-.20253165,depth);
}`;

const shadowMainFragmentSource = `#version 300 es
precision highp float;
in vec3 point;
in float elevation;
in float depth;
in vec3 lightCoord;
uniform sampler2D shadowMap;
uniform float shadowTexelSize;
uniform float shadowBias;
uniform float shadowSlopeBias;
uniform float ambientShadowFloor;
out vec4 color;

float sampleShadowVisibility(vec3 coord, float ndotl) {
  if (coord.x <= 0.0 || coord.x >= 1.0 || coord.y <= 0.0 || coord.y >= 1.0 || coord.z >= 1.0) {
    return 1.0;
  }
  float bias = max(shadowSlopeBias * (1.0 - max(0.0, ndotl)), shadowBias);
  float refDepth = coord.z - bias;
  float lit = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 uv = coord.xy + vec2(float(dx), float(dy)) * shadowTexelSize;
      float mapDepth = texture(shadowMap, uv).r;
      lit += (refDepth <= mapDepth) ? 1.0 : 0.0;
    }
  }
  return lit / 9.0;
}

void main(){
  vec3 sunDir = normalize(vec3(-.55,1.,.35));
  vec3 n=normalize(cross(dFdx(point),dFdy(point)));
  n*=sign(n.y);
  float landNdotL = max(0.,dot(n,sunDir));
  float landVis = sampleShadowVisibility(lightCoord, landNdotL);
  float light = .57 * mix(ambientShadowFloor, 1.0, landVis) + .43 * landNdotL * landVis;
  vec3 grass=mix(vec3(.17,.35,.19),vec3(.38,.53,.29),smoothstep(.10,.33,elevation));
  vec3 rock=mix(vec3(.37,.34,.30),vec3(.72,.69,.60),smoothstep(.25,.55,elevation));
  vec3 land=mix(grass,rock,max(smoothstep(.28,.55,elevation),(1.-smoothstep(.23,.65,n.y))));
  land=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation))*light;
  vec3 sea=mix(vec3(.06,.17,.27),vec3(.10,.44,.48),smoothstep(-.42,0.,elevation));
  float ripple = sin(point.x*113.+sin(point.z*33.)*2.+point.z*47.);
  sea+=.024*ripple;
  float shoreShadow = mix(1.0, mix(0.84, 1.0, landVis), smoothstep(-.16, 0.0, elevation));
  sea *= shoreShadow;
  vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));
  if(elevation>1.5){
    vec3 palette[6]=vec3[6](vec3(.84,.61,.39),vec3(.74,.74,.65),vec3(.87,.79,.55),vec3(.62,.67,.68),vec3(.91,.69,.51),vec3(.63,.54,.46));
    bool roof=elevation>9.;
    int index=clamp(int(floor(elevation+.5))-(roof?10:2),0,5);
    vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
    if(!gl_FrontFacing)normal=-normal;
    float bNdotL = abs(dot(normal,sunDir));
    float bVis = sampleShadowVisibility(lightCoord, bNdotL);
    float lambert = .63 * mix(ambientShadowFloor, 1.0, bVis) + .37 * bNdotL * bVis;
    result=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index])*lambert;
  }
  color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);
}`;

function compileShader(gl, type, source) {
const sh = gl.createShader(type);
if (!sh) throw Error('WebGL could not allocate a shader');
gl.shaderSource(sh, source);
gl.compileShader(sh);
if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
const err = gl.getShaderInfoLog(sh);
gl.deleteShader(sh);
throw Error(err || 'Shader compilation failed');
}
return sh;
}

function createProgram(gl, vsSource, fsSource) {
const p = gl.createProgram();
if (!p) throw Error('WebGL could not allocate a program');
const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
gl.attachShader(p, vs);
gl.attachShader(p, fs);
gl.linkProgram(p);
gl.deleteShader(vs);
gl.deleteShader(fs);
if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
const err = gl.getProgramInfoLog(p);
gl.deleteProgram(p);
throw Error(err || 'WebGL link failed');
}
return p;
}

function resolveProfile(profileName, shadowMapSizeOverride) {
const base = SHADOW_PROFILES[profileName] || SHADOW_PROFILES.detailed;
if (shadowMapSizeOverride === undefined) return base;
if (!Number.isInteger(shadowMapSizeOverride) || shadowMapSizeOverride < 128 || shadowMapSizeOverride > 2048) {
throw new RangeError('shadowMapSize must be an integer in [128, 2048]');
}
return Object.freeze({ ...base, shadowMapSize: shadowMapSizeOverride });
}

function createReferenceShadowRenderer(canvas, options = {}) {
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
if (!gl) throw Error('This browser did not provide WebGL 2.');

const parityProgram = createProgram(gl, parityVertexSource, parityFragmentSource);
const shadowDepthProgram = createProgram(gl, shadowDepthVertexSource, shadowDepthFragmentSource);
const shadowMainProgram = createProgram(gl, shadowMainVertexSource, shadowMainFragmentSource);

const vao = gl.createVertexArray();
const vb = gl.createBuffer();
const ib = gl.createBuffer();
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.enable(gl.DEPTH_TEST);
gl.clearColor(0.37, 0.54, 0.62, 1);

const parityLoc = {
eye: gl.getUniformLocation(parityProgram, 'eye'),
aspect: gl.getUniformLocation(parityProgram, 'aspect'),
};
const depthLoc = {
lightMatrix: gl.getUniformLocation(shadowDepthProgram, 'lightMatrix'),
};
const shadowMainLoc = {
eye: gl.getUniformLocation(shadowMainProgram, 'eye'),
aspect: gl.getUniformLocation(shadowMainProgram, 'aspect'),
lightMatrix: gl.getUniformLocation(shadowMainProgram, 'lightMatrix'),
shadowMap: gl.getUniformLocation(shadowMainProgram, 'shadowMap'),
shadowTexelSize: gl.getUniformLocation(shadowMainProgram, 'shadowTexelSize'),
shadowBias: gl.getUniformLocation(shadowMainProgram, 'shadowBias'),
shadowSlopeBias: gl.getUniformLocation(shadowMainProgram, 'shadowSlopeBias'),
ambientShadowFloor: gl.getUniformLocation(shadowMainProgram, 'ambientShadowFloor'),
};

const lightMatrix = buildLightMatrix(SUN_DIRECTION);
let profile = resolveProfile(options.profile || 'detailed', options.shadowMapSize);
let shadowsEnabled = Boolean(options.shadows);
let shadowFbo = null;
let shadowTexture = null;
let allocatedShadowSize = 0;
let shadowDepthDirty = true;
let shadowPassCount = 0;
let lastFrameShadowPass = false;
let lastFrameDrawCalls = 0;

let indexCount = 0;
let vertexBytes = 0;
let indexBytes = 0;
let disposed = false;

function releaseShadowTargets() {
if (shadowFbo) {
gl.deleteFramebuffer(shadowFbo);
shadowFbo = null;
}
if (shadowTexture) {
gl.deleteTexture(shadowTexture);
shadowTexture = null;
}
allocatedShadowSize = 0;
shadowDepthDirty = true;
}

function ensureShadowTargets() {
const size = profile.shadowMapSize;
if (shadowFbo && shadowTexture && allocatedShadowSize === size) return true;
releaseShadowTargets();
const tex = gl.createTexture();
const fbo = gl.createFramebuffer();
if (!tex || !fbo) {
if (tex) gl.deleteTexture(tex);
if (fbo) gl.deleteFramebuffer(fbo);
return false;
}
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
gl.drawBuffers([gl.NONE]);
gl.readBuffer(gl.NONE);
const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
gl.bindTexture(gl.TEXTURE_2D, null);
if (status !== gl.FRAMEBUFFER_COMPLETE) {
gl.deleteFramebuffer(fbo);
gl.deleteTexture(tex);
return false;
}
shadowTexture = tex;
shadowFbo = fbo;
allocatedShadowSize = size;
shadowDepthDirty = true;
return true;
}

if (shadowsEnabled) {
ensureShadowTargets();
}

return {
setMesh({ vertices, indices }) {
shadowDepthDirty = true;
if (disposed || gl.isContextLost()) return;
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
indexCount = indices.length;
vertexBytes = vertices.byteLength;
indexBytes = indices.byteLength;
},

setShadows(enabled) {
const next = Boolean(enabled);
if (next === shadowsEnabled) return;
shadowsEnabled = next;
if (disposed || gl.isContextLost()) {
shadowDepthDirty = true;
return;
}
if (shadowsEnabled) ensureShadowTargets();
else releaseShadowTargets();
},

getShadows() {
return shadowsEnabled;
},

setProfile(profileName, shadowMapSizeOverride) {
profile = resolveProfile(profileName, shadowMapSizeOverride);
shadowDepthDirty = true;
if (!disposed && !gl.isContextLost() && shadowsEnabled) {
ensureShadowTargets();
}
},

draw(cameraXyz) {
if (disposed) return false;
if (gl.isContextLost()) {
shadowDepthDirty = true;
return false;
}
gl.bindVertexArray(vao);

if (!shadowsEnabled) {
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
gl.viewport(0, 0, canvas.width, canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
gl.useProgram(parityProgram);
gl.uniform3fv(parityLoc.eye, cameraXyz);
gl.uniform1f(parityLoc.aspect, canvas.width / canvas.height);
gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
lastFrameShadowPass = false;
lastFrameDrawCalls = 1;
return gl.getError() === gl.NO_ERROR;
}

if (!ensureShadowTargets()) return false;

let ranShadowPass = false;
if (shadowDepthDirty) {
gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
gl.viewport(0, 0, allocatedShadowSize, allocatedShadowSize);
gl.colorMask(false, false, false, false);
gl.enable(gl.POLYGON_OFFSET_FILL);
gl.polygonOffset(2.0, 4.0);
gl.clear(gl.DEPTH_BUFFER_BIT);
gl.useProgram(shadowDepthProgram);
gl.uniformMatrix4fv(depthLoc.lightMatrix, false, lightMatrix);
gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
gl.disable(gl.POLYGON_OFFSET_FILL);
gl.colorMask(true, true, true, true);
shadowPassCount += 1;
ranShadowPass = true;
}

gl.bindFramebuffer(gl.FRAMEBUFFER, null);
gl.viewport(0, 0, canvas.width, canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
gl.useProgram(shadowMainProgram);
gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, shadowTexture);
gl.uniform3fv(shadowMainLoc.eye, cameraXyz);
gl.uniform1f(shadowMainLoc.aspect, canvas.width / canvas.height);
gl.uniformMatrix4fv(shadowMainLoc.lightMatrix, false, lightMatrix);
gl.uniform1i(shadowMainLoc.shadowMap, 0);
gl.uniform1f(shadowMainLoc.shadowTexelSize, 1.0 / allocatedShadowSize);
gl.uniform1f(shadowMainLoc.shadowBias, profile.bias);
gl.uniform1f(shadowMainLoc.shadowSlopeBias, profile.slopeBias);
gl.uniform1f(shadowMainLoc.ambientShadowFloor, profile.ambientShadowFloor);
gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
gl.bindTexture(gl.TEXTURE_2D, null);

lastFrameShadowPass = ranShadowPass;
lastFrameDrawCalls = ranShadowPass ? 2 : 1;
const ok = gl.getError() === gl.NO_ERROR;
if (ranShadowPass) shadowDepthDirty = !ok;
return ok;
},

getStats() {
const budget = estimateGpuMemoryBytes({
vertexBytes,
indexBytes,
shadowEnabled: shadowsEnabled,
shadowMapSize: profile.shadowMapSize,
});
return {
adapter: ADAPTER_INFO.name,
mode: shadowsEnabled ? 'shadow-map' : 'parity',
shadows: shadowsEnabled,
profile: profile.name,
shadowMapSize: shadowsEnabled ? profile.shadowMapSize : 0,
triangles: indexCount / 3,
...budget,
shadowDepthDirty,
shadowPassCount,
lastFrameShadowPass,
lastFrameDrawCalls,
};
},

dispose() {
if (disposed) return;
disposed = true;
releaseShadowTargets();
gl.deleteBuffer(vb);
gl.deleteBuffer(ib);
gl.deleteVertexArray(vao);
gl.deleteProgram(parityProgram);
gl.deleteProgram(shadowDepthProgram);
gl.deleteProgram(shadowMainProgram);
},
};
}
return {ADAPTER_INFO,SUN_DIRECTION,CAMERA_TARGET,SHADOW_PROFILES,buildLightMatrix,estimateGpuMemoryBytes,createReferenceShadowRenderer};
};
m[1]=async ()=>{
const {createTerrainMesh}=load(2);
const {createRenderer}=load(7);
const {createSettlement}=load(5);
const {addSettlementControl}=load(15);

const canvas=document.querySelector('canvas'),status=document.querySelector('#status'),quality=document.querySelector('#quality'),settlementButton=document.querySelector('#settlement');
const params=new URLSearchParams(location.search);
const lightingLab=params.get('lighting')==='1';
const instances=!lightingLab&&params.get('instances')==='1';
const shadowMode=!lightingLab&&!instances&&params.get('shadows')==='1';
const composedWorld=!lightingLab&&!instances&&!shadowMode&&params.get('world')==='1';
const vegetation=composedWorld||(!lightingLab&&!instances&&!shadowMode&&params.get('vegetation')==='1');
const waterMode=composedWorld||(!lightingLab&&!instances&&!shadowMode&&!vegetation&&params.get('water')==='1');
const instanceModule=instances?await Promise.resolve(load(8)):null;
const shadowModule=shadowMode?await Promise.resolve(load(0)):null;
const vegetationModule=vegetation?await Promise.resolve(load(12)):null;
const waterModule=waterMode?await Promise.resolve(load(14)):null;
let waterEnabled=waterMode;
let shadowsEnabled=shadowMode;
const shadowProfile=()=>quality.value==='48'?'efficient':'detailed';
const suns=[[-.55,1,.35],[.9,.23,-.47]];
let lightPreset=0,lightButton;
const seed=2026,camera={yaw:.65,pitch:.70,radius:3.15};
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
let renderer,mesh,frame=0,lost=false,frames=0,settlement=false,props,instancePacket,vegetationLayout,vegetationPacket,vegetationTerrain;
function syncInstances(){
if(!instances||!renderer)return;
if(settlement)instancePacket??=instanceModule.createInstanceLayout(createSettlement(seed).props);
renderer.setSettlement(settlement?instancePacket:null);
}
function selectionMesh(){
const base=vegetation?vegetationTerrain:createTerrainMesh(seed,Number(quality.value));
if(!settlement||instances)return base;
props??=createSettlement(seed).props;
return addSettlementControl(base,props);
}
const fingers=new Map();
function request(){if(!frame&&!lost&&renderer)frame=requestAnimationFrame(draw);}
function draw(){
frame=0;
if(instances)renderer.resize(canvas.clientWidth,canvas.clientHeight,devicePixelRatio||1,quality.value);
else{
const scale=Math.min(devicePixelRatio||1,quality.value==='48'?1.15:1.6);
const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}
}
const r=camera.radius, flat=r*Math.cos(camera.pitch);
const ok=renderer.draw([flat*Math.cos(camera.yaw),r*Math.sin(camera.pitch),flat*Math.sin(camera.yaw)]);
if(ok){
canvas.dataset.frames=String(++frames);
status.textContent=`WebGL 2 · ${mesh.indices.length/3+(renderer.settlementTriangles??0)+(renderer.vegetationTriangles??0)} triangles · Seed ${seed}`;
}else status.textContent='WebGL did not complete the frame.';
}
function groundForest(){
const cells=Number(quality.value);
vegetationTerrain=createTerrainMesh(seed,cells);
vegetationPacket=vegetationModule.groundVegetationPacket(vegetationLayout,vegetationTerrain,cells);
}
function setup(){
try{
if(instances)renderer=instanceModule.createInstanceDemoRenderer(canvas);
else if(shadowMode)renderer=shadowModule.createReferenceShadowRenderer(canvas,{shadows:shadowsEnabled,profile:shadowProfile()});
else if(vegetation){
props??=createSettlement(seed).props;
vegetationLayout??=vegetationModule.createVegetationPacket(seed,props);
if(!vegetationPacket)groundForest();
mesh??=vegetationTerrain;
renderer=vegetationModule.createVegetationRenderer(canvas,vegetationPacket,
composedWorld?target=>waterModule.createWaterDemoRenderer(target,waterEnabled):undefined);
}else if(waterMode)renderer=waterModule.createWaterDemoRenderer(canvas,waterEnabled);
else renderer=createRenderer(canvas,{lighting:lightingLab});
if(lightingLab)renderer.setSun(suns[lightPreset]);
if(!mesh)mesh=createTerrainMesh(seed,Number(quality.value));
renderer.setMesh(mesh);
syncInstances();
request();
}catch(e){status.textContent=e instanceof Error?e.message:String(e);}
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;if(instances||vegetation||waterMode)renderer?.dispose();renderer=undefined;cancelAnimationFrame(frame);frame=0;status.textContent='Graphics paused. Waiting for recovery…';});
canvas.addEventListener('webglcontextrestored',()=>{lost=false;setup();});
quality.addEventListener('change',()=>{
if(vegetation){
groundForest();
renderer?.updateGround(vegetationPacket);
}
mesh=selectionMesh();
if(shadowMode)renderer?.setProfile(shadowProfile());
renderer?.setMesh(mesh);
request();
});
function rotate(x,y=0){camera.yaw+=x;camera.pitch=clamp(camera.pitch+y,.19,1.36);request();}
function zoom(f){camera.radius=clamp(camera.radius*f,1.15,5.2);request();}
const distance=()=>{const [a,b]=[...fingers.values()];return a&&b?Math.hypot(a[0]-b[0],a[1]-b[1]):0;};
canvas.addEventListener('pointerdown',e=>{if(fingers.size>=2)return;canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,[e.clientX,e.clientY]);});
canvas.addEventListener('pointermove',e=>{const p=fingers.get(e.pointerId);if(!p)return;const prev=distance();fingers.set(e.pointerId,[e.clientX,e.clientY]);if(fingers.size===1)rotate((e.clientX-p[0])*.008,(e.clientY-p[1])*.006);else{const now=distance();if(prev>1&&now>1)zoom(prev/now);}});
for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>fingers.delete(e.pointerId));
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-130,130)*.002));},{passive:false});
settlementButton.addEventListener('click',()=>{
if(instances){
settlement=!settlement;
try{syncInstances();}
catch(error){
settlement=!settlement;
status.textContent=error instanceof Error?error.message:String(error);
return;
}
}else{
settlement=!settlement;
mesh=selectionMesh();
renderer?.setMesh(mesh);
}
settlementButton.setAttribute('aria-pressed',String(settlement));
request();
});
if(instances||shadowMode||vegetation||waterMode)window.addEventListener('pagehide',event=>{
if(!event.persisted){
cancelAnimationFrame(frame);
renderer?.dispose();
}
});
const actions={left:()=>rotate(-.15),right:()=>rotate(.15),in:()=>zoom(.88),out:()=>zoom(1.14)};
for(const [id,fn] of Object.entries(actions))document.getElementById(id).addEventListener('click',fn);
canvas.addEventListener('keydown',e=>{const fn={ArrowLeft:actions.left,ArrowRight:actions.right,ArrowUp:()=>rotate(0,.10),ArrowDown:()=>rotate(0,-.10),'+':actions.in,'=':actions.in,'-':actions.out}[e.key];if(fn){e.preventDefault();fn();}});
if(lightingLab){
lightButton=document.createElement('button');
lightButton.type='button';
lightButton.textContent='Low sun';
lightButton.setAttribute('aria-pressed','false');
lightButton.addEventListener('click',()=>{
lightPreset=1-lightPreset;
lightButton.setAttribute('aria-pressed',String(lightPreset===1));
renderer?.setSun(suns[lightPreset]);
request();
});
document.querySelector('nav').append(lightButton);
}
if(shadowMode){
const shadowButton=document.createElement('button');
shadowButton.type='button';
shadowButton.textContent='Shadows';
shadowButton.setAttribute('aria-pressed',String(shadowsEnabled));
shadowButton.addEventListener('click',()=>{
shadowsEnabled=!shadowsEnabled;
shadowButton.setAttribute('aria-pressed',String(shadowsEnabled));
renderer?.setShadows(shadowsEnabled);
request();
});
document.querySelector('nav').append(shadowButton);
}
if(waterMode){
const waterButton=document.createElement('button');
waterButton.type='button';
waterButton.textContent='Water detail';
waterButton.setAttribute('aria-pressed',String(waterEnabled));
waterButton.addEventListener('click',()=>{
waterEnabled=!waterEnabled;
waterButton.setAttribute('aria-pressed',String(waterEnabled));
renderer?.setWater(waterEnabled);
request();
});
document.querySelector('nav').append(waterButton);
}
new ResizeObserver(request).observe(canvas);
setup();
return {};
};
m[2]=()=>{
const {heightAt, terrainY}=load(16);

function createTerrainMesh(seed, cells) {
if (!Number.isInteger(cells) || cells < 2 || cells > 128) throw new RangeError('cells must be 2–128');
const edge = cells + 1;
const vertices = new Float32Array(edge * edge * 4);
const indices = new Uint16Array(cells * cells * 6);
let v = 0, i = 0;
for (let j = 0; j <= cells; j++) for (let k = 0; k <= cells; k++) {
const x = 2*k/cells-1, z = 2*j/cells-1, h = heightAt(seed,x,z);
vertices[v++] = x; vertices[v++] = terrainY(h); vertices[v++] = z; vertices[v++] = h;
if (j < cells && k < cells) {
const a = j*edge+k, b = a+edge;
indices[i++] = a; indices[i++] = b; indices[i++] = a+1;
indices[i++] = a+1; indices[i++] = b; indices[i++] = b+1;
}
}
return {vertices, indices};
}
return {createTerrainMesh};
};
m[3]=()=>{
const INSTANCE_STRIDE = 8;
const INSTANCE_FIELDS = Object.freeze(['x', 'y', 'z', 'rotationY', 'scaleX', 'scaleY', 'scaleZ', 'palette']);

function buildInstanceBatches(props) {
const groups = new Map();
for (const prop of props) {
const key = `${prop.massing}.${prop.roof}.${prop.floors}`;
let group = groups.get(key);
if (!group) {
group = { key, prototype: Object.freeze({ massing: prop.massing, roof: prop.roof, floors: prop.floors }), indices: [] };
groups.set(key, group);
}
group.indices.push(prop.index);
}

const byIndex = new Map(props.map(prop => [prop.index, prop]));
return Object.freeze([...groups.values()].map(group => {
const data = new Float32Array(group.indices.length * INSTANCE_STRIDE);
group.indices.forEach((propIndex, i) => {
const prop = byIndex.get(propIndex);
const o = i * INSTANCE_STRIDE;
data[o] = prop.x;
data[o + 1] = prop.baseY;
data[o + 2] = prop.z;
data[o + 3] = prop.rotationY;
data[o + 4] = prop.width;
data[o + 5] = prop.height;
data[o + 6] = prop.depth;
data[o + 7] = prop.palette;
});
return Object.freeze({
key: group.key,
prototype: group.prototype,
count: group.indices.length,
indices: Object.freeze(group.indices.slice()),
data,
});
}));
}
return {INSTANCE_STRIDE,INSTANCE_FIELDS,buildInstanceBatches};
};
m[4]=()=>{
const {FLOOR_HEIGHT, ROOF_RISE}=load(5);
const {buildInstanceBatches}=load(3);
const {ROOF_TEMPLATE, TEMPLATE_NAMES, TEMPLATES}=load(6);

const RECORD_FIELDS = Object.freeze(['x', 'y', 'z', 'rotationY', 'width', 'depth', 'bodyHeight', 'roofRise', 'palette']);
const RECORD_STRIDE = RECORD_FIELDS.length;
const VERTEX_FLOATS = 6; // position + normal in templates
const BYTES_PER_EXPANDED_VERTEX = VERTEX_FLOATS * 4;

function instanceTransform(prop) {
return Object.freeze({
x: prop.x,
y: prop.baseY,
z: prop.z,
rotationY: prop.rotationY,
width: prop.width,
depth: prop.depth,
bodyHeight: prop.floors * FLOOR_HEIGHT,
roofRise: ROOF_RISE[prop.roof] * Math.min(prop.width, prop.depth),
palette: prop.palette,
});
}

function buildTemplateBatches(props) {
const byIndex = new Map(props.map(prop => [prop.index, prop]));
return Object.freeze(buildInstanceBatches(props).map(batch => {
const records = new Float32Array(batch.count * RECORD_STRIDE);
batch.indices.forEach((propIndex, i) => {
const t = instanceTransform(byIndex.get(propIndex));
RECORD_FIELDS.forEach((field, k) => { records[i * RECORD_STRIDE + k] = t[field]; });
});
return Object.freeze({
key: batch.key,
bodyTemplate: 'body',
roofTemplate: ROOF_TEMPLATE[batch.prototype.roof],
count: batch.count,
indices: batch.indices,
records,
});
}));
}

function expandProp(prop, templates = TEMPLATES) {
const t = instanceTransform(prop);
const parts = [
{ template: templates.body, originY: t.y, sy: t.bodyHeight },
{ template: templates[ROOF_TEMPLATE[prop.roof]], originY: t.y + t.bodyHeight, sy: t.roofRise },
];
const c = Math.cos(t.rotationY);
const s = Math.sin(t.rotationY);
const positions = [];
const normals = [];
const indices = [];
const slots = [];
for (const { template, originY, sy } of parts) {
const base = positions.length / 3;
const v = template.vertices;
for (let i = 0; i < v.length; i += VERTEX_FLOATS) {
const lx = v[i] * t.width;
const ly = v[i + 1] * sy;
const lz = v[i + 2] * t.depth;
positions.push(c * lx + s * lz + t.x, ly + originY, -s * lx + c * lz + t.z);
const nx = t.width === 0 ? v[i + 3] : v[i + 3] / t.width;
const ny = sy === 0 ? v[i + 4] : v[i + 4] / sy;
const nz = t.depth === 0 ? v[i + 5] : v[i + 5] / t.depth;
const len = Math.hypot(nx, ny, nz);
const ux = nx / len;
const uy = ny / len;
const uz = nz / len;
normals.push(c * ux + s * uz, uy, -s * ux + c * uz);
}
for (const index of template.indices) indices.push(base + index);
slots.push(...template.slots);
}
return {
positions: Float32Array.from(positions),
normals: Float32Array.from(normals),
indices: Uint16Array.from(indices),
slots: Uint8Array.from(slots),
};
}

function measureTransport(props, templates = TEMPLATES) {
let expandedVertices = 0;
let expandedIndices = 0;
let expandedTriangles = 0;
for (const prop of props) {
const e = expandProp(prop, templates);
expandedVertices += e.positions.length / 3;
expandedIndices += e.indices.length;
expandedTriangles += e.slots.length;
}
const expandedBytes = expandedVertices * BYTES_PER_EXPANDED_VERTEX + expandedIndices * 2 + expandedTriangles;

let templateBytes = 0;
for (const name of TEMPLATE_NAMES) {
const t = templates[name];
templateBytes += t.vertices.byteLength + t.indices.byteLength + t.slots.byteLength;
}
const batches = buildTemplateBatches(props);
const recordBytes = props.length * RECORD_STRIDE * 4;
return Object.freeze({
props: props.length,
expanded: Object.freeze({ bytes: expandedBytes, vertices: expandedVertices, indices: expandedIndices, drawGroups: 1 }),
instanced: Object.freeze({
bytes: templateBytes + recordBytes,
templateBytes,
recordBytes,
batches: batches.length,
drawGroups: batches.length * 2,
}),
naivePerPropDraws: props.length * 2,
});
}

function packSettlement(props, templates = TEMPLATES) {
const parts = [];
let offset = 0;
const place = typed => {
offset += (4 - (offset % 4)) % 4;
const entry = Object.freeze({ offset, byteLength: typed.byteLength });
parts.push({ offset, typed });
offset += typed.byteLength;
return entry;
};

const sections = { templates: {}, batches: [] };
for (const name of TEMPLATE_NAMES) {
const t = templates[name];
sections.templates[name] = Object.freeze({
vertices: place(t.vertices),
indices: place(t.indices),
slots: place(t.slots),
});
}
for (const batch of buildTemplateBatches(props)) {
sections.batches.push(Object.freeze({ key: batch.key, count: batch.count, records: place(batch.records) }));
}

const byteLength = offset + ((4 - (offset % 4)) % 4);
const backing = new Uint8Array(byteLength);
for (const { offset: at, typed } of parts) {
backing.set(new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), at);
}
return Object.freeze({ buffer: backing.buffer, byteLength, sections: Object.freeze(sections) });
}
return {RECORD_FIELDS,RECORD_STRIDE,instanceTransform,buildTemplateBatches,expandProp,measureTransport,packSettlement};
};
m[5]=()=>{
const {heightAt, terrainY}=load(16);

const SETTLEMENT_GENERATOR_VERSION = 'coastal-settlement-v1';
const PROP_LIMIT = 249;
const DOMAIN = 0.8;
const LOT_MARGIN = 0.008;

const SHORE_CLEARANCE = 0.06;
const MAX_FOOTPRINT_SLOPE = 0.03;
const FLOOR_HEIGHT = 0.014;
const MAX_ATTEMPTS_PER_PROP = 60;
const PALETTE_COUNT = 6;
const QUARTER_TURN = Math.PI / 2;

const ROOF_RISE = Object.freeze({ gable: 0.5, hip: 0.35, pyramid: 0.6, flat: 0 });

const MASSINGS = Object.freeze({
cottage: { width: [0.018, 0.026], depth: [0.014, 0.02], floors: [1, 2], roofs: ['gable', 'hip'] },
hall: { width: [0.028, 0.036], depth: [0.016, 0.022], floors: [1, 2], roofs: ['gable', 'hip'] },
tower: { width: [0.012, 0.016], depth: [0.012, 0.016], floors: [2, 3], roofs: ['pyramid', 'flat'] },
shed: { width: [0.02, 0.03], depth: [0.012, 0.016], floors: [1, 1], roofs: ['flat'] },
});
const MASSING_KEYS = Object.freeze(Object.keys(MASSINGS));
const SAMPLE_OFFSETS = Object.freeze([[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]);

function emptySettlement(seed) {
assertSeed(seed);
return Object.freeze({
version: SETTLEMENT_GENERATOR_VERSION,
seed,
cursor: 0,
requested: 0,
props: Object.freeze([]),
complete: true,
});
}

function createSettlement(seed, count = PROP_LIMIT) {
return extendSettlement(emptySettlement(seed), count);
}

function extendSettlement(state, count) {
assertState(state);
if (!Number.isInteger(count) || count < 0 || count > PROP_LIMIT) {
throw new RangeError(`count must be an integer in [0, ${PROP_LIMIT}]`);
}
if (count < state.props.length) {
throw new RangeError('count cannot shrink a layout; slice props instead');
}

const props = state.props.slice();
let cursor = state.cursor;
const budgetEnd = cursor + (count - props.length) * MAX_ATTEMPTS_PER_PROP;
while (props.length < count && cursor < budgetEnd) {
const candidate = drawCandidate(state.seed, cursor);
cursor += 1;
const prop = admit(candidate, state.seed, props);
if (prop) props.push(prop);
}

return Object.freeze({
version: SETTLEMENT_GENERATOR_VERSION,
seed: state.seed,
cursor,
requested: count,
props: Object.freeze(props),
complete: props.length === count,
});
}

function summarizeSettlement(props) {
const styles = new Map();
const massings = new Set();
const palettes = new Set();
const rotations = new Set();
for (const prop of props) {
styles.set(prop.style, (styles.get(prop.style) ?? 0) + 1);
massings.add(prop.massing);
palettes.add(prop.palette);
rotations.add(prop.rotation);
}
let largest = 0;
for (const n of styles.values()) largest = Math.max(largest, n);
return Object.freeze({
count: props.length,
distinctStyles: styles.size,
distinctMassings: massings.size,
distinctPalettes: palettes.size,
distinctRotations: rotations.size,
largestStyleShare: props.length ? largest / props.length : 0,
});
}

function admit(candidate, seed, props) {
const { x, z, lot } = candidate;
if (x - lot.hx < -DOMAIN || x + lot.hx > DOMAIN || z - lot.hz < -DOMAIN || z + lot.hz > DOMAIN) {
return null;
}

let min = Infinity;
let max = -Infinity;
for (const [sx, sz] of SAMPLE_OFFSETS) {
const h = heightAt(seed, x + sx * lot.hx, z + sz * lot.hz);
if (h < min) min = h;
if (h > max) max = h;
}
if (min < SHORE_CLEARANCE || max - min > MAX_FOOTPRINT_SLOPE) return null;

for (const other of props) {
if (Math.abs(other.x - x) < other.lot.hx + lot.hx && Math.abs(other.z - z) < other.lot.hz + lot.hz) {
return null;
}
}

return Object.freeze({
index: props.length,
style: `${candidate.massing}.${candidate.roof}.${candidate.floors}`,
massing: candidate.massing,
roof: candidate.roof,
floors: candidate.floors,
palette: candidate.palette,
rotation: candidate.rotation,
rotationY: candidate.rotation * QUARTER_TURN,
x,
z,
baseY: terrainY(heightAt(seed, x, z)),
ground: Object.freeze({ min, max }),
width: candidate.width,
depth: candidate.depth,
extent: Object.freeze({ x: candidate.extentX, z: candidate.extentZ }),
height: candidate.height,
lot: Object.freeze({ hx: lot.hx, hz: lot.hz }),
});
}

function drawCandidate(seed, k) {
const massing = MASSING_KEYS[pick(seed, k, 0, MASSING_KEYS.length)];
const spec = MASSINGS[massing];
const width = lerp(spec.width, unit(seed, k, 1));
const depth = lerp(spec.depth, unit(seed, k, 2));
const floors = spec.floors[0] + pick(seed, k, 3, spec.floors[1] - spec.floors[0] + 1);
const roof = spec.roofs[pick(seed, k, 4, spec.roofs.length)];
const rotation = pick(seed, k, 5, 4);
const x = lerp([-DOMAIN, DOMAIN], unit(seed, k, 6));
const z = lerp([-DOMAIN, DOMAIN], unit(seed, k, 7));
const palette = pick(seed, k, 8, PALETTE_COUNT);

const quarterOdd = rotation % 2 === 1;
const extentX = quarterOdd ? depth : width;
const extentZ = quarterOdd ? width : depth;
return {
massing,
roof,
floors,
width,
depth,
rotation,
x,
z,
palette,
extentX,
extentZ,
lot: { hx: extentX / 2 + LOT_MARGIN / 2, hz: extentZ / 2 + LOT_MARGIN / 2 },
height: floors * FLOOR_HEIGHT + ROOF_RISE[roof] * Math.min(width, depth),
};
}

function unit(seed, k, channel) {
return mix(mix(seed ^ Math.imul(k + 1, 0x9e3779b1)) ^ Math.imul(channel + 1, 0x85ebca6b)) / 4294967296;
}

function mix(value) {
let n = value;
n ^= n >>> 16;
n = Math.imul(n, 0x7feb352d);
n ^= n >>> 15;
n = Math.imul(n, 0x846ca68b);
return (n ^ (n >>> 16)) >>> 0;
}

function pick(seed, k, channel, n) {
return Math.min(n - 1, Math.floor(unit(seed, k, channel) * n));
}

function lerp([a, b], t) {
return a + (b - a) * t;
}

function assertSeed(seed) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
}

function assertState(state) {
if (!state || state.version !== SETTLEMENT_GENERATOR_VERSION || !Array.isArray(state.props)) {
throw new TypeError('state must be a settlement layout of this generator version');
}
assertSeed(state.seed);
}
return {SETTLEMENT_GENERATOR_VERSION,PROP_LIMIT,DOMAIN,LOT_MARGIN,FLOOR_HEIGHT,ROOF_RISE,emptySettlement,createSettlement,extendSettlement,summarizeSettlement};
};
m[6]=()=>{

const TEMPLATE_ORIGIN = 'footprint-centre-ground';
const TEMPLATE_EXTENT = Object.freeze({ x: 1, y: 1, z: 1 });
const WALL_SLOT = 0;
const ROOF_SLOT = 1;
const TEMPLATE_NAMES = Object.freeze(['body', 'gable', 'hip', 'pyramid', 'flat']);
const ROOF_TEMPLATE = Object.freeze({ gable: 'gable', hip: 'hip', pyramid: 'pyramid', flat: 'flat' });

const h = 0.5;

const WALL_FACES = [
{ corners: [[h, 0, -h], [h, 0, h], [h, 1, h], [h, 1, -h]], hint: [1, 0, 0], slot: WALL_SLOT },
{ corners: [[-h, 0, h], [-h, 0, -h], [-h, 1, -h], [-h, 1, h]], hint: [-1, 0, 0], slot: WALL_SLOT },
{ corners: [[h, 0, h], [-h, 0, h], [-h, 1, h], [h, 1, h]], hint: [0, 0, 1], slot: WALL_SLOT },
{ corners: [[-h, 0, -h], [h, 0, -h], [h, 1, -h], [-h, 1, -h]], hint: [0, 0, -1], slot: WALL_SLOT },
];

const ROOF_FACES = {
gable: [
{ corners: [[-h, 0, -h], [h, 0, -h], [h, 1, 0], [-h, 1, 0]], hint: [0, 1, -1], slot: ROOF_SLOT },
{ corners: [[h, 0, h], [-h, 0, h], [-h, 1, 0], [h, 1, 0]], hint: [0, 1, 1], slot: ROOF_SLOT },
{ corners: [[h, 0, -h], [h, 0, h], [h, 1, 0]], hint: [1, 0, 0], slot: WALL_SLOT },
{ corners: [[-h, 0, h], [-h, 0, -h], [-h, 1, 0]], hint: [-1, 0, 0], slot: WALL_SLOT },
],
hip: [
{ corners: [[-h, 0, -h], [h, 0, -h], [0.25, 1, 0], [-0.25, 1, 0]], hint: [0, 1, -1], slot: ROOF_SLOT },
{ corners: [[h, 0, h], [-h, 0, h], [-0.25, 1, 0], [0.25, 1, 0]], hint: [0, 1, 1], slot: ROOF_SLOT },
{ corners: [[h, 0, -h], [h, 0, h], [0.25, 1, 0]], hint: [1, 0, 0], slot: ROOF_SLOT },
{ corners: [[-h, 0, h], [-h, 0, -h], [-0.25, 1, 0]], hint: [-1, 0, 0], slot: ROOF_SLOT },
],
pyramid: [
{ corners: [[-h, 0, -h], [h, 0, -h], [0, 1, 0]], hint: [0, 1, -1], slot: ROOF_SLOT },
{ corners: [[h, 0, -h], [h, 0, h], [0, 1, 0]], hint: [1, 1, 0], slot: ROOF_SLOT },
{ corners: [[h, 0, h], [-h, 0, h], [0, 1, 0]], hint: [0, 1, 1], slot: ROOF_SLOT },
{ corners: [[-h, 0, h], [-h, 0, -h], [0, 1, 0]], hint: [-1, 1, 0], slot: ROOF_SLOT },
],
flat: [
{ corners: [[-h, 0, -h], [h, 0, -h], [h, 0, h], [-h, 0, h]], hint: [0, 1, 0], slot: ROOF_SLOT },
],
};

function buildTemplate(name, faces) {
const vertices = [];
const indices = [];
const slots = [];
for (const face of faces) {
let corners = face.corners;
let normal = faceNormal(corners);
if (dot(normal, face.hint) < 0) {
corners = [...corners].reverse();
normal = faceNormal(corners);
}
const base = vertices.length / 6;
for (const [x, y, z] of corners) vertices.push(x, y, z, ...normal);
if (corners.length === 4) {
indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
slots.push(face.slot, face.slot);
} else {
indices.push(base, base + 1, base + 2);
slots.push(face.slot);
}
}
return Object.freeze({
name,
origin: TEMPLATE_ORIGIN,
extent: TEMPLATE_EXTENT,
vertexStride: 6,
vertices: Float32Array.from(vertices),
indices: Uint16Array.from(indices),
slots: Uint8Array.from(slots),
});
}

function faceNormal([a, b, c]) {
const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const len = Math.hypot(n[0], n[1], n[2]);
return [n[0] / len + 0, n[1] / len + 0, n[2] / len + 0];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const TEMPLATES = Object.freeze(Object.fromEntries([
['body', buildTemplate('body', WALL_FACES)],
...Object.entries(ROOF_FACES).map(([name, faces]) => [name, buildTemplate(name, faces)]),
]));
return {TEMPLATE_ORIGIN,TEMPLATE_EXTENT,WALL_SLOT,ROOF_SLOT,TEMPLATE_NAMES,ROOF_TEMPLATE,TEMPLATES};
};
m[7]=()=>{
const vertex = `#version 300 es
layout(location=0) in vec4 v;
uniform vec3 eye; uniform float aspect;
out vec3 point; out float elevation; out float depth;
void main(){
  vec3 forward = normalize(vec3(0.,.12,0.)-eye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 delta = v.xyz-eye;
  depth=dot(delta,forward);
  point=v.xyz; elevation=v.w;
  float portraitFit=min(1.,aspect);
  gl_Position=vec4(dot(delta,right)*1.9*portraitFit/aspect,dot(delta,up)*1.9*portraitFit,1.02531646*depth-.20253165,depth);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 point; in float elevation; in float depth;
out vec4 color;
void main(){
  vec3 n=normalize(cross(dFdx(point),dFdy(point)));
  n*=sign(n.y);
  float light=.57+.43*max(0.,dot(n,normalize(vec3(-.55,1.,.35))));
  vec3 grass=mix(vec3(.17,.35,.19),vec3(.38,.53,.29),smoothstep(.10,.33,elevation));
  vec3 rock=mix(vec3(.37,.34,.30),vec3(.72,.69,.60),smoothstep(.25,.55,elevation));
  vec3 land=mix(grass,rock,max(smoothstep(.28,.55,elevation),(1.-smoothstep(.23,.65,n.y))));
  land=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation))*light;
  vec3 sea=mix(vec3(.06,.17,.27),vec3(.10,.44,.48),smoothstep(-.42,0.,elevation));
  float ripple = sin(point.x*113.+sin(point.z*33.)*2.+point.z*47.);
  sea+=.024*ripple;
  vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));
  if(elevation>1.5){
    vec3 palette[6]=vec3[6](vec3(.84,.61,.39),vec3(.74,.74,.65),vec3(.87,.79,.55),vec3(.62,.67,.68),vec3(.91,.69,.51),vec3(.63,.54,.46));
    bool roof=elevation>9.;
    int index=clamp(int(floor(elevation+.5))-(roof?10:2),0,5);
    vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
    if(!gl_FrontFacing)normal=-normal;
    float lambert=.63+.37*abs(dot(normal,normalize(vec3(-.55,1.,.35))));
    result=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index])*lambert;
  }
  color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);
}`;

function controlShaders(lighting = false) {
if(!lighting)return [vertex,fragment];
return [vertex,fragment
.replace('precision highp float;', 'precision highp float;\nuniform vec3 eye;\nuniform vec3 sceneSun;')
.replace('color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);', `
    vec3 sun = normalize(sceneSun);
    float warm = 1. - smoothstep(.12,.65,sun.y);
    vec3 direct = mix(vec3(1.,.96,.88),vec3(1.,.58,.30),warm);
    float coast = smoothstep(-.009,.012,elevation);
    bool building = elevation > 1.5;
    vec3 normal = n;
    if(building){
      normal=normalize(cross(dFdx(point),dFdy(point)));
      if(!gl_FrontFacing) normal = -normal;
    }
    vec3 wet = normalize(vec3(.018*cos(point.x*113.+point.z*47.),1.,.012*sin(point.z*61.)));
    normal = building ? normal : normalize(mix(wet,normal,coast));
    float diffuse = max(0.,dot(normal,sun));
    float hemi = .34+.25*max(0.,normal.y);
    vec3 albedo = building ? result / (.63+.37*abs(dot(normal,normalize(vec3(-.55,1.,.35))))) :
                            mix(sea,land/light,coast);
    vec3 h = sun + normalize(eye-point);
    float spec = pow(max(0.,dot(normal,h*inversesqrt(max(dot(h,h),.0001)))),mix(83.,18.,coast));
    float highlight = building ? .04 : mix(.55,.08,coast);
    vec3 sky = mix(vec3(.51,.64,.69),vec3(.59,.39,.40),warm);
    vec3 lit = albedo*(hemi+diffuse*.76*direct)+direct*(highlight*spec*step(.0001,diffuse));
    color=vec4(mix(lit,sky,clamp((depth-1.2)*.14,0.,.48)),1.);
`)];
}

function shader(gl, type, source) {
const sh=gl.createShader(type);
if(!sh) throw Error('WebGL could not allocate a shader');
gl.shaderSource(sh,source); gl.compileShader(sh);
if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) {
const err=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw Error(err||'Shader compilation failed');
}
return sh;
}

function createRenderer(canvas,{lighting=false}={}) {
const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true});
if(!gl) throw Error('This browser did not provide WebGL 2.');
const p=gl.createProgram();
const [vert,frag]=controlShaders(lighting);
const vs=shader(gl,gl.VERTEX_SHADER,vert),fs=shader(gl,gl.FRAGMENT_SHADER,frag);
gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);
gl.deleteShader(vs);gl.deleteShader(fs);
if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)||'WebGL link failed');
const array=gl.createVertexArray(), vb=gl.createBuffer(), ib=gl.createBuffer();
gl.bindVertexArray(array);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
gl.enable(gl.DEPTH_TEST);gl.clearColor(.37,.54,.62,1);
const eye=gl.getUniformLocation(p,'eye'), aspect=gl.getUniformLocation(p,'aspect');
const sunLoc=lighting?gl.getUniformLocation(p,'sceneSun'):null;
let count=0, disposed=false, sun=null;
return {
setMesh({vertices,indices}){
if(disposed) return;
gl.bindVertexArray(array);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);count=indices.length;
},
setSun(direction){
if(direction===null){sun=null;return;}
const a=Array.from(direction);
if(a.length!==3||!a.every(Number.isFinite)||Math.hypot(...a)<1e-6) throw new RangeError('Invalid sun direction');
sun=a;
},
draw(cameraXyz){
if(disposed||gl.isContextLost()) return false;
gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
gl.useProgram(p);gl.bindVertexArray(array);gl.uniform3fv(eye,cameraXyz);gl.uniform1f(aspect,canvas.width/canvas.height);
if(lighting)gl.uniform3fv(sunLoc,sun??[-.55,1,.35]);
gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
return gl.getError()===gl.NO_ERROR;
},
dispose(){if(disposed)return;disposed=true;gl.deleteBuffer(vb);gl.deleteBuffer(ib);gl.deleteVertexArray(array);gl.deleteProgram(p);}
};
}
return {controlShaders,createRenderer};
};
m[8]=()=>{
const {createRenderer}=load(7);
const {TEMPLATES}=load(6);
const {createInstanceLayout}=load(9);
const {createInstanceSubmission}=load(9);

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in float slot;
layout(location=3) in vec3 origin;
layout(location=4) in vec3 yawWidthDepth;
layout(location=5) in vec3 heightRisePalette;
uniform bool roof;
uniform vec3 eye;
uniform float aspect;
flat out float material;
out vec3 n;
void main() {
  float c = cos(yawWidthDepth.x), s = sin(yawWidthDepth.x);
  vec3 scale = vec3(yawWidthDepth.y, roof ? heightRisePalette.y : heightRisePalette.x, yawWidthDepth.z);
  vec3 local = position * scale;
  vec3 p = vec3(c*local.x+s*local.z,local.y+(roof ? heightRisePalette.x : 0.),-s*local.x+c*local.z)+origin;
  vec3 unit = normalize(normal / vec3(scale.x,scale.y == 0. ? 1. : scale.y,scale.z));
  n = vec3(c*unit.x+s*unit.z,unit.y,-s*unit.x+c*unit.z);
  material = heightRisePalette.z*2.+slot;
  vec3 forward = normalize(vec3(0.,.12,0.)-eye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 delta = p-eye;
  float depth = dot(delta,forward);
  float fit = min(1.,aspect);
  gl_Position = vec4(dot(delta,right)*1.9*fit/aspect,dot(delta,up)*1.9*fit,1.02531646*depth-.20253165,depth);
}`;
const fragment = `#version 300 es
precision highp float;
flat in float material;
in vec3 n;
out vec4 color;
void main() {
  vec3 palette[6] = vec3[6](vec3(.84,.61,.39),vec3(.74,.74,.65),vec3(.87,.79,.55),
    vec3(.62,.67,.68),vec3(.91,.69,.51),vec3(.63,.54,.46));
  vec3 base = palette[int(floor(material*.5))];
  if(mod(material,2.)>0.) base = mix(vec3(.34,.13,.09),base,.22);
  color = vec4(base*(.63+.37*abs(dot(normalize(n),normalize(vec3(-.55,1.,.35))))),1.);
}`;

function linkProgram(gl) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate the settlement program.');
try {
for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('WebGL could not allocate a settlement shader.');
try {
gl.shaderSource(shader, code);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
throw new Error(gl.getShaderInfoLog(shader) || 'Settlement shader compilation failed.');
}
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
throw new Error(gl.getProgramInfoLog(program) || 'Settlement program link failed.');
}
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function createInstanceDemoRenderer(canvas) {
const terrain = createRenderer(canvas);
const gl = canvas.getContext('webgl2');
let buildings;
let disposed = false;

function clearSettlement() {
if (!buildings) return;
buildings.submission.dispose();
if (!gl.isContextLost()) gl.deleteProgram(buildings.program);
buildings = undefined;
}

function setSettlement(packet) {
if (disposed || gl.isContextLost()) return;
if (!packet) {
clearSettlement();
return;
}
if (buildings?.packet === packet) return;

const program = linkProgram(gl);
try {
const eye = gl.getUniformLocation(program, 'eye');
const aspect = gl.getUniformLocation(program, 'aspect');
const roof = gl.getUniformLocation(program, 'roof');
const triangles = packet.groups.reduce((sum, group) =>
sum + TEMPLATES[group.name].indices.length / 3 * group.count, 0);
const submission = createInstanceSubmission(gl, packet);
clearSettlement();
buildings = { packet, program, submission, eye, aspect, roof, triangles };
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

return {
setMesh: terrain.setMesh,
setSettlement,
get settlementTriangles() { return buildings?.triangles ?? 0; },
resize(cssWidth, cssHeight, dpr, quality) {
const scale = Math.min(dpr, quality === '48' ? 1.15 : 1.6);
const width = Math.max(1, Math.round(cssWidth * scale));
const height = Math.max(1, Math.round(cssHeight * scale));
if (canvas.width !== width || canvas.height !== height) {
canvas.width = width;
canvas.height = height;
}
},
draw(eyePosition) {
if (disposed || !terrain.draw(eyePosition)) return false;
if (!buildings) return true;
const { program, submission, eye, aspect, roof } = buildings;
gl.useProgram(program);
gl.uniform3fv(eye, eyePosition);
gl.uniform1f(aspect, canvas.width / canvas.height);
return submission.draw(isRoof => gl.uniform1i(roof, isRoof));
},
dispose() {
if (disposed) return;
disposed = true;
clearSettlement();
if (!gl.isContextLost()) terrain.dispose();
},
};
}
return {createInstanceLayout,createInstanceDemoRenderer};
};
m[9]=()=>{
const {buildTemplateBatches, RECORD_STRIDE}=load(4);
const {TEMPLATE_NAMES, TEMPLATES}=load(6);

function createInstanceLayout(props) {
const batches = buildTemplateBatches(props);
const records = new Float32Array(props.length * RECORD_STRIDE);
const groups = [{ name: 'body', offset: 0, count: props.length }];
let offset = 0;
for (const name of TEMPLATE_NAMES.slice(1)) {
const start = offset;
for (const batch of batches.filter(batch => batch.roofTemplate === name)) {
records.set(batch.records, offset * RECORD_STRIDE);
offset += batch.count;
}
if (offset !== start) groups.push({ name, offset: start, count: offset - start });
}
if (offset !== props.length) throw new Error('Incomplete settlement instance layout');
return { records, groups: groups.filter(group => group.count > 0) };
}

function templateVertexSlots(template) {
const slots = new Uint8Array(template.vertices.length / template.vertexStride);
slots.fill(255);
for (let i = 0; i < template.indices.length; i++) {
const vertex = template.indices[i];
const slot = template.slots[Math.floor(i / 3)];
if (slots[vertex] !== 255 && slots[vertex] !== slot) throw new Error('Conflicting template vertex slots');
slots[vertex] = slot;
}
if (slots.includes(255)) throw new Error('Unassigned template vertex slot');
return slots;
}

function createInstanceSubmission(gl, layout) {
if (gl.isContextLost()) throw new Error('Cannot upload instances to a lost context');
const buffers = [];
const arrays = [];
let disposed = false;
function dispose() {
if (disposed) return;
disposed = true;
if (!gl.isContextLost()) {
for (const array of arrays) gl.deleteVertexArray(array);
for (const buffer of buffers) gl.deleteBuffer(buffer);
}
arrays.length = 0;
buffers.length = 0;
}

function upload(target, data) {
const buffer = gl.createBuffer();
if (!buffer) throw new Error('Could not allocate instance buffer');
buffers.push(buffer);
gl.bindBuffer(target, buffer);
gl.bufferData(target, data, gl.STATIC_DRAW);
return buffer;
}

function attribute(location, size, type, stride, offset, divisor = 0) {
gl.enableVertexAttribArray(location);
gl.vertexAttribPointer(location, size, type, false, stride, offset);
if (divisor) gl.vertexAttribDivisor(location, divisor);
}

try {
const records = layout.groups.length ? upload(gl.ARRAY_BUFFER, layout.records) : null;
const draws = layout.groups.map(group => {
const template = TEMPLATES[group.name];
const array = gl.createVertexArray();
if (!array) throw new Error('Could not allocate instance VAO');
arrays.push(array);
gl.bindVertexArray(array);
upload(gl.ARRAY_BUFFER, template.vertices);
const vertexStride = template.vertexStride * Float32Array.BYTES_PER_ELEMENT;
attribute(0, 3, gl.FLOAT, vertexStride, 0);
attribute(1, 3, gl.FLOAT, vertexStride, 3 * Float32Array.BYTES_PER_ELEMENT);
upload(gl.ARRAY_BUFFER, templateVertexSlots(template));
attribute(2, 1, gl.UNSIGNED_BYTE, 0, 0);
upload(gl.ELEMENT_ARRAY_BUFFER, template.indices);
gl.bindBuffer(gl.ARRAY_BUFFER, records);
const stride = RECORD_STRIDE * Float32Array.BYTES_PER_ELEMENT;
for (let i = 0; i < 3; i++) {
attribute(i + 3, 3, gl.FLOAT, stride, group.offset * stride + i * 3 * Float32Array.BYTES_PER_ELEMENT, 1);
}
return { array, indexCount: template.indices.length, ...group };
});
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
const error = gl.getError();
if (error !== gl.NO_ERROR) throw new Error('Instance upload failed: 0x' + error.toString(16));
return {
draw(setRoof) {
if (disposed || gl.isContextLost()) return false;
for (const group of draws) {
setRoof(group.name !== 'body');
gl.bindVertexArray(group.array);
gl.drawElementsInstanced(gl.TRIANGLES, group.indexCount, gl.UNSIGNED_SHORT, 0, group.count);
}
gl.bindVertexArray(null);
return true;
},
dispose,
};
} catch (error) {
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
dispose();
throw error;
}
}
return {createInstanceLayout,templateVertexSlots,createInstanceSubmission};
};
m[10]=()=>{
const {VEGETATION_STRIDE}=load(11);
const {VEGETATION_TEMPLATES}=load(13);

const CLEARANCE = 1e-6; // Float32 transform/readback tolerance in scene units.
const cross = (a, b, p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

function atTriangle([a, b, c], p) {
const area = cross(a, b, c);
if (!Number.isFinite(area) || area === 0) throw new RangeError('Invalid terrain triangle');
return (cross(b, c, p) * a.y + cross(c, a, p) * b.y + cross(a, b, p) * c.y) / area + 0;
}

function clip(polygon, a, b, orientation) {
const result = [];
for (let i = 0; i < polygon.length; i++) {
const from = polygon[i], to = polygon[(i + 1) % polygon.length];
const start = orientation * cross(a, b, from), end = orientation * cross(a, b, to);
if (start >= 0) result.push(from);
if ((start < 0) !== (end < 0)) {
const t = start / (start - end);
result.push({ x: from.x + t * (to.x - from.x), z: from.z + t * (to.z - from.z) });
}
}
return result;
}

function createVegetationGroundSampler({ vertices, indices }, cells) {
if (!Number.isInteger(cells) || cells < 2 || vertices.length !== (cells + 1) ** 2 * 4 ||
indices.length !== cells ** 2 * 6) throw new RangeError('Invalid terrain grid');
const cell = coordinate => {
if (!Number.isFinite(coordinate) || Math.abs(coordinate) > 1) throw new RangeError('Invalid terrain coordinate');
return Math.min(cells - 1, Math.floor((coordinate + 1) * cells / 2));
};
function triangles(x, z) {
const first = (z * cells + x) * 6;
return [first, first + 3].map(start => Array.from(indices.subarray(start, start + 3), index => {
const i = index * 4;
const point = { x: vertices[i], y: vertices[i + 1], z: vertices[i + 2] };
if (![point.x, point.y, point.z].every(Number.isFinite)) throw new RangeError('Invalid terrain vertex');
return point;
}));
}

function gridCell(coordinate, axis) {
const index = cell(coordinate);
const step = axis === 0 ? 4 : (cells + 1) * 4;
if (index > 0 && coordinate < vertices[index * step + axis]) return index - 1;
if (index < cells - 1 && coordinate >= vertices[(index + 1) * step + axis]) return index + 1;
return index;
}

return {
heightAt(x, z) {
const p = { x, z };
const [first, second] = triangles(gridCell(x, 0), gridCell(z, 2));
const [a, b, c] = first;
const side = cross(b, c, p) * cross(b, c, a);
return atTriangle(side >= 0 ? first : second, p);
},
minimumUnder(ring) {
const columns = ring.map(point => gridCell(point.x, 0));
const rows = ring.map(point => gridCell(point.z, 2));
let minimum = Infinity;
for (let z = Math.min(...rows); z <= Math.max(...rows); z++) {
for (let x = Math.min(...columns); x <= Math.max(...columns); x++) {
for (const tri of triangles(x, z)) {
const [a, b, c] = tri;
const orientation = Math.sign(cross(a, b, c));
const overlap = clip(clip(clip(ring, a, b, orientation), b, c, orientation), c, a, orientation);
for (const p of overlap) minimum = Math.min(minimum, atTriangle(tri, p));
}
}
}
if (!Number.isFinite(minimum)) throw new RangeError('Invalid vegetation footprint');
return minimum;
},
};
}

function groundVegetationPacket(packet, terrain, cells) {
const surface = createVegetationGroundSampler(terrain, cells);
const records = packet.records.slice();
const trunk = VEGETATION_TEMPLATES.trunk.vertices;
const ring = Array.from({ length: 6 }, (_, i) => [trunk[i * 3], trunk[i * 3 + 2]]);
for (let i = 0; i < records.length; i += VEGETATION_STRIDE) {
const [x, , z, radius, height, c, s] = records.subarray(i, i + VEGETATION_STRIDE);
if (![x, z, radius, height, c, s].every(Number.isFinite) || radius <= 0 || height <= 0) {
throw new RangeError('Invalid vegetation transform');
}
const footprint = ring.map(([px, pz]) => ({
x: x + radius * (c * px + s * pz), z: z + radius * (-s * px + c * pz),
}));
const center = surface.heightAt(x, z);
records[i + 1] = center;
records[i + 8] = Math.min(center + trunk[1] * height, surface.minimumUnder(footprint) - CLEARANCE);
}
return { records, groups: packet.groups };
}
return {createVegetationGroundSampler,groundVegetationPacket};
};
m[11]=()=>{
const {heightAt, terrainY}=load(16);

const VEGETATION_LIMIT = 256;
const VEGETATION_STRIDE = 9;
const DEFAULT_COUNT = 160;
const SHORE_CLEARANCE = 0.085;

function sample(seed, index, lane) {
let value = seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(lane + 1, 0x85ebca6b);
value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
return ((value ^ (value >>> 16)) >>> 0) / 0x100000000;
}

function createVegetationLayout(seed, buildings, count = DEFAULT_COUNT) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid vegetation seed');
if (!Number.isInteger(count) || count < 0 || count > VEGETATION_LIMIT) throw new RangeError('Invalid vegetation count');
const trees = [];
for (let index = 0; index < 12000 && trees.length < count; index++) {
const x = (sample(seed, index, 0) * 2 - 1) * 0.86;
const z = (sample(seed, index, 1) * 2 - 1) * 0.86;
const family = sample(seed, index, 2) < 0.52 ? 'pine' : 'broadleaf';
const radius = (family === 'pine' ? 0.017 : 0.020) + sample(seed, index, 3) * 0.010;
const height = (family === 'pine' ? 0.077 : 0.045) + sample(seed, index, 4) * 0.029;
if (buildings.some(building => Math.abs(building.x - x) <= building.lot.hx + radius + 0.004 &&
Math.abs(building.z - z) <= building.lot.hz + radius + 0.004)) continue;
if (trees.some(tree => Math.hypot(tree.x - x, tree.z - z) < (tree.radius + radius) * 0.83)) continue;

const center = heightAt(seed, x, z);
let low = center, high = center;
for (const dx of [-radius, 0, radius]) {
for (const dz of [-radius, 0, radius]) {
const ground = heightAt(seed, x + dx, z + dz);
low = Math.min(low, ground);
high = Math.max(high, ground);
}
}
if (low < SHORE_CLEARANCE || high - low > 0.18) continue;
const yaw = sample(seed, index, 5) * Math.PI * 2;
trees.push({ x, y: terrainY(center), z, family, radius, height, yaw, tint: sample(seed, index, 6) });
}
return trees;
}

function createVegetationPacket(seed, buildings, count) {
const trees = createVegetationLayout(seed, buildings, count);
const records = new Float32Array(trees.length * VEGETATION_STRIDE);
const groups = [{ name: 'trunk', offset: 0, count: trees.length }];
let offset = 0;
for (const family of ['pine', 'broadleaf']) {
const start = offset;
for (const tree of trees) {
if (tree.family !== family) continue;
records.set([tree.x, tree.y, tree.z, tree.radius, tree.height, Math.cos(tree.yaw),
Math.sin(tree.yaw), tree.tint, tree.y], offset++ * VEGETATION_STRIDE);
}
if (offset > start) groups.push({ name: family, offset: start, count: offset - start });
}
return { records, groups: groups.filter(group => group.count > 0) };
}
return {VEGETATION_LIMIT,VEGETATION_STRIDE,createVegetationLayout,createVegetationPacket};
};
m[12]=()=>{
const {createRenderer}=load(7);
const {VEGETATION_STRIDE}=load(11);
const {VEGETATION_TEMPLATES}=load(13);
const {groundVegetationPacket}=load(10);
const {createVegetationPacket}=load(11);

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 origin;
layout(location=2) in vec4 shape;
layout(location=3) in float tint;
layout(location=4) in float baseY;
uniform bool trunk;
uniform vec3 eye;
uniform float aspect;
out vec3 point;
out float depth;
flat out float shade;
void main() {
  vec3 p = position * vec3(shape.x,shape.y,shape.x);
  point = origin + vec3(shape.z*p.x+shape.w*p.z,p.y,-shape.w*p.x+shape.z*p.z);
  if(trunk && position.y < 0.) point.y = baseY;
  shade = tint;
  vec3 forward = normalize(vec3(0.,.12,0.)-eye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 delta = point-eye;
  depth = dot(delta,forward);
  float fit = min(1.,aspect);
  gl_Position=vec4(dot(delta,right)*1.9*fit/aspect,dot(delta,up)*1.9*fit,1.02531646*depth-.20253165,depth);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 point;
in float depth;
flat in float shade;
uniform vec3 colorA, colorB;
out vec4 color;
void main() {
  vec3 normal = normalize(cross(dFdx(point),dFdy(point)));
  if(!gl_FrontFacing) normal = -normal;
  float light = .55+.45*max(0.,dot(normal,normalize(vec3(-.55,1.,.35))));
  vec3 base = mix(colorA,colorB,shade)*light;
  color = vec4(mix(base,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);
}`;

const COLORS = {
trunk: [[0.22, 0.13, 0.075], [0.41, 0.25, 0.13]],
pine: [[0.048, 0.20, 0.15], [0.13, 0.32, 0.19]],
broadleaf: [[0.15, 0.31, 0.12], [0.39, 0.51, 0.19]],
};

function link(gl) {
const program = gl.createProgram();
if (!program) throw new Error('Could not allocate vegetation program.');
try {
for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('Could not allocate vegetation shader.');
try {
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function createForest(gl, packet) {
const buffers = [], arrays = [];
const program = link(gl);
let disposed = false;
function dispose() {
if (disposed) return;
disposed = true;
if (!gl.isContextLost()) {
for (const array of arrays) gl.deleteVertexArray(array);
for (const buffer of buffers) gl.deleteBuffer(buffer);
gl.deleteProgram(program);
}
arrays.length = 0;
buffers.length = 0;
}

function upload(target, data) {
const buffer = gl.createBuffer();
if (!buffer) throw new Error('Could not allocate vegetation buffer.');
buffers.push(buffer);
gl.bindBuffer(target, buffer);
gl.bufferData(target, data, gl.STATIC_DRAW);
return buffer;
}

try {
const records = upload(gl.ARRAY_BUFFER, packet.records);
const stride = VEGETATION_STRIDE * Float32Array.BYTES_PER_ELEMENT;
const draws = packet.groups.map(({ name, offset, count }) => {
const template = VEGETATION_TEMPLATES[name];
const array = gl.createVertexArray();
if (!array) throw new Error('Could not allocate vegetation VAO.');
arrays.push(array);
gl.bindVertexArray(array);
upload(gl.ARRAY_BUFFER, template.vertices);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
upload(gl.ELEMENT_ARRAY_BUFFER, template.indices);
gl.bindBuffer(gl.ARRAY_BUFFER, records);
for (const [location, size, field] of [[1, 3, 0], [2, 4, 3], [3, 1, 7], [4, 1, 8]]) {
gl.enableVertexAttribArray(location);
gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * stride + field * 4);
gl.vertexAttribDivisor(location, 1);
}
return { array, count, indices: template.indices.length, colors: COLORS[name], trunk: name === 'trunk' };
});
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
const uniforms = Object.fromEntries(['eye', 'aspect', 'colorA', 'colorB', 'trunk']
.map(name => [name, gl.getUniformLocation(program, name)]));
const error = gl.getError();
if (error !== gl.NO_ERROR) throw new Error('Vegetation upload failed (GL ' + error + ').');
return {
triangles: draws.reduce((sum, draw) => sum + draw.indices * draw.count / 3, 0),
updateGround(next) {
if (disposed || gl.isContextLost()) return;
if (next.groups !== packet.groups || next.records.length !== packet.records.length) {
throw new RangeError('Ground update must retain the vegetation layout');
}
gl.bindBuffer(gl.ARRAY_BUFFER, records);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, next.records);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
},
draw(eye, aspect) {
gl.useProgram(program);
gl.uniform3fv(uniforms.eye, eye);
gl.uniform1f(uniforms.aspect, aspect);
for (const draw of draws) {
gl.uniform1i(uniforms.trunk, draw.trunk);
gl.uniform3fv(uniforms.colorA, draw.colors[0]);
gl.uniform3fv(uniforms.colorB, draw.colors[1]);
gl.bindVertexArray(draw.array);
gl.drawElementsInstanced(gl.TRIANGLES, draw.indices, gl.UNSIGNED_SHORT, 0, draw.count);
}
gl.bindVertexArray(null);
},
dispose,
};
} catch (error) {
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
dispose();
throw error;
}
}

function createVegetationRenderer(canvas, packet, createTerrain = createRenderer) {
const terrain = createTerrain(canvas);
const gl = canvas.getContext('webgl2');
let forest;
try {
forest = createForest(gl, packet);
} catch (error) {
if (!gl.isContextLost()) terrain.dispose();
throw error;
}
let disposed = false;
return {
setMesh: terrain.setMesh,
updateGround: forest.updateGround,
setWater: terrain.setWater,
vegetationTriangles: forest.triangles,
draw(eye) {
if (disposed || !terrain.draw(eye)) return false;
forest.draw(eye, canvas.width / canvas.height);
return !gl.isContextLost();
},
dispose() {
if (disposed) return;
disposed = true;
forest.dispose();
if (!gl.isContextLost()) terrain.dispose();
},
};
}
return {groundVegetationPacket,createVegetationPacket,createVegetationRenderer};
};
m[13]=()=>{
function radial(sides, rings, phase = 0) {
const values = [], indices = [];
const rows = rings.map(([y, radius], ring) => {
const count = radius === 0 ? 1 : sides;
return Array.from({ length: count }, (_, side) => {
const angle = (side + (ring % 2) * phase) * 2 * Math.PI / sides;
const index = values.length / 3;
values.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
return index;
});
});
for (let ring = 0; ring < rows.length - 1; ring++) {
const lower = rows[ring], upper = rows[ring + 1];
for (let side = 0; side < sides; side++) {
const next = (side + 1) % sides;
if (lower.length === 1) indices.push(lower[0], upper[side], upper[next]);
else if (upper.length === 1) indices.push(lower[side], upper[0], lower[next]);
else indices.push(lower[side], upper[side], lower[next], lower[next], upper[side], upper[next]);
}
}
return { vertices: Float32Array.from(values), indices: Uint16Array.from(indices) };
}

const VEGETATION_TEMPLATES = Object.freeze({
trunk: radial(6, [[-0.12, 0.18], [0.53, 0.10], [0.54, 0]]),
pine: radial(7, [[0.31, 0], [0.34, 1], [0.59, 0.49], [0.57, 0.75], [1, 0]], 0.08),
broadleaf: radial(8, [[0.26, 0], [0.50, 0.95], [0.72, 1], [0.92, 0.57], [1, 0]], 0.30),
});
return {VEGETATION_TEMPLATES};
};
m[14]=()=>{
const {controlShaders}=load(7);

const shoreWater = `
uniform bool waterEnabled;

vec3 coastalWater(vec2 world, float elevation) {
  float depth = max(0., -elevation);
  float shelf = smoothstep(.035,.26,depth);
  float basin = smoothstep(.20,.67,depth);
  vec3 color = mix(vec3(.15,.61,.51),vec3(.055,.34,.46),shelf);
  color = mix(color,vec3(.018,.095,.23),basin);

  // Stationary surface ridges, attenuated at depth and at pixel scale.
  float phase = dot(world,vec2(78.,51.)) + 1.7*sin(world.y*25. - world.x*16.);
  float ripple = sin(phase) * (1.-smoothstep(.5,3.,fwidth(phase)));
  color += ripple * mix(vec3(.037,.054,.042),vec3(.006,.015,.028),shelf);

  // Interpolated raw elevation carries the shoreline, even where the mesh is flat at sea level.
  float brokenEdge = .018 + .007*sin(world.x*91.+world.y*67.)
                         + .004*cos(world.x*163.-world.y*91.);
  float distanceToEdge = abs(depth-brokenEdge);
  float pixelWidth = clamp(fwidth(elevation),.001,.016);
  float lace = (1.-smoothstep(.003,.006+pixelWidth,distanceToEdge)) * (1.-smoothstep(.025,.052,depth));
  float atShore = (1.-smoothstep(.001,.010+pixelWidth,depth)) * .16;
  return mix(color,vec3(.75,.90,.80),max(atShore,lace*.68));
}
`;

const [vertex, fragment] = controlShaders();
const waterFragment = fragment
.replace('void main(){', shoreWater + '\nvoid main(){')
.replace('sea+=.024*ripple;', 'sea+=.024*ripple;\n  if(waterEnabled) sea=coastalWater(point.xz,elevation);');

function link(gl) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate the water program.');
try {
for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, waterFragment]]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('WebGL could not allocate a water shader.');
try {
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function createWaterDemoRenderer(canvas, enabled) {
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
if (!gl) throw new Error('This browser did not provide WebGL 2.');
const program = link(gl);
const vao = gl.createVertexArray(), vertices = gl.createBuffer(), indices = gl.createBuffer();
let count = 0, disposed = false;
function dispose() {
if (disposed) return;
disposed = true;
if (gl.isContextLost()) return;
gl.deleteVertexArray(vao);
gl.deleteBuffer(vertices);
gl.deleteBuffer(indices);
gl.deleteProgram(program);
}
if (!vao || !vertices || !indices) {
dispose();
throw new Error('WebGL could not allocate the water mesh.');
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
gl.enable(gl.DEPTH_TEST);
gl.clearColor(.37,.54,.62,1);
const uniforms = Object.fromEntries(['eye', 'aspect', 'waterEnabled']
.map(name => [name, gl.getUniformLocation(program, name)]));
return {
setWater(next) { enabled = next; },
setMesh(mesh) {
if (disposed || gl.isContextLost()) return;
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
count = mesh.indices.length;
},
draw(eye) {
if (disposed || gl.isContextLost()) return false;
gl.viewport(0, 0, canvas.width, canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
gl.useProgram(program);
gl.bindVertexArray(vao);
gl.uniform3fv(uniforms.eye, eye);
gl.uniform1f(uniforms.aspect, canvas.width / canvas.height);
gl.uniform1i(uniforms.waterEnabled, enabled);
gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
return gl.getError() === gl.NO_ERROR;
},
dispose,
};
}
return {createWaterDemoRenderer};
};
m[15]=()=>{
const {terrainY}=load(16);

function addSettlementControl(terrain, props) {
const vertices = [...terrain.vertices], indices = [...terrain.indices];
for (const p of props) {
const b = vertices.length / 4;
const a = p.rotationY, c = Math.cos(a), s = Math.sin(a);
const bottom = terrainY(p.ground.min) - 0.003;
const top = p.baseY + p.height;
const eave = p.roof === 'flat' ? top : p.baseY + .70 * p.height;
const eaveY = eave;
const corners = [[-.5,-.5],[+.5,-.5],[+.5,+.5],[-.5,+.5]];
const vertex = (x,y,z,roof=false) => {
x *= p.width; z *= p.depth;
vertices.push(p.x+x*c+z*s,y,p.z-x*s+z*c,2+p.palette+(roof?8:0));
return vertices.length/4-1;
};
const face = (i,j,k) => indices.push(i,j,k);
const quad = (i,j,k,l) => {face(i,j,k);face(i,k,l);};
for(const [x,z] of corners)vertex(x,bottom,z);
for(const [x,z] of corners)vertex(x,eaveY,z);
for(let i=0;i<4;i++){
const j=(i+1)%4;
quad(b+i,b+j,b+4+j,b+4+i);
}
const roof = corners.map(([x,z])=>vertex(x,eaveY,z,true));
if(p.roof==='flat'){quad(roof[0],roof[3],roof[2],roof[1]);}
else if(p.roof==='pyramid'){
const peak=vertex(0,top,0,true);
for(let i=0;i<4;i++)face(roof[i],roof[(i+1)%4],peak);
} else if(p.roof==='hip'){
const a=vertex(-.25,top,0,true), b=vertex(.25,top,0,true);
quad(roof[0],roof[1],b,a);face(roof[1],roof[2],b);
quad(roof[2],roof[3],a,b);face(roof[3],roof[0],a);
} else {
const a=vertex(-.5,top,0,true), b=vertex(.5,top,0,true);
quad(roof[0],roof[1],b,a);face(roof[1],roof[2],b);
quad(roof[2],roof[3],a,b);face(roof[3],roof[0],a);
}
}
if(vertices.length/4>65536)throw new RangeError('Reference settlement exceeds 16-bit geometry bound.');
return {vertices:Float32Array.from(vertices),indices:Uint16Array.from(indices)};
}
return {addSettlementControl};
};
m[16]=()=>{
function heightAt(seed, x, z) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 1 || Math.abs(z) > 1) {
throw new RangeError('x and z must be finite coordinates in [-1, 1]');
}

const broad = noise(seed ^ 0xa53a9f43, x * 2.8 + 13, z * 2.8 - 8);
const coast = 1 - (x * x + 1.15 * z * z) * 1.33;
let detail = 0;
let amplitude = 0.18;
let frequency = 5;
for (let octave = 0; octave < 4; octave += 1) {
detail += amplitude * noise(seed ^ Math.imul(octave + 1, 0x9e3779b1), x * frequency, z * frequency);
frequency *= 2;
amplitude *= 0.5;
}
const landWeight = Math.max(0, Math.min(1, (coast + 0.27) * 1.6));
const ridge = 1 - Math.abs(broad);
const hills = ridge * ridge * ridge;
const elevation = coast * 0.69 - 0.22 + broad * 0.13 + detail * landWeight + hills * landWeight * 0.18;
return Math.max(-1, Math.min(1, elevation));
}

function noise(seed, x, z) {
const ix = Math.floor(x);
const iz = Math.floor(z);
const u = fade(x - ix);
const v = fade(z - iz);
const a = blend(hash(seed, ix, iz), hash(seed, ix + 1, iz), u);
const b = blend(hash(seed, ix, iz + 1), hash(seed, ix + 1, iz + 1), u);
return blend(a, b, v);
}

function hash(seed, x, z) {
let n = seed ^ Math.imul(x, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35);
n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
return (2 * ((n ^ (n >>> 16)) >>> 0)) / 0xffffffff - 1;
}

const blend = (a, b, t) => a + (b - a) * t;
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

function terrainY(elevation) {
return Math.max(0, elevation) * 0.62;
}
return {heightAt,terrainY};
};
await load(1);
