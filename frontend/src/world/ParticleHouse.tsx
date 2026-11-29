import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type { MotionValue } from 'framer-motion'
import * as THREE from 'three'
import { buildCloud } from '@/world/cloud'
import { LAYER_LIFT, explodeAmount, morphStage, portraitPullBack } from '@/world/journey'

/**
 * Dark mode's house: glowing dust that swirls around the emblem, gathers into
 * the floor plan, rises into a point-cloud building and splits into layers.
 */

type Palette = {
  /** Nebula colours: ~50% / 25% / 10% / 15% of the grains. */
  nebula: [string, string, string, string]
  ink: string
  layers: [string, string, string, string, string]
  additive: boolean
  opacity: number
  grain: number
  dust: string
  /** 1 = some nebula grains are big soft bokeh; 0 = all crisp. */
  bokeh: number
  dustOpacity: number
}

// Dark: glowing olive, teal, rose and white dust in a deep teal void.
const NIGHT: Palette = {
  nebula: ['#c9d34a', '#5fe3d6', '#d98ab8', '#f4f1e6'],
  ink: '#7ff3ff',
  layers: ['#b88a5a', '#7d8cff', '#7ff3ff', '#ffd27a', '#ff8fc7'],
  additive: true,
  opacity: 0.85,
  grain: 1.3,
  dust: '#9fd6cf',
  bokeh: 1,
  dustOpacity: 1,
}

// Light: one teal family (deep, mid, light) with a little gold, so it reads as a single mist.
const DAY: Palette = {
  nebula: ['#0a8ca3', '#0b5e73', '#d9a441', '#5cc4d6'],
  ink: '#0a6f8a',
  layers: ['#b0702a', '#2f4fd6', '#0a8ca3', '#e08a1e', '#c43d8a'],
  additive: false,
  opacity: 0.92,
  grain: 1.6,
  dust: '#7cc3d0',
  bokeh: 0,
  dustOpacity: 0.4,
}

// ── Particle cloud ───────────────────────────────────────────────────────────

const cloudVertex = /* glsl */ `
  uniform float uTime;
  uniform float uBokeh;
  uniform float uStage;
  uniform float uExplode;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uDepthScale;
  uniform float uLift[5];
  uniform vec3 uMouse;
  uniform float uMouseStrength;
  uniform vec3 uNebula[4];
  uniform vec3 uInk;
  uniform vec3 uLayers[5];
  attribute vec3 aNebula;
  attribute vec3 aPlan;
  attribute float aLayer;
  attribute vec4 aRand;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    int layer = int(aLayer + 0.5);
    float s1 = clamp(uStage, 0.0, 1.0);
    float s2 = clamp(uStage - 1.0, 0.0, 1.0);
    float d1 = aRand.z * 0.35;
    float t1 = smoothstep(0.0, 1.0, clamp((s1 - d1) / 0.65, 0.0, 1.0));
    float d2 = aRand.y * 0.5;
    float t2 = smoothstep(0.0, 1.0, clamp((s2 - d2) / 0.5, 0.0, 1.0));

    // Nebula drifts: a slow swirl around the column, breathing up and down.
    float ang = uTime * 0.035 * (0.4 + aRand.w);
    float c = cos(ang), s = sin(ang);
    vec3 neb = vec3(aNebula.x * c - aNebula.z * s, aNebula.y, aNebula.x * s + aNebula.z * c);
    neb.y += sin(uTime * 0.35 + aRand.z * 6.2831) * 0.35;

    vec3 pos = mix(neb, aPlan, t1);
    pos = mix(pos, position, t2);

    // Particles scatter while they travel, then settle.
    float turb = sin(3.14159 * t1) * 1.8 + sin(3.14159 * t2) * 1.1;
    pos += vec3(
      sin(uTime * 0.7 + aRand.z * 20.0),
      cos(uTime * 0.6 + aRand.w * 17.0),
      sin(uTime * 0.5 + aRand.x * 13.0)
    ) * turb;
    // A faint shimmer once settled.
    pos += vec3(sin(uTime * 1.3 + aRand.x * 40.0), 0.0, cos(uTime * 1.1 + aRand.w * 40.0)) * 0.012 * t1;

    pos.y += uLift[layer] * uExplode;

    // The cursor parts the dust.
    vec3 dm = pos - uMouse;
    float md = length(dm);
    float push = (1.0 - smoothstep(0.0, 2.4, md)) * uMouseStrength;
    pos += normalize(dm + vec3(0.0001)) * push * 0.9;

    vec3 nebCol = aRand.w < 0.5 ? uNebula[0] : aRand.w < 0.75 ? uNebula[1] : aRand.w < 0.9 ? uNebula[3] : uNebula[2];
    vec3 col = mix(nebCol, uInk, t1);
    col = mix(col, mix(uInk, uLayers[layer], 0.55 + 0.45 * uExplode), t2);
    vColor = col;

    // Slab and roof are a faint hatch on the plan, so the walls read first.
    float faint = (layer == 1 || layer == 4) ? 1.0 : 0.0;
    float alpha = mix(0.35 + 0.65 * aRand.w, 1.0, t1);
    alpha *= mix(1.0, 0.28, faint * t1 * (1.0 - uExplode));

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    // Depth is measured relative to the camera pull-back on portrait screens,
    // so the house keeps the same fade and grain size as on a wide screen.
    float depth = -mv.z / uDepthScale;
    alpha *= smoothstep(70.0, 18.0, depth);
    vAlpha = alpha;

    // Some nebula grains are big soft bokeh; the drawing itself is fine-grained.
    float isBokeh = step(0.975, aRand.x) * (1.0 - t1) * uBokeh;
    float bokeh = 1.0 + isBokeh * 4.0;
    vAlpha *= mix(1.0, 0.3, isBokeh);
    gl_PointSize = uSize * (0.45 + aRand.x * 0.9) * bokeh * uPixelRatio / max(depth, 0.1);
    gl_Position = projectionMatrix * mv;
  }
`

