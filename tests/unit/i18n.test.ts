import { describe, expect, it } from 'vitest';
import { actionLabel, EXPERIMENT_TEXT, MATERIAL_TEXT, SHAPE_TEXT, tr, translate, type DictKey } from '../../src/i18n/i18n.ts';
import { EXPERIMENTS } from '../../src/experiments/experiments.ts';
import { MATERIAL_PRESETS } from '../../src/physics/core/params.ts';
import { SHAPE_LABELS } from '../../src/physics/mesh/shapes.ts';

describe('表示言語の辞書', () => {
  it('全実験・形状・材質に日英の表示名がある', () => {
    for (const e of EXPERIMENTS) {
      const t = EXPERIMENT_TEXT[e.id];
      expect(t, e.id).toBeDefined();
      for (const v of [t!.ja, t!.en, t!.test, t!.hintJa, t!.hintEn]) expect(v.length).toBeGreaterThan(0);
    }
    for (const k of Object.keys(SHAPE_LABELS)) expect(SHAPE_TEXT[k]?.ja && SHAPE_TEXT[k]?.en, k).toBeTruthy();
    for (const k of Object.keys(MATERIAL_PRESETS)) expect(MATERIAL_TEXT[k]?.ja && MATERIAL_TEXT[k]?.en, k).toBeTruthy();
  });
  it('キーで日英を引ける', () => {
    expect(translate('ja', 'state.live' as DictKey)).toBe('実行中');
    expect(translate('en', 'state.live' as DictKey)).toBe('RUNNING');
  });
  it('実験の局面・読み値を英→日に変換する', () => {
    expect(tr('ja', 'HOLDING')).toBe('保持');
    expect(tr('ja', 'DROP h=0.75 m')).toBe('落下 h=0.75 m');
    expect(tr('ja', 'SQUASHED 30%')).toBe('潰れ 30%');
    expect(tr('ja', 'Plate gap')).toBe('プレート間隔');
    expect(tr('en', 'HOLDING')).toBe('HOLDING');
  });
  it('Lab の日本語メッセージを英訳する（未知の文はそのまま）', () => {
    expect(tr('en', 'NEDO: 四面体の 30% が反転したため停止しました（大変形による破綻）。')).toBe('NEDO: stopped because 30% of tets inverted (breakdown under large deformation).');
    expect(tr('en', 'XPBD CPU モード（NeDO は無効）')).toBe('XPBD CPU mode (NeDO disabled)');
    expect(tr('en', 'unknown text')).toBe('unknown text');
    expect(tr('ja', 'NEDO: 四面体の 30% が反転したため停止しました（大変形による破綻）。')).toContain('反転');
  });
  it('実験操作ボタンの表示名', () => {
    expect(actionLabel('ja', 'start', 'twist')).toBe('ねじる');
    expect(actionLabel('en', 'start', 'recovery')).toBe('START');
    expect(actionLabel('ja', 'press', 'press')).toBe('圧縮する');
  });
});
