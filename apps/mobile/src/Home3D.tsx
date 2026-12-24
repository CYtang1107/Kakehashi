import { useAccessibilityPreferences } from './design-system/preferences';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, View, type GestureResponderEvent } from 'react-native';
import { Canvas, invalidate, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { BLOCK, PIECES, byWall, freeSlots, hasLeft, keptIn, pick, roomTakes, settle, slotPlace, type Item, type ItemSize, type KeptAt, type Piece, type Room, type SafetyFix, type Turn } from '@kakehashi/shared';
import { AppText as Text } from './design-system/AppText';
import { IconButton } from './design-system/Controls';
import { drawPiece } from './furniture';
import { badge, bodyMaterial, floorTexture, itemMaterial, loadPicture, roundedSlab } from './houseArt';
import { useI18n } from './i18n';
import { giveBody, loadOutline, type Outline } from './itemShape';
import { pictureFor, type Picture } from './pictures';
import { colors, decisionColor, fonts } from './theme';

// A cartoon model of the home, built from the floor-plan numbers (40 grid units = 1 block, about a metre). Drag to turn it,
// pinch, scroll or use the buttons to zoom, tap a room's name to look inside, tap an item to choose it.
// Items are kept where she keeps them: on a shelf, in a drawer, in the wardrobe, or on the floor. Each is a solid
// shape made from its own picture. One that has left the house stays as a pale one. Tap a piece of furniture to see
// what is kept there.
// Memory mode re-lights the house at dusk so items with stories glow like lanterns.
// Colour by rings each item by her choice or its story; evening light shows the house with only its night lights.
const S = 1 / BLOCK;
const toX = (x: number) => x * S - 4;
const toZ = (y: number) => y * S - 3;
const toGrid = (v: number, middle: number) => (v + middle) * BLOCK;
const WALL_H = 0.44, WALL_T = 0.1, FLOOR = 0.045;
// Close to life size next to the furniture; small things are drawn a little larger, or nobody would find them.
const TALL: Record<ItemSize, number> = { small: 0.3, medium: 0.48, large: 0.8 };
const CLOSE: Record<ItemSize, number> = { small: 2.9, medium: 2.4, large: 2 }; // how near to look at one
const ZOOM_MAX = 4;

export const memoryColors = {
  sky: '#1F1B17',
  ground: '#2E2822',
  floor: '#463C32',
  wall: '#6B5E50',
  lantern: '#F2C46D',
  glow: '#F2A93B',
  quiet: '#5C544C',
} as const;

export type ColorBy = 'none' | 'decision' | 'stories' | 'fixes';
export type Evening = 'off' | 'today' | 'plan';
export const hasStory = (i: Item) => Boolean(i.story || i.storyJa || i.audioUrl);

// Evening light: which night lights are on (tonight = installed; with her plan = also the ones she agreed to),
// and which fall risks (handrail, step, slippery floor) are still unfixed.
const HAZARDS = new Set(['handrail', 'step', 'nonslip']);
export function eveningState(fixes: SafetyFix[], evening: Evening) {
  const on = (f: SafetyFix) => f.status === 'done' || (evening === 'plan' && f.status === 'agreed');
  const lights = fixes.filter((f) => f.kind === 'light' && on(f));
  const risks = fixes.filter((f) => HAZARDS.has(f.kind) && f.status !== 'not-now' && !on(f));
  const litRooms = new Set(lights.map((f) => f.roomId));
  const darkRooms = [...new Set(risks.map((f) => f.roomId))].filter((r) => !litRooms.has(r));
  return { lights, risks, litRooms: [...litRooms], darkRooms };
}

const FIX_COLOR: Record<SafetyFix['status'], string> = { suggested: colors.kaki, agreed: colors.ai, done: colors.moss, 'not-now': colors.inkSoft };
type Mood = 'day' | 'memory' | 'night';

// ---------- The building ----------
const Box = ({ at, size, color, map }: { at: [number, number, number]; size: [number, number, number]; color: string; map?: THREE.Texture }) => (
  <mesh position={at} castShadow receiveShadow><boxGeometry args={size} /><meshLambertMaterial color={color} map={map ?? null} /></mesh>
);
function Wall({ x0, z0, x1, z1, tint }: { x0: number; z0: number; x1: number; z1: number; tint: (c: string) => string }) {
  const w = Math.abs(x1 - x0) + WALL_T, d = Math.abs(z1 - z0) + WALL_T, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  return <>
    <Box at={[x, WALL_H / 2, z]} size={[w, WALL_H, d]} color={tint('#F6EDDC')} />
    <Box at={[x, WALL_H + 0.03, z]} size={[w + 0.03, 0.07, d + 0.03]} color={tint('#AD7C52')} />
  </>;
}
const BUSHES = [[-4.25, 2.9, 0.34], [-4.32, 2.35, 0.24], [4.25, -3, 0.36], [4.3, 2.95, 0.28], [3.75, 3.2, 0.2], [-3.2, -3.25, 0.22]];

function RoomFloor({ room, tint, onPress }: { room: Room; tint: (c: string) => string; onPress?: (x: number, y: number) => void }) {
  const w = room.w * S, d = room.h * S, cx = toX(room.x + room.w / 2), cz = toZ(room.y + room.h / 2);
  const map = useMemo(() => floorTexture(room.id, w, d), [room.id, w, d]);
  return (
    <group position={[cx, 0, cz]}>
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} onClick={onPress ? (e) => {
        if (e.delta > 8 || !e.uv) return;
        e.stopPropagation();
        onPress(room.x + e.uv.x * room.w, room.y + (1 - e.uv.y) * room.h);
      } : undefined}>
        <planeGeometry args={[w, d]} /><meshLambertMaterial map={map} color={tint('#FFFFFF')} />
      </mesh>
      {room.id === 'stairs' ? [0, 1, 2, 3, 4].map((i) => (
        <Box key={i} at={[w * (-0.4 + i * 0.2), 0.04 + (i + 1) * 0.035, 0]} size={[w * 0.2 - 0.015, (i + 1) * 0.07, d - WALL_T]} color={tint(i % 2 ? '#D3A673' : '#DFB585')} />
      )) : null}
    </group>
  );
}

