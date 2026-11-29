import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Html, Lightformer } from '@react-three/drei'
import type { MotionValue } from 'framer-motion'
import * as THREE from 'three'
import { buildCloud } from '@/world/cloud'
import {
  LAYER_LIFT,
  cameraAt,
  emblemAmount,
  explodeAmount,
  layerLabelsAmount,
  morphStage,
  planLabelsAmount,
} from '@/world/journey'
import { LAYERS, PLAN_D, PLAN_W, ROOMS, WALL_HEIGHT, boq, formatInr, layerTotal, roomArea } from '@/story/plan'

type Props = {
  progress: MotionValue<number>
  isDark: boolean
  reducedMotion: boolean
}

type Palette = {
  nebula: [string, string, string, string]
  ink: string
  layers: [string, string, string, string, string]
  additive: boolean
  opacity: number
  /** Point size multiplier: dark ink on pale mist needs bigger grains to read. */
  grain: number
  dust: string
  emblem: string
  lights: [string, string, string]
}

// Dark: a misty void lit by teal, olive dust and a rose haze.
const NIGHT: Palette = {
  nebula: ['#c9d34a', '#5fe3d6', '#d98ab8', '#f4f1e6'],
  ink: '#7ff3ff',
  layers: ['#b88a5a', '#7d8cff', '#7ff3ff', '#ffd27a', '#ff8fc7'],
  additive: true,
  opacity: 0.85,
  grain: 1.3,
  dust: '#9fd6cf',
  emblem: '#dfe9ee',
  lights: ['#46f0ff', '#ff5fb2', '#e8ff7a'],
}

// Light: the same world in pearl mist, printed in deep inks.
const PEARL: Palette = {
  nebula: ['#5f6b12', '#0d6f73', '#8a3f6c', '#22313a'],
  ink: '#0b4f6c',
  layers: ['#8a5a2b', '#3446b5', '#0b6f86', '#b7791f', '#b03a7a'],
  additive: false,
  opacity: 0.9,
  grain: 1.7,
  dust: '#3d6a72',
  emblem: '#f4f7f8',
  lights: ['#00b8d4', '#ff3d9a', '#c6ff00'],
}

const paletteFor = (isDark: boolean) => (isDark ? NIGHT : PEARL)

const PLAN_CX = PLAN_W / 2
const PLAN_CZ = PLAN_D / 2

// ── Particle cloud ───────────────────────────────────────────────────────────

