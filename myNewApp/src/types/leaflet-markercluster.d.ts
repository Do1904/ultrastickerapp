/**
 * Leaflet.markercluster(v1.5系)は、読み込むとグローバルの L に markerClusterGroup を追加する作り。
 * このアプリでは読み込み(副作用)のためだけに import するので、型は宣言だけで足りる。
 * 使い方は map.component.ts の loadClusterPlugin() を参照。
 */
declare module 'leaflet.markercluster';
