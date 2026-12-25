import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PIECES, pick, roomTakes, type Home, type Item, type Piece, type PieceKind, type Turn } from '@kakehashi/shared';
import { api } from './api';
import { useData } from './data';
import { AppText as Text } from './design-system/AppText';
import { IconButton } from './design-system/Controls';
import { useAccessibilityPreferences } from './design-system/preferences';
import { Home3D } from './Home3D';
import { START_YAW } from './houseView';
import { useI18n, type Key } from './i18n';
import { useKept } from './kept';
import { Chips } from './PlaceItem';
import { type } from './theme';
import { Button, ConfirmationDialog, Field, Fold, Screen, StatusBanner, useWide } from './ui';

// Make the house look like her real home: add furniture, move it, turn it, name it, or take it away.
// The things kept in a piece always go with it, and nothing is ever deleted with it. A whole page: on a laptop it
// all fits without scrolling.
const PICTURES: Record<PieceKind, number> = {
  shelf: require('../assets/furniture/shelf.png'), chest: require('../assets/furniture/chest.png'), wardrobe: require('../assets/furniture/wardrobe.png'), tvstand: require('../assets/furniture/tvstand.png'),
  table: require('../assets/furniture/table.png'), counter: require('../assets/furniture/counter.png'), fridge: require('../assets/furniture/fridge.png'), diner: require('../assets/furniture/diner.png'),
  nightstand: require('../assets/furniture/nightstand.png'), rack: require('../assets/furniture/rack.png'), bed: require('../assets/furniture/bed.png'), tub: require('../assets/furniture/tub.png'),
  plant: require('../assets/furniture/plant.png'), boxes: require('../assets/furniture/boxes.png'),
};
const KINDS = Object.keys(PIECES) as PieceKind[];
const STEP = 5; // one tap on an arrow: 12 cm
// The four ways along the walls, on the floor plan. On screen they point where the house is turned to.
const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const ARROWS = ['arrow-up', 'arrow-up-right', 'arrow-right', 'arrow-down-right', 'arrow-down', 'arrow-down-left', 'arrow-left', 'arrow-up-left'] as const;
const arrowFor = ([x, y]: readonly [number, number], yaw: number) => {
  const right = x * Math.cos(yaw) + y * Math.sin(yaw), up = x * Math.sin(yaw) - y * Math.cos(yaw);
  return (Math.round(Math.atan2(right, up) / (Math.PI / 4)) + 8) % 8;
};

const PiecePicture = ({ kind, size }: { kind: PieceKind; size: number }) => <Image source={PICTURES[kind]} resizeMode="contain" style={{ width: size, height: size }} accessible={false} alt="" />;

