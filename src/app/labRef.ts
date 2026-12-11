// UIから現在の Lab インスタンスへアクセスするための参照。
import type { Lab } from '../lab/Lab.ts';

export const labRef: { current: Lab | null } = { current: null };