// While you look inside a room, tall furniture standing in front of it (a wardrobe in the next room) steps out of the
// way, whichever way the house is turned.
const inFront = (p: Piece, room: Room, eye: THREE.Vector3) => {
  const { w, h } = PIECES[p.kind], x = toX(p.x), z = toZ(p.y), back = new THREE.Vector2(x - eye.x, z - eye.z).setLength(h);
  return h > 0.6 && p.roomId !== room.id && [-0.4, 0, 0.4].some((u) => [0.4, 0.75, 1].some((k) => {
    const side = (p.turn ?? 0) % 2 === 1, gx = toGrid(x + (side ? 0 : u * w) + back.x * k, 4), gy = toGrid(z + (side ? u * w : 0) + back.y * k, 3);
    return gx > room.x + 6 && gx < room.x + room.w - 6 && gy > room.y + 6 && gy < room.y + room.h - 6;
  }));
};
interface Aside { piece: Piece; room: Room }
function useAside(ref: React.RefObject<THREE.Group | null>, aside?: Aside) {
  useFrame(({ camera }) => { if (ref.current) ref.current.visible = !aside || !inFront(aside.piece, aside.room, camera.position); });
}

// Furniture that is moved, and everything kept in it, slides across to its new place with a small lift on the way.
const SLIDE_S = 0.42;
function useGlide(ref: React.RefObject<THREE.Group | null>, x: number, y: number, z: number, yaw: number, slide: boolean) {
  const from = useRef<{ x: number; y: number; z: number; yaw: number; at: number | null } | null>(null);
  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    from.current = slide && g.userData.placed ? { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y, at: null } : null;
    g.userData.placed = true;
    if (!from.current) { g.position.set(x, y, z); g.rotation.y = yaw; }
    invalidate();
  }, [x, y, z, yaw]);
  useFrame(({ clock }) => {
    const g = ref.current, f = from.current;
    if (!g || !f) return;
    f.at ??= clock.elapsedTime;
    const t = Math.min(1, (clock.elapsedTime - f.at) / SLIDE_S), k = t * t * (3 - 2 * t);
    const spin = Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)); // the short way round
    g.position.set(f.x + (x - f.x) * k, f.y + (y - f.y) * k + Math.sin(k * Math.PI) * 0.16, f.z + (z - f.z) * k);
    g.rotation.y = f.yaw + spin * k;
    if (t === 1) { g.rotation.y = yaw; from.current = null; } else invalidate();
  });
}

// ---------- Items ----------
const bounce = (t: number) => { // falls, then settles with two small bounces
  if (t < 0.45) return 1 - (t / 0.45) ** 2;
  if (t < 0.75) return 0.16 * (1 - ((t - 0.6) / 0.15) ** 2);
  return t < 0.95 ? 0.04 * (1 - ((t - 0.85) / 0.1) ** 2) : 0;
};
const DROP_S = 1.15;
const noHit = () => undefined;
const MOST_DEEP = { on: 0.18, in: 0.1, drawer: 0.08, floor: 0.16 }; // how thick an item can be where it is kept

// Marks the chosen piece or item. It shows through furniture, so what you chose is never lost behind it.
const Pointer = ({ y, color, size = 1 }: { y: number; color: string; size?: number }) => (
  <group position={[0, y, 0]} rotation={[Math.PI, 0, 0]} scale={size}>
    <mesh renderOrder={8} raycast={noHit}><coneGeometry args={[0.13, 0.22, 20]} /><meshBasicMaterial color="#FFFFFF" transparent depthTest={false} depthWrite={false} /></mesh>
    <mesh renderOrder={9} raycast={noHit}><coneGeometry args={[0.095, 0.16, 20]} /><meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} /></mesh>
  </group>
);

