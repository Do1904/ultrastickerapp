// heic-convert の型定義。ts-node は tsconfig の include にある .d.ts を自動では読まないため、
// ここで明示的に読み込む(これが無いとサーバー起動時に型エラーで落ちる)。
/// <reference path="../types/heic-convert.d.ts" />

/**
 * HEIC(iPhoneの標準写真形式)対応。
 *
 * sharp の既定バイナリには HEVC デコーダー(libde265)が含まれておらず、
 * HEVC圧縮のHEICを読めない(特許ライセンスの都合で同梱されていない)。
 * そのため HEIC を検出したら、純JavaScriptの heic-convert で一度 JPEG に変換し、
 * その結果を通常の sharp パイプラインへ渡す。
 *
 * 変換後の JPEG はその後 sharp で再エンコードされるので、
 * EXIF除去・縮小・UUID名での保存といった安全対策はHEICにもそのまま効く。
 */

/** HEVC圧縮のHEIF系ファイルで使われる ftyp ブランド */
const HEIC_BRANDS = new Set([
  "heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1",
]);

/** AVIF は sharp が直接読めるので、HEIC扱いしない */
const AVIF_BRANDS = new Set(["avif", "avis"]);

/**
 * バイト列の先頭(ftypボックス)を見て、HEVC圧縮のHEICかどうかを判定する。
 * ファイル名やMIMEタイプは偽装できるので使わない。
 */
export function isHeic(buffer: Buffer): boolean {
  if (buffer.length < 16) return false;
  if (buffer.toString("ascii", 4, 8) !== "ftyp") return false;

  const boxSize = buffer.readUInt32BE(0);
  const end = Math.min(boxSize, buffer.length);

  const brands = [buffer.toString("ascii", 8, 12)];
  // 先頭16バイト以降は互換ブランドの並び(4バイトずつ)
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    brands.push(buffer.toString("ascii", offset, offset + 4));
  }

  // mif1 は HEIC と AVIF の両方で使われる汎用ブランド。AVIF が含まれていればAVIFとみなす
  if (brands.some((b) => AVIF_BRANDS.has(b))) return false;

  return brands.some((b) => HEIC_BRANDS.has(b));
}

/**
 * HEIC を JPEG に変換する。品質は後段の sharp で最終調整するので高めにしておく。
 *
 * heic-convert はHEICが来たときだけ読み込む。起動時に読み込む形にすると、
 * パッケージが未インストールの環境ではサーバー自体が起動しなくなるため。
 */
export async function convertHeicToJpeg(buffer: Buffer): Promise<Buffer> {
  const { default: convert } = await import("heic-convert");
  const output = await convert({ buffer, format: "JPEG", quality: 0.92 });
  // 戻り値が ArrayBuffer でも Buffer でも同じ扱いにする
  return Buffer.from(new Uint8Array(output));
}
