import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type { MotionValue } from 'framer-motion'
import * as THREE from 'three'
import { mulberry32 } from '@/world/blocks'
import { emblemAmount } from '@/world/journey'

/**
 * Atmosphere for the opening scene: a column of glowing dust around the
 * emblem, plus big soft out-of-focus grains drifting through the whole page.
 * The column blows away as the plan starts drawing; the blocks take over.
 */

type DustPalette = {
  colors: [string, string, string, string]
  additive: boolean
  opacity: number
  grain: number
  drift: string
}

const NIGHT: DustPalette = {
  colors: ['#c9d34a', '#5fe3d6', '#f4f1e6', '#d98ab8'],
  additive: true,
  opacity: 0.85,
  grain: 1.3,
  drift: '#9fd6cf',
}

const PEARL: DustPalette = {
  colors: ['#5f6b12', '#0d6f73', '#22313a', '#8a3f6c'],
  additive: false,
  opacity: 0.85,
  grain: 1.7,
  drift: '#3d6a72',
}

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

const nebulaVertex = /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform vec3 uColors[4];
  uniform vec3 uMouse;
  uniform float uMouseStrength;
  attribute vec4 aRand;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Slow swirl around the column, breathing up and down.
    float ang = uTime * 0.035 * (0.4 + aRand.w);
    float c = cos(ang), s = sin(ang);
    vec3 pos = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c);
    pos.y += sin(uTime * 0.35 + aRand.z * 6.2831) * 0.35;

    // As the scene moves on, the dust blows outward and up, and fades.
    float gone = 1.0 - uFade;
    pos.xz *= 1.0 + gone * (0.6 + aRand.x);
    pos.y += gone * (3.0 + aRand.y * 6.0);

    vec3 dm = pos - uMouse;
    float push = (1.0 - smoothstep(0.0, 2.4, length(dm))) * uMouseStrength;
    pos += normalize(dm + vec3(0.0001)) * push * 0.9;

    vColor = aRand.w < 0.5 ? uColors[0] : aRand.w < 0.75 ? uColors[1] : aRand.w < 0.9 ? uColors[2] : uColors[3];
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float depth = -mv.z;
    float bokeh = step(0.975, aRand.x);
    vAlpha = (0.35 + 0.65 * aRand.w) * uFade * mix(1.0, 0.3, bokeh) * smoothstep(70.0, 18.0, depth);
    gl_PointSize = uSize * (0.45 + aRand.x * 0.9) * (1.0 + bokeh * 4.0) * uPixelRatio / max(depth, 0.1);
    gl_Position = projectionMatrix * mv;
  }
`

const driftVertex = /* glsl */ `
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
    vAlpha = (0.1 + aRand.x * 0.25) * smoothstep(0.5, 4.0, depth) * smoothstep(80.0, 30.0, depth);
    gl_PointSize = uSize * (0.6 + aRand.x * 2.2) * uPixelRatio / max(depth, 0.5);
    gl_Position = projectionMatrix * mv;
  }
