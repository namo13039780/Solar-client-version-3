// Interactive 3D preview: rotate/zoom, idle, walk and the skin's own capture effect.
import { useEffect, useRef, useState } from 'react';
import { BoardScene } from '../three/BoardScene.ts';
import { useStore } from '../store.tsx';
import { SKIN_BY_ID, DEFAULT_LOADOUT, type Loadout } from '../../../shared/catalog.ts';
import { t } from '../i18n/index.ts';
import { Btn } from './kit.tsx';

export function SkinPreview({ skinId }: { skinId: string }) {
  const { settings } = useStore();
  const el = useRef<HTMLDivElement>(null);
  const sc = useRef<BoardScene | null>(null);
  const [busy, setBusy] = useState(false);
  const skin = SKIN_BY_ID[skinId];

  const reset = () => {
    const s = sc.current!;
    const lo: Loadout = { ...DEFAULT_LOADOUT, [skin.role]: skin.id };
    s.loadPieces([{ sq: 'd4', color: 'w', role: skin.role }], { w: lo, b: DEFAULT_LOADOUT });
    s.setHighlights({});
  };

  useEffect(() => {
    const s = new BoardScene(el.current!, { ...settings, cinematicCamera: false });
    sc.current = s;
    if (import.meta.env.DEV) (window as unknown as { __preview: BoardScene }).__preview = s;
    s.setTheme(skin.collectionId);
    reset();
    s.focusOn('d4', 3.4);
    return () => { s.dispose(); sc.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skinId]);

  const run = async (kind: 'walk' | 'capture') => {
    const s = sc.current;
    if (!s || busy) return;
    setBusy(true);
    reset();
    const lo: Loadout = { ...DEFAULT_LOADOUT, [skin.role]: skin.id };
    if (kind === 'capture') {
      s.loadPieces([{ sq: 'd4', color: 'w', role: skin.role }, { sq: 'd6', color: 'b', role: 'p' }], { w: lo, b: DEFAULT_LOADOUT });
      await s.playMove({ from: 'd4', to: 'd6', color: 'w', piece: skin.role, captured: 'p', capturedSquare: 'd6' });
      await new Promise((r) => setTimeout(r, 500));
      await s.playMove({ from: 'd6', to: 'd4', color: 'w', piece: skin.role });
    } else {
      await s.playMove({ from: 'd4', to: skin.role === 'n' ? 'e6' : 'd6', color: 'w', piece: skin.role });
      await s.playMove({ from: skin.role === 'n' ? 'e6' : 'd6', to: 'd4', color: 'w', piece: skin.role });
    }
    setBusy(false);
  };

  return (
    <div className="skin-preview">
      <div className="sp-canvas" ref={el} />
      <p className="muted small center">{t('rotateHint')}</p>
      <div className="row center">
        <Btn variant="ghost" disabled={busy} onClick={reset}>{t('previewIdle')}</Btn>
        <Btn variant="ghost" disabled={busy} onClick={() => run('walk')}>{t('previewWalk')}</Btn>
        <Btn disabled={busy} onClick={() => run('capture')}>✦ {t('previewCapture')}</Btn>
      </div>
    </div>
  );
}
