// ヘルプ: 操作方法と実装の説明（日英）。
import { useEffect } from 'react';
import { useLab } from '../app/store.ts';
import { useT, type DictKey } from '../i18n/i18n.ts';

const KEYS: Array<[DictKey | string, DictKey]> = [
  ['help.k1', 'help.v1'],
  ['help.k2', 'help.v2'],
  ['help.k3', 'help.v3'],
  ['help.k4', 'help.v4'],
  ['Space', 'help.v5'],
  ['R', 'help.v6'],
  ['N', 'help.v7'],
  ['D', 'help.v8'],
  ['W', 'help.v9'],
  ['Esc', 'help.v10'],
];

export function HelpDialog() {
  const { t } = useT();
  const close = () => useLab.setState({ helpOpen: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="overlay-full" style={{ zIndex: 50 }} onClick={close} data-testid="help-dialog">
      <div className="card wide" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(e) => e.stopPropagation()}>
        <div className="card-band">OPERATION MANUAL</div>
        <h2 className="jp-big" id="help-title">{t('help.title')}</h2>
        <table className="keys">
          <tbody>
            {KEYS.map(([k, v]) => (
              <tr key={v}><th>{k.startsWith('help.') ? t(k as DictKey) : <kbd>{k}</kbd>}</th><td>{t(v)}</td></tr>
            ))}
          </tbody>
        </table>
        <p>{t('help.p1')}</p>
        <p>{t('help.p2')}</p>
        <p className="small">{t('help.p3')}</p>
        <div className="act-row"><button className="act" onClick={close} autoFocus>{t('help.close')}</button></div>
      </div>
    </div>
  );
}
