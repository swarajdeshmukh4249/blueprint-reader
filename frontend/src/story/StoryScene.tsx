import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject, ReactNode, RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Edges, Grid, Html, Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import type { MotionValue } from 'framer-motion'
import {
  LAYERS,
  OPENINGS,
  PLAN_D,
  PLAN_W,
  ROOMS,
  WALLS,
  WALL_HEIGHT,
  boq,
  formatInr,
  layerTotal,
  quantities,
  roomArea,
  wallLength,
  wallPieces,
  type LayerId,
} from '@/story/plan'
import {
  buildAmount,
  cameraAt,
  clamp01,
  dimsAmount,
  easeInOutCubic,
  explodeAmount,
  layerLabelsAmount,
  pieceRise,
  planLabelsAmount,
  range,
} from '@/story/timeline'

// ── Palettes ─────────────────────────────────────────────────────────────────

export type Palette = {
  bg: string
  sheet: string
  grid: string
  gridSection: string
  ink: string
  wall: string
  wallEdge: string
  foundation: string
  roof: string
  redline: string
  glass: string
  roomFill: string
  dust: string
  shadow: string
}

/** Vellum: cool drafting paper, white architectural model, cobalt ink. */
const VELLUM: Palette = {
  bg: '#e8ecf0',
  sheet: '#f3f5f7',
  grid: '#c6d0db',
  gridSection: '#9eb0c5',
  ink: '#1f4fd1',
  wall: '#fbfcfd',
  wallEdge: '#33465f',
  foundation: '#b9c4d0',
  roof: '#ffffff',
  redline: '#e2482c',
  glass: '#9fc4ff',
  roomFill: '#1f4fd1',
  dust: '#8aa0bb',
  shadow: '#2b3a4f',
}

/** Cyanotype: deep prussian night, luminous cyan linework. */
const CYANOTYPE: Palette = {
  bg: '#040b13',
  sheet: '#07131f',
  grid: '#0e2738',
  gridSection: '#1b4a66',
  ink: '#56e3ff',
  wall: '#0b1a29',
  wallEdge: '#5fe6ff',
  foundation: '#0e2a3d',
  roof: '#56e3ff',
  redline: '#ff5a3c',
  glass: '#56e3ff',
  roomFill: '#56e3ff',
  dust: '#7fe9ff',
  shadow: '#000000',
}

export const paletteFor = (isDark: boolean) => (isDark ? CYANOTYPE : VELLUM)

// Plan coordinates are 0..14 × 0..10; the scene centres them on the origin.
const OX = -PLAN_W / 2
const OZ = -PLAN_D / 2

const unitBox = new THREE.BoxGeometry(1, 1, 1)
const flatBox = new THREE.BoxGeometry(1, 0.002, 1)

// ── Linework ─────────────────────────────────────────────────────────────────

type InkSegment = { ax: number; az: number; bx: number; bz: number; width: number; delay: number; dim?: boolean }
type Arc = { x: number; z: number; r: number; start: number }