// An item, made from the outline of its own picture (see itemShape.ts). It is a flat picture on a badge while the
// house is coloured by choices or stories, and when its picture cannot be read.
function ItemSprite({ picture, size = 'medium', x, y, h = 0, how, turn = 0, gone, selected, glow, tint, line = '#5B3E2B', ring, mark, drop, still, slide = false, aside, onSelect }: {
  picture: Picture; size?: ItemSize; x: number; y: number; h?: number; how?: 'on' | 'in' | 'drawer'; turn?: Turn; gone?: boolean; selected?: boolean; glow?: boolean; tint: string; line?: string; ring?: string | null; mark?: string | null; drop?: boolean; still?: boolean; slide?: boolean; aside?: Aside; onSelect?: () => void;
}) {
  const [map, setMap] = useState<THREE.Texture | null>(null), [outline, setOutline] = useState<Outline | null>(null);
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null), pulse = useRef<THREE.Mesh>(null), born = useRef<number | null>(null);
  useEffect(() => {
    let live = true;
    loadPicture(picture.uri).then((tex) => { if (live) setMap(tex); }).catch(() => undefined);
    loadOutline(picture.uri).then((o) => { if (live) setOutline(o); }).catch(() => { if (live) setOutline(null); }); // then it stays a flat picture
    return () => { live = false; };
  }, [picture.uri]);
  useEffect(() => { invalidate(); }, [map, outline]); // draw again once the picture is in place
  useAside(root, aside);
  useGlide(root, toX(x), FLOOR + h, toZ(y), (turn * Math.PI) / 2, slide && !still);
  const material = useMemo(() => itemMaterial({ gone, kept: Boolean(how) }), [gone, Boolean(how), map]);
  useEffect(() => () => material.dispose(), [material]);
  material.map = map;
  material.color.set(gone ? '#FFF6E8' : tint);
  const skin = useMemo(() => (map ? bodyMaterial(gone) : null), [gone, map]);
  useEffect(() => () => skin?.dispose(), [skin]);
  if (skin) {
    skin.map = map;
    skin.color.set(tint);
    skin.emissiveMap = glow ? map : null; // in memory mode an item with a story shines by itself
    skin.emissive.set(glow ? '#C9A05E' : '#000000');
  }
  material.depthTest = !ring; // on its badge an item shows through the furniture, so none is missed

  useFrame(({ clock }) => {
    const g = body.current;
    if (!g) return;
    const now = clock.elapsedTime;
    if (drop && map && born.current === null) born.current = now + 0.35; // a beat to see the empty spot first
    const t = drop && !still ? (born.current === null ? 0 : (now - born.current) / DROP_S) : 1;
    const high = t < 1 ? bounce(Math.max(0, t)) : 0;
    const lift = still ? 0 : selected ? Math.abs(Math.sin(now * 2.6)) * 0.03 : glow ? Math.sin(now * 1.4 + x) * 0.015 : 0;
    g.position.y = high * 2.4 + lift;
    const squash = t > 0.42 && t < 0.56 ? 1 - 0.16 * Math.sin(((t - 0.42) / 0.14) * Math.PI) : 1;
    g.scale.set(1 + (1 - squash) * 0.7, squash, 1);
    g.visible = !drop || still || born.current !== null;
    if (pulse.current) {
      const p = drop && !still ? ((now - (born.current ?? now) - DROP_S * 0.45) / 0.9) : 0;
      const on = p > 0 && p < 3;
      pulse.current.visible = on || Boolean(drop && still);
      pulse.current.scale.setScalar(on ? 0.6 + (p % 1) * 1.3 : 1);
      (pulse.current.material as THREE.MeshBasicMaterial).opacity = on ? 0.85 * (1 - (p % 1)) : 0.85;
    }
    if (!still && (lift || selected || glow || (drop && t < 4))) invalidate();
  });
  const big = TALL[size], wide = picture.w >= picture.h, w = wide ? big : (big * picture.w) / picture.h, tall = wide ? (big * picture.h) / picture.w : big;
  const solid = useMemo(() => (outline ? giveBody(outline, w, tall, MOST_DEEP[how ?? 'floor'], picture.w) : null), [outline, w, tall, how, picture.w]);
  useEffect(() => () => { solid?.body.dispose(); solid?.line.dispose(); }, [solid]);
  const lying = how === 'drawer'; // in a drawer it leans back and looks out over the edge
  const standing = Boolean(solid) && (lying || !outline?.angled); // a photo from a corner only looks right from where it was taken: it keeps facing you
  const round = Math.hypot(w, tall) * 1.16, touch = Math.max(round, 0.42);
  // The place to tap is larger than the item, so neighbours overlap: the item right under the finger comes first.
  const tap = onSelect ? (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8 || !root.current?.visible) return;
    e.stopPropagation();
    const under = e.intersections.map((hit) => hit.eventObject.userData as { choose?: () => void; root?: typeof root }).find((d) => d.choose && d.root?.current?.visible);
    (under?.choose ?? onSelect)();
  } : undefined;
  return (
    <group ref={root}>
      {how === 'drawer' ? null : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[w * 0.95, Math.min(w, tall) * 0.5, 1]} position={[0, 0.006, 0]}>
          <circleGeometry args={[0.5, 32]} /><meshBasicMaterial color="#4A3324" transparent opacity={gone ? 0.1 : 0.26} depthWrite={false} />
        </mesh>
      )}
      {drop ? (
        <mesh ref={pulse} visible={false} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} renderOrder={5}>
          <ringGeometry args={[0.32, 0.37, 40]} /><meshBasicMaterial color="#E2A63B" transparent depthWrite={false} depthTest={false} />
        </mesh>
      ) : null}
      <group ref={body}>
        {ring && map ? (
          <sprite scale={[round, round, 1]} center={[0.5, 0.5 - tall / 2 / round] as unknown as THREE.Vector2} renderOrder={3}>
            <spriteMaterial map={badge(ring)} transparent depthTest={false} depthWrite={false} />
          </sprite>
        ) : null}
        {solid && !standing && !gone ? <mesh geometry={solid.body} rotation={[0, -START_YAW - (turn * Math.PI) / 2, 0]} castShadow raycast={noHit}><meshBasicMaterial colorWrite={false} depthWrite={false} /></mesh> : null}
        {skin && solid && standing && !ring ? (
          <group position={lying ? [0, Math.min(0.12, Math.max(0.04, 0.27 - tall * 0.85)), 0.05] : [0, 0, how === 'on' ? -solid.depth * 0.5 : 0]} rotation={lying ? [-0.55, 0, 0] : [0, 0, 0]}>
            <mesh geometry={solid.body} material={skin} castShadow={!gone} receiveShadow renderOrder={gone ? 2 : 0} name={tap ? 'item' : undefined} userData={{ choose: onSelect, root }} onClick={tap} />
            <mesh geometry={solid.line} renderOrder={gone ? 3 : 0}><meshBasicMaterial color={gone ? '#8F6F57' : line} side={THREE.BackSide} transparent={Boolean(gone)} opacity={gone ? 0.75 : 1} depthWrite={!gone} /></mesh>
          </group>
        ) : map ? <sprite material={material} center={[0.5, 0.02] as unknown as THREE.Vector2} scale={[w, tall, 1]} renderOrder={ring ? 4 : 2} /> : null}
        {tap ? ( // small things need a larger place to tap
          <sprite name="item" scale={[touch, touch, 1]} center={[0.5, 0.5 - tall / 2 / touch] as unknown as THREE.Vector2} onClick={tap}>
            <spriteMaterial transparent opacity={0} depthWrite={false} depthTest={false} />
          </sprite>
        ) : null}
        {mark ? <Pointer y={(lying ? 0.34 : tall) + 0.2} color={mark} size={0.8} /> : null}
        {glow && selected ? <pointLight color={memoryColors.glow} intensity={2.6} distance={2.6} position={[0, 0.6, 0.3]} /> : null}
      </group>
    </group>
  );
}