`

function useBlending(material: THREE.ShaderMaterial, additive: boolean) {
  useEffect(() => {
    material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [material, additive])
}

function useDispose(geometry: THREE.BufferGeometry, material: THREE.Material) {
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
}

function Nebula({ progress, palette, reducedMotion }: { progress: MotionValue<number>; palette: DustPalette; reducedMotion: boolean }) {
  const { gl, camera, pointer, raycaster } = useThree()
  const points = useRef<THREE.Points>(null)

  const geometry = useMemo(() => {
    const n = 9000
    const rnd = mulberry32(21)
    const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-9))) * Math.cos(2 * Math.PI * rnd())
    const pos = new Float32Array(n * 3)
    const rand = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      // A column of dust rising from below, thickest near the floor, with a loose ring around the emblem.
      if (rnd() < 0.1) {
        const a = rnd() * Math.PI * 2
        const r = 2.7 + gauss() * 0.25
        pos.set([Math.cos(a) * r, 2.2 + Math.sin(a) * r, gauss() * 0.6], i * 3)
      } else {
        const h = rnd() ** 1.8
        const spread = 1.2 + (1 - h) * 5.5
        pos.set([gauss() * spread, -7 + h * 12, gauss() * spread * 0.8 - 1], i * 3)
      }
      rand.set([rnd(), rnd(), rnd(), rnd()], i * 4)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 4))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
    return g
  }, [])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: nebulaVertex,
        fragmentShader: pointFragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFade: { value: 1 },
          uSize: { value: 60 },
          uPixelRatio: { value: 1 },
          uColors: { value: [0, 0, 0, 0].map(() => new THREE.Color()) },
          uMouse: { value: new THREE.Vector3(999, 999, 999) },
          uMouseStrength: { value: 0 },
          uOpacity: { value: 1 },
        },
      }),
    [],
  )

  useEffect(() => {
    palette.colors.forEach((c, i) => (material.uniforms.uColors.value[i] as THREE.Color).set(c))
    material.uniforms.uOpacity.value = palette.opacity
  }, [material, palette])
  useBlending(material, palette.additive)
  useDispose(geometry, material)

  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  const last = useRef({ x: 0, y: 0, t: -10 })

  useFrame((state, delta) => {
    const u = material.uniforms
    const fade = emblemAmount(progress.get())
    u.uFade.value = fade
    if (points.current) points.current.visible = fade > 0.001
    if (!reducedMotion) u.uTime.value += Math.min(delta, 0.05)
    u.uPixelRatio.value = gl.getPixelRatio()
    u.uSize.value = (Math.min(state.size.height, 1100) / 19) * palette.grain

    // The cursor parts the dust only while it is moving.
    const lp = last.current
    if (pointer.x !== lp.x || pointer.y !== lp.y) {
      lp.x = pointer.x
      lp.y = pointer.y
      lp.t = state.clock.elapsedTime
    }
    const active = !reducedMotion && state.clock.elapsedTime - lp.t < 1.2
    u.uMouseStrength.value = THREE.MathUtils.damp(u.uMouseStrength.value, active ? 1 : 0, 3, delta)
    raycaster.setFromCamera(pointer, camera)
    if (raycaster.ray.intersectPlane(plane, hit)) (u.uMouse.value as THREE.Vector3).lerp(hit, 0.25)
  })

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} />
}

function Drift({ palette, reducedMotion }: { palette: DustPalette; reducedMotion: boolean }) {
  const { gl } = useThree()
  const geometry = useMemo(() => {
    const n = 1200
    const rnd = mulberry32(11)
    const pos = new Float32Array(n * 3)
    const rand = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      pos.set([(rnd() - 0.5) * 70, (rnd() - 0.5) * 10 + 4, (rnd() - 0.5) * 70], i * 3)
      rand.set([rnd(), rnd()], i * 2)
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
        vertexShader: driftVertex,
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
    ;(material.uniforms.uColor.value as THREE.Color).set(palette.drift)
  }, [material, palette])
  useBlending(material, palette.additive)
  useDispose(geometry, material)
  useFrame((state, delta) => {
    if (!reducedMotion) material.uniforms.uTime.value += Math.min(delta, 0.05)
    material.uniforms.uPixelRatio.value = gl.getPixelRatio()
    material.uniforms.uSize.value = Math.min(state.size.height, 1100) / 9
  })
  return <points geometry={geometry} material={material} frustumCulled={false} />
}

export default function HeroDust({
  progress,
  isDark,
  reducedMotion,
}: {
  progress: MotionValue<number>
  isDark: boolean
  reducedMotion: boolean
}) {
  const palette = isDark ? NIGHT : PEARL
  return (
    <>
      <Drift palette={palette} reducedMotion={reducedMotion} />
      <Nebula progress={progress} palette={palette} reducedMotion={reducedMotion} />
    </>
  )
}
