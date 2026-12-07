const m=[];const t=[];const load=i=>t[i]??=m[i]();
m[0]=()=>{

const {createWebGL2Program}=load(18);
const {createWebGL2ResourceScope}=load(19);
const {getDaylightPreset}=load(26);
const {SHARED_OCEAN_HORIZON_GLSL}=load(32);

const CLOUD_SKY_MODEL = Object.freeze({
kind: 'depth-occluded-analytic-cloud-sky',
researchReference: 'Guerrilla Horizon Zero Dawn cloudscape talk (controllable coverage and directional light concept only; NOT volumetric or raymarched)',
volumetric: false,
raymarched: false,
octaves: 3,
drawsWhenOff: 0,
drawsWhenActive: 1,
trianglesWhenActive: 1,
extraVertexBytes: 0,
extraTextures: 0,
internalPlaybackLoop: false,
physicalDeviceVerified: false,
});

const CLOUD_SKY_PRESETS = Object.freeze({
clear: Object.freeze({
id: 'clear',
label: 'Clear sky',
zenithColor: Object.freeze([0.21, 0.44, 0.68]),
horizonColor: Object.freeze([0.62, 0.74, 0.80]),
cloudLitColor: Object.freeze([0.97, 0.96, 0.93]),
cloudShadowColor: Object.freeze([0.52, 0.61, 0.71]),
coverage: 0.42,
softness: 0.24,
density: 0.78,
sunGlow: 0.26,
}),
overcast: Object.freeze({
id: 'overcast',
label: 'Overcast deck',
zenithColor: Object.freeze([0.36, 0.43, 0.49]),
horizonColor: Object.freeze([0.56, 0.61, 0.65]),
cloudLitColor: Object.freeze([0.79, 0.82, 0.85]),
cloudShadowColor: Object.freeze([0.41, 0.46, 0.52]),
coverage: 0.78,
softness: 0.30,
density: 0.92,
sunGlow: 0.08,
}),
});

function getCloudSkyPreset(preset = null) {
if (preset === null || preset === undefined || preset === false || preset === 'off') {
return null;
}
if (typeof preset === 'string') {
if (Object.hasOwn(CLOUD_SKY_PRESETS, preset)) return CLOUD_SKY_PRESETS[preset];
throw new RangeError(`Unknown cloud sky preset: ${preset}`);
}
if (typeof preset === 'object' && typeof preset.id === 'string' && Object.hasOwn(CLOUD_SKY_PRESETS, preset.id)) {
return CLOUD_SKY_PRESETS[preset.id];
}
throw new RangeError('Cloud sky preset must be null, "off", "clear", or "overcast".');
}

function normalizeCloudPhase(phase = 0) {
if (typeof phase !== 'number' || !Number.isFinite(phase)) {
throw new RangeError('Cloud sky phase must be a finite number.');
}
const wrapped = ((phase % 1) + 1) % 1;
return wrapped === 1 ? 0 : wrapped;
}

const VERTEX_SRC = `#version 300 es
out vec2 ndc;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3. : -1., (gl_VertexID == 2) ? 3. : -1.);
  ndc = pos;
  gl_Position = vec4(pos, 1., 1.);
}`;

const FRAGMENT_SRC = `#version 300 es
precision highp float;
in vec2 ndc;
uniform vec3 eye;
uniform float aspect;
uniform float cloudPhase;
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 cloudLitColor;
uniform vec3 cloudShadowColor;
uniform vec4 cloudParams; // x=coverage, y=softness, z=density, w=sunGlow
uniform bool uDaylightActive;
uniform vec3 uSunDir;
uniform vec3 uSunGlowColor;
uniform vec3 uDaylightSunColor;
uniform vec3 uDaylightAmbient;
uniform vec3 uFogColor;
uniform bool uOceanHorizon;
out vec4 color;

const float TILE = 16.0;

float hash2(vec2 p) {
  vec2 q = mod(p, TILE);
  vec3 p3 = fract(vec3(q.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Bounded 3-octave periodic analytic value noise (non-volumetric, no loops).
float fbm3(vec2 p) {
  float n = 0.56 * vnoise(p);
  n += 0.30 * vnoise(p * 2.0);
  n += 0.14 * vnoise(p * 4.0);
  return n;
}

${SHARED_OCEAN_HORIZON_GLSL}

void main() {
  // Exact inverse of src/render.mjs camera projection.
  vec3 forward = normalize(vec3(0., .12, 0.) - eye);
  vec3 right = normalize(cross(forward, vec3(0., 1., 0.)));
  vec3 up = cross(right, forward);
  float fit = min(1., aspect);
  vec3 rayDir = normalize(
    forward
    + right * (ndc.x * aspect / (1.9 * fit))
    + up * (ndc.y / (1.9 * fit))
  );

  // Smooth sky dome gradient from horizon to zenith.
  float elev = clamp(rayDir.y, 0., 1.);
  float skyCurve = pow(elev, 0.62);
  vec3 sky = mix(horizonColor, zenithColor, skyCurve);

  // Directional sun glow matching PRISM scene sun direction.
  vec3 sunDir = uDaylightActive ? uSunDir : normalize(vec3(-0.55, 1.0, 0.35));
  vec3 glowCol = uDaylightActive ? uSunGlowColor : vec3(1.0, 0.94, 0.82);
  float sunAlign = max(0., dot(rayDir, sunDir));
  sky += glowCol * (pow(sunAlign, 6.0) * cloudParams.w);

  // Project ray onto curved analytic cloud deck plane; fade smoothly near horizon.
  float horizonMask = smoothstep(-0.02, 0.22, rayDir.y);
  if (horizonMask > 0.001) {
    float proj = 1.15 / max(rayDir.y + 0.16, 0.08);
    vec2 uv = rayDir.xz * proj + vec2(cloudPhase * TILE, -cloudPhase * TILE);

    float baseNoise = fbm3(uv);
    float threshold = 1.0 - cloudParams.x;
    float cover = smoothstep(threshold - cloudParams.y, threshold + cloudParams.y, baseNoise);

    // Single directional offset tap toward the sun for lit/shadow contrast.
    float sunSample = fbm3(uv + sunDir.xz * 0.28);
    float litFactor = clamp(0.55 + (baseNoise - sunSample) * 2.1 + pow(sunAlign, 4.0) * 0.35, 0., 1.);
    vec3 cloudColor = mix(cloudShadowColor, cloudLitColor, litFactor);
    // Blend distant clouds slightly into horizon color for aerial coherence.
    cloudColor = mix(horizonColor, cloudColor, mix(0.45, 1.0, horizonMask));

    float alpha = cover * cloudParams.z * horizonMask;
    sky = mix(sky, cloudColor, alpha);
  }

  // Opt-in showcase analytical ocean plane for rays below geometric horizon (y < 0).
  if (uOceanHorizon && rayDir.y < 0.0 && eye.y > 0.0) {
    float tSea = -eye.y / min(rayDir.y, -0.0005);
    vec3 seaPoint = eye + rayDir * tSea;
    float seaDepth = max(0.0, dot(seaPoint - eye, forward));
    vec3 oceanCol = evalShowcaseOcean(
      seaPoint.xz, seaDepth, rayDir, uDaylightActive,
      sunDir, uDaylightSunColor, uDaylightAmbient, uFogColor,
      horizonColor, glowCol, cloudParams.w
    );
    color = vec4(oceanCol, 1.0);
    return;
  }

  color = vec4(sky, 1.0);
}`;

function createCloudSkyPass(gl, { preset = null, phase = 0, daylight = null, oceanHorizon = false } = {}) {
if (!gl) throw new Error('WebGL 2 context is required for cloud sky pass.');
let activePreset = getCloudSkyPreset(preset);
let activePhase = normalizeCloudPhase(phase);
let activeDaylight = getDaylightPreset(daylight);
let activeOceanHorizon = Boolean(oceanHorizon);

const uniformNames = [
'eye',
'aspect',
'cloudPhase',
'zenithColor',
'horizonColor',
'cloudLitColor',
'cloudShadowColor',
'cloudParams',
'uDaylightActive',
'uSunDir',
'uSunGlowColor',
'uDaylightSunColor',
'uDaylightAmbient',
'uFogColor',
'uOceanHorizon',
];
const programHandle = createWebGL2Program(gl, {
vertexSource: VERTEX_SRC,
fragmentSource: FRAGMENT_SRC,
label: 'cloud-sky',
uniforms: uniformNames,
});
const {program, uniforms:u} = programHandle;
const owner = createWebGL2ResourceScope(gl,programHandle);
let vao;
try {
vao = owner.createVertexArray();
if (!vao || !programHandle.isOwnedBy(gl)) {
throw new Error('WebGL could not allocate cloud sky VAO.');
}
} catch (error) {
owner.dispose();
throw error;
}

function dispose() {
owner.dispose();
}

return {
setPreset(next) {
activePreset = getCloudSkyPreset(next);
return activePreset;
},
getPreset() {
return activePreset;
},
setDaylight(next) {
activeDaylight = getDaylightPreset(next);
return activeDaylight;
},
getDaylight() {
return activeDaylight;
},
setOceanHorizon(next) {
activeOceanHorizon = Boolean(next);
return activeOceanHorizon;
},
getOceanHorizon() {
return activeOceanHorizon;
},
setPhase(next) {
activePhase = normalizeCloudPhase(next);
return activePhase;
},
getPhase() {
return activePhase;
},
draw(eye, aspect) {
if (!programHandle.isOwnedBy(gl)) return false;
if (!activePreset) return true;

const prevDepthTest = gl.isEnabled(gl.DEPTH_TEST);
const prevDepthMask = gl.getParameter(gl.DEPTH_WRITEMASK);
const prevDepthFunc = gl.getParameter(gl.DEPTH_FUNC);
const prevCull = gl.isEnabled(gl.CULL_FACE);
const prevBlend = gl.isEnabled(gl.BLEND);

const prevProgram = gl.getParameter(gl.CURRENT_PROGRAM);
const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);

const useDaylightSky = Boolean(activeDaylight.active && activeDaylight.sky);
const sky = useDaylightSky ? activeDaylight.sky : null;
const zenith = useDaylightSky ? sky.zenithColor : activePreset.zenithColor;
const horizon = useDaylightSky ? sky.horizonColor : activePreset.horizonColor;
const cloudLit = useDaylightSky ? sky.cloudLitColor : activePreset.cloudLitColor;
const cloudShadow = useDaylightSky ? sky.cloudShadowColor : activePreset.cloudShadowColor;
const sunGlow = useDaylightSky
? (activePreset.id === 'overcast' ? sky.sunGlowBoost * 0.35 : sky.sunGlowBoost)
: activePreset.sunGlow;

try {
gl.enable(gl.DEPTH_TEST);
gl.depthFunc(gl.LEQUAL);
gl.depthMask(false);
gl.disable(gl.CULL_FACE);
gl.disable(gl.BLEND);

gl.useProgram(program);
gl.bindVertexArray(vao);
gl.uniform3fv(u.eye, eye);
gl.uniform1f(u.aspect, aspect);
gl.uniform1f(u.cloudPhase, activePhase);
gl.uniform3fv(u.zenithColor, zenith);
gl.uniform3fv(u.horizonColor, horizon);
gl.uniform3fv(u.cloudLitColor, cloudLit);
gl.uniform3fv(u.cloudShadowColor, cloudShadow);
gl.uniform4f(
u.cloudParams,
activePreset.coverage,
activePreset.softness,
activePreset.density,
sunGlow,
);
gl.uniform1i(u.uDaylightActive, useDaylightSky ? 1 : 0);
gl.uniform3fv(u.uSunDir, activeDaylight.sunDirection);
gl.uniform3fv(u.uSunGlowColor, useDaylightSky ? sky.sunGlowColor : [1.0, 0.94, 0.82]);
gl.uniform3fv(u.uDaylightSunColor, activeDaylight.sunColor);
gl.uniform3fv(u.uDaylightAmbient, activeDaylight.ambientColor);
gl.uniform3fv(u.uFogColor, activeDaylight.fogColor);
gl.uniform1i(u.uOceanHorizon, activeOceanHorizon ? 1 : 0);
gl.drawArrays(gl.TRIANGLES, 0, 3);
} finally {
if (!gl.isContextLost()) {
gl.bindVertexArray(prevVao);
gl.useProgram(prevProgram);
gl.depthMask(prevDepthMask !== false);
gl.depthFunc(prevDepthFunc || gl.LESS);
if (!prevDepthTest) gl.disable(gl.DEPTH_TEST);
if (prevCull) gl.enable(gl.CULL_FACE);
if (prevBlend) gl.enable(gl.BLEND);
}
}

return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
},
dispose,
};
}
return {CLOUD_SKY_MODEL,CLOUD_SKY_PRESETS,getCloudSkyPreset,normalizeCloudPhase,createCloudSkyPass};
};
m[1]=()=>{

const {heightAt, terrainY}=load(61);
const {controlShaders}=load(15);

const FINE_CELLS = 32;
const COARSE_CELLS = 16;
const GLOBAL_X_CELLS = FINE_CELLS * 2; // 64 fine integer steps across [-1, 1]
const GLOBAL_Z_CELLS = FINE_CELLS;     // 32 fine integer steps across [-1, 1]
const SHARED_BORDER_GX = FINE_CELLS;   // 32 -> exact world x = 0

const SEAM_MODEL = Object.freeze({
kind: 'explicit-2to1-transition-strip',
researchReference: 'Losasso & Hoppe (2004) local nested-grid continuity principle only; not a GPU geometry clipmap port',
fineCellsPerTile: FINE_CELLS,
coarseCellsPerTile: COARSE_CELLS,
lodRatio: '2:1',
skirtsUsed: false,
tileResidencyCache: false,
physicalDeviceVerified: false,
});

function sampleGlobalGridVertex(seed, gx, gz) {
if (!Number.isInteger(gx) || gx < 0 || gx > GLOBAL_X_CELLS) {
throw new RangeError(`gx must be an integer in [0, ${GLOBAL_X_CELLS}]`);
}
if (!Number.isInteger(gz) || gz < 0 || gz > GLOBAL_Z_CELLS) {
throw new RangeError(`gz must be an integer in [0, ${GLOBAL_Z_CELLS}]`);
}
const x = (2 * gx) / GLOBAL_X_CELLS - 1;
const z = (2 * gz) / GLOBAL_Z_CELLS - 1;
const h = heightAt(seed, x, z);
return [x, terrainY(h), z, h];
}

function buildFineWestTile(seed, stitched) {
const edge = FINE_CELLS + 1; // 33
const vertices = new Float32Array(edge * edge * 4);
let v = 0;
for (let j = 0; j <= FINE_CELLS; j++) {
for (let k = 0; k <= FINE_CELLS; k++) {
const [x, y, z, h] = sampleGlobalGridVertex(seed, k, j);
vertices[v++] = x;
vertices[v++] = y;
vertices[v++] = z;
vertices[v++] = h;
}
}

const triCount = stitched
? FINE_CELLS * (FINE_CELLS - 1) * 2 + (FINE_CELLS / 2) * 3
: FINE_CELLS * FINE_CELLS * 2;
const indices = new Uint16Array(triCount * 3);
let i = 0;

for (let j = 0; j < FINE_CELLS; j++) {
const maxK = stitched ? FINE_CELLS - 1 : FINE_CELLS;
for (let k = 0; k < maxK; k++) {
const a = j * edge + k;
const b = a + edge;
indices[i++] = a; indices[i++] = b; indices[i++] = a + 1;
indices[i++] = a + 1; indices[i++] = b; indices[i++] = b + 1;
}
}

if (stitched) {
const k = FINE_CELLS - 1;
for (let j = 0; j < FINE_CELLS; j += 2) {
const l0 = j * edge + k;
const l1 = (j + 1) * edge + k;
const l2 = (j + 2) * edge + k;
const r0 = l0 + 1;
const r2 = l2 + 1;
indices[i++] = l0; indices[i++] = l1; indices[i++] = r0;
indices[i++] = l1; indices[i++] = r2; indices[i++] = r0;
indices[i++] = l1; indices[i++] = l2; indices[i++] = r2;
}
}

return Object.freeze({
id: 'west-fine-32',
cells: FINE_CELLS,
step: 1,
vertices,
indices,
triangles: indices.length / 3,
vertexBytes: vertices.byteLength,
indexBytes: indices.byteLength,
});
}

function buildCoarseEastTile(seed) {
const edge = COARSE_CELLS + 1; // 17
const vertices = new Float32Array(edge * edge * 4);
const indices = new Uint16Array(COARSE_CELLS * COARSE_CELLS * 6);
let v = 0;
let i = 0;
for (let j = 0; j <= COARSE_CELLS; j++) {
const gz = j * 2;
for (let k = 0; k <= COARSE_CELLS; k++) {
const gx = SHARED_BORDER_GX + k * 2;
const [x, y, z, h] = sampleGlobalGridVertex(seed, gx, gz);
vertices[v++] = x;
vertices[v++] = y;
vertices[v++] = z;
vertices[v++] = h;
if (j < COARSE_CELLS && k < COARSE_CELLS) {
const a = j * edge + k;
const b = a + edge;
indices[i++] = a; indices[i++] = b; indices[i++] = a + 1;
indices[i++] = a + 1; indices[i++] = b; indices[i++] = b + 1;
}
}
}
return Object.freeze({
id: 'east-coarse-16',
cells: COARSE_CELLS,
step: 2,
vertices,
indices,
triangles: indices.length / 3,
vertexBytes: vertices.byteLength,
indexBytes: indices.byteLength,
});
}

function createMixedLodTilePair(seed = 2026, { stitched = true } = {}) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
const fineTile = buildFineWestTile(seed, Boolean(stitched));
const coarseTile = buildCoarseEastTile(seed);
return Object.freeze({
seed,
stitched: Boolean(stitched),
model: SEAM_MODEL,
fineTile,
coarseTile,
stats: Object.freeze({
fineTriangles: fineTile.triangles,
coarseTriangles: coarseTile.triangles,
totalTriangles: fineTile.triangles + coarseTile.triangles,
drawCalls: 2,
skirtsUsed: false,
totalGeometryBytes:
fineTile.vertexBytes + fineTile.indexBytes + coarseTile.vertexBytes + coarseTile.indexBytes,
}),
});
}

function borderEdgeKey(vertices, idxA, idxB) {
const ax = vertices[idxA * 4];
const ay = vertices[idxA * 4 + 1];
const az = vertices[idxA * 4 + 2];
const bx = vertices[idxB * 4];
const by = vertices[idxB * 4 + 1];
const bz = vertices[idxB * 4 + 2];
return `${ax},${ay},${az}->${bx},${by},${bz}`;
}

function collectBorderHalfEdges(tile, borderX = 0) {
const { vertices, indices } = tile;
const edges = new Set();
const eps = 1e-6;
for (let t = 0; t < indices.length; t += 3) {
const tri = [indices[t], indices[t + 1], indices[t + 2]];
for (let e = 0; e < 3; e++) {
const a = tri[e];
const b = tri[(e + 1) % 3];
if (Math.abs(vertices[a * 4] - borderX) < eps && Math.abs(vertices[b * 4] - borderX) < eps) {
edges.add(borderEdgeKey(vertices, a, b));
}
}
}
return edges;
}

function measureSeamContinuity(pair) {
const { fineTile, coarseTile, stitched } = pair;
const fineEdge = FINE_CELLS + 1;
const coarseEdge = COARSE_CELLS + 1;

let maxSharedPositionDelta = 0;
let maxSharedElevationDelta = 0;
let shallowCoastalSamples = 0;
let shorelineCrossings = 0;
let prevElev = null;

for (let m = 0; m <= COARSE_CELLS; m++) {
const fi = ((m * 2) * fineEdge + FINE_CELLS) * 4;
const ci = (m * coarseEdge + 0) * 4;
for (let c = 0; c < 3; c++) {
maxSharedPositionDelta = Math.max(
maxSharedPositionDelta,
Math.abs(fineTile.vertices[fi + c] - coarseTile.vertices[ci + c]),
);
}
const elevF = fineTile.vertices[fi + 3];
const elevC = coarseTile.vertices[ci + 3];
maxSharedElevationDelta = Math.max(maxSharedElevationDelta, Math.abs(elevF - elevC));
if (elevF >= -0.08 && elevF <= 0.14) shallowCoastalSamples += 1;
if (prevElev !== null && ((prevElev < 0 && elevF >= 0) || (prevElev >= 0 && elevF < 0))) {
shorelineCrossings += 1;
}
prevElev = elevF;
}

const fineBorderEdges = collectBorderHalfEdges(fineTile, 0);
const coarseBorderEdges = collectBorderHalfEdges(coarseTile, 0);
let matchedEdges = 0;
let unmatchedCoarseEdges = 0;
for (const edge of coarseBorderEdges) {
const [a, b] = edge.split('->');
const opposite = `${b}->${a}`;
if (fineBorderEdges.has(opposite)) matchedEdges += 1;
else unmatchedCoarseEdges += 1;
}

let maxVerticalCrackGap = 0;
if (!stitched) {
for (let m = 0; m < COARSE_CELLS; m++) {
const f0 = ((m * 2) * fineEdge + FINE_CELLS) * 4;
const f1 = ((m * 2 + 1) * fineEdge + FINE_CELLS) * 4;
const f2 = ((m * 2 + 2) * fineEdge + FINE_CELLS) * 4;
const coarseMidY = 0.5 * (fineTile.vertices[f0 + 1] + fineTile.vertices[f2 + 1]);
const fineMidY = fineTile.vertices[f1 + 1];
maxVerticalCrackGap = Math.max(maxVerticalCrackGap, Math.abs(fineMidY - coarseMidY));
}
}

return Object.freeze({
seed: pair.seed,
stitched,
sharedRetainedVertices: COARSE_CELLS + 1,
maxSharedPositionDelta,
maxSharedElevationDelta,
fineBorderEdgeCount: fineBorderEdges.size,
coarseBorderEdgeCount: coarseBorderEdges.size,
matchedOppositeBorderEdges: matchedEdges,
unmatchedCoarseEdges,
maxVerticalCrackGap: Number(maxVerticalCrackGap.toFixed(6)),
watertightBorder:
maxSharedPositionDelta === 0
&& maxSharedElevationDelta === 0
&& unmatchedCoarseEdges === 0
&& fineBorderEdges.size === coarseBorderEdges.size
&& maxVerticalCrackGap === 0,
shallowCoastalSamples,
shorelineCrossings,
crossesShallowCoast: shallowCoastalSamples > 0 && shorelineCrossings > 0,
});
}

function linkControlProgram(gl) {
const [vsSrc, fsSrc] = controlShaders();
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate seam renderer program.');
try {
for (const [type, src] of [[gl.VERTEX_SHADER, vsSrc], [gl.FRAGMENT_SHADER, fsSrc]]) {
const sh = gl.createShader(type);
if (!sh) throw new Error('WebGL could not allocate seam renderer shader.');
try {
gl.shaderSource(sh, src);
gl.compileShader(sh);
if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed.');
}
gl.attachShader(program, sh);
} finally {
gl.deleteShader(sh);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
throw new Error(gl.getProgramInfoLog(program) || 'Program link failed.');
}
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function createMixedTerrainSeamRenderer(canvas, { clearColor = [0.37, 0.54, 0.62] } = {}) {
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
if (!gl) throw new Error('This browser did not provide WebGL 2.');

const program = linkControlProgram(gl);
const eyeLoc = gl.getUniformLocation(program, 'eye');
const aspectLoc = gl.getUniformLocation(program, 'aspect');

function makeTileSlot() {
const vao = gl.createVertexArray();
const vb = gl.createBuffer();
const ib = gl.createBuffer();
if (!vao || !vb || !ib) {
if (!gl.isContextLost()) {
if (vao) gl.deleteVertexArray(vao);
if (vb) gl.deleteBuffer(vb);
if (ib) gl.deleteBuffer(ib);
}
throw new Error('WebGL could not allocate tile slot.');
}
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
return { vao, vb, ib, count: 0 };
}

let slots = [];
let disposed = false;
let activePair = null;
let clearRgb = [...clearColor];

function dispose() {
if (disposed) return;
disposed = true;
if (!gl.isContextLost()) {
for (const s of slots) {
gl.deleteVertexArray(s.vao);
gl.deleteBuffer(s.vb);
gl.deleteBuffer(s.ib);
}
gl.deleteProgram(program);
}
slots = [];
}

try {
slots.push(makeTileSlot());
slots.push(makeTileSlot());
gl.bindVertexArray(null);
gl.enable(gl.DEPTH_TEST);
gl.clearColor(clearRgb[0], clearRgb[1], clearRgb[2], 1);
} catch (error) {
dispose();
throw error;
}

return {
setClearColor(rgb) {
clearRgb = [rgb[0], rgb[1], rgb[2]];
if (!disposed && !gl.isContextLost()) gl.clearColor(clearRgb[0], clearRgb[1], clearRgb[2], 1);
},
setPair(pair) {
if (disposed || gl.isContextLost()) return;
activePair = pair;
const tiles = [pair.fineTile, pair.coarseTile];
for (let t = 0; t < 2; t++) {
const slot = slots[t];
const tile = tiles[t];
gl.bindVertexArray(slot.vao);
gl.bindBuffer(gl.ARRAY_BUFFER, slot.vb);
gl.bufferData(gl.ARRAY_BUFFER, tile.vertices, gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, slot.ib);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tile.indices, gl.STATIC_DRAW);
slot.count = tile.indices.length;
}
gl.bindVertexArray(null);
},
draw(eye) {
if (disposed || gl.isContextLost() || !activePair) return false;
gl.viewport(0, 0, canvas.width, canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
gl.useProgram(program);
gl.uniform3fv(eyeLoc, eye);
gl.uniform1f(aspectLoc, canvas.width / canvas.height);
for (const slot of slots) {
gl.bindVertexArray(slot.vao);
gl.drawElements(gl.TRIANGLES, slot.count, gl.UNSIGNED_SHORT, 0);
}
gl.bindVertexArray(null);
return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
},
getStats() {
return activePair ? { ...activePair.stats, stitched: activePair.stitched } : null;
},
dispose,
};
}


const WORLD_TILE_SEAM_MODEL = Object.freeze({
kind: 'reusable-2to1-macrocell-fan-tile',
researchReference: 'Losasso & Hoppe (2004) local nested-grid continuity principle only; not a GPU geometry clipmap port',
unitTileSpan: 1,
fineCellsPerTile: FINE_CELLS,
coarseCellsPerTile: COARSE_CELLS,
lodRatio: '2:1',
lodPolicy: 'immutable-checkerboard',
cornerStrategy: 'outer-2x2-macrocell-center-fan',
skirtsUsed: false,
tileResidencyCache: false,
physicalDeviceVerified: false,
});

function tileHash(seed, x, z) {
let n = seed ^ Math.imul(x, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35);
n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
return (2 * ((n ^ (n >>> 16)) >>> 0)) / 0xffffffff - 1;
}

const tileBlend = (a, b, t) => a + (b - a) * t;
const tileFade = t => t * t * t * (t * (t * 6 - 15) + 10);

function tileNoise(seed, x, z) {
const ix = Math.floor(x);
const iz = Math.floor(z);
const u = tileFade(x - ix);
const v = tileFade(z - iz);
const a = tileBlend(tileHash(seed, ix, iz), tileHash(seed, ix + 1, iz), u);
const b = tileBlend(tileHash(seed, ix, iz + 1), tileHash(seed, ix + 1, iz + 1), u);
return tileBlend(a, b, v);
}

function worldTileHeightAt(seed, x, z) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Number.isFinite(x) || !Number.isFinite(z)) {
throw new RangeError('x and z must be finite coordinates');
}
const macro = tileNoise(seed ^ 0x517cc1b7, x * 0.9 + 3.1, z * 0.9 - 2.3);
const broad = tileNoise(seed ^ 0xa53a9f43, x * 2.2 + 13, z * 2.2 - 8);
let detail = 0;
let amplitude = 0.22;
let frequency = 4.5;
for (let octave = 0; octave < 4; octave += 1) {
detail += amplitude * tileNoise(seed ^ Math.imul(octave + 1, 0x9e3779b1), x * frequency, z * frequency);
frequency *= 2;
amplitude *= 0.5;
}
const coast = macro * 0.72 + broad * 0.34 + 0.14;
const landWeight = Math.max(0, Math.min(1, (coast + 0.24) * 1.6));
const ridge = 1 - Math.abs(broad);
const hills = ridge * ridge * ridge;
const elevation = coast * 0.65 + detail * landWeight + hills * landWeight * 0.22;
return Math.max(-1, Math.min(1, elevation));
}

const uplandShore = .10;
const uplandRadius = 2;
const uplandEdge = FINE_CELLS + 1 + uplandRadius * 2;

function smoothUpland(low, high, value) {
const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
return t * t * (3 - 2 * t);
}

function createRidgedUplandSampler(seed, tx, tz) {
const samples = new Float64Array(uplandEdge * uplandEdge).fill(NaN);
const rowMinimum = new Float64Array(samples.length).fill(NaN);
const minGx = tx * FINE_CELLS - uplandRadius, minGz = tz * FINE_CELLS - uplandRadius;

function gridHeight(i, j) {
const k = j * uplandEdge + i;
if (Number.isNaN(samples[k]))
samples[k] = worldTileHeightAt(seed, (minGx + i) / FINE_CELLS, (minGz + j) / FINE_CELLS);
return samples[k];
}

function base(x, z) {
const i = x * FINE_CELLS - minGx, j = z * FINE_CELLS - minGz;
if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 ||
i >= uplandEdge || j >= uplandEdge) return worldTileHeightAt(seed, x, z);
return gridHeight(i, j);
}

function horizontalMinimum(i, row) {
const key = row * uplandEdge + i;
if (!Number.isNaN(rowMinimum[key])) return rowMinimum[key];
let low = Infinity;
for (let column = i - uplandRadius; column <= i + uplandRadius; column++) {
low = Math.min(low, gridHeight(column, row));
if (low <= uplandShore) break;
}
rowMinimum[key] = low;
return low;
}

function certifiedMinimum(x, z, height) {
const i = x * FINE_CELLS - minGx, j = z * FINE_CELLS - minGz;
let low = height;
if (Number.isInteger(i) && Number.isInteger(j) &&
i >= uplandRadius && j >= uplandRadius &&
i < uplandEdge - uplandRadius && j < uplandEdge - uplandRadius) {
for (let row = j - uplandRadius; row <= j + uplandRadius; row++) {
low = Math.min(low, horizontalMinimum(i, row));
if (low <= uplandShore) break;
}
return low;
}

for (let dz = -uplandRadius; dz <= uplandRadius; dz++) {
for (let dx = -uplandRadius; dx <= uplandRadius; dx++) {
low = Math.min(low, base(x + dx / FINE_CELLS, z + dz / FINE_CELLS));
if (low <= uplandShore) return low;
}
}
return low;
}

return (sampleSeed, x, z) => {
if (sampleSeed !== seed) throw new RangeError('Upland sampler seed mismatch');
const height = base(x, z);
if (height <= .24) return height;
const localMin = certifiedMinimum(x, z, height);
if (localMin <= uplandShore) return height;

const band = tileNoise(seed ^ 0xa4cf9b37, x * .375 + z * .25, z * 1.5 - x * .625);
const ridge = 1 - Math.abs(band);
const shape = ridge * ridge * ridge - .38;
const cover = smoothUpland(uplandShore, .26, localMin) * smoothUpland(.24, .46, height);
return Math.min(1, height + .24 * shape * cover);
};
}

function sampleWorldGridVertex(seed, gx, gz, { sampleHeight = worldTileHeightAt } = {}) {
if (!Number.isInteger(gx) || !Number.isInteger(gz)) {
throw new RangeError('gx and gz must be integers');
}
const x = gx / FINE_CELLS;
const z = gz / FINE_CELLS;
const h = sampleHeight(seed, x, z);
return [x, terrainY(h), z, h];
}

function checkerboardTileLod(tx, tz) {
if (!Number.isInteger(tx) || !Number.isInteger(tz)) {
throw new RangeError('tx and tz must be integers');
}
return ((tx + tz) & 1) === 0 ? 'fine' : 'coarse';
}

function normalizeTransitions(lod, stitched, transitions) {
if (lod !== 'fine' || !stitched) {
return Object.freeze({ north: false, south: false, east: false, west: false });
}
if (!transitions) {
return Object.freeze({ north: true, south: true, east: true, west: true });
}
return Object.freeze({
north: Boolean(transitions.north),
south: Boolean(transitions.south),
east: Boolean(transitions.east),
west: Boolean(transitions.west),
});
}

function buildWorldFineTile(seed, tx, tz, transitions, stitched, sampleHeight, vertexOrigin) {
const edge = FINE_CELLS + 1; // 33
const baseGx = tx * FINE_CELLS;
const baseGz = tz * FINE_CELLS;
const vertices = new Float32Array(edge * edge * 4);
let v = 0;
for (let j = 0; j <= FINE_CELLS; j++) {
const gz = baseGz + j;
for (let k = 0; k <= FINE_CELLS; k++) {
const [x, y, z, h] = sampleWorldGridVertex(seed, baseGx + k, gz, { sampleHeight });
vertices[v++] = vertexOrigin ? x - tx : x;
vertices[v++] = y;
vertices[v++] = vertexOrigin ? z - tz : z;
vertices[v++] = h;
}
}

const anyTransition = transitions.north || transitions.south || transitions.east || transitions.west;
const idx = [];

if (!anyTransition) {
for (let j = 0; j < FINE_CELLS; j++) {
for (let k = 0; k < FINE_CELLS; k++) {
const a = j * edge + k;
const b = a + edge;
idx.push(a, b, a + 1, a + 1, b, b + 1);
}
}
} else {
for (let j = 2; j < FINE_CELLS - 2; j++) {
for (let k = 2; k < FINE_CELLS - 2; k++) {
const a = j * edge + k;
const b = a + edge;
idx.push(a, b, a + 1, a + 1, b, b + 1);
}
}

const macroCount = FINE_CELLS / 2; // 16
for (let mj = 0; mj < macroCount; mj++) {
for (let mk = 0; mk < macroCount; mk++) {
const isNorth = mj === 0;
const isSouth = mj === macroCount - 1;
const isWest = mk === 0;
const isEast = mk === macroCount - 1;
if (!isNorth && !isSouth && !isWest && !isEast) continue;

const k0 = mk * 2;
const j0 = mj * 2;
const center = (j0 + 1) * edge + (k0 + 1);

const nw = j0 * edge + k0;
const w = (j0 + 1) * edge + k0;
const sw = (j0 + 2) * edge + k0;
const s = (j0 + 2) * edge + (k0 + 1);
const se = (j0 + 2) * edge + (k0 + 2);
const e = (j0 + 1) * edge + (k0 + 2);
const ne = j0 * edge + (k0 + 2);
const n = j0 * edge + (k0 + 1);

const ring = [nw];
if (!(isWest && transitions.west)) ring.push(w);
ring.push(sw);
if (!(isSouth && transitions.south)) ring.push(s);
ring.push(se);
if (!(isEast && transitions.east)) ring.push(e);
ring.push(ne);
if (!(isNorth && transitions.north)) ring.push(n);

for (let r = 0; r < ring.length; r++) {
const p0 = ring[r];
const p1 = ring[(r + 1) % ring.length];
idx.push(center, p0, p1);
}
}
}
}

const indices = new Uint16Array(idx);
return Object.freeze({
id: `tile_${tx}_${tz}_fine`,
key: `${tx},${tz}:fine`,
seed,
...(vertexOrigin ? { vertexOrigin } : {}),
tx,
tz,
bounds: Object.freeze({ minX: tx, maxX: tx + 1, minZ: tz, maxZ: tz + 1 }),
lod: 'fine',
cells: FINE_CELLS,
step: 1,
stitched: Boolean(stitched),
transitions,
vertices,
indices,
triangles: indices.length / 3,
vertexBytes: vertices.byteLength,
indexBytes: indices.byteLength,
});
}

function buildWorldCoarseTile(seed, tx, tz, sampleHeight, vertexOrigin) {
const edge = COARSE_CELLS + 1; // 17
const baseGx = tx * FINE_CELLS;
const baseGz = tz * FINE_CELLS;
const vertices = new Float32Array(edge * edge * 4);
const indices = new Uint16Array(COARSE_CELLS * COARSE_CELLS * 6);
let v = 0;
let i = 0;
for (let j = 0; j <= COARSE_CELLS; j++) {
const gz = baseGz + j * 2;
for (let k = 0; k <= COARSE_CELLS; k++) {
const gx = baseGx + k * 2;
const [x, y, z, h] = sampleWorldGridVertex(seed, gx, gz, { sampleHeight });
vertices[v++] = vertexOrigin ? x - tx : x;
vertices[v++] = y;
vertices[v++] = vertexOrigin ? z - tz : z;
vertices[v++] = h;
if (j < COARSE_CELLS && k < COARSE_CELLS) {
const a = j * edge + k;
const b = a + edge;
indices[i++] = a; indices[i++] = b; indices[i++] = a + 1;
indices[i++] = a + 1; indices[i++] = b; indices[i++] = b + 1;
}
}
}
return Object.freeze({
id: `tile_${tx}_${tz}_coarse`,
key: `${tx},${tz}:coarse`,
seed,
...(vertexOrigin ? { vertexOrigin } : {}),
tx,
tz,
bounds: Object.freeze({ minX: tx, maxX: tx + 1, minZ: tz, maxZ: tz + 1 }),
lod: 'coarse',
cells: COARSE_CELLS,
step: 2,
stitched: true,
transitions: Object.freeze({ north: false, south: false, east: false, west: false }),
vertices,
indices,
triangles: indices.length / 3,
vertexBytes: vertices.byteLength,
indexBytes: indices.byteLength,
});
}

function createWorldTerrainTile(
seed = 2026,
tx = 0,
tz = 0,
{
lod = checkerboardTileLod(tx, tz),
stitched = true,
transitions = null,
sampleHeight = worldTileHeightAt,
localCoordinates = false,
} = {},
) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Number.isInteger(tx) || !Number.isInteger(tz)) {
throw new RangeError('tx and tz must be integers');
}
if (lod !== 'fine' && lod !== 'coarse') {
throw new RangeError(`lod must be 'fine' or 'coarse', got ${lod}`);
}
if (typeof localCoordinates !== 'boolean') throw new TypeError('localCoordinates must be boolean');
if (localCoordinates && (Math.abs(tx)>0x40000000 || Math.abs(tz)>0x40000000)) {
throw new RangeError('Local terrain origins exceed the residency envelope');
}
const vertexOrigin = localCoordinates ? Object.freeze([tx, tz]) : null;
if (lod === 'coarse') {
return buildWorldCoarseTile(seed, tx, tz, sampleHeight, vertexOrigin);
}
const normTransitions = normalizeTransitions(lod, stitched, transitions);
return buildWorldFineTile(seed, tx, tz, normTransitions, stitched, sampleHeight, vertexOrigin);
}

function createCheckerboardTileWindow(
seed = 2026,
{
centerTx = 0,
centerTz = 0,
radius = 1,
stitched = true,
sampleHeight = worldTileHeightAt,
} = {},
) {
if (!Number.isInteger(centerTx) || !Number.isInteger(centerTz)) {
throw new RangeError('centerTx and centerTz must be integers');
}
if (!Number.isInteger(radius) || radius < 0 || radius > 4) {
throw new RangeError('radius must be an integer in [0, 4]');
}
const tiles = [];
let fineTiles = 0;
let coarseTiles = 0;
let totalTriangles = 0;
let totalGeometryBytes = 0;

for (let dz = -radius; dz <= radius; dz++) {
for (let dx = -radius; dx <= radius; dx++) {
const tx = centerTx + dx;
const tz = centerTz + dz;
const tile = createWorldTerrainTile(seed, tx, tz, { stitched, sampleHeight });
tiles.push(tile);
if (tile.lod === 'fine') fineTiles += 1;
else coarseTiles += 1;
totalTriangles += tile.triangles;
totalGeometryBytes += tile.vertexBytes + tile.indexBytes;
}
}

return Object.freeze({
seed,
centerTx,
centerTz,
radius,
stitched: Boolean(stitched),
model: WORLD_TILE_SEAM_MODEL,
bounds: Object.freeze({
minX: centerTx - radius,
maxX: centerTx + radius + 1,
minZ: centerTz - radius,
maxZ: centerTz + radius + 1,
}),
tiles: Object.freeze(tiles),
stats: Object.freeze({
tileCount: tiles.length,
fineTiles,
coarseTiles,
totalTriangles,
drawCalls: tiles.length,
skirtsUsed: false,
totalGeometryBytes,
}),
});
}

function collectTileSideHalfEdges(tile, side) {
const { vertices, indices, bounds } = tile;
const edges = new Set();
const eps = 1e-6;
const onSide = idx => {
const x = vertices[idx * 4];
const z = vertices[idx * 4 + 2];
if (side === 'west') return Math.abs(x - bounds.minX) < eps;
if (side === 'east') return Math.abs(x - bounds.maxX) < eps;
if (side === 'north') return Math.abs(z - bounds.minZ) < eps;
if (side === 'south') return Math.abs(z - bounds.maxZ) < eps;
return false;
};
for (let t = 0; t < indices.length; t += 3) {
const tri = [indices[t], indices[t + 1], indices[t + 2]];
for (let e = 0; e < 3; e++) {
const a = tri[e];
const b = tri[(e + 1) % 3];
if (onSide(a) && onSide(b)) {
edges.add(borderEdgeKey(vertices, a, b));
}
}
}
return edges;
}

function measureTileWindowContinuity(win) {
const { tiles, bounds, stitched } = win;
const byCoord = new Map(tiles.map(t => [`${t.tx},${t.tz}`, t]));
const eps = 1e-6;

const directionStats = {
north: { seams: 0, matched: 0, unmatched: 0 },
south: { seams: 0, matched: 0, unmatched: 0 },
east: { seams: 0, matched: 0, unmatched: 0 },
west: { seams: 0, matched: 0, unmatched: 0 },
};

let totalSeams = 0;
let matchedOppositeSeamEdges = 0;
let unmatchedCoarseSeamEdges = 0;
let maxSharedPositionDelta = 0;
let maxSharedElevationDelta = 0;
let maxVerticalCrackGap = 0;
let shallowCoastalSamples = 0;
let shorelineCrossings = 0;

function inspectSeam(tileA, sideA, tileB, sideB) {
totalSeams += 1;
const fineTile = tileA.lod === 'fine' ? tileA : tileB;
const fineSide = tileA.lod === 'fine' ? sideA : sideB;
const coarseTile = tileA.lod === 'coarse' ? tileA : tileB;
const coarseSide = tileA.lod === 'coarse' ? sideA : sideB;

const fineEdges = collectTileSideHalfEdges(fineTile, fineSide);
const coarseEdges = collectTileSideHalfEdges(coarseTile, coarseSide);

let matched = 0;
let unmatched = 0;
for (const edge of coarseEdges) {
const [a, b] = edge.split('->');
if (fineEdges.has(`${b}->${a}`)) matched += 1;
else unmatched += 1;
}

matchedOppositeSeamEdges += matched;
unmatchedCoarseSeamEdges += unmatched;
directionStats[fineSide].seams += 1;
directionStats[fineSide].matched += matched;
directionStats[fineSide].unmatched += unmatched;

const fineEdgeLen = FINE_CELLS + 1;
const coarseEdgeLen = COARSE_CELLS + 1;
const fineVertexOffset = (side, step) => {
if (side === 'north') return step * 4;
if (side === 'south') return (FINE_CELLS * fineEdgeLen + step) * 4;
if (side === 'west') return (step * fineEdgeLen) * 4;
return (step * fineEdgeLen + FINE_CELLS) * 4;
};
const coarseVertexOffset = (side, step) => {
if (side === 'north') return step * 4;
if (side === 'south') return (COARSE_CELLS * coarseEdgeLen + step) * 4;
if (side === 'west') return (step * coarseEdgeLen) * 4;
return (step * coarseEdgeLen + COARSE_CELLS) * 4;
};

let prevElev = null;
for (let m = 0; m <= COARSE_CELLS; m++) {
const fi = fineVertexOffset(fineSide, m * 2);
const ci = coarseVertexOffset(coarseSide, m);
for (let c = 0; c < 3; c++) {
maxSharedPositionDelta = Math.max(
maxSharedPositionDelta,
Math.abs(fineTile.vertices[fi + c] - coarseTile.vertices[ci + c]),
);
}
const elevF = fineTile.vertices[fi + 3];
const elevC = coarseTile.vertices[ci + 3];
maxSharedElevationDelta = Math.max(maxSharedElevationDelta, Math.abs(elevF - elevC));
if (elevF >= -0.08 && elevF <= 0.14) shallowCoastalSamples += 1;
if (prevElev !== null && ((prevElev < 0 && elevF >= 0) || (prevElev >= 0 && elevF < 0))) {
shorelineCrossings += 1;
}
prevElev = elevF;
}

if (!stitched) {
for (let m = 0; m < COARSE_CELLS; m++) {
const f0 = fineVertexOffset(fineSide, m * 2);
const f1 = fineVertexOffset(fineSide, m * 2 + 1);
const f2 = fineVertexOffset(fineSide, m * 2 + 2);
const coarseMidY = 0.5 * (fineTile.vertices[f0 + 1] + fineTile.vertices[f2 + 1]);
maxVerticalCrackGap = Math.max(maxVerticalCrackGap, Math.abs(fineTile.vertices[f1 + 1] - coarseMidY));
}
}
}

for (const tile of tiles) {
const eastNeighbor = byCoord.get(`${tile.tx + 1},${tile.tz}`);
if (eastNeighbor) inspectSeam(tile, 'east', eastNeighbor, 'west');
const southNeighbor = byCoord.get(`${tile.tx},${tile.tz + 1}`);
if (southNeighbor) inspectSeam(tile, 'south', southNeighbor, 'north');
}

let cornerJunctions = 0;
let maxCornerPositionDelta = 0;
const cornerVert = (tile, corner) => {
const edge = tile.cells + 1;
let idx = 0;
if (corner === 'ne') idx = tile.cells;
else if (corner === 'sw') idx = tile.cells * edge;
else if (corner === 'se') idx = tile.cells * edge + tile.cells;
return [
tile.vertices[idx * 4],
tile.vertices[idx * 4 + 1],
tile.vertices[idx * 4 + 2],
tile.vertices[idx * 4 + 3],
];
};
for (const tile of tiles) {
const eTile = byCoord.get(`${tile.tx + 1},${tile.tz}`);
const sTile = byCoord.get(`${tile.tx},${tile.tz + 1}`);
const seTile = byCoord.get(`${tile.tx + 1},${tile.tz + 1}`);
if (eTile && sTile && seTile) {
cornerJunctions += 1;
const samples = [
cornerVert(tile, 'se'),
cornerVert(eTile, 'sw'),
cornerVert(sTile, 'ne'),
cornerVert(seTile, 'nw'),
];
for (let s = 1; s < samples.length; s++) {
for (let c = 0; c < 4; c++) {
maxCornerPositionDelta = Math.max(maxCornerPositionDelta, Math.abs(samples[0][c] - samples[s][c]));
}
}
}
}

const allHalfEdges = new Map();
let duplicateHalfEdges = 0;
for (const tile of tiles) {
const { vertices, indices } = tile;
for (let t = 0; t < indices.length; t += 3) {
const tri = [indices[t], indices[t + 1], indices[t + 2]];
for (let e = 0; e < 3; e++) {
const key = borderEdgeKey(vertices, tri[e], tri[(e + 1) % 3]);
const prev = allHalfEdges.get(key) || 0;
if (prev > 0) duplicateHalfEdges += 1;
allHalfEdges.set(key, prev + 1);
}
}
}

const onOuterPerimeter = key => {
const [aStr, bStr] = key.split('->');
const [ax, , az] = aStr.split(',').map(Number);
const [bx, , bz] = bStr.split(',').map(Number);
return (
(Math.abs(ax - bounds.minX) < eps && Math.abs(bx - bounds.minX) < eps)
|| (Math.abs(ax - bounds.maxX) < eps && Math.abs(bx - bounds.maxX) < eps)
|| (Math.abs(az - bounds.minZ) < eps && Math.abs(bz - bounds.minZ) < eps)
|| (Math.abs(az - bounds.maxZ) < eps && Math.abs(bz - bounds.maxZ) < eps)
);
};

let openInteriorHalfEdges = 0;
for (const key of allHalfEdges.keys()) {
if (onOuterPerimeter(key)) continue;
const [a, b] = key.split('->');
if (!allHalfEdges.has(`${b}->${a}`)) openInteriorHalfEdges += 1;
}

return Object.freeze({
seed: win.seed,
stitched,
tileCount: tiles.length,
totalSeams,
matchedOppositeSeamEdges,
unmatchedCoarseSeamEdges,
directionStats: Object.freeze({
north: Object.freeze({ ...directionStats.north }),
south: Object.freeze({ ...directionStats.south }),
east: Object.freeze({ ...directionStats.east }),
west: Object.freeze({ ...directionStats.west }),
}),
cornerJunctions,
maxCornerPositionDelta,
maxSharedPositionDelta,
maxSharedElevationDelta,
maxVerticalCrackGap: Number(maxVerticalCrackGap.toFixed(6)),
duplicateHalfEdges,
openInteriorHalfEdges,
watertightWindow:
maxSharedPositionDelta === 0
&& maxSharedElevationDelta === 0
&& maxCornerPositionDelta === 0
&& unmatchedCoarseSeamEdges === 0
&& duplicateHalfEdges === 0
&& openInteriorHalfEdges === 0
&& maxVerticalCrackGap === 0,
shallowCoastalSamples,
shorelineCrossings,
crossesShallowCoast: shallowCoastalSamples > 0 && shorelineCrossings > 0,
});
}

return {FINE_CELLS,COARSE_CELLS,GLOBAL_X_CELLS,GLOBAL_Z_CELLS,SHARED_BORDER_GX,SEAM_MODEL,sampleGlobalGridVertex,createMixedLodTilePair,measureSeamContinuity,createMixedTerrainSeamRenderer,WORLD_TILE_SEAM_MODEL,worldTileHeightAt,createRidgedUplandSampler,sampleWorldGridVertex,checkerboardTileLod,createWorldTerrainTile,createCheckerboardTileWindow,measureTileWindowContinuity};
};
m[2]=()=>{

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
m[3]=()=>{

const {createRenderer}=load(15);
const {createTerrainMesh}=load(8);
const {createSettlement}=load(13);
const {expandProp}=load(10);
const {TEMPLATES}=load(14);
const {roofDetails}=load(12);
const {ROOF_DETAIL_STRIDE,
createRoofDetailGeometry,
packRoofDetails,}=load(11);

const instancedVertex = `#version 300 es
layout(location=0) in vec4 localVertex;
layout(location=1) in vec3 instOrigin;
layout(location=2) in vec3 instSize;
layout(location=3) in vec3 instRotPal;
uniform vec3 eye;
uniform float aspect;
out vec3 point;
out float elevation;
out float depth;
void main() {
  float lx = localVertex.x * instSize.x;
  float ly = localVertex.y * instSize.y;
  float lz = localVertex.z * instSize.z;
  float c = instRotPal.x;
  float s = instRotPal.y;
  vec3 world = vec3(
    instOrigin.x + c * lx + s * lz,
    instOrigin.y + ly,
    instOrigin.z - s * lx + c * lz
  );
  vec3 forward = normalize(vec3(0., .12, 0.) - eye);
  vec3 right = normalize(cross(forward, vec3(0., 1., 0.)));
  vec3 up = cross(right, forward);
  vec3 delta = world - eye;
  depth = dot(delta, forward);
  point = world;
  elevation = 2.0 + instRotPal.z + localVertex.w * 8.0;
  float portraitFit = min(1., aspect);
  gl_Position = vec4(
    dot(delta, right) * 1.9 * portraitFit / aspect,
    dot(delta, up) * 1.9 * portraitFit,
    1.02531646 * depth - .20253165,
    depth
  );
}`;

const instancedFragment = `#version 300 es
precision highp float;
in vec3 point;
in float elevation;
in float depth;
out vec4 color;
void main() {
  vec3 palette[6] = vec3[6](
    vec3(.84, .61, .39),
    vec3(.74, .74, .65),
    vec3(.87, .79, .55),
    vec3(.62, .67, .68),
    vec3(.91, .69, .51),
    vec3(.63, .54, .46)
  );
  bool roof = elevation > 9.;
  int index = clamp(int(floor(elevation + .5)) - (roof ? 10 : 2), 0, 5);
  vec3 normal = normalize(cross(dFdx(point), dFdy(point)));
  if (!gl_FrontFacing) normal = -normal;
  float lambert = .63 + .37 * abs(dot(normal, normalize(vec3(-.55, 1., .35))));
  vec3 result = (roof ? mix(vec3(.34, .13, .09), palette[index], .22) : palette[index]) * lambert;
  color = vec4(mix(result, vec3(.51, .64, .69), clamp((depth - 1.2) * .12, 0., .42)), 1.);
}`;

function link(gl) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate the roof-detail program.');
try {
for (const [type, source] of [[gl.VERTEX_SHADER, instancedVertex], [gl.FRAGMENT_SHADER, instancedFragment]]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('WebGL could not allocate a roof-detail shader.');
try {
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
throw new Error(gl.getShaderInfoLog(shader) || 'Roof-detail shader compilation failed.');
}
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
throw new Error(gl.getProgramInfoLog(program) || 'Roof-detail program link failed.');
}
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function roofDetailTransportStats(geometry, packet) {
const prototypeVertexBytes = geometry.vertices.byteLength;
const prototypeIndexBytes = geometry.indices.byteLength;
const prototypeBytes = prototypeVertexBytes + prototypeIndexBytes;
const instanceRecordBytes = packet.records.byteLength;
const packedTotalBytes = prototypeBytes + instanceRecordBytes;
const cpuExpandedBytes = packet.instanceCount * prototypeBytes;
const bytesSaved = cpuExpandedBytes - packedTotalBytes;
const reductionPercent = cpuExpandedBytes > 0
? Number(((bytesSaved / cpuExpandedBytes) * 100).toFixed(2))
: 0;
return {
instanceCount: packet.instanceCount,
strideFloats: ROOF_DETAIL_STRIDE,
strideBytes: ROOF_DETAIL_STRIDE * Float32Array.BYTES_PER_ELEMENT,
prototypeVertices: geometry.vertices.length / 4,
prototypeIndices: geometry.indices.length,
trianglesPerInstance: geometry.indices.length / 3,
totalDetailTriangles: (geometry.indices.length / 3) * packet.instanceCount,
prototypeVertexBytes,
prototypeIndexBytes,
prototypeBytes,
instanceRecordBytes,
packedTotalBytes,
cpuExpandedBytes,
bytesSaved,
reductionPercent,
};
}

function buildCanonicalSettlementMesh(seed = 2026, cells = 96, { includeCpuDetails = false } = {}) {
const base = createTerrainMesh(seed, cells);
const { props } = createSettlement(seed);
const vertices = [...base.vertices];
const indices = [...base.indices];
for (const p of props) {
const geometry = expandProp(p);
geometry.slots.forEach((slot, ti) => {
for (let k = 0; k < 3; k++) {
const i = geometry.indices[3 * ti + k] * 3;
indices.push(vertices.length / 4);
vertices.push(...geometry.positions.subarray(i, i + 3), 2 + p.palette + slot * 8);
}
});
}
if (includeCpuDetails) {
for (const item of roofDetails(seed, props)) {
const c = Math.cos(item.rotationY);
const s = Math.sin(item.rotationY);
for (const [template, offset, scale, slot] of [
[TEMPLATES.body, 0, item.height, 0],
[TEMPLATES.flat, item.height, 0, 1],
]) {
const first = vertices.length / 4;
for (let i = 0; i < template.vertices.length; i += 6) {
const x = template.vertices[i] * item.width;
const z = template.vertices[i + 2] * item.depth;
vertices.push(
item.x + c * x + s * z,
item.y + offset + template.vertices[i + 1] * scale,
item.z - s * x + c * z,
2 + item.palette + slot * 8,
);
}
for (const idx of template.indices) indices.push(first + idx);
}
}
}
if (vertices.length / 4 > 65536) {
throw new RangeError('Control exceeds Uint16 index bounds');
}
return {
vertices: Float32Array.from(vertices),
indices: Uint16Array.from(indices),
props,
};
}

function createRoofDetailData(seed = 2026, props = createSettlement(seed).props) {
const geometry = createRoofDetailGeometry();
const packet = packRoofDetails(seed, props);
return { geometry, packet, transport: roofDetailTransportStats(geometry, packet) };
}

function createRoofDetailInstancedRenderer(
canvas,
{ geometry, packet, detailsEnabled = true, createBaseRenderer = createRenderer } = {},
) {
if (!geometry || !packet) {
throw new TypeError('geometry and packet are required');
}
const base = createBaseRenderer(canvas);
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
if (!gl) {
base.dispose();
throw new Error('This browser did not provide WebGL 2.');
}

let program = null;
let vao = null;
let protoVb = null;
let protoIb = null;
let instVb = null;
let disposed = false;
let enabled = Boolean(detailsEnabled);

function disposeLocal() {
if (gl.isContextLost()) return;
if (vao) gl.deleteVertexArray(vao);
if (protoVb) gl.deleteBuffer(protoVb);
if (protoIb) gl.deleteBuffer(protoIb);
if (instVb) gl.deleteBuffer(instVb);
if (program) gl.deleteProgram(program);
vao = protoVb = protoIb = instVb = program = null;
}

try {
program = link(gl);
vao = gl.createVertexArray();
protoVb = gl.createBuffer();
protoIb = gl.createBuffer();
instVb = gl.createBuffer();
if (!vao || !protoVb || !protoIb || !instVb) {
throw new Error('WebGL could not allocate roof-detail buffers.');
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, protoVb);
gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, protoIb);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);

const stride = ROOF_DETAIL_STRIDE * Float32Array.BYTES_PER_ELEMENT;
gl.bindBuffer(gl.ARRAY_BUFFER, instVb);
gl.bufferData(gl.ARRAY_BUFFER, packet.records, gl.STATIC_DRAW);
for (const [location, offsetFloats] of [[1, 0], [2, 3], [3, 6]]) {
gl.enableVertexAttribArray(location);
gl.vertexAttribPointer(location, 3, gl.FLOAT, false, stride, offsetFloats * 4);
gl.vertexAttribDivisor(location, 1);
}

gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
const err = gl.getError();
if (err !== gl.NO_ERROR) throw new Error(`Roof-detail upload failed (GL ${err}).`);
} catch (error) {
disposeLocal();
base.dispose();
throw error;
}

const eyeLoc = gl.getUniformLocation(program, 'eye');
const aspectLoc = gl.getUniformLocation(program, 'aspect');
const indexCount = geometry.indices.length;
const instanceCount = packet.instanceCount;
const transport = roofDetailTransportStats(geometry, packet);

return {
setMesh: base.setMesh,
setDetails(next) {
enabled = Boolean(next);
},
getDetails() {
return enabled;
},
draw(eye) {
if (disposed || gl.isContextLost()) return false;
if (!base.draw(eye)) return false;
if (!enabled || instanceCount === 0) return true;
gl.useProgram(program);
gl.bindVertexArray(vao);
gl.uniform3fv(eyeLoc, eye);
gl.uniform1f(aspectLoc, canvas.width / canvas.height);
gl.drawElementsInstanced(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0, instanceCount);
gl.bindVertexArray(null);
return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
},
getStats() {
return {
detailsEnabled: enabled,
baseDrawCalls: 1,
instancedDetailDrawCalls: enabled && instanceCount > 0 ? 1 : 0,
totalDrawCalls: enabled && instanceCount > 0 ? 2 : 1,
transport,
};
},
dispose() {
if (disposed) return;
disposed = true;
disposeLocal();
base.dispose();
},
};
}
return {roofDetailTransportStats,buildCanonicalSettlementMesh,createRoofDetailData,createRoofDetailInstancedRenderer};
};
m[4]=()=>{

const {controlShaders}=load(15);
const {MAX_TRAIL_SEGMENTS,
TRAIL_HALF_WIDTH,
TRAIL_MAX_AA,
TRAIL_VERGE_FACTOR,}=load(5);

const trailUniformsGlsl = `
uniform int trailSegmentCount;
uniform float trailHalfWidth;
uniform float trailVergeFactor;
uniform float trailMaxAa;
uniform vec4 trailSegs[${MAX_TRAIL_SEGMENTS}];

float trailDistanceXZ(vec2 p) {
  float best = 1e9;
  for (int i = 0; i < ${MAX_TRAIL_SEGMENTS}; i++) {
    if (i >= trailSegmentCount) break;
    vec4 seg = trailSegs[i];
    vec2 a = seg.xy;
    vec2 b = seg.zw;
    vec2 ab = b - a;
    float denom = dot(ab, ab);
    float t = denom > 1e-8 ? clamp(dot(p - a, ab) / denom, 0., 1.) : 0.;
    float d = length(p - (a + ab * t));
    best = min(best, d);
  }
  return best;
}
`;

const [controlVertex, controlFragment] = controlShaders();
const trailFragment = controlFragment
.replace('void main(){', trailUniformsGlsl + '\nvoid main(){')
.replace(
'vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));',
`vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));
  if(trailSegmentCount>0){
    float td = trailDistanceXZ(point.xz);
    float aa = clamp(fwidth(td), .0010, trailMaxAa);
    if(elevation>.012 && elevation<=1.5){
      float vergeOuter = trailHalfWidth * trailVergeFactor;
      float core = 1. - smoothstep(trailHalfWidth - aa, trailHalfWidth + aa, td);
      float verge = (1. - smoothstep(vergeOuter - aa, vergeOuter + aa, td)) * (1. - core);
      vec3 pathCol = vec3(.78, .69, .50) * light;
      vec3 vergeCol = vec3(.44, .38, .27) * light;
      result = mix(result, vergeCol, verge * .72);
      result = mix(result, pathCol, core * .92);
    }
  }`,
);

function link(gl, fragSource) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate terrain-trail program.');
try {
for (const [type, source] of [[gl.VERTEX_SHADER, controlVertex], [gl.FRAGMENT_SHADER, fragSource]]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('WebGL could not allocate terrain-trail shader.');
try {
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
throw new Error(gl.getShaderInfoLog(shader) || 'Terrain-trail shader compilation failed.');
}
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
throw new Error(gl.getProgramInfoLog(program) || 'Terrain-trail program link failed.');
}
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function createTerrainTrailRenderer(canvas, { trail = null, trailEnabled = true } = {}) {
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
if (!gl) throw new Error('This browser did not provide WebGL 2.');

const controlProgram = link(gl, controlFragment);
let trailProgram = null;
let trailUniforms = null;
const vao = gl.createVertexArray();
const vb = gl.createBuffer();
const ib = gl.createBuffer();
let count = 0;
let disposed = false;
let activeTrail = trail;
let enabled = Boolean(trailEnabled);

function hasRenderableTrail() {
return Boolean(enabled && activeTrail && activeTrail.hasRoute !== false && activeTrail.segmentCount > 0);
}

function ensureTrailProgram() {
if (trailProgram) return;
trailProgram = link(gl, trailFragment);
trailUniforms = {
eye: gl.getUniformLocation(trailProgram, 'eye'),
aspect: gl.getUniformLocation(trailProgram, 'aspect'),
trailSegmentCount: gl.getUniformLocation(trailProgram, 'trailSegmentCount'),
trailHalfWidth: gl.getUniformLocation(trailProgram, 'trailHalfWidth'),
trailVergeFactor: gl.getUniformLocation(trailProgram, 'trailVergeFactor'),
trailMaxAa: gl.getUniformLocation(trailProgram, 'trailMaxAa'),
trailSegs: gl.getUniformLocation(trailProgram, 'trailSegs[0]'),
};
}

function dispose() {
if (disposed) return;
disposed = true;
if (gl.isContextLost()) return;
gl.deleteVertexArray(vao);
gl.deleteBuffer(vb);
gl.deleteBuffer(ib);
gl.deleteProgram(controlProgram);
if (trailProgram) gl.deleteProgram(trailProgram);
}

if (!vao || !vb || !ib) {
dispose();
throw new Error('WebGL could not allocate terrain-trail buffers.');
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.enable(gl.DEPTH_TEST);
gl.clearColor(0.37, 0.54, 0.62, 1);

const controlUniforms = {
eye: gl.getUniformLocation(controlProgram, 'eye'),
aspect: gl.getUniformLocation(controlProgram, 'aspect'),
};

if (hasRenderableTrail()) ensureTrailProgram();

return {
setMesh({ vertices, indices }) {
if (disposed || gl.isContextLost()) return;
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
count = indices.length;
},
setTrail(nextTrail) {
if (nextTrail && nextTrail.segmentCount > MAX_TRAIL_SEGMENTS) {
throw new RangeError(`Trail exceeds MAX_TRAIL_SEGMENTS (${MAX_TRAIL_SEGMENTS})`);
}
activeTrail = nextTrail || null;
if (!disposed && !gl.isContextLost() && hasRenderableTrail()) ensureTrailProgram();
},
setTrailEnabled(next) {
enabled = Boolean(next);
if (!disposed && !gl.isContextLost() && hasRenderableTrail()) ensureTrailProgram();
},
getTrailEnabled() {
return enabled;
},
draw(eye) {
if (disposed || gl.isContextLost()) return false;
gl.viewport(0, 0, canvas.width, canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
const useTrail = hasRenderableTrail();
if (useTrail) ensureTrailProgram();
const prog = useTrail ? trailProgram : controlProgram;
const u = useTrail ? trailUniforms : controlUniforms;
gl.useProgram(prog);
gl.bindVertexArray(vao);
gl.uniform3fv(u.eye, eye);
gl.uniform1f(u.aspect, canvas.width / canvas.height);
if (useTrail) {
gl.uniform1i(u.trailSegmentCount, activeTrail.segmentCount);
gl.uniform1f(u.trailHalfWidth, activeTrail.halfWidth ?? TRAIL_HALF_WIDTH);
gl.uniform1f(u.trailVergeFactor, activeTrail.vergeFactor ?? TRAIL_VERGE_FACTOR);
gl.uniform1f(u.trailMaxAa, activeTrail.maxShaderAa ?? TRAIL_MAX_AA);
gl.uniform4fv(u.trailSegs, activeTrail.packedSegments);
}
gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
},
getStats() {
return {
trailEnabled: enabled,
hasRoute: Boolean(activeTrail && activeTrail.hasRoute !== false && activeTrail.segmentCount > 0),
drawCalls: 1,
extraPasses: 0,
extraGeometryBytes: 0,
segmentCount: activeTrail ? activeTrail.segmentCount : 0,
maxSegments: MAX_TRAIL_SEGMENTS,
uniformPayloadBytes: MAX_TRAIL_SEGMENTS * 16,
};
},
dispose,
};
}
return {createTerrainTrailRenderer};
};
m[5]=()=>{

const {heightAt}=load(61);
const {createTerrainMesh}=load(8);
const {createSettlement}=load(13);
const {createVegetationGroundSampler}=load(53);

const MAX_TRAIL_SEGMENTS = 32;
const TRAIL_HALF_WIDTH = 0.010;
const TRAIL_VERGE_FACTOR = 1.40;
const TRAIL_MAX_AA = 0.0020;
const TRAIL_PAINTED_HALF_WIDTH = Number(
(TRAIL_HALF_WIDTH * TRAIL_VERGE_FACTOR + TRAIL_MAX_AA).toFixed(6),
);
const BUILDING_CLEARANCE_MARGIN = 0.0015;
const REQUIRED_BUILDING_CLEARANCE = Number(
(TRAIL_PAINTED_HALF_WIDTH + BUILDING_CLEARANCE_MARGIN).toFixed(6),
);
const MIN_TRAIL_ELEVATION = 0.025;
const GRID_STEP_SLOPE_HEURISTIC = 0.95;

const TRAIL_GRADING_MODEL = Object.freeze({
kind: 'surface-conforming-analytic-mask',
terrainCutFill: false,
enforcesFinalSlopeCap: false,
maxSegments: MAX_TRAIL_SEGMENTS,
halfWidth: TRAIL_HALF_WIDTH,
vergeFactor: TRAIL_VERGE_FACTOR,
maxShaderAa: TRAIL_MAX_AA,
paintedBandHalfWidth: TRAIL_PAINTED_HALF_WIDTH,
requiredBuildingClearance: REQUIRED_BUILDING_CLEARANCE,
minElevation: MIN_TRAIL_ELEVATION,
gridStepSlopeHeuristic: GRID_STEP_SLOPE_HEURISTIC,
note:
'Trail conforms directly to the unmodified indexed terrain triangles (48 or 96) via an analytically equivalent terrain shading mask (0 extra draw calls, 0 floating, 0 z-fighting). Continuous segment-vs-inflated-OBB clearance covers the full painted band including verge and bounded shader AA. gridStepSlopeHeuristic (0.95) is a grid-edge search heuristic, not a final slope cap; dense 256-subdivision centerline slopes are reported honestly per LOD.',
});

const GRID_SIZE = 96;
const GRID_MIN = -0.92;
const GRID_MAX = 0.92;
const GRID_STEP = (GRID_MAX - GRID_MIN) / (GRID_SIZE - 1);

function gridToWorld(idx) {
return GRID_MIN + idx * GRID_STEP;
}

function worldToGrid(coord) {
return Math.max(0, Math.min(GRID_SIZE - 1, Math.round((coord - GRID_MIN) / GRID_STEP)));
}

function distanceToBuildingFootprint(x, z, prop) {
const dx = x - prop.x;
const dz = z - prop.z;
const c = Math.cos(prop.rotationY);
const s = Math.sin(prop.rotationY);
const lx = c * dx - s * dz;
const lz = s * dx + c * dz;
const qx = Math.abs(lx) - prop.width * 0.5;
const qz = Math.abs(lz) - prop.depth * 0.5;
if (qx <= 0 && qz <= 0) return Math.max(qx, qz);
return Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
}

function minClearanceToBuildings(x, z, props) {
let best = Infinity;
for (const prop of props) {
const d = distanceToBuildingFootprint(x, z, prop);
if (d < best) best = d;
}
return best;
}

function segmentIntersectsInflatedOBB(a, b, prop, radius) {
const c = Math.cos(prop.rotationY);
const s = Math.sin(prop.rotationY);
const dax = a.x - prop.x;
const daz = a.z - prop.z;
const dbx = b.x - prop.x;
const dbz = b.z - prop.z;

const x0 = c * dax - s * daz;
const z0 = s * dax + c * daz;
const x1 = c * dbx - s * dbz;
const z1 = s * dbx + c * dbz;

const hx = prop.width * 0.5 + radius;
const hz = prop.depth * 0.5 + radius;
const dx = x1 - x0;
const dz = z1 - z0;

let tMin = 0;
let tMax = 1;

if (Math.abs(dx) < 1e-12) {
if (x0 < -hx || x0 > hx) return false;
} else {
let tx1 = (-hx - x0) / dx;
let tx2 = (hx - x0) / dx;
if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
tMin = Math.max(tMin, tx1);
tMax = Math.min(tMax, tx2);
if (tMin > tMax) return false;
}

if (Math.abs(dz) < 1e-12) {
if (z0 < -hz || z0 > hz) return false;
} else {
let tz1 = (-hz - z0) / dz;
let tz2 = (hz - z0) / dz;
if (tz1 > tz2) [tz1, tz2] = [tz2, tz1];
tMin = Math.max(tMin, tz1);
tMax = Math.min(tMax, tz2);
if (tMin > tMax) return false;
}

return tMin <= tMax;
}

function segmentClearsAllBuildings(a, b, props, radius = REQUIRED_BUILDING_CLEARANCE) {
for (const prop of props) {
if (segmentIntersectsInflatedOBB(a, b, prop, radius)) return false;
}
return true;
}

function isPointNavigable(seed, x, z, props, sampler, requiredClearance = REQUIRED_BUILDING_CLEARANCE) {
if (Math.abs(x) > 0.96 || Math.abs(z) > 0.96) return false;
if (heightAt(seed, x, z) < MIN_TRAIL_ELEVATION) return false;
if (sampler.heightAt(x, z) <= 0.01) return false;
return minClearanceToBuildings(x, z, props) >= requiredClearance;
}

function isSegmentNavigable(seed, a, b, props, sampler, waterSamples = 64) {
if (!segmentClearsAllBuildings(a, b, props, REQUIRED_BUILDING_CLEARANCE)) return false;
const len = Math.hypot(b.x - a.x, b.z - a.z);
if (len === 0) return true;
for (let i = 0; i <= waterSamples; i++) {
const t = i / waterSamples;
const x = a.x + (b.x - a.x) * t;
const z = a.z + (b.z - a.z) * t;
if (Math.abs(x) > 0.96 || Math.abs(z) > 0.96) return false;
if (heightAt(seed, x, z) < MIN_TRAIL_ELEVATION) return false;
if (sampler.heightAt(x, z) <= 0.01) return false;
}
return true;
}

function makeNoRoute(seed, reason, anchorA = null, anchorB = null) {
return Object.freeze({
status: 'no-route',
hasRoute: false,
reason,
seed,
anchorA,
anchorB,
waypoints: Object.freeze([]),
segmentCount: 0,
packedSegments: new Float32Array(MAX_TRAIL_SEGMENTS * 4),
halfWidth: TRAIL_HALF_WIDTH,
vergeFactor: TRAIL_VERGE_FACTOR,
maxShaderAa: TRAIL_MAX_AA,
paintedBandHalfWidth: TRAIL_PAINTED_HALF_WIDTH,
totalLength: 0,
grading: TRAIL_GRADING_MODEL,
});
}

function selectTrailEndpoints(seed, props, sampler) {
if (props.length < 2) {
return { ok: false, reason: 'insufficient-settlement-props', anchorA: null, anchorB: null };
}

const hubACandidates = props.filter(p => p.x > 0.12 && p.z > 0.10);
const hubBCandidates = props.filter(p => p.x < -0.10 && p.z < 0.05);
const listA = hubACandidates.length ? hubACandidates : props;
const listB = hubBCandidates.length ? hubBCandidates : props;

let anchorA = listA[0];
let anchorB = listB[0];
let bestDist = -1;
for (const a of listA) {
for (const b of listB) {
if (a.index === b.index) continue;
const d = Math.hypot(b.x - a.x, b.z - a.z);
if (d > bestDist + 1e-9) {
bestDist = d;
anchorA = a;
anchorB = b;
}
}
}

const frozenA = Object.freeze({ index: anchorA.index, x: anchorA.x, z: anchorA.z, baseY: anchorA.baseY });
const frozenB = Object.freeze({ index: anchorB.index, x: anchorB.x, z: anchorB.z, baseY: anchorB.baseY });

function findNearbyTrailhead(anchor) {
const gx0 = worldToGrid(anchor.x);
const gz0 = worldToGrid(anchor.z);
for (let radius = 1; radius <= 7; radius++) {
let best = null;
let bestScore = Infinity;
for (let dz = -radius; dz <= radius; dz++) {
for (let dx = -radius; dx <= radius; dx++) {
if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
const gx = gx0 + dx;
const gz = gz0 + dz;
if (gx < 0 || gx >= GRID_SIZE || gz < 0 || gz >= GRID_SIZE) continue;
const x = gridToWorld(gx);
const z = gridToWorld(gz);
if (!isPointNavigable(seed, x, z, props, sampler)) continue;
const dist = Math.hypot(x - anchor.x, z - anchor.z);
if (dist < bestScore) {
bestScore = dist;
best = { gx, gz, x, z };
}
}
}
if (best) return best;
}
return null;
}

const start = findNearbyTrailhead(anchorA);
const end = findNearbyTrailhead(anchorB);
if (!start || !end) {
return { ok: false, reason: 'no-navigable-trailhead', anchorA: frozenA, anchorB: frozenB };
}
return { ok: true, anchorA: frozenA, anchorB: frozenB, start, end };
}

function findGridRoute(seed, props, sampler, start, end) {
const total = GRID_SIZE * GRID_SIZE;
const navigable = new Uint8Array(total);
const heights = new Float32Array(total);
for (let gz = 0; gz < GRID_SIZE; gz++) {
const z = gridToWorld(gz);
for (let gx = 0; gx < GRID_SIZE; gx++) {
const x = gridToWorld(gx);
const id = gz * GRID_SIZE + gx;
if (isPointNavigable(seed, x, z, props, sampler)) {
navigable[id] = 1;
heights[id] = sampler.heightAt(x, z);
}
}
}

const startId = start.gz * GRID_SIZE + start.gx;
const endId = end.gz * GRID_SIZE + end.gx;
const gScore = new Float64Array(total).fill(Infinity);
const fScore = new Float64Array(total).fill(Infinity);
const cameFrom = new Int32Array(total).fill(-1);
const closed = new Uint8Array(total);
const open = [startId];
gScore[startId] = 0;
fScore[startId] = Math.hypot(end.x - start.x, end.z - start.z);

const dirs = [
[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
[-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2],
];

while (open.length > 0) {
let bestIdx = 0;
let bestF = fScore[open[0]];
for (let i = 1; i < open.length; i++) {
const f = fScore[open[i]];
if (f < bestF) {
bestF = f;
bestIdx = i;
}
}
const current = open.splice(bestIdx, 1)[0];
if (current === endId) {
const path = [];
let cur = current;
while (cur !== -1) {
const gx = cur % GRID_SIZE;
const gz = Math.floor(cur / GRID_SIZE);
path.push({ x: gridToWorld(gx), z: gridToWorld(gz) });
cur = cameFrom[cur];
}
path.reverse();
return path;
}
if (closed[current]) continue;
closed[current] = 1;

const cx = current % GRID_SIZE;
const cz = Math.floor(current / GRID_SIZE);
const ca = { x: gridToWorld(cx), z: gridToWorld(cz) };
const ch = heights[current];

for (const [dx, dz, stepUnits] of dirs) {
const nx = cx + dx;
const nz = cz + dz;
if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
const next = nz * GRID_SIZE + nx;
if (!navigable[next] || closed[next]) continue;
const dist = stepUnits * GRID_STEP;
const slope = Math.abs(heights[next] - ch) / dist;
if (slope > 2.2) continue;
const nb = { x: gridToWorld(nx), z: gridToWorld(nz) };
if (!segmentClearsAllBuildings(ca, nb, props, REQUIRED_BUILDING_CLEARANCE)) continue;

const excessSlope = Math.max(0, slope - GRID_STEP_SLOPE_HEURISTIC);
const stepCost = dist * (1 + 4.5 * slope + 1.2 * slope * slope + 25 * excessSlope * excessSlope);
const tentativeG = gScore[current] + stepCost;
if (tentativeG < gScore[next]) {
cameFrom[next] = current;
gScore[next] = tentativeG;
fScore[next] = tentativeG + Math.hypot(end.x - nb.x, end.z - nb.z);
open.push(next);
}
}
}
return null;
}

function simplifyConstrainedRoute(seed, rawPath, props, sampler) {
const reduced = [rawPath[0]];
let i = 0;
while (i < rawPath.length - 1) {
let furthest = i + 1;
for (let j = rawPath.length - 1; j > i + 1; j--) {
if (isSegmentNavigable(seed, rawPath[i], rawPath[j], props, sampler, 64)) {
furthest = j;
break;
}
}
reduced.push(rawPath[furthest]);
i = furthest;
}

while (reduced.length - 1 > MAX_TRAIL_SEGMENTS) {
let bestDrop = -1;
let bestErr = Infinity;
for (let k = 1; k < reduced.length - 1; k++) {
const prev = reduced[k - 1];
const cur = reduced[k];
const next = reduced[k + 1];
if (!isSegmentNavigable(seed, prev, next, props, sampler, 64)) continue;
const dx = next.x - prev.x;
const dz = next.z - prev.z;
const len = Math.hypot(dx, dz) || 1;
const err = Math.abs(dz * (cur.x - prev.x) - dx * (cur.z - prev.z)) / len;
if (err < bestErr) {
bestErr = err;
bestDrop = k;
}
}
if (bestDrop === -1) return null;
reduced.splice(bestDrop, 1);
}
return reduced.length - 1 <= MAX_TRAIL_SEGMENTS ? reduced : null;
}

function createTerrainTrail(seed = 2026, props = createSettlement(seed).props) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Array.isArray(props)) {
throw new TypeError('props must be an array');
}

const refCells = 96;
const refTerrain = createTerrainMesh(seed, refCells);
const refSampler = createVegetationGroundSampler(refTerrain, refCells);
const endpoints = selectTrailEndpoints(seed, props, refSampler);
if (!endpoints.ok) {
return makeNoRoute(seed, endpoints.reason, endpoints.anchorA, endpoints.anchorB);
}

const rawPath = findGridRoute(seed, props, refSampler, endpoints.start, endpoints.end);
if (!rawPath) {
return makeNoRoute(seed, 'no-navigable-path', endpoints.anchorA, endpoints.anchorB);
}

const waypoints = simplifyConstrainedRoute(seed, rawPath, props, refSampler);
if (!waypoints || waypoints.length < 2) {
return makeNoRoute(seed, 'exceeded-segment-cap', endpoints.anchorA, endpoints.anchorB);
}

const segmentCount = waypoints.length - 1;
const packedSegments = new Float32Array(MAX_TRAIL_SEGMENTS * 4);
let totalLength = 0;
for (let i = 0; i < segmentCount; i++) {
const a = waypoints[i];
const b = waypoints[i + 1];
packedSegments[i * 4] = a.x;
packedSegments[i * 4 + 1] = a.z;
packedSegments[i * 4 + 2] = b.x;
packedSegments[i * 4 + 3] = b.z;
totalLength += Math.hypot(b.x - a.x, b.z - a.z);
}

return Object.freeze({
status: 'ok',
hasRoute: true,
reason: null,
seed,
anchorA: endpoints.anchorA,
anchorB: endpoints.anchorB,
waypoints: Object.freeze(waypoints.map(p => Object.freeze({ x: p.x, z: p.z }))),
segmentCount,
packedSegments,
halfWidth: TRAIL_HALF_WIDTH,
vergeFactor: TRAIL_VERGE_FACTOR,
maxShaderAa: TRAIL_MAX_AA,
paintedBandHalfWidth: TRAIL_PAINTED_HALF_WIDTH,
totalLength: Number(totalLength.toFixed(4)),
grading: TRAIL_GRADING_MODEL,
});
}

function groundTrailToTerrain(
trail,
terrain,
cells,
props = createSettlement(trail.seed).props,
subdivisionsPerSegment = 256,
) {
const sampler = createVegetationGroundSampler(terrain, cells);
if (!trail.hasRoute || trail.segmentCount === 0) {
return Object.freeze({
...trail,
cells,
groundedWaypoints: Object.freeze([]),
metrics: Object.freeze({
hasRoute: false,
reason: trail.reason ?? 'no-route',
cells,
segmentCount: 0,
waypointCount: 0,
totalLength: 0,
subdivisionsPerSegment,
minRawElevation: null,
minSurfaceY: null,
minBuildingClearance: null,
samplesInsidePaintedBand: 0,
maxDenseCenterlineSlope: null,
avoidsWater: true,
avoidsBuildings: true,
}),
});
}

const groundedWaypoints = trail.waypoints.map(p => Object.freeze({
x: p.x,
y: sampler.heightAt(p.x, p.z),
z: p.z,
rawElevation: heightAt(trail.seed, p.x, p.z),
}));

let minRawElevation = Infinity;
let minSurfaceY = Infinity;
let minBuildingClearance = Infinity;
let samplesInsidePaintedBand = 0;
let maxDenseCenterlineSlope = 0;

for (let i = 0; i < trail.segmentCount; i++) {
const a = trail.waypoints[i];
const b = trail.waypoints[i + 1];
const segLen = Math.hypot(b.x - a.x, b.z - a.z);
const stepLen = segLen / subdivisionsPerSegment;
let prevY = sampler.heightAt(a.x, a.z);
for (let s = 0; s <= subdivisionsPerSegment; s++) {
const t = s / subdivisionsPerSegment;
const x = a.x + (b.x - a.x) * t;
const z = a.z + (b.z - a.z) * t;
const rawE = heightAt(trail.seed, x, z);
const surfY = sampler.heightAt(x, z);
const clr = minClearanceToBuildings(x, z, props);
if (rawE < minRawElevation) minRawElevation = rawE;
if (surfY < minSurfaceY) minSurfaceY = surfY;
if (clr < minBuildingClearance) minBuildingClearance = clr;
if (clr < TRAIL_PAINTED_HALF_WIDTH) samplesInsidePaintedBand += 1;
if (s > 0 && stepLen > 0) {
const slope = Math.abs(surfY - prevY) / stepLen;
if (slope > maxDenseCenterlineSlope) maxDenseCenterlineSlope = slope;
}
prevY = surfY;
}
}

return Object.freeze({
...trail,
cells,
groundedWaypoints: Object.freeze(groundedWaypoints),
metrics: Object.freeze({
hasRoute: true,
reason: null,
cells,
segmentCount: trail.segmentCount,
waypointCount: groundedWaypoints.length,
totalLength: trail.totalLength,
subdivisionsPerSegment,
minRawElevation: Number(minRawElevation.toFixed(6)),
minSurfaceY: Number(minSurfaceY.toFixed(6)),
minBuildingClearance: Number(minBuildingClearance.toFixed(6)),
paintedBandHalfWidth: TRAIL_PAINTED_HALF_WIDTH,
samplesInsidePaintedBand,
maxDenseCenterlineSlope: Number(maxDenseCenterlineSlope.toFixed(5)),
gridStepSlopeHeuristic: GRID_STEP_SLOPE_HEURISTIC,
avoidsWater: minRawElevation >= MIN_TRAIL_ELEVATION && minSurfaceY > 0.01,
avoidsBuildings: samplesInsidePaintedBand === 0 && minBuildingClearance >= TRAIL_PAINTED_HALF_WIDTH,
}),
});
}
return {MAX_TRAIL_SEGMENTS,TRAIL_HALF_WIDTH,TRAIL_VERGE_FACTOR,TRAIL_MAX_AA,TRAIL_PAINTED_HALF_WIDTH,BUILDING_CLEARANCE_MARGIN,REQUIRED_BUILDING_CLEARANCE,MIN_TRAIL_ELEVATION,GRID_STEP_SLOPE_HEURISTIC,TRAIL_GRADING_MODEL,distanceToBuildingFootprint,minClearanceToBuildings,segmentIntersectsInflatedOBB,createTerrainTrail,groundTrailToTerrain};
};
m[6]=()=>{
const {duskAirGLSL}=load(38);
const {getDaylightPreset}=load(26);
const {createTerrainResidency}=load(51);
const {terrainControlShaders}=load(15);
const {composeMaterialStages}=load(16);
const {createStreamedForest}=load(39);

const {terrainMoistureCorners}=load(48);
const {cloudShadeGLSL}=load(37);
const {createStreamedRiver}=load(41);
const {createStreamedTrail}=load(43);
const {createStreamedTalus}=load(42);
const {valleyMistGLSL}=load(44);
const {createWebGL2Program}=load(18);

class TerrainAllocationError extends Error {}

function createTerrainUploadRecovery() {
let used = false, stopped = false;
return {
reset() { used = false; stopped = false; },
stopped() { return stopped; },
canRetry(error) {
if (!(error instanceof TerrainAllocationError)) return false;
if (used) { stopped = true; return false; }
used = true;
return true;
},
};
}

const hazeSurfaceOutput = `
      float rayLength = max(length(point - eye) - .55, 0.);
      float midpointHeight = max((eye.y + point.y) * .5, 0.);
      float opticalDepth = rayLength * .65 * exp(-1.7 * midpointHeight);
      float amount = min(.72, 1. - exp(-opticalDepth));
      vec3 fog = vec3(.37,.54,.62);
      color = vec4(mix(result, fog, amount), 1.);
    `;

const ridgelandsAirOutput = `
  vec3 ray = point - eye;
  float travel = length(ray);
  float landAir = smoothstep(.03, .15, elevation);
  vec3 airColor = result;
  if (landAir > 0.) {
    float lowerDensity = exp(-2.25 * max(0., mix(eye.y, point.y, .25)));
    float upperDensity = exp(-2.25 * max(0., mix(eye.y, point.y, .75)));
    float density = .16 + .46 * (lowerDensity + upperDensity);
    float opticalDepth = max(travel - .95, 0.) * density;
    float amount = min(.59, 1. - exp(-opticalDepth));
    float facing = max(0., dot(ray / max(travel, .001), vec3(-.786, .168, .595)));
    vec3 airTint = mix(vec3(.39,.56,.65), vec3(.68,.64,.56), facing * facing);
    airColor = mix(result, airTint, amount);
  }
  if (landAir < 1.) {
    // Same original fog at and below the shore. Only inland transitions blend.
    ${hazeSurfaceOutput}
    color = vec4(mix(color.rgb, airColor, landAir), 1.);
  } else {
    color = vec4(airColor, 1.);
  }
`;

const materialPeriod = 16;
function terrainMaterialTileOrigin(x, z) {
return [x & (materialPeriod - 1), z & (materialPeriod - 1)];
}

const materialBands = `
in highp vec2 materialPosition;
float filteredTerrainBand(vec2 direction) {
  float phase = dot(materialPosition, direction) / ${materialPeriod}.;
  float width = fwidth(phase);
  return cos(6.28318530718 * fract(phase)) * (1. - smoothstep(.18, .48, width));
}
`;
const materialSurface = `
  // Each band has integer cycles across the wrapped domain. Derivatives
  // are evaluated for every fragment, including the masked-out shore.
  float stratum = filteredTerrainBand(vec2(29., 17.));
  float mottling = filteredTerrainBand(vec2(9., -13.));
  float fleck = filteredTerrainBand(vec2(137., -83.));
  float steepness = smoothstep(.20, .66, 1. - abs(n.y));
  float upland = smoothstep(.09, .24, elevation);
  vec3 heath = mix(vec3(.25,.35,.18), vec3(.48,.49,.23), .5 + .34*mottling);
  vec3 stone = mix(vec3(.35,.32,.30), vec3(.71,.62,.51),
                   .5 + .28*stratum + .12*mottling + .08*fleck);
  vec3 weathered = mix(heath, stone, steepness) * light;
  result = mix(result, weathered, upland * mix(.52, .83, steepness));
`;
const alpineSurface = `
  float snowline = .63 + .025 * mottling;
  float cover = smoothstep(snowline, snowline + .18, elevation);
  vec3 snow = mix(vec3(.73,.80,.85),vec3(.84,.90,.93), .5 + .5 * mottling) * light;
  result = mix(result, snow, cover * (.69 + .07 * stratum));
`;
const moistureFieldVertex = `
uniform vec4 moistureCorners;
out highp float moistureField;
float terrainMoisture(vec2 p) {
  vec2 t = (p + mod(materialTileOrigin, 2.)) * .5;
  t = t * t * (3. - 2. * t);
  return mix(mix(moistureCorners.x, moistureCorners.y, t.x),
             mix(moistureCorners.z, moistureCorners.w, t.x), t.y);
}
`;
const biomeSurface = `
  float biomeLand = smoothstep(.09, .24, elevation);
  if (biomeLand > 0.) {
    float moisture =  .12 + .84 * moistureField
      - .34 * smoothstep(.18, .65, elevation);
    float wet = smoothstep(.25, .63, moisture);
    vec3 dryGround = mix(vec3(.54,.39,.23), vec3(.64,.53,.37), steepness);
    vec3 wetGround = mix(vec3(.19,.39,.20), vec3(.34,.44,.32), steepness);
    vec3 biomeGround = mix(dryGround, wetGround, wet) * light;
    result = mix(result, biomeGround, .54 * biomeLand);
  }
`;
const cloudSurface = `
  float cloudLand = smoothstep(.09, .24, elevation);
  if (cloudLand > 0.) {
    float cloudSun = max(0., dot(n, normalize(vec3(-.55, 1., .35))));
    float cloudCover = cloudShadowFactor(materialPosition);
    vec3 cloudGain = cloudAttenuatedLight(cloudCover, cloudSun, .57, .43) / max(light, .001);
    result *= mix(vec3(1.), cloudGain, cloudLand);
  }
`;
const shallowWaterSurface = `
  float bedDepth = -elevation;
  if (bedDepth > .009 && bedDepth < .26) {
    float band = smoothstep(.009, .030, bedDepth)
               * (1. - smoothstep(.17, .26, bedDepth));
    float transmission = exp2(-8. * bedDepth);
    // Approximate visible seabed color and suppress short surface contrast.
    result = mix(result, vec3(.24,.48,.40) + .004 * ripple,
                 band * transmission);
  }
`;
const shorelineFoamSurface = `
  float foamDepth = -elevation;
  float foamBreaks = .5 + .32 * filteredTerrainBand(vec2(45.,-28.))
                        + .16 * filteredTerrainBand(vec2(19.,31.));
  float foamBand = smoothstep(.003,.011,foamDepth) *
                   (1. - smoothstep(.026,.052,foamDepth));
  float foamAmount = foamBand * smoothstep(.42,.76,foamBreaks) * .56;
  result = mix(result, vec3(.72,.83,.81), foamAmount);
`;
const stockSurfaceOutput =
'color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);';

function compactTerrainGrid(verts,cells,indices,includeBounds=false){
const edge=cells+1;
if((cells!==16&&cells!==32)||!(verts instanceof Float32Array)||verts.length!==4*edge*edge||
!(indices instanceof Uint16Array)||indices.some(i=>i>=edge*edge))
throw new RangeError('Expected a compactable indexed local terrain grid');
const compact=new Float32Array(2*edge*edge);
let lowY=Infinity,highY=-Infinity;
for(let i=0;i<edge*edge;i++){
const y=verts[4*i+1];
if(verts[4*i] !== (i%edge)/cells || verts[4*i+2] !== Math.floor(i/edge)/cells ||
!Number.isFinite(y) || !Number.isFinite(verts[4*i+3]))
throw new RangeError('Compact terrain grid is not row-major or has invalid heights');
if(includeBounds){lowY=Math.min(lowY,y);highY=Math.max(highY,y);}
compact[2*i]=y;
compact[2*i+1]=verts[4*i+3];
}
return includeBounds ? {compact,edge,bounds:{lo:[0,lowY,0],hi:[1,highY,1]}} : {compact,edge};
}

function terrainWindowShaders(haze = false, localCoordinates = false, compactGrid = false, weatheredMaterial = false, atmosphericDepth = false, shallowWater = false, waterHorizonFade = false, inclinedStrata = false, alpine = false, streamDusk = false, moistureBiome = false, cloudShade = false, shorelineFoam = false, valleyMist = false) {
if(compactGrid&&!localCoordinates)throw new RangeError('Compact terrain requires local coordinates');
if(weatheredMaterial&&!localCoordinates)throw new RangeError('Weathered material requires local coordinates');
if(atmosphericDepth&&(!weatheredMaterial||!haze))throw new RangeError('Atmospheric depth requires weathered terrain with haze');
if (moistureBiome && !weatheredMaterial) throw new RangeError("Moisture biome requires weathered terrain");
if (cloudShade && !weatheredMaterial) throw new RangeError('Cloud shade requires weathered terrain');
if (cloudShade && streamDusk) throw new RangeError('Cloud shade supports daylight only');
if (shorelineFoam && (!shallowWater || !weatheredMaterial)) throw new RangeError('Shoreline foam requires shallow water and weathered material');
if (valleyMist && (!haze || !weatheredMaterial)) throw new RangeError('Valley mist requires weathered terrain with haze');
const surface = atmosphericDepth ? ridgelandsAirOutput : haze ? hazeSurfaceOutput : stockSurfaceOutput;
if(waterHorizonFade&&(!localCoordinates||!haze))throw new RangeError('Water horizon fade requires local terrain with haze');
const waterFade=waterHorizonFade ? `
    // Camera-depth attenuation must not follow the resident tile anchor.
    float edgeFog=smoothstep(1.80,2.60,depth);
    float wet=1.-smoothstep(-.08,-.03,elevation);
    color.rgb=mix(color.rgb,vec3(.37,.54,.62),edgeFog*wet);
  ` : '';
if(alpine&&!weatheredMaterial)throw new RangeError('Alpine material requires weathered terrain');
if(inclinedStrata&&!weatheredMaterial)throw new RangeError('Inclined rock strata require weathered material');
const strataSurface=inclinedStrata ? materialSurface.replace(
'float stratum = filteredTerrainBand(vec2(29., 17.));\n  float mottling = filteredTerrainBand(vec2(9., -13.));',
`float mottlePhase = dot(materialPosition,vec2(9.,-13.)) * .0625;
  float rawMottle = cos(6.28318530718 * fract(mottlePhase));
  float mottleWidth = fwidth(mottlePhase);
  float mottling = rawMottle * (1. - smoothstep(.18,.48,mottleWidth));
  float stratum = filteredHeightStratum(rawMottle)
                 * mix(.32,.84,smoothstep(-.45,.5,mottling));`,
) : materialSurface;
const duskOutput = `
      float onLand = smoothstep(-.009,.012,elevation);
      float key = max(0.,dot(n,streamSun));
      vec3 grade = mix(vec3(.72,.78,.90), min(vec3(1.16), .45 + streamAmbient + .28*key*streamSunColor), onLand);
      result *= grade;
    `;
let litHaze = streamDusk ? surface.replace('vec3(.37,.54,.62)','streamFog') : surface;
if (streamDusk && atmosphericDepth) litHaze = litHaze.replace(
/float lowerDensity = [\s\S]*?airColor = mix\(result, airTint, amount\);/,
'airColor = applyDuskAir(result, ray, travel, eye.y, point.y);',
);
const mistOutput = valleyMist ? '\n  color.rgb = applyValleyMist(color.rgb, eye, point);\n' : '';
const colorOutput = weatheredMaterial || shallowWater || haze ? composeMaterialStages([
weatheredMaterial && {id:'weathering', hook:'surface', source:strataSurface},
alpine && {id:'alpine', hook:'surface', source:alpineSurface, requires:['weathering']},
moistureBiome && {id:'moisture', hook:'surface', source:biomeSurface, requires:['weathering']},
cloudShade && {id:'cloud-shade', hook:'lighting', source:cloudSurface, requires:['weathering']},
shallowWater && {id:'shallow-water', hook:'lighting', source:shallowWaterSurface},
shorelineFoam && {id:'shoreline-foam', hook:'lighting', source:shorelineFoamSurface, requires:['weathering','shallow-water']},
streamDusk && {id:'dusk', hook:'lighting', source:duskOutput},
{id:'color', hook:'output', source:litHaze},
waterHorizonFade && {id:'water-fade', hook:'post-output', source:waterFade, requires:['color']},
valleyMist && {id:'valley-mist', hook:'post-output', source:mistOutput, requires:['color']},
].filter(Boolean)) : undefined;
let [vertex,fragment] = terrainControlShaders(colorOutput);
if (streamDusk) fragment = fragment
.replace('precision highp float;', 'precision highp float; uniform vec3 streamSun,streamSunColor,streamAmbient,streamFog;')
.replace('dot(n,normalize(vec3(-.55,1.,.35)))','dot(n,streamSun)');
if (streamDusk && atmosphericDepth) fragment=fragment.replace('void main(){', duskAirGLSL + 'void main(){');
if(compactGrid)vertex=vertex.replace('layout(location=0) in vec4 v;',
'layout(location=0) in vec2 heightElevation; uniform highp int gridEdge;')
.replace('void main(){','void main(){\n  highp int j=gl_VertexID/gridEdge;\n  highp int i=gl_VertexID-j*gridEdge;\n  float invCells=1./float(gridEdge-1);\n  vec4 v=vec4(float(i)*invCells,heightElevation.x,float(j)*invCells,heightElevation.y);');
if(weatheredMaterial) {
vertex = vertex.replace('void main(){', 'uniform vec2 materialTileOrigin; out highp vec2 materialPosition;\nvoid main(){')
.replace('point=v.xyz;', 'materialPosition=v.xz+materialTileOrigin; point=v.xyz;');
const rockStrata = inclinedStrata ? `
float filteredHeightStratum(float rawMottle) {
  // Elevation anchors the bands; camera rebasing cannot slide the bedding.
  // Do not take a higher-order derivative of derivative-filtered mottling.
  float phase = dot(materialPosition,vec2(3.,-2.)) * .0625 + point.y * 9. + .19 * rawMottle;
  float width = fwidth(phase);
  return cos(6.28318530718 * fract(phase)) * (1. - smoothstep(.18, .48, width));
}
` : '';
fragment = fragment.replace('void main(){', materialBands + rockStrata + 'void main(){');
}
if(moistureBiome) {
vertex = vertex.replace('void main(){', moistureFieldVertex + 'void main(){')
.replace('materialPosition=v.xz+materialTileOrigin;', 'moistureField=terrainMoisture(v.xz); materialPosition=v.xz+materialTileOrigin;');
fragment = fragment.replace('void main(){', 'in highp float moistureField;\nvoid main(){');
}
if(cloudShade) fragment = fragment.replace('void main(){', cloudShadeGLSL + '\nvoid main(){');
if(valleyMist) fragment = fragment.replace('void main(){', valleyMistGLSL + '\nvoid main(){');
if(!localCoordinates)return [vertex,fragment];
return [
vertex.replace('uniform vec3 eye;', 'uniform vec3 eye; uniform vec2 tileOffset;')
.replace('vec3 delta = v.xyz-eye;', 'vec3 localPosition=v.xyz+vec3(tileOffset.x,0.,tileOffset.y); vec3 delta=localPosition-eye;')
.replace('point=v.xyz;', 'point=localPosition;'),
fragment.replace('precision highp float;', 'precision highp float; uniform vec2 ripplePhase;')
.replace('sin(point.x*113.+sin(point.z*33.)*2.+point.z*47.)',
'sin(point.x*113.+sin(point.z*33.+ripplePhase.x)*2.+point.z*47.+ripplePhase.y)'),
];
}

const tau=2*Math.PI;
function localEye(p,anchor) {
return [p[0]-anchor[0],p[1],p[2]-anchor[1]];
}

const addScaled = (a,b,k) => [a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
function tileBounds(vertices) {
const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
for(let i=0;i<vertices.length;i+=4) for(let d=0;d<3;d++) {
const n=vertices[i+d];
if(!Number.isFinite(n))return null;
lo[d]=Math.min(lo[d],n); hi[d]=Math.max(hi[d],n);
}
return vertices.length?{lo,hi}:null;
}
function terrainClip(eye,target,aspect) {
const d=addScaled(target,eye,-1).map(Math.fround);
const total=Math.hypot(...d), horizontal=Math.hypot(d[0],d[2]);
if(!(total>1e-6&&horizontal>1e-6&&aspect>0&&Number.isFinite(total)&&Number.isFinite(aspect)))return null;
const f=d.map(n=>n/total), r=[-d[2]/horizontal,0,d[0]/horizontal];
const up=[-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]];
const size=1.9*Math.min(1,aspect), side=size/aspect;
return [
[addScaled(f,r,side),0],[addScaled(f,r,-side),0],
[addScaled(f,up,size),0],[addScaled(f,up,-size),0],
[f.map(n=>n*2.02531646),-.20253165],[f.map(n=>n*-.02531646),.20253165],
];
}
function isClipped(bounds,planes,eye,dx,dz) {
if(!bounds||!planes)return false;
const {lo,hi}=bounds;
return planes.some(([plane,bias])=>{
let value=bias;
let magnitude=Math.abs(bias);
for(let i=0;i<3;i++){
const offset=i===0?dx:i===2?dz:0;
const min=Math.fround(lo[i]+offset),max=Math.fround(hi[i]+offset);
value+=plane[i]*((plane[i]>=0?max:min)-eye[i]);
magnitude+=Math.abs(plane[i])*(Math.abs(eye[i])+Math.max(Math.abs(min),Math.abs(max)));
}
return value < -1e-4*(1+magnitude);
});
}

function createTerrainWindowRenderer(canvas, { buildMesh, shareIndices=false, selectVariant=null, haze=false, localCoordinates=false, cullTiles=false, compactGrid=false, weatheredMaterial=false, atmosphericDepth=false, streamedForest=null, streamedRiver=null, streamedTrail=null, streamedTalus=null, shallowWater=false, waterHorizonFade=false, inclinedStrata=false, alpine=false, streamDusk=false, moistureBiome=false, cloudShade=false, shorelineFoam=false, valleyMist=false, biomeSeed=2026 }) {
if (streamedForest?.biomeAware && (!moistureBiome || streamedForest.seed !== biomeSeed)) throw new RangeError("Forest needs the matching moisture field");
if (streamedForest?.wind && !streamedForest?.biomeAware) throw new RangeError('Streamed grove wind requires the moisture biome forest');
if (streamedForest?.cloudShade && !cloudShade) throw new RangeError('Streamed forest cloud shade requires terrain cloud shade');
if (cloudShade && streamedForest && !streamedForest.cloudShade) throw new RangeError('Cloud shade must match forest and terrain');
if (cloudShade && streamedForest?.wind) throw new RangeError('Streamed wind cannot use static cloud shade');
if (cloudShade && streamDusk) throw new RangeError('Cloud shade supports daylight only');
if (streamedForest && !localCoordinates) throw new RangeError('Streamed forest requires local coordinates');
if (streamedRiver && !localCoordinates) throw new RangeError('Streamed river requires local coordinates');
if (streamedTrail && !localCoordinates) throw new RangeError('Streamed trail requires local coordinates');
if (streamedTalus && !localCoordinates) throw new RangeError('Streamed talus requires local coordinates');
if (typeof buildMesh !== 'function') throw new TypeError('A tile mesh recipe is required');
const gl = canvas.getContext('webgl2', { alpha:false, antialias:true, depth:true });
if (!gl) throw new Error('WebGL 2 is unavailable');
if (streamDusk && !haze) throw new RangeError('Dusk requires terrain haze');
const dusk=streamDusk ? getDaylightPreset('dusk') : null;
const [vertex, fragment] = terrainWindowShaders(haze,localCoordinates,compactGrid,weatheredMaterial,atmosphericDepth,shallowWater,waterHorizonFade,inclinedStrata,alpine,streamDusk,moistureBiome,cloudShade,shorelineFoam,valleyMist);
const programHandle = createWebGL2Program(gl, {
vertexSource: vertex,
fragmentSource: fragment,
label: 'terrain-window',
uniforms: [
'eye', 'lookAt', 'aspect',
...(dusk ? ['streamSun', 'streamSunColor', 'streamAmbient', 'streamFog'] : []),
...(localCoordinates ? ['tileOffset', 'ripplePhase'] : []),
...(compactGrid ? ['gridEdge'] : []),
...(weatheredMaterial ? ['materialTileOrigin'] : []),
...(moistureBiome ? ['moistureCorners'] : []),
],
});

let forest, river, trail, talus;
try {
if (streamedForest) forest=createStreamedForest(gl,streamedForest.seed,streamedForest.origin,dusk,atmosphericDepth,streamedForest.biomeAware===true,streamedForest.wind===true,streamedForest.cloudShade===true,streamedForest.excludePoint??null,valleyMist);
if (streamedRiver) river=createStreamedRiver(gl,streamedRiver.corridor,atmosphericDepth,valleyMist);
if (streamedTrail) trail=createStreamedTrail(gl,streamedTrail.corridor,atmosphericDepth);
if (streamedTalus) talus=createStreamedTalus(gl,streamedTalus.seed,streamedTalus.origin);
} catch (error) {
talus?.dispose();
trail?.dispose();
river?.dispose();
forest?.dispose();
programHandle.dispose();
throw error;
}
const u = programHandle.uniforms;
let closed=false,bytes=0,uploads=0,released=0,indexUploads=0,sharedIndexBytes=0;
const indexCache=[];
let culledTiles=0,submittedTriangles=0;
function sameIndices(a,b){
if(a.length!==b.length)return false;
for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;
return true;
}
function release(slot) {
if (!gl.isContextLost()) {
if (slot.vao) gl.deleteVertexArray(slot.vao);
if (slot.vb) gl.deleteBuffer(slot.vb);
if (slot.ownsIndex&&slot.ib) gl.deleteBuffer(slot.ib);
}
}
const pool = createTerrainResidency({
selectVariant,
createTile(id) {
const mesh = buildMesh(id);
const {vertices,indices,vertexOrigin,cells} = mesh;
if(localCoordinates
? !Array.isArray(vertexOrigin)||vertexOrigin[0]!==id.x||vertexOrigin[1]!==id.z
: vertexOrigin!==undefined) {
throw new RangeError('Terrain packet coordinate space does not match renderer');
}
if (!(vertices instanceof Float32Array) || vertices.length%4 ||
!(indices instanceof Uint16Array) || indices.length%3 || !indices.length ||
vertices.byteLength + indices.byteLength > 64*1024)
throw new RangeError('Terrain tile exceeds packet format or 64 KiB cap');
const shared=shareIndices?indexCache.find(entry=>sameIndices(entry.indices,indices)):null;
const indexSnapshot = shareIndices&&!shared&&indexCache.length<2 ? indices.slice() : null;
const prepared=compactGrid?compactTerrainGrid(vertices,cells,indices,cullTiles):null;
const packed=prepared?.compact??vertices;
const slot = {ownsIndex:!shared};
if(forest)slot.grove=forest.prepare(mesh);
if(river)slot.river=river.prepare(mesh);
if(trail)slot.trail=trail.prepare(mesh);
if(talus)slot.talus=talus.prepare(mesh);
try {
slot.vao = gl.createVertexArray();
slot.vb = gl.createBuffer();
slot.ib = shared?.buffer??gl.createBuffer();
if (!slot.vao || !slot.vb || !slot.ib) {
const code = gl.getError();
if (!gl.isContextLost() && (code === gl.NO_ERROR || code === gl.OUT_OF_MEMORY))
throw new TerrainAllocationError('Could not allocate terrain tile');
throw new Error('Could not allocate terrain tile');
}
gl.bindVertexArray(slot.vao);
gl.bindBuffer(gl.ARRAY_BUFFER,slot.vb);
gl.bufferData(gl.ARRAY_BUFFER,packed,gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0,compactGrid?2:4,gl.FLOAT,false,compactGrid?8:16,0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,slot.ib);
if(slot.ownsIndex)gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
if (gl.isContextLost()) throw new Error('Failed to upload terrain tile');
const code = gl.getError();
if (code === gl.OUT_OF_MEMORY) throw new TerrainAllocationError('Failed to upload terrain tile');
if (code !== gl.NO_ERROR) throw new Error('Failed to upload terrain tile');
} catch (e) {
release(slot);
throw e;
}
if(slot.ownsIndex){
indexUploads++;
if(indexSnapshot){
indexCache.push({buffer:slot.ib,indices:indexSnapshot});
sharedIndexBytes+=indices.byteLength;
slot.ownsIndex=false;
}
}
slot.count=indices.length;
if(prepared)slot.edge=prepared.edge;
if(localCoordinates)slot.origin=vertexOrigin.slice();
if(moistureBiome)slot.moisture=terrainMoistureCorners(biomeSeed,id.x,id.z);
if(weatheredMaterial)slot.materialOrigin=terrainMaterialTileOrigin(id.x,id.z);
if(cullTiles)slot.bounds=prepared?.bounds??tileBounds(vertices);
if(selectVariant)slot.variant=id.variant;
slot.bytes=packed.byteLength + (slot.ownsIndex?indices.byteLength:0);
bytes+=slot.bytes;
uploads++;
return slot;
},
retireTile(slot) {
release(slot);
bytes-=slot.bytes;
released++;
}
});

gl.enable(gl.DEPTH_TEST);
gl.clearColor(...(dusk ? dusk.clearColor : [.37,.54,.62]),1);
return {
request(x,z,plan) { return pool.request(x,z,plan); },
activeCenter: () => pool.activeCenter(),
step(budget) {
if (gl.isContextLost()) return null;
const work=pool.step(budget);
if(forest&&work.changed)forest.publish(pool.visible());
if(river&&work.changed)river.publish(pool.visible());
if(trail&&work.changed)trail.publish(pool.visible());
if(talus&&work.changed)talus.publish(pool.visible());
return work;
},
draw(eye,lookAt,windPhase=0) {
if (closed || gl.isContextLost()) return false;
const visible = pool.visible();
if (!visible.length) return false;
gl.viewport(0,0,canvas.width,canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
if (!programHandle.use()) return false;
if (dusk) {
gl.uniform3fv(u.streamSun,dusk.sunDirection);
gl.uniform3fv(u.streamSunColor,dusk.sunColor);
gl.uniform3fv(u.streamAmbient,dusk.ambientColor);
gl.uniform3fv(u.streamFog,dusk.fogColor);
}
const anchor=localCoordinates?pool.activeCenter():null;
const e=anchor?localEye(eye,anchor):eye;
const t=anchor?localEye(lookAt,anchor):lookAt;
gl.uniform3fv(u.eye,e);
gl.uniform3fv(u.lookAt,t);
if(anchor)gl.uniform2f(u.ripplePhase,(anchor[1]*33)%tau,(anchor[0]*113+anchor[1]*47)%tau);
const aspect=canvas.width/canvas.height;
gl.uniform1f(u.aspect,aspect);
const clipEye=cullTiles?Array.from(e,Math.fround):null;
const planes=cullTiles?terrainClip(clipEye,Array.from(t,Math.fround),Math.fround(aspect)):null;
culledTiles=0;submittedTriangles=0;
for (const t of visible) {
const dx=anchor?t.origin[0]-anchor[0]:0,dz=anchor?t.origin[1]-anchor[1]:0;
if(cullTiles&&isClipped(t.bounds,planes,clipEye,dx,dz)){culledTiles++;continue;}
if(cullTiles)submittedTriangles+=t.count/3;
if(anchor)gl.uniform2f(u.tileOffset,dx,dz);
if(compactGrid)gl.uniform1i(u.gridEdge,t.edge);
if(moistureBiome)gl.uniform4fv(u.moistureCorners,t.moisture);
if(weatheredMaterial)gl.uniform2f(u.materialTileOrigin,t.materialOrigin[0],t.materialOrigin[1]);
gl.bindVertexArray(t.vao);
gl.drawElements(gl.TRIANGLES,t.count,gl.UNSIGNED_SHORT,0);
}
river?.draw(anchor,e,t,aspect);
trail?.draw(anchor,e,t,aspect);
talus?.draw(anchor,e,t,aspect);
forest?.draw(anchor,e,t,aspect,windPhase);
gl.bindVertexArray(null);
return !gl.isContextLost() && gl.getError()===gl.NO_ERROR;
},
stats: () => ({
residentTiles:pool.retainedCount(),visibleTiles:pool.visible().length,
bytes:bytes+sharedIndexBytes,uploads,released,
...(selectVariant?{
drawnTriangles:pool.visible().reduce((sum,tile)=>sum+tile.count/3,0),
fineTiles:pool.visible().filter(tile=>tile.variant==='fine').length,
}:{}),
...(shareIndices?{indexUploads,sharedIndexBytes}:{}),
...(cullTiles?{culledTiles,submittedTriangles}:{}),
...forest?.stats(),
...river?.stats(),
...trail?.stats(),
...talus?.stats(),
}),
dispose() {
if (closed) return;
closed=true;
pool.dispose();
talus?.dispose();
trail?.dispose();
river?.dispose();
forest?.dispose();
if (!gl.isContextLost()){
for(const entry of indexCache)gl.deleteBuffer(entry.buffer);
}
programHandle.dispose();
indexCache.length=0;
sharedIndexBytes=0;
}
};
}
return {createTerrainUploadRecovery,terrainMaterialTileOrigin,compactTerrainGrid,terrainWindowShaders,createTerrainWindowRenderer};
};
m[7]=async ()=>{
const {createPointerGesture}=load(33);
const {createTerrainMesh}=load(8);
const {createRenderer}=load(15);
const {createSettlement}=load(13);
const {addSettlementControl}=load(59);
const {seedFromSearch}=load(35);

const canvas=document.querySelector('canvas'),status=document.querySelector('#status'),quality=document.querySelector('#quality'),settlementButton=document.querySelector('#settlement');
function setStatus(text){if(status.textContent!==text)status.textContent=text;}
const params=new URLSearchParams(location.search);
if(params.get('detail')==='efficient')quality.value='48';
const lightingLab=params.get('lighting')==='1';
const instances=!lightingLab&&params.get('instances')==='1';
const shadowMode=!lightingLab&&!instances&&params.get('shadows')==='1';
const composedWorld=!lightingLab&&!instances&&!shadowMode&&params.get('world')==='1';
const compactGeometryOption=params.getAll('compactGeometry');
const compactGeometry=composedWorld&&compactGeometryOption.length===1&&compactGeometryOption[0]==='1';
const inspectorModule=composedWorld&&params.get('inspect')==='1'?await Promise.resolve(load(47)):null;
let terrainInspector;
const profilingMode=params.get('profile');
const profilerModule=composedWorld&&(profilingMode==='1'||profilingMode==='endurance')?await Promise.resolve(load(23)):null;
const workloadModule=composedWorld&&params.getAll('profile').length===1&&profilingMode==='workload'
? await Promise.resolve(load(24)) : null;
let coastalWorkload, workloadOutput;
let workloadEpoch=0, workloadContextLost=false;
function startCoastalWorkload(gl) {
if(!workloadModule)return;
finishCoastalWorkload('setup-restarted');
try {
coastalWorkload=workloadModule.createCoastalWorkloadProbe(gl);
coastalWorkload.start();
workloadEpoch++;
} catch { coastalWorkload=undefined; }
}
function finishCoastalWorkload(reason) {
if(!coastalWorkload)return;
const probe=coastalWorkload;
coastalWorkload=undefined;
const report={...probe.stop(),mode:'workload',status:reason==='frame-completed'?'completed':'cancelled',reason,
scene:{seed,quality:Number(quality.value),canvasSize:[canvas.width,canvas.height]},
epoch:workloadEpoch,contextRecovered:reason==='frame-completed'&&workloadContextLost};
if(report.contextRecovered)workloadContextLost=false;
if(!workloadOutput)return;
workloadOutput.textContent=report.status==='completed'
? `Workload: ${report.drawAvailable?report.draw.drawCalls:'unavailable'} submitted draw calls; ${report.buffers.available?report.buffers.peakObservedRequestedLiveBytes:'unavailable'} observed requested buffer bytes.`
: `Workload not completed (${reason}).`;
workloadOutput.dataset.report=JSON.stringify(report);
}
let coastalProfiler;
const skyMode=composedWorld&&params.get('sky')==='1';
const skyModule=skyMode?await Promise.resolve(load(0)):null;
let skyPass,skyPreset=null,skyFailure=null;
const vegetation=composedWorld||(!lightingLab&&!instances&&!shadowMode&&params.get('vegetation')==='1');
const waterMode=composedWorld||(!lightingLab&&!instances&&!shadowMode&&!vegetation&&params.get('water')==='1');
const roofMode=!lightingLab&&!instances&&!shadowMode&&!vegetation&&!waterMode&&params.get('roofs')==='1';
const smokeMode=roofMode&&params.get('smoke')==='1';
const smokeModule=smokeMode?await Promise.resolve(load(27)):null;
const windMode=composedWorld&&params.get('wind')==='1';
const waveMode=composedWorld&&params.get('waves')==='1';
const motionMode=windMode||waveMode||smokeMode;
const windClockModule=motionMode?await Promise.resolve(load(31)):null;
let windClock,windTick=null,windButton,waveButton,smokeButton,windRequested=false,waveRequested=false,smokeRequested=false,windPreference;
let smokePacket,smokePass,smokeFailure=null,smokeState={phase:0,intensity:0};
function paintEnvironment(phase){
const animate=windClock.running();
if(windMode)renderer?.setWind({phase,amplitude:animate&&windRequested ? .8 : 0});
if(waveMode)renderer?.setWave({phase,amplitude:animate&&waveRequested&&waterEnabled ? .85 : 0});
if(smokeMode)smokeState={phase,intensity:animate&&smokeRequested&&settlement&&roofsEnabled&&Boolean(smokePass)&&!smokeFailure ? 1 : 0};
}
function refreshWind(){
if(!motionMode)return;
const reduced=windPreference.matches;
const smokeEligible=settlement&&roofsEnabled&&Boolean(smokePass)&&!smokeFailure;
windClock.setEligible(!reduced&&!lost&&document.visibilityState==='visible');
windClock.setRequested(windRequested||(waveRequested&&waterEnabled)||(smokeRequested&&smokeEligible));
paintEnvironment(windClock.sample());
if(windButton){
windButton.disabled=reduced;
windButton.setAttribute('aria-pressed',String(windRequested&&!reduced));
windButton.title=reduced?'Wind is off because reduced motion is enabled.':'';
}
if(waveButton){
waveButton.disabled=reduced||!waterEnabled;
waveButton.setAttribute('aria-pressed',String(waveRequested&&!reduced&&waterEnabled));
waveButton.title=reduced?'Waves are off because reduced motion is enabled.':(!waterEnabled?'Enable Water detail to animate waves.':'');
}
if(smokeButton){
smokeButton.disabled=reduced||!smokeEligible;
smokeButton.setAttribute('aria-pressed',String(smokeRequested&&!reduced&&smokeEligible));
smokeButton.title=reduced?'Smoke is off because reduced motion is enabled.':(smokeFailure||(smokeEligible?'':'Enable Settlement and Roof detail to animate smoke.'));
}
coastalProfiler?.syncEligibility();
if(document.visibilityState==='visible')request();
else if(frame){cancelAnimationFrame(frame);frame=0;}
}
const atmosphereParam=composedWorld?params.get('atmosphere'):null;
const atmosphereMode=atmosphereParam==='1'||atmosphereParam==='mist'||atmosphereParam==='clear';
const daylightMode=composedWorld&&!atmosphereMode&&params.get('daylight')==='1';
const lightChoice=daylightMode?params.getAll('light'):[];
let daylightPreset=lightChoice.length===1&&lightChoice[0]==='dusk'?'dusk':'day';
const trailMode=!lightingLab&&!instances&&!shadowMode&&!vegetation&&!waterMode&&!roofMode&&params.get('trail')==='1';
const trailModule=trailMode?await Promise.resolve(load(5)):null;
const trailRendererModule=trailMode?await Promise.resolve(load(4)):null;
const roofModule=roofMode?await Promise.resolve(load(3)):null;
const instanceModule=instances?await Promise.resolve(load(29)):null;
const shadowModule=shadowMode?await Promise.resolve(load(2)):null;
const vegetationModule=vegetation?await Promise.resolve(load(55)):null;
const waterModule=waterMode?await Promise.resolve(load(57)):null;
const riverMode=(composedWorld||waterMode)&&params.get('river')==='1';
const riverModule=riverMode?await Promise.resolve(load(34)):null;
const contactMode=composedWorld&&params.get('contact')==='1';
const contactModule=contactMode?await Promise.resolve(load(25)):null;
const groundMode=composedWorld&&params.get('ground')==='1';
const facadeMode=composedWorld&&params.get('facades')==='1';
const facadeModule=facadeMode?await Promise.resolve(load(36)):null;
const showcaseMode=composedWorld&&params.get('showcase')==='1';
const reflectionOption=params.getAll('coastReflection');
const coastReflection=showcaseMode&&!atmosphereMode&&reflectionOption.length===1&&reflectionOption[0]==='1';
const castShadowsMode=composedWorld&&!atmosphereMode&&params.get('castshadows')==='1';
let waterEnabled=waterMode,riverData,riverEnabled=riverMode,riverButton,contactMask,contactEnabled=contactMode,contactButton,groundEnabled=groundMode,groundButton,facadesEnabled=facadeMode,facadeButton,castShadowsEnabled=castShadowsMode,castShadowButton,castShadowFailure=null;
let atmospherePreset=atmosphereMode?(atmosphereParam==='clear'?'clear':'mist'):null;
let shadowsEnabled=shadowMode;
const shadowProfile=()=>quality.value==='48'?'efficient':'detailed';
const suns=[[-.55,1,.35],[.9,.23,-.47]];
let lightPreset=0,lightButton;
const seed=seedFromSearch(params),camera=showcaseMode?{yaw:.72,pitch:.44,radius:2.05}:{yaw:.65,pitch:.70,radius:3.15};
if(showcaseMode){document.body.classList.add('showcase');const h1=document.querySelector('header h1');if(h1)h1.textContent='Coastal Showcase';}
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
let renderer,mesh,frame=0,lost=false,frames=0,settlement=roofMode||trailMode||contactMode||facadeMode||castShadowsMode,props,instancePacket,vegetationLayout,vegetationPacket,vegetationTerrain;
function syncContactShade(){
if(!contactMode)return;
const active=settlement&&contactEnabled&&Boolean(contactMask&&contactMask.nonZeroTexels>0);
renderer?.setContactShade?.(active?contactMask:null);
if(contactButton){
contactButton.disabled=!settlement;
contactButton.setAttribute('aria-pressed',String(active));
contactButton.title=settlement?'':'Enable Settlement to show contact shade.';
}
}
function syncFacades(){
if(!facadeMode)return;
const active=settlement&&facadesEnabled;
renderer?.setFacades?.(active);
if(facadeButton){
facadeButton.disabled=!settlement;
facadeButton.setAttribute('aria-pressed',String(active));
facadeButton.title=settlement?'':'Enable Settlement to show facades.';
}
}
function syncCastShadows(){
if(!castShadowsMode)return;
const requested=settlement&&castShadowsEnabled;
const res=renderer?.setCastShadows?.(requested,shadowProfile());
castShadowFailure=res?.failed?res.failure:null;
const active=Boolean(res?.active);
if(castShadowButton){
castShadowButton.disabled=!settlement||Boolean(castShadowFailure);
castShadowButton.setAttribute('aria-pressed',String(active));
castShadowButton.title=castShadowFailure||(settlement?'':'Enable Settlement to show cast shadows.');
}
}
function syncInstances(){
if(!instances||!renderer)return;
if(settlement)instancePacket??=instanceModule.createInstanceLayout(createSettlement(seed).props);
renderer.setSettlement(settlement?instancePacket:null);
}
let roofData,roofsEnabled=true,trailData,trailToggle;
const roofMeshes=new Map();
function selectionMesh(){
if(roofMode&&settlement){
const cells=Number(quality.value);
if(!roofMeshes.has(cells))roofMeshes.set(cells,roofModule.buildCanonicalSettlementMesh(seed,cells));
return roofMeshes.get(cells);
}
const base=vegetation?vegetationTerrain:createTerrainMesh(seed,Number(quality.value));
if(!settlement||instances)return base;
props??=createSettlement(seed).props;
if(facadeMode&&facadesEnabled)return facadeModule.addSettlementControlWithFacades(base,props);
return addSettlementControl(base,props);
}
const orbitGesture=createPointerGesture(2);
function request(){if(!frame&&!lost&&renderer)frame=requestAnimationFrame(draw);}
function cameraEye(){
const r=camera.radius,flat=r*Math.cos(camera.pitch);
return [flat*Math.cos(camera.yaw),r*Math.sin(camera.pitch),flat*Math.sin(camera.yaw)];
}
function draw(timestamp){
frame=0;
if(windTick){const tick=windTick;windTick=null;tick(timestamp);}
if(instances)renderer.resize(canvas.clientWidth,canvas.clientHeight,devicePixelRatio||1,quality.value);
else{
const scale=Math.min(devicePixelRatio||1,quality.value==='48'?1.15:1.6);
const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}
}
coastalProfiler?.beforeDraw();
const eye=cameraEye();
coastalWorkload?.beginFrame();
let ok;
try { ok=renderer.draw(eye); }
catch(error) { finishCoastalWorkload('draw-failed');throw error; }
let smokeActive=ok&&smokeMode&&smokeState.intensity>0&&settlement&&roofsEnabled&&Boolean(smokePass)&&!smokeFailure;
if(smokeActive){
let smokeOk=false;
try{
smokeOk=Boolean(smokePass.draw(eye,canvas.width/canvas.height,smokeState.phase,smokeState.intensity));
}catch{
smokeOk=false;
}
if(!smokeOk){
smokeActive=false;
smokePass?.dispose();
smokePass=undefined;
smokeFailure='Smoke layer did not complete.';
smokeState={phase:0,intensity:0};
refreshWind();
}
}
if(ok&&skyPreset&&!skyFailure){
try{
skyPass??=skyModule.createCloudSkyPass(canvas.getContext('webgl2'));
skyPass.setPreset(skyPreset);
skyPass.setOceanHorizon?.(showcaseMode);
if(daylightMode)skyPass.setDaylight(daylightPreset);
if(!skyPass.draw(eye,canvas.width/canvas.height))skyFailure='Sky layer did not complete.';
}catch(error){
skyFailure=error instanceof Error?error.message:String(error);
}
}
const cs=castShadowsMode?renderer?.getCastShadowStats?.():null;
if(cs?.failed&&!castShadowFailure){
castShadowFailure=cs.failure;
if(castShadowButton){
castShadowButton.disabled=true;
castShadowButton.setAttribute('aria-pressed','false');
castShadowButton.title=castShadowFailure;
}
}
const diagnosticIssue=skyPreset&&(!skyPass||skyFailure) ? 'cloud-pass-unavailable'
: castShadowsMode&&settlement&&castShadowsEnabled&&(!cs?.active||cs.failed)
? 'shadow-pass-unavailable' : null;
finishCoastalWorkload(ok?(diagnosticIssue??'frame-completed'):'draw-failed');
if(coastalProfiler){
if(ok&&diagnosticIssue)coastalProfiler.cancel(diagnosticIssue);
else coastalProfiler.afterDraw(timestamp,ok);
}
if(ok){
canvas.dataset.frames=String(++frames);
let line=`WebGL 2 · ${mesh.indices.length/3+(renderer.settlementTriangles??0)+(renderer.vegetationTriangles??0)+(roofMode&&settlement&&roofsEnabled?roofData.transport.totalDetailTriangles:0)+(smokeActive?smokePass.triangleCount:0)} triangles · Seed ${seed}`;
if(skyFailure)line+=` · ${skyFailure}`;
if(smokeFailure)line+=` · ${smokeFailure}`;
if(castShadowFailure)line+=` · ${castShadowFailure}`;
setStatus(line);
}else setStatus('WebGL did not complete the frame.');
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
mesh??=selectionMesh();
renderer=vegetationModule.createVegetationRenderer(canvas,vegetationPacket,
composedWorld?target=>waterModule.createWaterDemoRenderer(target,waterEnabled,atmospherePreset,null,null,null,
{packedFacadeEndpoints:compactGeometry,reflectance:coastReflection,onContext:workloadModule?startCoastalWorkload:undefined}):undefined,
atmospherePreset,null,null,{splitGround:compactGeometry});
}else if(waterMode)renderer=waterModule.createWaterDemoRenderer(canvas,waterEnabled);
else if(roofMode){
roofData??=roofModule.createRoofDetailData(seed);
renderer=roofModule.createRoofDetailInstancedRenderer(canvas,{...roofData,detailsEnabled:settlement&&roofsEnabled});
mesh??=selectionMesh();
if(smokeMode){
smokeFailure=null;
try{
props??=createSettlement(seed).props;
smokePacket??=smokeModule.createChimneySmokePacket(seed,props);
smokePass=smokeModule.createGpuParticlePass(canvas.getContext('webgl2'),smokePacket);
}catch{
smokePass?.dispose();
smokePass=undefined;
smokeFailure='Smoke layer unavailable.';
}
}
}else if(trailMode){
props??=createSettlement(seed).props;
trailData??=trailModule.createTerrainTrail(seed,props);
renderer=trailRendererModule.createTerrainTrailRenderer(canvas,{trail:trailData,trailEnabled:trailToggle.getAttribute('aria-pressed')==='true'});
mesh??=selectionMesh();
if(!trailData.hasRoute){
trailToggle.disabled=true;
trailToggle.setAttribute('aria-pressed','false');
trailToggle.textContent='Trail unavailable';
}
}else renderer=createRenderer(canvas,{lighting:lightingLab});
if(lightingLab)renderer.setSun(suns[lightPreset]);
if(daylightMode)renderer.setDaylight?.(daylightPreset);
if(riverMode){
props??=createSettlement(seed).props;
riverData??=riverModule.createTerrainRiver(seed,props);
renderer?.setRiver?.(riverEnabled&&riverData.hasChannel?riverData:null);
if(riverButton&&!riverData.hasChannel){
riverButton.disabled=true;
riverButton.setAttribute('aria-pressed','false');
riverButton.textContent='River unavailable';
}
}
if(contactMode){
props??=createSettlement(seed).props;
contactMask??=contactModule.createContactShadeMask(seed,props);
syncContactShade();
}
if(groundMode)renderer?.setGroundMaterial?.(groundEnabled);
if(facadeMode)syncFacades();
if(showcaseMode)renderer?.setOceanHorizon?.(true);
if(castShadowsMode){castShadowFailure=null;syncCastShadows();}
if(!mesh)mesh=createTerrainMesh(seed,Number(quality.value));
renderer.setMesh(mesh);
syncInstances();
if(motionMode)refreshWind();
coastalProfiler?.syncEligibility();
request();
}catch(e){finishCoastalWorkload('setup-failed');setStatus(e instanceof Error?e.message:String(e));}
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;if(workloadModule)workloadContextLost=true;finishCoastalWorkload('context-lost');coastalProfiler?.cancel('context-lost');coastalProfiler?.syncEligibility();skyPass?.dispose();skyPass=undefined;skyFailure=null;smokePass?.dispose();smokePass=undefined;smokeFailure=null;castShadowFailure=null;if(instances||vegetation||waterMode||roofMode||trailMode)renderer?.dispose();renderer=undefined;cancelAnimationFrame(frame);frame=0;if(motionMode)refreshWind();setStatus('Graphics paused. Waiting for recovery…');});
canvas.addEventListener('webglcontextrestored',()=>{lost=false;setup();});
quality.addEventListener('change',()=>{
coastalProfiler?.cancel('quality-changed');
terrainInspector?.reset();
if(vegetation){
groundForest();
renderer?.updateGround(vegetationPacket);
}
mesh=selectionMesh();
if(shadowMode)renderer?.setProfile(shadowProfile());
if(castShadowsMode)syncCastShadows();
renderer?.setMesh(mesh);
request();
});
function rotate(x,y=0){coastalProfiler?.cancel('user-input');camera.yaw+=x;camera.pitch=clamp(camera.pitch+y,.19,1.36);request();}
function zoom(f){coastalProfiler?.cancel('user-input');camera.radius=clamp(camera.radius*f,1.15,5.2);request();}
canvas.addEventListener('pointerdown',e=>{
coastalProfiler?.cancel('user-input');
orbitGesture.begin(e,id=>canvas.setPointerCapture(id));
});
canvas.addEventListener('pointermove',e=>{
const gesture=orbitGesture.move(e);
if(gesture?.kind==='drag')rotate(gesture.dx*.008,gesture.dy*.006);
else if(gesture?.kind==='pinch'&&gesture.before>1&&gesture.after>1)zoom(gesture.before/gesture.after);
});
for(const name of ['pointerup','pointercancel','lostpointercapture'])
canvas.addEventListener(name,e=>orbitGesture.cancel(e.pointerId));
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-130,130)*.002));},{passive:false});
settlementButton.addEventListener('click',()=>{
coastalProfiler?.cancel('user-input');
if(instances){
settlement=!settlement;
try{syncInstances();}
catch(error){
settlement=!settlement;
setStatus(error instanceof Error?error.message:String(error));
return;
}
}else{
settlement=!settlement;
mesh=selectionMesh();
renderer?.setMesh(mesh);
}
if(roofMode)renderer?.setDetails(settlement&&roofsEnabled);
if(smokeMode)refreshWind();
if(contactMode)syncContactShade();
if(facadeMode)syncFacades();
if(castShadowsMode)syncCastShadows();
settlementButton.setAttribute('aria-pressed',String(settlement));
request();
});
if(instances||shadowMode||vegetation||waterMode||roofMode||trailMode)window.addEventListener('pagehide',event=>{
finishCoastalWorkload('page-hidden');
if(!event.persisted){
cancelAnimationFrame(frame);
coastalProfiler?.dispose();
windClock?.dispose();
skyPass?.dispose();
smokePass?.dispose();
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
if(waterMode&&!showcaseMode){
const waterButton=document.createElement('button');
waterButton.type='button';
waterButton.textContent='Water detail';
waterButton.setAttribute('aria-pressed',String(waterEnabled));
waterButton.addEventListener('click',()=>{
coastalProfiler?.cancel('config-changed');
waterEnabled=!waterEnabled;
waterButton.setAttribute('aria-pressed',String(waterEnabled));
renderer?.setWater(waterEnabled);
if(motionMode)refreshWind();
request();
});
document.querySelector('nav').append(waterButton);
}
if(atmosphereMode){
const select=document.createElement('select');
select.id='atmosphere';
select.setAttribute('aria-label','Atmosphere');
for(const [value,label] of [['off','Control'],['mist','Cool coastal mist'],['clear','Clear air']]){
const opt=document.createElement('option');
opt.value=value;
opt.textContent=label;
if(value===(atmospherePreset??'off'))opt.selected=true;
select.append(opt);
}
select.addEventListener('change',()=>{
coastalProfiler?.cancel('config-changed');
atmospherePreset=select.value==='off'?null:select.value;
renderer?.setAtmosphere?.(atmospherePreset);
request();
});
document.querySelector('nav').append(select);
}
if(roofMode){
settlementButton.setAttribute('aria-pressed','true');
const toggle=document.createElement('button');
toggle.type='button';toggle.textContent='Roof detail';
toggle.setAttribute('aria-pressed','true');
toggle.addEventListener('click',()=>{
roofsEnabled=!roofsEnabled;
toggle.setAttribute('aria-pressed',String(roofsEnabled));
renderer?.setDetails(settlement&&roofsEnabled);
if(smokeMode)refreshWind();
request();
});
document.querySelector('nav').append(toggle);
}
if(trailMode){
settlementButton.setAttribute('aria-pressed','true');
trailToggle=document.createElement('button');
trailToggle.type='button';
trailToggle.textContent='Trail';
trailToggle.setAttribute('aria-pressed','true');
trailToggle.addEventListener('click',()=>{
const enabled=trailToggle.getAttribute('aria-pressed')!=='true';
trailToggle.setAttribute('aria-pressed',String(enabled));
renderer?.setTrailEnabled(enabled);
request();
});
document.querySelector('nav').append(trailToggle);
}
if(motionMode){
windPreference=matchMedia('(prefers-reduced-motion: reduce)');
windClock=windClockModule.createMotionPlayback({
now:()=>performance.now(),periodMs:8000,
schedule(callback){windTick=callback;request();return callback;},
cancel(callback){if(windTick===callback)windTick=null;},
paint:paintEnvironment
});
function motionButton(name,onToggle){
const button=document.createElement('button');
button.type='button';
button.textContent=name;
button.setAttribute('aria-pressed','false');
button.addEventListener('click',()=>{onToggle();refreshWind();});
document.querySelector('nav').append(button);
return button;
}
if(windMode)windButton=motionButton('Wind',()=>{windRequested=!windRequested;});
if(waveMode)waveButton=motionButton('Waves',()=>{waveRequested=!waveRequested;});
if(smokeMode)smokeButton=motionButton('Smoke',()=>{smokeRequested=!smokeRequested;});
windPreference.addEventListener('change',refreshWind);
document.addEventListener('visibilitychange',refreshWind);
}
if(skyMode){
const initialClouds=params.get('clouds');
if(initialClouds==='clear'||initialClouds==='overcast')skyPreset=initialClouds;
if(!showcaseMode){
const select=document.createElement('select');
select.setAttribute('aria-label','Sky');
for(const [value,label] of [['off','Sky off'],['clear','Clouds'],['overcast','Overcast']]){
const option=document.createElement('option');
option.value=value;option.textContent=label;select.append(option);
}
if(skyPreset)select.value=skyPreset;
select.addEventListener('change',()=>{
coastalProfiler?.cancel('config-changed');
skyPreset=select.value==='off'?null:select.value;
skyFailure=null;
request();
});
document.querySelector('nav').append(select);
}
}
if(daylightMode){
const select=document.createElement('select');
select.setAttribute('aria-label','Daylight');
for(const [value,label] of [['day','Day'],['dusk','Dusk']]){
const option=document.createElement('option');
option.value=value;option.textContent=label;select.append(option);
}
select.value=daylightPreset;
select.addEventListener('change',()=>{
coastalProfiler?.cancel('config-changed');
daylightPreset=select.value==='dusk'?'dusk':'day';
renderer?.setDaylight?.(daylightPreset);
skyPass?.setDaylight?.(daylightPreset);
request();
});
document.querySelector('nav').append(select);
}
if(riverMode&&!showcaseMode){
riverButton=document.createElement('button');
riverButton.type='button';
riverButton.textContent='River';
riverButton.setAttribute('aria-pressed','true');
riverButton.addEventListener('click',()=>{
if(!riverData?.hasChannel)return;
coastalProfiler?.cancel('config-changed');
riverEnabled=!riverEnabled;
riverButton.setAttribute('aria-pressed',String(riverEnabled));
renderer?.setRiver?.(riverEnabled?riverData:null);
request();
});
document.querySelector('nav').append(riverButton);
}
if(contactMode){
settlementButton.setAttribute('aria-pressed','true');
if(!showcaseMode){
contactButton=document.createElement('button');
contactButton.type='button';
contactButton.textContent='Contact shade';
contactButton.setAttribute('aria-pressed','true');
contactButton.addEventListener('click',()=>{
coastalProfiler?.cancel('config-changed');
contactEnabled=!contactEnabled;
syncContactShade();
request();
});
document.querySelector('nav').append(contactButton);
}
}
if(groundMode&&!showcaseMode){
groundButton=document.createElement('button');
groundButton.type='button';
groundButton.textContent='Ground material';
groundButton.setAttribute('aria-pressed','true');
groundButton.addEventListener('click',()=>{
coastalProfiler?.cancel('config-changed');
groundEnabled=!groundEnabled;
groundButton.setAttribute('aria-pressed',String(groundEnabled));
renderer?.setGroundMaterial?.(groundEnabled);
request();
});
document.querySelector('nav').append(groundButton);
}
if(facadeMode){
settlementButton.setAttribute('aria-pressed','true');
if(!showcaseMode){
facadeButton=document.createElement('button');
facadeButton.type='button';
facadeButton.textContent='Facades';
facadeButton.setAttribute('aria-pressed','true');
facadeButton.addEventListener('click',()=>{
coastalProfiler?.cancel('config-changed');
facadesEnabled=!facadesEnabled;
mesh=selectionMesh();
renderer?.setMesh(mesh);
syncFacades();
request();
});
document.querySelector('nav').append(facadeButton);
}
}
if(castShadowsMode){
settlementButton.setAttribute('aria-pressed','true');
castShadowButton=document.createElement('button');
castShadowButton.type='button';
castShadowButton.textContent='Cast shadows';
castShadowButton.setAttribute('aria-pressed','true');
castShadowButton.addEventListener('click',()=>{
coastalProfiler?.cancel('config-changed');
castShadowsEnabled=!castShadowsEnabled;
syncCastShadows();
request();
});
document.querySelector('nav').append(castShadowButton);
}
if(inspectorModule){
terrainInspector=inspectorModule.attachTerrainInspector({canvas,nav:document.querySelector('nav'),
readTerrain:()=>vegetationTerrain,readEye:cameraEye,isLost:()=>lost});
}
if(workloadModule){
workloadOutput=document.createElement('output');
workloadOutput.id='coastal-workload-output';
workloadOutput.className='terrain-inspector-output';
workloadOutput.setAttribute('aria-live','polite');
workloadOutput.textContent='Capturing submitted geometry and buffer requests during scene setup…';
document.querySelector('nav').append(workloadOutput);
}
if(profilerModule){
coastalProfiler=profilerModule.attachCoastalProfiler({
endurance:profilingMode==='endurance',
nav:document.querySelector('nav'),
readCamera:()=>camera,
writeCamera:next=>{camera.yaw=next.yaw;camera.pitch=next.pitch;camera.radius=next.radius;},
readMetadata:()=>({
viewport:[canvas.clientWidth,canvas.clientHeight],
canvasSize:[canvas.width,canvas.height],
dpr:devicePixelRatio||1,
quality:Number(quality.value),
seed,
flags:{world:composedWorld,showcase:showcaseMode,compactGeometry,coastReflection,castShadows:castShadowsMode&&settlement&&castShadowsEnabled,ground:groundMode&&groundEnabled,facades:facadeMode&&facadesEnabled&&settlement,contact:contactMode&&contactEnabled&&settlement,river:riverMode&&riverEnabled,sky:skyPreset||'off',daylight:daylightMode?daylightPreset:'off',atmosphere:atmospherePreset||'off',settlement,water:waterEnabled,wind:Boolean(windRequested&&windClock?.running()),waves:Boolean(waveRequested&&waterEnabled&&windClock?.running())},
}),
getGl:()=>canvas.getContext('webgl2'),
requestFrame:request,
isLost:()=>lost,
isMotionActive:()=>Boolean(windClock?.running()),
});
}
new ResizeObserver(request).observe(canvas);
setup();
return {};
};
m[8]=()=>{
const {heightAt, terrainY}=load(61);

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
m[9]=()=>{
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
m[10]=()=>{
const {FLOOR_HEIGHT, ROOF_RISE}=load(13);
const {buildInstanceBatches}=load(9);
const {ROOF_TEMPLATE, TEMPLATE_NAMES, TEMPLATES}=load(14);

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
m[11]=()=>{
const {TEMPLATES}=load(14);
const {roofDetails}=load(12);

const ROOF_DETAIL_STRIDE = 9;

function createRoofDetailGeometry() {
const vertices = [], indices = [];
for (const [template, cap] of [[TEMPLATES.body, false], [TEMPLATES.flat, true]]) {
const first = vertices.length / 4;
for (let i = 0; i < template.vertices.length; i += template.vertexStride)
vertices.push(template.vertices[i], cap ? 1 : template.vertices[i + 1], template.vertices[i + 2], cap ? 1 : 0);
for (const index of template.indices) indices.push(first + index);
}
return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

function packRoofDetails(seed, props) {
const details = roofDetails(seed, props);
const records = new Float32Array(details.length * ROOF_DETAIL_STRIDE);
details.forEach((p,i) => records.set([
p.x, p.y, p.z, p.width, p.height, p.depth, Math.cos(p.rotationY), Math.sin(p.rotationY), p.palette,
], i * ROOF_DETAIL_STRIDE));
return { records, instanceCount: details.length };
}
return {ROOF_DETAIL_STRIDE,createRoofDetailGeometry,packRoofDetails};
};
m[12]=()=>{
const {instanceTransform}=load(10);

const MODULES = Object.freeze({
cottage: Object.freeze({name:'chimney', width:.14, depth:.17, low:.30, high:.56}),
hall: Object.freeze({name:'cupola', width:.23, depth:.33, low:.28, high:.45}),
tower: Object.freeze({name:'lookout', width:.48, depth:.48, low:.32, high:.58}),
shed: Object.freeze({name:'roof-vent', width:.28, depth:.20, low:.14, high:.23}),
});
const UINT32_MAX=0xffffffff;
function styleUnit(seed,index) {
let n=seed^Math.imul(1+index,0x9e3779b1)^0x6d34729d;
n=Math.imul(n^(n>>>16),0x7feb352d);
return ((n^(n>>>15))>>>0)/UINT32_MAX;
}

function roofDetails(seed, props) {
if (!Number.isInteger(seed)||seed<0||seed>UINT32_MAX||!Array.isArray(props)||props.length>249)
throw new RangeError('invalid roof-detail input');
const seen=new Set();
return Object.freeze(props.map(prop=>{
const t=instanceTransform(prop), m=Object.hasOwn(MODULES,prop.massing)?MODULES[prop.massing]:null;
if(!m||!Number.isSafeInteger(prop.index)||prop.index<0||prop.index>=249||seen.has(prop.index)||
!Object.values(t).every(Number.isFinite)||t.width<=0||t.depth<=0||t.bodyHeight<=0||t.roofRise<0)
throw new RangeError('invalid roof-detail lot');
seen.add(prop.index);
const u=styleUnit(seed,prop.index);
const height=t.bodyHeight*(m.low+(m.high-m.low)*u);
const ridge=t.y+t.bodyHeight+t.roofRise;
const inset=t.roofRise*Math.max(m.width,m.depth)+.0002;
return Object.freeze({
sourceIndex:prop.index, type:m.name, template:'roof-detail-box',
x:t.x,y:ridge-inset,z:t.z,width:t.width*m.width,depth:t.depth*m.depth,
height:height+inset, rotationY:t.rotationY, palette:t.palette,
});
}));
}
return {roofDetails};
};
m[13]=()=>{
const {heightAt, terrainY}=load(61);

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
m[14]=()=>{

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
m[15]=()=>{
const {createWebGL2Program}=load(18);

const vertexSource = (lookAt) => `#version 300 es
layout(location=0) in vec4 v;
uniform vec3 eye;${lookAt ? ' uniform vec3 lookAt;' : ''} uniform float aspect;
out vec3 point; out float elevation; out float depth;
void main(){
  vec3 forward = normalize(${lookAt ? 'lookAt' : 'vec3(0.,.12,0.)'}-eye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 delta = v.xyz-eye;
  depth=dot(delta,forward);
  point=v.xyz; elevation=v.w;
  float portraitFit=min(1.,aspect);
  gl_Position=vec4(dot(delta,right)*1.9*portraitFit/aspect,dot(delta,up)*1.9*portraitFit,1.02531646*depth-.20253165,depth);
}`;
const fragmentSource = (uniforms, surfaceOutput) => `#version 300 es
precision highp float;${uniforms}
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
  ${surfaceOutput}
}`;

const vertex = vertexSource(false);
const fragment = fragmentSource('', 'color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);');

const litSurfaceOutput = `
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
`;

function controlShaders(lighting = false) {
if (!lighting) return [vertex, fragment];
return [vertex, fragmentSource('\nuniform vec3 eye;\nuniform vec3 sceneSun;', litSurfaceOutput)];
}

function terrainControlShaders(surfaceOutput) {
return [
vertexSource(true),
surfaceOutput === undefined ? fragment : fragmentSource('\nuniform vec3 eye;', surfaceOutput),
];
}

function createRenderer(canvas,{lighting=false}={}) {
const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true});
if(!gl) throw Error('This browser did not provide WebGL 2.');
const [vert,frag]=controlShaders(lighting);
const program=createWebGL2Program(gl,{
vertexSource:vert,fragmentSource:frag,label:'coastal',
uniforms:lighting?['eye','aspect','sceneSun']:['eye','aspect'],
});
const {program:p,uniforms:{eye,aspect,sceneSun:sunLoc}}=program;
const array=gl.createVertexArray(), vb=gl.createBuffer(), ib=gl.createBuffer();
gl.bindVertexArray(array);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
gl.enable(gl.DEPTH_TEST);gl.clearColor(.37,.54,.62,1);
let count=0, disposed=false, sun=null;
return {
setMesh({vertices,indices}){
if(disposed||!program.isOwnedBy(gl)) return;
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
if(disposed||!program.isOwnedBy(gl)) return false;
gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
gl.useProgram(p);gl.bindVertexArray(array);gl.uniform3fv(eye,cameraXyz);gl.uniform1f(aspect,canvas.width/canvas.height);
if(lighting)gl.uniform3fv(sunLoc,sun??[-.55,1,.35]);
gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
return gl.getError()===gl.NO_ERROR;
},
dispose(){
if(disposed)return;
disposed=true;
if(program.isOwnedBy(gl)){gl.deleteBuffer(vb);gl.deleteBuffer(ib);gl.deleteVertexArray(array);}
program.dispose();
}
};
}
return {controlShaders,terrainControlShaders,createRenderer};
};
m[16]=()=>{
const hookOrder = Object.freeze(['surface', 'lighting', 'output', 'post-output']);
const validId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function composeMaterialStages(stages) {
if (!Array.isArray(stages)) throw new TypeError('Material stages must be an array');
let lastHookIndex = -1;
const sources = [], seen = new Set();
for (const stage of stages) {
if (!stage || typeof stage !== 'object' || Array.isArray(stage)) {
throw new TypeError('Each material stage must be an object');
}
const {id, hook, source, requires = []} = stage;
if (typeof id !== 'string' || !validId.test(id)) throw new TypeError('Invalid material stage ID');
if (seen.has(id)) throw new RangeError(`Duplicate material stage "${id}"`);
const hookIndex = hookOrder.indexOf(hook);
if (hookIndex < 0) throw new RangeError(`Unknown material hook for "${id}"`);
if (hookIndex < lastHookIndex) throw new RangeError(`Out-of-order material hook for "${id}"`);
if (typeof source !== 'string' || !source.trim()) throw new TypeError(`Missing material source for "${id}"`);
if (!Array.isArray(requires)) throw new TypeError(`Invalid material dependencies for "${id}"`);
const dependencies = new Set();
for (const dependency of requires) {
if (typeof dependency !== 'string' || !validId.test(dependency) || dependencies.has(dependency)) {
throw new TypeError(`Invalid or duplicate material dependency for "${id}"`);
}
if (!seen.has(dependency)) {
throw new RangeError(`Material stage "${id}" requires prior stage "${dependency}"`);
}
dependencies.add(dependency);
}
sources.push(source);
seen.add(id);
lastHookIndex = hookIndex;
}
return sources.join('');
}
return {composeMaterialStages};
};
m[17]=()=>{
const FLOAT32_SAFE_MAGNITUDE = 1e30;
const finite = n => Number.isFinite(n) && Math.abs(n) <= FLOAT32_SAFE_MAGNITUDE;

function createClipVolume(clipFromLocal) {
if (clipFromLocal?.length !== 16) return null;
const source = Array.from(clipFromLocal);
if (!source.every(finite)) return null;
const m = source.map(Math.fround);
if (m.every(n => n === 0)) return null;
const planes = [];
for (let axis=0;axis<3;axis++) for (const sign of [-1,1]) {
const coefficients=[], magnitudes=[];
for (let i=0;i<16;i+=4) {
coefficients.push(m[i+3]+sign*m[i+axis]);
magnitudes.push(Math.abs(m[i+3])+Math.abs(m[i+axis]));
}
planes.push(Object.freeze({
coefficients:Object.freeze(coefficients),
magnitudes:Object.freeze(magnitudes),
}));
}
return Object.freeze(planes);
}

function isAabbOutsideClipVolume(bounds, volume, translation=[0,0,0]) {
const {lo,hi}=bounds??{};
if (lo?.length!==3||hi?.length!==3||translation?.length!==3||volume?.length!==6) return false;
const min=[],max=[];
for (let i=0;i<3;i++) {
if (!finite(lo[i])||!finite(hi[i])||!finite(translation[i])||lo[i]>hi[i]) return false;
const offset=Math.fround(translation[i]);
min[i]=Math.fround(Math.fround(lo[i])+offset);
max[i]=Math.fround(Math.fround(hi[i])+offset);
if (!finite(min[i])||!finite(max[i])) return false;
}
let outside=false;
for (const plane of volume) {
const {coefficients:c,magnitudes:m}=plane??{};
if(c?.length!==4||m?.length!==4)return false;
let support=c[3],scale=m[3];
for (let i=0;i<3;i++) {
support+=c[i]*(c[i]>=0?max[i]:min[i]);
scale+=m[i]*Math.max(Math.abs(min[i]),Math.abs(max[i]));
}
if (!finite(support)||!finite(scale)) return false;
outside ||= support < -1e-4*(1+scale);
}
return outside;
}

function fadeVisibleXZPrefix(packed,count,anchorX,anchorZ,lookX,lookZ,stride,fadeEnd,margin) {
const f=Math.fround;
const ax=f(anchorX),az=f(anchorZ),tx=f(lookX),tz=f(lookZ);
if (!Number.isFinite(ax)||!Number.isFinite(az)||!Number.isFinite(tx)||!Number.isFinite(tz)) return count;
const edge=f(fadeEnd)+margin;
if(!Number.isFinite(edge)||!Number.isInteger(stride)||stride<3||!(margin>=0))return count;
for (let i=count-1;i>=0;i--) {
const offset=i*stride;
const x=f(packed[offset]-ax),z=f(packed[offset+2]-az);
const separation=Math.max(Math.abs(f(x-tx)),Math.abs(f(z-tz)));
if (!(separation>edge) || !Number.isFinite(separation)) return i+1;
}
return 0;
}
return {createClipVolume,isAabbOutsideClipVolume,fadeVisibleXZPrefix};
};
m[18]=()=>{

const WebGL2ProgramError = class WebGL2ProgramError extends Error {
constructor(stage, label, infoLog = '') {
const cleanLog = typeof infoLog === 'string' ? infoLog.trim() : '';
const detail = cleanLog ? `: ${cleanLog}` : '';
super(`WebGL2 program "${label}" failed at ${stage}${detail}`);
this.name = 'WebGL2ProgramError';
this.stage = stage;
this.label = label;
this.infoLog = cleanLog;
}
};

const contextEpochs = new WeakMap();
function contextEpoch(gl) {
let epoch = contextEpochs.get(gl);
if (!epoch) {
epoch = { generation: 0 };
gl.canvas?.addEventListener?.('webglcontextlost', () => { epoch.generation++; }, true);
contextEpochs.set(gl, epoch);
}
return epoch;
}

function createWebGL2Program(gl, {
vertexSource,
fragmentSource,
label = 'webgl2-program',
uniforms = [],
} = {}) {
if (!gl || typeof gl.createProgram !== 'function' || typeof gl.createShader !== 'function') {
throw new TypeError('A WebGL2RenderingContext is required');
}
if (typeof vertexSource !== 'string' || !vertexSource.length) {
throw new TypeError(`WebGL2 program "${label}" requires a non-empty vertex shader source`);
}
if (typeof fragmentSource !== 'string' || !fragmentSource.length) {
throw new TypeError(`WebGL2 program "${label}" requires a non-empty fragment shader source`);
}
if (!Array.isArray(uniforms) || [...uniforms].some(name => typeof name !== 'string' || !name.length)) {
throw new TypeError(`WebGL2 program "${label}" uniforms must be an array of names`);
}
if (gl.isContextLost?.()) {
throw new WebGL2ProgramError('context-lost', label);
}

const epoch = contextEpoch(gl), generation = epoch.generation;
const uniformMap = Object.create(null);
const program = gl.createProgram();
if (!program) {
throw new WebGL2ProgramError('program-create', label);
}

const created = [];
const attached = [];
let shadersReleased = false;

function releaseShadersOnce() {
if (shadersReleased) return;
shadersReleased = true;
const lost = Boolean(gl.isContextLost?.());
if (!lost) {
for (const shader of attached) {
if (typeof gl.detachShader === 'function') gl.detachShader(program, shader);
}
for (const shader of created) {
gl.deleteShader(shader);
}
}
attached.length = 0;
created.length = 0;
}

try {
const stages = [
['vertex', gl.VERTEX_SHADER, vertexSource],
['fragment', gl.FRAGMENT_SHADER, fragmentSource],
];
for (const [stageName, kind, source] of stages) {
const shader = gl.createShader(kind);
if (!shader) {
throw new WebGL2ProgramError(`${stageName}-create`, label);
}
created.push(shader);
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
const log = typeof gl.getShaderInfoLog === 'function' ? gl.getShaderInfoLog(shader) : '';
throw new WebGL2ProgramError(`${stageName}-compile`, label, log);
}
gl.attachShader(program, shader);
attached.push(shader);
}

gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
const log = typeof gl.getProgramInfoLog === 'function' ? gl.getProgramInfoLog(program) : '';
throw new WebGL2ProgramError('program-link', label, log);
}

releaseShadersOnce();
for (const name of uniforms) {
uniformMap[name] = gl.getUniformLocation(program, name);
}
if (gl.isContextLost?.() || epoch.generation !== generation) {
throw new WebGL2ProgramError('context-lost', label);
}
Object.freeze(uniformMap);
} catch (error) {
releaseShadersOnce();
if (!gl.isContextLost?.() && epoch.generation === generation) {
gl.deleteProgram(program);
}
throw error;
}

let disposed = false;

return Object.freeze({
program,
label,
uniforms: uniformMap,
isDisposed: () => disposed,
isOwnedBy: candidateGl => candidateGl === gl && !disposed && epoch.generation === generation && !gl.isContextLost?.(),
use(candidateGl = gl) {
if (candidateGl !== gl) {
throw new Error(`WebGL2 program "${label}" cannot be used with a different or restored WebGL context`);
}
if (disposed) {
throw new Error(`WebGL2 program "${label}" cannot be used after disposal`);
}
if (gl.isContextLost?.()) return false;
if (epoch.generation !== generation) {
throw new Error(`WebGL2 program "${label}" cannot be used after its context was restored`);
}
gl.useProgram(program);
return true;
},
dispose() {
if (disposed) return;
disposed = true;
if (!gl.isContextLost?.() && epoch.generation === generation) {
gl.deleteProgram(program);
}
},
});
}
return {WebGL2ProgramError,createWebGL2Program};
};
m[19]=()=>{
function createWebGL2ResourceScope(gl,program){
if(!program?.isOwnedBy?.(gl))throw new TypeError('A live program on this WebGL 2 context is required');
const vaos=[],buffers=[];
let closed=false;
const live=()=>!closed&&program.isOwnedBy(gl);
function create(make,owned){
if(!live())return null;
const handle=make.call(gl);
if(!handle||!live())return null;
owned.push(handle);
return handle;
}
return Object.freeze({
createVertexArray:()=>create(gl.createVertexArray,vaos),
createBuffer:()=>create(gl.createBuffer,buffers),
dispose(){
if(closed)return;
const current=live();
closed=true;
try{
if(current){
for(const h of vaos)gl.deleteVertexArray(h);
for(const h of buffers)gl.deleteBuffer(h);
}
}finally{
vaos.length=0;
buffers.length=0;
program.dispose();
}
},
});
}
return {createWebGL2ResourceScope};
};
m[20]=()=>{
function uploadWindowMesh(gl, {vao, vb, ib}, vertices, indices) {
function write(target, buffer, data) {
if (gl.isContextLost()) return 'context-lost';
gl.bindBuffer(target, buffer);
gl.bufferData(target, data, gl.STATIC_DRAW);
if (gl.isContextLost()) return 'context-lost';
const code = gl.getError();
if (gl.isContextLost() || code === gl.CONTEXT_LOST_WEBGL) return 'context-lost';
if (code === gl.NO_ERROR) return 'ready';
if (code === gl.OUT_OF_MEMORY) return 'out-of-memory';
throw new Error(`Streamed mesh upload failed (WebGL error ${code})`);
}

gl.bindVertexArray(vao);
try {
for (let attempt = 0; attempt < 2; attempt++) {
let result = write(gl.ARRAY_BUFFER, vb, vertices);
if (result === 'ready') result = write(gl.ELEMENT_ARRAY_BUFFER, ib, indices);
if (result !== 'out-of-memory' || attempt === 1) return result;
}
} finally {
if (!gl.isContextLost()) {
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
}
}
return {uploadWindowMesh};
};
m[21]=()=>{

const ATMOSPHERE_MODEL = Object.freeze({
kind: 'approximate-analytic',
physicalScattering: false,
description:
'Height-attenuated exponential camera-distance haze plus coherent directional sun-key and hemisphere sky-fill tint shared across terrain, shore, settlement, and vegetation passes. Not physical Rayleigh/Mie volumetric scattering.',
});

const CONTROL_CLEAR_COLOR = Object.freeze([0.37, 0.54, 0.62]);

const ATMOSPHERE_PRESETS = Object.freeze({
mist: Object.freeze({
id: 'mist',
label: 'Cool coastal mist',
clearColor: Object.freeze([0.53, 0.65, 0.72]),
sunDir: Object.freeze([-0.45, 0.88, 0.42]),
sunTint: Object.freeze([0.93, 0.96, 1.0]),
skyFill: Object.freeze([0.68, 0.80, 0.90]),
hazeColor: Object.freeze([0.63, 0.74, 0.80]),
hazeParams: Object.freeze([0.85, 0.30, 0.74, 3.6]),
shoreMistBoost: 0.18,
}),
clear: Object.freeze({
id: 'clear',
label: 'Clear air',
clearColor: Object.freeze([0.24, 0.46, 0.66]),
sunDir: Object.freeze([-0.62, 0.92, 0.30]),
sunTint: Object.freeze([1.06, 1.02, 0.94]),
skyFill: Object.freeze([0.76, 0.88, 1.0]),
hazeColor: Object.freeze([0.42, 0.62, 0.78]),
hazeParams: Object.freeze([1.60, 0.075, 0.24, 2.2]),
shoreMistBoost: 0.0,
}),
});

const ATMOSPHERE_PRESET_ORDER = Object.freeze(['mist', 'clear']);

function getAtmospherePreset(name) {
if (name === null || name === undefined || name === '' || name === 'off' || name === false) {
return null;
}
if (typeof name === 'object' && typeof name.id === 'string' && ATMOSPHERE_PRESETS[name.id] === name) {
return name;
}
const preset = ATMOSPHERE_PRESETS[name];
if (!preset) {
throw new RangeError(`Unknown atmosphere preset: ${String(name)}`);
}
return preset;
}

function evaluateAtmosphereHaze(preset, depth, heightY) {
if (!preset) return 0;
if (!Number.isFinite(depth) || !Number.isFinite(heightY)) {
throw new RangeError('depth and heightY must be finite numbers');
}
const [start, density, maxHaze, heightFalloff] = preset.hazeParams;
const d = Math.max(0, depth - start);
const h = Math.max(0, heightY);
const heightWeight = Math.exp(-h * heightFalloff);
const distHaze = 1 - Math.exp(-d * density * (0.65 + 0.35 * heightWeight));
const smoothstep = (e0, e1, x) => {
const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
return t * t * (3 - 2 * t);
};
const lowMist = preset.shoreMistBoost
* (1 - smoothstep(0.0, 0.22, h))
* smoothstep(0.6, 2.6, depth);
return Math.max(0, Math.min(maxHaze, distHaze + lowMist));
}

const ATMOSPHERE_UNIFORM_NAMES = Object.freeze([
'atmosphereEnabled',
'atmoSunDir',
'atmoSunTint',
'atmoSkyFill',
'atmoHazeColor',
'atmoHazeParams',
'atmoShoreMist',
]);

const ATMOSPHERE_GLSL = `
uniform bool atmosphereEnabled;
uniform vec3 atmoSunDir;
uniform vec3 atmoSunTint;
uniform vec3 atmoSkyFill;
uniform vec3 atmoHazeColor;
uniform vec4 atmoHazeParams;
uniform float atmoShoreMist;

vec3 atmoShadeSurface(vec3 albedo, vec3 normal) {
  vec3 sunN = normalize(atmoSunDir);
  float ndl = max(0., dot(normal, sunN));
  float hemi = .5 + .5 * clamp(normal.y, -1., 1.);
  return albedo * (atmoSkyFill * (.44 + .14 * hemi) + atmoSunTint * (.46 * ndl));
}

vec3 atmoShadeWater(vec3 waterColor) {
  vec3 envTint = mix(atmoSkyFill, atmoSunTint, .35);
  return mix(waterColor, waterColor * envTint, .22);
}

vec3 atmoApplyHaze(vec3 litColor, vec3 worldPoint, float viewDepth) {
  float d = max(0., viewDepth - atmoHazeParams.x);
  float h = max(0., worldPoint.y);
  float heightWeight = exp(-h * atmoHazeParams.w);
  float distHaze = 1. - exp(-d * atmoHazeParams.y * (.65 + .35 * heightWeight));
  float lowMist = atmoShoreMist * (1. - smoothstep(0., .22, h)) * smoothstep(.6, 2.6, viewDepth);
  float haze = clamp(distHaze + lowMist, 0., atmoHazeParams.z);
  return mix(litColor, atmoHazeColor, haze);
}
`;

function applyAtmosphereUniforms(gl, uniforms, preset) {
const active = Boolean(preset);
gl.uniform1i(uniforms.atmosphereEnabled, active ? 1 : 0);
if (!active) return;
gl.uniform3fv(uniforms.atmoSunDir, preset.sunDir);
gl.uniform3fv(uniforms.atmoSunTint, preset.sunTint);
gl.uniform3fv(uniforms.atmoSkyFill, preset.skyFill);
gl.uniform3fv(uniforms.atmoHazeColor, preset.hazeColor);
gl.uniform4fv(uniforms.atmoHazeParams, preset.hazeParams);
gl.uniform1f(uniforms.atmoShoreMist, preset.shoreMistBoost);
}
return {ATMOSPHERE_MODEL,CONTROL_CLEAR_COLOR,ATMOSPHERE_PRESETS,ATMOSPHERE_PRESET_ORDER,getAtmospherePreset,evaluateAtmosphereHaze,ATMOSPHERE_UNIFORM_NAMES,ATMOSPHERE_GLSL,applyAtmosphereUniforms};
};
m[22]=()=>{

const {buildLightMatrix, SHADOW_PROFILES}=load(2);

const COASTAL_CAST_SHADOW_MODEL = Object.freeze({
kind: 'single-target-directional-cast-shadow-map',
primaryReference: 'Williams (1978) shadow mapping & Khronos WebGL 2.0 DEPTH_COMPONENT24/16 depth-only FBO + 3x3 PCF (principle only; no copied code)',
cascades: 1,
profileSizes: Object.freeze({
efficient: SHADOW_PROFILES.efficient.shadowMapSize,
detailed: SHADOW_PROFILES.detailed.shadowMapSize,
}),
casters: 'opaque settlement geometry (v.w > 1.5) from shared mesh VAO',
receivers: 'opaque land terrain (elevation <= 1.5, land mask; water/ocean/river excluded)',
refreshPolicy: 'cached on mesh/LOD/seed/settlement, directional light preset, or profile size change only (0 rebuilds on camera motion)',
extraIdleLoop: false,
});

const CAST_SHADOW_UNIFORM_NAMES = Object.freeze([
'uCastShadowMatrix',
'uCastShadowMap',
'uCastShadowTexelSize',
'uCastShadowBias',
'uCastShadowSlopeBias',
]);

const depthVertexSource = `#version 300 es
layout(location=0) in vec4 v;
uniform mat4 uCastShadowMatrix;
void main() {
  if (v.w <= 1.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = uCastShadowMatrix * vec4(v.xyz, 1.0);
}`;

const depthFragmentSource = `#version 300 es
precision highp float;
void main() {}`;

const CAST_SHADOW_VERT_DECL = `uniform mat4 uCastShadowMatrix;
out vec3 vCastLightCoord;`;

const CAST_SHADOW_VERT_ASSIGN = `vec4 castLc = uCastShadowMatrix * vec4(v.xyz, 1.0);
  vCastLightCoord = (castLc.xyz / castLc.w) * 0.5 + 0.5;`;

const CAST_SHADOW_FRAG_GLSL = `
in vec3 vCastLightCoord;
uniform sampler2D uCastShadowMap;
uniform float uCastShadowTexelSize;
uniform float uCastShadowBias;
uniform float uCastShadowSlopeBias;

float sampleCoastalCastShadow(vec3 coord, float ndotl) {
  if (coord.x <= 0.0 || coord.x >= 1.0 || coord.y <= 0.0 || coord.y >= 1.0 || coord.z <= 0.0 || coord.z >= 1.0) {
    return 1.0;
  }
  float bias = max(uCastShadowSlopeBias * (1.0 - max(0.0, ndotl)), uCastShadowBias);
  float refDepth = coord.z - bias;
  float lit = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 uv = coord.xy + vec2(float(dx), float(dy)) * uCastShadowTexelSize;
      float mapDepth = texture(uCastShadowMap, uv).r;
      lit += (refDepth <= mapDepth) ? 1.0 : 0.0;
    }
  }
  return lit / 9.0;
}
`;

function getCastShadowProfile(profile = 'efficient') {
const key = profile === 'detailed' || profile === '96' || profile === 96 ? 'detailed' : 'efficient';
const base = SHADOW_PROFILES[key];
return Object.freeze({
name: key,
shadowMapSize: base.shadowMapSize,
bias: key === 'detailed' ? 0.0007 : 0.0010,
slopeBias: key === 'detailed' ? 0.0016 : 0.0022,
estimatedBytes: base.shadowMapSize * base.shadowMapSize * 4,
});
}

function injectCastShadowShaders(vertSource, fragSource) {
const vertAnchor = 'out vec3 point; out float elevation; out float depth;';
const vertBodyAnchor = 'point=v.xyz; elevation=v.w;';
if (!vertSource.includes(vertAnchor) || !vertSource.includes(vertBodyAnchor)) {
throw new Error('Cast shadow vertex shader anchor missing.');
}
const vert = vertSource
.replace(vertAnchor, `${vertAnchor}\n${CAST_SHADOW_VERT_DECL}`)
.replace(vertBodyAnchor, `${vertBodyAnchor}\n  ${CAST_SHADOW_VERT_ASSIGN}`);

const mainAnchor = 'void main(){';
const landAnchor = 'land=uDaylightActive?(landBase*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(n,uDaylightSunDir))*.78))):(landBase*light);';
if (!fragSource.includes(mainAnchor) || !fragSource.includes(landAnchor)) {
throw new Error('Cast shadow fragment shader anchor missing.');
}

let frag = fragSource
.replace(mainAnchor, `${CAST_SHADOW_FRAG_GLSL}\n${mainAnchor}`)
.replace(
landAnchor,
`float castNdotL=uDaylightActive?max(0.,dot(n,uDaylightSunDir)):max(0.,dot(n,normalize(vec3(-.55,1.,.35))));
  float castVis=elevation<=1.5?sampleCoastalCastShadow(vCastLightCoord,castNdotL):1.0;
  float dayLit=.57+.43*castNdotL*mix(.24,1.,castVis);
  land=uDaylightActive?(landBase*(uDaylightAmbient+uDaylightSunColor*(castNdotL*.78*mix(.18,1.,castVis)))):(landBase*dayLit);`,
);

const bankAnchor = 'vec3 bankCol=uDaylightActive?(bankAlbedo*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(n,uDaylightSunDir))*.78))):(bankAlbedo*light);';
if (frag.includes(bankAnchor)) {
frag = frag.replace(
bankAnchor,
'vec3 bankCol=uDaylightActive?(bankAlbedo*(uDaylightAmbient+uDaylightSunColor*(castNdotL*.78*mix(.18,1.,castVis)))):(bankAlbedo*dayLit);',
);
}

return { vert, frag };
}

function linkDepthProgram(gl) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate the cast-shadow depth program.');
try {
for (const [type, source] of [
[gl.VERTEX_SHADER, depthVertexSource],
[gl.FRAGMENT_SHADER, depthFragmentSource],
]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('WebGL could not allocate a cast-shadow depth shader.');
try {
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
throw new Error(gl.getShaderInfoLog(shader) || 'Cast-shadow depth shader compilation failed.');
}
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
throw new Error(gl.getProgramInfoLog(program) || 'Cast-shadow depth program link failed.');
}
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function allocateDepthTarget(gl, size) {
const attempts = [
{ name: 'DEPTH_COMPONENT24', internal: gl.DEPTH_COMPONENT24, type: gl.UNSIGNED_INT },
{ name: 'DEPTH_COMPONENT16', internal: gl.DEPTH_COMPONENT16, type: gl.UNSIGNED_SHORT },
];
let lastError = 'Unsupported depth framebuffer target.';
for (const fmt of attempts) {
const tex = gl.createTexture();
const fbo = gl.createFramebuffer();
if (!tex || !fbo) {
if (tex) gl.deleteTexture(tex);
if (fbo) gl.deleteFramebuffer(fbo);
throw new Error('WebGL could not allocate cast-shadow depth target.');
}
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, size, size, 0, gl.DEPTH_COMPONENT, fmt.type, null);

gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
gl.drawBuffers?.([gl.NONE]);
gl.readBuffer?.(gl.NONE);

const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
const err = gl.getError();
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
gl.bindTexture(gl.TEXTURE_2D, null);

if (status === gl.FRAMEBUFFER_COMPLETE && err === gl.NO_ERROR) {
return { tex, fbo, size, format: fmt.name };
}
gl.deleteFramebuffer(fbo);
gl.deleteTexture(tex);
lastError = `Depth target ${fmt.name} incomplete (status=0x${status.toString(16)}, err=0x${err.toString(16)})`;
}
throw new Error(lastError);
}

function createCoastalCastShadowPass(gl, initialProfile = 'efficient') {
if (!gl) throw new Error('WebGL 2 context required for cast shadow pass.');
let profile = getCastShadowProfile(initialProfile);
let program = null;
let target = null;
let disposed = false;
let cachedKey = null;
let lightMatrix = buildLightMatrix();
let refreshCount = 0;
let lastFrameShadowDraws = 0;

function disposeTarget() {
if (!target || gl.isContextLost()) {
target = null;
return;
}
gl.deleteFramebuffer(target.fbo);
gl.deleteTexture(target.tex);
target = null;
}

try {
program = linkDepthProgram(gl);
target = allocateDepthTarget(gl, profile.shadowMapSize);
} catch (error) {
disposeTarget();
if (program && !gl.isContextLost()) gl.deleteProgram(program);
program = null;
throw error;
}

const matrixLoc = gl.getUniformLocation(program, 'uCastShadowMatrix');

return {
setProfile(nextProfile) {
if (disposed || gl.isContextLost()) return profile;
const next = getCastShadowProfile(nextProfile);
if (next.shadowMapSize === profile.shadowMapSize) {
profile = next;
return profile;
}
const nextTarget = allocateDepthTarget(gl, next.shadowMapSize);
disposeTarget();
target = nextTarget;
profile = next;
cachedKey = null;
return profile;
},
invalidate() {
cachedKey = null;
},
ensureUpdated({ vao, indexCount, sunDirection, cacheKey, restoreViewport }) {
lastFrameShadowDraws = 0;
if (disposed || gl.isContextLost() || !target || !program) return false;
const fullKey = `${cacheKey}|${profile.shadowMapSize}|${sunDirection.join(',')}`;
if (cachedKey === fullKey) return true;

lightMatrix = buildLightMatrix(sunDirection);
gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
gl.viewport(0, 0, target.size, target.size);
gl.enable(gl.DEPTH_TEST);
gl.depthMask(true);
gl.clear(gl.DEPTH_BUFFER_BIT);
if (indexCount > 0) {
gl.useProgram(program);
gl.bindVertexArray(vao);
gl.uniformMatrix4fv(matrixLoc, false, lightMatrix);
gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
lastFrameShadowDraws = 1;
}
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
if (restoreViewport) {
gl.viewport(0, 0, restoreViewport[0], restoreViewport[1]);
}
if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) {
cachedKey = null;
return false;
}
cachedKey = fullKey;
refreshCount += 1;
return true;
},
bindReceiverUniforms(uniforms, textureUnit = 1) {
if (!target || disposed || gl.isContextLost()) return;
gl.activeTexture(gl.TEXTURE0 + textureUnit);
gl.bindTexture(gl.TEXTURE_2D, target.tex);
gl.uniform1i(uniforms.uCastShadowMap, textureUnit);
gl.uniformMatrix4fv(uniforms.uCastShadowMatrix, false, lightMatrix);
gl.uniform1f(uniforms.uCastShadowTexelSize, 1 / target.size);
gl.uniform1f(uniforms.uCastShadowBias, profile.bias);
gl.uniform1f(uniforms.uCastShadowSlopeBias, profile.slopeBias);
},
unbindReceiver(textureUnit = 1) {
if (disposed || gl.isContextLost()) return;
gl.activeTexture(gl.TEXTURE0 + textureUnit);
gl.bindTexture(gl.TEXTURE_2D, null);
gl.activeTexture(gl.TEXTURE0);
},
getStats() {
return {
shadowMapSize: target?.size ?? 0,
depthFormat: target?.format ?? null,
shadowMapBytes: target ? target.size * target.size * 4 : 0,
profile: profile.name,
refreshCount,
lastFrameShadowDraws,
cachedKey,
};
},
dispose() {
if (disposed) return;
disposed = true;
disposeTarget();
if (program && !gl.isContextLost()) gl.deleteProgram(program);
program = null;
cachedKey = null;
},
};
}
return {COASTAL_CAST_SHADOW_MODEL,CAST_SHADOW_UNIFORM_NAMES,getCastShadowProfile,injectCastShadowShaders,createCoastalCastShadowPass};
};
m[23]=()=>{

const PROFILER_WARMUP_FRAMES = 8;
const PROFILER_SAMPLE_FRAMES = 48;
const PROFILER_MAX_INFLIGHT_GPU_QUERIES = 4;
const PROFILER_ORBIT_ARC_RAD = Math.PI * 0.5;
const GPU_TIMER_BASE_SPEC_URL = 'https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query/';
const GPU_TIMER_SPEC_URL = 'https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/';
const CPU_SUBMIT_METRIC_NOTE = 'Measures JS submission around renderer.draw (+ optional sky pass); excludes post-draw profiler instrumentation and can include WebGL driver backpressure.';

const COASTAL_PROFILER_MODEL = Object.freeze({
kind: 'bounded-opt-in-coastal-render-profiler',
warmupFrames: PROFILER_WARMUP_FRAMES,
sampleFrames: PROFILER_SAMPLE_FRAMES,
maxInflightGpuQueries: PROFILER_MAX_INFLIGHT_GPU_QUERIES,
orbitArcRad: PROFILER_ORBIT_ARC_RAD,
gpuTimerExtension: 'EXT_disjoint_timer_query_webgl2',
gpuTimerBaseSpecUrl: GPU_TIMER_BASE_SPEC_URL,
gpuTimerSpecUrl: GPU_TIMER_SPEC_URL,
cpuSubmitMetricNote: CPU_SUBMIT_METRIC_NOTE,
defaultLoop: false,
usesStorage: false,
uploadsData: false,
});

function summarizeSamples(values) {
if (!Array.isArray(values)) return null;
const clean = values.filter(v => typeof v === 'number' && Number.isFinite(v) && v >= 0);
if (!clean.length) return null;
const sorted = clean.slice().sort((a, b) => a - b);
const n = sorted.length;
const mid = Math.floor(n / 2);
const median = n % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
const p95Index = Math.min(n - 1, Math.max(0, Math.ceil(n * 0.95) - 1));
return Object.freeze({
count: n,
min: Number(sorted[0].toFixed(3)),
median: Number(median.toFixed(3)),
p95: Number(sorted[p95Index].toFixed(3)),
});
}

function createGpuTimerPool(gl, maxInflight = PROFILER_MAX_INFLIGHT_GPU_QUERIES) {
const ext = gl && !gl.isContextLost?.() && typeof gl.getExtension === 'function'
? gl.getExtension('EXT_disjoint_timer_query_webgl2')
: null;

if (!ext || typeof gl.createQuery !== 'function') {
return {
available: false,
reason: 'EXT_disjoint_timer_query_webgl2 unavailable',
begin() { return false; },
end() {},
poll() {},
dispose() {},
getSummary() {
return Object.freeze({
available: false,
reason: 'EXT_disjoint_timer_query_webgl2 unavailable',
specUrl: GPU_TIMER_SPEC_URL,
disjointRejected: 0,
stats: null,
});
},
};
}

gl.getParameter(ext.GPU_DISJOINT_EXT);

const inflight = [];
const samplesMs = [];
let activeQuery = null;
let disjointRejected = 0;
let disposed = false;

function poll() {
if (disposed || gl.isContextLost?.()) return;
const disjoint = Boolean(gl.getParameter(ext.GPU_DISJOINT_EXT));
if (disjoint) {
while (inflight.length > 0) {
const q = inflight.shift();
disjointRejected += 1;
gl.deleteQuery(q);
}
return;
}
while (inflight.length > 0) {
const q = inflight[0];
const ready = Boolean(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE));
if (!ready) break;
inflight.shift();
const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
if (typeof ns === 'number' && Number.isFinite(ns) && ns >= 0) {
samplesMs.push(ns / 1e6);
}
gl.deleteQuery(q);
}
}

function begin() {
if (disposed || gl.isContextLost?.() || activeQuery || inflight.length >= maxInflight) return false;
const q = gl.createQuery();
if (!q) return false;
gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
activeQuery = q;
return true;
}

function end() {
if (!activeQuery) return;
const q = activeQuery;
activeQuery = null;
if (disposed || gl.isContextLost?.()) return;
gl.endQuery(ext.TIME_ELAPSED_EXT);
inflight.push(q);
}

function dispose() {
if (disposed) return;
disposed = true;
const lost = Boolean(gl.isContextLost?.());
if (activeQuery) {
if (!lost) {
try { gl.endQuery(ext.TIME_ELAPSED_EXT); } catch {}
gl.deleteQuery(activeQuery);
}
activeQuery = null;
}
while (inflight.length > 0) {
const q = inflight.shift();
if (!lost) gl.deleteQuery(q);
}
}

return {
available: true,
reason: null,
begin,
end,
poll,
dispose,
getSummary() {
const stats = summarizeSamples(samplesMs);
if (!stats) {
return Object.freeze({
available: false,
reason: disjointRejected > 0
? 'all GPU timer samples rejected as disjoint'
: 'no async GPU timer results ready within bounded capture window',
specUrl: GPU_TIMER_SPEC_URL,
disjointRejected,
stats: null,
});
}
return Object.freeze({
available: true,
reason: null,
specUrl: GPU_TIMER_SPEC_URL,
disjointRejected,
stats,
});
},
};
}

function snapshotMetadata(meta) {
return Object.freeze({
viewport: Object.freeze([meta.viewport[0], meta.viewport[1]]),
canvasSize: Object.freeze([meta.canvasSize[0], meta.canvasSize[1]]),
dpr: meta.dpr,
quality: meta.quality,
seed: meta.seed,
flags: Object.freeze({ ...meta.flags }),
});
}

function detectMetadataDrift(initial, current) {
if (
initial.viewport[0] !== current.viewport[0] ||
initial.viewport[1] !== current.viewport[1] ||
initial.canvasSize[0] !== current.canvasSize[0] ||
initial.canvasSize[1] !== current.canvasSize[1] ||
initial.dpr !== current.dpr
) {
return 'viewport-changed';
}
if (initial.quality !== current.quality || initial.seed !== current.seed) {
return 'config-changed';
}
const initKeys = Object.keys(initial.flags);
const curKeys = Object.keys(current.flags);
if (initKeys.length !== curKeys.length) return 'config-changed';
for (let i = 0; i < initKeys.length; i += 1) {
const k = initKeys[i];
if (initial.flags[k] !== current.flags[k]) return 'config-changed';
}
return null;
}

const COASTAL_ENDURANCE = Object.freeze({
warmupMs: 10000,
durationMs: 300000,
minCadenceSamples: 120,
maxDrawSamples: 65536,
orbitPeriodMs: 18000,
windowMs: 30000,
});
function createCoastalProfilerController({
warmupFrames = PROFILER_WARMUP_FRAMES,
sampleFrames = PROFILER_SAMPLE_FRAMES,
orbitArcRad = PROFILER_ORBIT_ARC_RAD,
endurance = false,
now = () => performance.now(),
readCamera,
writeCamera,
readMetadata,
getGl,
requestFrame,
onUpdate = () => {},
}) {
const timing = endurance ? COASTAL_ENDURANCE : null;
let runStart = null, lastFrame = null, measureStart = null, measuring = false;
let cadenceBins = null, longGaps = 0;
let running = false;
let step = 0;
let savedCamera = null;
let capturedMeta = null;
let gpuPool = null;
let prevTimestamp = null;
let drawStartMs = 0;
let cadenceMs = [];
let cpuSubmitMs = [];
let lastReport = null;

function summarizeEndurance(status) {
if (!timing || !cadenceBins) return null;
const occupied=Array.from({length:timing.durationMs/timing.windowMs},()=>[]);
for(let i=0;i<cadenceMs.length;i++)occupied[cadenceBins[i]].push(cadenceMs[i]);
const windows=occupied.map((values,i)=>Object.freeze({
fromMs:i*timing.windowMs,toMs:(i+1)*timing.windowMs,cadenceMs:summarizeSamples(values),
}));
const first=windows[0].cadenceMs,last=windows.at(-1).cadenceMs;
const change=status==='completed' && first?.count>=12 && last?.count>=12
? Number((last.p95-first.p95).toFixed(3)) : null;
return Object.freeze({
windows:Object.freeze(windows),
lastVsFirstP95ChangeMs:change,
gapsOverOneSecond:longGaps,
interpretation:'Successful render-loop requestAnimationFrame intervals; not direct display, thermal or GPU measurement.',
});
}

function buildReport(status, cancelReason = null) {
const meta = capturedMeta ?? snapshotMetadata(readMetadata());
const gpuExecMs = gpuPool
? gpuPool.getSummary()
: Object.freeze({
available: false,
reason: 'profiler did not run',
specUrl: GPU_TIMER_SPEC_URL,
disjointRejected: 0,
stats: null,
});
return Object.freeze({
status,
cancelReason,
warmupFrames: timing ? null : warmupFrames,
targetFrames: timing ? null : sampleFrames,
validSampleCount: cpuSubmitMs.length,
...(timing ? {
mode: 'endurance',
warmupTargetMs: timing.warmupMs,
warmupElapsedMs: measureStart === null || runStart === null ? null : measureStart - runStart,
durationTargetMs: timing.durationMs,
measuredElapsedMs: measureStart === null || lastFrame === null ? 0 : lastFrame - measureStart,
minimumCadenceSamples: timing.minCadenceSamples,
sustained:summarizeEndurance(status),
} : {}),
viewport: meta.viewport,
canvasSize: meta.canvasSize,
dpr: meta.dpr,
quality: meta.quality,
seed: meta.seed,
flags: meta.flags,
cpuSubmitMetricNote: CPU_SUBMIT_METRIC_NOTE,
cadenceMs: summarizeSamples(cadenceMs),
cpuSubmitMs: summarizeSamples(cpuSubmitMs),
gpuExecMs,
});
}

function finish(status, cancelReason = null, restoreView = true) {
if (!running) return lastReport;
running = false;
if (gpuPool && status === 'completed') gpuPool.poll();
const report = buildReport(status, cancelReason);
if (gpuPool) {
gpuPool.dispose();
gpuPool = null;
}
if (savedCamera) {
writeCamera(savedCamera);
savedCamera = null;
}
capturedMeta = null;
cadenceBins = null;
lastReport = report;
onUpdate(report);
if (restoreView) requestFrame();
return report;
}

function start() {
if (running) return false;
const cam = readCamera();
savedCamera = { yaw: cam.yaw, pitch: cam.pitch, radius: cam.radius };
capturedMeta = snapshotMetadata(readMetadata());
running = true;
step = 0;
runStart = lastFrame = measureStart = null;
measuring = false;
cadenceBins = timing ? new Uint8Array(timing.maxDrawSamples) : null;
longGaps = 0;
prevTimestamp = null;
cadenceMs = [];
cpuSubmitMs = [];
gpuPool = createGpuTimerPool(getGl());
onUpdate(Object.freeze({ status: 'running', warmupFrames: timing ? null : warmupFrames, targetFrames: timing ? null : sampleFrames, validSampleCount: 0, ...(timing?{mode:'endurance'}:{}) }));
requestFrame();
return true;
}

function beforeDraw() {
if (!running) return;
const drift = detectMetadataDrift(capturedMeta, readMetadata());
if (drift) {
finish('cancelled', drift, true);
return;
}
if (timing) {
const elapsed = runStart === null ? 0 : lastFrame - runStart;
measuring = elapsed >= timing.warmupMs;
writeCamera({
yaw: savedCamera.yaw + 2*Math.PI*((elapsed%timing.orbitPeriodMs)/timing.orbitPeriodMs),
pitch: savedCamera.pitch,
radius: savedCamera.radius,
});
if (measuring) { gpuPool?.poll(); gpuPool?.begin(); }
} else if (step >= warmupFrames) {
const t = (step - warmupFrames) / sampleFrames;
writeCamera({
yaw: savedCamera.yaw + t * orbitArcRad,
pitch: savedCamera.pitch,
radius: savedCamera.radius,
});
gpuPool?.poll();
gpuPool?.begin();
} else {
writeCamera(savedCamera);
}
drawStartMs = now();
}

function afterDraw(timestamp, ok) {
if (!running) return;
const cpuMs = Math.max(0, now() - drawStartMs);
if (timing ? measuring : step >= warmupFrames) gpuPool?.end();
if (!ok) {
finish('cancelled', 'draw-failed', false);
return;
}
if (timing) {
if (!Number.isFinite(timestamp) || (lastFrame !== null && timestamp <= lastFrame)) {
finish('cancelled','invalid-frame-clock',true);
return;
}
runStart ??= timestamp;
if (measuring) {
measureStart ??= lastFrame;
const elapsed=timestamp-measureStart;
const bin=Math.max(0,Math.min(timing.durationMs/timing.windowMs-1,Math.ceil(elapsed/timing.windowMs)-1));
cadenceBins[cadenceMs.length]=bin;
const delta=timestamp-lastFrame;
if(delta>1000)longGaps++;
cadenceMs.push(delta);
cpuSubmitMs.push(cpuMs);
}
lastFrame = timestamp;
if (measureStart !== null && lastFrame - measureStart >= timing.durationMs) {
if (cadenceMs.length >= timing.minCadenceSamples) finish('completed',null,true);
else finish('cancelled','insufficient-samples',true);
} else if (cpuSubmitMs.length >= timing.maxDrawSamples) {
finish('cancelled','sample-limit',true);
} else {
requestFrame();
}
return;
}
if (step >= warmupFrames) {
cpuSubmitMs.push(cpuMs);
if (prevTimestamp !== null && typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp >= prevTimestamp) {
cadenceMs.push(timestamp - prevTimestamp);
}
prevTimestamp = timestamp;
}
step += 1;
if (step >= warmupFrames + sampleFrames) {
finish('completed', null, true);
} else {
requestFrame();
}
}

function cancel(reason = 'user-cancelled') {
if (!running) return lastReport;
const restoreView = reason !== 'context-lost' && reason !== 'hidden' && reason !== 'disposed';
return finish('cancelled', reason, restoreView);
}

function dispose() {
if (running) finish('cancelled', 'disposed', false);
else if (gpuPool) {
gpuPool.dispose();
gpuPool = null;
}
}

return {
start,
beforeDraw,
afterDraw,
cancel,
dispose,
isRunning: () => running,
getReport: () => lastReport,
};
}

function formatReportSummary(report) {
if (!report) return '';
if (report.status === 'running') {
if(report.mode==='endurance')return 'Endurance profile: 10-second warm-up, then 5 minutes. Keep PRISM visible.';
return `Profiling ${report.targetFrames} frames (+${report.warmupFrames} warm-up)…`;
}
if (report.status === 'cancelled') {
if(report.mode==='endurance')return `Endurance profile stopped (${report.cancelReason}); no acceptance result.`;
return `Profile cancelled (${report.cancelReason || 'stopped'}, ${report.validSampleCount}/${report.targetFrames} samples). Camera restored.`;
}
const cad = report.cadenceMs ? `${report.cadenceMs.median}ms med (${report.cadenceMs.p95}ms p95)` : 'n/a';
const cpu = report.cpuSubmitMs ? `${report.cpuSubmitMs.median}ms med (${report.cpuSubmitMs.p95}ms p95)` : 'n/a';
const gpu = report.gpuExecMs?.available && report.gpuExecMs.stats
? `${report.gpuExecMs.stats.median}ms med (${report.gpuExecMs.stats.p95}ms p95)`
: `unavailable (${report.gpuExecMs?.reason || 'no extension'})`;
if(report.mode==='endurance')return `Endurance profile · ${Math.round(report.measuredElapsedMs/1000)}s · ${report.validSampleCount}f · cadence ${cad} · late p95 change ${report.sustained?.lastVsFirstP95ChangeMs??'n/a'} ms · CPU ${cpu} · GPU ${gpu}.`;
return `Profile ${report.validSampleCount}f (${report.viewport[0]}x${report.viewport[1]} @${report.dpr}x, LOD ${report.quality}): cadence ${cad} · CPU ${cpu} · GPU ${gpu}.`;
}

const ENDURANCE_RECORDS_LIMIT=4;
const ENDURANCE_STORAGE_MAX_CHARS=64000;
const enduranceStorageKey=scope=>`prism:coastal-endurance:v1:${scope}`;

function readCoastalEnduranceReceipts(storage,scope) {
try {
const bytes=storage.getItem(enduranceStorageKey(scope));
if(!bytes || bytes.length>ENDURANCE_STORAGE_MAX_CHARS)return [];
const list=JSON.parse(bytes);
if(!Array.isArray(list))return [];
return list.filter(row=>row && typeof row.id==='string' &&
row.report?.mode==='endurance' && ['completed','cancelled'].includes(row.report.status))
.slice(-ENDURANCE_RECORDS_LIMIT);
} catch {return [];}
}

function saveCoastalEnduranceReceipt(storage,scope,report,id) {
if(!storage || report?.mode!=='endurance' || !['completed','cancelled'].includes(report.status) ||
typeof id!=='string' || id.length===0 || id.length>100)return false;
try {
const records=readCoastalEnduranceReceipts(storage,scope);
if(records.some(row=>row.id===id))return false;
const next=JSON.stringify([...records,{id,report}].slice(-ENDURANCE_RECORDS_LIMIT));
if(next.length>ENDURANCE_STORAGE_MAX_CHARS)return false;
storage.setItem(enduranceStorageKey(scope),next);
return true;
} catch {return false;}
}

function attachCoastalProfiler({
nav,
readCamera,
writeCamera,
readMetadata,
getGl,
requestFrame,
isLost,
isMotionActive = () => false,
endurance = false,
}) {
const button = document.createElement('button');
button.type = 'button';
button.textContent = endurance ? 'Run endurance check' : 'Profile frames';
button.setAttribute('aria-pressed', 'false');

const output = document.createElement('output');
output.id = 'coastal-profiler-output';
output.className = 'terrain-inspector-output';
output.setAttribute('aria-live', 'polite');
output.hidden = true;
button.setAttribute('aria-controls', output.id);

nav.append(button);
nav.append(output);

let storage=null,diagnosticScope='';
if(endurance) {
try {
storage=globalThis.localStorage;
diagnosticScope=new URL('./',location.href).pathname;
const previous=readCoastalEnduranceReceipts(storage,diagnosticScope).at(-1);
if(previous) {
output.hidden=false;
output.textContent='Last local result: '+formatReportSummary(previous.report);
output.dataset.report=JSON.stringify(previous.report);
output.dataset.receiptId=previous.id;
}
} catch {storage=null;}
}

const reducedQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {}, removeEventListener() {} };

const controller = createCoastalProfilerController({
readCamera,
writeCamera,
readMetadata,
getGl,
requestFrame,
endurance,
onUpdate(report) {
const running = report.status === 'running';
button.textContent = running ? 'Cancel profile' : (endurance ? 'Run endurance check' : 'Profile frames');
button.setAttribute('aria-pressed', String(running));
output.hidden = false;
output.textContent = formatReportSummary(report);
if (!running) {
output.dataset.report = JSON.stringify(report);
if(endurance) {
const id=globalThis.crypto?.randomUUID?.();
const saved=saveCoastalEnduranceReceipt(storage,diagnosticScope,report,id);
if(saved) {
output.dataset.receiptId=id;
output.textContent+=' Saved on this device.';
} else {
output.textContent+=' Local save unavailable.';
}
}
} else {
delete output.dataset.report;
delete output.dataset.receiptId;
}
syncEligibility();
},
});

function syncEligibility() {
const reduced = Boolean(reducedQuery.matches);
const hidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
const lost = Boolean(isLost());
const motionActive = Boolean(isMotionActive());
if (controller.isRunning()) {
if (reduced) controller.cancel('reduced-motion');
else if (hidden) controller.cancel('hidden');
else if (lost) controller.cancel('context-lost');
else if (motionActive) controller.cancel('motion-active');
}
const blocked = reduced || hidden || lost || motionActive;
button.disabled = !controller.isRunning() && blocked;
button.title = reduced
? 'Profiling is disabled because reduced motion is enabled.'
: (motionActive
? 'Pause Wind/Waves before profiling.'
: (lost ? 'Graphics are recovering.' : ''));
}

button.addEventListener('click', () => {
if (controller.isRunning()) {
controller.cancel('user-cancelled');
return;
}
syncEligibility();
if (button.disabled) return;
controller.start();
});

const onReducedChange = () => syncEligibility();
const onVisibilityChange = () => syncEligibility();
reducedQuery.addEventListener?.('change', onReducedChange);
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
syncEligibility();

return {
beforeDraw: controller.beforeDraw,
afterDraw: controller.afterDraw,
cancel: controller.cancel,
isRunning: controller.isRunning,
getReport: controller.getReport,
syncEligibility,
dispose() {
reducedQuery.removeEventListener?.('change', onReducedChange);
if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
controller.dispose();
},
};
}
return {PROFILER_WARMUP_FRAMES,PROFILER_SAMPLE_FRAMES,PROFILER_MAX_INFLIGHT_GPU_QUERIES,PROFILER_ORBIT_ARC_RAD,GPU_TIMER_BASE_SPEC_URL,GPU_TIMER_SPEC_URL,CPU_SUBMIT_METRIC_NOTE,COASTAL_PROFILER_MODEL,summarizeSamples,createGpuTimerPool,COASTAL_ENDURANCE,createCoastalProfilerController,readCoastalEnduranceReceipts,saveCoastalEnduranceReceipt,attachCoastalProfiler};
};
m[24]=()=>{
const DRAW = ['drawArrays','drawElements','drawElementsInstanced'];
const BUFFER = ['bindBuffer','bindVertexArray','deleteVertexArray','deleteBuffer','bufferData','bufferSubData'];
const ELEM = 0x8893, TRIS = 4, STRIP = 5, FAN = 6;
const integer = n => Number.isSafeInteger(n) && n >= 0;
const object = x => x !== null && (typeof x === 'object' || typeof x === 'function');
const plus = (a,b) => Math.min(Number.MAX_SAFE_INTEGER, a+b);
const fresh = () => ({drawCalls:0,arrayCalls:0,indexedCalls:0,instancedCalls:0,arrayVerticesSubmitted:0,
indicesSubmitted:0,trianglePrimitivesSubmitted:0,instanceSubmissions:0,instancedInstanceSubmissions:0,
unclassifiedCalls:0});
function payloadBytes(src, offset=0, length=0) {
if (ArrayBuffer.isView(src)) {
const unit=src.BYTES_PER_ELEMENT ?? 1, n=src.byteLength/unit;
if (!integer(offset)||!integer(length)||offset>n || (length && offset+length>n)) return null;
return (length||n-offset)*unit;
}
if (src instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && src instanceof SharedArrayBuffer))
return offset===0&&length===0?src.byteLength:null;
return null;
}
function install(gl, names, observe) {
const undo=[];
try {
for (const key of names) {
const original=gl[key], own=Object.getOwnPropertyDescriptor(gl,key);
if (typeof original!=='function' || (own && (!('value' in own) || (!own.writable&&!own.configurable)))) throw Error('unavailable');
const wrapped=function(...args){
const result=Reflect.apply(original,this,args);
if(this===gl)try{observe(key,args);}catch{}
return result;
};
if(own)Object.defineProperty(gl,key,{...own,value:wrapped});
else Object.defineProperty(gl,key,{value:wrapped,writable:true,configurable:true});
undo.push(()=>{
if(Object.getOwnPropertyDescriptor(gl,key)?.value!==wrapped)return;
if(own)Object.defineProperty(gl,key,own);
else delete gl[key];
});
}
return () => {for(const restore of undo.reverse())restore();};
} catch {
for(const restore of undo.reverse())restore();
return null;
}
}
function createCoastalWorkloadProbe(gl, {maxBuffers=256,maxVertexArrays=256,maxTargets=16}={}) {
for(const n of [maxBuffers,maxVertexArrays,maxTargets])
if(!integer(n)||n<1||n>4096)throw new RangeError('Invalid workload tracking limit');
const sizes=new Map(), targets=new Map(), elementByVao=new Map();
let vaoKnown=false, vao=null, frame=fresh(), status='new', losses=0, restores=0;
let observedLive=0, peak=0, allocation=0, upload=0, untracked=0, capacity=false;
let restoreDraw,restoreBuffer;
const count=(k,n)=>{frame[k]=plus(frame[k],n);};
function draw(key,a){
count('drawCalls',1);
const indexed=key!=='drawArrays', instanced=key==='drawElementsInstanced';
count(indexed?'indexedCalls':'arrayCalls',1);
if(instanced)count('instancedCalls',1);
const [mode]=a, n=a[indexed?1:2], instances=instanced?a[4]:1;
if(!integer(n)||!integer(instances)){count('unclassifiedCalls',1);return;}
const submitted=n*instances;
count(indexed?'indicesSubmitted':'arrayVerticesSubmitted',submitted);
count('instanceSubmissions',instances);
if(instanced)count('instancedInstanceSubmissions',instances);
if(mode===TRIS)count('trianglePrimitivesSubmitted',Math.floor(n/3)*instances);
else if(mode===STRIP||mode===FAN)count('trianglePrimitivesSubmitted',Math.max(0,n-2)*instances);
else count('unclassifiedCalls',1);
}
function buffers(key,a) {
const [target,src]=a;
if(key==='bindVertexArray'){vaoKnown=target===null||object(target);vao=target;return;}
if(key==='deleteVertexArray'){
elementByVao.delete(target);
if(vaoKnown&&target===vao){vao=null;vaoKnown=true;}
return;
}
if(key==='bindBuffer'){
if(!integer(target)||!(src===null||object(src)))return;
const map=target===ELEM?elementByVao:targets, id=target===ELEM?vao:target;
if(target===ELEM&&!vaoKnown)return;
if(src===null){map.delete(id);return;}
if(!map.has(id)&&map.size >= (target===ELEM?maxVertexArrays:maxTargets)){capacity=true;return;}
map.set(id,src);
return;
}
if(key==='deleteBuffer'){
if(sizes.has(target)){observedLive-=sizes.get(target);sizes.delete(target);}
for(const m of [targets,elementByVao])for(const [k,v] of m)if(v===target)m.delete(k);
return;
}
if(!integer(target)){untracked=plus(untracked,1);return;}
const data=key==='bufferData'?src:a[2];
const n=typeof data==='number'&&key==='bufferData'?(integer(data)?data:null):
payloadBytes(data,a[3],a[4]);
if(n===null){untracked=plus(untracked,1);return;}
if(key==='bufferSubData'){upload=plus(upload,n);return;}
allocation=plus(allocation,n);
if(typeof data!=='number')upload=plus(upload,n);
const id=target===ELEM?(vaoKnown?elementByVao.get(vao):undefined):targets.get(target);
if(!id||(!sizes.has(id)&&sizes.size>=maxBuffers)){
if(id)capacity=true;
untracked=plus(untracked,1);return;
}
const base=observedLive-(sizes.get(id)??0);
if(!Number.isSafeInteger(base+n)){capacity=true;untracked=plus(untracked,1);return;}
observedLive=base+n;sizes.set(id,n);peak=Math.max(peak,observedLive);
}
function arm(){
restoreDraw=install(gl,DRAW,draw);
restoreBuffer=install(gl,BUFFER,buffers);
status='active';
}
function disarm(){restoreDraw?.();restoreBuffer?.();restoreDraw=restoreBuffer=null;}
function bufferSnapshot(){
return {available:!!restoreBuffer,observedRequestedLiveBytes:observedLive,peakObservedRequestedLiveBytes:peak,
cumulativeAllocationRequestBytes:allocation,cumulativeUploadRequestBytes:upload,
untrackedRequests:untracked,reachedTrackingLimit:capacity,trackedBuffers:sizes.size};
}
function snapshot(){return {status,drawAvailable:!!restoreDraw,contextLosses:losses,contextRestores:restores,draw:{...frame},buffers:bufferSnapshot()};}
function clearEpoch(){sizes.clear();targets.clear();elementByVao.clear();vaoKnown=false;vao=null;observedLive=0;frame=fresh();}
return {
start(){if(status!=='new')return false;arm();return true;},
beginFrame(){if(status==='active')frame=fresh();},
snapshot,
markContextLost(){if(status!=='active')return false;disarm();clearEpoch();losses++;status='lost';return true;},
resumeAfterRestore(){if(status!=='lost')return false;restores++;arm();return true;},
stop(){const final=snapshot();disarm();clearEpoch();status='stopped';return final;},
};
}
return {createCoastalWorkloadProbe};
};
m[25]=()=>{

const {heightAt}=load(61);

const CONTACT_MASK_SIZE = 256;
const CONTACT_SOFT_EDGE = 0.016;
const CONTACT_STRENGTH = 0.52;
const CONTACT_MIN_LAND_ELEVATION = 0.015;

const CONTACT_SHADE_MODEL = Object.freeze({
kind: 'static-r8-rotated-footprint-contact-mask',
researchReference: 'Godot docs blob-shadow mobile depth-cue concept only; original static R8 mask, no copied code or cast shadows',
maskSize: CONTACT_MASK_SIZE,
format: 'R8',
byteLength: CONTACT_MASK_SIZE * CONTACT_MASK_SIZE,
softEdgeWorldUnits: CONTACT_SOFT_EDGE,
defaultStrength: CONTACT_STRENGTH,
minLandElevation: CONTACT_MIN_LAND_ELEVATION,
extraDraws: 0,
perFrameUploads: 0,
internalPlaybackLoop: false,
});

const CONTACT_UNIFORM_NAMES = Object.freeze([
'uContactMask',
'uContactStrength',
]);

const CONTACT_GLSL = `
uniform sampler2D uContactMask;
uniform float uContactStrength;

float sampleContactShade(vec2 worldXZ, float elevation) {
  if (uContactStrength <= 0.0) return 1.0;
  vec2 uv = worldXZ * 0.5 + 0.5;
  float inBounds = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float landOnly = smoothstep(0.014, 0.042, elevation) * step(elevation, 1.5);
  float mask = texture(uContactMask, clamp(uv, 0.0, 1.0)).r * inBounds * landOnly;
  return 1.0 - mask * uContactStrength;
}
`;

function createContactShadeMask(seed, props = [], options = {}) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Array.isArray(props)) {
throw new TypeError('props must be an array of settlement descriptors');
}
const size = options.size ?? CONTACT_MASK_SIZE;
if (!Number.isInteger(size) || size < 16 || size > CONTACT_MASK_SIZE) {
throw new RangeError(`size must be an integer in [16, ${CONTACT_MASK_SIZE}]`);
}
const softEdge = options.softEdge ?? CONTACT_SOFT_EDGE;
if (typeof softEdge !== 'number' || !Number.isFinite(softEdge) || softEdge <= 0 || softEdge > 0.08) {
throw new RangeError('softEdge must be a finite number in (0, 0.08]');
}

const data = new Uint8Array(size * size);
let nonZeroTexels = 0;

for (let i = 0; i < props.length; i += 1) {
const p = props[i];
const hx = p.width * 0.5;
const hz = p.depth * 0.5;
const c = Math.cos(p.rotationY);
const s = Math.sin(p.rotationY);
const bound = Math.hypot(hx, hz) + softEdge;
const heightScale = 0.86 + 0.14 * Math.min(1, (p.height ?? 0.02) / 0.042);

const minTx = Math.max(0, Math.floor(((p.x - bound) * 0.5 + 0.5) * size));
const maxTx = Math.min(size - 1, Math.ceil(((p.x + bound) * 0.5 + 0.5) * size));
const minTz = Math.max(0, Math.floor(((p.z - bound) * 0.5 + 0.5) * size));
const maxTz = Math.min(size - 1, Math.ceil(((p.z + bound) * 0.5 + 0.5) * size));

for (let tz = minTz; tz <= maxTz; tz += 1) {
const wz = ((tz + 0.5) / size) * 2 - 1;
const dz = wz - p.z;
const rowOffset = tz * size;
for (let tx = minTx; tx <= maxTx; tx += 1) {
const wx = ((tx + 0.5) / size) * 2 - 1;
const dx = wx - p.x;
const lx = dx * c - dz * s;
const lz = dx * s + dz * c;
const qx = Math.abs(lx) - hx;
const qz = Math.abs(lz) - hz;
const dist = qx > 0 && qz > 0 ? Math.hypot(qx, qz) : Math.max(qx, qz);
if (dist >= softEdge) continue;

if (heightAt(seed, wx, wz) <= CONTACT_MIN_LAND_ELEVATION) continue;

const t = dist <= 0 ? 1 : 1 - dist / softEdge;
const smooth = t * t * (3 - 2 * t);
const value = Math.min(255, Math.round(smooth * heightScale * 255));
const idx = rowOffset + tx;
if (value > data[idx]) {
if (data[idx] === 0 && value > 0) nonZeroTexels += 1;
data[idx] = value;
}
}
}
}

return Object.freeze({
seed,
size,
format: 'R8',
byteLength: data.byteLength,
propCount: props.length,
nonZeroTexels,
data,
});
}

function uploadContactShadeTexture(gl, mask) {
const tex = gl.createTexture();
if (!tex) throw new Error('WebGL could not allocate contact shade texture.');
const prevAlign = gl.getParameter(gl.UNPACK_ALIGNMENT);
gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, mask.size, mask.size, 0, gl.RED, gl.UNSIGNED_BYTE, mask.data);
gl.pixelStorei(gl.UNPACK_ALIGNMENT, prevAlign);
gl.bindTexture(gl.TEXTURE_2D, null);
return tex;
}
return {CONTACT_MASK_SIZE,CONTACT_SOFT_EDGE,CONTACT_STRENGTH,CONTACT_MIN_LAND_ELEVATION,CONTACT_SHADE_MODEL,CONTACT_UNIFORM_NAMES,CONTACT_GLSL,createContactShadeMask,uploadContactShadeTexture};
};
m[26]=()=>{

function unit3(x, y, z) {
const len = Math.hypot(x, y, z);
return Object.freeze([x / len, y / len, z / len]);
}

const DAYLIGHT_MODEL = Object.freeze({
kind: 'scene-owned-directional-daylight-reference',
researchReference: 'Godot Environment & Post-Processing principle (one scene directional light with distinct ambient fill; original authored values, no copied shaders)',
presets: Object.freeze(['day', 'dusk']),
liveClock: false,
moon: false,
shadows: false,
weather: false,
extraDrawsWhenSkyActive: 0,
extraTextures: 0,
extraBuffers: 0,
internalPlaybackLoop: false,
physicalDeviceVerified: false,
});

const DAYLIGHT_PRESETS = Object.freeze({
day: Object.freeze({
id: 'day',
label: 'Day',
active: false,
sunDirection: unit3(-0.55, 1.0, 0.35),
sunColor: Object.freeze([1.0, 0.98, 0.94]),
ambientColor: Object.freeze([0.57, 0.57, 0.57]),
fogColor: Object.freeze([0.51, 0.64, 0.69]),
clearColor: Object.freeze([0.37, 0.54, 0.62]),
sky: null,
}),
dusk: Object.freeze({
id: 'dusk',
label: 'Dusk',
active: true,
sunDirection: unit3(0.84, 0.25, -0.48),
sunColor: Object.freeze([1.08, 0.56, 0.28]),
ambientColor: Object.freeze([0.24, 0.27, 0.42]),
fogColor: Object.freeze([0.48, 0.36, 0.44]),
clearColor: Object.freeze([0.26, 0.24, 0.38]),
sky: Object.freeze({
zenithColor: Object.freeze([0.11, 0.14, 0.30]),
horizonColor: Object.freeze([0.76, 0.43, 0.34]),
cloudLitColor: Object.freeze([0.98, 0.64, 0.42]),
cloudShadowColor: Object.freeze([0.24, 0.22, 0.35]),
sunGlowColor: Object.freeze([1.0, 0.58, 0.26]),
sunGlowBoost: 0.48,
}),
}),
});

function getDaylightPreset(preset = null) {
if (preset === null || preset === undefined || preset === false || preset === 'day' || preset === 'off') {
return DAYLIGHT_PRESETS.day;
}
if (typeof preset === 'string') {
if (Object.prototype.hasOwnProperty.call(DAYLIGHT_PRESETS, preset)) {
return DAYLIGHT_PRESETS[preset];
}
throw new RangeError(`Unknown daylight preset: ${preset}`);
}
if (typeof preset === 'object' && typeof preset.id === 'string' && Object.prototype.hasOwnProperty.call(DAYLIGHT_PRESETS, preset.id)) {
return DAYLIGHT_PRESETS[preset.id];
}
throw new RangeError('Daylight preset must be null, "day", or "dusk".');
}

const DAYLIGHT_UNIFORM_NAMES = Object.freeze([
'uDaylightActive',
'uDaylightSunDir',
'uDaylightSunColor',
'uDaylightAmbient',
'uDaylightFogColor',
]);

function applyDaylightUniforms(gl, uniforms, preset) {
const p = getDaylightPreset(preset);
gl.uniform1i(uniforms.uDaylightActive, p.active ? 1 : 0);
gl.uniform3fv(uniforms.uDaylightSunDir, p.sunDirection);
gl.uniform3fv(uniforms.uDaylightSunColor, p.sunColor);
gl.uniform3fv(uniforms.uDaylightAmbient, p.ambientColor);
gl.uniform3fv(uniforms.uDaylightFogColor, p.fogColor);
}
return {DAYLIGHT_MODEL,DAYLIGHT_PRESETS,getDaylightPreset,DAYLIGHT_UNIFORM_NAMES,applyDaylightUniforms};
};
m[27]=()=>{

const {roofDetails}=load(12);

const MAX_GPU_PARTICLES = 64;
const PARTICLE_STRIDE = 12; // 3 x vec4: originPhase, motion, style
const PARTICLE_BYTES_PER_INSTANCE = PARTICLE_STRIDE * Float32Array.BYTES_PER_ELEMENT;

const GPU_PARTICLE_EMITTER_MODEL = Object.freeze({
kind: 'bounded-stateless-gpu-particle-emitter',
maxParticles: MAX_GPU_PARTICLES,
drawsPerFrameWhenActive: 1,
drawsPerFrameWhenInactive: 0,
texturesRequired: 0,
perFrameBufferRewrites: 0,
perFrameStateQueries: 0,
blending: 'premultiplied-alpha (ONE, ONE_MINUS_SRC_ALPHA)',
requiredIncomingGlState: Object.freeze({
depthTest: 'enabled (LESS)',
depthMask: true,
blend: false,
depthBuffer: 'populated by preceding opaque scene pass',
}),
postDrawResetGlState: Object.freeze({
blend: false,
depthMask: true,
vertexArrayBinding: null,
depthTest: 'remains enabled (LESS)',
arbitraryStateRestore: false,
}),
primaryReference: 'Latta (2004) stateless GPU particle lifecycle & Real-Time Rendering 4e Ch. 13.6 camera-facing billboards (principle only; no copied code, no transform feedback or sorting claim)',
});

const UINT32_MAX = 0xffffffff;
function validateParticleRecords(records, count) {
if (!(records instanceof Float32Array) || records.length !== count * PARTICLE_STRIDE) {
throw new RangeError('Invalid Float32 particle packet length.');
}
for (let i = 0; i < records.length; i += PARTICLE_STRIDE) {
for (let j = 0; j < PARTICLE_STRIDE; j++) {
if (!Number.isFinite(records[i + j])) throw new RangeError('Non-finite Float32 particle record.');
}
if (records[i+3] < 0 || records[i+3] > 1 || records[i+5] <= 0 ||
records[i+7] < 0 || records[i+8] <= 0 || records[i+9] <= 0 ||
records[i+10] <= 0 || records[i+10] > 1 || records[i+11] < 0 || records[i+11] > 1) {
throw new RangeError('Out-of-range Float32 particle record.');
}
}
}


function hashUnit(seed, a, b) {
let n = (seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)) >>> 0;
n = Math.imul(n ^ (n >>> 16), 0x7feb352d) >>> 0;
n = Math.imul(n ^ (n >>> 15), 0x846ca68b) >>> 0;
return ((n ^ (n >>> 16)) >>> 0) / UINT32_MAX;
}

function normalizeParticlePhase(phase) {
if (!Number.isFinite(phase)) {
throw new RangeError('Particle phase must be a finite number.');
}
const wrapped = phase % 1;
return wrapped < 0 ? wrapped + 1 : wrapped;
}

function createBillboardQuadGeometry() {
return {
vertices: new Float32Array([
-1, -1,
1, -1,
1,  1,
-1,  1,
]),
indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
};
}

function createParticleEmitterPacket(emitters, { maxParticles = MAX_GPU_PARTICLES } = {}) {
if (!Array.isArray(emitters)) {
throw new TypeError('emitters must be an array.');
}
if (!Number.isInteger(maxParticles) || maxParticles < 1 || maxParticles > MAX_GPU_PARTICLES) {
throw new RangeError(`maxParticles must be an integer in [1, ${MAX_GPU_PARTICLES}].`);
}

const normalized = [];
let requestedTotal = 0;

for (let i = 0; i < emitters.length; i++) {
const e = emitters[i];
if (!e || typeof e !== 'object' || !Array.isArray(e.origin) || e.origin.length !== 3 ||
!e.origin.every(Number.isFinite)) {
throw new RangeError(`Emitter ${i} has an invalid origin.`);
}
const drift = e.drift ?? [0, 0];
if (!Array.isArray(drift) || drift.length !== 2 || !drift.every(Number.isFinite)) {
throw new RangeError(`Emitter ${i} has an invalid drift.`);
}
const rise = e.rise;
const swirl = e.swirl ?? 0;
const scaleStart = e.scaleStart;
const scaleEnd = e.scaleEnd;
const opacity = e.opacity ?? 0.45;
const warmth = e.warmth ?? 0.5;
const seed = e.seed ?? i;
const count = e.particles ?? 8;

if (!Number.isFinite(rise) || rise <= 0 ||
!Number.isFinite(swirl) || swirl < 0 ||
!Number.isFinite(scaleStart) || scaleStart <= 0 ||
!Number.isFinite(scaleEnd) || scaleEnd <= 0 ||
!Number.isFinite(opacity) || opacity <= 0 || opacity > 1 ||
!Number.isFinite(warmth) || warmth < 0 || warmth > 1 ||
!Number.isInteger(seed) ||
!Number.isInteger(count) || count < 1) {
throw new RangeError(`Emitter ${i} has out-of-range parameters.`);
}

const remaining = maxParticles - requestedTotal;
if (remaining <= 0) break;
const allocated = Math.min(count, remaining);
requestedTotal += allocated;
normalized.push({
origin: [e.origin[0], e.origin[1], e.origin[2]],
drift: [drift[0], drift[1]],
rise,
swirl,
scaleStart,
scaleEnd,
opacity,
warmth,
seed,
particles: allocated,
meta: e.meta ?? null,
});
}

const records = new Float32Array(requestedTotal * PARTICLE_STRIDE);
let cursor = 0;
for (let ei = 0; ei < normalized.length; ei++) {
const e = normalized[ei];
const baseOffset = hashUnit(e.seed, ei, 17);
for (let pi = 0; pi < e.particles; pi++) {
const jitter = (hashUnit(e.seed, ei, 100 + pi) - 0.5) * (0.28 / e.particles);
const phaseOffset = normalizeParticlePhase(baseOffset + pi / e.particles + jitter);
const riseVar = e.rise * (0.92 + 0.16 * hashUnit(e.seed, ei, 200 + pi));
const driftScale = 0.88 + 0.24 * hashUnit(e.seed, ei, 300 + pi);
const swirlVar = e.swirl * (0.75 + 0.5 * hashUnit(e.seed, ei, 400 + pi));
const scaleStartVar = e.scaleStart * (0.9 + 0.2 * hashUnit(e.seed, ei, 500 + pi));
const scaleEndVar = e.scaleEnd * (0.9 + 0.2 * hashUnit(e.seed, ei, 600 + pi));
const opacityVar = Math.min(1, e.opacity * (0.9 + 0.2 * hashUnit(e.seed, ei, 700 + pi)));
const warmthVar = Math.min(1, Math.max(0, e.warmth + (hashUnit(e.seed, ei, 800 + pi) - 0.5) * 0.16));

records.set([
e.origin[0], e.origin[1], e.origin[2], phaseOffset,
e.drift[0] * driftScale, riseVar, e.drift[1] * driftScale, swirlVar,
scaleStartVar, scaleEndVar, opacityVar, warmthVar,
], cursor * PARTICLE_STRIDE);
cursor += 1;
}
}

validateParticleRecords(records, requestedTotal);
const quad = createBillboardQuadGeometry();
const staticUploadBytes = quad.vertices.byteLength + quad.indices.byteLength + records.byteLength;

return Object.freeze({
records,
particleCount: requestedTotal,
emitterCount: normalized.length,
emitters: Object.freeze(normalized.map(e => Object.freeze({
origin: Object.freeze([...e.origin]),
drift: Object.freeze([...e.drift]),
rise: e.rise,
particles: e.particles,
meta: e.meta,
}))),
strideFloats: PARTICLE_STRIDE,
strideBytes: PARTICLE_BYTES_PER_INSTANCE,
triangleCount: requestedTotal * 2,
staticUploadBytes,
});
}

function createChimneySmokePacket(
seed,
props,
{ maxEmitters = 8, particlesPerEmitter = 8, maxParticles = MAX_GPU_PARTICLES } = {},
) {
if (!Number.isInteger(maxEmitters) || maxEmitters < 1 || maxEmitters > MAX_GPU_PARTICLES) {
throw new RangeError('maxEmitters must be a positive integer <= 64.');
}
if (!Number.isInteger(particlesPerEmitter) || particlesPerEmitter < 1 || particlesPerEmitter > MAX_GPU_PARTICLES) {
throw new RangeError('particlesPerEmitter must be a positive integer <= 64.');
}

const details = roofDetails(seed, props);
const chimneys = details
.filter(item => item.type === 'chimney')
.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || a.sourceIndex - b.sourceIndex);

const selected = chimneys.slice(0, maxEmitters);
const emitters = selected.map((chimney, index) => {
const capRadius = 0.5 * Math.min(chimney.width, chimney.depth);
const capClearance = Math.max(0.0005, capRadius * 0.5);
const topY = chimney.y + chimney.height;
const u = hashUnit(seed, chimney.sourceIndex, 7);
const scaleStart = Math.max(0.0055, capRadius * 3.6);
const scaleEnd = scaleStart * (3.1 + 0.5 * u);
const rise = 0.088 + 0.024 * u;
const driftMag = 0.048 + 0.014 * hashUnit(seed, chimney.sourceIndex, 13);

return {
origin: [chimney.x, topY + capClearance, chimney.z],
drift: [driftMag * 0.8660254, driftMag * 0.5],
rise,
swirl: 0.0055,
scaleStart,
scaleEnd,
opacity: 0.44 + 0.08 * hashUnit(seed, chimney.sourceIndex, 23),
warmth: 0.55 + 0.35 * hashUnit(seed, chimney.sourceIndex, 31),
seed: (seed ^ Math.imul(chimney.sourceIndex + 1, 2654435761)) >>> 0,
particles: particlesPerEmitter,
meta: Object.freeze({
sourceIndex: chimney.sourceIndex,
type: chimney.type,
template: chimney.template,
chimneyTop: Object.freeze([chimney.x, topY, chimney.z]),
chimneyWidth: chimney.width,
chimneyDepth: chimney.depth,
chimneyHeight: chimney.height,
rotationY: chimney.rotationY,
emitterRank: index,
}),
};
});

return createParticleEmitterPacket(emitters, { maxParticles });
}

const particleVertexShader = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aOriginPhase;
layout(location=2) in vec4 aMotion;
layout(location=3) in vec4 aStyle;
uniform vec3 uEye;
uniform float uAspect;
uniform float uPhase;
out vec2 vUv;
out float vAge;
out float vOpacity;
out float vWarmth;
out float vSeed;
out float vDepth;
void main() {
  float age = fract(uPhase + aOriginPhase.w);
  float rise = aMotion.y * (0.14 * age + 0.86 * pow(max(age, 1e-4), 0.88));
  float driftCurve = age * (0.35 + 0.65 * age);
  float curlAngle = 6.28318530718 * (age * 1.25 + aOriginPhase.w * 2.0);
  vec2 windDrift = vec2(aMotion.x, aMotion.z) * driftCurve;
  vec2 swirl = vec2(cos(curlAngle), sin(curlAngle)) * (aMotion.w * age);
  vec3 center = aOriginPhase.xyz + vec3(windDrift.x + swirl.x, rise, windDrift.y + swirl.y);

  vec3 forward = normalize(vec3(0., .12, 0.) - uEye);
  vec3 right = normalize(cross(forward, vec3(0., 1., 0.)));
  vec3 up = cross(right, forward);

  float radius = mix(aStyle.x, aStyle.y, smoothstep(0.0, 1.0, age));
  vec3 world = center + right * (aCorner.x * radius) + up * (aCorner.y * radius * 1.08);

  vec3 delta = world - uEye;
  float depth = dot(delta, forward);
  float portraitFit = min(1.0, uAspect);
  gl_Position = vec4(
    dot(delta, right) * 1.9 * portraitFit / uAspect,
    dot(delta, up) * 1.9 * portraitFit,
    1.02531646 * depth - 0.20253165,
    depth
  );

  vUv = aCorner;
  vAge = age;
  vOpacity = aStyle.z;
  vWarmth = aStyle.w;
  vSeed = aOriginPhase.w;
  vDepth = depth;
}`;

const particleFragmentShader = `#version 300 es
precision highp float;
uniform float uIntensity;
in vec2 vUv;
in float vAge;
in float vOpacity;
in float vWarmth;
in float vSeed;
in float vDepth;
out vec4 fragColor;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 >= 1.0) discard;
  float r = sqrt(r2);
  float angle = atan(vUv.y, vUv.x);
  float lobe = 0.86 + 0.14 * sin(angle * 3.0 + vSeed * 6.2831853 + vAge * 2.4)
                    + 0.08 * cos(angle * 5.0 - vSeed * 4.1);
  float radial = clamp(1.0 - r / lobe, 0.0, 1.0);
  float puff = radial * radial * (3.0 - 2.0 * radial);

  float fadeIn = smoothstep(0.0, 0.14, vAge);
  float fadeOut = 1.0 - smoothstep(0.58, 1.0, vAge);
  float alpha = puff * fadeIn * fadeOut * vOpacity * uIntensity;
  if (alpha <= 0.002) discard;

  vec3 warmBase = mix(vec3(0.93, 0.86, 0.78), vec3(0.97, 0.89, 0.77), vWarmth);
  vec3 coolUpper = vec3(0.84, 0.83, 0.81);
  vec3 smokeRgb = mix(warmBase, coolUpper, smoothstep(0.08, 0.85, vAge));
  float fog = clamp((vDepth - 1.2) * 0.12, 0.0, 0.42);
  smokeRgb = mix(smokeRgb, vec3(0.51, 0.64, 0.69), fog);

  fragColor = vec4(smokeRgb * alpha, alpha);
}`;

function linkParticleProgram(gl) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate the particle program.');
try {
for (const [type, source] of [
[gl.VERTEX_SHADER, particleVertexShader],
[gl.FRAGMENT_SHADER, particleFragmentShader],
]) {
const shader = gl.createShader(type);
if (!shader) throw new Error('WebGL could not allocate a particle shader.');
try {
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
throw new Error(gl.getShaderInfoLog(shader) || 'Particle shader compilation failed.');
}
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
throw new Error(gl.getProgramInfoLog(program) || 'Particle program link failed.');
}
return program;
} catch (error) {
gl.deleteProgram(program);
throw error;
}
}

function createGpuParticlePass(gl, packet) {
if (!gl) throw new Error('A WebGL 2 context is required for the particle pass.');
if (!packet || !Number.isInteger(packet.particleCount) ||
packet.particleCount < 0 || packet.particleCount > MAX_GPU_PARTICLES) {
throw new RangeError('Invalid GPU particle packet.');
}
validateParticleRecords(packet.records, packet.particleCount);

const quad = createBillboardQuadGeometry();
let program = null;
let vao = null;
let quadVb = null;
let quadIb = null;
let instVb = null;
let disposed = false;

function disposeResources() {
if (gl.isContextLost()) return;
if (vao) gl.deleteVertexArray(vao);
if (quadVb) gl.deleteBuffer(quadVb);
if (quadIb) gl.deleteBuffer(quadIb);
if (instVb) gl.deleteBuffer(instVb);
if (program) gl.deleteProgram(program);
vao = quadVb = quadIb = instVb = program = null;
}

try {
program = linkParticleProgram(gl);
vao = gl.createVertexArray();
quadVb = gl.createBuffer();
quadIb = gl.createBuffer();
instVb = gl.createBuffer();
if (!vao || !quadVb || !quadIb || !instVb) {
throw new Error('WebGL could not allocate particle buffers.');
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, quadVb);
gl.bufferData(gl.ARRAY_BUFFER, quad.vertices, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quadIb);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, quad.indices, gl.STATIC_DRAW);

gl.bindBuffer(gl.ARRAY_BUFFER, instVb);
gl.bufferData(gl.ARRAY_BUFFER, packet.records, gl.STATIC_DRAW);
for (const [location, offsetFloats] of [[1, 0], [2, 4], [3, 8]]) {
gl.enableVertexAttribArray(location);
gl.vertexAttribPointer(location, 4, gl.FLOAT, false, PARTICLE_BYTES_PER_INSTANCE, offsetFloats * 4);
gl.vertexAttribDivisor(location, 1);
}

gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
const err = gl.getError();
if (err !== gl.NO_ERROR) throw new Error(`Particle buffer upload failed (GL ${err}).`);
} catch (error) {
disposeResources();
throw error;
}

const eyeLoc = gl.getUniformLocation(program, 'uEye');
const aspectLoc = gl.getUniformLocation(program, 'uAspect');
const phaseLoc = gl.getUniformLocation(program, 'uPhase');
const intensityLoc = gl.getUniformLocation(program, 'uIntensity');
const particleCount = packet.particleCount;
const triangleCount = particleCount * 2;
const staticUploadBytes = quad.vertices.byteLength + quad.indices.byteLength + packet.records.byteLength;

return {
get particleCount() { return particleCount; },
get triangleCount() { return triangleCount; },
get staticUploadBytes() { return staticUploadBytes; },
draw(eye, aspect, phase = 0, intensity = 1) {
if (disposed || gl.isContextLost()) return false;
if (!Number.isFinite(aspect) || aspect <= 0) {
throw new RangeError('Particle pass aspect must be a positive finite number.');
}
if (!Number.isFinite(intensity) || intensity < 0 || intensity > 1) {
throw new RangeError('Particle pass intensity must be in [0, 1].');
}
const wrappedPhase = normalizeParticlePhase(phase);
if (particleCount === 0 || intensity <= 0) return true;

try {
gl.useProgram(program);
gl.bindVertexArray(vao);
gl.uniform3fv(eyeLoc, eye);
gl.uniform1f(aspectLoc, aspect);
gl.uniform1f(phaseLoc, wrappedPhase);
gl.uniform1f(intensityLoc, intensity);

gl.enable(gl.DEPTH_TEST);
gl.depthMask(false);
gl.enable(gl.BLEND);
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, particleCount);
} finally {
gl.disable(gl.BLEND);
gl.depthMask(true);
gl.bindVertexArray(null);
}
return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
},
dispose() {
if (disposed) return;
disposed = true;
disposeResources();
},
};
}
return {MAX_GPU_PARTICLES,PARTICLE_STRIDE,PARTICLE_BYTES_PER_INSTANCE,GPU_PARTICLE_EMITTER_MODEL,normalizeParticlePhase,createBillboardQuadGeometry,createParticleEmitterPacket,createChimneySmokePacket,particleVertexShader,particleFragmentShader,createGpuParticlePass};
};
m[28]=()=>{

const GROUND_MATERIAL_SPEC_URL =
'https://developer.nvidia.com/gpugems/gpugems/part-iv-image-processing/chapter-25-fast-filter-width-estimates-texture-maps';

const GROUND_MATERIAL_MODEL = Object.freeze({
kind: 'static-derivative-filtered-coastal-ground-material',
referenceUrl: GROUND_MATERIAL_SPEC_URL,
referenceScope: 'Screen-footprint filter-width estimation principle only (dFdx/dFdy); no copied code',
zones: Object.freeze(['sand', 'grassy-uplands', 'exposed-rock']),
frequencies: Object.freeze({
macro: 12.0,
coarse: 22.0,
fine: 58.0,
grain: 96.0,
strataY: 32.0,
}),
extraDraws: 0,
extraTextures: 0,
extraGeometryLoops: 0,
animationLoop: false,
worldGenChanges: false,
});

const GROUND_MATERIAL_GLSL = `
float gmHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float gmNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = gmHash21(i);
  float b = gmHash21(i + vec2(1.0, 0.0));
  float c = gmHash21(i + vec2(0.0, 1.0));
  float d = gmHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 2.0 - 1.0;
}

vec3 coastalGroundAlbedo(vec2 worldXZ, float elevation, vec3 n, vec3 baseAlbedo) {
  // Compute screen-footprint derivatives in unconditional uniform control flow
  // before any fragment-varying branch (GLSL ES 3.00 §§3.10.2, 8.9; GPU Gems Ch. 25 principle).
  float fwXZ = max(length(dFdx(worldXZ)), length(dFdy(worldXZ)));
  float fwY = fwidth(elevation);

  float landWeight = smoothstep(0.0, 0.012, elevation) * (1.0 - step(1.5, elevation));
  if (landWeight <= 0.0) return baseAlbedo;

  float wMacro  = 1.0 - smoothstep(0.16, 0.54, fwXZ * 12.0);
  float wCoarse = 1.0 - smoothstep(0.14, 0.48, fwXZ * 22.0);
  float wFine   = 1.0 - smoothstep(0.14, 0.46, fwXZ * 58.0);
  float wGrain  = 1.0 - smoothstep(0.14, 0.44, fwXZ * 96.0);
  float wStrata = 1.0 - smoothstep(0.14, 0.48, max(fwY * 32.0, fwXZ * 18.0));

  float slopeFlat = smoothstep(0.32, 0.72, n.y);
  float sandMask = (1.0 - smoothstep(0.012, 0.072, elevation)) * smoothstep(0.45, 0.76, n.y);
  float rockMask = clamp(max(smoothstep(0.27, 0.48, elevation), 1.0 - smoothstep(0.28, 0.64, n.y)), 0.0, 1.0);
  float grassMask = smoothstep(0.042, 0.105, elevation) * (1.0 - rockMask) * slopeFlat;

  float nCoarse = gmNoise2(worldXZ * 22.0) * wCoarse;
  float nFine   = gmNoise2(worldXZ * 58.0 + vec2(17.3, -9.1)) * wFine;
  float nGrain  = gmNoise2(worldXZ * 96.0 + vec2(-5.7, 23.4)) * wGrain;
  float strata  = sin(elevation * 32.0 + nCoarse * 1.45) * wStrata;

  // 1. Coastal sand: damp near shoreline, warm dry buff above, fine filtered grain.
  float damp = 1.0 - smoothstep(0.004, 0.032, elevation);
  vec3 sandTarget = mix(vec3(0.80, 0.72, 0.51), vec3(0.56, 0.49, 0.34), damp * 0.65);
  vec3 sandDetail = vec3(0.052, 0.045, 0.032) * (nCoarse * 0.55 + nFine * 0.45)
                  + vec3(0.028, 0.023, 0.016) * nGrain;

  // 2. Grassy uplands: lush lower meadow to sunlit upland olive-sedge with soft turf variation.
  float upland = smoothstep(0.12, 0.30, elevation);
  vec3 grassTarget = mix(vec3(0.15, 0.40, 0.18), vec3(0.43, 0.53, 0.25), upland);
  vec3 grassDetail = mix(vec3(0.036, 0.060, 0.026), vec3(0.054, 0.050, 0.024), upland)
                   * (nCoarse * 0.65 + nFine * 0.35);

  // 3. Exposed rock: cool-slate to weathered granite with elevation-driven strata & mineral grain.
  vec3 rockTarget = mix(vec3(0.41, 0.40, 0.38), vec3(0.57, 0.55, 0.51), smoothstep(0.24, 0.54, elevation));
  vec3 rockDetail = vec3(0.058, 0.055, 0.050) * (strata * 0.60 + nCoarse * 0.40)
                  + vec3(0.038, 0.036, 0.033) * (nFine * 0.65 + nGrain * 0.35);

  vec3 target = baseAlbedo;
  target = mix(target, sandTarget, sandMask * 0.78 * wMacro);
  target = mix(target, grassTarget, grassMask * 0.78 * wMacro);
  target = mix(target, rockTarget, rockMask * 0.80 * wMacro);
  vec3 detail = sandDetail * sandMask + grassDetail * grassMask + rockDetail * rockMask;

  return clamp(mix(baseAlbedo, target + detail, landWeight), 0.0, 1.0);
}
`;

function injectGroundMaterialShader(fragSource) {
if (typeof fragSource !== 'string' || !fragSource.includes('void main(){')) {
throw new Error('Ground material injection requires a valid fragment shader.');
}
const withHelper = fragSource.replace('void main(){', `${GROUND_MATERIAL_GLSL}\nvoid main(){`);
const controlAnchor = 'vec3 landBase=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation));';
const atmoAnchor = 'vec3 landAlbedo=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation));';
if (withHelper.includes(controlAnchor)) {
return withHelper.replace(
controlAnchor,
`${controlAnchor}\n  landBase=coastalGroundAlbedo(point.xz,elevation,n,landBase);`,
);
}
if (withHelper.includes(atmoAnchor)) {
return withHelper.replace(
atmoAnchor,
`${atmoAnchor}\n  landAlbedo=coastalGroundAlbedo(point.xz,elevation,n,landAlbedo);`,
);
}
throw new Error('Ground material injection could not locate land albedo anchor.');
}

function clamp(v, lo, hi) {
return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0, edge1, x) {
const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
return t * t * (3 - 2 * t);
}

function fract(x) {
return x - Math.floor(x);
}

function mix(a, b, t) {
return a + (b - a) * t;
}

function gmHash21Js(x, y) {
let px = fract(x * 0.1031);
let py = fract(y * 0.1031);
let pz = fract(x * 0.1031);
const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
px += d;
py += d;
pz += d;
return fract((px + py) * pz);
}

function gmNoise2Js(x, y) {
const ix = Math.floor(x);
const iy = Math.floor(y);
const fx = x - ix;
const fy = y - iy;
const ux = fx * fx * (3 - 2 * fx);
const uy = fy * fy * (3 - 2 * fy);
const a = gmHash21Js(ix, iy);
const b = gmHash21Js(ix + 1, iy);
const c = gmHash21Js(ix, iy + 1);
const d = gmHash21Js(ix + 1, iy + 1);
return mix(mix(a, b, ux), mix(c, d, ux), uy) * 2 - 1;
}

function evaluateGroundMaterialSample({ x, z, elevation, ny, fwXZ, fwY = 0, baseAlbedo }) {
const landWeight = smoothstep(0.0, 0.012, elevation) * (1.0 - (elevation >= 1.5 ? 1.0 : 0.0));
if (landWeight <= 0) {
return {
albedo: [baseAlbedo[0], baseAlbedo[1], baseAlbedo[2]],
weights: { wMacro: 0, wCoarse: 0, wFine: 0, wGrain: 0, wStrata: 0 },
masks: { landWeight: 0, sandMask: 0, grassMask: 0, rockMask: 0 },
};
}
const wMacro = 1.0 - smoothstep(0.16, 0.54, fwXZ * 12.0);
const wCoarse = 1.0 - smoothstep(0.14, 0.48, fwXZ * 22.0);
const wFine = 1.0 - smoothstep(0.14, 0.46, fwXZ * 58.0);
const wGrain = 1.0 - smoothstep(0.14, 0.44, fwXZ * 96.0);
const wStrata = 1.0 - smoothstep(0.14, 0.48, Math.max(fwY * 32.0, fwXZ * 18.0));

const slopeFlat = smoothstep(0.32, 0.72, ny);
const sandMask = (1.0 - smoothstep(0.012, 0.072, elevation)) * smoothstep(0.45, 0.76, ny);
const rockMask = clamp(Math.max(smoothstep(0.27, 0.48, elevation), 1.0 - smoothstep(0.28, 0.64, ny)), 0, 1);
const grassMask = smoothstep(0.042, 0.105, elevation) * (1.0 - rockMask) * slopeFlat;

const nCoarse = gmNoise2Js(x * 22.0, z * 22.0) * wCoarse;
const nFine = gmNoise2Js(x * 58.0 + 17.3, z * 58.0 - 9.1) * wFine;
const nGrain = gmNoise2Js(x * 96.0 - 5.7, z * 96.0 + 23.4) * wGrain;
const strata = Math.sin(elevation * 32.0 + nCoarse * 1.45) * wStrata;

const damp = 1.0 - smoothstep(0.004, 0.032, elevation);
const sandTarget = [
mix(0.80, 0.56, damp * 0.65),
mix(0.72, 0.49, damp * 0.65),
mix(0.51, 0.34, damp * 0.65),
];
const sandDetail = [
0.052 * (nCoarse * 0.55 + nFine * 0.45) + 0.028 * nGrain,
0.045 * (nCoarse * 0.55 + nFine * 0.45) + 0.023 * nGrain,
0.032 * (nCoarse * 0.55 + nFine * 0.45) + 0.016 * nGrain,
];

const upland = smoothstep(0.12, 0.30, elevation);
const grassTarget = [
mix(0.15, 0.43, upland),
mix(0.40, 0.53, upland),
mix(0.18, 0.25, upland),
];
const grassDetail = [
mix(0.036, 0.054, upland) * (nCoarse * 0.65 + nFine * 0.35),
mix(0.060, 0.050, upland) * (nCoarse * 0.65 + nFine * 0.35),
mix(0.026, 0.024, upland) * (nCoarse * 0.65 + nFine * 0.35),
];

const rockElev = smoothstep(0.24, 0.54, elevation);
const rockTarget = [
mix(0.41, 0.57, rockElev),
mix(0.40, 0.55, rockElev),
mix(0.38, 0.51, rockElev),
];
const rockDetail = [
0.058 * (strata * 0.60 + nCoarse * 0.40) + 0.038 * (nFine * 0.65 + nGrain * 0.35),
0.055 * (strata * 0.60 + nCoarse * 0.40) + 0.036 * (nFine * 0.65 + nGrain * 0.35),
0.050 * (strata * 0.60 + nCoarse * 0.40) + 0.033 * (nFine * 0.65 + nGrain * 0.35),
];

const albedo = [0, 1, 2].map(i => {
let t = baseAlbedo[i];
t = mix(t, sandTarget[i], sandMask * 0.78 * wMacro);
t = mix(t, grassTarget[i], grassMask * 0.78 * wMacro);
t = mix(t, rockTarget[i], rockMask * 0.80 * wMacro);
const det = sandDetail[i] * sandMask + grassDetail[i] * grassMask + rockDetail[i] * rockMask;
return clamp(mix(baseAlbedo[i], t + det, landWeight), 0, 1);
});

return {
albedo,
weights: { wMacro, wCoarse, wFine, wGrain, wStrata },
masks: { landWeight, sandMask, grassMask, rockMask },
};
}
return {GROUND_MATERIAL_SPEC_URL,GROUND_MATERIAL_MODEL,GROUND_MATERIAL_GLSL,injectGroundMaterialShader,evaluateGroundMaterialSample};
};
m[29]=()=>{
const {createRenderer}=load(15);
const {TEMPLATES}=load(14);
const {createInstanceLayout}=load(30);
const {createInstanceSubmission}=load(30);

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
m[30]=()=>{
const {buildTemplateBatches, RECORD_STRIDE}=load(10);
const {TEMPLATE_NAMES, TEMPLATES}=load(14);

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
m[31]=()=>{
function createMotionPlayback({
schedule, cancel, paint, now, periodMs = 8000,
}) {
if (![schedule,cancel,paint,now].every(x=>typeof x==='function') ||
!Number.isFinite(periodMs) || periodMs <= 0)
throw new TypeError('Motion clock requires a positive period and lifecycle callbacks');
let requested=false, eligible=true, closed=false, ticket=null, epoch=null, elapsed=0;
const running = () => requested && eligible && !closed;
const phase = t => ((elapsed+(epoch===null?0:Math.max(0,t-epoch)))%periodMs)/periodMs;
function enqueue(){
if(ticket===null&&running()) {
const own={id:null};
ticket=own;
own.id=schedule(t=>{
if(ticket!==own||!running())return;
ticket=null;
paint(phase(t));
enqueue();
});
}
}
function stop(){
if(ticket!==null){const {id}=ticket;ticket=null;cancel(id);}
}
function reconcile(previous, timestamp){
if(previous===running())return;
if(running()){
epoch=timestamp;
enqueue();
}else{
if(epoch!==null)elapsed=(elapsed+Math.max(0,timestamp-epoch))%periodMs;
epoch=null;
stop();
}
}
return {
setRequested(value){
if(closed)return;
const prev=running(), next=Boolean(value);
if(next===requested)return;
requested=next;
reconcile(prev,now());
if(!next){elapsed=0;epoch=null;paint(0);}
},
setEligible(value){
if(closed)return;
const prev=running();
eligible=Boolean(value);
reconcile(prev,now());
},
running,
sample:()=>requested?phase(now()):0,
dispose(){
if(closed)return;
const prev=running();
closed=true;
reconcile(prev,now());
}
};
}
return {createMotionPlayback};
};
m[32]=()=>{

const OCEAN_HORIZON_UNIFORM_NAMES = Object.freeze([
'uOceanHorizonColor',
'uOceanGlowColor',
'uOceanSunGlow',
]);

const SHARED_OCEAN_HORIZON_GLSL = `
vec3 evalShowcaseOcean(
  vec2 xz,
  float seaDepth,
  vec3 rayDir,
  bool isDusk,
  vec3 sunDir,
  vec3 sunColor,
  vec3 ambient,
  vec3 fogRgb,
  vec3 horizonRgb,
  vec3 glowCol,
  float sunGlowW
) {
  vec3 sea = vec3(0.018, 0.095, 0.23);
  float swellFade = 1.0 - smoothstep(1.8, 6.0, seaDepth);
  float phase = dot(xz, vec2(78.0, 51.0)) + 1.7 * sin(xz.y * 25.0 - xz.x * 16.0);
  sea += sin(phase) * swellFade * vec3(0.006, 0.015, 0.028);

  if (isDusk) {
    sea = sea * (ambient * 1.35 + sunColor * 0.42);
  }
  sea = mix(sea, fogRgb, clamp((seaDepth - 1.2) * 0.12, 0.0, 0.42));

  vec2 rayHoriz = normalize(rayDir.xz + vec2(1e-5, 0.0));
  vec2 sunHoriz = normalize(sunDir.xz + vec2(1e-5, 0.0));
  float glintAlign = max(0.0, dot(rayHoriz, sunHoriz));
  float glintBand = smoothstep(-0.38, -0.01, rayDir.y);
  sea += glowCol * (pow(glintAlign, 18.0) * glintBand * (isDusk ? 0.24 : 0.08));

  vec3 skyAtHoriz = horizonRgb + glowCol * (pow(max(0.0, dot(rayDir, sunDir)), 6.0) * sunGlowW);
  float horizonBlend = pow(1.0 - clamp(-rayDir.y * 5.0, 0.0, 1.0), 2.2);
  return clamp(mix(sea, skyAtHoriz, horizonBlend), 0.0, 1.0);
}
`;

function injectOceanPerimeterBlend(fragSource) {
if (typeof fragSource !== 'string' || !fragSource.includes('void main(){')) {
throw new Error('Ocean perimeter injection requires a valid fragment shader.');
}
const anchor = 'color=vec4(mix(result,fogRgb,clamp((depth-1.2)*.12,0.,.42)),1.);';
if (!fragSource.includes(anchor)) {
throw new Error('Ocean perimeter injection requires controlWaterFragment fog anchor.');
}
return fragSource
.replace(
'void main(){',
`uniform vec3 eye;\nuniform vec3 uOceanHorizonColor;\nuniform vec3 uOceanGlowColor;\nuniform float uOceanSunGlow;\n${SHARED_OCEAN_HORIZON_GLSL}\nvoid main(){`,
)
.replace(
anchor,
`vec3 finalCol=mix(result,fogRgb,clamp((depth-1.2)*.12,0.,.42));
  float edgeDist=max(abs(point.x),abs(point.z));
  float outerFade=smoothstep(.76,.995,edgeDist)*(1.-smoothstep(-.18,-.04,elevation));
  if(outerFade>0.){
    vec3 rayDir=normalize(point-eye);
    vec3 sDir=uDaylightActive?uDaylightSunDir:normalize(vec3(-.55,1.,.35));
    vec3 outerOcean=evalShowcaseOcean(point.xz,depth,rayDir,uDaylightActive,sDir,uDaylightSunColor,uDaylightAmbient,fogRgb,uOceanHorizonColor,uOceanGlowColor,uOceanSunGlow);
    finalCol=mix(finalCol,outerOcean,outerFade);
  }
  color=vec4(finalCol,1.);`,
);
}
return {OCEAN_HORIZON_UNIFORM_NAMES,SHARED_OCEAN_HORIZON_GLSL,injectOceanPerimeterBlend};
};
m[33]=()=>{
function createPointerGesture(maxPointers) {
if (maxPointers!==1 && maxPointers!==2) throw new RangeError('Expected one or two pointer slots');
const contacts=new Map();
function usable({pointerId,clientX,clientY}) {
return Number.isSafeInteger(pointerId)&&Number.isFinite(clientX)&&Number.isFinite(clientY);
}
function distance() {
const [a,b]=contacts.values();
return Math.hypot(a.x-b.x,a.y-b.y);
}
return {
begin(event,capture,{replace=false}={}) {
const {pointerId:id,clientX:x,clientY:y}=event;
if (!usable(event) || contacts.has(id) ||
(contacts.size>=maxPointers && !(replace && maxPointers===1))) return false;
try { capture(id); }
catch (error) {
if (error?.name==='NotFoundError') return false; // Pointer no longer active.
throw error;
}
if (replace && maxPointers===1) contacts.clear();
contacts.set(id,{x,y,startX:x,startY:y});
return true;
},
move(event) {
const {pointerId:id,clientX:x,clientY:y}=event;
const point=contacts.get(id);
if (!point || !usable(event)) return null;
const pinching=contacts.size===2;
const before=pinching?distance():0;
const dx=x-point.x,dy=y-point.y;
point.x=x;point.y=y;
return pinching?{kind:'pinch',before,after:distance()}:{kind:'drag',dx,dy};
},
finish(event) {
const {pointerId:id,clientX:x,clientY:y}=event;
const point=contacts.get(id);
if (!point) return null;
contacts.delete(id);
if (!usable(event)) return null;
return {dx:x-point.startX,dy:y-point.startY};
},
cancel(pointerId) { return contacts.delete(pointerId); },
reset() { contacts.clear(); },
};
}
return {createPointerGesture};
};
m[34]=()=>{

const {heightAt}=load(61);
const {createVegetationGroundSampler}=load(53);

const MAX_RIVER_SEGMENTS = 32;
const RIVER_GRID_CELLS = 96;
const RIVER_MIN_LENGTH = 0.14;
const RIVER_MIN_STEPS = 4;
const RIVER_MIN_HEAD_ELEVATION = 0.20;
const RIVER_HEAD_HALF_WIDTH = 0.012;
const RIVER_MOUTH_HALF_WIDTH = 0.026;
const RIVER_BANK_FACTOR = 1.55;
const RIVER_CLEARANCE = 0.008;

const RIVER_MODEL = Object.freeze({
kind: 'd8-steepest-descent-terrain-masked-river',
researchReference: 'D8 downhill neighbor slope normalized by step length (1 cardinal, sqrt(2) diagonal); original static reference, no GIS claims or copied code',
gridCells: RIVER_GRID_CELLS,
maxSegments: MAX_RIVER_SEGMENTS,
minLength: RIVER_MIN_LENGTH,
minHeadElevation: RIVER_MIN_HEAD_ELEVATION,
headHalfWidth: RIVER_HEAD_HALF_WIDTH,
mouthHalfWidth: RIVER_MOUTH_HALF_WIDTH,
bankFactor: RIVER_BANK_FACTOR,
buildingClearance: RIVER_CLEARANCE,
extraDraws: 0,
extraBufferBytes: 0,
extraTextures: 0,
internalPlaybackLoop: false,
});

const D8_NEIGHBORS = Object.freeze([
[-1, 0, 1],
[1, 0, 1],
[0, -1, 1],
[0, 1, 1],
[-1, -1, Math.SQRT2],
[1, -1, Math.SQRT2],
[-1, 1, Math.SQRT2],
[1, 1, Math.SQRT2],
]);

const RIVER_UNIFORM_NAMES = Object.freeze([
'uRiverSegmentCount',
'uRiverSegments[0]',
'uRiverRadii[0]',
]);

const RIVER_GLSL = `
uniform int uRiverSegmentCount;
uniform vec4 uRiverSegments[${MAX_RIVER_SEGMENTS}];
uniform vec2 uRiverRadii[${MAX_RIVER_SEGMENTS}];

vec3 riverField(vec2 p) {
  float bestSd = 1e9;
  float bestWidth = 0.012;
  float bestAlong = 0.0;
  for (int i = 0; i < ${MAX_RIVER_SEGMENTS}; i++) {
    if (i >= uRiverSegmentCount) break;
    vec4 seg = uRiverSegments[i];
    vec2 a = seg.xy;
    vec2 b = seg.zw;
    vec2 ab = b - a;
    float denom = dot(ab, ab);
    float t = denom > 1e-8 ? clamp(dot(p - a, ab) / denom, 0.0, 1.0) : 0.0;
    vec2 closest = a + ab * t;
    float d = length(p - closest);
    vec2 rad = uRiverRadii[i];
    float halfW = mix(rad.x, rad.y, t);
    float sd = d - halfW;
    if (sd < bestSd) {
      bestSd = sd;
      bestWidth = halfW;
      bestAlong = float(i) + t;
    }
  }
  return vec3(bestSd, bestWidth, bestAlong);
}

vec3 shadeRiverWater(vec2 world, float along, float centerFactor, vec3 n, float defaultLight) {
  vec3 shallow = vec3(0.24, 0.72, 0.74);
  vec3 deep = vec3(0.08, 0.46, 0.66);
  vec3 base = mix(shallow, deep, smoothstep(0.15, 0.85, centerFactor));
  float flowPhase = along * 24.0 + sin(world.x * 40.0 - world.y * 35.0) * 1.2;
  float shimmer = sin(flowPhase) * (1.0 - smoothstep(0.6, 3.0, fwidth(flowPhase)));
  base += shimmer * vec3(0.04, 0.06, 0.06) + vec3(0.10, 0.14, 0.14) * smoothstep(0.55, 1.0, centerFactor);
  if (uDaylightActive) {
    float ndl = max(0.0, dot(n, uDaylightSunDir));
    return base * (uDaylightAmbient * 1.32 + uDaylightSunColor * (0.44 + ndl * 0.24))
      + uDaylightSunColor * (0.08 * centerFactor);
  }
  return clamp(base * (0.78 + 0.22 * defaultLight), 0.0, 1.0);
}
`;

function applyRiverUniforms(gl, uniforms, river) {
if (!uniforms || uniforms.uRiverSegmentCount === null || uniforms.uRiverSegmentCount === undefined) return;
const active = Boolean(river && river.hasChannel && river.segmentCount > 0);
gl.uniform1i(uniforms.uRiverSegmentCount, active ? river.segmentCount : 0);
if (active) {
gl.uniform4fv(uniforms['uRiverSegments[0]'], river.segments);
gl.uniform2fv(uniforms['uRiverRadii[0]'], river.radii);
}
}

function pointClearanceToProp(x, z, prop) {
const dx = x - prop.x;
const dz = z - prop.z;
const c = Math.cos(prop.rotationY);
const s = Math.sin(prop.rotationY);
const lx = dx * c - dz * s;
const lz = dx * s + dz * c;
const hx = prop.width * 0.5;
const hz = prop.depth * 0.5;
const qx = Math.abs(lx) - hx;
const qz = Math.abs(lz) - hz;
if (qx > 0 && qz > 0) return Math.hypot(qx, qz);
return Math.max(qx, qz);
}

function pointOverlapsProps(x, z, requiredMargin, props) {
for (let i = 0; i < props.length; i += 1) {
const p = props[i];
const dx = x - p.x;
const dz = z - p.z;
const bound = Math.hypot(p.width * 0.5, p.depth * 0.5) + requiredMargin;
if (dx * dx + dz * dz >= bound * bound) continue;
if (pointClearanceToProp(x, z, p) < requiredMargin) return true;
}
return false;
}

function segmentOverlapsProps(ax, az, bx, bz, halfWidthA, halfWidthB, props) {
if (!props.length) return false;
const samples = 5;
for (let s = 0; s < samples; s += 1) {
const t = s / (samples - 1);
const x = ax + (bx - ax) * t;
const z = az + (bz - az) * t;
const hw = halfWidthA + (halfWidthB - halfWidthA) * t;
const margin = hw * RIVER_BANK_FACTOR + RIVER_CLEARANCE;
if (pointOverlapsProps(x, z, margin, props)) return true;
}
return false;
}

function computeMinBuildingClearance(points, props) {
if (!props.length || points.length < 2) return Infinity;
let minClear = Infinity;
for (let i = 0; i < points.length - 1; i += 1) {
const a = points[i];
const b = points[i + 1];
for (let s = 0; s <= 4; s += 1) {
const t = s / 4;
const x = a.x + (b.x - a.x) * t;
const z = a.z + (b.z - a.z) * t;
const hw = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
const bankEdge = hw * RIVER_BANK_FACTOR;
for (let k = 0; k < props.length; k += 1) {
const clear = pointClearanceToProp(x, z, props[k]) - bankEdge;
if (clear < minClear) minClear = clear;
}
}
}
return minClear;
}

function widthAtProgress(t) {
const clamped = Math.max(0, Math.min(1, t));
return RIVER_HEAD_HALF_WIDTH + (RIVER_MOUTH_HALF_WIDTH - RIVER_HEAD_HALF_WIDTH) * Math.pow(clamped, 0.75);
}

function assignWidths(rawPoints) {
const cum = [0];
for (let i = 1; i < rawPoints.length; i += 1) {
cum.push(cum[i - 1] + Math.hypot(rawPoints[i].x - rawPoints[i - 1].x, rawPoints[i].z - rawPoints[i - 1].z));
}
const total = cum[cum.length - 1] || 1;
return rawPoints.map((pt, i) => Object.freeze({
x: pt.x,
z: pt.z,
elevation: pt.elevation,
halfWidth: widthAtProgress(cum[i] / total),
}));
}

function trySmoothPolyline(rawPoints, sampleHeight, props) {
if (rawPoints.length < 4) return rawPoints;
const smoothed = [rawPoints[0]];
for (let i = 1; i < rawPoints.length - 1; i += 1) {
const prev = rawPoints[i - 1];
const cur = rawPoints[i];
const next = rawPoints[i + 1];
const x = 0.25 * prev.x + 0.5 * cur.x + 0.25 * next.x;
const z = 0.25 * prev.z + 0.5 * cur.z + 0.25 * next.z;
if (Math.abs(x) > 1 || Math.abs(z) > 1) return rawPoints;
const elevation = sampleHeight(x, z);
if (!Number.isFinite(elevation)) return rawPoints;
smoothed.push({ x, z, elevation });
}
smoothed.push(rawPoints[rawPoints.length - 1]);

for (let i = 1; i < smoothed.length; i += 1) {
if (smoothed[i].elevation > smoothed[i - 1].elevation + 1e-9) return rawPoints;
}
const withWidths = assignWidths(smoothed);
for (let i = 0; i < withWidths.length - 1; i += 1) {
const a = withWidths[i];
const b = withWidths[i + 1];
if (segmentOverlapsProps(a.x, a.z, b.x, b.z, a.halfWidth, b.halfWidth, props)) return rawPoints;
}
return smoothed;
}

function emptyRiver(seed, gridCells, reason) {
return Object.freeze({
seed,
gridCells,
hasChannel: false,
reason,
segmentCount: 0,
points: Object.freeze([]),
segments: new Float32Array(MAX_RIVER_SEGMENTS * 4),
radii: new Float32Array(MAX_RIVER_SEGMENTS * 2),
stats: null,
});
}

function createTerrainRiver(seed, props = [], options = {}) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Array.isArray(props)) {
throw new TypeError('props must be an array of settlement descriptors');
}
const gridCells = options.gridCells ?? RIVER_GRID_CELLS;
if (!Number.isInteger(gridCells) || gridCells < 16 || gridCells > 128) {
throw new RangeError('gridCells must be an integer in [16, 128]');
}
const sampleHeight = typeof options.heightSampler === 'function'
? options.heightSampler
: (x, z) => heightAt(seed, x, z);

const edge = gridCells + 1;
const totalNodes = edge * edge;
const heights = new Float64Array(totalNodes);
const idx = (k, j) => j * edge + k;

for (let j = 0; j <= gridCells; j += 1) {
const z = (2 * j) / gridCells - 1;
for (let k = 0; k <= gridCells; k += 1) {
const x = (2 * k) / gridCells - 1;
const h = sampleHeight(x, z);
if (!Number.isFinite(h)) throw new RangeError('Terrain height sample must be finite');
heights[idx(k, j)] = h;
}
}

const down = new Int32Array(totalNodes).fill(-1);
const landOrder = [];
for (let j = 1; j < gridCells; j += 1) {
for (let k = 1; k < gridCells; k += 1) {
const i = idx(k, j);
const hCur = heights[i];
if (hCur <= 0) continue;
landOrder.push(i);
let bestSlope = 0;
let bestNeighbor = -1;
for (let d = 0; d < D8_NEIGHBORS.length; d += 1) {
const [dk, dj, stepLen] = D8_NEIGHBORS[d];
const ni = idx(k + dk, j + dj);
const slope = (hCur - heights[ni]) / stepLen;
if (slope > bestSlope) {
bestSlope = slope;
bestNeighbor = ni;
}
}
down[i] = bestNeighbor;
}
}

landOrder.sort((a, b) => heights[b] - heights[a] || a - b);
const accum = new Float64Array(totalNodes).fill(1);
for (let m = 0; m < landOrder.length; m += 1) {
const i = landOrder[m];
const next = down[i];
if (next !== -1) accum[next] += accum[i];
}

let best = null;
const maxTraceSteps = 256;

for (let j = 1; j < gridCells; j += 1) {
for (let k = 1; k < gridCells; k += 1) {
const start = idx(k, j);
const headH = heights[start];
if (headH < RIVER_MIN_HEAD_ELEVATION) continue;

let cur = start;
let steps = 0;
let length = 0;
let maxAccum = 1;
const rawNodes = [];

while (cur !== -1 && heights[cur] > 0 && steps < maxTraceSteps) {
const ck = cur % edge;
const cj = (cur / edge) | 0;
const x = (2 * ck) / gridCells - 1;
const z = (2 * cj) / gridCells - 1;
if (rawNodes.length > 0) {
const prev = rawNodes[rawNodes.length - 1];
length += Math.hypot(x - prev.x, z - prev.z);
}
rawNodes.push({ x, z, elevation: heights[cur] });
if (accum[cur] > maxAccum) maxAccum = accum[cur];
cur = down[cur];
steps += 1;
}

if (cur === -1 || heights[cur] > 0 || steps < RIVER_MIN_STEPS) continue;

const mk = cur % edge;
const mj = (cur / edge) | 0;
const mx = (2 * mk) / gridCells - 1;
const mz = (2 * mj) / gridCells - 1;
const lastLand = rawNodes[rawNodes.length - 1];

let mouthX = mx;
let mouthZ = mz;
let mouthH = heights[cur];
if (mouthH > 0) continue;
const stepK = mk - Math.round(((lastLand.x + 1) * gridCells) / 2);
const stepJ = mj - Math.round(((lastLand.z + 1) * gridCells) / 2);
const extK = mk + stepK;
const extJ = mj + stepJ;
if (extK >= 0 && extK <= gridCells && extJ >= 0 && extJ <= gridCells) {
const extH = heights[idx(extK, extJ)];
if (extH <= 0 && extH <= mouthH) {
mouthX = (2 * extK) / gridCells - 1;
mouthZ = (2 * extJ) / gridCells - 1;
mouthH = extH;
}
}

length += Math.hypot(mouthX - lastLand.x, mouthZ - lastLand.z);
if (length < RIVER_MIN_LENGTH) continue;

rawNodes.push({ x: mouthX, z: mouthZ, elevation: mouthH });

const weighted = assignWidths(rawNodes);
let blocked = false;
for (let i = 0; i < weighted.length - 1; i += 1) {
const a = weighted[i];
const b = weighted[i + 1];
if (segmentOverlapsProps(a.x, a.z, b.x, b.z, a.halfWidth, b.halfWidth, props)) {
blocked = true;
break;
}
}
if (blocked) continue;

const avgSlope = headH / Math.max(length, 1e-4);
const cliffPenalty = Math.max(0, avgSlope - 2.1) * 0.65;
const aspectExposure = ((mouthX + rawNodes[0].x) * 0.4 + (mouthZ + rawNodes[0].z) * 0.3) * 0.55;
const score = length * 4.0 + Math.log1p(maxAccum) * 0.40 + headH * 0.35 + aspectExposure - cliffPenalty;
if (!best || score > best.score) {
best = { score, rawNodes, length, headH, maxAccum, steps };
}
}
}

if (!best) return emptyRiver(seed, gridCells, 'no-valid-downhill-channel');

const smoothedRaw = trySmoothPolyline(best.rawNodes, sampleHeight, props);

let finalRaw = smoothedRaw;
if (finalRaw.length - 1 > MAX_RIVER_SEGMENTS) {
const reduced = [finalRaw[0]];
for (let i = 1; i < MAX_RIVER_SEGMENTS; i += 1) {
const src = Math.round((i * (finalRaw.length - 1)) / MAX_RIVER_SEGMENTS);
reduced.push(finalRaw[src]);
}
reduced.push(finalRaw[finalRaw.length - 1]);
finalRaw = reduced;
}

const points = Object.freeze(assignWidths(finalRaw));
const segmentCount = points.length - 1;
const segments = new Float32Array(MAX_RIVER_SEGMENTS * 4);
const radii = new Float32Array(MAX_RIVER_SEGMENTS * 2);

let finalLength = 0;
for (let i = 0; i < segmentCount; i += 1) {
const a = points[i];
const b = points[i + 1];
segments[i * 4] = a.x;
segments[i * 4 + 1] = a.z;
segments[i * 4 + 2] = b.x;
segments[i * 4 + 3] = b.z;
radii[i * 2] = a.halfWidth;
radii[i * 2 + 1] = b.halfWidth;
finalLength += Math.hypot(b.x - a.x, b.z - a.z);
}

const minBuildingClearance = computeMinBuildingClearance(points, props);

return Object.freeze({
seed,
gridCells,
hasChannel: segmentCount > 0,
reason: 'ok',
segmentCount,
points,
segments,
radii,
stats: Object.freeze({
length: finalLength,
headElevation: points[0].elevation,
mouthElevation: points[points.length - 1].elevation,
maxAccumulation: best.maxAccum,
stepCount: segmentCount,
minBuildingClearance,
}),
});
}

function evaluateRiverTriangleGrounding(river, terrain, cells) {
if (!river || !river.hasChannel || river.points.length < 2) {
return Object.freeze({ hasChannel: false, pointCount: 0, allFinite: true, maxUphillStep: 0, endsAtCoast: false });
}
const sampler = createVegetationGroundSampler(terrain, cells);
const sampleYs = [];
for (let i = 0; i < river.points.length; i += 1) {
const p = river.points[i];
sampleYs.push(sampler.heightAt(p.x, p.z));
if (i < river.points.length - 1) {
const q = river.points[i + 1];
sampleYs.push(sampler.heightAt(0.5 * (p.x + q.x), 0.5 * (p.z + q.z)));
}
}
let maxUphillStep = 0;
let allFinite = true;
for (let i = 0; i < sampleYs.length; i += 1) {
if (!Number.isFinite(sampleYs[i])) allFinite = false;
if (i > 0) maxUphillStep = Math.max(maxUphillStep, sampleYs[i] - sampleYs[i - 1]);
}
const headY = sampleYs[0];
const mouthY = sampleYs[sampleYs.length - 1];
return Object.freeze({
hasChannel: true,
cells,
pointCount: sampleYs.length,
headY,
mouthY,
maxUphillStep,
allFinite,
endsAtCoast: mouthY <= 0.008,
});
}
return {MAX_RIVER_SEGMENTS,RIVER_GRID_CELLS,RIVER_MIN_LENGTH,RIVER_MIN_STEPS,RIVER_MIN_HEAD_ELEVATION,RIVER_HEAD_HALF_WIDTH,RIVER_MOUTH_HALF_WIDTH,RIVER_BANK_FACTOR,RIVER_CLEARANCE,RIVER_MODEL,RIVER_UNIFORM_NAMES,RIVER_GLSL,applyRiverUniforms,createTerrainRiver,evaluateRiverTriangleGrounding};
};
m[35]=()=>{
const {streamingSceneHash}=load(50);

const DEFAULT_SCENE_SEED = 2026;
function parseSceneSeed(value) {
if (typeof value !== 'string' || !/^[0-9]{1,10}$/.test(value)) return null;
const seed = Number(value);
return seed <= 0xffffffff ? seed : null;
}
function seedFromSearch(params) {
const values = params.getAll('seed');
return (values.length === 1 ? parseSceneSeed(values[0]) : null) ?? DEFAULT_SCENE_SEED;
}

const scenes = Object.freeze([
['showcase', 'Coastal showcase', 'Curated warm dusk coast with grounded forest, terrain material, settlement facades, contact shade, and optional river.'],
['showcase-shadows', 'Coastal showcase with cast shadows', 'The same coastal showcase camera and lighting, with cast shadows enabled for comparison.'],
['showcase-reflections', 'Coastal showcase with reflections', 'Experimental water reflections, cast shadows, and compact forest and settlement geometry.'],
['coast', 'Coastal world', 'Forest, shoreline, optional clouds and motion controls.'],
['roofs', 'Settlement roofs', 'Instanced architectural variation over the coastal settlement.'],
['trail', 'Terrain trail', 'A grounded route through the coastal settlement.'],
['stream', 'Streaming terrain', 'Move between nine resident terrain tiles.'],
['stream-haze', 'Hazy streaming terrain', 'Explore distance haze over terrain that adapts as you move.'],
['stream-ridges', 'Weathered ridgelands', 'Explore a large-world ridge-and-valley study with filtered upland materials.'],
['stream-wooded', 'Wooded ridgelands', 'Explore sparse upland groves on weathered ridges with atmospheric depth.'],
['stream-ridges-coast', 'Ridges to coast', 'Follow the wooded ridges down to layered cliffs, shallow inlets, and a softened water horizon.'],
['stream-alpine', 'Alpine snowline', 'Explore high ridges where snow follows the elevation above the green valleys.'],
['stream-alpine-scree', 'Alpine Scree', 'Explore angular rock fields below the alpine cliffs.'],
['stream-wooded-dusk', 'Wooded ridgelands at dusk', 'See warm light on the ridges and cool shadows across the forest and inlets.'],
['stream-biomes', 'Dry ridges and wet groves', 'Follow slopes from dry ground to greener pockets where more trees take root.'],
['stream-windy-groves', 'Windy groves', 'Watch the crowns sway across the ridges. Respects your reduced-motion setting.'],
['stream-cloud-shade', 'Cloud-shaded ridgelands', 'Explore patches of sunlight and soft cloud shade across the ridges and groves.'],
['stream-surf-inlets', 'Surf-lined inlets', 'Explore pale foam in the shallows below the coastal ridges.'],
['stream-river-valley', 'River Valley', 'Follow a river through a carved valley to the coast. Move east to follow the lower channel.'],
['stream-upland-trail', 'Upland Trail', 'Follow a footpath across wooded ridges. Move east to follow the trail.'],
].map(Object.freeze));

const isShowcaseScene = scene => scene === 'showcase' || scene === 'showcase-shadows' || scene === 'showcase-reflections';

const isStreamingScene = scene => scene === 'stream' || streamingSceneHash(scene) !== undefined;

function readScenePreset(params) {
const only = (key, allowed, fallback) => {
const values = params.getAll(key);
return values.length === 1 && allowed.includes(values[0]) ? values[0] : fallback;
};
const scene = only('scene', scenes.map(entry => entry[0]), 'coast');
if (isShowcaseScene(scene)) {
return {
scene,
seed: seedFromSearch(params),
detail: only('detail', ['efficient', 'detailed'], 'efficient'),
sky: 'clouds',
light: only('light', ['day', 'dusk'], 'dusk'),
river: '1',
inspect: 'off',
};
}
const sky = scene === 'coast' ? only('sky', ['off', 'clouds', 'overcast'], 'off') : 'off';
return {
scene,
seed: isStreamingScene(scene) ? DEFAULT_SCENE_SEED : seedFromSearch(params),
detail: isStreamingScene(scene) ? 'detailed' : only('detail', ['efficient', 'detailed'], 'detailed'),
sky,
light: sky === 'off' ? 'day' : only('light', ['day', 'dusk'], 'day'),
river: scene === 'coast' ? only('river', ['off', '1'], 'off') : 'off',
inspect: scene === 'coast' ? only('inspect', ['off', '1'], 'off') : 'off',
};
}

const presetFields = ['scene', 'seed', 'detail', 'sky', 'light', 'river', 'inspect'];

function readSavedScenePreset(saved) {
if (!saved) return null;

try {
const record = JSON.parse(saved);
if (!record || Object.keys(record).length !== presetFields.length ||
!presetFields.every(field => typeof record[field] === (field === 'seed' ? 'number' : 'string'))) return null;
const canonical = readScenePreset(new URLSearchParams(record));
if (presetFields.every(field => Object.is(record[field], canonical[field]))) return canonical;
} catch {
}
return null;
}

function readSceneLabPreset(params, savedPreset) {
if (savedPreset && !presetFields.some(field => params.has(field))) return savedPreset;
return readScenePreset(params);
}

function sceneViewerUrl(params, location) {
const { scene, detail, sky, seed, light, river, inspect } = readScenePreset(params);
const dest = new URL(isStreamingScene(scene) ? './terrain-stream.html' : './index.html', location);
if (scene !== 'stream') dest.searchParams.set('offline', '1');
const streamHash = streamingSceneHash(scene);
if (streamHash) dest.hash = streamHash;
if (isShowcaseScene(scene)) {
for (const name of ['world', 'showcase', 'sky', 'daylight', 'ground', 'facades', 'contact', 'river']) {
dest.searchParams.set(name, '1');
}
if (scene === 'showcase-shadows' || scene === 'showcase-reflections') dest.searchParams.set('castshadows', '1');
dest.searchParams.set('clouds', 'clear');
dest.searchParams.set('light', light);
if (scene === 'showcase-reflections') {
dest.searchParams.set('compactGeometry', '1');
dest.searchParams.set('coastReflection', '1');
}
} else if (scene === 'coast') {
for (const name of ['world', 'sky', 'wind', 'waves']) dest.searchParams.set(name, '1');
if (sky !== 'off') dest.searchParams.set('clouds', sky === 'clouds' ? 'clear' : 'overcast');
if (light === 'dusk') {
dest.searchParams.set('daylight', '1');
dest.searchParams.set('light', 'dusk');
}
if (river === '1') dest.searchParams.set('river', '1');
if (inspect === '1') dest.searchParams.set('inspect', '1');
} else if (scene === 'roofs' || scene === 'trail') dest.searchParams.set(scene, '1');
if (detail === 'efficient') dest.searchParams.set('detail', detail);
if (seed !== DEFAULT_SCENE_SEED) dest.searchParams.set('seed', String(seed));
return dest;
}

function sceneSetupUrl(params, location) {
const canonical = readScenePreset(params);
const url = new URL('./scene-lab.html', location);
for (const key of presetFields) url.searchParams.set(key, String(canonical[key]));
return url;
}
return {DEFAULT_SCENE_SEED,parseSceneSeed,seedFromSearch,scenes,isShowcaseScene,isStreamingScene,readScenePreset,readSavedScenePreset,readSceneLabPreset,sceneViewerUrl,sceneSetupUrl};
};
m[36]=()=>{

const {terrainY}=load(61);

const FACADE_ATTR_SCALE = 8192;

const FACADE_MATERIAL_MODEL = Object.freeze({
kind: 'lot-local-procedural-settlement-facades',
patterns: Object.freeze(['plaster-framed-bays', 'coursed-stone-lintels', 'coastal-clapboard-shutters']),
attributeFormat: '4xINT16 (gl.SHORT, 8 bytes/vertex, scale 8192; w = 4-bit layout | 9-bit dusk occupancy mask <= 8187)',
derivativeSpec: 'GLSL ES 3.00 §§3.10.2 & 8.9 (unconditional uniform control flow at top of main())',
filterReferenceUrl: 'https://developer.nvidia.com/gpugems/gpugems/part-iv-image-processing/chapter-25-fast-filter-width-estimates-texture-maps',
extraDraws: 0,
extraTextures: 0,
extraPerFrameAllocations: 0,
idleAnimation: false,
pointLights: false,
randomFlicker: false,
});

function deterministicHash(index) {
let h = (Math.imul(index + 1, 2654435761) >>> 0);
h ^= h >>> 16;
h = Math.imul(h, 2246822519) >>> 0;
h ^= h >>> 13;
return (h >>> 0) / 4294967296;
}

function chooseFacadePattern(prop, propIndex) {
if (prop.massing === 'tower') return 1; // coursed stone masonry
if (prop.massing === 'shed') return 2;  // coastal clapboard
if (prop.massing === 'hall') return (propIndex % 2 === 0) ? 1 : 0;
return (propIndex % 3 === 0) ? 2 : 0;   // cottage: plaster or clapboard
}

function packFacadeInt16(value) {
const clamped = Math.max(-3.999, Math.min(3.999, value));
return Math.round(clamped * FACADE_ATTR_SCALE);
}

function computeLegacyDuskOccupancyMask(stylePackFloat64) {
const fStyle = Math.fround(stylePackFloat64);
const fLitSeed = Math.fround(Math.fround(fStyle - Math.floor(fStyle)) * 2.0);
const cSeed = Math.fround(13.71);
const cBay = Math.fround(0.371);
const cStory = Math.fround(0.529);
const threshold = Math.fround(0.30);
let mask = 0;
for (let storyIdx = 0; storyIdx < 3; storyIdx += 1) {
for (let bayIdx = 0; bayIdx < 3; bayIdx += 1) {
const term0 = Math.fround(fLitSeed * cSeed);
const term1 = Math.fround(bayIdx * cBay);
const term2 = Math.fround(storyIdx * cStory);
const raw = Math.fround(Math.fround(term0 + term1) + term2);
const bayHash = Math.fround(raw - Math.floor(raw));
if (bayHash > threshold) {
mask |= (1 << (storyIdx * 3 + bayIdx));
}
}
}
return mask;
}

function addSettlementControlWithFacades(terrain, props) {
const terrainVertCount = terrain.vertices.length / 4;
const vertices = [...terrain.vertices];
const indices = [...terrain.indices];
const facadeUv = [];
for (let i = 0; i < terrainVertCount; i += 1) {
facadeUv.push(0, 0, -FACADE_ATTR_SCALE, 0);
}

for (let propIdx = 0; propIdx < props.length; propIdx += 1) {
const p = props[propIdx];
const a = p.rotationY, c = Math.cos(a), s = Math.sin(a);
const bottom = terrainY(p.ground.min) - 0.003;
const top = p.baseY + p.height;
const eaveY = p.roof === 'flat' ? top : p.baseY + 0.70 * p.height;
const wallH = Math.max(eaveY - p.baseY, 0.004);
const vBottom = (bottom - p.baseY) / wallH;
const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

const pattern = chooseFacadePattern(p, propIdx);
const litSeed = deterministicHash(propIdx) * 0.49; // packed in [0, 0.49]
const stylePack = pattern + litSeed;
const occMask = computeLegacyDuskOccupancyMask(stylePack);
const stories = Math.max(1, Math.min(3, Math.round(p.floors ?? 1)));

const pushVert = (x, y, z, roof, fu, fv, fStyle, fLayout) => {
const wx = x * p.width;
const wz = z * p.depth;
vertices.push(p.x + wx * c + wz * s, y, p.z - wx * s + wz * c, 2 + p.palette + (roof ? 8 : 0));
facadeUv.push(
packFacadeInt16(fu),
packFacadeInt16(fv),
fStyle < 0 ? -FACADE_ATTR_SCALE : packFacadeInt16(fStyle),
fLayout | 0,
);
return vertices.length / 4 - 1;
};
const face = (i, j, k) => indices.push(i, j, k);
const quad = (i, j, k, l) => { face(i, j, k); face(i, k, l); };

for (let i = 0; i < 4; i += 1) {
const j = (i + 1) % 4;
const wallW = (i % 2 === 0) ? p.width : p.depth;
const bays = Math.max(1, Math.min(3, Math.round(wallW / 0.011)));
const layoutPack = (bays + (stories - 1) * 4) | (occMask << 4);
const [x0, z0] = corners[i];
const [x1, z1] = corners[j];
const v0 = pushVert(x0, bottom, z0, false, 0, vBottom, stylePack, layoutPack);
const v1 = pushVert(x1, bottom, z1, false, 1, vBottom, stylePack, layoutPack);
const v2 = pushVert(x1, eaveY, z1, false, 1, 1, stylePack, layoutPack);
const v3 = pushVert(x0, eaveY, z0, false, 0, 1, stylePack, layoutPack);
quad(v0, v1, v2, v3);
}

const roof = corners.map(([x, z]) => pushVert(x, eaveY, z, true, 0, 0, -1, 0));
if (p.roof === 'flat') {
quad(roof[0], roof[3], roof[2], roof[1]);
} else if (p.roof === 'pyramid') {
const peak = pushVert(0, top, 0, true, 0, 0, -1, 0);
for (let i = 0; i < 4; i += 1) face(roof[i], roof[(i + 1) % 4], peak);
} else if (p.roof === 'hip') {
const ra = pushVert(-0.25, top, 0, true, 0, 0, -1, 0);
const rb = pushVert(0.25, top, 0, true, 0, 0, -1, 0);
quad(roof[0], roof[1], rb, ra); face(roof[1], roof[2], rb);
quad(roof[2], roof[3], ra, rb); face(roof[3], roof[0], ra);
} else {
const ra = pushVert(-0.5, top, 0, true, 0, 0, -1, 0);
const rb = pushVert(0.5, top, 0, true, 0, 0, -1, 0);
quad(roof[0], roof[1], rb, ra); face(roof[1], roof[2], rb);
quad(roof[2], roof[3], ra, rb); face(roof[3], roof[0], ra);
}
}

const totalVertices = vertices.length / 4;
if (totalVertices > 65536) {
throw new RangeError('Facade settlement exceeds 16-bit geometry bound.');
}

const extraWallVertices = props.length * 8;
const extraVertexBytes = extraWallVertices * 16;
const facadeUvTyped = Int16Array.from(facadeUv);
const facadeAttrBytes = facadeUvTyped.byteLength;

return {
vertices: Float32Array.from(vertices),
indices: Uint16Array.from(indices),
facadeUv: facadeUvTyped,
stats: Object.freeze({
terrainVertices: terrainVertCount,
buildingCount: props.length,
totalVertices,
extraWallVertices,
extraVertexBytes,
facadeAttrBytes,
totalExtraStaticBytes: extraVertexBytes + facadeAttrBytes,
attributeBytesPerVertex: 8,
extraIndices: 0,
extraTriangles: 0,
extraDraws: 0,
}),
};
}

const FACADE_MATERIAL_GLSL = `
struct FacadeSurface {
  vec3 albedo;
  vec3 emissive;
};

FacadeSurface evaluateCoastalFacade(vec4 fData, int fLayout, vec2 fw, vec3 baseWall, bool isDusk) {
  float u = clamp(fData.x, 0.0, 1.0);
  float v = fData.y;
  float pattern = floor(fData.z + 0.001);
  float litSeed = fract(fData.z) * 2.0;
  int layoutBits = fLayout & 15;
  float bays = max(1.0, float(layoutBits & 3));
  float stories = max(1.0, float((layoutBits >> 2) + 1));
  int occMask = fLayout >> 4;

  // Screen-footprint attenuation from derivatives precomputed in uniform control flow.
  float fwMax = max(fw.x, fw.y);
  float wFine = 1.0 - smoothstep(0.05, 0.18, fwMax);
  float wWindow = 1.0 - smoothstep(0.14, 0.42, fwMax);
  float aaU = max(fw.x * 1.15, 0.012);
  float aaV = max(fw.y * 1.15, 0.012);

  vec3 wall = baseWall;
  vec3 trimCol = mix(baseWall * 1.18, vec3(0.92, 0.89, 0.82), 0.45);
  vec3 plinthCol = mix(baseWall * 0.55, vec3(0.36, 0.34, 0.32), 0.65);

  // Foundation skirt below lot floor (v <= 0) & stone plinth band.
  float plinthHeight = (pattern > 0.5 && pattern < 1.5) ? 0.23 : 0.16;
  float plinthMask = 1.0 - smoothstep(plinthHeight - aaV, plinthHeight + aaV, v);
  wall = mix(wall, plinthCol, plinthMask * (0.85 * wWindow + 0.15));

  // Pattern-specific wall texture (all derivative-filtered via wFine).
  if (pattern < 0.5) {
    // 0: Plaster / stucco with soft vertical limewash modulation & eave cornice.
    float wash = sin(u * 18.84955 + litSeed * 6.28318) * cos(v * 12.56637) * 0.032 * wFine;
    wall = clamp(wall + vec3(wash, wash * 0.9, wash * 0.75), 0.0, 1.0);
    float cornice = smoothstep(0.89 - aaV, 0.89 + aaV, v);
    wall = mix(wall, trimCol, cornice * 0.65 * wWindow);
  } else if (pattern < 1.5) {
    // 1: Coursed stone masonry with mortar joints & timber lintel band.
    float courseY = v * (stories * 5.0 + 3.0);
    float row = floor(courseY);
    float rowF = fract(courseY);
    float colF = fract(u * (bays * 2.5 + 1.5) + mod(row, 2.0) * 0.5);
    float mortar = max(
      1.0 - smoothstep(0.04, 0.14, min(rowF, 1.0 - rowF)),
      1.0 - smoothstep(0.03, 0.11, min(colF, 1.0 - colF))
    );
    float stoneTint = (fract(sin(row * 19.3 + floor(u * 6.0) * 7.1 + litSeed * 11.0) * 43758.5) - 0.5) * 0.10;
    vec3 stoneBase = mix(wall, vec3(0.56, 0.53, 0.48), 0.32 * wWindow);
    wall = mix(stoneBase + vec3(stoneTint * wFine), stoneBase * 0.74, mortar * 0.55 * wFine);
    float lintel = smoothstep(0.84 - aaV, 0.84 + aaV, v) * (1.0 - smoothstep(0.92 - aaV, 0.92 + aaV, v));
    wall = mix(wall, vec3(0.32, 0.22, 0.15), lintel * 0.72 * wWindow);
  } else {
    // 2: Coastal horizontal clapboard siding with corner boards.
    float plank = fract(v * (stories * 7.0 + 5.0));
    float shadowLine = 1.0 - smoothstep(0.05, 0.20, plank);
    wall = mix(wall * (1.0 + 0.04 * (plank - 0.5) * wFine), wall * 0.76, shadowLine * 0.48 * wFine);
    float cornerBoard = max(
      1.0 - smoothstep(0.075 - aaU, 0.075 + aaU, u),
      smoothstep(0.925 - aaU, 0.925 + aaU, u)
    );
    wall = mix(wall, trimCol, cornerBoard * 0.75 * wWindow);
  }

  // Deterministic lot-local window bays (only above plinth and below eave).
  vec3 emissive = vec3(0.0);
  if (v > plinthHeight && v < 0.92) {
    float uSpan = (u - 0.10) / 0.80;
    float vSpan = (v - (plinthHeight + 0.03)) / max(0.87 - (plinthHeight + 0.03), 0.15);
    if (uSpan > 0.0 && uSpan < 1.0 && vSpan > 0.0 && vSpan < 1.0) {
      float bayCoord = uSpan * bays;
      float storyCoord = vSpan * stories;
      int bayIdx = clamp(int(floor(bayCoord)), 0, 2);
      int storyIdx = clamp(int(floor(storyCoord)), 0, 2);
      float bu = fract(bayCoord);
      float bv = fract(storyCoord);

      float winHalfW = (pattern > 0.5 && pattern < 1.5) ? 0.21 : 0.25;
      float winHalfH = 0.29;
      float dx = abs(bu - 0.5);
      float dy = abs(bv - 0.52);

      float aaBu = aaU * bays * 1.25;
      float aaBv = aaV * stories * 1.25;
      float glassMask = (1.0 - smoothstep(winHalfW - aaBu, winHalfW + aaBu, dx))
                      * (1.0 - smoothstep(winHalfH - aaBv, winHalfH + aaBv, dy));
      float frameOuter = (1.0 - smoothstep(winHalfW + 0.065 - aaBu, winHalfW + 0.065 + aaBu, dx))
                       * (1.0 - smoothstep(winHalfH + 0.075 - aaBv, winHalfH + 0.075 + aaBv, dy));
      float frameMask = max(0.0, frameOuter - glassMask);

      // Shutters on pattern 2 (coastal clapboard) flanking each window.
      if (pattern > 1.5) {
        float shutterX = smoothstep(winHalfW + 0.04 - aaBu, winHalfW + 0.04 + aaBu, dx)
                       * (1.0 - smoothstep(winHalfW + 0.17 - aaBu, winHalfW + 0.17 + aaBu, dx));
        float shutterY = 1.0 - smoothstep(winHalfH + 0.04 - aaBv, winHalfH + 0.04 + aaBv, dy);
        vec3 shutterCol = mix(vec3(0.18, 0.30, 0.34), vec3(0.32, 0.22, 0.18), step(0.5, litSeed));
        wall = mix(wall, shutterCol, shutterX * shutterY * 0.78 * wWindow);
      }

      wall = mix(wall, trimCol, frameMask * 0.80 * wWindow);

      // Fine cross-mullion inside window pane.
      float mullion = max(
        1.0 - smoothstep(0.025, 0.065, abs(bu - 0.5)),
        1.0 - smoothstep(0.028, 0.070, abs(bv - 0.52))
      ) * glassMask * wFine;

      // Exact discrete dusk occupancy from precomputed 9-bit mask (no seed requantization drift).
      int bitIdx = storyIdx * 3 + bayIdx;
      bool isLit = isDusk && (((occMask >> bitIdx) & 1) != 0);

      vec3 dayGlass = mix(vec3(0.13, 0.19, 0.26), vec3(0.24, 0.33, 0.40), clamp(bv, 0.0, 1.0));
      vec3 duskUnlitGlass = vec3(0.07, 0.09, 0.16);
      vec3 duskLitGlow = mix(vec3(0.98, 0.68, 0.28), vec3(1.00, 0.84, 0.48), clamp(1.0 - dy * 2.2, 0.0, 1.0));

      vec3 paneBase = isDusk ? duskUnlitGlass : dayGlass;
      wall = mix(wall, paneBase, glassMask * 0.92 * wWindow);
      wall = mix(wall, trimCol * 0.85, mullion * 0.70);

      if (isLit) {
        emissive = duskLitGlow * (glassMask * (1.0 - mullion * 0.65) * 0.92 * wWindow);
      }
    }
  }

  FacadeSurface outSurf;
  outSurf.albedo = clamp(wall, 0.0, 1.0);
  outSurf.emissive = emissive;
  return outSurf;
}
`;

const FACADE_U_BIT = 8192;

function packFacadeEndpointPayload(attributes) {
if (!(attributes instanceof Int16Array) || attributes.length % 4 !== 0)
throw new TypeError('Expected four packed facade lanes per vertex.');
const packed = new Int16Array(attributes.length / 4 * 3);
for (let i=0, j=0; i<attributes.length; i+=4, j+=3) {
const u=attributes[i], layout=attributes[i+3];
if ((u!==0 && u!==FACADE_ATTR_SCALE) || layout<0 || layout>=FACADE_U_BIT)
throw new RangeError('Facade endpoint or layout cannot be packed losslessly.');
packed[j]=attributes[i+1];
packed[j+1]=attributes[i+2];
packed[j+2]=layout | (u===FACADE_ATTR_SCALE ? FACADE_U_BIT : 0);
}
return packed;
}

function injectFacadeMaterialShaders(vertSource, fragSource, { packedEndpoint = false } = {}) {
if (typeof vertSource !== 'string' || !vertSource.includes('layout(location=0) in vec4 v;')) {
throw new Error('Facade vertex injection requires the control vertex shader.');
}
const vert = vertSource
.replace(
'layout(location=0) in vec4 v;',
packedEndpoint
? 'layout(location=0) in vec4 v;\nlayout(location=1) in vec3 aFacade;'
: 'layout(location=0) in vec4 v;\nlayout(location=1) in vec4 aFacade;',
)
.replace(
'out vec3 point; out float elevation; out float depth;',
'out vec3 point; out float elevation; out float depth;\nout vec4 vFacade;\nflat out highp int vFacadeLayout;',
)
.replace(
'point=v.xyz; elevation=v.w;',
packedEndpoint
? 'point=v.xyz; elevation=v.w; int bits=int(aFacade.z); vFacadeLayout=bits & 8191; vFacade=vec4(float((bits >> 13) & 1),aFacade.x*.0001220703125,aFacade.y*.0001220703125,float(vFacadeLayout));'
: 'point=v.xyz; elevation=v.w; vFacade=aFacade*vec4(.0001220703125,.0001220703125,.0001220703125,1.); vFacadeLayout=int(aFacade.w);',
);

if (typeof fragSource !== 'string' || !fragSource.includes('void main(){')) {
throw new Error('Facade fragment injection requires a valid fragment shader.');
}

let frag = fragSource
.replace(
'out vec4 color;',
'in vec4 vFacade;\nflat in highp int vFacadeLayout;\nout vec4 color;',
)
.replace(
'void main(){',
`${FACADE_MATERIAL_GLSL}\nvoid main(){\n  vec2 uFacadeFw=vec2(length(vec2(dFdx(vFacade.x),dFdy(vFacade.x))),length(vec2(dFdx(vFacade.y),dFdy(vFacade.y))));`,
);

const controlBuildingAnchor =
'result=uDaylightActive?(bBase*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(normal,uDaylightSunDir))*.82))):(bBase*lambert);';
const atmoBuildingAnchor =
'result=atmoShadeSurface(bAlbedo,normal);';

if (frag.includes(controlBuildingAnchor)) {
frag = frag.replace(
controlBuildingAnchor,
`if(!roof && vFacade.z>=0.){
      FacadeSurface fs=evaluateCoastalFacade(vFacade,vFacadeLayout,uFacadeFw,bBase,uDaylightActive);
      vec3 litWall=uDaylightActive?(fs.albedo*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(normal,uDaylightSunDir))*.82))):(fs.albedo*lambert);
      result=clamp(litWall+fs.emissive,0.,1.);
    }else{
      ${controlBuildingAnchor}
    }`,
);
return { vert, frag };
}

if (frag.includes(atmoBuildingAnchor)) {
frag = frag.replace(
atmoBuildingAnchor,
`if(!roof && vFacade.z>=0.){
      FacadeSurface fs=evaluateCoastalFacade(vFacade,vFacadeLayout,uFacadeFw,bAlbedo,false);
      result=atmoShadeSurface(fs.albedo,normal);
    }else{
      ${atmoBuildingAnchor}
    }`,
);
return { vert, frag };
}

throw new Error('Facade fragment injection could not locate building shading anchor.');
}
return {FACADE_ATTR_SCALE,FACADE_MATERIAL_MODEL,computeLegacyDuskOccupancyMask,addSettlementControlWithFacades,FACADE_MATERIAL_GLSL,packFacadeEndpointPayload,injectFacadeMaterialShaders};
};
m[37]=()=>{
const CLOUD_SHADE_PERIOD = 16;

const TAU = Math.PI * 2;
const fract = x => x - Math.floor(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const smoothstep = (lo, hi, x) => {
const t = clamp((x - lo) / (hi - lo), 0, 1);
return t * t * (3 - 2 * t);
};

function cloudShadowFactor(worldX, worldZ) {
const w1 = Math.cos(TAU * fract((worldX * 5 + worldZ * 3) / CLOUD_SHADE_PERIOD + 0.42));
const w2 = Math.cos(TAU * fract((worldX * -3 + worldZ * 7) / CLOUD_SHADE_PERIOD + 0.18));
const w3 = Math.cos(TAU * fract((worldX * 9 + worldZ * -6) / CLOUD_SHADE_PERIOD + 0.61));
const raw = 0.52 * w1 + 0.32 * w2 + 0.16 * w3;
return smoothstep(-0.28, 0.34, raw);
}

function evaluateCloudLightGain(shade, sunDot, ambientWeight = 0.57, directWeight = 0.43) {
const directScale = 1.24 + (0.14 - 1.24) * shade;
const ambR = 1.04 + (0.76 - 1.04) * shade;
const ambG = 1.01 + (0.84 - 1.01) * shade;
const ambB = 0.95 + (0.98 - 0.95) * shade;
const dirR = 1.05 + (0.86 - 1.05) * shade;
const dirG = 1.01 + (0.92 - 1.01) * shade;
const dirB = 0.93 + (1.00 - 0.93) * shade;
const sun = Math.max(0, sunDot);
return [
ambientWeight * ambR + directWeight * sun * directScale * dirR,
ambientWeight * ambG + directWeight * sun * directScale * dirG,
ambientWeight * ambB + directWeight * sun * directScale * dirB,
];
}

const cloudShadeGLSL = `float cloudShadowFactor(vec2 p){
  float w1=cos(6.28318530718*fract(dot(p,vec2(5.,3.))/${CLOUD_SHADE_PERIOD}.+.42));
  float w2=cos(6.28318530718*fract(dot(p,vec2(-3.,7.))/${CLOUD_SHADE_PERIOD}.+.18));
  float w3=cos(6.28318530718*fract(dot(p,vec2(9.,-6.))/${CLOUD_SHADE_PERIOD}.+.61));
  return smoothstep(-.28,.34,.52*w1+.32*w2+.16*w3);
}
vec3 cloudAttenuatedLight(float shade,float sunDot,float ambW,float dirW){
  float directScale=mix(1.24,.14,shade);
  vec3 ambTint=mix(vec3(1.04,1.01,.95),vec3(.76,.84,.98),shade);
  vec3 dirTint=mix(vec3(1.05,1.01,.93),vec3(.86,.92,1.),shade);
  return ambW*ambTint+(dirW*max(0.,sunDot)*directScale)*dirTint;
}`;
return {CLOUD_SHADE_PERIOD,cloudShadowFactor,evaluateCloudLightGain,cloudShadeGLSL};
};
m[38]=()=>{
const duskAirGLSL = `
vec3 applyDuskAir(vec3 surface, vec3 ray, float travel, float eyeY, float pointY) {
  float lowerDensity = exp(-2.25 * max(0., mix(eyeY, pointY, .25)));
  float upperDensity = exp(-2.25 * max(0., mix(eyeY, pointY, .75)));
  float opticalDepth = max(travel - .95, 0.) * (.16 + .46 * (lowerDensity + upperDensity));
  float amount = min(.59, 1. - exp(-opticalDepth));
  float facing = max(0., dot(ray / max(travel, .001), streamSun));
  vec3 airTint = mix(streamFog, mix(streamFog, streamSunColor, .24), facing * facing);
  return mix(surface, airTint, amount);
}
`;
return {duskAirGLSL};
};
m[39]=()=>{
const {duskAirGLSL}=load(38);
const {terrainControlShaders}=load(15);
const {worldTileHeightAt}=load(1);
const {sampleIndexedVegetationFootprint}=load(53);
const {VEGETATION_TEMPLATES}=load(56);

const {selectBiomeGrove}=load(48);
const {groveWindVertexGLSL}=load(40);
const {CLOUD_SHADE_PERIOD, cloudShadeGLSL}=load(37);
const {valleyMistGLSL}=load(44);
const {fadeVisibleXZPrefix}=load(17);
const {createWebGL2Program}=load(18);

const treesPerTile = 6;
const stride = 8;
const STREAMED_TREE_LIMIT = 9 * treesPerTile;
const STREAMED_TREE_FADE_END = .84;

function fadeVisibleForestPrefix(packed,count,anchorX,anchorZ,lookX,lookZ) {
return fadeVisibleXZPrefix(packed,count,anchorX,anchorZ,lookX,lookZ,stride,STREAMED_TREE_FADE_END,.0001);
}

const placementGrid = [[6,6],[16,6],[26,6],[6,22],[16,22],[26,22]];
const trunk = VEGETATION_TEMPLATES.trunk;
const ring = Array.from({length:6}, (_,i)=>[trunk.vertices[i*3],trunk.vertices[i*3+2]]);
function random(seed,x,z,index){
let value=seed^Math.imul(x,0x9e3779b1)^Math.imul(z,0x85ebca77)^Math.imul(index+1,0xc2b2ae3d);
value=Math.imul(value^(value>>>16),0x7feb352d);
value=Math.imul(value^(value>>>15),0x846ca68b);
return ((value^(value>>>16))>>>0)/0x100000000;
}

function buildStreamedGrove(seed, tile, excludePoint = null) {
const {vertexOrigin:[tx,tz]}=tile;
const records=[];
for (let i=0;i<placementGrid.length;i++){
const [gx,gz]=placementGrid[i];
const x=(gx+2*Math.floor(random(seed,tx,tz,i*4)*3)-2)/32;
const z=(gz+2*Math.floor(random(seed,tx,tz,i*4+1)*3)-2)/32;
if(worldTileHeightAt(seed,tx+x,tz+z)<.16)continue;
if(excludePoint && excludePoint(tx+x,tz+z))continue;
let dry=true;
for(let dz=-2;dz<=2&&dry;dz++)for(let dx=-2;dx<=2&&dry;dx++)
dry=worldTileHeightAt(seed,tx+x+dx/32,tz+z+dz/32)>.10;
if(!dry)continue;
const size=random(seed,tx,tz,i*4+2), yaw=random(seed,tx,tz,i*4+3)*Math.PI*2;
const radius=Math.fround(.053+.028*size), height=Math.fround(.14+.085*size);
const c=Math.fround(Math.cos(yaw)), s=Math.fround(Math.sin(yaw));
const footprint=ring.map(([px,pz])=>({
x:x+radius*(c*px+s*pz), z:z+radius*(-s*px+c*pz),
}));
const ground=sampleIndexedVegetationFootprint(tile,{x,z},footprint);
const base=Math.min(ground.height+trunk.vertices[1]*height,ground.minimum-1e-6);
records.push(x,ground.height,z,base,radius,height,c,s);
}
return Float32Array.from(records);
}

const vertex=terrainControlShaders()[0]
.replace('layout(location=0) in vec4 v;',`
layout(location=0) in vec3 templateVertex;
layout(location=1) in vec4 root;
layout(location=2) in vec4 shape;
uniform vec2 forestAnchor;
uniform bool trunk;
`)
.replace('void main(){',`void main(){
  vec3 center=root.xyz-vec3(forestAnchor.x,0.,forestAnchor.y);
  vec2 separation=abs(center.xz-lookAt.xz);
  float fade=1.-smoothstep(.52,${STREAMED_TREE_FADE_END},max(separation.x,separation.y));
  if(fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=templateVertex*vec3(shape.x,shape.y,shape.x)*fade;
  vec4 v=vec4(center+vec3(shape.z*p.x+shape.w*p.z,p.y,-shape.w*p.x+shape.z*p.z),shape.z);
  if(trunk&&templateVertex.y<0.)v.y=root.w;`);
const fragment=`#version 300 es
precision highp float;
in vec3 point;
in float elevation;
in float depth;
uniform vec3 eye;
uniform bool trunk;
out vec4 color;
void main(){
  vec3 n=normalize(cross(dFdx(point),dFdy(point)));
  if(!gl_FrontFacing)n=-n;
  vec3 albedo=trunk ? vec3(.31,.20,.115) :
    mix(vec3(.095,.24,.145),vec3(.27,.40,.18),.5+.5*elevation);
  float light=.55+.45*max(0.,dot(n,normalize(vec3(-.55,1.,.35))));
  float travel=max(length(point-eye)-.55,0.);
  float fog=min(.72,1.-exp(-travel*.65*exp(-1.7*max((eye.y+point.y)*.5,0.))));
  color=vec4(mix(albedo*light,vec3(.37,.54,.62),fog),1.);
}`;

function createStreamedForest(gl, seed, origin, dusk = null, atmosphericDepth = false, biomeAware = false, wind = false, cloudShade = false, excludePoint = null, valleyMist = false) {
if (cloudShade && (dusk || wind)) throw new RangeError('Forest cloud shade requires static daylight');
let forestVertex = wind ? vertex
.replace('uniform bool trunk;', 'uniform bool trunk;\n' + groveWindVertexGLSL)
.replace('if(trunk&&templateVertex.y<0.)v.y=root.w;', 'if(trunk&&templateVertex.y<0.)v.y=root.w;\n  v.xyz+=applyGroveWind(templateVertex,root,shape,fade,trunk);') : vertex;
if (cloudShade) {
const ox = origin[0] & (CLOUD_SHADE_PERIOD - 1);
const oz = origin[1] & (CLOUD_SHADE_PERIOD - 1);
forestVertex = forestVertex
.replace('uniform bool trunk;', 'uniform bool trunk;\nout highp vec2 cloudPos;')
.replace('if(trunk&&templateVertex.y<0.)v.y=root.w;', `if(trunk&&templateVertex.y<0.)v.y=root.w;\n  cloudPos=root.xz+vec2(shape.z*p.x+shape.w*p.z,-shape.w*p.x+shape.z*p.z)+vec2(${ox}.,${oz}.);`);
}
let forestFragment = dusk ? fragment
.replace('uniform bool trunk;', 'uniform bool trunk;\nuniform vec3 streamSun,streamSunColor,streamAmbient,streamFog;')
.replace('float light=.55+.45*max(0.,dot(n,normalize(vec3(-.55,1.,.35))));',
'vec3 light=min(vec3(1.16), .45 + streamAmbient + .28*max(0.,dot(n,streamSun))*streamSunColor);')
.replace('mix(albedo*light,vec3(.37,.54,.62),fog)', 'mix(albedo*light,streamFog,fog)') : fragment;
if (dusk && atmosphericDepth) forestFragment=forestFragment
.replace('void main(){', duskAirGLSL + 'void main(){')
.replace('color=vec4(mix(albedo*light,streamFog,fog),1.);', `
      vec3 ray=point-eye;
      vec3 sky=applyDuskAir(albedo*light,ray,length(ray),eye.y,point.y);
      color=vec4(mix(mix(albedo*light,streamFog,fog),sky,smoothstep(.03,.15,point.y)),1.);
    `);
if (cloudShade) forestFragment = forestFragment
.replace('void main(){', 'in highp vec2 cloudPos;\n' + cloudShadeGLSL + '\nvoid main(){')
.replace('float light=.55+.45*max(0.,dot(n,normalize(vec3(-.55,1.,.35))));',
'vec3 light=cloudAttenuatedLight(cloudShadowFactor(cloudPos),dot(n,normalize(vec3(-.55,1.,.35))),.55,.45);');
if (valleyMist) forestFragment = forestFragment
.replace('void main(){', valleyMistGLSL + '\nvoid main(){')
.replace(/\}\s*$/, '\n  color.rgb = applyValleyMist(color.rgb, eye, point);\n}');
const programHandle = createWebGL2Program(gl, {
vertexSource: forestVertex,
fragmentSource: forestFragment,
label: 'streamed-forest',
uniforms: [
'eye', 'lookAt', 'aspect', 'forestAnchor', 'trunk',
...(wind ? ['windPhase'] : []),
...(dusk ? ['streamSun', 'streamSunColor', 'streamAmbient', 'streamFog'] : []),
],
});
const buffers=[],groups=[];
const arrays=[];
const packed=new Float32Array(STREAMED_TREE_LIMIT*stride);
let count=0,submitted=0,uploads=0,bytes=packed.byteLength,failed=false,disposed=false;
function dispose(){
if(disposed)return;
disposed=true;
count=submitted=0;
if(!gl.isContextLost()){
for(const array of arrays)gl.deleteVertexArray(array);
for(const buffer of buffers)gl.deleteBuffer(buffer);
}
programHandle.dispose();
}
function upload(target,data){
const buffer=gl.createBuffer();
if(!buffer)throw new Error('Could not allocate streamed forest buffer');
buffers.push(buffer);
gl.bindBuffer(target,buffer);
gl.bufferData(target,data,typeof data==='number'?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
return buffer;
}
try{
const instances=upload(gl.ARRAY_BUFFER,packed.byteLength);
for(const [isTrunk,mesh] of [[true,trunk],[false,VEGETATION_TEMPLATES.pine]]){
const vao=gl.createVertexArray();
if(!vao)throw new Error('Could not allocate streamed forest VAO');
arrays.push(vao);
gl.bindVertexArray(vao);
upload(gl.ARRAY_BUFFER,mesh.vertices);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
upload(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);
gl.bindBuffer(gl.ARRAY_BUFFER,instances);
for(const location of [1,2]){
gl.enableVertexAttribArray(location);
gl.vertexAttribPointer(location,4,gl.FLOAT,false,stride*4,(location-1)*16);
gl.vertexAttribDivisor(location,1);
}
groups.push({isTrunk,vao,count:mesh.indices.length});
bytes+=mesh.vertices.byteLength+mesh.indices.byteLength;
}
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER,null);
if(gl.getError()!==gl.NO_ERROR)throw new Error('Streamed forest setup failed');
const u=programHandle.uniforms;
return {
prepare(tile){
const grove=buildStreamedGrove(seed,tile,excludePoint);
return biomeAware ? selectBiomeGrove(seed,...tile.vertexOrigin,grove) : grove;
},
publish(tiles){
if(disposed||gl.isContextLost())return;
let end=0;
for(const {origin:tileOrigin,grove} of tiles){
if(end+grove.length>packed.length)throw new Error('Streamed forest exceeds its instance limit');
packed.set(grove,end);
for(let i=end;i<end+grove.length;i+=stride){
packed[i]+=tileOrigin[0]-origin[0];
packed[i+2]+=tileOrigin[1]-origin[1];
}
end+=grove.length;
}
count=submitted=0;
failed=false;
if(end){
gl.bindBuffer(gl.ARRAY_BUFFER,instances);
gl.bufferSubData(gl.ARRAY_BUFFER,0,packed.subarray(0,end));
gl.bindBuffer(gl.ARRAY_BUFFER,null);
failed=gl.getError()!==gl.NO_ERROR;
if(!failed){count=end/stride;uploads++;}
}
},
draw(anchor,eye,target,aspect,windPhase=0){
submitted=0;
if(!count||disposed||!programHandle.isOwnedBy(gl))return;
const ax=anchor[0]-origin[0],az=anchor[1]-origin[1];
const visiblePrefix=fadeVisibleForestPrefix(packed,count,ax,az,target[0],target[2]);
if(!visiblePrefix||!programHandle.use())return;
submitted=visiblePrefix;
if(dusk){
gl.uniform3fv(u.streamSun,dusk.sunDirection);
gl.uniform3fv(u.streamSunColor,dusk.sunColor);
gl.uniform3fv(u.streamAmbient,dusk.ambientColor);
gl.uniform3fv(u.streamFog,dusk.fogColor);
}
if(wind)gl.uniform1f(u.windPhase,windPhase);
gl.uniform3fv(u.eye,eye);
gl.uniform3fv(u.lookAt,target);
gl.uniform1f(u.aspect,aspect);
gl.uniform2f(u.forestAnchor,ax,az);
for(const group of groups){
gl.uniform1i(u.trunk,+group.isTrunk);
gl.bindVertexArray(group.vao);
gl.drawElementsInstanced(gl.TRIANGLES,group.count,gl.UNSIGNED_SHORT,0,submitted);
}
},
stats:()=>({forestTrees:count,forestDraws:submitted?groups.length:0,forestSubmittedTrees:submitted,forestUploads:uploads,
forestBytes:disposed?0:bytes,forestFailed:failed}),
dispose,
};
}catch(error){
dispose();
throw error;
}
}
return {STREAMED_TREE_LIMIT,STREAMED_TREE_FADE_END,fadeVisibleForestPrefix,buildStreamedGrove,createStreamedForest};
};
m[40]=()=>{
const GROVE_WIND_PERIOD = 4 * Math.PI;
const GROVE_WIND_SPEED = 1.65;

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

function createGroveWindClock() {
let phase = 0;
let lastMs = null;
return {
step(timestamp, active) {
if (!active) {
lastMs = null;
phase = 0;
return 0;
}
if (lastMs !== null && Number.isFinite(timestamp)) {
const dt = clamp(timestamp - lastMs, 0, 100) / 1000;
phase = (phase + dt * GROVE_WIND_SPEED) % GROVE_WIND_PERIOD;
}
if (Number.isFinite(timestamp)) lastMs = timestamp;
return phase;
},
pause() {
lastMs = null;
},
phase: () => phase,
};
}

function evaluateGroveWind({
rootX,
rootZ,
yawCos,
yawSin,
localX,
localY,
localZ,
radius,
height,
fade,
isTrunk,
phase,
}) {
if (isTrunk || fade <= 0 || localY <= 0.30) return [0, 0, 0];
const h = clamp((localY - 0.30) / 0.70, 0, 1);
const bendWeight = h * h;
const treePhase = 1.7 * yawCos + 2.3 * yawSin + 0.65 * Math.sin(rootX * 1.9 + rootZ * 2.3);
const worldWave = rootX * 1.75 + rootZ * 1.12;
const gust = 0.72 + 0.28 * Math.sin(0.5 * phase - worldWave * 0.42 + treePhase * 0.5);
const primary = Math.sin(phase - worldWave + treePhase) * gust;
const cross = 0.28 * Math.sin(phase + 1.15 - worldWave * 0.7 + treePhase * 1.3);
const bendAmp = 0.14 * height * fade * bendWeight;
let dx = bendAmp * (0.84 * primary - 0.54 * cross);
let dz = bendAmp * (0.54 * primary + 0.84 * cross);
const edge = Math.hypot(localX, localZ);
const flutter = Math.sin(2.0 * phase + treePhase * 2.0 + localX * 3.1 + localZ * 2.7);
const flutterAmp = 0.032 * radius * fade * edge * h;
dx += flutterAmp * (-0.54 * flutter);
dz += flutterAmp * (0.84 * flutter);
const dy = -0.35 * (dx * dx + dz * dz) / Math.max(height * fade, 0.05);
return [dx, dy, dz];
}

const groveWindVertexGLSL = `uniform float windPhase;
vec3 applyGroveWind(vec3 tv,vec4 rt,vec4 sh,float fd,bool isTrunk){
  if(isTrunk||fd<=0.||tv.y<=.30)return vec3(0.);
  float h=clamp((tv.y-.30)/.70,0.,1.);
  float bendWeight=h*h;
  float treePhase=1.7*sh.z+2.3*sh.w+.65*sin(rt.x*1.9+rt.z*2.3);
  float worldWave=rt.x*1.75+rt.z*1.12;
  float gust=.72+.28*sin(.5*windPhase-worldWave*.42+treePhase*.5);
  float primary=sin(windPhase-worldWave+treePhase)*gust;
  float cross=.28*sin(windPhase+1.15-worldWave*.7+treePhase*1.3);
  float bendAmp=.14*sh.y*fd*bendWeight;
  vec2 sway=bendAmp*vec2(.84*primary-.54*cross,.54*primary+.84*cross);
  float edge=length(tv.xz);
  float flutter=sin(2.*windPhase+treePhase*2.+tv.x*3.1+tv.z*2.7);
  sway+=(.032*sh.x*fd*edge*h)*vec2(-.54*flutter,.84*flutter);
  float dy=-.35*dot(sway,sway)/max(sh.y*fd,.05);
  return vec3(sway.x,dy,sway.y);
}`;
return {GROVE_WIND_PERIOD,GROVE_WIND_SPEED,createGroveWindClock,evaluateGroveWind,groveWindVertexGLSL};
};
m[41]=()=>{
const {uploadWindowMesh}=load(20);

const {terrainY}=load(61);
const {valleyMistGLSL}=load(44);
const {createWebGL2Program}=load(18);

const STREAMED_RIVER_MODEL = Object.freeze({
kind: 'bounded-corridor-carved-river-valley',
researchReference: 'Génevaux et al. (SIGGRAPH 2013, https://doi.org/10.1145/2461912.2461996) — channel graph first, bounded carving principle only',
stations: 96,
crossVertices: 5,
idleLoopWhenSettled: false,
});

function riverHash(seed, index) {
let n = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
n = Math.imul(n ^ (n >>> 16), 0x7feb352d) >>> 0;
n = Math.imul(n ^ (n >>> 15), 0x846ca68b) >>> 0;
return (((n ^ (n >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
}

function clamp(v, lo, hi) {
return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0, edge1, x) {
const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
return t * t * (3 - 2 * t);
}

function evalCatmullRom(points, u) {
const n = points.length - 1;
const scaled = clamp(u, 0, 1) * n;
const seg = Math.min(n - 1, Math.floor(scaled));
const t = scaled - seg;
const p0 = points[Math.max(0, seg - 1)];
const p1 = points[seg];
const p2 = points[Math.min(n, seg + 1)];
const p3 = points[Math.min(n, seg + 2)];
const t2 = t * t;
const t3 = t2 * t;
const x = 0.5 * (
(2 * p1[0])
+ (-p0[0] + p2[0]) * t
+ (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
+ (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
);
const z = 0.5 * (
(2 * p1[1])
+ (-p0[1] + p2[1]) * t
+ (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
+ (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
);
return [x, z];
}

function createStreamedRiverCorridor(seed, origin, sampleBaseHeight) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Array.isArray(origin) || origin.length !== 2 || !Number.isInteger(origin[0]) || !Number.isInteger(origin[1])) {
throw new RangeError('origin must be an integer [originX, originZ] pair');
}
if (typeof sampleBaseHeight !== 'function') {
throw new TypeError('sampleBaseHeight function is required');
}

const [ox, oz] = origin;
const jitter = (idx, scale) => riverHash(seed ^ 0x52495652, idx) * scale;

const control = [
[0.34 + jitter(0, 0.025), -0.44 + jitter(1, 0.02)],
[0.37 + jitter(2, 0.02), -0.14 + jitter(3, 0.02)],
[0.39 + jitter(4, 0.02), 0.16 + jitter(5, 0.02)],
[0.48 + jitter(6, 0.025), 0.48 + jitter(7, 0.02)],
[0.78 + jitter(8, 0.02), 0.64 + jitter(9, 0.02)],
[1.12 + jitter(10, 0.02), 0.64 + jitter(11, 0.02)],
[1.46, 0.63],
];

const count = STREAMED_RIVER_MODEL.stations;
const rawPts = [];
for (let i = 0; i <= count; i++) {
rawPts.push(evalCatmullRom(control, i / count));
}

const cumLen = new Float64Array(count + 1);
for (let i = 1; i <= count; i++) {
cumLen[i] = cumLen[i - 1] + Math.hypot(rawPts[i][0] - rawPts[i - 1][0], rawPts[i][1] - rawPts[i - 1][1]);
}
const totalLength = cumLen[count];

const xs = new Float64Array(count + 1);
const zs = new Float64Array(count + 1);
const txs = new Float64Array(count + 1);
const tzs = new Float64Array(count + 1);
const waterHalfWidth = new Float64Array(count + 1);
const bedHalfWidth = new Float64Array(count + 1);
const supportRadius = new Float64Array(count + 1);
const bankCeiling = new Float64Array(count + 1);
const sVals = new Float64Array(count + 1);

for (let i = 0; i <= count; i++) {
const s = i / count;
sVals[i] = s;
const targetDist = s * totalLength;
let seg = 0;
while (seg < count - 1 && cumLen[seg + 1] < targetDist) seg++;
const segLen = Math.max(1e-9, cumLen[seg + 1] - cumLen[seg]);
const frac = clamp((targetDist - cumLen[seg]) / segLen, 0, 1);
xs[i] = rawPts[seg][0] + (rawPts[seg + 1][0] - rawPts[seg][0]) * frac;
zs[i] = rawPts[seg][1] + (rawPts[seg + 1][1] - rawPts[seg][1]) * frac;
}

for (let i = 0; i <= count; i++) {
const prev = Math.max(0, i - 1);
const next = Math.min(count, i + 1);
const dx = xs[next] - xs[prev];
const dz = zs[next] - zs[prev];
const len = Math.hypot(dx, dz) || 1;
txs[i] = dx / len;
tzs[i] = dz / len;

const s = sVals[i];
const w = 0.044 + 0.028 * smoothstep(0.0, 1.0, s);
waterHalfWidth[i] = w;
bedHalfWidth[i] = w + 0.024;
supportRadius[i] = bedHalfWidth[i] + 0.095 + 0.025 * s;
}

for (let i = 0; i <= count; i++) {
const nx = -tzs[i];
const nz = txs[i];
const rOuter = supportRadius[i];
const rMid = bedHalfWidth[i] + 0.045;
let minBank = Infinity;
for (const side of [-1, 1]) {
for (const dist of [rMid, rOuter]) {
const h = sampleBaseHeight(seed, ox + xs[i] + nx * side * dist, oz + zs[i] + nz * side * dist);
if (h < minBank) minBank = h;
}
}
bankCeiling[i] = minBank;
}

const freeboard = 0.045;
const outletWaterH = 0.004;
const waterH = new Float64Array(count + 1);
const bedH = new Float64Array(count + 1);

const headCap = Math.min(0.24, Math.max(0.08, bankCeiling[0] - freeboard));
for (let i = 0; i <= count; i++) {
const s = sVals[i];
const ideal = headCap * (1 - s) * (1 - 0.15 * s) + outletWaterH * s;
const bankLimit = bankCeiling[i] > 0.02 ? bankCeiling[i] - freeboard : outletWaterH;
waterH[i] = Math.min(ideal, Math.max(outletWaterH, bankLimit));
}
waterH[count] = outletWaterH;

for (let i = 1; i <= count; i++) {
const maxNext = Math.max(outletWaterH, waterH[i - 1] - 0.0004);
if (waterH[i] > maxNext) waterH[i] = maxNext;
}
for (let pass = 0; pass < 3; pass++) {
for (let i = 1; i < count; i++) {
const avg = 0.5 * (waterH[i - 1] + waterH[i + 1]);
if (avg < waterH[i]) waterH[i] = Math.max(outletWaterH, avg);
}
for (let i = 1; i <= count; i++) {
if (waterH[i] > waterH[i - 1]) waterH[i] = waterH[i - 1];
}
}

for (let i = 0; i <= count; i++) {
const s = sVals[i];
const channelDepth = 0.052 + 0.012 * s;
bedH[i] = Math.max(0.0, waterH[i] - channelDepth);
}

let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (let i = 0; i <= count; i++) {
const r = supportRadius[i] + 0.02;
if (xs[i] - r < minX) minX = xs[i] - r;
if (xs[i] + r > maxX) maxX = xs[i] + r;
if (zs[i] - r < minZ) minZ = zs[i] - r;
if (zs[i] + r > maxZ) maxZ = zs[i] + r;
}

const crossedEdges = [];
for (let i = 1; i <= count; i++) {
const prevTx = Math.floor(xs[i - 1]);
const currTx = Math.floor(xs[i]);
if (prevTx !== currTx) {
crossedEdges.push({ axis: 'x', value: Math.max(prevTx, currTx), s: (sVals[i - 1] + sVals[i]) * 0.5 });
}
const prevTz = Math.floor(zs[i - 1]);
const currTz = Math.floor(zs[i]);
if (prevTz !== currTz) {
crossedEdges.push({ axis: 'z', value: Math.max(prevTz, currTz), s: (sVals[i - 1] + sVals[i]) * 0.5 });
}
}

return Object.freeze({
seed,
origin: Object.freeze([ox, oz]),
count,
totalLength,
xs,
zs,
txs,
tzs,
sVals,
waterHalfWidth,
bedHalfWidth,
supportRadius,
bankCeiling,
waterH,
bedH,
bounds: Object.freeze({ minX, maxX, minZ, maxZ }),
crossedEdges: Object.freeze(crossedEdges),
});
}

function evaluateRiverCorridor(corridor, wx, wz) {
const lx = wx - corridor.origin[0];
const lz = wz - corridor.origin[1];
const b = corridor.bounds;
if (lx < b.minX || lx > b.maxX || lz < b.minZ || lz > b.maxZ) return null;

const { count, xs, zs, sVals, waterHalfWidth, bedHalfWidth, supportRadius, waterH, bedH } = corridor;
let bestDistSq = Infinity;
let bestSeg = 0;
let bestT = 0;

for (let i = 0; i < count; i++) {
const ax = xs[i], az = zs[i];
const abx = xs[i + 1] - ax;
const abz = zs[i + 1] - az;
const abLenSq = abx * abx + abz * abz;
const t = abLenSq > 1e-12 ? clamp(((lx - ax) * abx + (lz - az) * abz) / abLenSq, 0, 1) : 0;
const px = ax + abx * t;
const pz = az + abz * t;
const dx = lx - px;
const dz = lz - pz;
const dSq = dx * dx + dz * dz;
if (dSq < bestDistSq) {
bestDistSq = dSq;
bestSeg = i;
bestT = t;
}
}

const dist = Math.sqrt(bestDistSq);
const lerp = arr => arr[bestSeg] + (arr[bestSeg + 1] - arr[bestSeg]) * bestT;
const r = lerp(supportRadius);
if (dist >= r) return null;

return {
s: lerp(sVals),
dist,
waterHalfWidth: lerp(waterHalfWidth),
bedHalfWidth: lerp(bedHalfWidth),
supportRadius: r,
waterH: lerp(waterH),
bedH: lerp(bedH),
};
}

function carveRiverHeight(corridor, wx, wz, baseH) {
const hit = evaluateRiverCorridor(corridor, wx, wz);
if (!hit) return baseH;

const headFade = smoothstep(0.0, 0.055, hit.s);
const wallT = hit.dist <= hit.bedHalfWidth
? 1
: 1 - smoothstep(hit.bedHalfWidth, hit.supportRadius, hit.dist);
const weight = wallT * headFade;
if (weight <= 0) return baseH;

const targetH = hit.bedH;
if (baseH <= targetH) return baseH;
return baseH + (targetH - baseH) * weight;
}

function isInsideRiverChannel(corridor, wx, wz) {
const hit = evaluateRiverCorridor(corridor, wx, wz);
if (!hit) return false;
return hit.dist < hit.bedHalfWidth + 0.045;
}

function tileIntersectsRiver(corridor, tx, tz) {
const lx0 = tx - corridor.origin[0];
const lz0 = tz - corridor.origin[1];
const b = corridor.bounds;
return !(lx0 + 1 < b.minX || lx0 > b.maxX || lz0 + 1 < b.minZ || lz0 > b.maxZ);
}

function buildRiverTileWaterMesh(corridor, tx, tz) {
if (!tileIntersectsRiver(corridor, tx, tz)) return null;

const { count, origin, xs, zs, txs, tzs, sVals, waterHalfWidth, waterH, bedH } = corridor;
const [ox, oz] = origin;
const tileLx = tx - ox;
const tileLz = tz - oz;

const startStation = 6;
const activeSegments = [];
for (let i = startStation; i < count; i++) {
const mx = 0.5 * (xs[i] + xs[i + 1]);
const mz = 0.5 * (zs[i] + zs[i + 1]);
if (mx >= tileLx && mx < tileLx + 1 && mz >= tileLz && mz < tileLz + 1) {
activeSegments.push(i);
}
}
if (!activeSegments.length) return null;

const acrossOffsets = [-1.0, -0.5, 0.0, 0.5, 1.0];
const cols = acrossOffsets.length;
const stationSet = new Set();
for (const seg of activeSegments) {
stationSet.add(seg);
stationSet.add(seg + 1);
}
const stationList = Array.from(stationSet).sort((a, b) => a - b);
const stationToRow = new Map(stationList.map((st, idx) => [st, idx]));

const vertices = new Float32Array(stationList.length * cols * 6);
let v = 0;
for (const st of stationList) {
const nx = -tzs[st];
const nz = txs[st];
const s = sVals[st];
const headWidthFade = 0.35 + 0.65 * smoothstep(0.06, 0.12, s);
const hw = (waterHalfWidth[st] + 0.008) * headWidthFade;
const outletLift = 0.0025 * (1 - 0.55 * smoothstep(0.88, 1.0, s));
const wy = terrainY(waterH[st]) + outletLift;
const depth = Math.max(0.002, waterH[st] - bedH[st]);
for (let c = 0; c < cols; c++) {
const across = acrossOffsets[c];
const lx = xs[st] + nx * hw * across - tileLx;
const lz = zs[st] + nz * hw * across - tileLz;
const edgeTuck = Math.abs(across) > 0.9 ? -0.0015 : 0;
vertices[v++] = lx;
vertices[v++] = wy + edgeTuck;
vertices[v++] = lz;
vertices[v++] = s;
vertices[v++] = across;
vertices[v++] = depth;
}
}

const indices = new Uint16Array(activeSegments.length * (cols - 1) * 6);
let idx = 0;
for (const seg of activeSegments) {
const r0 = stationToRow.get(seg);
const r1 = stationToRow.get(seg + 1);
for (let c = 0; c < cols - 1; c++) {
const a = r0 * cols + c;
const b = r1 * cols + c;
indices[idx++] = a;
indices[idx++] = b;
indices[idx++] = a + 1;
indices[idx++] = a + 1;
indices[idx++] = b;
indices[idx++] = b + 1;
}
}

return Object.freeze({
tx,
tz,
origin: Object.freeze([tx, tz]),
vertices,
indices,
triangles: indices.length / 3,
vertexBytes: vertices.byteLength,
indexBytes: indices.byteLength,
});
}


function riverShaders(atmosphericDepth = false, valleyMist = false) {
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 flow;
uniform vec3 eye;
uniform vec3 lookAt;
uniform float aspect;
uniform vec2 riverAnchor;
out vec3 point;
out vec3 flowInfo;
out float depth;
void main() {
  vec3 worldPos = pos + vec3(riverAnchor.x, 0., riverAnchor.y);
  vec3 d = normalize(lookAt - eye);
  vec3 r = normalize(cross(d, vec3(0., 1., 0.)));
  vec3 u = cross(r, d);
  vec3 delta = worldPos - eye;
  vec3 cam = vec3(dot(delta, r), dot(delta, u), dot(delta, d));
  float size = 1.9 * min(1., aspect);
  gl_Position = vec4(cam.x * size / aspect, cam.y * size, cam.z * 1.02531646 - .20253165, cam.z);
  point = worldPos;
  flowInfo = flow;
  depth = cam.z;
}`;

const fogBlock = atmosphericDepth
? `
  vec3 ray = point - eye;
  float travel = length(ray);
  float lowerDensity = exp(-2.25 * max(0., mix(eye.y, point.y, .25)));
  float upperDensity = exp(-2.25 * max(0., mix(eye.y, point.y, .75)));
  float density = .16 + .46 * (lowerDensity + upperDensity);
  float opticalDepth = max(travel - .95, 0.) * density;
  float amount = min(.59, 1. - exp(-opticalDepth));
  float facing = max(0., dot(ray / max(travel, .001), vec3(-.786, .168, .595)));
  vec3 airTint = mix(vec3(.39, .56, .65), vec3(.68, .64, .56), facing * facing);
  color = vec4(mix(result, airTint, amount), 1.);
`
: `
  float rayLength = max(length(point - eye) - .55, 0.);
  float midpointHeight = max((eye.y + point.y) * .5, 0.);
  float opticalDepth = rayLength * .65 * exp(-1.7 * midpointHeight);
  float amount = min(.72, 1. - exp(-opticalDepth));
  color = vec4(mix(result, vec3(.37, .54, .62), amount), 1.);
`;

const mistHeader = valleyMist ? valleyMistGLSL : '';
const mistApply = valleyMist ? '\n  color.rgb = applyValleyMist(color.rgb, eye, point);' : '';

const fragment = `#version 300 es
precision highp float;
in vec3 point;
in vec3 flowInfo;
in float depth;
uniform vec3 eye;
out vec4 color;
${mistHeader}void main() {
  float s = flowInfo.x;
  float across = flowInfo.y;
  float waterDepth = flowInfo.z;
  float centerMask = 1. - across * across;
  // Static world-space flow streaks aligned along the channel (s) and cross-section.
  float streak = .5 + .5 * sin(s * 140. + sin(across * 9.) * 1.4);
  float micro = .5 + .5 * sin(s * 290. - across * 14.);
  vec3 shallowCol = vec3(.22, .47, .43);
  vec3 deepCol = vec3(.10, .30, .38);
  vec3 base = mix(shallowCol, deepCol, smoothstep(.015, .062, waterDepth) * (.45 + .55 * centerMask));
  // Subtle sunlit water sheen & pale current filament down the thalweg.
  vec3 viewDir = normalize(eye - point);
  float fresnel = pow(1. - clamp(viewDir.y, 0., 1.), 3.);
  vec3 skyReflect = vec3(.52, .68, .76);
  vec3 result = mix(base, skyReflect, .18 + .32 * fresnel);
  float currentGlint = smoothstep(.65, .98, streak * .65 + micro * .35) * centerMask * .14;
  float bankFoam = smoothstep(.76, .98, abs(across)) * .16 * (1. - smoothstep(.88, 1., s));
  result += vec3(.66, .79, .80) * (currentGlint + bankFoam);
  float mouthFade = 1. - smoothstep(.89, .995, s);
  ${fogBlock}${mistApply}
  color.a = mouthFade;
}`;

return [vertex, fragment];
}

function createStreamedRiver(gl, corridor, atmosphericDepth = false, valleyMist = false) {
const [vertex, fragment] = riverShaders(atmosphericDepth, valleyMist);
const programHandle = createWebGL2Program(gl, {
vertexSource: vertex,
fragmentSource: fragment,
label: 'streamed-river',
uniforms: ['eye', 'lookAt', 'aspect', 'riverAnchor'],
});

const u = programHandle.uniforms;
const vao = gl.createVertexArray();
const vb = gl.createBuffer();
const ib = gl.createBuffer();
if (!vao || !vb || !ib) {
if (!gl.isContextLost()) {
if (vao) gl.deleteVertexArray(vao);
if (vb) gl.deleteBuffer(vb);
if (ib) gl.deleteBuffer(ib);
}
programHandle.dispose();
throw new Error('Could not allocate streamed river buffers');
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);

let indexCount = 0;
let riverTiles = 0;
let riverBytes = 0;
let riverUploads = 0;
let publishedFootprint = null;
let failedKey = null;
let riverDraws = 0;
let closed = false;

return {
prepare(tile) {
return buildRiverTileWaterMesh(corridor, tile.tx, tile.tz);
},
publish(visibleSlots) {
if (closed || gl.isContextLost()) return;
const parts = [];
let totalVerts = 0;
let totalIndices = 0;
for (const slot of visibleSlots) {
if (!slot.river) continue;
parts.push(slot.river);
totalVerts += slot.river.vertices.length / 6;
totalIndices += slot.river.indices.length;
}
riverTiles = parts.length;
if (!parts.length) {
publishedFootprint = null;
failedKey = null;
indexCount = 0;
riverBytes = 0;
return;
}
const footprint = parts.map(part => `${part.tx},${part.tz}`).sort().join('|');
if (footprint === publishedFootprint || footprint === failedKey) return;
const [ox, oz] = corridor.origin;
const verts = new Float32Array(totalVerts * 6);
const inds = new Uint16Array(totalIndices);
let vOff = 0;
let iOff = 0;
let baseVertex = 0;
for (const part of parts) {
const dx = part.origin[0] - ox;
const dz = part.origin[1] - oz;
const srcV = part.vertices;
for (let k = 0; k < srcV.length; k += 6) {
verts[vOff++] = srcV[k] + dx;
verts[vOff++] = srcV[k + 1];
verts[vOff++] = srcV[k + 2] + dz;
verts[vOff++] = srcV[k + 3];
verts[vOff++] = srcV[k + 4];
verts[vOff++] = srcV[k + 5];
}
const srcI = part.indices;
for (let k = 0; k < srcI.length; k++) {
inds[iOff++] = srcI[k] + baseVertex;
}
baseVertex += srcV.length / 6;
}
indexCount = 0;
riverBytes = 0;
publishedFootprint = null;
failedKey = footprint;
if (uploadWindowMesh(gl, {vao, vb, ib}, verts, inds) !== 'ready') return;
failedKey = null;
indexCount = totalIndices;
riverBytes = verts.byteLength + inds.byteLength;
riverUploads += 1;
publishedFootprint = footprint;
},
draw(anchor, eye, lookAt, aspect) {
riverDraws = 0;
if (closed || !indexCount || !programHandle.use()) return;
const [ox, oz] = corridor.origin;
gl.uniform3fv(u.eye, eye);
gl.uniform3fv(u.lookAt, lookAt);
gl.uniform1f(u.aspect, aspect);
gl.uniform2f(u.riverAnchor, ox - anchor[0], oz - anchor[1]);
gl.enable(gl.BLEND);
gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
gl.bindVertexArray(vao);
gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
gl.bindVertexArray(null);
gl.disable(gl.BLEND);
riverDraws = 1;
},
stats: () => ({
riverTiles,
riverTriangles: indexCount / 3,
riverDraws,
riverBytes,
riverUploads,
riverFailed: failedKey !== null,
}),
dispose() {
if (closed) return;
closed = true;
if (!gl.isContextLost()) {
gl.deleteVertexArray(vao);
gl.deleteBuffer(vb);
gl.deleteBuffer(ib);
}
programHandle.dispose();
},
};
}
return {STREAMED_RIVER_MODEL,createStreamedRiverCorridor,evaluateRiverCorridor,carveRiverHeight,isInsideRiverChannel,tileIntersectsRiver,buildRiverTileWaterMesh,createStreamedRiver};
};
m[42]=()=>{

const {terrainControlShaders}=load(15);
const {createRidgedUplandSampler}=load(1);
const {terrainY}=load(61);

const STREAMED_TALUS_MODEL = Object.freeze({
kind: 'instanced-alpine-talus-scree',
researchReference: 'Musgrave, Kolb & Mace (SIGGRAPH 1989, https://doi.org/10.1145/74333.74337) — slope-driven talus scree accumulation below steep rocky faces',
maxStonesPerTile: 10,
maxWindowStones: 90,
maxDrawsPerFrame: 1,
minElevation: 0.22,
minUpslopeGrade: 0.56,
minUpslopeRise: 0.028,
maxRestGrade: 0.95,
embedDepth: 0.004,
fadeEnd: 0.88,
idleLoopWhenSettled: false,
});

const STREAMED_TALUS_LIMIT = STREAMED_TALUS_MODEL.maxWindowStones;
const STRIDE = 8; // [x, anchorY, z, baseY, radius, height, cosYaw, sinYaw]

function buildTalusRockTemplate() {
const angles = [0.0, 1.02, 2.15, 3.12, 4.22, 5.28];
const baseRadii = [0.98, 0.88, 1.04, 0.92, 1.00, 0.86];
const midRadii = [0.84, 0.76, 0.90, 0.79, 0.86, 0.74];
const midHeights = [0.46, 0.36, 0.52, 0.40, 0.48, 0.34];

const verts = [];
for (let i = 0; i < 6; i++) {
verts.push(Math.cos(angles[i]) * baseRadii[i], -0.35, Math.sin(angles[i]) * baseRadii[i]);
}
for (let i = 0; i < 6; i++) {
verts.push(Math.cos(angles[i] + 0.14) * midRadii[i], midHeights[i], Math.sin(angles[i] + 0.14) * midRadii[i]);
}
verts.push(-0.22, 1.00, -0.10);
verts.push(0.24, 0.88, 0.14);

const inds = [];
for (let i = 0; i < 6; i++) {
const n = (i + 1) % 6;
const b0 = i, b1 = n, m0 = 6 + i, m1 = 6 + n;
inds.push(b0, m0, b1);
inds.push(b1, m0, m1);
}
const cap = [
[6, 13, 7], [7, 13, 8], [8, 12, 9],
[9, 12, 10], [10, 12, 11], [11, 13, 6],
[8, 13, 12], [11, 12, 13],
];
for (const [a, b, c] of cap) inds.push(a, b, c);

const footprintRing = [];
for (let i = 0; i < 6; i++) {
footprintRing.push([verts[i * 3], verts[i * 3 + 2]]);
}

return Object.freeze({
vertices: Float32Array.from(verts),
indices: Uint16Array.from(inds),
triangles: inds.length / 3,
footprintRing: Object.freeze(footprintRing.map(p => Object.freeze(p))),
});
}

const TALUS_ROCK_TEMPLATE = buildTalusRockTemplate();

function talusRandom(seed, x, z, index) {
let v = (seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca77) ^ Math.imul(index + 1, 0xc2b2ae3d)) >>> 0;
v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0;
v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0;
return ((v ^ (v >>> 16)) >>> 0) / 0x100000000;
}

const cross2 = (a, b, p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

function evalTriangleY([a, b, c], p) {
const area = cross2(a, b, c);
if (!Number.isFinite(area) || area === 0) return NaN;
return (cross2(b, c, p) * a.y + cross2(c, a, p) * b.y + cross2(a, b, p) * c.y) / area;
}

function clipRingEdge(poly, a, b, orient) {
const out = [];
for (let i = 0; i < poly.length; i++) {
const from = poly[i], to = poly[(i + 1) % poly.length];
const s = orient * cross2(a, b, from);
const e = orient * cross2(a, b, to);
if (s >= 0) out.push(from);
if ((s < 0) !== (e < 0)) {
const t = s / (s - e);
out.push({ x: from.x + t * (to.x - from.x), z: from.z + t * (to.z - from.z) });
}
}
return out;
}

function sampleIndexedTalusFootprint({ vertices, indices }, center, ring) {
let left = center.x, right = center.x, near = center.z, far = center.z;
for (let i = 0; i < ring.length; i++) {
if (ring[i].x < left) left = ring[i].x;
if (ring[i].x > right) right = ring[i].x;
if (ring[i].z < near) near = ring[i].z;
if (ring[i].z > far) far = ring[i].z;
}
let height;
let minimum = Infinity;
let maximum = -Infinity;
for (let i = 0; i < indices.length; i += 3) {
const a = indices[i] * 4, b = indices[i + 1] * 4, c = indices[i + 2] * 4;
if (Math.min(vertices[a], vertices[b], vertices[c]) > right ||
Math.max(vertices[a], vertices[b], vertices[c]) < left ||
Math.min(vertices[a + 2], vertices[b + 2], vertices[c + 2]) > far ||
Math.max(vertices[a + 2], vertices[b + 2], vertices[c + 2]) < near) continue;
const tri = [
{ x: vertices[a], y: vertices[a + 1], z: vertices[a + 2] },
{ x: vertices[b], y: vertices[b + 1], z: vertices[b + 2] },
{ x: vertices[c], y: vertices[c + 1], z: vertices[c + 2] },
];
const [p, q, r] = tri;
const orient = Math.sign(cross2(p, q, r));
if (!orient) continue;
if (height === undefined &&
cross2(p, q, center) * orient >= -1e-7 &&
cross2(q, r, center) * orient >= -1e-7 &&
cross2(r, p, center) * orient >= -1e-7) {
height = evalTriangleY(tri, center);
}
const overlap = clipRingEdge(clipRingEdge(clipRingEdge(ring, p, q, orient), q, r, orient), r, p, orient);
for (let k = 0; k < overlap.length; k++) {
const y = evalTriangleY(tri, overlap[k]);
if (y < minimum) minimum = y;
if (y > maximum) maximum = y;
}
}
if (!Number.isFinite(height) || !Number.isFinite(minimum) || !Number.isFinite(maximum)) {
throw new RangeError('Talus footprint lies outside the submitted tile');
}
return { height, minimum, maximum };
}

const CANDIDATE_GRID = [];
for (const gz of [4, 12, 20, 28]) {
for (const gx of [4, 12, 20, 28]) CANDIDATE_GRID.push([gx, gz]);
}

const PROBE_DIRS = [
[1, 0], [-1, 0], [0, 1], [0, -1],
[1, 1], [-1, 1], [1, -1], [-1, -1],
];

function buildStreamedTalus(seed, tile) {
const { vertexOrigin: [tx, tz] } = tile;
const sampler = createRidgedUplandSampler(seed, tx, tz);
const sampleH = (wx, wz) => sampler(seed, wx, wz);

const records = [];
const cap = STREAMED_TALUS_MODEL.maxStonesPerTile;
const minElev = STREAMED_TALUS_MODEL.minElevation;
const minUpGrade = STREAMED_TALUS_MODEL.minUpslopeGrade;
const minUpRise = STREAMED_TALUS_MODEL.minUpslopeRise;
const maxRestGrade = STREAMED_TALUS_MODEL.maxRestGrade;
const embed = STREAMED_TALUS_MODEL.embedDepth;
const ringTemplate = TALUS_ROCK_TEMPLATE.footprintRing;

for (let i = 0; i < CANDIDATE_GRID.length && records.length / STRIDE < cap; i++) {
const [gx, gz] = CANDIDATE_GRID[i];
const jx = 2 * Math.floor(talusRandom(seed, tx, tz, i * 5) * 3) - 2;
const jz = 2 * Math.floor(talusRandom(seed, tx, tz, i * 5 + 1) * 3) - 2;
const x = (gx + jx) / 32;
const z = (gz + jz) / 32;

const wx = tx + x;
const wz = tz + z;
const h = sampleH(wx, wz);
if (h < minElev) continue;

const step = 2 / 32;
const yC = terrainY(h);
const gxSlope = (terrainY(sampleH(wx + step, wz)) - terrainY(sampleH(wx - step, wz))) / (2 * step);
const gzSlope = (terrainY(sampleH(wx, wz + step)) - terrainY(sampleH(wx, wz - step))) / (2 * step);
const localGrade = Math.hypot(gxSlope, gzSlope);
if (localGrade > maxRestGrade) continue;

let maxUpslopeGrade = 0;
let maxUpslopeRise = 0;
let nearWater = false;
for (let d = 0; d < PROBE_DIRS.length; d++) {
const [dx, dz] = PROBE_DIRS[d];
for (const mult of [1, 2]) {
const dist = Math.hypot(dx, dz) * step * mult;
const nh = sampleH(wx + dx * step * mult, wz + dz * step * mult);
if (nh < 0.12) { nearWater = true; break; }
const rise = nh - h;
if (rise > maxUpslopeRise) maxUpslopeRise = rise;
const grade = (terrainY(nh) - yC) / dist;
if (grade > maxUpslopeGrade) maxUpslopeGrade = grade;
}
if (nearWater) break;
}
if (nearWater || maxUpslopeGrade < minUpGrade || maxUpslopeRise < minUpRise) continue;

const sizeT = talusRandom(seed, tx, tz, i * 5 + 2);
const aspectT = talusRandom(seed, tx, tz, i * 5 + 3);
const yaw = talusRandom(seed, tx, tz, i * 5 + 4) * Math.PI * 2;
const radius = Math.fround(0.030 + 0.018 * sizeT);
const height = Math.fround(0.022 + 0.016 * (0.55 * sizeT + 0.45 * aspectT));
const c = Math.fround(Math.cos(yaw));
const s = Math.fround(Math.sin(yaw));

const footprint = ringTemplate.map(([px, pz]) => ({
x: x + radius * (c * px + s * pz),
z: z + radius * (-s * px + c * pz),
}));
const ground = sampleIndexedTalusFootprint(tile, { x, z }, footprint);
const baseY = Math.fround(ground.minimum - embed);
const anchorY = Math.fround(Math.max(ground.height, ground.maximum - 0.35 * height));
records.push(x, anchorY, z, baseY, radius, height, c, s);
}

return Float32Array.from(records);
}


const talusVertex = terrainControlShaders()[0]
.replace('layout(location=0) in vec4 v;', `
layout(location=0) in vec3 templateVertex;
layout(location=1) in vec4 root;
layout(location=2) in vec4 shape;
uniform vec2 talusAnchor;
out float localHeight;
`)
.replace('void main(){', `void main(){
  vec3 center = root.xyz - vec3(talusAnchor.x, 0., talusAnchor.y);
  vec2 separation = abs(center.xz - lookAt.xz);
  float fade = 1. - smoothstep(.56, ${STREAMED_TALUS_MODEL.fadeEnd}, max(separation.x, separation.y));
  if (fade <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = templateVertex * vec3(shape.x, shape.y, shape.x) * fade;
  vec4 v = vec4(center + vec3(shape.z * p.x + shape.w * p.z, p.y, -shape.w * p.x + shape.z * p.z), root.y);
  if (templateVertex.y < 0.) v.y = root.w;
  localHeight = max(0., templateVertex.y);`);

const talusFragment = `#version 300 es
precision highp float;
in vec3 point;
in float elevation;
in float depth;
in float localHeight;
uniform vec3 eye;
out vec4 color;
void main() {
  vec3 n = normalize(cross(dFdx(point), dFdy(point)));
  if (!gl_FrontFacing) n = -n;
  float sun = max(0., dot(n, normalize(vec3(-.55, 1., .35))));
  float light = .48 + .52 * sun;
  // Angular dark-slate to weathered-granite boulder palette with light alpine snow dusting on top faces.
  vec3 darkRock = vec3(.30, .31, .33);
  vec3 paleRock = vec3(.60, .57, .53);
  vec3 albedo = mix(darkRock, paleRock, .35 + .45 * localHeight + .20 * clamp(n.y, 0., 1.));
  float snow = smoothstep(.34, .48, point.y) * smoothstep(.55, .88, n.y) * .55;
  albedo = mix(albedo, vec3(.80, .85, .89), snow);
  vec3 lit = albedo * light;
  float travel = max(length(point - eye) - .55, 0.);
  float fog = min(.72, 1. - exp(-travel * .65 * exp(-1.7 * max((eye.y + point.y) * .5, 0.))));
  color = vec4(mix(lit, vec3(.37, .54, .62), fog), 1.);
}`;

function createStreamedTalus(gl, seed, origin) {
const program = gl.createProgram();
if (!program) throw new Error('Could not allocate streamed talus program');
const buffers = [];
let vao = null;
let disposed = false;
let count = 0;
let uploads = 0;
let bytes = 0;
let talusDraws = 0;
let publishedKey = null;
let uploadFailed = false;

const packed = new Float32Array(STREAMED_TALUS_LIMIT * STRIDE);

function dispose() {
if (disposed) return;
disposed = true;
count = 0;
bytes = 0;
if (!gl.isContextLost()) {
if (vao) gl.deleteVertexArray(vao);
for (const b of buffers) gl.deleteBuffer(b);
gl.deleteProgram(program);
}
buffers.length = 0;
vao = null;
}

function uploadBuffer(target, dataOrSize) {
const b = gl.createBuffer();
if (!b) throw new Error('Could not allocate streamed talus buffer');
buffers.push(b);
gl.bindBuffer(target, b);
gl.bufferData(target, dataOrSize, typeof dataOrSize === 'number' ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
bytes += typeof dataOrSize === 'number' ? dataOrSize : dataOrSize.byteLength;
return b;
}

try {
for (const [kind, body] of [[gl.VERTEX_SHADER, talusVertex], [gl.FRAGMENT_SHADER, talusFragment]]) {
const shader = gl.createShader(kind);
if (!shader) throw new Error('Could not allocate streamed talus shader');
try {
gl.shaderSource(shader, body);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

const instances = uploadBuffer(gl.ARRAY_BUFFER, packed.byteLength);
vao = gl.createVertexArray();
if (!vao) throw new Error('Could not allocate streamed talus VAO');
gl.bindVertexArray(vao);
uploadBuffer(gl.ARRAY_BUFFER, TALUS_ROCK_TEMPLATE.vertices);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
uploadBuffer(gl.ELEMENT_ARRAY_BUFFER, TALUS_ROCK_TEMPLATE.indices);
gl.bindBuffer(gl.ARRAY_BUFFER, instances);
for (const loc of [1, 2]) {
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, STRIDE * 4, (loc - 1) * 16);
gl.vertexAttribDivisor(loc, 1);
}
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
if (gl.getError() !== gl.NO_ERROR) throw new Error('Streamed talus setup failed');

const u = Object.fromEntries(
['eye', 'lookAt', 'aspect', 'talusAnchor'].map(k => [k, gl.getUniformLocation(program, k)]),
);
const indexCount = TALUS_ROCK_TEMPLATE.indices.length;

return {
prepare(tile) {
return {
tx: tile.tx,
tz: tile.tz,
lod: tile.lod,
records: buildStreamedTalus(seed, tile),
};
},
publish(visibleSlots) {
if (disposed || gl.isContextLost()) return;
const keyParts = [];
let end = 0;
for (const slot of visibleSlots) {
if (!slot.talus || !slot.talus.records.length) continue;
keyParts.push(`${slot.talus.tx},${slot.talus.tz}:${slot.talus.lod}`);
const rec = slot.talus.records;
if (end + rec.length > packed.length) {
throw new Error('Streamed talus exceeds per-window instance cap');
}
packed.set(rec, end);
const dx = slot.origin[0] - origin[0];
const dz = slot.origin[1] - origin[1];
for (let i = end; i < end + rec.length; i += STRIDE) {
packed[i] += dx;
packed[i + 2] += dz;
}
end += rec.length;
}
const key = keyParts.sort().join('|');
if (key === publishedKey) return;
count = 0;
publishedKey = null;
uploadFailed = false;
if (!end) {
publishedKey = key;
return;
}
gl.bindBuffer(gl.ARRAY_BUFFER, instances);
for (let attempt = 0; attempt < 2 && !gl.isContextLost(); attempt++) {
gl.bufferSubData(gl.ARRAY_BUFFER, 0, packed.subarray(0, end));
if (gl.getError() === gl.NO_ERROR && !gl.isContextLost()) {
count = end / STRIDE;
uploads += 1;
publishedKey = key;
break;
}
}
gl.bindBuffer(gl.ARRAY_BUFFER, null);
uploadFailed = !count;
},
draw(anchor, eye, target, aspect) {
talusDraws = 0;
if (!count || disposed || gl.isContextLost()) return;
gl.useProgram(program);
gl.uniform3fv(u.eye, eye);
gl.uniform3fv(u.lookAt, target);
gl.uniform1f(u.aspect, aspect);
gl.uniform2f(u.talusAnchor, anchor[0] - origin[0], anchor[1] - origin[1]);
gl.bindVertexArray(vao);
gl.drawElementsInstanced(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0, count);
gl.bindVertexArray(null);
talusDraws = 1;
},
stats: () => ({
talusStones: count,
talusDraws,
talusTriangles: count * TALUS_ROCK_TEMPLATE.triangles,
talusBytes: disposed ? 0 : bytes,
talusUploads: uploads,
talusFailed: uploadFailed,
}),
dispose,
};
} catch (error) {
dispose();
throw error;
}
}
return {STREAMED_TALUS_MODEL,STREAMED_TALUS_LIMIT,TALUS_ROCK_TEMPLATE,sampleIndexedTalusFootprint,buildStreamedTalus,createStreamedTalus};
};
m[43]=()=>{
const {uploadWindowMesh}=load(20);

const {terrainY}=load(61);

const STREAMED_TRAIL_MODEL = Object.freeze({
kind: 'terrain-conforming-upland-footpath',
researchReference: 'Galin et al. (CGF 2010, https://doi.org/10.1111/j.1467-8659.2009.01612.x) — anisotropic slope and water-obstacle shortest-path principle only',
gridStep: 1 / 32,
maxGrade: 0.72,
minDryElevation: 0.11,
halfWidth: 0.028,
yBias: 0.0022,
idleLoopWhenSettled: false,
});

function trailHash(seed, index) {
let n = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
n = Math.imul(n ^ (n >>> 16), 0x7feb352d) >>> 0;
n = Math.imul(n ^ (n >>> 15), 0x846ca68b) >>> 0;
return (((n ^ (n >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
}

function clamp(v, lo, hi) {
return Math.min(hi, Math.max(lo, v));
}

const NEIGHBORS = [
[1, 0], [-1, 0], [0, 1], [0, -1],
[1, 1], [-1, 1], [1, -1], [-1, -1],
];

class MinHeap {
constructor() { this.items = []; }
get size() { return this.items.length; }
push(key, priority) {
const arr = this.items;
arr.push([key, priority]);
let i = arr.length - 1;
while (i > 0) {
const p = (i - 1) >> 1;
if (arr[p][1] <= arr[i][1]) break;
const tmp = arr[p]; arr[p] = arr[i]; arr[i] = tmp;
i = p;
}
}
pop() {
const arr = this.items;
const top = arr[0];
const last = arr.pop();
if (arr.length) {
arr[0] = last;
let i = 0;
while (true) {
const l = i * 2 + 1, r = l + 1;
let m = i;
if (l < arr.length && arr[l][1] < arr[m][1]) m = l;
if (r < arr.length && arr[r][1] < arr[m][1]) m = r;
if (m === i) break;
const tmp = arr[m]; arr[m] = arr[i]; arr[i] = tmp;
i = m;
}
}
return top[0];
}
}

function selectConnectedEndpoints(gridW, gridH, hGrid, yGrid, step, startTarget, endTarget, minDry, maxGrade) {
const n = gridW * gridH;
const comp = new Int32Array(n).fill(-1);
const sizes = [];
const queue = new Int32Array(n);

for (let i = 0; i < n; i++) {
if (comp[i] !== -1 || hGrid[i] < minDry) continue;
const cid = sizes.length;
let head = 0, tail = 0;
comp[i] = cid;
queue[tail++] = i;
while (head < tail) {
const cur = queue[head++];
const cx = cur % gridW, cz = Math.floor(cur / gridW);
const cy = yGrid[cur];
for (let k = 0; k < NEIGHBORS.length; k++) {
const [dx, dz] = NEIGHBORS[k];
const nx = cx + dx, nz = cz + dz;
if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
const ni = nz * gridW + nx;
if (comp[ni] !== -1 || hGrid[ni] < minDry) continue;
if (Math.abs(yGrid[ni] - cy) / (Math.hypot(dx, dz) * step) > maxGrade) continue;
comp[ni] = cid;
queue[tail++] = ni;
}
}
sizes.push(tail);
}

let mainComp = -1, bestSize = 0;
for (let cid = 0; cid < sizes.length; cid++) {
if (sizes[cid] > bestSize) { bestSize = sizes[cid]; mainComp = cid; }
}
if (mainComp < 0) return [-1, -1];

const nearestInComp = (tx, tz) => {
let best = -1, bestD = Infinity;
for (let gz = 0; gz < gridH; gz++) {
for (let gx = 0; gx < gridW; gx++) {
const idx = gz * gridW + gx;
if (comp[idx] !== mainComp || hGrid[idx] < minDry + 0.03) continue;
const d = Math.hypot(gx - tx, gz - tz);
if (d < bestD) { bestD = d; best = idx; }
}
}
return best;
};
return [nearestInComp(startTarget[0], startTarget[1]), nearestInComp(endTarget[0], endTarget[1])];
}

function createStreamedTrailCorridor(seed, origin, sampleHeight) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('seed must be an unsigned 32-bit integer');
}
if (!Array.isArray(origin) || origin.length !== 2 || !Number.isInteger(origin[0]) || !Number.isInteger(origin[1])) {
throw new RangeError('origin must be an integer [originX, originZ] pair');
}
if (typeof sampleHeight !== 'function') {
throw new TypeError('sampleHeight function is required');
}

const [ox, oz] = origin;
const step = STREAMED_TRAIL_MODEL.gridStep;
const maxGrade = STREAMED_TRAIL_MODEL.maxGrade;
const minDry = STREAMED_TRAIL_MODEL.minDryElevation;

const minLx = -0.4375;
const maxLx = 1.65625;
const minLz = -0.34375;
const maxLz = 0.90625;
const gridW = Math.round((maxLx - minLx) / step) + 1;
const gridH = Math.round((maxLz - minLz) / step) + 1;

const hGrid = new Float64Array(gridW * gridH);
const yGrid = new Float64Array(gridW * gridH);
for (let gz = 0; gz < gridH; gz++) {
const lz = minLz + gz * step;
for (let gx = 0; gx < gridW; gx++) {
const lx = minLx + gx * step;
const h = sampleHeight(seed, ox + lx, oz + lz);
const idx = gz * gridW + gx;
hGrid[idx] = h;
yGrid[idx] = terrainY(h);
}
}

const jitter = (i, s) => trailHash(seed ^ 0x54524149, i) * s;
const startTargetLx = -0.18 + jitter(0, 0.03);
const startTargetLz = 0.28 + jitter(1, 0.03);
const endTargetLx = 1.42 + jitter(2, 0.03);
const endTargetLz = 0.22 + jitter(3, 0.03);

const [startIdx, endIdx] = selectConnectedEndpoints(
gridW, gridH, hGrid, yGrid, step,
[Math.round((startTargetLx - minLx) / step), Math.round((startTargetLz - minLz) / step)],
[Math.round((endTargetLx - minLx) / step), Math.round((endTargetLz - minLz) / step)],
minDry, maxGrade,
);
if (startIdx < 0 || endIdx < 0) {
throw new Error('Could not locate reachable dry upland trail endpoints');
}

const endGx = endIdx % gridW;
const endGz = Math.floor(endIdx / gridW);

const gScore = new Float64Array(gridW * gridH).fill(Infinity);
const cameFrom = new Int32Array(gridW * gridH).fill(-1);
const closed = new Uint8Array(gridW * gridH);
const heap = new MinHeap();
gScore[startIdx] = 0;
heap.push(startIdx, 0);

while (heap.size > 0) {
const cur = heap.pop();
if (closed[cur]) continue;
closed[cur] = 1;
if (cur === endIdx) break;

const cgx = cur % gridW;
const cgz = Math.floor(cur / gridW);
const cy = yGrid[cur];
const curG = gScore[cur];

for (let k = 0; k < NEIGHBORS.length; k++) {
const [dx, dz] = NEIGHBORS[k];
const ngx = cgx + dx;
const ngz = cgz + dz;
if (ngx < 0 || ngx >= gridW || ngz < 0 || ngz >= gridH) continue;
const nxt = ngz * gridW + ngx;
if (closed[nxt]) continue;
const nh = hGrid[nxt];
if (nh < minDry) continue;

const dist = Math.hypot(dx, dz) * step;
const grade = Math.abs(yGrid[nxt] - cy) / dist;
if (grade > maxGrade) continue;

const slopeRatio = grade / maxGrade;
const shoreBuffer = nh < 0.18 ? (0.18 - nh) * 10.0 : 0;
const edgeCost = dist * (1.0 + 4.8 * slopeRatio * slopeRatio + shoreBuffer);
const tentG = curG + edgeCost;
if (tentG < gScore[nxt]) {
gScore[nxt] = tentG;
cameFrom[nxt] = cur;
const hEst = Math.hypot(endGx - ngx, endGz - ngz) * step;
heap.push(nxt, tentG + hEst);
}
}
}

if (cameFrom[endIdx] < 0) {
throw new Error('No dry slope-bounded upland trail found between endpoints');
}

const raw = [];
for (let cur = endIdx; cur >= 0; cur = cameFrom[cur]) {
raw.push([minLx + (cur % gridW) * step, minLz + Math.floor(cur / gridW) * step]);
}
raw.reverse();

let pts = raw;
for (let pass = 0; pass < 2; pass++) {
const next = [pts[0]];
for (let i = 1; i < pts.length - 1; i++) {
const pPrev = pts[i - 1], pCur = pts[i], pNext = pts[i + 1];
const candX = 0.25 * pPrev[0] + 0.5 * pCur[0] + 0.25 * pNext[0];
const candZ = 0.25 * pPrev[1] + 0.5 * pCur[1] + 0.25 * pNext[1];
const ch = sampleHeight(seed, ox + candX, oz + candZ);
const cy = terrainY(ch);
const prevPt = next[next.length - 1];
const prevY = terrainY(sampleHeight(seed, ox + prevPt[0], oz + prevPt[1]));
const nextY = terrainY(sampleHeight(seed, ox + pNext[0], oz + pNext[1]));
const d1 = Math.hypot(candX - prevPt[0], candZ - prevPt[1]);
const d2 = Math.hypot(pNext[0] - candX, pNext[1] - candZ);
const ok = ch >= minDry
&& (d1 < 1e-6 || Math.abs(cy - prevY) / d1 <= maxGrade)
&& (d2 < 1e-6 || Math.abs(nextY - cy) / d2 <= maxGrade);
next.push(ok ? [candX, candZ] : pCur);
}
next.push(pts[pts.length - 1]);
pts = next;
}

const count = pts.length - 1;
const cum = new Float64Array(count + 1);
for (let i = 1; i <= count; i++) {
cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
}
const totalLength = cum[count];

const xs = new Float64Array(count + 1);
const zs = new Float64Array(count + 1);
const txs = new Float64Array(count + 1);
const tzs = new Float64Array(count + 1);
const sVals = new Float64Array(count + 1);
const elevations = new Float64Array(count + 1);
const grades = new Float64Array(count + 1);

for (let i = 0; i <= count; i++) {
xs[i] = pts[i][0];
zs[i] = pts[i][1];
sVals[i] = totalLength > 0 ? cum[i] / totalLength : 0;
elevations[i] = sampleHeight(seed, ox + xs[i], oz + zs[i]);
}

let maxObservedGrade = 0;
let minObservedElevation = Infinity;
for (let i = 0; i <= count; i++) {
if (elevations[i] < minObservedElevation) minObservedElevation = elevations[i];
const prev = Math.max(0, i - 1);
const next = Math.min(count, i + 1);
const dx = xs[next] - xs[prev];
const dz = zs[next] - zs[prev];
const len = Math.hypot(dx, dz) || 1;
txs[i] = dx / len;
tzs[i] = dz / len;
if (i > 0) {
const segD = Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
const g = segD > 1e-9 ? Math.abs(terrainY(elevations[i]) - terrainY(elevations[i - 1])) / segD : 0;
grades[i] = g;
if (g > maxObservedGrade) maxObservedGrade = g;
}
}
grades[0] = grades[1];

const halfWidth = STREAMED_TRAIL_MODEL.halfWidth;
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (let i = 0; i <= count; i++) {
const pad = halfWidth + 0.01;
if (xs[i] - pad < minX) minX = xs[i] - pad;
if (xs[i] + pad > maxX) maxX = xs[i] + pad;
if (zs[i] - pad < minZ) minZ = zs[i] - pad;
if (zs[i] + pad > maxZ) maxZ = zs[i] + pad;
}

const crossedEdges = [];
for (let i = 1; i <= count; i++) {
const prevTx = Math.floor(xs[i - 1]);
const currTx = Math.floor(xs[i]);
if (prevTx !== currTx) {
crossedEdges.push({ axis: 'x', value: Math.max(prevTx, currTx), s: 0.5 * (sVals[i - 1] + sVals[i]) });
}
const prevTz = Math.floor(zs[i - 1]);
const currTz = Math.floor(zs[i]);
if (prevTz !== currTz) {
crossedEdges.push({ axis: 'z', value: Math.max(prevTz, currTz), s: 0.5 * (sVals[i - 1] + sVals[i]) });
}
}

return Object.freeze({
seed,
origin: Object.freeze([ox, oz]),
count,
totalLength,
halfWidth,
maxGrade,
maxObservedGrade,
minDryElevation: minDry,
minObservedElevation,
xs,
zs,
txs,
tzs,
sVals,
elevations,
grades,
bounds: Object.freeze({ minX, maxX, minZ, maxZ }),
crossedEdges: Object.freeze(crossedEdges),
});
}

function tileIntersectsTrail(corridor, tx, tz) {
const lx0 = tx - corridor.origin[0];
const lz0 = tz - corridor.origin[1];
const b = corridor.bounds;
return !(lx0 + 1 < b.minX || lx0 > b.maxX || lz0 + 1 < b.minZ || lz0 > b.maxZ);
}

function isInsideTrailCorridor(corridor, wx, wz) {
const lx = wx - corridor.origin[0];
const lz = wz - corridor.origin[1];
const b = corridor.bounds;
if (lx < b.minX - 0.04 || lx > b.maxX + 0.04 || lz < b.minZ - 0.04 || lz > b.maxZ + 0.04) return false;
const rSq = (corridor.halfWidth + 0.045) ** 2;
const { count, xs, zs } = corridor;
for (let i = 0; i < count; i++) {
const ax = xs[i], az = zs[i];
const abx = xs[i + 1] - ax, abz = zs[i + 1] - az;
const lenSq = abx * abx + abz * abz;
const t = lenSq > 1e-12 ? clamp(((lx - ax) * abx + (lz - az) * abz) / lenSq, 0, 1) : 0;
const dx = lx - (ax + abx * t);
const dz = lz - (az + abz * t);
if (dx * dx + dz * dz < rSq) return true;
}
return false;
}

function clipPolyHalfPlane(poly, ax, az, bx, bz, sign) {
const out = [];
const ex = bx - ax;
const ez = bz - az;
const n = poly.length;
if (n < 3) return out;
const eps = -1e-9;
const evalSide = p => sign * (ex * (p[1] - az) - ez * (p[0] - ax));
let prev = poly[n - 1];
let prevD = evalSide(prev);
for (let i = 0; i < n; i++) {
const cur = poly[i];
const curD = evalSide(cur);
const curIn = curD >= eps;
const prevIn = prevD >= eps;
if (curIn !== prevIn) {
const denom = prevD - curD;
const t = Math.abs(denom) > 1e-12 ? clamp(prevD / denom, 0, 1) : 0.5;
out.push([
prev[0] + (cur[0] - prev[0]) * t,
prev[1] + (cur[1] - prev[1]) * t,
prev[2] + (cur[2] - prev[2]) * t,
prev[3] + (cur[3] - prev[3]) * t,
prev[4] + (cur[4] - prev[4]) * t,
]);
}
if (curIn) out.push(cur);
prev = cur;
prevD = curD;
}
return out;
}

function buildTrailTileMesh(corridor, tile) {
const { tx, tz, vertices: tVerts, indices: tInds, lod } = tile;
if (!tileIntersectsTrail(corridor, tx, tz)) return null;

const [ox, oz] = corridor.origin;
const tileLx = tx - ox;
const tileLz = tz - oz;
const { count, xs, zs, txs, tzs, sVals, grades, halfWidth } = corridor;
const yBias = STREAMED_TRAIL_MODEL.yBias;

const quads = [];
for (let i = 0; i < count; i++) {
const nx0 = -tzs[i], nz0 = txs[i];
const nx1 = -tzs[i + 1], nz1 = txs[i + 1];
const cap0 = Math.min(1, sVals[i] / 0.04, (1 - sVals[i]) / 0.04);
const cap1 = Math.min(1, sVals[i + 1] / 0.04, (1 - sVals[i + 1]) / 0.04);
const w0 = halfWidth * (0.45 + 0.55 * cap0);
const w1 = halfWidth * (0.45 + 0.55 * cap1);

const p0L = [xs[i] - nx0 * w0 - tileLx, zs[i] - nz0 * w0 - tileLz, sVals[i], -1, grades[i]];
const p0R = [xs[i] + nx0 * w0 - tileLx, zs[i] + nz0 * w0 - tileLz, sVals[i], 1, grades[i]];
const p1R = [xs[i + 1] + nx1 * w1 - tileLx, zs[i + 1] + nz1 * w1 - tileLz, sVals[i + 1], 1, grades[i + 1]];
const p1L = [xs[i + 1] - nx1 * w1 - tileLx, zs[i + 1] - nz1 * w1 - tileLz, sVals[i + 1], -1, grades[i + 1]];

const qMinX = Math.min(p0L[0], p0R[0], p1R[0], p1L[0]);
const qMaxX = Math.max(p0L[0], p0R[0], p1R[0], p1L[0]);
const qMinZ = Math.min(p0L[1], p0R[1], p1R[1], p1L[1]);
const qMaxZ = Math.max(p0L[1], p0R[1], p1R[1], p1L[1]);
if (qMaxX <= 0 || qMinX >= 1 || qMaxZ <= 0 || qMinZ >= 1) continue;

quads.push({ poly: [p0L, p0R, p1R, p1L], minX: qMinX, maxX: qMaxX, minZ: qMinZ, maxZ: qMaxZ });
}
if (!quads.length) return null;

let allMinX = Infinity, allMaxX = -Infinity, allMinZ = Infinity, allMaxZ = -Infinity;
for (const q of quads) {
if (q.minX < allMinX) allMinX = q.minX;
if (q.maxX > allMaxX) allMaxX = q.maxX;
if (q.minZ < allMinZ) allMinZ = q.minZ;
if (q.maxZ > allMaxZ) allMaxZ = q.maxZ;
}

const outVerts = [];
const outInds = [];

for (let t = 0; t < tInds.length; t += 3) {
const i0 = tInds[t] * 4, i1 = tInds[t + 1] * 4, i2 = tInds[t + 2] * 4;
const x0 = tVerts[i0], y0 = tVerts[i0 + 1], z0 = tVerts[i0 + 2];
const x1 = tVerts[i1], y1 = tVerts[i1 + 1], z1 = tVerts[i1 + 2];
const x2 = tVerts[i2], y2 = tVerts[i2 + 1], z2 = tVerts[i2 + 2];

const tMinX = Math.min(x0, x1, x2), tMaxX = Math.max(x0, x1, x2);
const tMinZ = Math.min(z0, z1, z2), tMaxZ = Math.max(z0, z1, z2);
if (tMaxX <= allMinX || tMinX >= allMaxX || tMaxZ <= allMinZ || tMinZ >= allMaxZ) continue;

const det = (x1 - x0) * (z2 - z0) - (z1 - z0) * (x2 - x0);
if (Math.abs(det) < 1e-12) continue;
const sign = det > 0 ? 1 : -1;
const invDet = 1 / ((z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2));

for (let qi = 0; qi < quads.length; qi++) {
const q = quads[qi];
if (tMaxX <= q.minX || tMinX >= q.maxX || tMaxZ <= q.minZ || tMinZ >= q.maxZ) continue;

let poly = clipPolyHalfPlane(q.poly, x0, z0, x1, z1, sign);
if (poly.length < 3) continue;
poly = clipPolyHalfPlane(poly, x1, z1, x2, z2, sign);
if (poly.length < 3) continue;
poly = clipPolyHalfPlane(poly, x2, z2, x0, z0, sign);
if (poly.length < 3) continue;

let area2 = 0;
for (let k = 1; k < poly.length - 1; k++) {
area2 += (poly[k][0] - poly[0][0]) * (poly[k + 1][1] - poly[0][1])
- (poly[k][1] - poly[0][1]) * (poly[k + 1][0] - poly[0][0]);
}
if (Math.abs(area2) < 1e-10) continue;

const baseIdx = outVerts.length / 6;
for (let k = 0; k < poly.length; k++) {
const [px, pz, ps, pAcross, pGrade] = poly[k];
const l0 = ((z1 - z2) * (px - x2) + (x2 - x1) * (pz - z2)) * invDet;
const l1 = ((z2 - z0) * (px - x2) + (x0 - x2) * (pz - z2)) * invDet;
const l2 = 1 - l0 - l1;
const py = l0 * y0 + l1 * y1 + l2 * y2 + yBias;
outVerts.push(px, py, pz, ps, pAcross, pGrade);
}

const flip = area2 > 0;
for (let k = 1; k < poly.length - 1; k++) {
if (flip) {
outInds.push(baseIdx, baseIdx + k + 1, baseIdx + k);
} else {
outInds.push(baseIdx, baseIdx + k, baseIdx + k + 1);
}
}
}
}

if (!outInds.length) return null;
const vertices = Float32Array.from(outVerts);
const indices = Uint16Array.from(outInds);

return Object.freeze({
tx,
tz,
lod,
origin: Object.freeze([tx, tz]),
vertices,
indices,
triangles: indices.length / 3,
vertexBytes: vertices.byteLength,
indexBytes: indices.byteLength,
});
}


function trailShaders(atmosphericDepth = false) {
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 trailInfo;
uniform vec3 eye;
uniform vec3 lookAt;
uniform float aspect;
uniform vec2 trailAnchor;
out vec3 point;
out vec3 info;
void main() {
  vec3 worldPos = pos + vec3(trailAnchor.x, 0., trailAnchor.y);
  vec3 d = normalize(lookAt - eye);
  vec3 r = normalize(cross(d, vec3(0., 1., 0.)));
  vec3 u = cross(r, d);
  vec3 delta = worldPos - eye;
  vec3 cam = vec3(dot(delta, r), dot(delta, u), dot(delta, d));
  float size = 1.9 * min(1., aspect);
  gl_Position = vec4(cam.x * size / aspect, cam.y * size, cam.z * 1.02531646 - .20253165, cam.z);
  point = worldPos;
  info = trailInfo;
}`;

const fogBlock = atmosphericDepth
? `
  vec3 ray = point - eye;
  float travel = length(ray);
  float lowerDensity = exp(-2.25 * max(0., mix(eye.y, point.y, .25)));
  float upperDensity = exp(-2.25 * max(0., mix(eye.y, point.y, .75)));
  float density = .16 + .46 * (lowerDensity + upperDensity);
  float opticalDepth = max(travel - .95, 0.) * density;
  float amount = min(.59, 1. - exp(-opticalDepth));
  float facing = max(0., dot(ray / max(travel, .001), vec3(-.786, .168, .595)));
  vec3 airTint = mix(vec3(.39, .56, .65), vec3(.68, .64, .56), facing * facing);
  color = vec4(mix(result, airTint, amount), alpha);
`
: `
  float rayLength = max(length(point - eye) - .55, 0.);
  float midpointHeight = max((eye.y + point.y) * .5, 0.);
  float opticalDepth = rayLength * .65 * exp(-1.7 * midpointHeight);
  float amount = min(.72, 1. - exp(-opticalDepth));
  color = vec4(mix(result, vec3(.37, .54, .62), amount), alpha);
`;

const fragment = `#version 300 es
precision highp float;
in vec3 point;
in vec3 info;
uniform vec3 eye;
out vec4 color;
void main() {
  vec3 n = normalize(cross(dFdx(point), dFdy(point)));
  if (!gl_FrontFacing) n = -n;
  float s = info.x;
  float across = abs(info.y);
  float grade = info.z;
  // Compacted pale gravel/ochre footpath core with darker trodden verge,
  // distinctly legible against green heath and cool grey rock ridges.
  float grain = .5 + .5 * sin(s * 190. + sin(info.y * 13.) * 1.7);
  vec3 coreCol = vec3(.78, .69, .54);
  vec3 vergeCol = vec3(.52, .44, .33);
  vec3 steepGravel = vec3(.72, .65, .56);
  vec3 albedo = mix(coreCol, vergeCol, smoothstep(.52, .94, across));
  albedo = mix(albedo, steepGravel, smoothstep(.30, .68, grade) * .35);
  albedo *= .93 + .12 * grain;
  float light = .57 + .43 * max(0., dot(n, normalize(vec3(-.55, 1., .35))));
  vec3 result = albedo * light;
  float endFade = smoothstep(0., .035, s) * (1. - smoothstep(.965, 1., s));
  float edgeFade = 1. - smoothstep(.82, 1., across);
  float alpha = endFade * edgeFade;
  ${fogBlock}
}`;

return [vertex, fragment];
}

function createStreamedTrail(gl, corridor, atmosphericDepth = false) {
const [vertex, fragment] = trailShaders(atmosphericDepth);
const program = gl.createProgram();
if (!program) throw new Error('Could not allocate streamed trail program');
try {
for (const [kind, body] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
const shader = gl.createShader(kind);
if (!shader) throw new Error('Could not allocate streamed trail shader');
try {
gl.shaderSource(shader, body);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
gl.attachShader(program, shader);
} finally {
gl.deleteShader(shader);
}
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
} catch (e) {
gl.deleteProgram(program);
throw e;
}

const u = Object.fromEntries(
['eye', 'lookAt', 'aspect', 'trailAnchor'].map(k => [k, gl.getUniformLocation(program, k)]),
);
const vao = gl.createVertexArray();
const vb = gl.createBuffer();
const ib = gl.createBuffer();
if (!vao || !vb || !ib) {
if (!gl.isContextLost()) {
if (vao) gl.deleteVertexArray(vao);
if (vb) gl.deleteBuffer(vb);
if (ib) gl.deleteBuffer(ib);
gl.deleteProgram(program);
}
throw new Error('Could not allocate streamed trail buffers');
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vb);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);

let indexCount = 0;
let trailTiles = 0;
let trailBytes = 0;
let trailUploads = 0;
let trailDraws = 0;
let publishedKey = null;
let failedKey = null;
let closed = false;

return {
prepare(tile) {
return buildTrailTileMesh(corridor, tile);
},
publish(visibleSlots) {
if (closed || gl.isContextLost()) return;
const parts = [];
let totalVerts = 0;
let totalIndices = 0;
for (const slot of visibleSlots) {
if (!slot.trail) continue;
parts.push(slot.trail);
totalVerts += slot.trail.vertices.length / 6;
totalIndices += slot.trail.indices.length;
}
trailTiles = parts.length;
if (!parts.length) {
publishedKey = null;
failedKey = null;
indexCount = 0;
trailBytes = 0;
return;
}
const key = parts.map(p => `${p.tx},${p.tz}:${p.lod}`).sort().join('|');
if (key === publishedKey || key === failedKey) return;

const [ox, oz] = corridor.origin;
const verts = new Float32Array(totalVerts * 6);
const inds = new Uint16Array(totalIndices);
let vOff = 0;
let iOff = 0;
let baseVertex = 0;
for (const part of parts) {
const dx = part.origin[0] - ox;
const dz = part.origin[1] - oz;
const srcV = part.vertices;
for (let k = 0; k < srcV.length; k += 6) {
verts[vOff++] = srcV[k] + dx;
verts[vOff++] = srcV[k + 1];
verts[vOff++] = srcV[k + 2] + dz;
verts[vOff++] = srcV[k + 3];
verts[vOff++] = srcV[k + 4];
verts[vOff++] = srcV[k + 5];
}
const srcI = part.indices;
for (let k = 0; k < srcI.length; k++) {
inds[iOff++] = srcI[k] + baseVertex;
}
baseVertex += srcV.length / 6;
}
indexCount = 0;
trailBytes = 0;
publishedKey = null;
failedKey = key;
if (uploadWindowMesh(gl, {vao, vb, ib}, verts, inds) !== 'ready') return;
failedKey = null;
indexCount = totalIndices;
trailBytes = verts.byteLength + inds.byteLength;
trailUploads += 1;
publishedKey = key;
},
draw(anchor, eye, lookAt, aspect) {
trailDraws = 0;
if (closed || gl.isContextLost() || !indexCount) return;
const [ox, oz] = corridor.origin;
gl.useProgram(program);
gl.uniform3fv(u.eye, eye);
gl.uniform3fv(u.lookAt, lookAt);
gl.uniform1f(u.aspect, aspect);
gl.uniform2f(u.trailAnchor, ox - anchor[0], oz - anchor[1]);
gl.enable(gl.BLEND);
gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
gl.bindVertexArray(vao);
gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
gl.bindVertexArray(null);
gl.disable(gl.BLEND);
trailDraws = 1;
},
stats: () => ({
trailTiles,
trailTriangles: indexCount / 3,
trailDraws,
trailBytes,
trailUploads,
trailFailed: failedKey !== null,
}),
dispose() {
if (closed) return;
closed = true;
if (!gl.isContextLost()) {
gl.deleteVertexArray(vao);
gl.deleteBuffer(vb);
gl.deleteBuffer(ib);
gl.deleteProgram(program);
}
},
};
}
return {STREAMED_TRAIL_MODEL,createStreamedTrailCorridor,tileIntersectsTrail,isInsideTrailCorridor,buildTrailTileMesh,createStreamedTrail};
};
m[44]=()=>{

const STREAMED_VALLEY_MIST_MODEL = Object.freeze({
kind: 'analytic-exponential-valley-mist',
researchReference: 'Sean O\'Neil, GPU Gems 2 Ch. 16 (https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-16-accurate-atmospheric-scattering) — exponential density with elevation integrated along the optical path',
heightDecay: 10.5,       // k: scale height H = 1/10.5 ~= 0.095 world units
density: 9.5,            // rho0: optical density at valley floor (y = 0)
startDistance: 0.85,     // keeps immediate foreground geometry crisp
maxOpacity: 0.62,        // upper cap prevents washing out valley detail
coolTint: Object.freeze([0.67, 0.78, 0.86]),
warmTint: Object.freeze([0.80, 0.85, 0.88]),
sunDir: Object.freeze([-0.786, 0.168, 0.595]),
extraDraws: 0,
extraBuffers: 0,
extraTextures: 0,
idleLoopWhenSettled: false,
});

const {
heightDecay: K,
density: RHO0,
startDistance: START_DIST,
maxOpacity: MAX_OPACITY,
coolTint: COOL,
warmTint: WARM,
sunDir: SUN,
} = STREAMED_VALLEY_MIST_MODEL;

function evaluateValleyMist(surfaceColor, eye, point) {
const rx = point[0] - eye[0];
const ry = point[1] - eye[1];
const rz = point[2] - eye[2];
const travel = Math.hypot(rx, ry, rz);
const effectiveTravel = Math.max(travel - START_DIST, 0);

const y0 = Math.max(eye[1], 0);
const y1 = Math.max(point[1], 0);
const yMin = Math.min(y0, y1);
const delta = K * Math.abs(y1 - y0);
const integralFactor = delta < 1e-4
? 1 - 0.5 * delta + (delta * delta) / 6
: (1 - Math.exp(-delta)) / delta;
const pathDensity = Math.exp(-K * yMin) * integralFactor;
const opticalDepth = effectiveTravel * RHO0 * pathDensity;
const opacity = Math.min(MAX_OPACITY, Math.max(0, 1 - Math.exp(-opticalDepth)));

const invTravel = travel > 1e-4 ? 1 / travel : 0;
const facing = Math.max(0, (rx * SUN[0] + ry * SUN[1] + rz * SUN[2]) * invTravel);
const sunMix = 0.35 * facing * facing;
const mistR = COOL[0] + (WARM[0] - COOL[0]) * sunMix;
const mistG = COOL[1] + (WARM[1] - COOL[1]) * sunMix;
const mistB = COOL[2] + (WARM[2] - COOL[2]) * sunMix;

return {
opticalDepth,
opacity,
color: [
surfaceColor[0] + (mistR - surfaceColor[0]) * opacity,
surfaceColor[1] + (mistG - surfaceColor[1]) * opacity,
surfaceColor[2] + (mistB - surfaceColor[2]) * opacity,
],
};
}

const valleyMistGLSL = `
vec3 applyValleyMist(vec3 surfaceColor, vec3 eyePos, vec3 worldPoint) {
  vec3 ray = worldPoint - eyePos;
  float travel = length(ray);
  float effectiveTravel = max(travel - ${START_DIST}, 0.);
  float y0 = max(eyePos.y, 0.);
  float y1 = max(worldPoint.y, 0.);
  float yMin = min(y0, y1);
  float delta = ${K} * abs(y1 - y0);
  float integralFactor = delta < 1e-4
    ? (1. - .5 * delta + (delta * delta) * .16666667)
    : (1. - exp(-delta)) / delta;
  float pathDensity = exp(-${K} * yMin) * integralFactor;
  float opticalDepth = effectiveTravel * ${RHO0} * pathDensity;
  float opacity = min(${MAX_OPACITY}, 1. - exp(-opticalDepth));
  float facing = max(0., dot(ray / max(travel, 1e-4), vec3(${SUN[0]}, ${SUN[1]}, ${SUN[2]})));
  vec3 mistTint = mix(vec3(${COOL[0]}, ${COOL[1]}, ${COOL[2]}), vec3(${WARM[0]}, ${WARM[1]}, ${WARM[2]}), .35 * facing * facing);
  return mix(surfaceColor, mistTint, opacity);
}
`;
return {STREAMED_VALLEY_MIST_MODEL,evaluateValleyMist,valleyMistGLSL};
};
m[45]=()=>{
const {createRidgedUplandSampler, createWorldTerrainTile}=load(1);
const {carveRiverHeight,
createStreamedRiverCorridor,
isInsideRiverChannel,}=load(41);
const {createStreamedTrailCorridor,
isInsideTrailCorridor,}=load(43);

const PROFILE_FLAGS = new Set([
'adaptive', 'haze', 'large', 'compact', 'ridges', 'material', 'air', 'forest',
'strata', 'shallows', 'waterHorizonFade', 'shorelineFoam', 'river',
'valleyMist', 'alpine', 'talus', 'dusk', 'biomes', 'clouds', 'wind', 'trail',
]);

function createStreamedWorld({ profile = {}, seed, origin } = {}) {
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
throw new RangeError('Streamed world seed must be an unsigned 32-bit integer');
}
if (!Array.isArray(origin) || origin.length !== 2 ||
![...origin].every(n => Number.isSafeInteger(n) && Math.abs(n) < 0x40000000)) {
throw new RangeError('Streamed world origin must be a tile pair inside the residency envelope');
}
if (profile === null || typeof profile !== 'object' ||
![Object.prototype, null].includes(Object.getPrototypeOf(profile)) ||
Object.entries(profile).some(([name, enabled]) => !PROFILE_FLAGS.has(name) || typeof enabled !== 'boolean')) {
throw new TypeError('Streamed world profile must contain only supported boolean flags');
}
const terrainMode = Object.freeze({ ...profile });
const worldOrigin = Object.freeze([...origin]);
const [originX, originZ] = worldOrigin;
const { large: largeWorld = false, compact: compactWorld = false, ridges, material, haze,
air, forest, strata, shallows, waterHorizonFade, shorelineFoam, river, valleyMist,
alpine, talus, dusk, biomes, clouds, wind, trail } = terrainMode;
if ((compactWorld || material || forest || river || trail || talus || waterHorizonFade) && !largeWorld) {
throw new RangeError('This streamed world profile requires local coordinates');
}
if ((river || trail || talus) && !ridges) {
throw new RangeError('Streamed river, trail and talus require ridged terrain');
}
if (river && trail) {
throw new RangeError('Streamed river and trail cannot share a world without a joint corridor policy');
}
if ((air || valleyMist) && (!material || !haze)) {
throw new RangeError('Streamed atmospheric depth and valley mist require weathered terrain with haze');
}
if ((strata || alpine || biomes || clouds) && !material) {
throw new RangeError('Streamed terrain effects require weathered terrain');
}
if ((waterHorizonFade || dusk) && !haze) {
throw new RangeError('Streamed water horizon and dusk require haze');
}
if (shorelineFoam && (!shallows || !material)) {
throw new RangeError('Streamed shoreline foam requires shallow water and weathered terrain');
}
if (wind && (!forest || !biomes)) {
throw new RangeError('Streamed wind requires a moisture biome forest');
}
if (clouds && (dusk || wind)) {
throw new RangeError('Streamed cloud shade requires static daylight');
}
const sampleRidgedWorld = (s, x, z) =>
createRidgedUplandSampler(s, Math.floor(x), Math.floor(z))(s, x, z);
const riverCorridor = terrainMode.river === true
? createStreamedRiverCorridor(
seed,
worldOrigin,
sampleRidgedWorld,
)
: null;
const trailCorridor = terrainMode.trail === true
? createStreamedTrailCorridor(
seed,
worldOrigin,
sampleRidgedWorld,
)
: null;
const rendererOptions = Object.freeze({
buildMesh: ({ x, z, variant }) => {
const baseSampler = terrainMode.ridges ? createRidgedUplandSampler(seed, x, z) : undefined;
const sampleHeight = riverCorridor && baseSampler
? (s, wx, wz) => carveRiverHeight(riverCorridor, wx, wz, baseSampler(s, wx, wz))
: baseSampler;
return createWorldTerrainTile(seed, x, z, {
localCoordinates: largeWorld,
lod: variant,
sampleHeight,
});
},
localCoordinates: largeWorld,
cullTiles: largeWorld,
compactGrid: compactWorld,
weatheredMaterial: terrainMode.material === true,
atmosphericDepth: terrainMode.air === true,
streamDusk: terrainMode.dusk === true,
moistureBiome: terrainMode.biomes === true,
cloudShade: terrainMode.clouds === true,
biomeSeed: seed,
shallowWater: terrainMode.shallows === true,
waterHorizonFade: terrainMode.waterHorizonFade === true,
shorelineFoam: terrainMode.shorelineFoam === true,
valleyMist: terrainMode.valleyMist === true,
inclinedStrata: terrainMode.strata === true,
alpine: terrainMode.alpine === true,
streamedForest: terrainMode.forest ? {
seed,
origin: worldOrigin,
biomeAware: terrainMode.biomes === true,
wind: terrainMode.wind === true,
cloudShade: terrainMode.clouds === true,
excludePoint: riverCorridor
? (wx, wz) => isInsideRiverChannel(riverCorridor, wx, wz)
: trailCorridor
? (wx, wz) => isInsideTrailCorridor(trailCorridor, wx, wz)
: null,
} : null,
streamedRiver: riverCorridor ? { corridor: riverCorridor } : null,
streamedTrail: trailCorridor ? { corridor: trailCorridor } : null,
streamedTalus: terrainMode.talus ? { seed, origin: worldOrigin } : null,
shareIndices: true,
haze: terrainMode.haze === true,
selectVariant: terrainMode.adaptive ? (x, z, plan) => `${x-originX},${z-originZ}` === plan ? 'fine' : 'coarse' : null,
});
for (const layer of ['streamedForest', 'streamedRiver', 'streamedTrail', 'streamedTalus']) {
if (rendererOptions[layer]) Object.freeze(rendererOptions[layer]);
}

return Object.freeze({
origin: worldOrigin,
profile: terrainMode,
seed,
rendererOptions,
toWorldTile: ([x, z]) => [x + originX, z + originZ],
toLocalTile: ([x, z]) => [x - originX, z - originZ],
});
}
return {createStreamedWorld};
};
m[46]=()=>{
const STREAM_ENDURANCE_PLAN=Object.freeze({
id:'PRISM-QA-STREAM-V1',warmupMs:10000,measureMs:300000,windowMs:30000,
minIntervals:120,maxIntervals:65536,maxLegs:4096,
});
const SCENES=Object.freeze({
'#large-world':'large-world-expanded',
'#large-world+compact':'large-world-compact',
'#large-world+compact+shallows':'shallow-inlets-compact',
'#large-world+compact+ridges+material':'weathered-ridges-compact',
'#large-world+compact+ridges+material+air+forest':'wooded-ridges-compact',
});
const ROUTE=Object.freeze([[1,0],[1,0],[0,1],[0,1],[-1,0],[-1,0],[0,-1],[0,-1]].map(Object.freeze));
function selectStreamingEndurance(search, hash){
const values=new URLSearchParams(search).getAll('qa');
return values.length===1&&values[0]==='stream-endurance'&&Object.hasOwn(SCENES,hash)?SCENES[hash]:null;
}
const finite=n=>typeof n==='number'&&Number.isFinite(n);
function stats(values){
if(!values.length)return {n:0,medianMs:null,p95Ms:null};
const v=values.slice().sort((a,b)=>a-b), n=v.length;
return {n, medianMs:(v[(n-1)>>1]+v[n>>1])/2,p95Ms:v[Math.ceil(n*.95)-1]};
}
const same=(a,b)=>a?.[0]===b?.[0]&&a?.[1]===b?.[1];
function createStreamingEnduranceDriver(scene) {
if(!Object.values(SCENES).includes(scene))throw new RangeError('Unknown benchmark scene');
const config=STREAM_ENDURANCE_PLAN;
let mode='ready',reason=null,basis=null,warmAt=null,measureAt=null,lastAt=null,elapsed=0,warmupElapsedMs=0;
let leg=0, measuredLegs=0, awaiting=null,pass=null,report=null;
const intervals=[],windows=Array.from({length:10},()=>[]);
const actions=move=>({phase:mode,needsFrame:mode==='warmup'||mode==='measure',move});
function finish(to,why){
mode=to;reason=why;
const buckets=windows.map((samples,i)=>({startMs:i*config.windowMs,endMs:(i+1)*config.windowMs,...stats(samples)}));
const total=stats(intervals), first=buckets[0],last=buckets.at(-1);
report=Object.freeze({id:config.id,scene,status:mode,reason,
elapsedMs:elapsed,warmupElapsedMs,completedLegs:leg,completedMeasuredLegs:measuredLegs,
...total,windows:Object.freeze(buckets.map(Object.freeze)),
firstToLastP95DeltaMs:first.n&&last.n?last.p95Ms-first.p95Ms:null,
metric:'successful-frame RAF interval (ms); not direct display presentation, GPU or thermal timing',
workload:'timing only; collect GL requests in a separate opt-in pass',
});
return actions(null);
}
function start(frame){
if(mode!=='ready'||!frame||frame.visible!==true||frame.reducedMotion!==false||
!frame.settled||!same(frame.center,[0,0])||!finite(frame.timestamp)||frame.timestamp<0||
!Number.isSafeInteger(frame.contextEpoch)||frame.contextEpoch<0||
typeof frame.profile!=='string'||!frame.profile||frame.profile.length>80)return false;
basis={profile:frame.profile,contextEpoch:frame.contextEpoch};
lastAt=frame.timestamp; mode='warmup'; pass=0; return true;
}
function step(frame){
if(mode!=='warmup'&&mode!=='measure')return actions(null);
if(!frame||frame.visible!==true)return finish('cancelled','hidden');
if(frame.reducedMotion!==false)return finish('cancelled','motion-preference-changed');
if(frame.contextEpoch!==basis.contextEpoch)return finish('cancelled','context-changed');
if(frame.profile!==basis.profile)return finish('cancelled','profile-changed');
if(frame.ok!==true)return finish('cancelled','render-failed');
const t=frame.timestamp;
if(!finite(t)||t<=lastAt)return finish('cancelled','invalid-frame-clock');
if(warmAt===null) warmAt=t;
if(awaiting&&frame.settled){
if(!same(frame.center,awaiting.center))return finish('cancelled','route-diverged');
leg++;
if(mode==='measure'&&awaiting.measure)measuredLegs++;
awaiting=null;
}
if(mode==='warmup'&&t-warmAt>=config.warmupMs){warmupElapsedMs=t-warmAt;mode='measure';measureAt=t;}
else if(mode==='measure'){
elapsed=t-measureAt;
const n=t-lastAt;
if(intervals.length>=config.maxIntervals)return finish('cancelled','sample-limit');
intervals.push(n);
const i=Math.min(windows.length-1, Math.floor((lastAt-measureAt)/config.windowMs));
windows[i].push(n);
if(elapsed>=config.measureMs){
return intervals.length>=config.minIntervals&&measuredLegs>=ROUTE.length&&windows.every(v=>v.length)
? finish('completed',null) : finish('cancelled','insufficient-route-or-samples');
}
}
lastAt=t;
if(!frame.settled||awaiting)return actions(null);
if(!Array.isArray(frame.center)||frame.center.length!==2||!frame.center.every(Number.isSafeInteger))
return finish('cancelled','invalid-center');
if(leg>=config.maxLegs)return finish('cancelled','leg-limit');
const next=ROUTE[pass++ % ROUTE.length];
awaiting={center:[frame.center[0]+next[0],frame.center[1]+next[1]],measure:mode==='measure'};
return actions([...next]);
}
const allowed=new Set(['hidden','context-lost','profile-changed','motion-preference-changed','pagehide','stopped','external-input']);
return {
start,step,
abort(why='stopped'){return mode==='warmup'||mode==='measure'?finish('cancelled',allowed.has(why)?why:'stopped'):actions(null);},
report:()=>report,
};
}
return {STREAM_ENDURANCE_PLAN,selectStreamingEndurance,createStreamingEnduranceDriver};
};
m[47]=()=>{
const {coastalViewRay,createTerrainPicker}=load(49);

function makeTerrainTapTracker(slop=7){
const active=new Map();
function move(id,x,y){
const start=active.get(id);
if(start&&Math.hypot(x-start.x,y-start.y)>slop)start.valid=false;
}
return {
start(id,x,y){
const alone=active.size===0;
if(!alone)for(const start of active.values())start.valid=false;
active.set(id,{x,y,valid:alone});
},
move,
end(id,x,y){
move(id,x,y);
const yes=active.get(id)?.valid&&active.size===1;
active.delete(id);
return Boolean(yes);
},
cancel(id){active.delete(id);},
reset(){active.clear();},
};
}
function attachTerrainInspector({canvas,nav,readTerrain,readEye,isLost}){
const button=document.createElement('button');
button.type='button';
button.textContent='Inspect terrain';
button.setAttribute('aria-pressed','false');
const label=document.createElement('output');
label.className='terrain-inspector-output';
label.id='terrain-inspection';
label.setAttribute('aria-live','polite');
label.hidden=true;
button.setAttribute('aria-controls',label.id);
nav.prepend(button);
nav.append(label);
const taps=makeTerrainTapTracker();
let armed=false,lastTerrain,pick;
const ready='Tap the canvas, or focus it and press Enter.';
function choose(x,y){
if(!armed)return;
if(isLost()){label.textContent='Graphics are recovering.';return;}
const rect=canvas.getBoundingClientRect();
if(rect.width<=0||rect.height<=0||canvas.height<=0)return;
const cx=2*(x-rect.left)/rect.width-1,cy=1-2*(y-rect.top)/rect.height;
if(Math.abs(cx)>1||Math.abs(cy)>1)return;
const mesh=readTerrain();
if(!mesh)return;
if(mesh!==lastTerrain){pick=createTerrainPicker(mesh);lastTerrain=mesh;}
const hit=pick(coastalViewRay(readEye(),canvas.width/canvas.height,cx,cy));
label.textContent=hit
? `Terrain x ${hit.point[0].toFixed(3)}, z ${hit.point[2].toFixed(3)}; surface ${hit.point[1].toFixed(3)}, elevation ${hit.elevation.toFixed(3)}.`
: 'No terrain at that point.';
}
button.addEventListener('click',()=>{
armed=!armed;
taps.reset();
button.setAttribute('aria-pressed',String(armed));
label.hidden=!armed;
label.textContent=armed?ready:'';
});
canvas.addEventListener('pointerdown',e=>{if(armed&&e.button===0)taps.start(e.pointerId,e.clientX,e.clientY);});
canvas.addEventListener('pointermove',e=>{if(armed)taps.move(e.pointerId,e.clientX,e.clientY);});
canvas.addEventListener('pointerup',e=>{if(armed&&taps.end(e.pointerId,e.clientX,e.clientY))choose(e.clientX,e.clientY);});
for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>taps.cancel(e.pointerId));
canvas.addEventListener('keydown',e=>{
if(!armed||e.key!=='Enter'||e.repeat)return;
e.preventDefault();
const r=canvas.getBoundingClientRect();
choose(r.left+r.width/2,r.top+r.height/2);
});
return { reset(){lastTerrain=undefined;pick=undefined;taps.reset();if(armed)label.textContent=ready;} };
}
return {makeTerrainTapTracker,attachTerrainInspector};
};
m[48]=()=>{
function terrainMoistureCorners(seed, x, z) {
const cellX = Math.floor(x / 2), cellZ = Math.floor(z / 2);
function corner(cx, cz) {
let h = seed ^ Math.imul(cx, 0x9e3779b1) ^ Math.imul(cz, 0x85ebca77);
h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
return ((h ^ (h >>> 16)) >>> 16) / 65536;
}
return [corner(cellX, cellZ), corner(cellX + 1, cellZ),
corner(cellX, cellZ + 1), corner(cellX + 1, cellZ + 1)];
}

const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (lo, hi, x) => smooth(Math.max(0, Math.min(1, (x - lo) / (hi - lo))));
function wetnessAtRoot(seed, tileX, tileZ, localX, localZ, bedHeight, corners = terrainMoistureCorners(seed, tileX, tileZ)) {
const sx = smooth(((tileX & 1) + localX) / 2);
const sz = smooth(((tileZ & 1) + localZ) / 2);
const proxy = lerp(lerp(corners[0], corners[1], sx), lerp(corners[2], corners[3], sx), sz);
return ramp(.25, .63, .12 + .84 * proxy - .34 * ramp(.18, .65, bedHeight));
}
function draw(seed, tileX, tileZ, localX, localZ) {
let h = seed ^ Math.imul(tileX, 0x9e3779b1) ^ Math.imul(tileZ, 0x85ebca77)
^ Math.imul(Math.round(32 * localX), 0xc2b2ae3d) ^ Math.imul(Math.round(32 * localZ), 0x27d4eb2f);
h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}
function selectBiomeGrove(seed, tileX, tileZ, grove) {
const corners = terrainMoistureCorners(seed, tileX, tileZ);
const selected = [];
for (let k = 0; k < grove.length; k += 8) {
const [x, h, z] = grove.subarray(k, k + 3);
const wet = wetnessAtRoot(seed, tileX, tileZ, x, z, h, corners);
if (draw(seed,tileX,tileZ,x,z) < .33 + .67 * wet) selected.push(...grove.subarray(k, k + 8));
}
return Float32Array.from(selected);
}
return {terrainMoistureCorners,wetnessAtRoot,selectBiomeGrove};
};
m[49]=()=>{
const eps=1e-10;
const finite3=v=>v?.length===3&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&Number.isFinite(v[2]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function unit(v){
const length=Math.hypot(...v);
if(!Number.isFinite(length)||length<=eps)throw new RangeError('Invalid direction');
return v.map(x=>x/length);
}

function coastalViewRay(eye,aspect,x,y){
if(!finite3(eye)||!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1||Math.abs(y)>1){
throw new RangeError('Invalid coastal camera or screen coordinate');
}
const forward=unit([-eye[0],.12-eye[1],-eye[2]]);
const right=unit(cross(forward,[0,1,0])), up=cross(right,forward);
const scale=1.9*Math.min(1,aspect);
const direction=unit([0,1,2].map(i=>forward[i]+right[i]*x*aspect/scale+up[i]*y/scale));
const depthPerUnit=dot(direction,forward);
return {origin:Array.from(eye),direction,
near:.20253165/(1.02531646+1)/depthPerUnit,
far:.20253165/(1.02531646-1)/depthPerUnit};
}

function createTerrainPicker(mesh){
const {vertices:v,indices:tri}=mesh??{};
if(!(v instanceof Float32Array)||v.length<12||v.length%4||
!(tri instanceof Uint16Array||tri instanceof Uint32Array)||tri.length<3||tri.length%3||
v.length/4>65536||tri.length/3>65536)throw new RangeError('Invalid or oversized terrain packet');
for(const value of v)if(!Number.isFinite(value))throw new RangeError('Non-finite terrain vertex');
for(const i of tri)if(i*4>=v.length)throw new RangeError('Terrain triangle index out of bounds');
return function pick(ray){
const {origin,direction,near=0,far=Infinity}=ray??{};
if(!finite3(origin)||!finite3(direction)||!Number.isFinite(near)||near<0||
!(far===Infinity||Number.isFinite(far))||far<near)throw new RangeError('Invalid pick ray');
const [dx,dy,dz]=unit(Array.from(direction));
const [ox,oy,oz]=origin;
let nearest=far, hit=null;
for(let i=0;i<tri.length;i+=3){
const a=tri[i]*4,b=tri[i+1]*4,c=tri[i+2]*4;
const ax=v[a],ay=v[a+1],az=v[a+2];
const ux=v[b]-ax,uy=v[b+1]-ay,uz=v[b+2]-az;
const vx=v[c]-ax,vy=v[c+1]-ay,vz=v[c+2]-az;
const px=dy*vz-dz*vy,py=dz*vx-dx*vz,pz=dx*vy-dy*vx;
const det=ux*px+uy*py+uz*pz;
if(Math.abs(det)<=eps)continue;
const tx=ox-ax,ty=oy-ay,tz=oz-az;
const u=(tx*px+ty*py+tz*pz)/det;
if(u < -eps||u > 1+eps)continue;
const qx=ty*uz-tz*uy,qy=tz*ux-tx*uz,qz=tx*uy-ty*ux;
const w=(dx*qx+dy*qy+dz*qz)/det;
if(w < -eps||u+w > 1+eps)continue;
const d=(vx*qx+vy*qy+vz*qz)/det;
if(d<near||d>nearest || (hit&&Math.abs(d-nearest)<=eps))continue;
const elevation=(1-u-w)*v[a+3]+u*v[b+3]+w*v[c+3];
nearest=d;
hit={triangle:i/3,distance:d,point:[ox+dx*d,oy+dy*d,oz+dz*d],elevation,
barycentric:[1-u-w,u,w]};
}
return hit;
};
}
return {coastalViewRay,createTerrainPicker};
};
m[50]=()=>{
const profiles = new Map();
const scenes = new Map();
for (const [hash, profile, scene] of [
['#adaptive-lod', {adaptive:true,haze:false}],
['#haze', {adaptive:false,haze:true}],
['#large-world', {adaptive:true,haze:true,large:true}],
['#large-world+compact', {adaptive:true,haze:true,large:true,compact:true}],
['#large-world+compact+shallows', {adaptive:true,haze:true,large:true,compact:true,shallows:true}],
['#large-world+compact+shallows+horizon', {adaptive:true,haze:true,large:true,compact:true,shallows:true,waterHorizonFade:true}],
['#large-world+compact+forest', {adaptive:true,haze:true,large:true,compact:true,forest:true}],
['#large-world+compact+material', {adaptive:true,haze:true,large:true,compact:true,material:true}],
['#large-world+compact+ridges', {adaptive:true,haze:true,large:true,compact:true,ridges:true}],
['#large-world+compact+ridges+material', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true}, 'stream-ridges'],
['#large-world+compact+ridges+material+strata', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,strata:true}],
['#large-world+compact+ridges+material+air', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true}],
['#large-world+compact+ridges+material+air+forest', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true}, 'stream-wooded'],
['#large-world+compact+ridges+material+air+forest+strata+shallows+horizon', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,strata:true,shallows:true,waterHorizonFade:true}, 'stream-ridges-coast'],
['#large-world+compact+ridges+material+air+forest+strata+shallows+horizon+foam', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,strata:true,shallows:true,waterHorizonFade:true,shorelineFoam:true}, 'stream-surf-inlets'],
['#large-world+compact+ridges+material+air+forest+strata+shallows+horizon+river', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,strata:true,shallows:true,waterHorizonFade:true,river:true}, 'stream-river-valley'],
['#large-world+compact+ridges+material+air+forest+strata+shallows+horizon+river+mist', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,strata:true,shallows:true,waterHorizonFade:true,river:true,valleyMist:true}],
['#large-world+compact+ridges+material+alpine', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,alpine:true}, 'stream-alpine'],
['#large-world+compact+ridges+material+alpine+talus', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,alpine:true,talus:true}, 'stream-alpine-scree'],
['#large-world+compact+ridges+material+air+forest+dusk', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,dusk:true}, 'stream-wooded-dusk'],
['#large-world+compact+ridges+material+air+forest+biomes', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,biomes:true}, 'stream-biomes'],
['#large-world+compact+ridges+material+air+forest+biomes+clouds', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,biomes:true,clouds:true}, 'stream-cloud-shade'],
['#large-world+compact+ridges+material+air+forest+biomes+wind', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,biomes:true,wind:true}, 'stream-windy-groves'],
['#large-world+compact+ridges+material+air+forest+biomes+trail', {adaptive:true,haze:true,large:true,compact:true,ridges:true,material:true,air:true,forest:true,biomes:true,trail:true}, 'stream-upland-trail'],
['#adaptive-lod+haze', {adaptive:true,haze:true}, 'stream-haze'],
]) {
profiles.set(hash, Object.freeze(profile));
if (scene) scenes.set(scene, hash);
}

const terrainProfileForHash = hash => profiles.get(hash);

const streamingSceneHash = scene => scenes.get(scene);
return {terrainProfileForHash,streamingSceneHash};
};
m[51]=()=>{
function createTerrainResidency({ createTile, retireTile, selectVariant = null }) {
if (typeof createTile !== 'function' || typeof retireTile !== 'function')
throw new TypeError('Tile lifecycle callbacks are required');
if (selectVariant !== null && typeof selectVariant !== 'function')
throw new TypeError('Tile variant selector must be a function');
let desiredPlan = null;
let active = [];
let desired = [];
let closed = false;
const tiles = new Map();

function sweep() {
const keep = new Set([...active, ...desired].map(tile => tile.key));
for (const [key, value] of tiles) {
if (!keep.has(key)) {
tiles.delete(key);
retireTile(value);
}
}
}

function request(x, z, plan = null) {
if (closed) throw new Error('Terrain residency is closed');
if (![x, z].every(v => Number.isSafeInteger(v) && Math.abs(v) < 0x40000000))
throw new RangeError('Expected bounded integer tile coordinates');
if (desired[0]?.x === x && desired[0]?.z === z && desiredPlan === plan) return false;
const window = [];
for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
const tx = x + dx, tz = z + dz, coord = `${tx},${tz}`;
const tile = { x: tx, z: tz, key: coord, distance: dx*dx+dz*dz };
if (selectVariant) {
const variant = selectVariant(tx, tz, plan);
if (typeof variant !== 'string' || !variant || variant.includes(':'))
throw new TypeError('Expected a nonempty tile variant without separators');
tile.variant = variant;
tile.key = `${coord}:${variant}`;
}
window.push(Object.freeze(tile));
}
window.sort((a,b) => a.distance-b.distance || a.z-b.z || a.x-b.x);
desired = window;
desiredPlan = plan;
sweep();
return true;
}

function step(budget = 2) {
if (closed) throw new Error('Terrain residency is closed');
if (!Number.isInteger(budget) || budget < 0 || budget > 9)
throw new RangeError('Tile budget must be between zero and nine');
let built = 0;
for (const tile of desired) {
if (built >= budget) break;
if (tiles.has(tile.key)) continue;
const value = createTile(tile);
if (value == null) throw new Error('Tile creation produced no value');
tiles.set(tile.key, value);
built++;
}
const pending = desired.reduce((n, tile) => n + Number(!tiles.has(tile.key)), 0);
const changed = pending === 0 && active !== desired;
if (changed) {
active = desired;
sweep();
}
return {built,pending,changed};
}

return {
request, step,
visible: () => active.map(tile => tiles.get(tile.key)),
activeCenter: () => (active[0] ? [active[0].x, active[0].z] : null),
retainedCount: () => tiles.size,
dispose() {
if (closed) return;
closed=true;
active=[];
desired=[];
sweep();
},
};
}
return {createTerrainResidency};
};
m[52]=()=>{

const TERRAIN_STREAM_VIEW_MODEL = Object.freeze({
kind: 'continuous-resident-window-terrain-view',
referenceUrl: 'https://hhoppe.com/proj/geomclipmap/',
referenceScope: 'Moving viewer-centered resident window and overlapping tile reuse principle only; no copied code',
maxUploadsPerFrame: 2,
maxSpanFromActiveCenter: 0.65,
prefetchLeadTiles: 0.35,
maxStepDtMs: 50,
defaultSpeedTilesPerSec: 2.6,
idleLoopWhenSettled: false,
});

function clamp(v, lo, hi) {
return Math.min(hi, Math.max(lo, v));
}

function nextAdjacentCenter(active, target, view, reducedMotion) {
if (!active) return [target[0], target[1]];
const dx = target[0] - active[0];
const dz = target[1] - active[1];
if (dx === 0 && dz === 0) return [active[0], active[1]];
const stepX = Math.abs(dx) >= Math.abs(dz) ? Math.sign(dx) : 0;
const stepZ = stepX === 0 ? Math.sign(dz) : 0;
if (reducedMotion || !view) {
return [active[0] + stepX, active[1] + stepZ];
}
const progress = (view[0] - active[0]) * stepX + (view[1] - active[1]) * stepZ;
if (progress >= TERRAIN_STREAM_VIEW_MODEL.prefetchLeadTiles) {
return [active[0] + stepX, active[1] + stepZ];
}
return [active[0], active[1]];
}

function createTerrainStreamView({
limit = 64,
speedTilesPerSec = TERRAIN_STREAM_VIEW_MODEL.defaultSpeedTilesPerSec,
maxStepDtMs = TERRAIN_STREAM_VIEW_MODEL.maxStepDtMs,
maxSpanFromActive = TERRAIN_STREAM_VIEW_MODEL.maxSpanFromActiveCenter,
} = {}) {
let target = [0, 0];
let view = null;
let activeCenter = null;
let lastTimestamp = null;

function move(dx, dz) {
if (!Number.isInteger(dx) || !Number.isInteger(dz)) {
throw new RangeError('Move delta must be integer tile steps.');
}
target = [
clamp(target[0] + dx, -limit, limit),
clamp(target[1] + dz, -limit, limit),
];
return {
target: [target[0], target[1]],
requestCenter: nextAdjacentCenter(activeCenter, target, view, false),
};
}

function step({
timestamp = 0,
committedCenter = null,
pending = 0,
reducedMotion = false,
visible = true,
} = {}) {
activeCenter = committedCenter ? [committedCenter[0], committedCenter[1]] : null;

if (!activeCenter) {
lastTimestamp = null;
return {
ready: false,
view: null,
activeCenter: null,
target: [target[0], target[1]],
requestCenter: [target[0], target[1]],
needsFrame: visible && pending > 0,
};
}

if (!view) {
view = [activeCenter[0], activeCenter[1]];
}

if (!visible) {
lastTimestamp = null;
return {
ready: true,
view: [view[0], view[1]],
activeCenter: [activeCenter[0], activeCenter[1]],
target: [target[0], target[1]],
requestCenter: null,
needsFrame: false,
};
}

if (reducedMotion) {
lastTimestamp = null;
view = [activeCenter[0], activeCenter[1]];
const nextReq = nextAdjacentCenter(activeCenter, target, view, true);
const settled = activeCenter[0] === target[0] && activeCenter[1] === target[1] && pending === 0;
return {
ready: true,
view: [view[0], view[1]],
activeCenter: [activeCenter[0], activeCenter[1]],
target: [target[0], target[1]],
requestCenter: nextReq,
needsFrame: !settled,
};
}

const rawDt = lastTimestamp === null ? 16.6667 : Math.max(0, timestamp - lastTimestamp);
const dtSec = Math.min(rawDt, maxStepDtMs) / 1000;
lastTimestamp = timestamp;

const rx = target[0] - view[0];
const rz = target[1] - view[1];
const dist = Math.hypot(rx, rz);
const maxMove = speedTilesPerSec * dtSec;
let nx = view[0];
let nz = view[1];
if (dist <= maxMove || dist < 1e-6) {
nx = target[0];
nz = target[1];
} else {
nx += (rx / dist) * maxMove;
nz += (rz / dist) * maxMove;
}

view = [
clamp(nx, activeCenter[0] - maxSpanFromActive, activeCenter[0] + maxSpanFromActive),
clamp(nz, activeCenter[1] - maxSpanFromActive, activeCenter[1] + maxSpanFromActive),
];

const nextReq = nextAdjacentCenter(activeCenter, target, view, false);
const atTarget =
Math.abs(view[0] - target[0]) < 1e-6 &&
Math.abs(view[1] - target[1]) < 1e-6 &&
activeCenter[0] === target[0] &&
activeCenter[1] === target[1];
if (atTarget) {
view = [target[0], target[1]];
}
const needsFrame = !atTarget || pending > 0;
if (!needsFrame) {
lastTimestamp = null;
}

return {
ready: true,
view: [view[0], view[1]],
activeCenter: [activeCenter[0], activeCenter[1]],
target: [target[0], target[1]],
requestCenter: nextReq,
needsFrame,
};
}

return {
move,
step,
getTarget: () => [target[0], target[1]],
getView: () => (view ? [view[0], view[1]] : null),
getActiveCenter: () => (activeCenter ? [activeCenter[0], activeCenter[1]] : null),
onVisibilityHidden() {
lastTimestamp = null;
},
onContextLost() {
activeCenter = null;
view = null;
lastTimestamp = null;
},
};
}

function createTerrainLodFocus(initial = [0, 0]) {
let focus = normalizeCenter(initial);
function normalizeCenter(center) {
if (!Array.isArray(center) || center.length !== 2 || !center.every(Number.isSafeInteger))
throw new RangeError('Expected an integer tile center');
return center.slice();
}
return {
reset(center) { focus = normalizeCenter(center); },
plan(center, view = null) {
const [x, z] = normalizeCenter(center);
if (view !== null) {
if (!Array.isArray(view) || view.length !== 2 || !view.every(Number.isFinite))
throw new RangeError('Expected a finite view position');
focus = focus.map((axis, i) => view[i] >= axis + .625 ? Math.floor(view[i] + .375) :
view[i] <= axis - .625 ? Math.ceil(view[i] - .375) : axis);
}
return `${clamp(focus[0], x - 1, x + 1)},${clamp(focus[1], z - 1, z + 1)}`;
}
};
}
return {TERRAIN_STREAM_VIEW_MODEL,createTerrainStreamView,createTerrainLodFocus};
};
m[53]=()=>{
const {VEGETATION_STRIDE}=load(54);
const {VEGETATION_TEMPLATES}=load(56);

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

function sampleIndexedVegetationFootprint({ vertices, indices }, center, ring) {
const x = ring.map(p => p.x), z = ring.map(p => p.z);
const left = Math.min(center.x, ...x), right = Math.max(center.x, ...x);
const near = Math.min(center.z, ...z), far = Math.max(center.z, ...z);
let height, minimum = Infinity;
for (let i = 0; i < indices.length; i += 3) {
const a = indices[i] * 4, b = indices[i + 1] * 4, c = indices[i + 2] * 4;
if (Math.min(vertices[a], vertices[b], vertices[c]) > right ||
Math.max(vertices[a], vertices[b], vertices[c]) < left ||
Math.min(vertices[a + 2], vertices[b + 2], vertices[c + 2]) > far ||
Math.max(vertices[a + 2], vertices[b + 2], vertices[c + 2]) < near) continue;
const triangle = [a, b, c].map(k => ({x: vertices[k], y: vertices[k + 1], z: vertices[k + 2]}));
const [p, q, r] = triangle;
const orientation = Math.sign(cross(p, q, r));
if (!orientation) continue;
if (height === undefined && cross(p, q, center) * orientation >= 0 &&
cross(q, r, center) * orientation >= 0 && cross(r, p, center) * orientation >= 0)
height = atTriangle(triangle, center);
const overlap = clip(clip(clip(ring, p, q, orientation), q, r, orientation), r, p, orientation);
for (const point of overlap) minimum = Math.min(minimum, atTriangle(triangle, point));
}
if (!Number.isFinite(height) || !Number.isFinite(minimum))
throw new RangeError('Forest footprint lies outside the submitted tile');
return {height, minimum};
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
return {sampleIndexedVegetationFootprint,createVegetationGroundSampler,groundVegetationPacket};
};
m[54]=()=>{
const {heightAt, terrainY}=load(61);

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
m[55]=()=>{
const {createRenderer}=load(15);
const {ATMOSPHERE_GLSL,
ATMOSPHERE_UNIFORM_NAMES,
applyAtmosphereUniforms,
getAtmospherePreset,}=load(21);
const {DAYLIGHT_UNIFORM_NAMES,
applyDaylightUniforms,
getDaylightPreset,}=load(26);
const {VEGETATION_STRIDE}=load(54);
const {VEGETATION_TEMPLATES}=load(56);
const {groundVegetationPacket}=load(53);
const {createVegetationPacket}=load(54);

const VEGETATION_WIND_MODEL = Object.freeze({
kind: 'height-weighted-vertex-sway',
researchReference: 'Tiago Sousa, GPU Gems 3 Ch. 16 height-weighted wind principle only; no copied source, leaf flutter model, or full weather claim',
phaseRange: '[0, 1] periodic',
offAmplitude: 0,
maxAmplitude: 1,
defaultAmplitude: 0,
anchorsTreeBasesAndLoweredRoots: true,
extraDraws: 0,
extraBufferBytes: 0,
internalPlaybackLoop: false,
});

function normalizeVegetationWind(wind = null) {
if (wind === null || wind === undefined || wind === false) {
return Object.freeze({ phase: 0, amplitude: 0 });
}
if (typeof wind !== 'object') {
throw new TypeError('Vegetation wind must be null, false, or an object { phase, amplitude }.');
}
const rawPhase = wind.phase ?? 0;
const rawAmplitude = wind.amplitude ?? 0;
if (typeof rawPhase !== 'number' || !Number.isFinite(rawPhase)) {
throw new RangeError('Vegetation wind phase must be a finite number.');
}
if (typeof rawAmplitude !== 'number' || !Number.isFinite(rawAmplitude) || rawAmplitude < 0 || rawAmplitude > 1) {
throw new RangeError('Vegetation wind amplitude must be a finite number in [0, 1].');
}
const wrapped = ((rawPhase % 1) + 1) % 1;
const phase = wrapped === 1 ? 0 : wrapped;
return Object.freeze({ phase, amplitude: rawAmplitude });
}

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 origin;
layout(location=2) in vec4 shape;
layout(location=3) in float tint;
layout(location=4) in float baseY;
uniform bool trunk;
uniform vec3 eye;
uniform float aspect;
uniform vec2 wind;
out vec3 point;
out float depth;
flat out float shade;
void main() {
  vec3 p = position * vec3(shape.x,shape.y,shape.x);
  point = origin + vec3(shape.z*p.x+shape.w*p.z,p.y,-shape.w*p.x+shape.z*p.z);
  if(trunk && position.y < 0.) point.y = baseY;
  if(wind.y > 0. && position.y > 0.) {
    float h = clamp(position.y, 0., 1.);
    float bend = h * h;
    float theta = 6.28318530718 * wind.x + origin.x * 4.3 + origin.z * 3.1;
    float gust = sin(theta) + 0.35 * sin(2. * theta + origin.x * 2.7 - origin.z * 3.9);
    float crossWave = cos(theta + origin.z * 2.1);
    float sway = wind.y * shape.y * 0.28 * bend;
    vec2 windDir = vec2(0.8660254, 0.5);
    vec2 crossDir = vec2(-0.5, 0.8660254);
    point.xz += (windDir * gust + crossDir * (0.28 * crossWave)) * sway;
  }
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
uniform bool uDaylightActive;
uniform vec3 uDaylightSunDir;
uniform vec3 uDaylightSunColor;
uniform vec3 uDaylightAmbient;
uniform vec3 uDaylightFogColor;
out vec4 color;
void main() {
  vec3 normal = normalize(cross(dFdx(point),dFdy(point)));
  if(!gl_FrontFacing) normal = -normal;
  vec3 albedo = mix(colorA,colorB,shade);
  vec3 base;
  if (uDaylightActive) {
    float ndl = max(0.,dot(normal,uDaylightSunDir));
    base = albedo * (uDaylightAmbient + uDaylightSunColor * (ndl * 0.80));
  } else {
    float light = .55+.45*max(0.,dot(normal,normalize(vec3(-.55,1.,.35))));
    base = albedo * light;
  }
  vec3 fogRgb = uDaylightActive ? uDaylightFogColor : vec3(.51,.64,.69);
  color = vec4(mix(base,fogRgb,clamp((depth-1.2)*.12,0.,.42)),1.);
}`;

const atmoFragment = `#version 300 es
precision highp float;
in vec3 point;
in float depth;
flat in float shade;
uniform vec3 colorA, colorB;
${ATMOSPHERE_GLSL}
out vec4 color;
void main() {
  vec3 normal = normalize(cross(dFdx(point),dFdy(point)));
  if(!gl_FrontFacing) normal = -normal;
  vec3 albedo = mix(colorA,colorB,shade);
  vec3 base = atmoShadeSurface(albedo,normal);
  color = vec4(atmoApplyHaze(base,point,depth),1.);
}`;

const COLORS = {
trunk: [[0.22, 0.13, 0.075], [0.41, 0.25, 0.13]],
pine: [[0.048, 0.20, 0.15], [0.13, 0.32, 0.19]],
broadleaf: [[0.15, 0.31, 0.12], [0.39, 0.51, 0.19]],
};

const splitVertex = vertex
.replace('in vec3 origin;', 'in vec2 originXZ;')
.replace('in float baseY;', 'in vec2 ground;')
.replace('void main() {', 'void main() {\n  vec3 origin = vec3(originXZ.x, ground.x, originXZ.y);\n  float baseY = ground.y;');

function link(gl, fragSource, splitGround) {
const program = gl.createProgram();
if (!program) throw new Error('Could not allocate vegetation program.');
try {
for (const [type, source] of [[gl.VERTEX_SHADER, splitGround ? splitVertex : vertex], [gl.FRAGMENT_SHADER, fragSource]]) {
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

function createForest(gl, packet, atmosphere = null, wind = null, daylight = null, splitGround = false) {
let activeAtmosphere = getAtmospherePreset(atmosphere);
let activeWind = normalizeVegetationWind(wind);
let activeDaylight = getDaylightPreset(daylight);
const buffers = [], arrays = [];
const controlProgram = link(gl, fragment, splitGround);
let atmoProgram = null;
let atmoUniforms = null;
let disposed = false;
function ensureAtmoProgram() {
if (atmoProgram) return;
atmoProgram = link(gl, atmoFragment, splitGround);
atmoUniforms = Object.fromEntries(['eye', 'aspect', 'wind', 'colorA', 'colorB', 'trunk', ...ATMOSPHERE_UNIFORM_NAMES]
.map(name => [name, gl.getUniformLocation(atmoProgram, name)]));
}
function dispose() {
if (disposed) return;
disposed = true;
if (!gl.isContextLost()) {
for (const array of arrays) gl.deleteVertexArray(array);
for (const buffer of buffers) gl.deleteBuffer(buffer);
gl.deleteProgram(controlProgram);
if (atmoProgram) gl.deleteProgram(atmoProgram);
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

const fields = [0, 2, 3, 4, 5, 6, 7];
const treeCount = packet.records.length / VEGETATION_STRIDE;
let stablePending = false, groundPending = false;
const stable = splitGround ? new Uint32Array(treeCount * 7) : null;
const ground = splitGround ? new Uint32Array(treeCount * 2) : null;
function separate(records) {
const bits = new Uint32Array(records.buffer, records.byteOffset, records.length);
let stableChanged = false, groundChanged = false;
for (let i=0; i<treeCount; i++) {
const src=i*VEGETATION_STRIDE;
for (let j=0; j<7; j++) {
const value=bits[src+fields[j]];
if (value!==stable[i*7+j]) { stable[i*7+j]=value; stableChanged=true; }
}
for (let j=0; j<2; j++) {
const value=bits[src+(j===0?1:8)];
if (value!==ground[i*2+j]) { ground[i*2+j]=value; groundChanged=true; }
}
}
return { stableChanged, groundChanged };
}
try {
if (activeAtmosphere) ensureAtmoProgram();
if (splitGround) separate(packet.records);
const records = upload(gl.ARRAY_BUFFER, splitGround ? stable : packet.records);
const groundBuffer = splitGround ? upload(gl.ARRAY_BUFFER, ground) : null;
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
function instanceAttribute(location, size, field, width) {
gl.enableVertexAttribArray(location);
gl.vertexAttribPointer(location, size, gl.FLOAT, false, width, offset * width + field * 4);
gl.vertexAttribDivisor(location, 1);
}
if (splitGround) {
for (const [location, size, field] of [[1, 2, 0], [2, 4, 2], [3, 1, 6]]) {
instanceAttribute(location, size, field, 28);
}
gl.bindBuffer(gl.ARRAY_BUFFER, groundBuffer);
instanceAttribute(4, 2, 0, 8);
} else {
for (const [location, size, field] of [[1, 3, 0], [2, 4, 3], [3, 1, 7], [4, 1, 8]]) {
instanceAttribute(location, size, field, stride);
}
}
return { array, count, indices: template.indices.length, colors: COLORS[name], trunk: name === 'trunk' };
});
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
const controlUniforms = Object.fromEntries(['eye', 'aspect', 'wind', 'colorA', 'colorB', 'trunk', ...DAYLIGHT_UNIFORM_NAMES]
.map(name => [name, gl.getUniformLocation(controlProgram, name)]));
const error = gl.getError();
if (error !== gl.NO_ERROR) throw new Error('Vegetation upload failed (GL ' + error + ').');
return {
triangles: draws.reduce((sum, draw) => sum + draw.indices * draw.count / 3, 0),
setAtmosphere(next) {
activeAtmosphere = getAtmospherePreset(next);
if (!disposed && !gl.isContextLost() && activeAtmosphere) ensureAtmoProgram();
},
setDaylight(next) {
activeDaylight = getDaylightPreset(next);
return activeDaylight;
},
getDaylight() {
return activeDaylight;
},
setWind(next) {
activeWind = normalizeVegetationWind(next);
return activeWind;
},
getWind() {
return activeWind;
},
updateGround(next) {
if (disposed || gl.isContextLost()) return;
if (next.groups !== packet.groups || next.records.length !== packet.records.length) {
throw new RangeError('Ground update must retain the vegetation layout');
}
if (splitGround) {
const { stableChanged, groundChanged } = separate(next.records);
stablePending ||= stableChanged;
groundPending ||= groundChanged;
if (stablePending || groundPending) {
try {
if (stablePending) {
gl.bindBuffer(gl.ARRAY_BUFFER, records);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, stable);
}
if (groundPending) {
gl.bindBuffer(gl.ARRAY_BUFFER, groundBuffer);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, ground);
}
const error = gl.getError();
if (error !== gl.NO_ERROR) throw new Error('Vegetation ground upload failed (GL ' + error + ').');
stablePending = groundPending = false;
} finally { gl.bindBuffer(gl.ARRAY_BUFFER, null); }
}
return;
} else {
gl.bindBuffer(gl.ARRAY_BUFFER, records);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, next.records);
}
gl.bindBuffer(gl.ARRAY_BUFFER, null);
},
draw(eye, aspect) {
const useAtmo = Boolean(activeAtmosphere);
if (useAtmo) ensureAtmoProgram();
const activeProg = useAtmo ? atmoProgram : controlProgram;
const uniforms = useAtmo ? atmoUniforms : controlUniforms;
gl.useProgram(activeProg);
gl.uniform3fv(uniforms.eye, eye);
gl.uniform1f(uniforms.aspect, aspect);
gl.uniform2f(uniforms.wind, activeWind.phase, activeWind.amplitude);
if (useAtmo) applyAtmosphereUniforms(gl, uniforms, activeAtmosphere);
else applyDaylightUniforms(gl, uniforms, activeDaylight);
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

function createVegetationRenderer(canvas, packet, createTerrain = createRenderer, atmosphere = null, wind = null, daylight = null, { splitGround = false } = {}) {
const initialAtmosphere = getAtmospherePreset(atmosphere);
const initialWind = normalizeVegetationWind(wind);
const initialDaylight = getDaylightPreset(daylight);
const terrain = createTerrain(canvas);
const gl = canvas.getContext('webgl2');
let forest;
try {
forest = createForest(gl, packet, initialAtmosphere, initialWind, initialDaylight, splitGround);
terrain.setDaylight?.(initialDaylight);
} catch (error) {
if (!gl.isContextLost()) terrain.dispose();
throw error;
}
let disposed = false;
return {
setMesh: terrain.setMesh,
updateGround: forest.updateGround,
setWater: terrain.setWater,
setWave: terrain.setWave,
setRiver: terrain.setRiver,
getRiver: terrain.getRiver,
setContactShade: terrain.setContactShade,
getContactShade: terrain.getContactShade,
setGroundMaterial: terrain.setGroundMaterial,
getGroundMaterial: terrain.getGroundMaterial,
setFacades: terrain.setFacades,
getFacades: terrain.getFacades,
setOceanHorizon: terrain.setOceanHorizon,
getOceanHorizon: terrain.getOceanHorizon,
setCastShadows: terrain.setCastShadows,
getCastShadowStats: terrain.getCastShadowStats,
setAtmosphere(next) {
const preset = getAtmospherePreset(next);
terrain.setAtmosphere?.(preset);
forest.setAtmosphere(preset);
},
setDaylight(next) {
const preset = getDaylightPreset(next);
terrain.setDaylight?.(preset);
return forest.setDaylight(preset);
},
getDaylight: forest.getDaylight,
setWind: forest.setWind,
getWind: forest.getWind,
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
return {groundVegetationPacket,createVegetationPacket,VEGETATION_WIND_MODEL,normalizeVegetationWind,createVegetationRenderer};
};
m[56]=()=>{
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
m[57]=()=>{
const {controlShaders}=load(15);
const {ATMOSPHERE_GLSL,
ATMOSPHERE_UNIFORM_NAMES,
CONTROL_CLEAR_COLOR,
applyAtmosphereUniforms,
getAtmospherePreset,}=load(21);
const {DAYLIGHT_UNIFORM_NAMES,
applyDaylightUniforms,
getDaylightPreset,}=load(26);
const {RIVER_BANK_FACTOR,
RIVER_GLSL,
RIVER_UNIFORM_NAMES,
applyRiverUniforms,}=load(34);
const {CONTACT_GLSL,
CONTACT_STRENGTH,
CONTACT_UNIFORM_NAMES,
uploadContactShadeTexture,}=load(25);
const {injectGroundMaterialShader}=load(28);
const {injectFacadeMaterialShaders, packFacadeEndpointPayload}=load(36);
const {OCEAN_HORIZON_UNIFORM_NAMES, injectOceanPerimeterBlend}=load(32);
const {CAST_SHADOW_UNIFORM_NAMES,
createCoastalCastShadowPass,
injectCastShadowShaders,}=load(22);

const WATER_WAVE_MODEL = Object.freeze({
kind: 'sum-of-two-directional-periodic-ripples',
researchReference: 'Mark Finch, GPU Gems 1 Ch. 1 height-gradient normal/color modulation idea only; no literal code or physical ocean claims',
phaseRange: '[0, 1] periodic',
offAmplitude: 0,
maxAmplitude: 1,
defaultAmplitude: 0,
extraPasses: 0,
extraDraws: 0,
extraTextures: 0,
extraBufferBytes: 0,
internalPlaybackLoop: false,
});

function normalizeWaterWave(wave = null) {
if (wave === null || wave === undefined || wave === false) {
return Object.freeze({ phase: 0, amplitude: 0 });
}
if (typeof wave !== 'object') {
throw new TypeError('Water wave must be null, false, or an object { phase, amplitude }.');
}
const rawPhase = wave.phase ?? 0;
const rawAmplitude = wave.amplitude ?? 0;
if (typeof rawPhase !== 'number' || !Number.isFinite(rawPhase)) {
throw new RangeError('Water wave phase must be a finite number.');
}
if (typeof rawAmplitude !== 'number' || !Number.isFinite(rawAmplitude) || rawAmplitude < 0 || rawAmplitude > 1) {
throw new RangeError('Water wave amplitude must be a finite number in [0, 1].');
}
const wrapped = ((rawPhase % 1) + 1) % 1;
const phase = wrapped === 1 ? 0 : wrapped;
return Object.freeze({ phase, amplitude: rawAmplitude });
}

const shoreWater = `
uniform bool waterEnabled;
uniform vec2 waterWave;
uniform bool uDaylightActive;
uniform vec3 uDaylightSunDir;
uniform vec3 uDaylightSunColor;
uniform vec3 uDaylightAmbient;
uniform vec3 uDaylightFogColor;

vec3 coastalWater(vec2 world, float elevation
#ifdef PRISM_WATER_REFLECTANCE
  , out vec3 surfaceNormal
#endif
) {
#ifdef PRISM_WATER_REFLECTANCE
  surfaceNormal = vec3(0., 1., 0.);
#endif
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
  vec3 baseWater = mix(color,vec3(.75,.90,.80),max(atShore,lace*.68));
  if (waterWave.y <= 0.) return baseWater;

  // Original sum-of-two directional periodic ripples using analytic height
  // gradients (dH/dx, dH/dz) for normal/color modulation over existing masks.
  float omega = 6.28318530718 * waterWave.x;
  vec2 k1 = vec2(34., 22.);
  vec2 k2 = vec2(-23., 41.);
  float p1 = dot(world, k1) - omega;
  float p2 = dot(world, k2) - 2. * omega;

  float aa1 = 1. - smoothstep(.6, 3.2, fwidth(p1));
  float aa2 = 1. - smoothstep(.6, 3.2, fwidth(p2));
  float h1 = sin(p1) * aa1;
  float h2 = .55 * sin(p2) * aa2;
  vec2 grad = (k1 * (cos(p1) * aa1) + k2 * (.55 * cos(p2) * aa2)) * (.0042 * waterWave.y);

  float depthWeight = mix(1., .42, basin);
  vec3 waveNormal = normalize(vec3(-grad.x * depthWeight, 1., -grad.y * depthWeight));
#ifdef PRISM_WATER_REFLECTANCE
  surfaceNormal = waveNormal;
#endif
  vec3 sunDir = normalize(vec3(-.55, 1., .35));
  float normalMod = max(0., dot(waveNormal, sunDir)) - sunDir.y;

  float crest = (h1 + h2) * .5 * waterWave.y;
  vec3 tintMod = mix(vec3(.07, .12, .11), vec3(.025, .055, .085), shelf);
  vec3 shaded = baseWater + tintMod * (normalMod * 2.4 + crest * .45 * depthWeight);

  float washEdge = brokenEdge + .0055 * waterWave.y * sin(omega + world.x * 19. - world.y * 14.);
  float washDist = abs(depth - washEdge);
  float washLace = (1. - smoothstep(.003, .006 + pixelWidth, washDist)) * (1. - smoothstep(.025, .052, depth));
  float shorePulse = max(0., washLace - lace) * .62 * waterWave.y;
  return clamp(mix(shaded, vec3(.80, .93, .85), shorePulse), 0., 1.);
}
`;

const coastalWaterColor = `sea+=.024*ripple;
#ifdef PRISM_WATER_REFLECTANCE
  vec3 surfaceNormal;
  if(waterEnabled) sea=coastalWater(point.xz,elevation,surfaceNormal);
#else
  if(waterEnabled) sea=coastalWater(point.xz,elevation);
#endif
  if(uDaylightActive){float wDepth=max(0.,-elevation);sea=sea*(uDaylightAmbient*1.35+uDaylightSunColor*.42)+uDaylightSunColor*(.08*(1.-smoothstep(.04,.45,wDepth)));}
#ifdef PRISM_WATER_REFLECTANCE
  if(waterEnabled && elevation < -.035 && max(abs(point.x),abs(point.z)) < .995){
    vec3 viewDir = normalize(eye - point);
    float facing = dot(surfaceNormal, viewDir);
    float complement = 1. - clamp(facing, 0., 1.);
    float grazing = complement * complement;
    float fresnel = .02037 + .97963 * grazing * grazing * complement;
    vec3 reflected = 2. * facing * surfaceNormal - viewDir;
    vec3 sun = uDaylightActive ? uDaylightSunDir : normalize(vec3(-.55, 1., .35));
    float zenith = clamp(reflected.y, 0., 1.);
    vec3 sky = uOceanHorizonColor * (1. - .28 * zenith);
    float alignment = max(0., dot(reflected, sun));
    float squared = alignment * alignment;
    sky += uOceanGlowColor * (squared * squared * squared * uOceanSunGlow);
    float depthWeight = smoothstep(.035, .22, -elevation);
    // The authored dusk sky is brighter than the surface palette. Preserve a
    // restrained glint without replacing its underlying depth contrast.
    float paletteBalance = uDaylightActive ? .60 : 1.;
    sea = mix(sea, clamp(sky, 0., 1.), fresnel * depthWeight * paletteBalance);
  }
#endif`;

const [vertex, fragment] = controlShaders();
const controlWaterFragment = fragment
.replace('void main(){', shoreWater + '\nvoid main(){')
.replace(
'land=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation))*light;',
'vec3 landBase=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation));\n  land=uDaylightActive?(landBase*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(n,uDaylightSunDir))*.78))):(landBase*light);',
)
.replace(
'sea+=.024*ripple;',
coastalWaterColor,
)
.replace(
'result=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index])*lambert;',
'vec3 bBase=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index]);\n    result=uDaylightActive?(bBase*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(normal,uDaylightSunDir))*.82))):(bBase*lambert);',
)
.replace(
'color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);',
'vec3 fogRgb=uDaylightActive?uDaylightFogColor:vec3(.51,.64,.69);\n  color=vec4(mix(result,fogRgb,clamp((depth-1.2)*.12,0.,.42)),1.);',
);

const atmoWaterFragment = fragment
.replace('void main(){', shoreWater + '\n' + ATMOSPHERE_GLSL + '\nvoid main(){')
.replace(
'land=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation))*light;',
'vec3 landAlbedo=mix(vec3(.72,.64,.43),land,smoothstep(.008,.060,elevation));\n  land=atmoShadeSurface(landAlbedo,n);',
)
.replace(
'sea+=.024*ripple;',
'sea+=.024*ripple;\n  if(waterEnabled) sea=coastalWater(point.xz,elevation);\n  sea=atmoShadeWater(sea);',
)
.replace(
'result=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index])*lambert;',
'vec3 bAlbedo=(roof?mix(vec3(.34,.13,.09),palette[index],.22):palette[index]);\n    result=atmoShadeSurface(bAlbedo,normal);',
)
.replace(
'color=vec4(mix(result,vec3(.51,.64,.69),clamp((depth-1.2)*.12,0.,.42)),1.);',
'color=vec4(atmoApplyHaze(result,point,depth),1.);',
);

const riverBankMargin = (RIVER_BANK_FACTOR - 1).toFixed(3);
const controlRiverFragment = controlWaterFragment
.replace('void main(){', RIVER_GLSL + '\nvoid main(){')
.replace(
'vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));',
`vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));
  if(uRiverSegmentCount>0){
    vec3 rf=riverField(point.xz);
    float aa=clamp(fwidth(rf.x),.001,.012);
    float inTerrain=step(-.006,elevation)*step(elevation,1.5);
    float landMask=smoothstep(-.006,.014,elevation)*inTerrain;
    float waterMask=(1.-smoothstep(-aa,aa,rf.x))*landMask;
    float bankOuter=rf.y*${riverBankMargin};
    float bankMask=(1.-smoothstep(0.,bankOuter+aa,rf.x))*(1.-waterMask)*landMask;
    float centerFactor=clamp(-rf.x/max(rf.y,.001),0.,1.);
    vec3 bankAlbedo=vec3(.37,.35,.28);
    vec3 bankCol=uDaylightActive?(bankAlbedo*(uDaylightAmbient+uDaylightSunColor*(max(0.,dot(n,uDaylightSunDir))*.78))):(bankAlbedo*light);
    vec3 rWater=shadeRiverWater(point.xz,rf.z,centerFactor,n,light);
    result=mix(result,bankCol,bankMask*.58);
    result=mix(result,rWater,waterMask);
  }`,
);

const atmoRiverFragment = atmoWaterFragment
.replace('void main(){', RIVER_GLSL + '\nvoid main(){')
.replace(
'vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));',
`vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));
  if(uRiverSegmentCount>0){
    vec3 rf=riverField(point.xz);
    float aa=clamp(fwidth(rf.x),.001,.012);
    float inTerrain=step(-.006,elevation)*step(elevation,1.5);
    float landMask=smoothstep(-.006,.014,elevation)*inTerrain;
    float waterMask=(1.-smoothstep(-aa,aa,rf.x))*landMask;
    float bankOuter=rf.y*${riverBankMargin};
    float bankMask=(1.-smoothstep(0.,bankOuter+aa,rf.x))*(1.-waterMask)*landMask;
    float centerFactor=clamp(-rf.x/max(rf.y,.001),0.,1.);
    vec3 bankCol=atmoShadeSurface(vec3(.37,.35,.28),n);
    vec3 rWater=atmoShadeWater(shadeRiverWater(point.xz,rf.z,centerFactor,n,light));
    result=mix(result,bankCol,bankMask*.58);
    result=mix(result,rWater,waterMask);
  }`,
);

function withContactShade(fragSource) {
return fragSource
.replace('void main(){', CONTACT_GLSL + '\nvoid main(){')
.replace(
'vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));',
'land*=sampleContactShade(point.xz,elevation);\n  vec3 result=mix(sea,land,smoothstep(-.009,.012,elevation));',
);
}

function link(gl, fragSource, vertSource = vertex) {
const program = gl.createProgram();
if (!program) throw new Error('WebGL could not allocate the water program.');
try {
for (const [type, source] of [[gl.VERTEX_SHADER, vertSource], [gl.FRAGMENT_SHADER, fragSource]]) {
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

function createWaterDemoRenderer(canvas, enabled, atmosphere = null, wave = null, daylight = null, river = null, { packedFacadeEndpoints = false, reflectance = false, onContext = null } = {}) {
let activeAtmosphere = getAtmospherePreset(atmosphere);
let activeWave = normalizeWaterWave(wave);
let activeDaylight = getDaylightPreset(daylight);
let activeRiver = river && river.hasChannel ? river : null;
let activeContactMask = null;
let activeContactStrength = 0;
let activeGroundMaterial = false;
let activeFacades = false;
let activeOceanHorizon = false;
let activeCastShadows = false;
let activeCastShadowProfile = 'efficient';
let castShadowPass = null;
let castShadowFailure = null;
let meshRevision = 0;
let hasFacadeAttr = false;
let uploadedContactMask = null;
let contactTex = null;
let facadeBuffer = null;
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
if (!gl) throw new Error('This browser did not provide WebGL 2.');
onContext?.(gl);
const controlProgram = link(gl, controlWaterFragment);
let atmoProgram = null;
let atmoUniforms = null;
let controlRiverProgram = null;
let controlRiverUniforms = null;
let atmoRiverProgram = null;
let atmoRiverUniforms = null;
const variantPrograms = new Map();
const vao = gl.createVertexArray(), vertices = gl.createBuffer(), indices = gl.createBuffer();
let count = 0, disposed = false;
function syncClearColor() {
if (disposed || gl.isContextLost()) return;
const c = activeAtmosphere
? activeAtmosphere.clearColor
: (activeDaylight.active ? activeDaylight.clearColor : CONTROL_CLEAR_COLOR);
gl.clearColor(c[0], c[1], c[2], 1);
}
function ensureAtmoProgram() {
if (atmoProgram) return;
atmoProgram = link(gl, atmoWaterFragment);
atmoUniforms = Object.fromEntries(['eye', 'aspect', 'waterEnabled', 'waterWave', ...DAYLIGHT_UNIFORM_NAMES, ...ATMOSPHERE_UNIFORM_NAMES]
.map(name => [name, gl.getUniformLocation(atmoProgram, name)]));
}
function ensureControlRiverProgram() {
if (controlRiverProgram) return;
controlRiverProgram = link(gl, controlRiverFragment);
controlRiverUniforms = Object.fromEntries(['eye', 'aspect', 'waterEnabled', 'waterWave', ...DAYLIGHT_UNIFORM_NAMES, ...RIVER_UNIFORM_NAMES]
.map(name => [name, gl.getUniformLocation(controlRiverProgram, name)]));
}
function ensureAtmoRiverProgram() {
if (atmoRiverProgram) return;
atmoRiverProgram = link(gl, atmoRiverFragment);
atmoRiverUniforms = Object.fromEntries(['eye', 'aspect', 'waterEnabled', 'waterWave', ...DAYLIGHT_UNIFORM_NAMES, ...ATMOSPHERE_UNIFORM_NAMES, ...RIVER_UNIFORM_NAMES]
.map(name => [name, gl.getUniformLocation(atmoRiverProgram, name)]));
}
function ensureVariantProgram(useAtmo, useRiver, useContact, useGround, useFacades, useOcean, useCastShadows) {
const key = `${useAtmo ? 1 : 0}:${useRiver ? 1 : 0}:${useContact ? 1 : 0}:${useGround ? 1 : 0}:${useFacades ? 1 : 0}:${useOcean ? 1 : 0}:${useCastShadows ? 1 : 0}`;
if (variantPrograms.has(key)) return variantPrograms.get(key);
let vert = vertex;
let frag = useAtmo
? (useRiver ? atmoRiverFragment : atmoWaterFragment)
: (useRiver ? controlRiverFragment : controlWaterFragment);
if (useGround) frag = injectGroundMaterialShader(frag);
if (useContact) frag = withContactShade(frag);
if (useCastShadows && !useAtmo) {
const injected = injectCastShadowShaders(vert, frag);
vert = injected.vert;
frag = injected.frag;
}
if (useFacades) {
const injected = injectFacadeMaterialShaders(vert, frag, { packedEndpoint: packedFacadeEndpoints });
vert = injected.vert;
frag = injected.frag;
}
if (useOcean && !useAtmo) {
frag = injectOceanPerimeterBlend(frag);
if (reflectance) frag = frag.replace('#version 300 es\n', '#version 300 es\n#define PRISM_WATER_REFLECTANCE\n');
}
const prog = link(gl, frag, vert);
const names = [
'eye', 'aspect', 'waterEnabled', 'waterWave',
...DAYLIGHT_UNIFORM_NAMES,
...(useAtmo ? ATMOSPHERE_UNIFORM_NAMES : []),
...(useRiver ? RIVER_UNIFORM_NAMES : []),
...(useContact ? CONTACT_UNIFORM_NAMES : []),
...(useOcean && !useAtmo ? OCEAN_HORIZON_UNIFORM_NAMES : []),
...(useCastShadows && !useAtmo ? CAST_SHADOW_UNIFORM_NAMES : []),
];
const uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(prog, name)]));
const entry = { prog, uniforms };
variantPrograms.set(key, entry);
return entry;
}
function ensureContactTexture() {
if (!activeContactMask || disposed || gl.isContextLost()) return;
if (contactTex && uploadedContactMask === activeContactMask) return;
if (contactTex) {
gl.deleteTexture(contactTex);
contactTex = null;
}
contactTex = uploadContactShadeTexture(gl, activeContactMask);
uploadedContactMask = activeContactMask;
}
function dispose() {
if (disposed) return;
disposed = true;
if (gl.isContextLost()) return;
castShadowPass?.dispose();
castShadowPass = null;
gl.deleteVertexArray(vao);
gl.deleteBuffer(vertices);
gl.deleteBuffer(indices);
if (facadeBuffer) {
gl.deleteBuffer(facadeBuffer);
facadeBuffer = null;
}
gl.deleteProgram(controlProgram);
if (atmoProgram) gl.deleteProgram(atmoProgram);
if (controlRiverProgram) gl.deleteProgram(controlRiverProgram);
if (atmoRiverProgram) gl.deleteProgram(atmoRiverProgram);
for (const { prog } of variantPrograms.values()) gl.deleteProgram(prog);
variantPrograms.clear();
if (contactTex) {
gl.deleteTexture(contactTex);
contactTex = null;
}
uploadedContactMask = null;
}
if (!vao || !vertices || !indices) {
dispose();
throw new Error('WebGL could not allocate the water mesh.');
}
if (activeAtmosphere) ensureAtmoProgram();
if (activeRiver) {
if (activeAtmosphere) ensureAtmoRiverProgram();
else ensureControlRiverProgram();
}

gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
gl.enable(gl.DEPTH_TEST);
syncClearColor();
const controlUniforms = Object.fromEntries(['eye', 'aspect', 'waterEnabled', 'waterWave', ...DAYLIGHT_UNIFORM_NAMES]
.map(name => [name, gl.getUniformLocation(controlProgram, name)]));
return {
setWater(next) { enabled = next; },
setWave(next) {
activeWave = normalizeWaterWave(next);
return activeWave;
},
getWave() {
return activeWave;
},
setRiver(next) {
activeRiver = next && next.hasChannel && next.segmentCount > 0 ? next : null;
return activeRiver;
},
getRiver() {
return activeRiver;
},
setContactShade(mask, strength = CONTACT_STRENGTH) {
if (mask && mask.data instanceof Uint8Array && mask.size > 0 && strength > 0) {
activeContactMask = mask;
activeContactStrength = Math.max(0, Math.min(1, strength));
} else {
activeContactMask = null;
activeContactStrength = 0;
}
return Boolean(activeContactMask);
},
getContactShade() {
return { active: Boolean(activeContactMask && activeContactStrength > 0), strength: activeContactStrength };
},
setGroundMaterial(next) {
activeGroundMaterial = Boolean(next);
return activeGroundMaterial;
},
getGroundMaterial() {
return activeGroundMaterial;
},
setFacades(next) {
activeFacades = Boolean(next);
return activeFacades;
},
getFacades() {
return Boolean(activeFacades && hasFacadeAttr);
},
setOceanHorizon(next) {
activeOceanHorizon = Boolean(next);
return activeOceanHorizon;
},
getOceanHorizon() {
return activeOceanHorizon;
},
setCastShadows(next, profile = activeCastShadowProfile) {
activeCastShadows = Boolean(next);
activeCastShadowProfile = profile === 'detailed' || profile === '96' || profile === 96 ? 'detailed' : 'efficient';
if (disposed || gl.isContextLost()) {
return { active: false, failed: Boolean(castShadowFailure), failure: castShadowFailure };
}
if (!activeCastShadows) {
return { active: false, failed: Boolean(castShadowFailure), failure: castShadowFailure };
}
if (castShadowFailure) {
return { active: false, failed: true, failure: castShadowFailure };
}
try {
if (!castShadowPass) {
castShadowPass = createCoastalCastShadowPass(gl, activeCastShadowProfile);
} else {
castShadowPass.setProfile(activeCastShadowProfile);
}
return { active: true, failed: false, failure: null };
} catch {
if (castShadowPass && !gl.isContextLost()) {
activeCastShadowProfile = castShadowPass.getStats().profile;
return { active: true, failed: false, failure: null,
profileFallback: true, profile: activeCastShadowProfile };
}
castShadowPass?.dispose();
castShadowPass = null;
castShadowFailure = 'Cast shadows unavailable.';
return { active: false, failed: true, failure: castShadowFailure };
}
},
getCastShadowStats() {
const base = castShadowPass?.getStats() ?? {
shadowMapSize: 0,
depthFormat: null,
shadowMapBytes: 0,
profile: activeCastShadowProfile,
refreshCount: 0,
lastFrameShadowDraws: 0,
cachedKey: null,
};
return {
enabled: activeCastShadows,
active: Boolean(activeCastShadows && !activeAtmosphere && castShadowPass && !castShadowFailure),
failed: Boolean(castShadowFailure),
failure: castShadowFailure,
...base,
};
},
setDaylight(next) {
activeDaylight = getDaylightPreset(next);
syncClearColor();
return activeDaylight;
},
getDaylight() {
return activeDaylight;
},
setAtmosphere(next) {
activeAtmosphere = getAtmospherePreset(next);
if (disposed || gl.isContextLost()) return;
if (activeAtmosphere) ensureAtmoProgram();
syncClearColor();
},
setMesh(mesh) {
if (disposed || gl.isContextLost()) return;
const hasFacadePayload = mesh.facadeUv instanceof Int16Array && mesh.facadeUv.length === mesh.vertices.length;
const facadePayload = hasFacadePayload && packedFacadeEndpoints ? packFacadeEndpointPayload(mesh.facadeUv) : mesh.facadeUv;
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
if (hasFacadePayload) {
facadeBuffer ??= gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, facadeBuffer);
gl.bufferData(gl.ARRAY_BUFFER, facadePayload, gl.STATIC_DRAW);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, packedFacadeEndpoints ? 3 : 4, gl.SHORT, false, packedFacadeEndpoints ? 6 : 8, 0);
hasFacadeAttr = true;
} else {
gl.disableVertexAttribArray?.(1);
if (facadeBuffer) {
gl.deleteBuffer(facadeBuffer);
facadeBuffer = null;
}
hasFacadeAttr = false;
}
count = mesh.indices.length;
meshRevision += 1;
castShadowPass?.invalidate();
},
draw(eye) {
if (disposed || gl.isContextLost()) return false;
const useAtmo = Boolean(activeAtmosphere);
const useRiver = Boolean(activeRiver && activeRiver.hasChannel && activeRiver.segmentCount > 0);
const useContact = Boolean(activeContactMask && activeContactStrength > 0);
const useGround = Boolean(activeGroundMaterial);
const useFacades = Boolean(activeFacades && hasFacadeAttr);
const useOcean = Boolean(activeOceanHorizon && !useAtmo);
let useCastShadows = Boolean(activeCastShadows && !useAtmo && castShadowPass && !castShadowFailure);
if (useCastShadows) {
const sunDir = activeDaylight.sunDirection;
const updated = castShadowPass.ensureUpdated({
vao,
indexCount: count,
sunDirection: sunDir,
cacheKey: `${meshRevision}:${count}`,
restoreViewport: [canvas.width, canvas.height],
});
if (!updated) {
castShadowPass.dispose();
castShadowPass = null;
castShadowFailure = 'Cast shadows unavailable.';
useCastShadows = false;
}
}
gl.viewport(0, 0, canvas.width, canvas.height);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
let activeProg, uniforms;
if (useCastShadows) {
try {
const entry = ensureVariantProgram(useAtmo, useRiver, useContact, useGround, useFacades, useOcean, true);
activeProg = entry.prog;
uniforms = entry.uniforms;
} catch {
castShadowPass.dispose();
castShadowPass = null;
castShadowFailure = 'Cast shadows unavailable.';
useCastShadows = false;
}
}
if (useContact) ensureContactTexture();
if (!useCastShadows && (useContact || useGround || useFacades || useOcean)) {
const entry = ensureVariantProgram(useAtmo, useRiver, useContact, useGround, useFacades, useOcean, false);
activeProg = entry.prog;
uniforms = entry.uniforms;
} else if (!useCastShadows && useAtmo) {
if (useRiver) {
ensureAtmoRiverProgram();
activeProg = atmoRiverProgram;
uniforms = atmoRiverUniforms;
} else {
ensureAtmoProgram();
activeProg = atmoProgram;
uniforms = atmoUniforms;
}
} else if (!useCastShadows && useRiver) {
ensureControlRiverProgram();
activeProg = controlRiverProgram;
uniforms = controlRiverUniforms;
} else if (!useCastShadows) {
activeProg = controlProgram;
uniforms = controlUniforms;
}
gl.useProgram(activeProg);
gl.bindVertexArray(vao);
gl.uniform3fv(uniforms.eye, eye);
gl.uniform1f(uniforms.aspect, canvas.width / canvas.height);
gl.uniform1i(uniforms.waterEnabled, enabled);
gl.uniform2f(uniforms.waterWave, activeWave.phase, activeWave.amplitude);
applyDaylightUniforms(gl, uniforms, activeDaylight);
if (useAtmo) applyAtmosphereUniforms(gl, uniforms, activeAtmosphere);
if (useRiver) applyRiverUniforms(gl, uniforms, activeRiver);
if (useContact) {
gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, contactTex);
gl.uniform1i(uniforms.uContactMask, 0);
gl.uniform1f(uniforms.uContactStrength, activeContactStrength);
}
if (useCastShadows) {
castShadowPass.bindReceiverUniforms(uniforms, 1);
}
if (useOcean) {
const useDaylightSky = Boolean(activeDaylight.active && activeDaylight.sky);
const hCol = useDaylightSky ? activeDaylight.sky.horizonColor : [0.62, 0.74, 0.80];
const gCol = useDaylightSky ? activeDaylight.sky.sunGlowColor : [1.0, 0.94, 0.82];
const gBoost = useDaylightSky ? activeDaylight.sky.sunGlowBoost : 0.26;
gl.uniform3fv(uniforms.uOceanHorizonColor, hCol);
gl.uniform3fv(uniforms.uOceanGlowColor, gCol);
gl.uniform1f(uniforms.uOceanSunGlow, gBoost);
}
gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
if (useCastShadows) castShadowPass.unbindReceiver(1);
if (useContact) {
gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, null);
}
return gl.getError() === gl.NO_ERROR;
},
dispose,
};
}
return {WATER_WAVE_MODEL,normalizeWaterWave,createWaterDemoRenderer};
};
m[58]=()=>{
const {isShowcaseScene, isStreamingScene, parseSceneSeed, readSavedScenePreset, readSceneLabPreset, readScenePreset, scenes, sceneSetupUrl, sceneViewerUrl}=load(35);

const form = document.getElementById('preset');
const scene = form.elements.namedItem('scene');
const seed = form.elements.namedItem('seed');
const seedError = document.getElementById('seed-error');
const detail = form.elements.namedItem('detail');
const sky = form.elements.namedItem('sky');
const light = form.elements.namedItem('light');
const river = form.elements.namedItem('river');
const inspect = form.elements.namedItem('inspect');
const output = document.getElementById('scene-link');
const setupLink = document.getElementById('setup-link');
const copySetup = document.getElementById('copy-setup-link');
const copySetupStatus = document.getElementById('copy-setup-status');
const open = document.getElementById('open');
const resume = document.getElementById('resume-preset');
const locationUrl = new URL(location.href);
const resumeKey = 'prism:scene-lab:v1:' + locationUrl.pathname;
let savedPreset = null;
try {
savedPreset = readSavedScenePreset(globalThis.localStorage.getItem(resumeKey));
} catch {
}
for (const [id, name] of scenes) scene.add(new Option(name, id));
let lastScene;
function applyPreset(preset) {
scene.value = lastScene = preset.scene;
detail.value = preset.detail;
seed.value = String(preset.seed);
sky.value = preset.sky;
light.value = preset.light;
river.value = preset.river;
inspect.value = preset.inspect;
}
applyPreset(readSceneLabPreset(locationUrl.searchParams, savedPreset));

function update() {
if (scene.value !== lastScene) {
const previousScene = lastScene;
lastScene = scene.value;
if (isShowcaseScene(scene.value) && !isShowcaseScene(previousScene)) {
detail.value = 'efficient';
sky.value = 'clouds';
light.value = 'dusk';
river.value = '1';
inspect.value = 'off';
}
}
const isShowcase = isShowcaseScene(scene.value);
detail.disabled = seed.disabled = isStreamingScene(scene.value);
sky.disabled = river.disabled = inspect.disabled = scene.value !== 'coast';
light.disabled = isShowcase ? false : (sky.disabled || sky.value === 'off');
if (isShowcase) {
sky.value = 'clouds';
river.value = '1';
inspect.value = 'off';
} else {
if (light.disabled) light.value = 'day';
if (river.disabled) river.value = 'off';
if (inspect.disabled) inspect.value = 'off';
}
document.getElementById('description').textContent = scenes.find(([id]) => id === scene.value)[2];
const badSeed = !seed.disabled && parseSceneSeed(seed.value) === null;
seed.setAttribute('aria-invalid', String(badSeed));
seedError.textContent = badSeed ? 'Enter a whole number from 0 to 4294967295.' : '';
if (badSeed) {
open.removeAttribute('href');
open.setAttribute('aria-disabled', 'true');
output.value = '';
if (setupLink) setupLink.value = '';
if (copySetup) copySetup.disabled = true;
if (copySetupStatus) copySetupStatus.textContent = '';
resume.hidden = !savedPreset;
return;
}
open.removeAttribute('aria-disabled');
const params = new URLSearchParams(new FormData(form));
const url = sceneViewerUrl(params, location.href);
open.href = url.href;
output.value = url.href;
if (setupLink) setupLink.value = sceneSetupUrl(params, location.href).href;
if (copySetup) copySetup.disabled = !setupLink?.value;
if (copySetupStatus) copySetupStatus.textContent = '';
const preset = readScenePreset(params);
resume.hidden = !savedPreset || JSON.stringify(savedPreset) === JSON.stringify(preset);
return preset;
}

form.addEventListener('change', () => {
const preset = update();
if (!preset) return;
try {
globalThis.localStorage.setItem(resumeKey, JSON.stringify(preset));
savedPreset = preset;
resume.hidden = true;
} catch {
}
});
resume.addEventListener('click', () => {
if (!savedPreset || resume.hidden) return;
applyPreset(savedPreset);
update();
scene.focus();
});
document.getElementById('reset-preset').addEventListener('click', () => {
try {
globalThis.localStorage.removeItem(resumeKey);
} catch {
}
savedPreset = null;
applyPreset(readScenePreset(new URLSearchParams()));
update();
});
seed.addEventListener('input', update);
form.addEventListener('submit', event => event.preventDefault());
output.addEventListener('focus', () => output.select());
setupLink?.addEventListener('focus', () => setupLink.select());
copySetup?.addEventListener('click', async () => {
const value = setupLink?.value;
if (!value) return;
try {
await navigator.clipboard.writeText(value);
if (setupLink.value === value) copySetupStatus.textContent = 'Setup link copied.';
} catch {
if (setupLink.value !== value) return;
setupLink.focus();
setupLink.select();
copySetupStatus.textContent = 'Clipboard unavailable. Touch and hold the link, then choose Copy.';
}
});
update();
const serviceWorker = navigator.serviceWorker;
const registration = serviceWorker?.register(new URL('./prism-offline.mjs', location.href), {
type: 'module', updateViaCache: 'none',
}).catch(() => null);
const checkUpdate = document.getElementById('check-update');
const updateStatus = document.getElementById('update-status');

if (checkUpdate) {
const updateDeadlineMs = 12000;
const timed = async work => {
let timer;
try {
return await Promise.race([work, new Promise((_, reject) => {
timer = setTimeout(() => reject(new Error('Update timed out')), updateDeadlineMs);
})]);
} finally {
clearTimeout(timer);
}
};

checkUpdate.addEventListener('click', async () => {
if (navigator.onLine === false) {
updateStatus.textContent = 'Offline. Connect to check for an update.';
return;
}
checkUpdate.disabled = true;
updateStatus.textContent = 'Checking for an update…';
let reg, worker, onFound, onState;
try {
reg = await timed(registration);
if (!reg || !serviceWorker.controller) throw new Error('Offline setup is unavailable');
if (!reg.waiting) {
await timed(new Promise((resolve, reject) => {
const watch = () => {
if (worker || !reg.installing) return;
worker = reg.installing;
updateStatus.textContent = 'Installing and verifying update…';
onState = () => {
if (worker.state === 'installed' || worker.state === 'activated') resolve();
if (worker.state === 'redundant') reject(new Error('Update install failed'));
};
worker.addEventListener('statechange', onState);
onState();
};
onFound = watch;
reg.addEventListener('updatefound', onFound);
watch();
reg.update().then(() => {
watch();
if (!worker) resolve();
}, reject);
}));
}
updateStatus.textContent = reg.waiting
? 'Update verified and ready. Close all PRISM pages and windows, then reopen PRISM.'
: 'No new update.';
} catch {
updateStatus.textContent = 'Could not check or verify the update. The current setup is still available.';
} finally {
if (onFound) reg.removeEventListener('updatefound', onFound);
if (onState) worker.removeEventListener('statechange', onState);
checkUpdate.disabled = false;
}
});
}
return {};
};
m[59]=()=>{
const {terrainY}=load(61);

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
m[60]=()=>{
const {createPointerGesture}=load(33);
const {terrainProfileForHash}=load(50);
const {createStreamingEnduranceDriver, selectStreamingEndurance}=load(46);
const {createTerrainUploadRecovery, createTerrainWindowRenderer}=load(6);
const {createTerrainStreamView, createTerrainLodFocus}=load(52);
const {createGroveWindClock}=load(40);
const {createStreamedWorld}=load(45);

const canvas = document.querySelector('canvas');
const status = document.querySelector('#status');
const seed = 2026;
const directions = { west: [-1, 0], east: [1, 0], north: [0, -1], south: [0, 1] };
const reducedQuery = typeof matchMedia === 'function'
? matchMedia('(prefers-reduced-motion: reduce)')
: { matches: false, addEventListener() {} };
const streamView = createTerrainStreamView({ limit: 64 });
const terrainMode = terrainProfileForHash(location.hash);
const groveWind = terrainMode?.wind === true ? createGroveWindClock() : null;
const largeWorld = terrainMode?.large === true;
const compactWorld = terrainMode?.compact === true;
const [originX,originZ] = largeWorld ? [16777216,-16777216] : [0,0];
const world = createStreamedWorld({ profile: terrainMode, seed, origin: [originX, originZ] });
const adaptiveLod = terrainMode?.adaptive ? createTerrainLodFocus() : null;
function requestTerrain(center, view = null) {
return renderer.request(center[0]+originX, center[1]+originZ, adaptiveLod?.plan(center, view));
}
const uploadRecovery = createTerrainUploadRecovery();
const enduranceScene=selectStreamingEndurance(location.search,location.hash);
const endurance=enduranceScene?createStreamingEnduranceDriver(enduranceScene):null;
let enduranceOutput,enduranceButton,lastEnduranceFrame,contextEpoch=0,enduranceActive=false;
function showEndurance(report){
if(!enduranceOutput||!report)return;
enduranceOutput.dataset.report=JSON.stringify(report);
enduranceOutput.textContent=report.status==='completed'
? `Streaming endurance: ${Math.round(report.elapsedMs/1000)}s · ${report.n} frames · p95 ${report.p95Ms.toFixed(2)} ms · ${report.completedMeasuredLegs} measured moves.`
: `Streaming endurance stopped (${report.reason}). Reload at the origin to rerun.`;
enduranceButton.disabled=true;
enduranceActive=false;
}
function abortEndurance(reason){
if(!enduranceActive)return;
endurance.abort(reason);
showEndurance(endurance.report());
}

let windPageSuspended = false;
let renderer, pending = 0, lost = false, frames = 0, maxResident = 0, maxFrameUploads = 0;

function setStatus(text) {
if (status.textContent !== text) status.textContent = text;
}

function requestFrame() {
if (!pending && !lost && !windPageSuspended && renderer && !uploadRecovery.stopped() && document.visibilityState === 'visible') {
pending = requestAnimationFrame(frame);
}
}

function frame(timestamp) {
pending = 0;
if (!renderer || lost || windPageSuspended) return;
if (document.visibilityState !== 'visible') {
abortEndurance('hidden');
groveWind?.pause();
streamView.onVisibilityHidden();
return;
}
const scale = Math.min(devicePixelRatio || 1, 1.35);
const w = Math.max(1, Math.round(canvas.clientWidth * scale));
const h = Math.max(1, Math.round(canvas.clientHeight * scale));

try {
const work = renderer.step(2);
if (!work) return;
if (work.pending === 0) uploadRecovery.reset();
if (work.built > maxFrameUploads) maxFrameUploads = work.built;

const now = typeof timestamp === 'number' ? timestamp : performance.now();
const reduced = Boolean(reducedQuery.matches);
const visible = document.visibilityState === 'visible';
const worldCenter = renderer.activeCenter();
const committed = worldCenter && world.toLocalTile(worldCenter);
const state = streamView.step({
timestamp: now,
committedCenter: committed,
pending: work.pending,
reducedMotion: reduced,
visible,
});

const requested = state.requestCenter ? requestTerrain(state.requestCenter, state.view) : false;
const windActive = Boolean(groveWind && !reduced && visible);
const windPhase = groveWind ? groveWind.step(now, windActive) : 0;

if (state.ready && state.view) {
if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
const [vx, vz] = state.view;
const target = [originX + vx + .5, .09, originZ + vz + .5];
const eye = [target[0] + .61, 1.14, target[2] + .73];
if (!renderer.draw(eye, target, windPhase)) {
if(enduranceActive){endurance.step({...lastEnduranceFrame,ok:false});showEndurance(endurance.report());}
setStatus('Terrain frame did not complete.');return;
}
canvas.dataset.frames = String(++frames);
canvas.dataset.tile = state.activeCenter.join(',');
canvas.dataset.target = state.target.join(',');
canvas.dataset.viewPos = `${vx.toFixed(3)},${vz.toFixed(3)}`;
if (groveWind) canvas.dataset.windPhase = windPhase.toFixed(4);
}

const stats = renderer.stats();
if (stats.residentTiles > maxResident) maxResident = stats.residentTiles;
canvas.dataset.uploads = String(stats.uploads);
canvas.dataset.resident = String(stats.residentTiles);
canvas.dataset.maxResident = String(maxResident);
canvas.dataset.maxFrameUploads = String(maxFrameUploads);
canvas.dataset.bytes = String(stats.bytes);
canvas.dataset.indexUploads = String(stats.indexUploads);
if (largeWorld && worldCenter) {
canvas.dataset.worldTile = worldCenter.join(',');
canvas.dataset.vertexLayout = compactWorld ? 'compact' : 'ordinary';
canvas.dataset.culledTiles = String(stats.culledTiles);
canvas.dataset.submittedTriangles = String(stats.submittedTriangles);
}
if (terrainMode?.forest) {
canvas.dataset.forestTrees = String(stats.forestTrees);
canvas.dataset.forestDraws = String(stats.forestDraws);
canvas.dataset.forestBytes = String(stats.forestBytes);
canvas.dataset.forestUploads = String(stats.forestUploads);
}
if (world.rendererOptions.streamedRiver) {
canvas.dataset.riverTiles = String(stats.riverTiles);
canvas.dataset.riverTriangles = String(stats.riverTriangles);
canvas.dataset.riverDraws = String(stats.riverDraws);
canvas.dataset.riverBytes = String(stats.riverBytes);
canvas.dataset.riverUploads = String(stats.riverUploads);
}
if (world.rendererOptions.streamedTrail) {
canvas.dataset.trailTiles = String(stats.trailTiles);
canvas.dataset.trailTriangles = String(stats.trailTriangles);
canvas.dataset.trailDraws = String(stats.trailDraws);
canvas.dataset.trailBytes = String(stats.trailBytes);
canvas.dataset.trailUploads = String(stats.trailUploads);
}
if (terrainMode?.talus) {
canvas.dataset.talusStones = String(stats.talusStones);
canvas.dataset.talusDraws = String(stats.talusDraws);
canvas.dataset.talusTriangles = String(stats.talusTriangles);
canvas.dataset.talusBytes = String(stats.talusBytes);
canvas.dataset.talusUploads = String(stats.talusUploads);
}
if (adaptiveLod) {
canvas.dataset.fineTiles = String(stats.fineTiles);
canvas.dataset.drawnTriangles = String(stats.drawnTriangles);
}

if (stats.talusFailed) {
setStatus('Terrain rendered. Rock upload unavailable.');
} else if (!state.ready) {
setStatus('Loading nearby terrain…');
} else if (state.needsFrame) {
setStatus(`Moving toward ${state.target.join(', ')} · Tile ${state.activeCenter.join(', ')} · ${stats.visibleTiles} visible tiles · Seed ${seed}`);
} else {
setStatus(`Tile ${state.activeCenter.join(', ')} · ${stats.visibleTiles} visible tiles · Seed ${seed}`);
}

if (stats.forestFailed) setStatus('Terrain rendered. Forest upload unavailable.');
let keepMeasuring=false;
if(endurance&&state.ready&&state.view) {
const measurement={
timestamp,ok:!stats.forestFailed&&!stats.talusFailed,center:state.activeCenter,
settled:!state.needsFrame&&!work.pending&&!requested,
visible:document.visibilityState==='visible',reducedMotion:Boolean(reducedQuery.matches),
contextEpoch,profile:`${location.hash}:${w}x${h}:${devicePixelRatio||1}`,
};
lastEnduranceFrame=measurement;
if(enduranceActive){
const action=endurance.step(measurement);
if(action.move)moveBy(...action.move);
keepMeasuring=action.needsFrame;
if(!keepMeasuring)showEndurance(endurance.report());
} else if(!endurance.report()) {
enduranceButton.disabled=!measurement.ok||!measurement.settled||
measurement.reducedMotion||measurement.center.some(v=>v!==0);
}
} else if(enduranceActive) {
endurance.step({...lastEnduranceFrame,ok:false});
showEndurance(endurance.report());
}
if (state.needsFrame || (adaptiveLod && requested) || keepMeasuring || (windActive && state.ready)) requestFrame();
} catch (e) {
if(enduranceActive){endurance.step({...lastEnduranceFrame,ok:false});showEndurance(endurance.report());}
if (!lost && document.visibilityState === 'visible' && uploadRecovery.canRetry(e)) {
setStatus('Retrying terrain upload…');
requestFrame();
} else {
setStatus(e instanceof Error ? e.message : String(e));
}
}
}

function start() {
try {
renderer = createTerrainWindowRenderer(canvas, world.rendererOptions);
const target = streamView.getTarget();
adaptiveLod?.reset(target);
requestTerrain(target);
uploadRecovery.reset();
requestFrame();
} catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
}

function move(name) {
abortEndurance('external-input');
moveBy(...directions[name]);
}
function moveBy(dx,dz) {
if (!renderer || lost || windPageSuspended) return;
const { requestCenter } = streamView.move(dx, dz);
if (requestTerrain(requestCenter)) uploadRecovery.reset();
requestFrame();
}

for (const name of Object.keys(directions)) document.getElementById(name).addEventListener('click', () => move(name));
canvas.addEventListener('keydown', e => {
const name = { ArrowLeft: 'west', ArrowRight: 'east', ArrowUp: 'north', ArrowDown: 'south' }[e.key];
if (name) { e.preventDefault(); move(name); }
});
const swipeGesture=createPointerGesture(1);
canvas.addEventListener('pointerdown',e=>{
if(e.isPrimary)swipeGesture.begin(e,id=>canvas.setPointerCapture(id),{replace:true});
});
canvas.addEventListener('pointerup',e=>{
const swipe=swipeGesture.finish(e);
if(!swipe)return;
const {dx,dy:dz}=swipe;
if(Math.max(Math.abs(dx),Math.abs(dz))>=36)
move(Math.abs(dx)>=Math.abs(dz)?(dx<0?'east':'west'):(dz<0?'south':'north'));
});
for(const name of ['pointercancel','lostpointercapture'])
canvas.addEventListener(name,e=>swipeGesture.cancel(e.pointerId));
document.addEventListener('visibilitychange', () => {
if (document.visibilityState !== 'visible') {
abortEndurance('hidden');
groveWind?.pause();
cancelAnimationFrame(pending); pending = 0;
streamView.onVisibilityHidden();
} else {
requestFrame();
}
});
reducedQuery.addEventListener?.('change', () => {if(reducedQuery.matches)abortEndurance('motion-preference-changed');requestFrame();});
canvas.addEventListener('webglcontextlost', e => {
e.preventDefault(); lost = true; contextEpoch++; abortEndurance('context-lost'); groveWind?.pause(); cancelAnimationFrame(pending); pending = 0;
renderer?.dispose(); renderer = undefined;
streamView.onContextLost();
delete canvas.dataset.tile;
delete canvas.dataset.viewPos;
if(largeWorld)delete canvas.dataset.worldTile;
setStatus('Graphics paused. Waiting for recovery…');
});
canvas.addEventListener('webglcontextrestored', () => { lost = false; start(); });
new ResizeObserver(requestFrame).observe(canvas);
window.addEventListener('pagehide', e => {
abortEndurance('pagehide');
if (groveWind) {
windPageSuspended = true;
groveWind.pause();
cancelAnimationFrame(pending);
pending = 0;
}
if (!e.persisted) { cancelAnimationFrame(pending); renderer?.dispose(); renderer = undefined; }
});
if (groveWind) window.addEventListener('pageshow', e => {
if (!e.persisted || !windPageSuspended) return;
windPageSuspended = false;
requestFrame();
});
if(endurance){
enduranceButton=document.createElement('button');
enduranceButton.textContent='Run streaming endurance';
enduranceButton.type='button';
enduranceButton.style.pointerEvents='auto';
enduranceButton.disabled=true;
enduranceOutput=document.createElement('output');
enduranceOutput.id='stream-endurance-output';
enduranceOutput.setAttribute('aria-live','polite');
enduranceButton.addEventListener('click',()=>{
if(enduranceActive){abortEndurance('stopped');return;}
if(!lastEnduranceFrame||!endurance.start(lastEnduranceFrame))return;
enduranceActive=true;
enduranceButton.textContent='Stop streaming check';
enduranceOutput.textContent='Running streaming endurance. Keep PRISM visible.';
requestFrame();
});
document.querySelector('header').append(enduranceButton,enduranceOutput);
}
start();
if ('serviceWorker' in navigator && (!location.search || location.search === '?offline=1' ||
(endurance && location.search==='?offline=1&qa=stream-endurance'))) {
navigator.serviceWorker.register(new URL('./prism-offline.mjs', import.meta.url), {
type: 'module', updateViaCache: 'none'
}).catch(error => console.warn('PRISM streaming offline registration failed', error));
}
return {};
};
m[61]=()=>{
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
const routes={"scene-lab.html":58,"terrain-stream.html":60};
await load(routes[new URL(location.href).pathname.split('/').pop()]??7);
