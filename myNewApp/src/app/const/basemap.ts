/**
 * 地図の背景(ベースマップ)の配信元。
 *
 * OpenFreeMap: https://openfreemap.org/
 *  - 無料・利用回数の上限なし・APIキー不要・商用利用可(公式に明記)
 *  - 出典の表示が必須(base-layers.ts の OPENFREEMAP_ATTRIBUTION)
 *  - 個人運営で SLA(稼働保証)は無い。止まった場合は、同じ仕組みを自前で配信できる
 *    (配信の仕組みと地図データが公開されている)。そのときはこの URL を差し替える。
 */
export const OPENFREEMAP_STYLES = {
  /** 描き込みが少なく、ピンやヒートマップを重ねても見やすい */
  positron: 'https://tiles.openfreemap.org/styles/positron',
  /** 道路や地名が読みやすい標準的な地図 */
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  /** 色がはっきりした地図。道路の種類や緑地が見分けやすい */
  bright: 'https://tiles.openfreemap.org/styles/bright',
} as const;
