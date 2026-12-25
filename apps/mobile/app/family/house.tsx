import { HerPage } from '../../src/her/HerPage';
import { AppText as Text } from '../../src/design-system/AppText';
import { useAccessibilityPreferences } from '../../src/design-system/preferences';
import { Destination } from '../../src/her/Screens';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { DECISIONS, hasLeft, pick, type Decision, type FixStatus, type Item } from '@kakehashi/shared';
import { Button, Card, DecisionChip, Screen, ConfirmationDialog, Fold, TaskWorkspace } from '../../src/ui';
import { ArrangeFurniture } from '../../src/ArrangeFurniture';
import { FloorPlan } from '../../src/FloorPlan';
import { NearbyList, NeighbourhoodMap } from '../../src/NeighbourhoodMap';
import { Home3D, eveningState, hasStory, memoryColors, type ColorBy, type Evening } from '../../src/Home3D';
import { StoryPlayer } from '../../src/Audio';
import { RoomGallery } from '../../src/Community';
import { SaferHomeCard, fixTone } from '../../src/SaferHome';
import { HouseFutureCard } from '../../src/HouseFuture';
import { TrackMap, isTrackable } from '../../src/TrackMap';
import { LiveOutingBanner } from '../../src/Outing';
import { PhotoCarousel } from '../../src/PhotoCarousel';
import { ItemPicture } from '../../src/ItemPicture';
import { ItemCard, ItemRow, PieceCard, useWhereNow } from '../../src/ItemCard';
import { useKept } from '../../src/kept';
import { useData } from '../../src/data';
import { useI18n, type Key } from '../../src/i18n';
import { getDecisionColors, fonts, getRoomColors, type } from '../../src/theme';
import { useResponsiveLayout } from '../../src/design-system/useResponsiveLayout';
import { useStageHeight } from '../../src/design-system/useStageHeight';

type View3 = '3d' | '2d' | 'memory' | 'map';
const TOUR_MS = 7000;