/** Two-line wall faces with gaps at doors, glass lines at windows, dimension strings. */
function buildInk(): { segments: InkSegment[]; arcs: Arc[] } {
  const segments: InkSegment[] = []
  const arcs: Arc[] = []
  for (const p of wallPieces().filter((piece) => piece.y0 === 0)) {
    const ux = Math.cos(p.angle)
    const uz = -Math.sin(p.angle)
    const nx = -uz
    const nz = ux
    const half = p.length / 2
    for (const side of [-1, 1]) {
      const off = (p.thickness / 2) * side
      segments.push({
        ax: p.cx - ux * half + nx * off,
        az: p.cz - uz * half + nz * off,
        bx: p.cx + ux * half + nx * off,
        bz: p.cz + uz * half + nz * off,
        width: 0.045,
        delay: p.order * 0.55,
      })
    }
    if (p.y1 < WALL_HEIGHT) {
      segments.push({
        ax: p.cx - ux * half,
        az: p.cz - uz * half,
        bx: p.cx + ux * half,
        bz: p.cz + uz * half,
        width: 0.02,
        delay: p.order * 0.55 + 0.1,
      })
    }
  }
  for (const o of OPENINGS.filter((op) => op.kind === 'door')) {
    const w = WALLS.find((x) => x.id === o.wall)!
    const len = wallLength(w)
    const ux = (w.bx - w.ax) / len
    const uz = (w.bz - w.az) / len
    arcs.push({ x: w.ax + ux * o.from, z: w.az + uz * o.from, r: o.to - o.from, start: Math.atan2(uz, ux) })
  }
  const d = 1.4
  segments.push({ ax: 0, az: -d, bx: 14, bz: -d, width: 0.018, delay: 0.7, dim: true })
  segments.push({ ax: -d, az: 0, bx: -d, bz: 10, width: 0.018, delay: 0.7, dim: true })
  const ticks: [number, number][] = [
    [0, -d],
    [8, -d],
    [14, -d],
    [-d, 0],
    [-d, 6],
    [-d, 10],
  ]
  for (const [x, z] of ticks) {
    segments.push({ ax: x - 0.18, az: z - 0.18, bx: x + 0.18, bz: z + 0.18, width: 0.03, delay: 0.85, dim: true })
  }
  return { segments, arcs }
}

function Ink({
  palette,
  drawStart,
  progress,
}: {
  palette: Palette
  drawStart: number | null
  progress: MotionValue<number>
}) {
  const { segments, arcs } = useMemo(buildInk, [])
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: palette.ink, toneMapped: false }), [palette.ink])
  const arcMaterial = useMemo(
    () => new THREE.LineBasicMaterial({ color: palette.ink, transparent: true, opacity: 0 }),
    [palette.ink],
  )
  const arcObjects = useMemo(
    () =>
      arcs.map((a) => {
        const pts: THREE.Vector3[] = []
        for (let i = 0; i <= 24; i++) {
          const t = a.start + (Math.PI / 2) * (i / 24)
          pts.push(new THREE.Vector3(a.x + Math.cos(t) * a.r + OX, 0.012, a.z + Math.sin(t) * a.r + OZ))
        }
        pts.push(new THREE.Vector3(a.x + OX, 0.012, a.z + OZ))
        return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), arcMaterial)
      }),
    [arcs, arcMaterial],
  )

  useFrame(() => {
    const t = drawStart === null ? 0 : clamp01((performance.now() - drawStart) / 2600)
    const dims = dimsAmount(progress.get())
    segments.forEach((s, i) => {
      const m = refs.current[i]
      if (!m) return
      // Dimension strings retract once the plan has been read.
      const local = easeInOutCubic(range(t, s.delay, s.delay + 0.45)) * (s.dim ? easeInOutCubic(dims) : 1)
      const dx = s.bx - s.ax
      const dz = s.bz - s.az
      const len = Math.hypot(dx, dz)
      m.visible = local > 0.001
      m.scale.set(Math.max(len * local, 0.0001), 1, s.width)
      m.position.set(s.ax + (dx * local) / 2 + OX, 0.01, s.az + (dz * local) / 2 + OZ)
      m.rotation.y = -Math.atan2(dz, dx)
    })
    arcMaterial.opacity = range(t, 0.75, 1) * 0.7
    for (const a of arcObjects) a.visible = arcMaterial.opacity > 0
  })

  return (
    <group>
      {segments.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          geometry={flatBox}
          material={material}
          visible={false}
        />
      ))}
      {arcObjects.map((obj, i) => (
        <primitive key={i} object={obj} />
      ))}
    </group>
  )
}

// ── HTML callouts that follow 3D points ──────────────────────────────────────

type Driver = { el: RefObject<HTMLDivElement>; fn: (p: number) => number }
// Opacity updates live outside React renders (set from the frame loop).
const calloutDrivers = new Set<Driver>()