const cloudVertex = /* glsl */ `
  uniform float uTime;
  uniform float uStage;
  uniform float uExplode;
  uniform float uSize;
  uniform float uPixelRatio;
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
    float depth = -mv.z;
    alpha *= smoothstep(70.0, 18.0, depth);
    vAlpha = alpha;

    // Some nebula grains are big soft bokeh; the drawing itself is fine-grained.
    float isBokeh = step(0.975, aRand.x) * (1.0 - t1);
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
          uStage: { value: 0 },
          uExplode: { value: 0 },
          uSize: { value: 70 },
          uPixelRatio: { value: 1 },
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

// ── Emblem: a glass gable inside a surveyor's ring, on a plumb line ─────────

function gableShape() {
  // A house gable drawn as a thick outline, with a floor line notched into it.
  const outer = new THREE.Shape()
  outer.moveTo(-0.62, -0.55)
  outer.lineTo(0.62, -0.55)
  outer.lineTo(0.62, 0.12)
  outer.lineTo(0, 0.68)
  outer.lineTo(-0.62, 0.12)
  outer.closePath()
  const hole = new THREE.Path()
  hole.moveTo(-0.44, -0.37)
  hole.lineTo(0.12, -0.37)
  hole.lineTo(0.12, -0.12)
  hole.lineTo(0.44, -0.12)
  hole.lineTo(0.44, 0.05)
  hole.lineTo(0, 0.44)
  hole.lineTo(-0.44, 0.05)
  hole.closePath()
  outer.holes.push(hole)
  return outer
}

const TICKS = Array.from({ length: 72 }, (_, i) => ({ a: (i / 72) * Math.PI * 2, long: i % 6 === 0 }))

function Emblem({ progress, palette, reducedMotion }: { progress: MotionValue<number>; palette: Palette; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null)
  const mark = useRef<THREE.Mesh>(null)
  const ring = useRef<THREE.Group>(null)

  const gable = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(gableShape(), {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.035,
      bevelSegments: 6,
      curveSegments: 4,
    })
    g.center()
    return g
  }, [])

  const plumb = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -1.32, 0),
      new THREE.Vector3(0.05, -2.6, 0.05),
      new THREE.Vector3(-0.04, -4.2, -0.02),
      new THREE.Vector3(0, -5.4, 0),
    ])
    return new THREE.TubeGeometry(curve, 64, 0.018, 8, false)
  }, [])

  const material = useMemo(
    () =>
      // Iridescence exists at runtime (three r150+) but not in the installed type definitions.
      Object.assign(
        new THREE.MeshPhysicalMaterial({
          metalness: 0.75,
          roughness: 0.16,
          clearcoat: 1,
          clearcoatRoughness: 0.1,
          envMapIntensity: 1.6,
          transparent: true,
        }),
        { iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [200, 900] },
      ),
    [],
  )
  useEffect(() => {
    material.color.set(palette.emblem)
  }, [material, palette])
  useEffect(
    () => () => {
      gable.dispose()
      plumb.dispose()
      material.dispose()
    },
    [gable, plumb, material],
  )

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const amt = emblemAmount(progress.get())
    g.visible = amt > 0.001
    if (!g.visible) return
    material.opacity = amt
    g.scale.setScalar(0.6 + 0.4 * amt)
    const t = state.clock.elapsedTime
    g.position.y = 2.2 + (1 - amt) * 3.5 + (reducedMotion ? 0 : Math.sin(t * 0.8) * 0.05)
    if (mark.current) {
      const targetY = reducedMotion ? 0 : state.pointer.x * 0.6 + Math.sin(t * 0.5) * 0.25
      const targetX = reducedMotion ? 0 : -state.pointer.y * 0.35
      mark.current.rotation.y = THREE.MathUtils.damp(mark.current.rotation.y, targetY, 3, delta)
      mark.current.rotation.x = THREE.MathUtils.damp(mark.current.rotation.x, targetX, 3, delta)
    }
    if (ring.current && !reducedMotion) {
      ring.current.rotation.z += delta * 0.08
      ring.current.rotation.y = Math.sin(t * 0.3) * 0.18
    }
  })

  return (
    <group ref={group} position={[0, 2.2, 0]}>
      <mesh ref={mark} geometry={gable} material={material} />
      <group ref={ring}>
        <mesh material={material}>
          <torusGeometry args={[1.25, 0.075, 32, 180]} />
        </mesh>
        {TICKS.map(({ a, long }) => (
          <mesh key={a} material={material} position={[Math.cos(a) * 1.44, Math.sin(a) * 1.44, 0]} rotation={[0, 0, a]}>
            <boxGeometry args={[long ? 0.2 : 0.09, 0.016, 0.016]} />
          </mesh>
        ))}
      </group>
      <mesh geometry={plumb} material={material} />
      <mesh material={material} position={[0, -5.55, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.12, 0.34, 24]} />
      </mesh>
    </group>
  )
}

// ── Labels ───────────────────────────────────────────────────────────────────

function useFadeRef(progress: MotionValue<number>, amount: (p: number) => number) {
  const ref = useRef<HTMLDivElement>(null)
  useFrame(() => {
    const el = ref.current
    if (!el) return
    const a = amount(progress.get())
    el.style.opacity = String(a)
    el.style.visibility = a < 0.01 ? 'hidden' : 'visible'
  })
  return ref
}

function RoomLabel({ progress, room }: { progress: MotionValue<number>; room: (typeof ROOMS)[number] }) {
  const ref = useFadeRef(progress, planLabelsAmount)
  return (
    <Html position={[room.x + room.w / 2 - PLAN_CX, 0.05, room.z + room.d / 2 - PLAN_CZ]} center zIndexRange={[20, 0]}>
      <div ref={ref} className="world-tag" style={{ opacity: 0, visibility: 'hidden' }}>
        <span>{room.name}</span>
        <b>{roomArea(room).toFixed(2)} m²</b>
      </div>
    </Html>
  )
}

// Where each layer's tag sits before the lift (foundation, slab, walls, openings, roof).
const TAG_Y = [-0.35, 0, WALL_HEIGHT / 2 - 0.6, WALL_HEIGHT / 2 + 0.9, WALL_HEIGHT + 0.2]

function LayerLabel({ progress, index }: { progress: MotionValue<number>; index: number }) {
  const ref = useFadeRef(progress, layerLabelsAmount)
  const layer = LAYERS[index]
  const lead = useMemo(() => boq().find((l) => l.layer === layer.id), [layer.id])
  return (
    <Html position={[PLAN_CX + 1.4, TAG_Y[index] + LAYER_LIFT[index], 0]} zIndexRange={[20, 0]}>
      <div ref={ref} className="world-tag world-tag--layer" style={{ opacity: 0, visibility: 'hidden' }}>
        <span>
          <i>0{index + 1}</i> {layer.label}
        </span>
        <b>
          {lead ? `${lead.qty} ${lead.unit} · ` : ''}
          {formatInr(layerTotal(layer.id))}
        </b>
      </div>
    </Html>
  )
}

// ── Camera ───────────────────────────────────────────────────────────────────

function CameraRig({ progress, reducedMotion }: { progress: MotionValue<number>; reducedMotion: boolean }) {
  const { camera } = useThree()
  const target = useMemo(() => new THREE.Vector3(), [])
  const sway = useRef({ x: 0, y: 0 })
  useFrame((state, delta) => {
    const { pos, target: t, fov } = cameraAt(progress.get())
    const sw = sway.current
    sw.x = THREE.MathUtils.damp(sw.x, reducedMotion ? 0 : state.pointer.x, 2.5, delta)
    sw.y = THREE.MathUtils.damp(sw.y, reducedMotion ? 0 : state.pointer.y, 2.5, delta)
    camera.position.set(pos[0] + sw.x * 0.8, pos[1] + sw.y * 0.45, pos[2])
    target.set(t[0], t[1], t[2])
    camera.lookAt(target)
    const cam = camera as THREE.PerspectiveCamera
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
  })
  return null
}

// ── Scene ────────────────────────────────────────────────────────────────────

export default function WorldScene({ progress, isDark, reducedMotion }: Props) {
  const palette = paletteFor(isDark)
  const [l1, l2, l3] = palette.lights
  return (
    <Canvas
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 2.2, 12] as [number, number, number], fov: 40, near: 0.1, far: 200 }}
      aria-hidden="true"
    >
      <ambientLight intensity={0.3} />
      <Environment resolution={128} frames={1}>
        <Lightformer form="ring" intensity={4} color={l1} position={[-4, 2, 3]} scale={3} />
        <Lightformer form="rect" intensity={3} color={l2} position={[5, -1, 2]} scale={[2, 6, 1]} />
        <Lightformer form="rect" intensity={2.5} color={l3} position={[0, 6, -3]} scale={[8, 1, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[0, 0, 8]} scale={[14, 5, 1]} />
        <Lightformer form="rect" intensity={1.6} color={l1} position={[-3, 3, 7]} scale={[4, 8, 1]} />
      </Environment>
      <CameraRig progress={progress} reducedMotion={reducedMotion} />
      <Dust palette={palette} reducedMotion={reducedMotion} />
      <ParticleCloud progress={progress} palette={palette} reducedMotion={reducedMotion} />
      <Emblem progress={progress} palette={palette} reducedMotion={reducedMotion} />
      {ROOMS.map((r) => (
        <RoomLabel key={r.id} progress={progress} room={r} />
      ))}
      {LAYERS.map((l, i) => (
        <LayerLabel key={l.id} progress={progress} index={i} />
      ))}
    </Canvas>
  )
}