export default function House({ olderAdult = false }: { olderAdult?: boolean }) {
  const { palette: colors } = useAccessibilityPreferences();
  const roomColor = getRoomColors(colors);
  const Frame = olderAdult ? HerPage : Screen;
  const { reducedMotion, scale } = useAccessibilityPreferences();
  const { data } = useData();
  const { t, lang } = useI18n();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<View3>(params.view === 'map' ? 'map' : '3d');
  useEffect(() => { if (params.view === 'map') setView('map'); }, [params.view]);
  const [selected, setSelected] = useState<string | undefined>();
  const [piece, setPiece] = useState<string | undefined>(); // the furniture being looked at
  const { where } = useKept();
  const [arranging, setArranging] = useState<{ first?: string } | null>(null);
  const [touring, setTouring] = useState(false);
  const [colorBy, setColorBy] = useState<ColorBy>('none');
  const [evening, setEvening] = useState<Evening>('off');
  const [focus, setFocus] = useState<{ id: string; n: number } | undefined>();
  const [menu, setMenu] = useState<'view' | 'options' | 'items' | null>(null);

  const memories = data ? data.items.filter((i) => i.story || i.audioUrl) : [];
  const memory = view === 'memory';

  // The memory tour steps through every item with a story, one every few seconds.
  useEffect(() => {
    if (reducedMotion || !touring || memories.length === 0) return;
    const timer = setInterval(() => {
      setSelected((cur) => {
        const i = memories.findIndex((m) => m.id === cur);
        return memories[(i + 1) % memories.length].id;
      });
    }, TOUR_MS);
    return () => clearInterval(timer);
  }, [touring, memories.length, reducedMotion]);

  const pickView = (v: View3) => {
    setView(v);
    setPiece(undefined);
    setTouring(false);
    setSelected(v === 'memory' ? memories[0]?.id : undefined);
  };

  const onSelect = (id: string) => {
    setSelected(id);
    setPiece(undefined);
    if (memory) setTouring(false);
  };
  const openItem = (id: string) => router.push(`${olderAdult ? '/her' : ''}/item/${id}`);

  const step = (dir: 1 | -1) => {
    setTouring(false);
    const i = memories.findIndex((m) => m.id === selected);
    setSelected(memories[(i + dir + memories.length) % memories.length]?.id);
  };

  const arrange = (first?: string) => { setTouring(false); setSelected(undefined); setPiece(undefined); setArranging({ first }); };

  const current = data?.items.find((i) => i.id === selected);
  const gone = data?.items.filter(hasLeft).length ?? 0;
  const currentPiece = data?.home.furniture?.find((p) => p.id === piece);
  const card = !data || (view !== '3d' && view !== '2d') ? null
    : current ? <ItemCard item={current} home={data.home} onOpen={() => openItem(current.id)} onClose={() => setSelected(undefined)} />
    : currentPiece ? <PieceCard piece={currentPiece} home={data.home} items={data.items} onItem={onSelect} onMove={olderAdult ? undefined : () => arrange(currentPiece.id)} onClose={() => setPiece(undefined)} /> : null;
  const labels: Record<View3, string> = { '3d': t('view3d'), '2d': t('view2d'), memory: t('viewMemory'), map: t('viewMap') };

  // Large scenes have a stage that is in view as a whole; household details share the page's scroll area.
  const { width, compact, sectionGap } = useResponsiveLayout();
  const fit = width >= 760, laptop = width >= 1000 * scale;
  const stage = useStageHeight();
  const colourCard = (
    <View style={{ gap: Math.min(24, sectionGap) }}>
      <Segment label={t('colourBy')} value={colorBy} options={(['none', 'decision', 'stories', 'fixes'] as const).map((v) => [v, t(`colour_${v}`)])}
        onChange={(v) => { setColorBy(v); setEvening('off'); }} />
      <Segment label={t('evening')} value={evening} options={(['off', 'today', 'plan'] as const).map((v) => [v, t(`evening_${v}`)])}
        onChange={(v) => { setEvening(v); setColorBy('none'); }} />
      <ViewLegend colorBy={colorBy} evening={evening} />
    </View>
  );
  const tourButtons = (
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 8 }}>
      <View style={{ flex: compact ? undefined : 1 }}><Button label={t('previous')} kind="secondary" icon="chevron-left" onPress={() => step(-1)} /></View>
      <View style={{ flex: compact ? undefined : 1.4 }}><Button label={touring ? t('stopTour') : t('playTour')} icon={touring ? 'pause' : 'play'} disabled={reducedMotion} onPress={() => setTouring((x) => !x)} /></View>
      <View style={{ flex: compact ? undefined : 1 }}><Button label={t('next')} kind="secondary" icon="chevron-right" onPress={() => step(1)} /></View>
    </View>
  );
  const viewButtons = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: compact ? 8 : 12 }}>
      <Button label={`${t('uxChangeView')} · ${labels[view]}`} icon="layers" kind="secondary" style={compact ? { paddingHorizontal: 12, flexGrow: 1 } : undefined} onPress={() => setMenu('view')} />
      {view === '3d' ? <Button label={t('uxViewOptions')} icon="sliders" kind="tertiary" style={compact ? { paddingHorizontal: 8 } : undefined} onPress={() => setMenu('options')} /> : null}
      {!olderAdult && (view === '3d' || view === '2d') ? <Button label={t('frArrange')} icon="move" kind="tertiary" style={compact ? { paddingHorizontal: 8 } : undefined} onPress={() => arrange()} /> : null}
    </View>
  );
  const header = data ? {
    eyebrow: memory ? t('memoryHouse') : t('tabHouse'),
    title: lang === 'ja' && data.home.seniorNameJa ? `${data.home.seniorNameJa.split(' ')[1]}さん · ${pick(lang, data.home.town, data.home.townJa)}` : `${data.home.seniorName.split(' ')[0]} · ${data.home.town}`,
    sub: memory ? t('memoryLead') : view === 'map' ? t('mapLead') : t('dragToRotate'),
    trailing: laptop ? viewButtons : undefined,
  } : undefined;

  if (data && arranging) return (
    <ArrangeFurniture home={data.home} items={data.items} first={arranging.first} onDone={() => setArranging(null)} />
  );
  return (
    <Frame back={olderAdult} wide="always" header={header}>
      {data ? <>
        {laptop ? null : viewButtons}
        {view === 'map' ? <LiveOutingBanner /> : null}
          <Card style={{ padding: 8, backgroundColor: memory ? memoryColors.sky : colors.sheet, borderColor: memory ? memoryColors.sky : colors.line }}>
            <View ref={stage.ref} style={fit ? { height: stage.height } : undefined}>
            {view === 'map'
              ? <NeighbourhoodMap homeId={data.home.id} focus={focus} fill={fit} />
              : view === '2d'
              ? <FloorPlan rooms={data.home.rooms} furniture={data.home.furniture} items={data.items} selected={selected} onSelect={onSelect} fixes={data.home.safety} fill={fit} />
              : <Home3D rooms={data.home.rooms} furniture={data.home.furniture} items={data.items} selected={selected} onSelect={onSelect} onClear={memory ? undefined : () => { setSelected(undefined); setPiece(undefined); }}
                  piece={piece} onPiece={memory ? undefined : (id) => { setSelected(undefined); setPiece(id); }} memory={memory} fixes={data.home.safety} colorBy={colorBy} evening={evening} fill={fit} />}
            {fit && card ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, bottom: 12, width: 380, maxWidth: '60%' }}>{card}</View> : null}
            </View>
            {!fit && card ? <View style={{ paddingTop: 8 }}>{card}</View> : null}
            {memory ? (
              <Text style={[type.caption, { color: '#CDBFAE', paddingHorizontal: 6, paddingTop: 4 }]}>{t('memoryLegend', { n: memories.length })}</Text>
            ) : view === '3d' ? (
              <Text style={[type.caption, { paddingHorizontal: 6, paddingTop: 6 }]}>{t('icShow', { n: data.items.length - gone })}{gone ? `   ${t('icGone', { n: gone })}` : ''}</Text>
            ) : view === '2d' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 6, paddingTop: 4 }}>
                {([['sorted', t('legendSorted')], ['now', t('legendNow')], ['later', t('legendLater')], ['safety', t('legendSafety')]] as const).map(([k, label]) => (
                  <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: roomColor[k], borderWidth: 1, borderColor: colors.line }} />
                    <Text style={type.caption}>{label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>

        {view === 'map' ? <NearbyList onFocus={id => setFocus(f => ({ id, n: (f?.n ?? 0) + 1 }))} />
          : memory ? <>
            {tourButtons}
            {current ? <MemoryCard item={current} rooms={data.home.rooms} /> : null}
            <Text style={type.caption}>{t('memoryPrivacy')}</Text>
          </> : null}
        {compact && view !== 'map' ? <Button label={t('items')} icon="list" kind="secondary" onPress={() => setMenu('items')} /> : null}
        <Fold title={t('uxHomeDetails')} icon="home" summary={t('items')}>
          <TaskWorkspace tasks={[
            { id: 'items', label: t('items'), icon: 'box', content: <>
              {data.items.map((it) => {
                const room = data.home.rooms.find((r) => r.id === it.roomId);
                return (
                  <Pressable key={it.id} accessibilityRole="button" onPress={() => openItem(it.id)}
                    style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, minHeight: 64, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.sheet }}>
                    <ItemPicture item={it} faded={hasLeft(it)} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={type.bodyBold}>{lang === 'ja' && it.nameJa ? it.nameJa : it.name}</Text>
                      <Text style={type.caption}>{room ? (lang === 'ja' ? room.nameJa : room.name) : ''}{hasLeft(it) ? '' : ` · ${where(data.home, it)}`}{it.wish ? ` · ${t('yourWish')}: ${t(`wish_${it.wish.kind.replace(/-/g, '_')}` as Key)}` : ''}</Text>
                    </View>
                    <DecisionChip decision={it.decision} />
                  </Pressable>
                );
              })}
            </> },
            { id: 'safety', label: t('saferShort'), icon: 'shield', content: <SaferHomeCard mode={olderAdult ? 'her' : 'family'} /> },
            { id: 'future', label: t('futureShort'), icon: 'home', content: olderAdult ? <Destination label="hHouseInfo" href="/her/house-information" /> : <HouseFutureCard mode="family" /> },
            { id: 'photos', label: t('roomPhotosTitle'), icon: 'image', content: <RoomGallery /> },
          ]} />
        </Fold>
        <ConfirmationDialog visible={menu !== null} title={t(menu === 'items' ? 'items' : menu === 'options' ? 'uxViewOptions' : 'uxChangeView')} onCancel={() => setMenu(null)}>
          {menu === 'items' ? data.items.map(item => <ItemRow key={item.id} item={item} home={data.home} withRoom
            onPress={() => { setMenu(null); if (view === '3d' || view === '2d') onSelect(item.id); else openItem(item.id); }} />) :
          menu === 'view' ? (['3d', '2d', 'memory', 'map'] as const).map(v => <Button key={v} label={labels[v]} kind="secondary" selected={view === v}
            onPress={() => { pickView(v); setMenu(null); }} />) : colourCard}
        </ConfirmationDialog>
      </> : null}
    </Frame>
  );
}