function Callout({
  position,
  opacity,
  children,
  align = 'center',
}: {
  position: [number, number, number]
  opacity: (p: number) => number
  children: ReactNode
  align?: 'center' | 'left'
}) {
  const el = useRef<HTMLDivElement>(null)
  const fnRef = useRef(opacity)
  fnRef.current = opacity
  useEffect(() => {
    const entry: Driver = { el, fn: (p) => fnRef.current(p) }
    calloutDrivers.add(entry)
    return () => {
      calloutDrivers.delete(entry)
    }
  }, [])
  return (
    <Html position={position} center={align === 'center'} zIndexRange={[20, 0]} pointerEvents="none">
      <div ref={el} style={{ opacity: 0 }} className="story-callout">
        {children}
      </div>
    </Html>
  )
}

function CalloutDriver({ progress }: { progress: MotionValue<number> }) {
  useFrame(() => {
    const p = progress.get()
    calloutDrivers.forEach(({ el, fn }) => {
      if (!el.current) return
      const o = clamp01(fn(p))
      el.current.style.opacity = o.toFixed(3)
      el.current.style.transform = `translateY(${((1 - o) * 8).toFixed(1)}px)`
      el.current.style.visibility = o < 0.01 ? 'hidden' : 'visible'
    })
  })
  return null
}

// ── Building ─────────────────────────────────────────────────────────────────

function Rooms({ palette, progress }: { palette: Palette; progress: MotionValue<number> }) {
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: palette.roomFill, transparent: true, opacity: 0, depthWrite: false }),
    [palette.roomFill],
  )
  useFrame(() => {
    material.opacity = planLabelsAmount(progress.get()) * 0.09
  })
  return (
    <group>
      {ROOMS.map((r) => (
        <group key={r.id}>
          <mesh
            material={material}
            position={[r.x + r.w / 2 + OX, 0.006, r.z + r.d / 2 + OZ]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[r.w - 0.3, r.d - 0.3]} />
          </mesh>
          <Callout position={[r.x + r.w / 2 + OX, 0.05, r.z + r.d / 2 + OZ]} opacity={planLabelsAmount}>
            <div className="story-room">
              <span className="story-room__name">{r.name}</span>
              <span className="story-room__area">{roomArea(r).toFixed(2)} m²</span>
              <span className="story-room__dims">
                {r.w.toFixed(2)} × {r.d.toFixed(2)} m
              </span>
            </div>
          </Callout>
        </group>
      ))}
    </group>
  )
}

function Walls({ palette, progress }: { palette: Palette; progress: MotionValue<number> }) {
  const pieces = useMemo(() => wallPieces(), [])
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: palette.wall,
        roughness: 0.82,
        metalness: 0.05,
        emissive: new THREE.Color(palette.wall).multiplyScalar(0.25),
      }),
    [palette.wall],
  )

  useFrame(() => {
    const build = buildAmount(progress.get())
    pieces.forEach((p, i) => {
      const m = refs.current[i]
      if (!m) return
      const rise = pieceRise(build, p.order)
      const top = Math.min(p.y1, WALL_HEIGHT * rise)
      const h = top - p.y0
      m.visible = h > 0.002
      if (!m.visible) return
      m.scale.set(p.length, h, p.thickness)
      m.position.set(p.cx + OX, p.y0 + h / 2, p.cz + OZ)
    })
  })

  return (
    <group>
      {pieces.map((p, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          geometry={unitBox}
          material={material}
          rotation={[0, p.angle, 0]}
          visible={false}
        >
          <Edges color={palette.wallEdge} threshold={15} />
        </mesh>
      ))}
    </group>
  )
}

