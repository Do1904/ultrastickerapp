import type * as Leaflet from 'leaflet';
import { clubMap, leagueMap } from '../const/clubMaps';

/**
 * 地図のマーカー「ステッカー+画びょう」(デザイン案 G3)。
 *
 *  - 丸いステッカー: 白いふち、クラブカラー2色の斜め分割、めくれた角
 *  - 右上の丸いバッジ: クラブが所属するリーグの国の国旗
 *  - 細い針と先端の影: 針の先端がちょうど投稿位置を指す
 *
 * 白いふち + 細く暗い外枠で、白や黄色が主体のクラブでも、
 * 明るい背景・写真の背景のどちらでも輪郭が分かるようにしている。
 *
 * 国旗について: 「どの国のリーグか」を示す説明的な使い方で、アプリの目印(商標)としては使わない。
 * 国の紋章は使わない(スペイン・ポルトガルは紋章を除いた図柄にしている)。
 */

/** 画像の大きさ(px)。針の先端が [20, 51] に来る */
const WIDTH = 40;
const HEIGHT = 53;
const ANCHOR: [number, number] = [20, 51];

/** 色が未設定・不正なクラブに使う予備の色 */
const FALLBACK_COLOR1 = '#9aa0a6';
const FALLBACK_COLOR2 = '#e3e5e8';

/** 外枠の色(半透明の黒) */
const OUTLINE = 'fill="#000" fill-opacity="0.45"';

/** countryId → 国旗の種類 */
const COUNTRY_FLAG: Record<number, string> = {
  1: 'en', // England
  2: 'de', // Germany
  3: 'es', // Spain
  4: 'it', // Italy
  5: 'fr', // France
  6: 'pt', // Portugal
  7: 'nl', // Netherlands
  8: 'sc', // Scotland
  9: 'be', // Belgium
  10: 'tr', // Turkey
};

/** SVG に埋め込む前に、色が安全な形式(#RGB / #RRGGBB など)か確かめる */
function safeColor(color: string | undefined | null, fallback: string): string {
  return color && /^#[0-9a-fA-F]{3,8}$/.test(color.trim()) ? color.trim() : fallback;
}

/** 横縞の旗(上から順に) */
function hStripes(x: number, y: number, s: number, colors: string[], ratios?: number[]): string {
  const rs = ratios ?? colors.map(() => 1);
  const total = rs.reduce((a, b) => a + b, 0);
  let cy = y;
  return colors
    .map((c, i) => {
      const h = (s * rs[i]) / total;
      const rect = `<rect x="${x}" y="${cy}" width="${s}" height="${h + 0.05}" fill="${c}"/>`;
      cy += h;
      return rect;
    })
    .join('');
}

/** 縦縞の旗(左から順に) */
function vStripes(x: number, y: number, s: number, colors: string[], ratios?: number[]): string {
  const rs = ratios ?? colors.map(() => 1);
  const total = rs.reduce((a, b) => a + b, 0);
  let cx = x;
  return colors
    .map((c, i) => {
      const w = (s * rs[i]) / total;
      const rect = `<rect x="${cx}" y="${y}" width="${w + 0.05}" height="${s}" fill="${c}"/>`;
      cx += w;
      return rect;
    })
    .join('');
}