const pointFragment = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 1.6);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a * vAlpha * uOpacity);
  }
`

function ParticleCloud({ progress, palette, reducedMotion }: { progress: MotionValue<number>; palette: Palette; reducedMotion: boolean }) {
  const cloud = useMemo(() => buildCloud(24000), [])
  const { gl, camera, pointer, raycaster } = useThree()

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(cloud.build, 3))
    g.setAttribute('aNebula', new THREE.BufferAttribute(cloud.nebula, 3))
    g.setAttribute('aPlan', new THREE.BufferAttribute(cloud.plan, 3))
    g.setAttribute('aLayer', new THREE.BufferAttribute(cloud.layer, 1))
    g.setAttribute('aRand', new THREE.BufferAttribute(cloud.rand, 4))
    // The cloud moves far from its build positions; never cull it.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
    return g
  }, [cloud])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudVertex,
        fragmentShader: pointFragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uBokeh: { value: 1 },
          uStage: { value: 0 },
          uExplode: { value: 0 },
          uSize: { value: 70 },
          uPixelRatio: { value: 1 },
          uDepthScale: { value: 1 },
          uLift: { value: [...LAYER_LIFT] },
          uMouse: { value: new THREE.Vector3(999, 999, 999) },
          uMouseStrength: { value: 0 },
          uNebula: { value: [0, 0, 0, 0].map(() => new THREE.Color()) },
          uInk: { value: new THREE.Color() },
          uLayers: { value: [0, 0, 0, 0, 0].map(() => new THREE.Color()) },
          uOpacity: { value: 1 },
        },
      }),
    [],
  )

  useEffect(() => {
    const u = material.uniforms
    palette.nebula.forEach((c, i) => (u.uNebula.value[i] as THREE.Color).set(c))
    palette.layers.forEach((c, i) => (u.uLayers.value[i] as THREE.Color).set(c))
    ;(u.uInk.value as THREE.Color).set(palette.ink)
    u.uOpacity.value = palette.opacity
    u.uBokeh.value = palette.bokeh
    material.blending = palette.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [material, palette])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const planeZ = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), [])
  const planeY = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  const lastPointer = useRef({ x: 0, y: 0, t: -10 })

  useFrame((state, delta) => {
    const p = progress.get()
    const u = material.uniforms
    if (!reducedMotion) u.uTime.value += Math.min(delta, 0.05)
    u.uStage.value = morphStage(p)
    u.uExplode.value = explodeAmount(p)
    u.uPixelRatio.value = gl.getPixelRatio()
    u.uDepthScale.value = portraitPullBack(state.size.width / Math.max(1, state.size.height), p)
    u.uSize.value = (Math.min(state.size.height, 1100) / 19) * palette.grain

    // The cursor parts the dust only while it is moving, then the dust heals.
    const lp = lastPointer.current
    if (pointer.x !== lp.x || pointer.y !== lp.y) {
      lp.x = pointer.x
      lp.y = pointer.y
      lp.t = state.clock.elapsedTime
    }
    const active = !reducedMotion && state.clock.elapsedTime - lp.t < 1.2
    u.uMouseStrength.value = THREE.MathUtils.damp(u.uMouseStrength.value, active ? 1 : 0, 3, delta)
    raycaster.setFromCamera(pointer, camera)
    if (raycaster.ray.intersectPlane(morphStage(p) < 0.5 ? planeZ : planeY, hit)) {
      ;(u.uMouse.value as THREE.Vector3).lerp(hit, 0.25)
    }
  })

  return <points geometry={geometry} material={material} frustumCulled={false} />
}

// ── Ambient dust: big out-of-focus grains in front of and behind everything ─

const dustVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform vec3 uColor;
  attribute vec2 aRand;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 pos = position;
    pos.y += mod(uTime * (0.08 + aRand.x * 0.25) + aRand.y * 40.0, 40.0) - 20.0;
    pos.x += sin(uTime * 0.2 + aRand.y * 10.0) * 0.6;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float depth = -mv.z;
    vColor = uColor;
    vAlpha = (0.12 + aRand.x * 0.3) * smoothstep(0.5, 4.0, depth) * smoothstep(80.0, 30.0, depth);
    gl_PointSize = uSize * (0.6 + aRand.x * 2.2) * uPixelRatio / max(depth, 0.5);
    gl_Position = projectionMatrix * mv;
  }
`