function Openings({ palette, progress }: { palette: Palette; progress: MotionValue<number> }) {
  const items = useMemo(
    () =>
      OPENINGS.map((o) => {
        const w = WALLS.find((x) => x.id === o.wall)!
        const len = wallLength(w)
        const ux = (w.bx - w.ax) / len
        const uz = (w.bz - w.az) / len
        const width = o.to - o.from
        if (o.kind === 'door') {
          // Hinged at the opening's start and swung 75° along the swing arc drawn on the plan.
          const swing = (75 * Math.PI) / 180
          const nx = -uz
          const nz = ux
          const dx = Math.cos(swing) * ux + Math.sin(swing) * nx
          const dz = Math.cos(swing) * uz + Math.sin(swing) * nz
          const hx = w.ax + ux * o.from
          const hz = w.az + uz * o.from
          return {
            o,
            x: hx + (dx * width) / 2 + OX,
            z: hz + (dz * width) / 2 + OZ,
            angle: Math.atan2(-dz, dx),
            width,
            height: o.head - o.sill,
            thickness: w.thickness,
          }
        }
        const mid = (o.from + o.to) / 2
        return {
          o,
          x: w.ax + ux * mid + OX,
          z: w.az + uz * mid + OZ,
          angle: Math.atan2(-(w.bz - w.az), w.bx - w.ax),
          width,
          height: o.head - o.sill,
          thickness: w.thickness,
        }
      }),
    [],
  )
  const doorMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: palette.redline, roughness: 0.5, transparent: true, opacity: 0 }),
    [palette.redline],
  )
  const glassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: palette.glass,
        roughness: 0.05,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    [palette.glass],
  )
  useFrame(() => {
    const a = range(buildAmount(progress.get()), 0.82, 1)
    doorMat.opacity = a * 0.92
    glassMat.opacity = a * 0.38
  })
  return (
    <group>
      {items.map(({ o, x, z, angle, width, height, thickness }, i) => (
        <mesh
          key={i}
          geometry={unitBox}
          material={o.kind === 'door' ? doorMat : glassMat}
          position={[x, o.sill + height / 2, z]}
          rotation={[0, angle, 0]}
          scale={[width * (o.kind === 'door' ? 0.94 : 0.96), height, o.kind === 'door' ? 0.04 : thickness * 0.35]}
        />
      ))}
    </group>
  )
}

function Foundation({ palette }: { palette: Palette }) {
  return (
    <group>
      {WALLS.map((w) => (
        <mesh
          key={w.id}
          geometry={unitBox}
          position={[(w.ax + w.bx) / 2 + OX, -0.4, (w.az + w.bz) / 2 + OZ]}
          rotation={[0, Math.atan2(-(w.bz - w.az), w.bx - w.ax), 0]}
          scale={[wallLength(w) + 0.6, 0.45, 0.6]}
        >
          <meshStandardMaterial color={palette.foundation} roughness={0.95} />
          <Edges color={palette.wallEdge} threshold={15} />
        </mesh>
      ))}
    </group>
  )
}

function Sheet({ palette }: { palette: Palette }) {
  return (
    <mesh geometry={unitBox} position={[0, -0.075, 0]} scale={[PLAN_W + 0.6, 0.15, PLAN_D + 0.6]}>
      {/* Unlit and not tone-mapped, so the sheet reads as flat drafting paper, not grey plastic. */}
      <meshBasicMaterial color={palette.sheet} toneMapped={false} />
      <Edges color={palette.gridSection} threshold={15} />
    </mesh>
  )
}

function Roof({ palette, amount }: { palette: Palette; amount: MutableRefObject<number> }) {
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: palette.roof, transparent: true, opacity: 0, roughness: 0.6 }),
    [palette.roof],
  )
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    mat.opacity = amount.current * 0.55
    if (ref.current) ref.current.visible = amount.current > 0.01
  })
  return (
    <mesh ref={ref} geometry={unitBox} material={mat} scale={[PLAN_W + 0.5, 0.15, PLAN_D + 0.5]} visible={false}>
      <Edges color={palette.wallEdge} threshold={15} />
    </mesh>
  )
}

/** How far each layer travels at full explode (metres). */
const LAYER_LIFT: Record<LayerId, number> = { foundation: -3.4, slab: -1.3, walls: 1.3, openings: 1.3, roof: 4.6 }
const ROOF_REST_Y = WALL_HEIGHT + 0.075