// ---------- Furniture ----------
// While an item is being placed, each place that is free and big enough shows a plus.
interface Grab { down: (e: ThreeEvent<PointerEvent>) => void; move: (e: ThreeEvent<PointerEvent>) => void; up: (e: ThreeEvent<PointerEvent>) => void }
function Furniture({ piece, open, tint, line, aside, onPress, pads, onPad, slide = false, chosen, grab }: { piece: Piece; open: boolean[]; tint: string; line: string; aside?: Aside; onPress?: (at: THREE.Vector3) => void; pads?: number[]; onPad?: (slot: number) => void; slide?: boolean; chosen?: boolean; grab?: Grab }) {
  const drawn = useMemo(() => drawPiece(piece.kind, open), [piece.kind, open.join()]);
  const { slots, w, d, h } = PIECES[piece.kind], root = useRef<THREE.Group>(null);
  useAside(root, aside);
  useGlide(root, toX(piece.x), FLOOR, toZ(piece.y), ((piece.turn ?? 0) * Math.PI) / 2, slide);
  return (
    <group ref={root}>
      <mesh geometry={drawn.body} castShadow receiveShadow onClick={onPress ? (e) => {
        if (e.delta > 8 || !root.current?.visible || e.intersections.some((hit) => hit.eventObject.name === 'item')) return; // the item on it was meant
        e.stopPropagation();
        onPress(e.point);
      } : undefined}><meshLambertMaterial vertexColors color={tint} /></mesh>
      <mesh geometry={drawn.line}><meshBasicMaterial color={line} side={THREE.BackSide} /></mesh>
      {chosen ? <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}><planeGeometry args={[w + 0.2, d + 0.2]} /><meshBasicMaterial color="#F2A93B" transparent opacity={0.6} depthWrite={false} /></mesh> : null}
      {chosen ? <Pointer y={h + 0.26} color="#E08A1E" /> : null}
      {grab ? ( // its whole outline can be taken hold of, not only the thin legs of a table
        <mesh name="grab" visible={false} position={[0, h / 2, 0]} onPointerDown={grab.down} onPointerMove={grab.move} onPointerUp={grab.up} onPointerCancel={grab.up} onClick={(e) => { if (e.delta <= 8) e.stopPropagation(); }}><boxGeometry args={[w + 0.08, h + 0.05, d + 0.08]} /><meshBasicMaterial /></mesh>
      ) : null}
      {pads?.map((n) => {
        const s = slots[n], shut = s.how === 'drawer' && !open[n];
        return (
          <group key={n} position={[s.u, s.h + (shut ? 0.08 : 0.13), shut ? PIECES[piece.kind].d / 2 + 0.05 : s.v]}>
            <sprite scale={[0.22, 0.22, 1]} renderOrder={6}><spriteMaterial map={badge('#245846', true)} transparent depthTest={false} depthWrite={false} /></sprite>
            <sprite name="item" scale={[0.4, 0.4, 1]} onClick={(e) => { if (e.delta <= 8) { e.stopPropagation(); onPad?.(n); } }}><spriteMaterial transparent opacity={0} depthTest={false} depthWrite={false} /></sprite>
          </group>
        );
      })}
    </group>
  );
}

// A safer-home fix: a small spinning diamond over the floor, coloured by her decision.
// In the evening, unfixed fall risks turn red and pulse.
function FixMarker({ fix, risk, still }: { fix: SafetyFix; risk: boolean; still: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current || still) return;
    const t = clock.elapsedTime;
    ref.current.rotation.y = t * 1.5;
    ref.current.position.y = 0.42 + Math.sin(t * 2 + fix.x) * 0.04;
    if (risk) ref.current.scale.setScalar(1 + Math.sin(t * 5) * 0.15);
    invalidate();
  });
  return (
    <group position={[toX(fix.x), 0, toZ(fix.y)]}>
      <mesh ref={ref} position={[0, 0.42, 0]} renderOrder={7}>
        <octahedronGeometry args={[0.14, 0]} />
        <meshBasicMaterial color={risk ? '#E0453A' : FIX_COLOR[fix.status]} transparent depthTest={false} />
      </mesh>
    </group>
  );
}

// A night light: a warm pool of light on the floor (drawn, so it shows on every device) plus a real point light.
const NightLight = ({ fix }: { fix: SafetyFix }) => (
  <group position={[toX(fix.x), 0, toZ(fix.y)]}>
    <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.85, 32]} /><meshBasicMaterial color="#FFC861" transparent opacity={0.42} depthWrite={false} /></mesh>
    <mesh position={[0, 0.16, 0]}><sphereGeometry args={[0.08, 16, 12]} /><meshBasicMaterial color="#FFE7A8" /></mesh>
    <pointLight color="#FFB54D" intensity={2.4} distance={2.6} position={[0, 0.5, 0]} />
  </group>
);

// ---------- Looking around ----------
interface Look { yaw: number; zoom: number; x: number; z: number }
export const START_YAW = -0.62;
const WHOLE: Look = { yaw: START_YAW, zoom: 1, x: 0, z: 0 };
interface Tag { id: string; text: string; count?: number; x: number; z: number; h: number; w: number; d: number; kind: 'room' | 'item'; pos: Animated.ValueXY; onPress?: () => void }

