/**
 * heic-convert は型定義を同梱していないため、使う範囲だけ宣言する。
 * https://github.com/catdad-experiments/heic-convert
 */
declare module "heic-convert" {
  interface ConvertOptions {
    buffer: Buffer | Uint8Array | ArrayBuffer;
    format: "JPEG" | "PNG";
    /** 0〜1。JPEG のときのみ有効 */
    quality?: number;
  }

  function convert(options: ConvertOptions): Promise<ArrayBuffer>;

  export default convert;
}
