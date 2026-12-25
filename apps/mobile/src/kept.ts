import { PIECES, keptIn, pick, pieceNumber, type Home, type Item, type KeptHow, type Piece } from '@kakehashi/shared';
import { useData } from './data';
import { useI18n } from './i18n';

// Where an item is kept, in words: "On the shelf", "In a drawer of the chest", "On the floor". A piece the family
// has named goes by that name; two of a kind in one room are numbered.
export function useKept() {
  const { t, lang } = useI18n();
  const pieces = useData().data?.home.furniture ?? [];
  const pieceName = (p: Piece) => { const n = pieceNumber(pieces, p); return p.name ?? `${pick(lang, PIECES[p.kind].name, PIECES[p.kind].nameJa)}${n ? ` ${n}` : ''}`; };
  const inPiece = (p: Piece, how: KeptHow) => {
    const own = Boolean(p.name) || pieceNumber(pieces, p) > 0; // "On Father's bookshelf", but "On the shelf"
    return t(how === 'on' ? (own ? 'keptOnOwn' : 'keptOn') : how === 'in' ? (own ? 'keptInOwn' : 'keptIn') : own ? 'keptDrawerOwn' : 'keptDrawer', { piece: pieceName(p) });
  };
  const where = (home: Pick<Home, 'furniture'>, item: Pick<Item, 'kept'>) => {
    const at = keptIn(home.furniture, item);
    return at ? inPiece(at.piece, at.slot.how) : t('keptFloor');
  };
  return { pieceName, inPiece, where };
}