/** 5角の星の頂点 */
function starPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.4;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** (x, y) を左上とする s×s の正方形に国旗を描く。丸く切り抜くのは呼び出し側 */
function flagSvg(kind: string | undefined, x: number, y: number, s: number): string {
  switch (kind) {
    case 'de':
      return hStripes(x, y, s, ['#000000', '#DD0000', '#FFCE00']);
    case 'nl':
      return hStripes(x, y, s, ['#AE1C28', '#FFFFFF', '#21468B']);
    case 'es':
      return hStripes(x, y, s, ['#AA151B', '#F1BF00', '#AA151B'], [1, 2, 1]);
    case 'it':
      return vStripes(x, y, s, ['#009246', '#FFFFFF', '#CE2B37']);
    case 'fr':
      return vStripes(x, y, s, ['#0055A4', '#FFFFFF', '#EF4135']);
    case 'be':
      return vStripes(x, y, s, ['#000000', '#FDDA24', '#EF3340']);
    case 'pt':
      return vStripes(x, y, s, ['#006600', '#FF0000'], [2, 3]);
    case 'en': {
      const w = s * 0.22;
      return (
        `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="#FFFFFF"/>` +
        `<rect x="${x + s / 2 - w / 2}" y="${y}" width="${w}" height="${s}" fill="#CE1124"/>` +
        `<rect x="${x}" y="${y + s / 2 - w / 2}" width="${s}" height="${w}" fill="#CE1124"/>`
      );
    }
    case 'sc':
      return (
        `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="#005EB8"/>` +
        `<path d="M${x} ${y} L${x + s} ${y + s} M${x + s} ${y} L${x} ${y + s}" stroke="#FFFFFF" stroke-width="${s * 0.18}"/>`
      );
    case 'tr':
      return (
        `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="#E30A17"/>` +
        `<circle cx="${x + s * 0.42}" cy="${y + s * 0.5}" r="${s * 0.25}" fill="#FFFFFF"/>` +
        `<circle cx="${x + s * 0.48}" cy="${y + s * 0.5}" r="${s * 0.2}" fill="#E30A17"/>` +
        `<polygon points="${starPoints(x + s * 0.7, y + s * 0.5, s * 0.11)}" fill="#FFFFFF"/>`
      );
    default:
      return `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="#C4C4C4"/>`;
  }
}

/**
 * マーカーのSVG文字列を作る。
 * data URL の画像として使うので、clipPath の id は画像ごとに独立しており、他と衝突しない。
 */
export function stickerPinSvg(color1: string, color2: string, countryId?: number): string {
  const c1 = safeColor(color1, FALLBACK_COLOR1);
  const c2 = safeColor(color2, FALLBACK_COLOR2);
  const flag = flagSvg(countryId !== undefined ? COUNTRY_FLAG[countryId] : undefined, 27, 1.5, 10);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<defs>` +
    `<clipPath id="h"><circle cx="20" cy="18" r="13"/></clipPath>` +
    `<clipPath id="f"><circle cx="32" cy="6.5" r="5"/></clipPath>` +
    `</defs>` +
    `<g transform="translate(0,1)">` +
    // 針の先端の影(刺さっている位置)
    `<ellipse cx="20" cy="50.2" rx="3.2" ry="1.4" fill="#000" fill-opacity="0.38"/>` +
    // 針: 外枠 → 白いふち → 金属色
    `<line x1="20" y1="33" x2="20" y2="50" stroke="#000" stroke-opacity="0.45" stroke-width="3.6" stroke-linecap="round"/>` +
    `<line x1="20" y1="33" x2="20" y2="50" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>` +
    `<line x1="20" y1="33" x2="20" y2="50" stroke="#7B8088" stroke-width="1.2" stroke-linecap="round"/>` +
    // ステッカー: 外枠 → 白いふち → クラブカラーの斜め分割
    `<circle cx="20" cy="18" r="17.2" ${OUTLINE}/>` +
    `<circle cx="20" cy="18" r="16.4" fill="#FFFFFF"/>` +
    `<rect x="0" y="0" width="40" height="40" fill="${c2}" clip-path="url(#h)"/>` +
    `<path d="M0 0 L40 0 L0 40 Z" fill="${c1}" clip-path="url(#h)"/>` +
    `<circle cx="20" cy="18" r="13" fill="none" stroke="#000" stroke-opacity="0.12" stroke-width="0.8"/>` +
    // めくれた角
    `<path d="M26.5 30.5 L32.5 24.5 L27.9 25.9 Z" fill="#D6D3CC"/>` +
    `<path d="M26.5 30.5 L32.5 24.5" stroke="#000" stroke-opacity="0.25" stroke-width="0.6"/>` +
    // 国旗のバッジ
    `<circle cx="32" cy="6.5" r="6.6" ${OUTLINE}/>` +
    `<circle cx="32" cy="6.5" r="6.1" fill="#FFFFFF"/>` +
    `<g clip-path="url(#f)">${flag}</g>` +
    `<circle cx="32" cy="6.5" r="5" fill="none" stroke="#000" stroke-opacity="0.2" stroke-width="0.6"/>` +
    `</g>` +
    `</svg>`
  );
}

/**
 * 投稿用ピン(地図上で「ここに投稿」する位置を示す)。
 * クラブのピンと同じ形・大きさで、黒地に白いプラス。ヘッダーの「+ 投稿する」と同じ黒にして、
 * 「投稿のための仮のピン」だと分かるようにしている。
 */
export function draftPinSvg(): string {
  return plainPinSvg(
    `<path d="M20 11.5V24.5M13.5 18H26.5" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`
  );
}

/**
 * 地名検索の結果を示すピン。投稿用ピンと同じ形で、中は黒丸だけ。
 * 投稿用ピンと区別しやすいよう、8割の大きさで表示する(searchPinIcon)。
 */
export function searchPinSvg(): string {
  return plainPinSvg('');
}

/** 黒い丸のステッカー + 針(投稿用ピン・検索結果ピンの共通部分)。inner は黒丸の上に重ねる図形 */
function plainPinSvg(inner: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<g transform="translate(0,1)">` +
    `<ellipse cx="20" cy="50.2" rx="3.2" ry="1.4" fill="#000" fill-opacity="0.38"/>` +
    `<line x1="20" y1="33" x2="20" y2="50" stroke="#000" stroke-opacity="0.45" stroke-width="3.6" stroke-linecap="round"/>` +
    `<line x1="20" y1="33" x2="20" y2="50" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>` +
    `<line x1="20" y1="33" x2="20" y2="50" stroke="#7B8088" stroke-width="1.2" stroke-linecap="round"/>` +
    `<circle cx="20" cy="18" r="17.2" ${OUTLINE}/>` +
    `<circle cx="20" cy="18" r="16.4" fill="#FFFFFF"/>` +
    `<circle cx="20" cy="18" r="13" fill="#111114"/>` +
    inner +
    `</g>` +
    `</svg>`
  );
}