// Moves the camera to where it should look, and keeps the name tags over their rooms and items.
function Eye({ goal, now, tags, still }: { goal: React.MutableRefObject<Look>; now: React.MutableRefObject<Look>; tags: Tag[]; still: boolean }) {
  const { camera, size } = useThree();
  useEffect(() => { invalidate(); }, [tags, size.width, size.height]);
  useFrame((_, dt) => {
    const a = now.current, b = goal.current, k = still ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 7);
    let moving = false;
    for (const key of ['yaw', 'zoom', 'x', 'z'] as const) {
      const gap = b[key] - a[key];
      if (Math.abs(gap) < 0.0008) a[key] = b[key]; else { a[key] += gap * k; moving = true; }
    }
    const cam = camera as THREE.PerspectiveCamera, up = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), side = up * (size.width / size.height);
    // Far enough back that the whole house fits, however it is turned and whatever the screen's shape.
    const back = Math.max(5.05 / side, 4.02 / up) / a.zoom, c = Math.cos(a.yaw), s = Math.sin(a.yaw);
    const tx = a.x * c + a.z * s, tz = -a.x * s + a.z * c + 0.24 * Math.max(0, (1.3 - a.zoom) / 0.3); // a little lower for the whole house, which has its tall shelf at the back
    // The house stays put and the camera walks round it: the same view as turning the house.
    const dir = new THREE.Vector3(0, 0.717, 0.697);
    cam.position.set(tx, 0, tz).addScaledVector(dir, back);
    const spin = new THREE.Matrix4().makeRotationY(-a.yaw);
    cam.position.applyMatrix4(spin);
    cam.up.set(0, 1, 0);
    cam.lookAt(new THREE.Vector3(tx, 0, tz).applyMatrix4(spin));
    cam.updateMatrixWorld();
    const placed: { x: number; y: number; w: number }[] = [];
    for (const tag of tags) {
      // A room's name sits on its near side, so items inside stay clear of it.
      const nx = tag.kind === 'room' ? Math.sin(-a.yaw) : 0, nz = tag.kind === 'room' ? Math.cos(a.yaw) : 0;
      const p = new THREE.Vector3(tag.x + nx * tag.w * 0.3, 0.05 + tag.h, tag.z + nz * tag.d * 0.32).project(cam);
      const at = { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height + (tag.kind === 'item' ? 16 : 0) };
      const out = at.x < -20 || at.x > size.width + 20 || at.y < -10 || at.y > size.height + 10;
      // Names never sit on top of each other: a later one moves down until it is clear.
      const w = [...tag.text].reduce((n, ch) => n + (ch > '\u2e80' ? 14 : 8), tag.count ? 48 : 24);
      for (let i = 0; i < placed.length && !out; i++) {
        const q = placed[i];
        if (Math.abs(q.x - at.x) < (q.w + w) / 2 && Math.abs(q.y - at.y) < 25) { at.y = q.y + 26; i = -1; }
      }
      if (!out) placed.push({ ...at, w });
      tag.pos.setValue(out ? { x: -9999, y: -9999 } : at);
    }
    if (moving) invalidate();
  });
  return null;
}

