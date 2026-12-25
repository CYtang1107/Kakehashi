import { useLayoutEffect, useState } from 'react';
import { Platform, useWindowDimensions, type View } from 'react-native';
import { stageHeight } from './responsive';

// The height for the one large picture on a page, so that all of its card is in view without scrolling. On the web
// it is measured: the visible part of the page, less what the page has above the picture and the card has below it.
export function useStageHeight() {
  const { height } = useWindowDimensions();
  const [stage, setStage] = useState<View | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const node = stage as unknown as HTMLElement | null, card = node?.parentElement;
    if (Platform.OS !== 'web' || !node || !card) return;
    let page: HTMLElement | null = card;
    while (page && !/auto|scroll/.test(getComputedStyle(page).overflowY)) page = page.parentElement;
    if (!page) return;
    const view = page;
    const measure = () => {
      if (!view.clientHeight) return; // a page that is not showing has no height
      const at = node.getBoundingClientRect(), above = at.top - view.getBoundingClientRect().top + view.scrollTop;
      setRoom(Math.floor(view.clientHeight - above - (card.getBoundingClientRect().bottom - at.bottom)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(view);
    if (view.firstElementChild) watch.observe(view.firstElementChild);
    return () => watch.disconnect();
  }, [stage]);
  return { ref: setStage, height: stageHeight(room ?? height * 0.62) };
}
