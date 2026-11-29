import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Grid, Html, Lightformer } from '@react-three/drei'
import type { MotionValue } from 'framer-motion'
import * as THREE from 'three'
import { buildBlocks } from '@/world/blocks'
import {
  LAYER_LIFT,
  cameraAt,
  emblemAmount,
  explodeAmount,
  layerLabelsAmount,
  morphStage,
  planLabelsAmount,
  roofAmount,
} from '@/world/journey'
import { LAYERS, PLAN_D, PLAN_W, ROOMS, WALL_HEIGHT, boq, formatInr, layerTotal, roomArea } from '@/story/plan'

type Props = {
  progress: MotionValue<number>
  isDark: boolean
  reducedMotion: boolean
}

type Palette = {
  /** Block body colour. */
  base: string
  /** Edge linework colour before the layers separate. */
  edge: string
  edgeStrength: number
  /** Per-layer edge colours once exploded (foundation, slab, walls, openings, roof). */
  layers: [string, string, string, string, string]
  /** Scene background, for depth fade. */
  bg: string
  grid: [string, string]
  emblem: string
  lights: [string, string, string]
}

// Dark: graphite blocks drawn in glowing linework, in a deep teal void.
const NIGHT: Palette = {
  base: '#0d1619',
  edge: '#7ff3ff',
  edgeStrength: 0.95,
  layers: ['#d9a86c', '#8f9cff', '#7ff3ff', '#ffd27a', '#ff9ccf'],
  bg: '#04080a',
  grid: ['#0f2a30', '#1d4a52'],
  emblem: '#dfe9ee',
  lights: ['#46f0ff', '#ff5fb2', '#e8ff7a'],
}

// Light: a white architect's model with pencil edges, in pearl mist.
const PEARL: Palette = {
  base: '#f6f4ef',
  edge: '#1f3038',
  edgeStrength: 0.6,
  layers: ['#8a5a2b', '#3446b5', '#0b6f86', '#b7791f', '#b03a7a'],
  bg: '#e6ecea',
  grid: ['#cfd8d6', '#b4c2c0'],
  emblem: '#f4f7f8',
  lights: ['#00b8d4', '#ff3d9a', '#c6ff00'],
}

const paletteFor = (isDark: boolean) => (isDark ? NIGHT : PEARL)

const PLAN_CX = PLAN_W / 2
const PLAN_CZ = PLAN_D / 2

// ── Blocks ───────────────────────────────────────────────────────────────────

const blockVertex = /* glsl */ `
  uniform float uTime;
  uniform float uStage;
  uniform float uExplode;
  uniform float uRoof;
  uniform float uLift[5];
  uniform vec3 uMouse;
  uniform float uMouseStrength;
  attribute vec3 aNebula;
  attribute vec3 aNebulaScale;
  attribute vec3 aSpin;
  attribute vec3 aPlan;
  attribute vec3 aPlanScale;
  attribute vec3 aBuild;
  attribute vec3 aBuildScale;
  attribute float aYaw;
  attribute float aLayer;
  attribute vec4 aRand;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vScale;
  varying float vDepth;
  varying float vShade;
  varying float vLayer;
  varying float vPlaced;
  varying float vBuilt;

  mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

  void main() {
    int layer = int(aLayer + 0.5);
    float s1 = clamp(uStage, 0.0, 1.0);
    float s2 = clamp(uStage - 1.0, 0.0, 1.0);
    float t1 = smoothstep(0.0, 1.0, clamp((s1 - aRand.z * 0.35) / 0.65, 0.0, 1.0));
    float t2 = smoothstep(0.0, 1.0, clamp((s2 - aRand.y * 0.55) / 0.45, 0.0, 1.0));
    // The roof waits for the Quantify chapter, then drops in from above.
    float roof = layer == 4 ? 1.0 : 0.0;
    t2 = mix(t2, smoothstep(0.0, 1.0, clamp((uRoof - aRand.y * 0.4) / 0.6, 0.0, 1.0)), roof);

    // Floating: drift around the vortex and tumble.
    // Sway around the emblem (never a full orbit, so the headline stays clear).
    float orbit = sin(uTime * 0.06 + aRand.z * 6.2831) * 0.22;
    vec3 neb = aNebula - vec3(0.0, 2.2, 0.0);
    neb = rotZ(orbit) * neb + vec3(0.0, 2.2, 0.0);
    neb.y += sin(uTime * 0.4 + aRand.z * 6.2831) * 0.3;
    vec3 tumble = mod(aSpin + uTime * (aRand.xzw - 0.5) * 0.7, 6.2831) - 3.14159;

    vec3 pos = mix(mix(neb, aPlan, t1), aBuild, t2);
    vec3 scale = mix(mix(aNebulaScale, aPlanScale, t1), aBuildScale, t2);
    vec3 ang = mix(tumble, vec3(0.0, aYaw, 0.0), max(t1, roof * t2));

    // Blocks lift off and swirl while travelling, then settle.
    float travel = sin(3.14159 * t1) * 1.4 + sin(3.14159 * t2) * 0.8;
    pos += vec3(sin(uTime * 0.7 + aRand.z * 20.0), abs(cos(uTime * 0.6 + aRand.w * 17.0)), sin(uTime * 0.5 + aRand.x * 13.0)) * travel;

    pos.y += uLift[layer] * uExplode;

    vec3 dm = pos - uMouse;
    float push = (1.0 - smoothstep(0.0, 2.6, length(dm))) * uMouseStrength * (1.0 - t2 * 0.85);
    pos += normalize(dm + vec3(0.0001)) * push;

    mat3 R = rotY(ang.y) * rotX(ang.x) * rotZ(ang.z);
    vec3 world = R * (position * scale) + pos;
    vNormal = R * normal;
    vLocal = position;
    vScale = scale;
    vShade = aRand.w;
    vLayer = aLayer;
    vPlaced = t1;
    vBuilt = t2;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

const blockFragment = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uEdge;
  uniform float uEdgeStrength;
  uniform vec3 uLayers[5];
  uniform vec3 uBg;
  uniform float uExplode;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vScale;
  varying float vDepth;
  varying float vShade;
  varying float vLayer;
  varying float vPlaced;
  varying float vBuilt;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 key = normalize(vec3(0.45, 0.9, 0.35));
    float diff = max(dot(n, key), 0.0);
    vec3 col = uBase * (0.62 + 0.38 * diff) * (0.86 + 0.14 * n.y) * (0.94 + 0.12 * vShade);

    // Linework: distance (in metres) to the nearest edge of this block's face.
    vec3 d = (0.5 - abs(vLocal)) * vScale;
    float mn = min(d.x, min(d.y, d.z));
    float mx = max(d.x, max(d.y, d.z));
    float e = d.x + d.y + d.z - mn - mx;
    float fw = max(fwidth(e), 1e-4);
    float line = 1.0 - smoothstep(fw * 0.6, fw * 1.8, e);

    int layer = int(vLayer + 0.5);
    vec3 edge = mix(uEdge, uLayers[layer], uExplode * 0.85);
    // On the plan, walls and openings are filled with ink, like a drawing.
    if (layer == 2 || layer == 3) col = mix(col, edge, 0.85 * vPlaced * (1.0 - vBuilt));
    // Glass panes read tinted once standing.
    if (layer == 3) col = mix(col, edge, 0.25 * vBuilt);
    col = mix(col, edge, line * uEdgeStrength);

    col = mix(col, uBg, smoothstep(34.0, 90.0, vDepth));
    gl_FragColor = vec4(col, 1.0);
  }
`