export function ArrangeFurniture({ home, items, first, lead, back, onDone }: { home: Home; items: Item[]; first?: string; lead?: string; back?: boolean; onDone: () => void }) {
  const { palette } = useAccessibilityPreferences();
  const { setFurniture } = useData();
  const { t, lang } = useI18n();
  const { pieceName } = useKept();
  const wide = useWide(true);
  const pieces = home.furniture ?? [];
  const [id, setId] = useState(first), [yaw, setYaw] = useState(START_YAW);
  const [menu, setMenu] = useState<'add' | 'name' | 'remove' | null>(null);
  const [roomId, setRoomId] = useState(home.rooms[0].id), [name, setName] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<Key | null>(null);
  const [gone, setGone] = useState<{ piece: Piece; name: string; things: number } | null>(null); // taken away just now: can be put back
  const piece = pieces.find((p) => p.id === id), roomOf = (rid: string) => home.rooms.find((r) => r.id === rid);
  const roomName = (rid: string) => { const r = roomOf(rid); return r ? pick(lang, r.name, r.nameJa) : ''; };
  const title = (p: Piece) => { const n = pieceName(p); return n[0].toUpperCase() + n.slice(1); };
  const kindName = (k: PieceKind) => { const n = pick(lang, PIECES[k].name, PIECES[k].nameJa); return n[0].toUpperCase() + n.slice(1); };
  const kept = piece ? items.filter((i) => i.kept?.piece === piece.id).length : 0;
  const problem = (e: unknown): Key => ((e as { status?: number }).status === 409 ? 'frNoRoom' : 'edFail');

  // One change at a time, each worked out from where things stand by then, so quick taps on an arrow all count.
  const now = useRef(pieces), line = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { now.current = pieces; }, [pieces]);
  const change = (job: () => Promise<{ furniture: Piece[]; items: Item[]; id?: string }>) => {
    const done = line.current.then(async () => {
      try {
        const next = await job();
        now.current = next.furniture;
        setFurniture(next.furniture, next.items);
        setError(null);
        return next;
      } catch (e) { setError(problem(e)); return undefined; }
    });
    line.current = done;
    return done;
  };
  const move = (to: { roomId?: string; x?: number; y?: number; turn?: Turn; name?: string }) => (id ? change(() => api.changeFurniture(home.id, id, to)) : Promise.resolve(undefined));
  const mine = () => now.current.find((p) => p.id === id)!;
  const nudge = async ([x, y]: readonly [number, number]) => {
    if (!id) return;
    let was: Piece | undefined;
    const next = await change(() => { was = mine(); return api.changeFurniture(home.id, id, { x: was.x + x * STEP, y: was.y + y * STEP }); });
    const is = next?.furniture.find((p) => p.id === id);
    if (is && is.x === was?.x && is.y === was.y) setError('frNoRoom'); // it stands against something
  };
  const turn = () => { if (id) change(() => api.changeFurniture(home.id, id, { turn: (((mine().turn ?? 0) + 1) % 4) as Turn })); };
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const add = (kind: PieceKind) => run(async () => {
    const next = await change(() => api.addFurniture(home.id, { kind, roomId }));
    if (next?.id) { setMenu(null); setId(next.id); setGone(null); }
  });
  const remove = () => run(async () => {
    if (!piece) return;
    const was = { piece, name: title(piece), things: kept };
    if (await change(() => api.removeFurniture(home.id, piece.id))) { setMenu(null); setId(undefined); setGone(was); }
  });
  const putBack = () => run(async () => { if (gone && await change(() => api.restoreFurniture(home.id, gone.piece.id))) { setId(gone.piece.id); setGone(null); } });
  const open = (m: typeof menu) => { setError(null); if (m === 'add') setRoomId(piece && roomOf(piece.roomId)?.status !== 'safety' ? piece.roomId : roomId); if (m === 'name') setName(piece?.name ?? ''); setMenu(m); };
  const choose = (pid?: string) => { setError(null); setId(pid); };

  const house = (
    <Home3D rooms={home.rooms} furniture={pieces} items={items} piece={id} onPiece={choose} onClear={() => choose(undefined)} fill={wide} ratio={1.1}
      arranging={{ onPut: (to) => move(to).then(() => undefined), onNo: (why) => setError(why === 'room' ? 'frNotHere' : 'frNoRoom'), onYaw: setYaw }} />
  );
  const done = <Button label={t('frDone')} icon="check" kind={piece ? 'primary' : 'secondary'} onPress={onDone} />;
  const say = (hint: Key) => (error && !menu ? <StatusBanner tone="error" title={t(error)} /> : <Text style={type.body}>{t(hint)}</Text>);
  const panel = <>
    {gone && !piece ? <StatusBanner title={t('frGone', { piece: gone.name })} message={gone.things ? t(gone.things === 1 ? 'frGoneOne' : 'frGoneItems', { n: gone.things }) : undefined} action={{ label: t('edUndo'), onPress: putBack }} /> : null}
    {piece ? <>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <PiecePicture kind={piece.kind} size={48} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={type.bodyBold}>{title(piece)}</Text>
          <Text style={type.caption}>{roomName(piece.roomId)}{kept ? ` · ${t(kept === 1 ? 'frHoldsOne' : 'frHolds', { n: kept })}` : ''}</Text>
        </View>
        <IconButton icon="x" label={t('close')} onPress={() => choose(undefined)} />
      </View>
      {say('frDrag')}
      <View accessibilityLabel={t('frNudge')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {WAYS.map((way) => ({ way, n: arrowFor(way, yaw) })).sort((a, b) => [7, 0, 1, 6, 2, 5, 4, 3].indexOf(a.n) - [7, 0, 1, 6, 2, 5, 4, 3].indexOf(b.n)).map(({ way, n }) => (
          <IconButton key={way.join()} icon={ARROWS[n]} label={t('frNudgeTo', { way: t(`frWay_${n}` as Key) })} onPress={() => nudge(way)} />
        ))}
        <Button label={t('frTurn')} icon="rotate-cw" kind="secondary" style={{ flexGrow: 1, paddingHorizontal: 14 }} onPress={turn} />
      </View>
      <Chips label={t('frRoom')} value={piece.roomId} options={home.rooms.filter((r) => r.id === piece.roomId || roomTakes(r, piece.kind)).map((r) => [r.id, pick(lang, r.name, r.nameJa)] as const)}
        onChange={(rid) => { if (rid !== piece.roomId) move({ roomId: rid }); }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={t('frName')} icon="edit-2" kind="secondary" style={{ flexGrow: 1, paddingHorizontal: 14 }} onPress={() => open('name')} />
        <Button label={t('frRemove')} icon="trash-2" kind="danger" style={{ flexGrow: 1, paddingHorizontal: 14 }} onPress={() => open('remove')} />
      </View>
    </> : <>
      {wide ? <Text style={type.section}>{t('frTitle')}</Text> : null}
      {say(pieces.length ? 'frChoose' : 'frEmpty')}
      <Button label={t('frAdd')} icon="plus" onPress={() => open('add')} />
    </>}
    {wide ? null : done}
    {!piece && pieces.length ? (
      <Fold title={t('frAll')} icon="list" summary={t('frCount', { n: pieces.length })}>
        {home.rooms.flatMap((r) => pieces.filter((p) => p.roomId === r.id)).map((p) => (
          <Pressable key={p.id} accessibilityRole="button" onPress={() => choose(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }}>
            <PiecePicture kind={p.kind} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}><Text style={type.bodyBold}>{title(p)}</Text><Text style={type.caption}>{roomName(p.roomId)}</Text></View>
          </Pressable>
        ))}
      </Fold>
    ) : null}
  </>;

  return (
    <Screen back={back} wide="always" fit header={wide ? undefined : { eyebrow: t('tabHouse'), title: t('frTitle'), sub: lead }}>
      {wide ? (
        <View style={{ flex: 1, minHeight: 0, flexDirection: 'row', gap: 16 }}>
          <View style={{ flex: 1, minWidth: 0 }}>{house}</View>
          <View style={{ width: 372, borderRadius: 18, borderWidth: 1, borderColor: palette.separator, backgroundColor: palette.sheet, overflow: 'hidden' }}>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 10 }}>{panel}</ScrollView>
            <View style={{ paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderColor: palette.separator }}>{done}</View>
          </View>
        </View>
      ) : <View style={{ gap: 14 }}>{house}{panel}</View>}
      <ConfirmationDialog visible={menu === 'add'} title={t('frAdd')} onCancel={() => setMenu(null)} busy={busy}>
        <Chips label={t('frWhich')} value={roomId} options={home.rooms.filter((r) => KINDS.some((k) => roomTakes(r, k))).map((r) => [r.id, pick(lang, r.name, r.nameJa)] as const)} onChange={(rid) => { setError(null); setRoomId(rid); }} />
        {error ? <StatusBanner tone="error" title={t(error)} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {KINDS.filter((k) => roomTakes(roomOf(roomId)!, k)).map((k) => (
            <Pressable key={k} accessibilityRole="button" accessibilityLabel={kindName(k)} disabled={busy} onPress={() => add(k)}
              style={({ pressed }) => ({ flexGrow: 1, flexBasis: 104, maxWidth: 160, alignItems: 'center', gap: 4, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: palette.line, backgroundColor: pressed ? palette.aiTint : palette.sheet })}>
              <PiecePicture kind={k} size={72} />
              <Text style={[type.caption, { textAlign: 'center' }]}>{kindName(k)}</Text>
            </Pressable>
          ))}
        </View>
      </ConfirmationDialog>
      <ConfirmationDialog visible={menu === 'name'} title={t('frNameTitle')} message={t('frNameHint')} confirmLabel={t('frNameSave')} busy={busy} onCancel={() => setMenu(null)}
        onConfirm={() => run(async () => { if (await move({ name: name.trim() })) setMenu(null); })}>
        <Field label={t('frNameLabel')} value={name} maxLength={40} onChangeText={setName} />
        {error ? <StatusBanner tone="error" title={t(error)} /> : null}
      </ConfirmationDialog>
      <ConfirmationDialog visible={menu === 'remove' && Boolean(piece)} title={piece ? t('frRemoveAsk', { piece: pieceName(piece) }) : ''} destructive busy={busy} confirmLabel={t('frRemove')}
        message={kept ? t(kept === 1 ? 'frRemoveOne' : 'frRemoveItems', { n: kept }) : t('frRemoveEmpty')} onCancel={() => setMenu(null)} onConfirm={remove}>
        {error ? <StatusBanner tone="error" title={t(error)} /> : null}
      </ConfirmationDialog>
    </Screen>
  );
}