let draftIcon: Leaflet.Icon | null = null;

export function draftPinIcon(L: typeof Leaflet): Leaflet.Icon {
  if (!draftIcon) {
    draftIcon = L.icon({
      iconUrl: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(draftPinSvg()),
      iconSize: [WIDTH, HEIGHT],
      iconAnchor: ANCHOR,
    });
  }
  return draftIcon;
}

/** 検索結果ピンの表示倍率(投稿用ピンより小さくして区別する) */
const SEARCH_PIN_SCALE = 0.8;

let searchIcon: Leaflet.Icon | null = null;

export function searchPinIcon(L: typeof Leaflet): Leaflet.Icon {
  if (!searchIcon) {
    searchIcon = L.icon({
      iconUrl: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(searchPinSvg()),
      iconSize: [WIDTH * SEARCH_PIN_SCALE, HEIGHT * SEARCH_PIN_SCALE],
      // 縮小しても針の先端が検索した地点を指すよう、位置も同じ倍率で縮める
      iconAnchor: [ANCHOR[0] * SEARCH_PIN_SCALE, ANCHOR[1] * SEARCH_PIN_SCALE],
      popupAnchor: [0, -HEIGHT * SEARCH_PIN_SCALE + 4],
    });
  }
  return searchIcon;
}

// ================= クラスター(近くのピンをまとめた丸) =================