function BlockField({ progress, palette, reducedMotion }: { progress: MotionValue<number>; palette: Palette; reducedMotion: boolean }) {
  const blocks = useMemo(() => buildBlocks(), [])
  const { camera, pointer, raycaster } = useThree()

  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(1, 1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = box.index
    g.setAttribute('position', box.getAttribute('position'))
    g.setAttribute('normal', box.getAttribute('normal'))
    const inst = (name: string, arr: Float32Array, size: number) =>
      g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size))
    inst('aNebula', blocks.nebula, 3)
    inst('aNebulaScale', blocks.nebulaScale, 3)
    inst('aSpin', blocks.spin, 3)
    inst('aPlan', blocks.plan, 3)
    inst('aPlanScale', blocks.planScale, 3)
    inst('aBuild', blocks.build, 3)
    inst('aBuildScale', blocks.buildScale, 3)
    inst('aYaw', blocks.yaw, 1)
    inst('aLayer', blocks.layer, 1)
    inst('aRand', blocks.rand, 4)
    g.instanceCount = blocks.count
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
    return g
  }, [blocks])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: blockVertex,
        fragmentShader: blockFragment,
        uniforms: {
          uTime: { value: 0 },
          uStage: { value: 0 },
          uExplode: { value: 0 },
          uRoof: { value: 0 },
          uLift: { value: [...LAYER_LIFT] },
          uMouse: { value: new THREE.Vector3(999, 999, 999) },
          uMouseStrength: { value: 0 },
          uBase: { value: new THREE.Color() },
          uEdge: { value: new THREE.Color() },
          uEdgeStrength: { value: 1 },
          uLayers: { value: [0, 0, 0, 0, 0].map(() => new THREE.Color()) },
          uBg: { value: new THREE.Color() },
        },
      }),
    [],
  )

  useEffect(() => {
    const u = material.uniforms
    ;(u.uBase.value as THREE.Color).set(palette.base)
    ;(u.uEdge.value as THREE.Color).set(palette.edge)
    ;(u.uBg.value as THREE.Color).set(palette.bg)
    u.uEdgeStrength.value = palette.edgeStrength
    palette.layers.forEach((c, i) => (u.uLayers.value[i] as THREE.Color).set(c))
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
    u.uRoof.value = roofAmount(p)

    // The cursor pushes floating blocks aside only while it moves.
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

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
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
      <Grid
        position={[0, -0.62, 0]}
        args={[80, 80]}
        cellSize={1}
        sectionSize={5}
        cellThickness={0.6}
        sectionThickness={1}
        cellColor={palette.grid[0]}
        sectionColor={palette.grid[1]}
        fadeDistance={55}
        fadeStrength={1.6}
        infiniteGrid
      />
      <BlockField progress={progress} palette={palette} reducedMotion={reducedMotion} />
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
