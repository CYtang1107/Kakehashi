import { PIECES, keptIn, pick, type Home, type Item, type KeptHow, type Piece } from '@kakehashi/shared';
import { useI18n } from './i18n';

// Where an item is kept, in words: "On the shelf", "In a drawer of the chest", "On the floor".
export function useKept() {
  const { t, lang } = useI18n();
  const pieceName = (p: Piece) => pick(lang, PIECES[p.kind].name, PIECES[p.kind].nameJa);
  const inPiece = (p: Piece, how: KeptHow) => t(how === 'on' ? 'keptOn' : how === 'in' ? 'keptIn' : 'keptDrawer', { piece: pieceName(p) });
  const where = (home: Pick<Home, 'furniture'>, item: Pick<Item, 'kept'>) => {
    const at = keptIn(home.furniture, item);
    return at ? inPiece(at.piece, at.slot.how) : t('keptFloor');
  };
  return { pieceName, inPiece, where };
}