// One remembered item: its story in her words, her recording, and where it lives now.
function MemoryCard({ item, rooms }: { item: Item; rooms: { id: string; name: string; nameJa: string }[] }) {
  const { t, lang } = useI18n();
  const room = rooms.find((r) => r.id === item.roomId);
  const now = useWhereNow()(item);
  const thanks = item.thanks.at(-1);
  return (
    <View style={{ borderRadius: 16, padding: 16, gap: 10, backgroundColor: '#2A241E', borderWidth: 1, borderColor: '#4A3F33' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <ItemPicture item={item} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 20, color: '#F5EBDD' }}>{lang === 'ja' && item.nameJa ? item.nameJa : item.name}</Text>
          <Text style={{ fontFamily: fonts.medium, fontSize: 17, color: '#CDBFAE' }}>{room ? (lang === 'ja' ? room.nameJa : room.name) : ''}{item.year ? ` · ${item.year}` : ''}</Text>
        </View>
      </View>
      <PhotoCarousel item={item} dark />
      {item.story || item.storyJa ? (
        <Text style={{ fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 28, color: '#F5EBDD', paddingLeft: 12 }}>“{pick(lang, item.story, item.storyJa)}”</Text>
      ) : null}
      {item.audioUrl ? <StoryPlayer path={item.audioUrl} /> : null}
      <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: memoryColors.lantern }}>{now}</Text>
      {isTrackable(item) ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 17, letterSpacing: 1, color: '#CDBFAE' }}>{t('whereNow')}</Text>
          <TrackMap item={item} height={220} />
        </View>
      ) : null}
      {thanks ? (
        <Text style={{ fontFamily: fonts.regular, fontSize: 17, lineHeight: 21, color: '#CDBFAE' }}>{t('thanksFrom', { name: thanks.from })}: “{thanks.message}”</Text>
      ) : null}
    </View>
  );
}