function Building({ palette, progress }: { palette: Palette; progress: MotionValue<number> }) {
  const foundation = useRef<THREE.Group>(null)
  const slab = useRef<THREE.Group>(null)
  const walls = useRef<THREE.Group>(null)
  const openings = useRef<THREE.Group>(null)
  const roof = useRef<THREE.Group>(null)
  const explode = useRef(0)

  useFrame(() => {
    const e = explodeAmount(progress.get())
    explode.current = e
    if (foundation.current) {
      foundation.current.position.y = LAYER_LIFT.foundation * e
      foundation.current.visible = e > 0.01
    }
    if (slab.current) slab.current.position.y = LAYER_LIFT.slab * e
    if (walls.current) walls.current.position.y = LAYER_LIFT.walls * e
    if (openings.current) {
      openings.current.position.y = LAYER_LIFT.openings * e
      const s = 1 + 0.42 * e
      openings.current.scale.set(s, 1, s)
    }
    if (roof.current) roof.current.position.y = ROOF_REST_Y + LAYER_LIFT.roof * e
  })

  return (
    <group>
      <group ref={foundation} visible={false}>
        <Foundation palette={palette} />
      </group>
      <group ref={slab}>
        <Sheet palette={palette} />
        <Rooms palette={palette} progress={progress} />
      </group>
      <group ref={walls}>
        <Walls palette={palette} progress={progress} />
      </group>
      <group ref={openings}>
        <Openings palette={palette} progress={progress} />
      </group>
      <group ref={roof}>
        <Roof palette={palette} amount={explode} />
      </group>
    </group>
  )
}

function LayerCallouts({ progress }: { progress: MotionValue<number> }) {
  const q = useMemo(() => quantities(), [])
  const lines = useMemo(() => boq(q), [q])
  const detail: Record<LayerId, string> = {
    foundation: `${q.excavation.toFixed(1)} m³ excavation`,
    slab: `${q.netFloorArea.toFixed(1)} m² flooring`,
    walls: `${q.masonryVolume.toFixed(1)} m³ masonry`,
    openings: `${q.doorCount} doors · ${q.windowArea.toFixed(1)} m² glazing`,
    roof: `${q.roofSlab.toFixed(1)} m³ RCC`,
  }
  const restY: Record<LayerId, number> = { foundation: -0.4, slab: 0, walls: 1.5, openings: 2.4, roof: ROOF_REST_Y }
  // Exploded, the callouts settle into an evenly spaced stack so none overlap.
  const stackY: Record<LayerId, number> = { foundation: -4.2, slab: -1.4, walls: 1.4, openings: 4.2, roof: 7.6 }
  const groupRefs = useRef<Partial<Record<LayerId, THREE.Group | null>>>({})

  useFrame(() => {
    const e = explodeAmount(progress.get())
    for (const layer of LAYERS) {
      const g = groupRefs.current[layer.id]
      if (g) g.position.y = restY[layer.id] + (stackY[layer.id] - restY[layer.id]) * e
    }
  })

  return (
    <group position={[PLAN_W / 2 + 0.9, 0, -1]}>
      {LAYERS.map((layer, i) => (
        <group
          key={layer.id}
          ref={(el) => {
            groupRefs.current[layer.id] = el
          }}
        >
          <Callout position={[0, 0, 0]} align="left" opacity={layerLabelsAmount}>
            <div className="story-layer">
              <span className="story-layer__index">0{i + 1}</span>
              <span className="story-layer__name">{layer.label}</span>
              <span className="story-layer__detail">{detail[layer.id]}</span>
              <span className="story-layer__amount">{formatInr(layerTotal(layer.id, lines))}</span>
            </div>
          </Callout>
        </group>
      ))}
    </group>
  )
}

function DimensionLabels({ drawStart }: { drawStart: number | null }) {
  const opacity = (p: number) =>
    (drawStart === null ? 0 : range(performance.now() - drawStart, 1800, 2600)) * dimsAmount(p)
  const labels: { pos: [number, number, number]; text: string }[] = [
    { pos: [OX + 4, 0.05, OZ - 1.75], text: '8 000' },
    { pos: [OX + 11, 0.05, OZ - 1.75], text: '6 000' },
    { pos: [OX - 1.9, 0.05, OZ + 3], text: '6 000' },
    { pos: [OX - 1.9, 0.05, OZ + 8], text: '4 000' },
  ]
  return (
    <>
      {labels.map((l) => (
        <Callout key={`${l.pos[0]}-${l.pos[2]}`} position={l.pos} opacity={opacity}>
          <span className="story-dim">{l.text}</span>
        </Callout>
      ))}
    </>
  )
}

