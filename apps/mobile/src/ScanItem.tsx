import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, PanResponder, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path, Polyline } from 'react-native-svg';
import type { ItemFrame, TouchUp } from '@kakehashi/shared';
import { AppText as Text } from './design-system/AppText';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useResponsiveLayout } from './design-system/useResponsiveLayout';
import { api, type CartoonResult } from './api';
import { useI18n } from './i18n';
import { type } from './theme';
import { Button, StatusBanner } from './ui';

// The scan: a person draws a frame round the item, a light sweeps over it, the room fades away, and the item is
// left as a cartoon. Then they can rub out what does not belong or paint back a missing part.
export interface Scan { frame: ItemFrame; touches: TouchUp[]; picture: CartoonResult }
type Source = { photo: { base64: string; mime: string } } | { itemId: string; photoId: string };
type Step = 'frame' | 'scan' | 'check';
type Brush = 'rub' | 'keep' | null;

const START: ItemFrame = { x: 0.14, y: 0.12, w: 0.72, h: 0.76 };
const SMALLEST = 0.12;
const LEAST_MS = 1900; // long enough to follow what is happening
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function ScanItem({ uri, source, start, onDone, onBack }: { uri: string; source: Source; start?: Scan; onDone: (scan: Scan) => void; onBack: () => void }) {
  const { palette, reducedMotion } = useAccessibilityPreferences();
  const { height, compact } = useResponsiveLayout();
  const { t } = useI18n();
  const [ratio, setRatio] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  const [step, setStep] = useState<Step>(start ? 'check' : 'frame');
  const [frame, setFrame] = useState<ItemFrame>(start?.frame ?? START);
  const [touches, setTouches] = useState<TouchUp[]>(start?.touches ?? []);
  const [picture, setPicture] = useState<CartoonResult | null>(start?.picture ?? null);
  const [brush, setBrush] = useState<Brush>(null);
  const [fine, setFine] = useState(false);
  const [stroke, setStroke] = useState<[number, number][]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sweep = useRef(new Animated.Value(0)).current, show = useRef(new Animated.Value(start ? 1 : 0)).current, pop = useRef(new Animated.Value(1)).current;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { Image.getSize(uri, (w, h) => setRatio(w / h), () => setRatio(4 / 3)); }, [uri]);

  const W = ratio ? Math.min(room, Math.max(200, height * (compact ? 0.5 : 0.56)) * ratio) : 0, H = ratio ? W / ratio : 0;
  const r = fine ? 0.016 : 0.036, long = Math.max(W, H);
  // What the finger handler needs, kept fresh without making a new handler in the middle of a drag.
  const live = useRef({ W, H, step, frame, brush, r, busy, touches });
  live.current = { W, H, step, frame, brush, r, busy, touches };

  const scan = async () => {
    setStep('scan'); setError(null); setTouches([]); setBrush(null);
    show.setValue(0); sweep.setValue(0); pop.setValue(1);
    const light = Animated.loop(Animated.sequence([
      Animated.timing(sweep, { toValue: 1, duration: 850, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.timing(sweep, { toValue: 0, duration: 850, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]));
    if (!reducedMotion) light.start();
    try {
      const [made] = await Promise.all([api.cartoon({ ...source, frame }), new Promise((ok) => setTimeout(ok, reducedMotion ? 300 : LEAST_MS))]);
      if (!alive.current) return;
      light.stop();
      setPicture(made); setStep('check');
      if (reducedMotion) show.setValue(1);
      else Animated.sequence([
        Animated.timing(show, { toValue: 1, duration: 750, easing: Easing.out(Easing.quad), useNativeDriver: false }),
        Animated.timing(pop, { toValue: 1.07, duration: 150, useNativeDriver: false }),
        Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: false }),
      ]).start();
    } catch (e) {
      light.stop();
      if (alive.current) { setStep('frame'); setError(t('scFail')); }
    }
  };

  const redraw = async (next: TouchUp[]) => {
    setBusy(true); setError(null);
    try {
      const made = await api.cartoon({ ...source, frame, touches: next });
      if (alive.current) { setPicture(made); setTouches(next); }
    } catch { if (alive.current) setError(t('scTouchFail')); }
    finally { if (alive.current) { setBusy(false); setStroke([]); } }
  };
  const redrawRef = useRef(redraw);
  redrawRef.current = redraw;

  const hands = useMemo(() => {
    let start = START, corner: string | null = null, line: [number, number][] = [], from = { x: 0, y: 0 };
    const spot = (e: GestureResponderEvent) => ({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.step === 'frame' || (live.current.step === 'check' && Boolean(live.current.brush) && !live.current.busy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { W: w, H: h, step: at, frame: f } = live.current, p = spot(e);
        from = p;
        if (at === 'frame') {
          start = f;
          const cx = p.x < (f.x + f.w / 2) * w ? 'l' : 'r', cy = p.y < (f.y + f.h / 2) * h ? 't' : 'b';
          const far = Math.hypot(p.x - (cx === 'l' ? f.x : f.x + f.w) * w, p.y - (cy === 't' ? f.y : f.y + f.h) * h);
          const inside = p.x > f.x * w && p.x < (f.x + f.w) * w && p.y > f.y * h && p.y < (f.y + f.h) * h;
          corner = far < 44 || !inside ? cy + cx : null; // near a corner or outside: stretch; inside: move it all
        } else { line = [[clamp(p.x / w, 0, 1), clamp(p.y / h, 0, 1)]]; setStroke(line); }
      },
      onPanResponderMove: (_, g) => {
        const { W: w, H: h, step: at } = live.current;
        if (at === 'check') { line = [...line, [clamp((from.x + g.dx) / w, 0, 1), clamp((from.y + g.dy) / h, 0, 1)]]; setStroke(line); return; }
        const dx = g.dx / w, dy = g.dy / h;
        if (!corner) { setFrame({ ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) }); return; }
        let [x0, y0, x1, y1] = [start.x, start.y, start.x + start.w, start.y + start.h];
        if (corner[1] === 'l') x0 = clamp(x0 + dx, 0, x1 - SMALLEST); else x1 = clamp(x1 + dx, x0 + SMALLEST, 1);
        if (corner[0] === 't') y0 = clamp(y0 + dy, 0, y1 - SMALLEST); else y1 = clamp(y1 + dy, y0 + SMALLEST, 1);
        setFrame({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      },
      onPanResponderRelease: () => {
        const { step: at, brush: kind, r: size, touches: done } = live.current;
        if (at === 'check' && kind && line.length) redrawRef.current([...done, { kind, r: size, points: line }]);
      },
    });
  }, []);

  const resize = (by: number) => setFrame((f) => {
    const w = clamp(f.w * by, SMALLEST, 1), h = clamp(f.h * by, SMALLEST, 1);
    return { x: clamp(f.x + (f.w - w) / 2, 0, 1 - w), y: clamp(f.y + (f.h - h) / 2, 0, 1 - h), w, h };
  });

  const [l, tp, fw, fh] = [frame.x * W, frame.y * H, frame.w * W, frame.h * H];
  const dim = `M0 0H${W}V${H}H0Z M${l} ${tp}V${tp + fh}H${l + fw}V${tp}Z`, c = Math.min(26, fw / 3, fh / 3);
  const corners = [[l, tp, 1, 1], [l + fw, tp, -1, 1], [l, tp + fh, 1, -1], [l + fw, tp + fh, -1, -1]].map(([x, y, a, b]) => `M${x + a * c} ${y}H${x}V${y + b * c}`).join(' ');
  const lead = step === 'frame' ? t('scFrameLead') : step === 'scan' ? t('scScanning') : brush === 'rub' ? t('scRubLead') : brush === 'keep' ? t('scKeepLead') : t('scCheckLead');
  const cell = { flexBasis: compact ? 140 : 160, flexGrow: 1, flexShrink: 1, minWidth: 0 } as const;

  return (
    <View style={{ gap: 14 }} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <Text style={type.body} accessibilityLiveRegion="polite">{lead}</Text>
      {W ? (
        <View {...hands.panHandlers} accessible accessibilityRole="image" accessibilityLabel={step === 'check' ? t('scResult') : t('scPhoto')}
          style={{ width: W, height: H, alignSelf: 'center', borderRadius: 16, overflow: 'hidden', backgroundColor: '#F0E2CB', touchAction: step === 'frame' || brush ? 'none' : 'auto', userSelect: 'none', cursor: step === 'frame' ? 'move' : brush ? 'crosshair' : 'auto' } as object}>
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <Animated.Image source={{ uri }} alt="" style={{ width: W, height: H, opacity: step === 'check' ? show.interpolate({ inputRange: [0, 1], outputRange: [1, brush === 'keep' ? 0.55 : 0.16] }) : 1 }} />
            {step !== 'check' ? (
              <Svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }}>
                <Path d={dim} fill="#1B211D" fillOpacity={step === 'scan' ? 0.6 : 0.46} fillRule="evenodd" />
                <Path d={corners} stroke="#fff" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            ) : null}
            {step === 'scan' && !reducedMotion ? (
              <View style={{ position: 'absolute', left: l, top: tp, width: fw, height: fh, overflow: 'hidden' }}>
                <Animated.View style={{ position: 'absolute', left: 0, right: 0, height: 34, marginTop: -17, justifyContent: 'center', backgroundColor: 'rgba(140,224,190,0.28)', top: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, fh] }) }}>
                  <View style={{ height: 3, backgroundColor: '#C9F5E1' }} />
                </Animated.View>
              </View>
            ) : null}
            {step === 'check' && picture ? (
              <Animated.Image source={{ uri: picture.image }} alt="" style={{ position: 'absolute', left: picture.at.x * W, top: picture.at.y * H, width: picture.at.w * W, height: picture.at.h * H, opacity: show, transform: [{ scale: pop }] }} />
            ) : null}
            {stroke.length ? (
              <Svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }}>
                <Polyline points={[...stroke, stroke.at(-1)!].map(([x, y], i) => `${x * W + (i === stroke.length ? 0.1 : 0)},${y * H}`).join(' ')} fill="none" stroke={brush === 'rub' ? '#C0392B' : '#1F7A55'} strokeOpacity={0.45} strokeWidth={r * long * 2} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            ) : null}
          </View>
        </View>
      ) : <View style={{ height: 200 }} />}
      {error ? <StatusBanner tone="error" title={error} /> : null}

      {step === 'frame' ? <>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={t('scSmaller')} icon="minimize-2" kind="secondary" style={cell} onPress={() => resize(0.86)} />
          <Button label={t('scBigger')} icon="maximize-2" kind="secondary" style={cell} onPress={() => resize(1.16)} />
        </View>
        <Button label={t('scStart')} icon="zap" disabled={!W} onPress={scan} />
        <Button label={t('scOtherPhoto')} kind="tertiary" onPress={onBack} />
      </> : null}
      {step === 'scan' ? <View style={{ minHeight: 60, justifyContent: 'center' }}><Text style={[type.caption, { textAlign: 'center' }]}>{t('scPrivate')}</Text></View> : null}
      {step === 'check' ? <>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={t('scRub')} icon="scissors" kind="secondary" style={cell} selected={brush === 'rub'} onPress={() => setBrush(brush === 'rub' ? null : 'rub')} />
          <Button label={t('scKeep')} icon="edit-2" kind="secondary" style={cell} selected={brush === 'keep'} onPress={() => setBrush(brush === 'keep' ? null : 'keep')} />
        </View>
        {brush || touches.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {brush ? <Button label={t(fine ? 'scBrushBig' : 'scBrushFine')} icon="circle" kind="secondary" style={cell} onPress={() => setFine((x) => !x)} /> : null}
            {touches.length ? <Button label={t('scUndo')} icon="rotate-ccw" kind="secondary" style={cell} disabled={busy} onPress={() => redraw(touches.slice(0, -1))} /> : null}
          </View>
        ) : null}
        <Button label={t('scGood')} icon="check" busy={busy} onPress={() => picture && onDone({ frame, touches, picture })} />
        <Button label={t('scAgain')} kind="tertiary" disabled={busy} onPress={() => { setStep('frame'); setBrush(null); setError(null); }} />
        <Text style={[type.caption, { color: palette.textSecondary }]}>{t('scPrivate')}</Text>
      </> : null}
    </View>
  );
}