function Segment<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: (readonly [V, string])[]; onChange: (v: V) => void }) {
  const { palette: colors } = useAccessibilityPreferences();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={type.eyebrow}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map(([v, l]) => (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: value === v }} aria-checked={value === v} onPress={() => onChange(v)}
            style={{ paddingHorizontal: 16, paddingVertical: 12, minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: value === v ? colors.ai : colors.line, backgroundColor: value === v ? colors.aiTint : colors.sheet }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: value === v ? colors.ai : colors.ink }}>{l}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// Legend for the chosen 3D view, with counts (like a unit-type legend on a building model).
function ViewLegend({ colorBy, evening }: { colorBy: ColorBy; evening: Evening }) {
  const { palette: colors } = useAccessibilityPreferences();
  const decisionColor = getDecisionColors(colors);
  const { data } = useData();
  const { t, lang } = useI18n();
  if (!data) return null;
  const roomName = (id: string) => { const r = data.home.rooms.find((x) => x.id === id); return r ? (lang === 'ja' ? r.nameJa : r.name) : id; };
  const sep = lang === 'ja' ? '、' : ', ';
  const swatch = (key: string, color: string, label: string, n: number) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} />
      <Text style={type.caption}>{label} · {n}</Text>
    </View>
  );
  if (evening !== 'off') {
    const ev = eveningState(data.home.safety, evening);
    return (
      <View style={{ gap: 4 }}>
        <Text style={type.caption}>{t('eveningLead')}</Text>
        {ev.litRooms.length ? <Text style={[type.bodyBold, { color: '#9A6A12' }]}>{t('eveningLit', { rooms: ev.litRooms.map(roomName).join(sep) })}</Text> : null}
        {ev.darkRooms.length
          ? <Text style={[type.bodyBold, { color: colors.danger }]}>{t('eveningDark', { rooms: ev.darkRooms.map(roomName).join(sep) })}</Text>
          : <Text style={[type.bodyBold, { color: colors.moss }]}>{t('eveningAllLit')}</Text>}
      </View>
    );
  }
  if (colorBy === 'decision') {
    const all: Decision[] = ['open', ...DECISIONS];
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {all.map((d) => [d, data.items.filter((i) => i.decision === d).length] as const).filter(([, n]) => n > 0)
          .map(([d, n]) => swatch(d, decisionColor[d].fg, t(`decision_${d}`), n))}
      </View>
    );
  }
  if (colorBy === 'stories') {
    const n = data.items.filter(hasStory).length;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#E2A63B' }} />
        <Text style={type.caption}>{t('legendStoriesCount', { n, m: data.items.length - n })}</Text>
      </View>
    );
  }
  if (colorBy === 'fixes') {
    const all: FixStatus[] = ['suggested', 'agreed', 'done'];
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {all.map((st) => [st, data.home.safety.filter((f) => f.status === st).length] as const).filter(([, n]) => n > 0)
          .map(([st, n]) => swatch(st, fixTone[st].fg, t(`fixstatus_${st}` as Key), n))}
      </View>
    );
  }
  return null;
}