function Atmosphere({
  palette,
  progress,
  reducedMotion,
}: {
  palette: Palette
  progress: MotionValue<number>
  reducedMotion: boolean
}) {
  const shadowGroup = useRef<THREE.Group>(null)
  useFrame(() => {
    if (shadowGroup.current) shadowGroup.current.visible = explodeAmount(progress.get()) < 0.6
  })
  return (
    <>
      <color attach="background" args={[palette.bg]} />
      <fog attach="fog" args={[palette.bg, 34, 90]} />
      <hemisphereLight args={[palette.wall, palette.bg, 0.9]} />
      <directionalLight position={[14, 22, 9]} intensity={1.35} />
      <directionalLight position={[-12, 10, -14]} intensity={0.35} color={palette.ink} />
      <Grid
        position={[0, -0.16, 0]}
        infiniteGrid
        cellSize={0.5}
        sectionSize={5}
        cellColor={palette.grid}
        sectionColor={palette.gridSection}
        cellThickness={0.6}
        sectionThickness={1.1}
        fadeDistance={75}
        fadeStrength={1.4}
      />
      <group ref={shadowGroup}>
        <ContactShadows
          position={[0, -0.155, 0]}
          scale={[PLAN_W + 8, PLAN_D + 8]}
          opacity={0.45}
          blur={2.4}
          far={6}
          resolution={512}
          color={palette.shadow}
        />
      </group>
      {!reducedMotion && (
        <Sparkles count={70} scale={[36, 12, 28]} position={[0, 5, 0]} size={2.4} speed={0.25} opacity={0.55} color={palette.dust} />
      )}
    </>
  )
}

function CameraRig({ progress, parallax }: { progress: MotionValue<number>; parallax: boolean }) {
  const { camera, pointer } = useThree()
  const pos = useRef(new THREE.Vector3())
  const look = useRef(new THREE.Vector3())
  const tmp = useRef(new THREE.Vector3())

  useEffect(() => {
    const c = cameraAt(progress.get())
    camera.position.set(...c.pos)
    look.current.set(...c.target)
    camera.lookAt(look.current)
  }, [camera, progress])

  useFrame((_, dt) => {
    const c = cameraAt(progress.get())
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5)
    const px = parallax ? pointer.x * 0.5 : 0
    const py = parallax ? pointer.y * 0.3 : 0
    pos.current.set(c.pos[0] + px, c.pos[1] + py, c.pos[2])
    camera.position.lerp(pos.current, k)
    tmp.current.set(...c.target)
    look.current.lerp(tmp.current, k)
    camera.lookAt(look.current)
    const cam = camera as THREE.PerspectiveCamera
    if (Math.abs(cam.fov - c.fov) > 0.01) {
      cam.fov += (c.fov - cam.fov) * k
      cam.updateProjectionMatrix()
    }
  })
  return null
}

export default function StoryScene({
  progress,
  isDark,
  drawStart,
  reducedMotion,
}: {
  progress: MotionValue<number>
  isDark: boolean
  drawStart: number | null
  reducedMotion: boolean
}) {
  const palette = paletteFor(isDark)
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [0, 27, 0.01] as [number, number, number], fov: 34, near: 0.1, far: 220 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      fallback={<div className="story-fallback" />}
    >
      <CameraRig progress={progress} parallax={!reducedMotion} />
      <CalloutDriver progress={progress} />
      <Atmosphere palette={palette} progress={progress} reducedMotion={reducedMotion} />
      <Ink palette={palette} drawStart={drawStart} progress={progress} />
      <DimensionLabels drawStart={drawStart} />
      <Building palette={palette} progress={progress} />
      <LayerCallouts progress={progress} />
    </Canvas>
  )
}