/** 色の明るさ(0=黒〜1=白)。#RGB / #RRGGBB を想定 */
function luminance(hex: string): number {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * リングに使うクラブの色。基本は1色目だが、白に近い場合(Fulham など)は
 * 白いリングの上で見えなくなるので2色目を使う。
 */
export function ringColorOfClub(clubId: number): string {
  const club = clubMap.get(clubId);
  const c1 = safeColor(club?.color1, FALLBACK_COLOR1);
  const c2 = safeColor(club?.color2, FALLBACK_COLOR2);
  return luminance(c1) > 0.9 && luminance(c2) <= 0.9 ? c2 : c1;
}

/** リングを色分けするクラブの上限(これより下位は「その他」) */
export const CLUSTER_TOP_N = 5;
/** リングに色を付ける最低の割合(これ未満のクラブは「その他」) */
const CLUSTER_MIN_SHARE = 0.1;
/** 「その他」の色 */
const OTHERS_COLOR = '#B8BCC2';

/** クラスター内のクラブごとの件数(多い順) */
export function clusterBreakdown(clubIds: number[]): [clubId: number, count: number][] {
  const counts = new Map<number, number>();
  for (const id of clubIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * クラスターのアイコン(デザイン案 C2: クラブ色のリング)。
 * まとめたピンの件数を中央に、外周のリングを含まれるクラブの割合で塗り分ける。
 * 地図を引いて見たとき「このあたりはどのクラブが多いか」が分かるようにするため。
 * 色が増えすぎないよう、上位5クラブ(かつ1割以上)だけ色を付け、残りはグレーの「その他」にまとめる。
 *
 * @param clubIds まとめられた各ピンの clubId(ピン1本につき1つ)
 */
export function clusterIcon(L: typeof Leaflet, clubIds: number[]): Leaflet.Icon {
  const n = clubIds.length;

  // 上位クラブ + 「その他」の区間にまとめる
  const shares: [color: string, count: number][] = [];
  let others = 0;
  clusterBreakdown(clubIds).forEach(([clubId, count], i) => {
    if (i < CLUSTER_TOP_N && count / n >= CLUSTER_MIN_SHARE) shares.push([ringColorOfClub(clubId), count]);
    else others += count;
  });
  if (others > 0) shares.push([OTHERS_COLOR, others]);

  // 件数が多いほど大きく
  const r = n < 10 ? 19 : n < 50 ? 24 : 30;
  const size = r * 2 + 16;
  const c = size / 2;
  const ringR = r - 4;
  const circumference = 2 * Math.PI * ringR;

  let offset = 0;
  const segments = shares
    .map(([color, count]) => {
      const len = (circumference * count) / n;
      // 区間の間に1pxの隙間を空けて、隣り合う色の境目を分かりやすくする(1区間だけなら隙間なし)
      const gap = shares.length > 1 ? 1 : 0;
      const seg =
        `<circle cx="${c}" cy="${c}" r="${ringR}" fill="none" stroke="${color}" stroke-width="7" ` +
        `stroke-dasharray="${Math.max(len - gap, 0.5).toFixed(2)} ${(circumference - len + gap).toFixed(2)}" ` +
        `stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>`;
      offset += len;
      return seg;
    })
    .join('');

  const fontSize = r > 24 ? 16 : r > 19 ? 14 : 13;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    // 外枠 → 白いふち
    `<circle cx="${c}" cy="${c}" r="${r + 2.6}" ${OUTLINE}/>` +
    `<circle cx="${c}" cy="${c}" r="${r + 1.8}" fill="#FFFFFF"/>` +
    // クラブ色のリング
    segments +
    // 白いクラブ色(Fulhamなど)の区間も見えるよう、リングの内側と外側に細い線を引く
    `<circle cx="${c}" cy="${c}" r="${ringR + 3.5}" fill="none" stroke="#000" stroke-opacity="0.22" stroke-width="0.8"/>` +
    `<circle cx="${c}" cy="${c}" r="${ringR - 3.5}" fill="#FFFFFF" stroke="#000" stroke-opacity="0.22" stroke-width="0.8"/>` +
    // 件数
    `<text x="${c}" y="${c + fontSize * 0.35}" font-size="${fontSize}" font-weight="600" fill="#111114" ` +
    `text-anchor="middle" font-family="-apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif">${n}</text>` +
    `</svg>`;

  return L.icon({
    iconUrl: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
    iconSize: [size, size],
    iconAnchor: [c, c], // 丸の中心がまとめた範囲の中心
    className: 'sticker-cluster',
  });
}

/** clubId → 所属リーグの国(countryId) */
function countryIdOfClub(clubId: number): number | undefined {
  const club = clubMap.get(clubId);
  if (!club) return undefined;
  return leagueMap.get(club.leagueId)?.countryId;
}

/** クラブごとにアイコンを使い回す(ピンごとにSVGを作り直さない) */
const iconCache = new Map<number, Leaflet.Icon>();

/**
 * クラブのマーカーアイコンを返す。
 * 色は引数で渡されたもの(APIの値)を優先し、無ければクラブマスタの値を使う。
 */
export function stickerPinIcon(
  L: typeof Leaflet,
  clubId: number,
  colors?: { color1?: string; color2?: string }
): Leaflet.Icon {
  const cached = iconCache.get(clubId);
  if (cached) return cached;

  const master = clubMap.get(clubId);
  const svg = stickerPinSvg(
    colors?.color1 || master?.color1 || '',
    colors?.color2 || master?.color2 || '',
    countryIdOfClub(clubId)
  );

  const icon = L.icon({
    iconUrl: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
    iconSize: [WIDTH, HEIGHT],
    // 針の先端を投稿位置に合わせる(これがずれると、拡大縮小でピンが動いて見える)
    iconAnchor: ANCHOR,
    popupAnchor: [0, -HEIGHT + 4],
  });
  iconCache.set(clubId, icon);
  return icon;
}