function Dust({ palette, reducedMotion }: { palette: Palette; reducedMotion: boolean }) {
  const { gl } = useThree()
  const geometry = useMemo(() => {
    const n = 1600
    const pos = new Float32Array(n * 3)
    const rand = new Float32Array(n * 2)
    let seed = 11
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (rnd() - 0.5) * 70
      pos[i * 3 + 1] = (rnd() - 0.5) * 10 + 4
      pos[i * 3 + 2] = (rnd() - 0.5) * 70
      rand[i * 2] = rnd()
      rand[i * 2 + 1] = rnd()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 2))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
    return g
  }, [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: dustVertex,
        fragmentShader: pointFragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uSize: { value: 90 },
          uPixelRatio: { value: 1 },
          uColor: { value: new THREE.Color() },
          uOpacity: { value: 1 },
        },
      }),
    [],
  )
  useEffect(() => {
    ;(material.uniforms.uColor.value as THREE.Color).set(palette.dust)
    material.uniforms.uOpacity.value = palette.dustOpacity
    material.blending = palette.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [material, palette])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  useFrame((state, delta) => {
    if (!reducedMotion) material.uniforms.uTime.value += Math.min(delta, 0.05)
    material.uniforms.uPixelRatio.value = gl.getPixelRatio()
    material.uniforms.uSize.value = Math.min(state.size.height, 1100) / 9
  })
  return <points geometry={geometry} material={material} frustumCulled={false} />
}

export default function ParticleHouse({
  progress,
  isDark,
  reducedMotion,
}: {
  progress: MotionValue<number>
  isDark: boolean
  reducedMotion: boolean
}) {
  const palette = isDark ? NIGHT : DAY
  return (
    <>
      <Dust palette={palette} reducedMotion={reducedMotion} />
      <ParticleCloud progress={progress} palette={palette} reducedMotion={reducedMotion} />
    </>
  )
}
