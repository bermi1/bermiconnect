// The hero's 3D scene. Loaded lazily (its own chunk) after first paint, only on capable devices.
import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, RoundedBox } from '@react-three/drei';
import type { Group } from 'three';

const NAVY = '#201F5B';
const AMBER = '#F5A524';
const INK = '#0E0D2A';

/** One SMS bubble: a soft slab with two "text" lines. */
function Bubble({ color, line, w = 1.05 }: { color: string; line: string; w?: number }) {
  return (
    <group>
      <RoundedBox args={[w, 0.46, 0.09]} radius={0.045} smoothness={4}>
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.05} />
      </RoundedBox>
      <mesh position={[-w * 0.08, 0.08, 0.05]}><boxGeometry args={[w * 0.66, 0.06, 0.01]} /><meshBasicMaterial color={line} /></mesh>
      <mesh position={[-w * 0.18, -0.08, 0.05]}><boxGeometry args={[w * 0.46, 0.06, 0.01]} /><meshBasicMaterial color={line} /></mesh>
    </group>
  );
}

function Phone() {
  return (
    <group>
      <RoundedBox args={[1.55, 3.1, 0.2]} radius={0.2} smoothness={6}>
        <meshStandardMaterial color={INK} roughness={0.25} metalness={0.4} />
      </RoundedBox>
      <RoundedBox args={[1.38, 2.88, 0.02]} radius={0.14} smoothness={4} position={[0, 0, 0.105]}>
        <meshStandardMaterial color="#EEF2EF" roughness={0.9} />
      </RoundedBox>
      {/* header: sender name pill */}
      <mesh position={[0, 1.18, 0.125]}><circleGeometry args={[0.13, 32]} /><meshBasicMaterial color={NAVY} /></mesh>
      <mesh position={[0, 0.96, 0.125]}><boxGeometry args={[0.5, 0.06, 0.005]} /><meshBasicMaterial color="#84839B" /></mesh>
      {/* on-screen messages */}
      <group position={[-0.12, 0.35, 0.13]} scale={0.95}><Bubble color="#ffffff" line="#B2B1C4" /></group>
      <group position={[0.1, -0.25, 0.13]} scale={0.95}><Bubble color={NAVY} line="#7a79b8" /></group>
      <group position={[-0.12, -0.85, 0.13]} scale={0.95}><Bubble color="#ffffff" line="#B2B1C4" w={0.9} /></group>
    </group>
  );
}

/** Bubbles flying out of the phone on slow ellipses, like a campaign going out. */
function Orbiters() {
  const ref = useRef<Group>(null);
  const items = useMemo(() => [
    { c: AMBER, l: '#a86a07', r: 2.35, s: 0.22, o: 0, y: 0.9 },
    { c: '#ffffff', l: '#B2B1C4', r: 2.6, s: 0.18, o: 2.1, y: -0.4 },
    { c: NAVY, l: '#7a79b8', r: 2.2, s: 0.2, o: 4.2, y: 0.2 },
    { c: '#ffffff', l: '#B2B1C4', r: 2.8, s: 0.16, o: 1.1, y: -1.2 },
    { c: AMBER, l: '#a86a07', r: 2.5, s: 0.19, o: 3.3, y: 1.5 },
  ], []);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    ref.current?.children.forEach((ch, i) => {
      const it = items[i];
      const a = it.o + t * it.s;
      ch.position.set(Math.cos(a) * it.r, it.y + Math.sin(t * 0.6 + i) * 0.15, Math.sin(a) * it.r * 0.55 - 0.3);
      ch.rotation.y = Math.sin(a) * 0.4;
    });
  });
  return (
    <group ref={ref}>
      {items.map((it, i) => <group key={i} scale={0.8}><Bubble color={it.c} line={it.l} /></group>)}
    </group>
  );
}

/** Follows the pointer with a soft lag (springy feel). */
function Rig({ children }: { children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(({ pointer }, dt) => {
    const g = ref.current;
    if (!g) return;
    const k = 1 - Math.pow(0.002, dt);
    g.rotation.y += (pointer.x * 0.35 - 0.25 - g.rotation.y) * k;
    g.rotation.x += (-pointer.y * 0.2 + 0.05 - g.rotation.x) * k;
  });
  return <group ref={ref}>{children}</group>;
}

export default function Hero3D({ active = true, onReady }: { active?: boolean; onReady?: () => void }) {
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      dpr={[1, 1.75]}
      camera={{ position: [0, 0, 7.2], fov: 38 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      onCreated={() => onReady?.()}
      aria-hidden
    >
      <ambientLight intensity={0.75} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <directionalLight position={[-4, -2, 2]} intensity={0.5} color={AMBER} />
      <Rig>
        <Float speed={1.4} rotationIntensity={0.25} floatIntensity={0.5}>
          <Phone />
        </Float>
        <Orbiters />
      </Rig>
    </Canvas>
  );
}