// Arranging the furniture: any piece can be chosen, and the chosen one dragged or put down with a tap on the floor.
export interface Arranging { onPut: (to: { roomId: string; x: number; y: number; turn: Turn }) => Promise<void>; onNo: (why: 'room' | 'full') => void; onYaw?: (yaw: number) => void }
export interface Placing { picture: Picture; size: ItemSize; roomId: string; x: number; y: number; kept?: KeptAt }
export function Home3D({ rooms, furniture: pieces = [], items: things, selected, onSelect, onClear, piece, onPiece, memory = false, fixes = [], colorBy = 'none', evening = 'off', fill, placing, onPlace, dropId, arranging, ratio = 1.15 }: {
  rooms: Room[]; furniture?: Piece[]; items: Item[]; selected?: string; onSelect?: (id: string) => void; onClear?: () => void; memory?: boolean;
  piece?: string; onPiece?: (id: string) => void; // the piece of furniture being looked at
  fixes?: SafetyFix[]; colorBy?: ColorBy; evening?: Evening; fill?: boolean; ratio?: number;
  placing?: Placing; // choosing where a new or moved item stands
  onPlace?: (to: { x: number; y: number; kept?: KeptAt }) => void;
  arranging?: Arranging;
  dropId?: string; // an item that has just been added: it drops into its room
}) {
  const { reducedMotion: still } = useAccessibilityPreferences();
  const { t, lang } = useI18n();
  // While a piece is dragged it shows where it would really stand, with everything kept in it.
  const [held, setHeld] = useState<{ id: string; roomId: string; x: number; y: number; turn: Turn } | null>(null);
  const holding = useRef<{ id: string; dx: number; dy: number; from: [number, number]; moved: boolean } | null>(null);
  const furniture = useMemo(() => (held ? pieces.map((p) => (p.id === held.id ? { ...p, ...held } : p)) : pieces), [pieces, held]);
  const items = useMemo(() => {
    const p = held && furniture.find((o) => o.id === held.id);
    return p ? things.map((i) => (i.kept?.piece === p.id ? { ...i, ...slotPlace(p, i.kept.slot), roomId: p.roomId } : i)) : things;
  }, [things, furniture, held]);
  const mood: Mood = memory ? 'memory' : evening !== 'off' ? 'night' : 'day';
  const [room, setRoom] = useState<string | undefined>();
  const [near, setNear] = useState(false);
  const goal = useRef<Look>({ ...WHOLE }), now = useRef<Look>({ ...WHOLE });
  const stage = useRef<View>(null);
  const go = (to: Partial<Look>) => { Object.assign(goal.current, to); setNear(goal.current.zoom > 1.05); invalidate(); };
  // The turned house has a near side; looking a little past an item towards it keeps the item above the card.
  const toward = (x: number, z: number, by: number) => ({ x: x + Math.sin(-goal.current.yaw) * by, z: z + Math.cos(goal.current.yaw) * by });
  const lookAtRoom = (id: string, wide = 8) => {
    const r = rooms.find((x) => x.id === id);
    if (!r) return;
    setRoom(id);
    // Aim a little behind the middle, so the furniture along the back walls is in the picture too.
    go({ ...toward(toX(r.x + r.w / 2), toZ(r.y + r.h / 2), -0.42), zoom: Math.min(2.8, wide / Math.hypot(r.w * S, r.h * S)) });
  };
  const whole = () => { setRoom(undefined); go({ x: 0, z: 0, zoom: 1 }); if (!arranging) onClear?.(); };
  const zoomBy = (f: number) => { const zoom = Math.min(ZOOM_MAX, Math.max(1, goal.current.zoom * f)); if (zoom === 1) whole(); else go({ zoom }); };

  const height = (i: Pick<Item, 'kept'>) => keptIn(furniture, i)?.slot.h ?? 0;

  // Fly to the chosen item or piece, the room being filled, or the item that just arrived (then back out to its room).
  const chosen = items.find((i) => i.id === selected), chosenPiece = furniture.find((p) => p.id === piece);
  useEffect(() => {
    if (placing) lookAtRoom(placing.roomId, 7); // a little wider, so every corner can be tapped
    else if (chosen) setRoom(chosen.roomId);
    if (!placing && chosen) go({ ...toward(toX(chosen.x), toZ(chosen.y), (fill ? 0.2 : -0.1) - height(chosen)), zoom: Math.max(CLOSE[chosen.size ?? 'medium'], goal.current.zoom) });
  }, [chosen?.id, placing?.roomId]);
  useEffect(() => {
    if (!chosenPiece || holding.current) return;
    if (arranging) { lookAtRoom(chosenPiece.roomId, 6.4); return; } // the whole room, to see where it can go
    setRoom(chosenPiece.roomId);
    go({ ...toward(toX(chosenPiece.x), toZ(chosenPiece.y), (fill ? 0.2 : -0.1) - PIECES[chosenPiece.kind].h / 2), zoom: Math.max(2.2, goal.current.zoom) });
  }, [chosenPiece?.id, chosenPiece?.roomId, Boolean(arranging)]);
  const [landed, setLanded] = useState(false); // the new item gets its name tag once it stands still
  useEffect(() => {
    const it = items.find((i) => i.id === dropId);
    if (!it) return;
    setLanded(false);
    setRoom(it.roomId);
    now.current = { ...WHOLE, zoom: 2.6, ...toward(toX(it.x), toZ(it.y), -height(it)) };
    go({ ...now.current });
    const timer = setTimeout(() => { setLanded(true); lookAtRoom(it.roomId); }, still ? 1200 : 3000);
    return () => clearTimeout(timer);
  }, [dropId]);

  const drag = useRef({ yaw: 0, zoom: 1, gap: 0 });
  const zoomRef = useRef(zoomBy), arrangeRef = useRef(arranging);
  zoomRef.current = zoomBy;
  arrangeRef.current = arranging;
  const pan = useMemo(() => {
    const gap = (e: GestureResponderEvent) => { const [a, b] = e.nativeEvent.touches; return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0; };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (e, g) => !holding.current && (gap(e) > 0 || (Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy))),
      onPanResponderGrant: (e) => { drag.current = { yaw: goal.current.yaw, zoom: goal.current.zoom, gap: gap(e) }; },
      onPanResponderMove: (e, g) => {
        const apart = gap(e);
        if (apart) {
          if (!drag.current.gap) { drag.current.gap = apart; drag.current.zoom = goal.current.zoom; }
          go({ zoom: Math.min(ZOOM_MAX, Math.max(1, (drag.current.zoom * apart) / drag.current.gap)) });
        } else if (!drag.current.gap) go({ yaw: drag.current.yaw + g.dx * 0.009 });
      },
      onPanResponderRelease: () => { if (goal.current.zoom < 1.05) zoomRef.current(0.5); arrangeRef.current?.onYaw?.(goal.current.yaw); },
      onPanResponderTerminationRequest: () => false,
    });
  }, []);
  // Scrolling over the house zooms it (web), like the story globe. Once it is as far out or in as it goes, the page scrolls.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = stage.current as unknown as HTMLElement | null;
    const wheel = (e: WheelEvent) => {
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, at = goal.current.zoom;
      if (!px || (px > 0 ? at <= 1 : at >= ZOOM_MAX)) return;
      e.preventDefault();
      zoomRef.current(Math.exp(-px * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => el?.removeEventListener('wheel', wheel);
  }, []);

  // ---------- Arranging ----------
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // A finger on the house scrolls the page, except while a piece is chosen: then it drags the piece.
  const dragging = Boolean(arranging && chosenPiece);
  useEffect(() => { if (Platform.OS === 'web' && canvas.current) canvas.current.style.touchAction = dragging ? 'none' : 'pan-y'; }, [dragging, mood]);
  const standAt = (p: Piece, x: number, y: number) => {
    const r = rooms.find((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
    if (!r) return undefined;
    if (r.id !== p.roomId && !roomTakes(r, p.kind)) return 'room' as const;
    const by = byWall(p.kind, p.turn ?? 0, r, x, y), others = pieces.filter((o) => o.id !== p.id);
    for (const to of [by, { x, y, turn: p.turn ?? 0 }]) { // against the wall if it fits there, otherwise as it was turned
      const at = settle(p.kind, to.turn, r, to.x, to.y, others);
      if (at) return { roomId: r.id, ...at, turn: to.turn };
    }
    return 'full' as const;
  };
  const putDown = (p: Piece, x: number, y: number) => {
    const to = standAt(p, x, y);
    if (typeof to === 'object') arranging?.onPut(to); else if (to) arranging?.onNo(to);
  };
  const onFloor = (e: ThreeEvent<PointerEvent>) => { const v = e.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR), new THREE.Vector3()); return v && { x: toGrid(v.x, 4), y: toGrid(v.z, 3) }; };
  const grabOf = (p: Piece): Grab => ({
    down: (e) => {
      const at = onFloor(e);
      if (!at) return;
      e.stopPropagation();
      (e.target as unknown as Element).setPointerCapture(e.pointerId);
      holding.current = { id: p.id, dx: p.x - at.x, dy: p.y - at.y, from: [e.nativeEvent.clientX, e.nativeEvent.clientY], moved: false };
    },
    move: (e) => {
      const h = holding.current, at = h && onFloor(e), mine = pieces.find((o) => o.id === h?.id);
      if (!h || !at || !mine || (!h.moved && Math.hypot(e.nativeEvent.clientX - h.from[0], e.nativeEvent.clientY - h.from[1]) < 6)) return;
      h.moved = true;
      const to = standAt(mine, at.x + h.dx, at.y + h.dy);
      if (typeof to === 'object') setHeld((was) => (was && was.x === to.x && was.y === to.y && was.turn === to.turn && was.roomId === to.roomId ? was : { id: mine.id, ...to }));
    },
    up: (e) => {
      const h = holding.current;
      holding.current = null;
      if (h) (e.target as unknown as Element).releasePointerCapture(e.pointerId);
      if (!h?.moved || !held) return;
      const { id: _, ...to } = held;
      if (to.roomId !== pieces.find((o) => o.id === p.id)?.roomId) lookAtRoom(to.roomId, 6.4);
      arranging?.onPut(to).finally(() => setHeld(null)); // it stays where it was dropped until that is saved
    },
  });

  const roomNow = rooms.find((r) => r.id === room), roomName = roomNow ? pick(lang, roomNow.name, roomNow.nameJa) : '';
  const places = useRef(new Map<string, Animated.ValueXY>());
  const place = (id: string) => { let v = places.current.get(id); if (!v) places.current.set(id, v = new Animated.ValueXY({ x: -9999, y: -9999 })); return v; };
  const tags = useMemo<Tag[]>(() => [
    ...rooms.filter((r) => (near && room ? false : r.w * r.h >= 6000 || items.some((i) => i.roomId === r.id))).map((r): Tag => ({
      id: `r-${r.id}`, kind: 'room', text: pick(lang, r.name, r.nameJa), count: items.filter((i) => i.roomId === r.id && !hasLeft(i)).length, x: toX(r.x + r.w / 2), z: toZ(r.y + r.h / 2), h: 0, w: r.w * S, d: r.h * S, pos: place(`r-${r.id}`),
      onPress: placing ? undefined : () => { onClear?.(); lookAtRoom(r.id); },
    })),
    ...items.filter((i) => near && !placing && !arranging && (i.roomId === room || i.id === selected) && (landed || i.id !== dropId)).sort((a, b) => Number(b.id === dropId) - Number(a.id === dropId)).map((i): Tag => ({
      id: `i-${i.id}`, kind: 'item', text: pick(lang, i.name, i.nameJa), x: toX(i.x), z: toZ(i.y), h: height(i), w: 0, d: 0, pos: place(`i-${i.id}`),
      onPress: onSelect ? () => onSelect(i.id) : undefined,
    })),
  ], [rooms, furniture, items, near, room, selected, lang, Boolean(placing), Boolean(arranging), dropId, landed]);

  const shade = (c: string) => (mood === 'day' ? c : `#${new THREE.Color(c).multiply(new THREE.Color(mood === 'memory' ? '#8F7D66' : '#6A7491')).getHexString()}`);
  const ev = useMemo(() => eveningState(fixes, evening), [fixes, evening]);
  const riskIds = new Set(ev.risks.map((f) => f.id));
  const markers = mood === 'night' ? ev.risks : mood === 'day' && colorBy === 'fixes' ? fixes.filter((f) => f.status !== 'not-now') : [];
  const garden = useMemo(() => roundedSlab(9.2, 7.2, 0.8, 0.22), []);
  const sky = mood === 'memory' ? memoryColors.sky : mood === 'night' ? '#141A2B' : '#DCEBF0';
  const [x0, x1, z0, z1] = [toX(Math.min(...rooms.map((r) => r.x))), toX(Math.max(...rooms.map((r) => r.x + r.w))), toZ(Math.min(...rooms.map((r) => r.y))), toZ(Math.max(...rooms.map((r) => r.y + r.h)))];
  const asideFor = (p: Piece) => (near && roomNow && !(arranging && p.id === piece) ? { piece: p, room: roomNow } : undefined);
  const placingAt = placing && keptIn(furniture, placing)?.slot;
  useEffect(() => { invalidate(); });

  return (
    <View ref={stage} {...pan.panHandlers} style={{ width: '100%', ...(fill ? { flex: 1 } : { aspectRatio: ratio }), borderRadius: 14, overflow: 'hidden', backgroundColor: sky }}>
      {/* Rebuilt when the lighting changes: three.js keeps stale shaders when lights are removed. */}
      <Canvas key={mood} flat frameloop="demand" shadows={Platform.OS === 'web'} dpr={Platform.OS === 'web' ? Math.min(2, window.devicePixelRatio || 1) : undefined}
        style={Platform.OS === 'web' ? { touchAction: 'pan-y' } : undefined}
        camera={{ position: [0, 14.6, 14.2], fov: 26 }} gl={{ preserveDrawingBuffer: true, antialias: true }}
        onPointerMissed={() => { if (!placing && !memory) onClear?.(); }}
        onCreated={({ gl }) => { if (Platform.OS === 'web' && gl.domElement) { canvas.current = gl.domElement; gl.domElement.style.touchAction = dragging ? 'none' : 'pan-y'; } }}>
        <color attach="background" args={[sky]} />
        {mood === 'memory' ? <>
          <ambientLight intensity={1.1} color="#FFE2B8" /><directionalLight position={[-5, 6, 3]} intensity={1.3} color="#FFB870" />
        </> : mood === 'night' ? <>
          <ambientLight intensity={1.9} color="#8FA3D6" /><directionalLight position={[-4, 6, -3]} intensity={0.9} color="#9DB2E8" />
        </> : <>
          <hemisphereLight args={['#FFFFFF', '#E6DCC8', 2.1]} />
          <directionalLight position={[-4, 9, 5]} intensity={2} color="#FFF2DA" castShadow shadow-mapSize={[2048, 2048]} shadow-radius={5}>
            <orthographicCamera attach="shadow-camera" args={[-7, 7, 7, -7, 0.5, 30]} />
          </directionalLight>
        </>}
        <Eye goal={goal} now={now} tags={tags} still={still} />
        <mesh geometry={garden} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.3, 0]} receiveShadow><meshLambertMaterial color={shade('#A9C98A')} /></mesh>
        {BUSHES.map(([x, z, r]) => <mesh key={`${x}${z}`} position={[x, r * 0.62, z]} scale={[1, 0.85, 1]} castShadow><sphereGeometry args={[r, 24, 18]} /><meshLambertMaterial color={shade('#7FA866')} /></mesh>)}
        <Box at={[(x0 + x1) / 2, -0.01, (z0 + z1) / 2]} size={[x1 - x0, 0.09, z1 - z0]} color={shade('#B98B66')} />
        {rooms.map((r) => <RoomFloor key={r.id} room={r} tint={shade} onPress={placing ? (placing.roomId === r.id ? (x, y) => onPlace?.({ x, y }) : undefined) : arranging && chosenPiece ? (x, y) => putDown(chosenPiece, x, y) : near && !arranging ? undefined : () => { onClear?.(); lookAtRoom(r.id); }} />)}
        {rooms.map((r) => <React.Fragment key={r.id}>
          <Wall x0={toX(r.x)} x1={toX(r.x + r.w)} z0={toZ(r.y)} z1={toZ(r.y)} tint={shade} />
          <Wall x0={toX(r.x)} x1={toX(r.x)} z0={toZ(r.y)} z1={toZ(r.y + r.h)} tint={shade} />
        </React.Fragment>)}
        <Wall x0={x1} x1={x1} z0={z0} z1={z1} tint={shade} />
        <Wall x0={x0} x1={x1} z0={z1} z1={z1} tint={shade} />
        {furniture.map((p) => {
          const filling = placing?.roomId === p.roomId, free = filling ? freeSlots(p, placing.size, items) : [];
          const put = (n: number) => { const { x, y } = slotPlace(p, n); onPlace?.({ x, y, kept: { piece: p.id, slot: n } }); };
          const open = PIECES[p.kind].slots.map((slot, n) => slot.how === 'drawer' && ((filling && placing.kept?.piece === p.id && placing.kept.slot === n) || items.some((i) => i.kept?.piece === p.id && i.kept.slot === n)));
          return <Furniture key={p.id} piece={p} open={open} aside={asideFor(p)} tint={shade('#FFFFFF')} line={piece === p.id ? '#E08A1E' : shade('#5B3E2B')} pads={free.filter((n) => placing?.kept?.piece !== p.id || placing.kept.slot !== n)} onPad={put}
            slide={!still && held?.id !== p.id} chosen={Boolean(arranging) && piece === p.id} grab={arranging && Platform.OS === 'web' && piece === p.id ? grabOf(p) : undefined}
            onPress={arranging ? () => { if (piece !== p.id) onPiece?.(p.id); } : placing ? (filling && free.length ? (hit) => put(free.reduce((best, n) => {
              const far = (k: number) => { const at = slotPlace(p, k); return hit.distanceTo(new THREE.Vector3(toX(at.x), FLOOR + at.h, toZ(at.y))); };
              return far(n) < far(best) ? n : best;
            })) : undefined) : () => { if (near && room === p.roomId) { if (onPiece && PIECES[p.kind].slots.length) onPiece(p.id); } else { onClear?.(); lookAtRoom(p.roomId); } }} />;
        })}
        {items.map((it) => {
          const spot = keptIn(furniture, it), at = spot?.slot, story = hasStory(it), left = hasLeft(it) && !memory;
          const faded = (colorBy === 'stories' && !story) || colorBy === 'fixes' || (placing && placing.roomId !== it.roomId);
          return <ItemSprite key={it.id} picture={pictureFor(it)} size={it.size} x={it.x} y={it.y} h={at?.h} how={at?.how} turn={spot?.piece.turn} aside={spot && asideFor(spot.piece)} gone={left} selected={selected === it.id} drop={dropId === it.id} still={still} slide={Boolean(it.kept) && held?.id !== it.kept?.piece} glow={memory && story}
            tint={mood === 'memory' ? (story ? '#FFE9C2' : '#5A5148') : mood === 'night' ? '#727C9A' : faded ? '#A5A19A' : '#FFFFFF'}
            line={shade('#5B3E2B')}
            mark={selected === it.id && mood !== 'memory' ? '#8E401F' : null}
            ring={mood === 'memory' || selected === it.id ? null : mood !== 'day' || left ? null : colorBy === 'decision' ? decisionColor[it.decision].fg : colorBy === 'stories' && story ? '#E2A63B' : null}
            onSelect={onSelect && !arranging ? () => onSelect(it.id) : undefined} />;
        })}
        {placing ? <ItemSprite picture={placing.picture} size={placing.size} x={placing.x} y={placing.y} h={placingAt?.h} how={placingAt?.how} turn={placing && keptIn(furniture, placing)?.piece.turn} selected mark="#245846" tint="#FFFFFF" still={still} /> : null}
        {markers.map((f) => <FixMarker key={f.id} fix={f} risk={mood === 'night' && riskIds.has(f.id)} still={still} />)}
        {mood === 'night' ? ev.lights.map((f) => <NightLight key={f.id} fix={f} />) : null}
      </Canvas>
      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
        {tags.map((tag) => (
          <Animated.View key={tag.id} pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, transform: tag.pos.getTranslateTransform() }}>
            <Pressable accessibilityRole="button" accessibilityLabel={tag.kind === 'room' ? `${t('hoLookIn', { room: tag.text })}${tag.count ? `, ${t('icShow', { n: tag.count })}` : ''}` : tag.text} disabled={!tag.onPress} onPress={tag.onPress} hitSlop={8}
              style={{ transform: [{ translateX: '-50%' as unknown as number }, { translateY: '-50%' as unknown as number }], justifyContent: 'center' }}>
              <View style={{ borderRadius: 99, paddingLeft: 10, paddingRight: tag.count ? 3 : 10, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: tag.kind === 'room' ? 'rgba(255,255,255,0.92)' : 'rgba(32,41,35,0.8)' }}>
                <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: tag.kind === 'room' ? '#202923' : '#FFFFFF' }}>{tag.text}</Text>
                {tag.count ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ai }}><Text style={{ fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: '#FFFFFF' }}>{tag.count}</Text></View> : null}
              </View>
            </Pressable>
          </Animated.View>
        ))}
      </View>
      {near && room ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 10, top: 14, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.94)' }}>
          <Text accessibilityLiveRegion="polite" style={{ fontFamily: fonts.bold, fontSize: 17, lineHeight: 24, color: '#202923' }}>{roomName}</Text>
        </View>
      ) : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 8, top: 8, gap: 6, flexDirection: 'row' }}>
        {near && !placing ? <IconButton icon="home" label={t('hoWhole')} onPress={whole} /> : null}
        <IconButton icon="minus" label={t('globeZoomOut')} disabled={!near} onPress={() => zoomBy(1 / 1.35)} />
        <IconButton icon="plus" label={t('globeZoomIn')} onPress={() => zoomBy(1.35)} />
      </View>
    </View>
  );
}
