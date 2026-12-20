import type * as Leaflet from 'leaflet';
import { OPENFREEMAP_STYLES } from '../const/basemap';

/**
 * 地図の背景(ベースマップ)。
 *
 * - シンプル / 標準: OpenFreeMap(ベクタータイル)。MapLibre GL で描画し、
 *   プラグイン(maplibre-gl-leaflet)で Leaflet のレイヤーとして重ねる。
 *   ピン・ヒートマップ・勢力図などは、これまでどおり Leaflet の上に描かれる。
 * - 写真: 国土地理院の空中写真(画像タイル)。ステッカーが貼られた場所を探すときに使う。
 *
 * 経緯:
 *  - tile.openstreetmap.fr/hot はフランスの単一サーバーで、日本からは表示が遅かった
 *  - 地理院タイルの淡色地図・標準地図は描き込みが多く見づらかった
 *  - CARTO は2026年9月からAPIキー必須になり、商用では月100万リクエストを超えると有料
 *  → 無料・上限なし・商用可の OpenFreeMap を採用
 *
 * Leaflet は表示中のレイヤーの attribution だけを地図の隅に出すので、
 * 選んでいる背景に必要な出典だけが表示される。
 */

/** OpenFreeMap の利用条件で必須の表示 */
const OPENFREEMAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/** 地理院タイル「写真」で必要な出典(縮尺ごとに元データが異なるため併記が必要) */
const GSI_PHOTO_ATTRIBUTION = [
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
  'データソース: Landsat8画像(GSI,TSIC,GEO Grid/AIST), Landsat8画像(courtesy of the U.S. Geological Survey), 海底地形(GEBCO)',
  'Images on 世界衛星モザイク画像 obtained from site ' +
    '<a href="https://lpdaac.usgs.gov/data_access" target="_blank" rel="noopener">https://lpdaac.usgs.gov/data_access</a> ' +
    'maintained by the NASA Land Processes Distributed Active Archive Center (LP DAAC), ' +
    'USGS/Earth Resources Observation and Science (EROS) Center, Sioux Falls, South Dakota, ' +
    '(Year). Source of image data product.',
  'GRUS画像(© Axelspace)',
].join(' | ');

export type BaseLayerKey = 'positron' | 'liberty' | 'bright' | 'photo';

export const BASE_LAYER_LABELS: Record<BaseLayerKey, string> = {
  positron: 'シンプル',
  liberty: '標準',
  bright: 'ブライト',
  photo: '写真',
};

/**
 * すべての背景で共通の拡大率の範囲。
 *
 * Leaflet の切り替えボタンは、現在の拡大率が背景の範囲外だとその選択肢を無効にする。
 * 以前は OpenFreeMap の背景に上限が無く、地図を20より拡大できてしまい、
 * そこで「写真」(上限20)が選べなくなっていた。全背景を同じ範囲にそろえて、
 * 地図自体もこの範囲を超えて拡大・縮小できないようにする。
 */
export const ZOOM_RANGE = { minZoom: 2, maxZoom: 20 };

/**
 * MapLibre のスタイルシートを、地図を表示するときだけ読み込む。
 * angular.json の styles に入れると最初に読むファイルが大きくなり、
 * ビルドの容量制限(1MB)を超えるため、assets にコピーしたものを後から差し込む。
 */
function ensureMaplibreCss(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('maplibre-gl-css')) return;
  const link = document.createElement('link');
  link.id = 'maplibre-gl-css';
  link.rel = 'stylesheet';
  link.href = 'maplibre-gl.css';
  document.head.appendChild(link);
}

/**
 * 地名を日本語で表示する。
 * スタイルによっては英語やローマ字の名前を優先しているため、
 * 名前を表示している文字レイヤーを「日本語名 → 現地の名前」の順に置き換える。
 * (道路番号や番地など、名前以外を表示しているレイヤーは変えない)
 */
function preferJapaneseLabels(mlMap: any): void {
  const apply = () => {
    try {
      for (const layer of mlMap.getStyle()?.layers ?? []) {
        if (layer.type !== 'symbol') continue;
        const field = mlMap.getLayoutProperty(layer.id, 'text-field');
        if (field && JSON.stringify(field).includes('name')) {
          mlMap.setLayoutProperty(layer.id, 'text-field', [
            'coalesce',
            ['get', 'name:ja'],
            ['get', 'name'],
          ]);
        }
      }
    } catch (error) {
      // 表示が英語のままになるだけなので、地図自体は止めない
      console.warn('地名の日本語化に失敗しました:', error);
    }
  };

  if (mlMap.isStyleLoaded()) {
    apply();
  } else {
    mlMap.once('styledata', apply);
  }
}

async function createBaseLayers(L: typeof Leaflet): Promise<Record<BaseLayerKey, Leaflet.Layer>> {
  ensureMaplibreCss();
  // MapLibre は大きいので、地図を表示するときだけ読み込む
  const { maplibreGL } = await import('@maplibre/maplibre-gl-leaflet');

  const vectorLayer = (style: string): Leaflet.Layer => {
    const layer = maplibreGL({
      style,
      ...ZOOM_RANGE,
      attribution: OPENFREEMAP_ATTRIBUTION,
      // 出典は Leaflet 側でまとめて表示するので、MapLibre 側の表示は出さない
      attributionControl: false,
    } as any);
    // 背景を切り替えるたびに MapLibre の地図が作り直されるので、そのたびに日本語化する
    layer.on('add', () => preferJapaneseLabels((layer as any).getMaplibreMap()));
    return layer;
  };

  return {
    positron: vectorLayer(OPENFREEMAP_STYLES.positron),
    liberty: vectorLayer(OPENFREEMAP_STYLES.liberty),
    bright: vectorLayer(OPENFREEMAP_STYLES.bright),
    photo: L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', {
      ...ZOOM_RANGE,
      attribution: GSI_PHOTO_ATTRIBUTION,
      // 写真は18までしか無いので、19〜20は18の画像を拡大して表示する
      maxNativeZoom: 18,
    }),
  };
}

/**
 * 地図に背景を追加する。
 * @param options.initial 最初に表示する背景(既定: シンプル)
 * @param options.switcher 背景を切り替えるボタンの位置。省略するとボタンを出さない
 */
export async function addBaseLayers(
  L: typeof Leaflet,
  map: Leaflet.Map,
  options: { initial?: BaseLayerKey; switcher?: Leaflet.ControlPosition } = {}
): Promise<Record<BaseLayerKey, Leaflet.Layer>> {
  const layers = await createBaseLayers(L);
  layers[options.initial ?? 'positron'].addTo(map);

  if (options.switcher) {
    L.control
      .layers(
        {
          [BASE_LAYER_LABELS.positron]: layers.positron,
          [BASE_LAYER_LABELS.liberty]: layers.liberty,
          [BASE_LAYER_LABELS.bright]: layers.bright,
          [BASE_LAYER_LABELS.photo]: layers.photo,
        },
        undefined,
        { position: options.switcher }
      )
      .addTo(map);
  }

  return layers;
}
