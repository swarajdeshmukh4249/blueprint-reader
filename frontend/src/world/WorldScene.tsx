import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Grid, Html, Lightformer } from '@react-three/drei'
import type { MotionValue } from 'framer-motion'
import * as THREE from 'three'
import ParticleHouse from '@/world/ParticleHouse'
import {
  LAYER_LIFT,
  cameraAt,
  emblemAmount,
  explodeAmount,
  layerLabelsAmount,
  morphStage,
  planLabelsAmount,
  portraitPullBack,
} from '@/world/journey'
import { LAYERS, PLAN_D, PLAN_W, ROOMS, WALL_HEIGHT, boq, formatInr, layerTotal, roomArea } from '@/story/plan'

type Props = {
  progress: MotionValue<number>
  isDark: boolean
  reducedMotion: boolean
}

type Palette = {
  grid: [string, string]
  emblem: string
  lights: [string, string, string]
}

const NIGHT: Palette = {
  grid: ['#0f2a30', '#1d4a52'],
  emblem: '#dfe9ee',
  lights: ['#46f0ff', '#ff5fb2', '#e8ff7a'],
}

const PEARL: Palette = {
  grid: ['#cfd8d6', '#b4c2c0'],
  emblem: '#f4f7f8',
  lights: ['#00b8d4', '#ff3d9a', '#c6ff00'],
}

const paletteFor = (isDark: boolean) => (isDark ? NIGHT : PEARL)

const PLAN_CX = PLAN_W / 2
const PLAN_CZ = PLAN_D / 2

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
    const p = progress.get()
    const { pos, target: t, fov } = cameraAt(p)
    const sw = sway.current
    sw.x = THREE.MathUtils.damp(sw.x, reducedMotion ? 0 : state.pointer.x, 2.5, delta)
    sw.y = THREE.MathUtils.damp(sw.y, reducedMotion ? 0 : state.pointer.y, 2.5, delta)
    // Keyframes are framed for a wide screen; on portrait screens pull back along
    // the line of sight so the house still fits the width.
    const aspect = state.size.width / Math.max(1, state.size.height)
    const k = portraitPullBack(aspect, p)
    // Wide screens offset the house to make room for side cards; phones show those
    // cards at the bottom, so keep the house centred.
    const tx = aspect < 1 ? 0 : t[0]
    camera.position.set(
      tx + (pos[0] - t[0]) * k + sw.x * 0.8,
      t[1] + (pos[1] - t[1]) * k + sw.y * 0.45,
      t[2] + (pos[2] - t[2]) * k,
    )
    target.set(tx, t[1], t[2])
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
      <ParticleHouse progress={progress} isDark={isDark} reducedMotion={reducedMotion} />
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
