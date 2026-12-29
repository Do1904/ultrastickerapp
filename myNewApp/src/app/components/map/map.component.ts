import { AfterViewInit, Component, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type * as Leaflet from 'leaflet';

import { LocationService, AddressSearchResult, LocationError } from '../../service/location.service';
import { MapService } from '../../service/map.service';
import {
  StatsService,
  ClubStat,
  RankingEntry,
  PrefectureStat,
} from '../../service/stats.service';
import { Pin, PinFilter } from '../../model/pin';
import { MarkerDetailPanelComponent } from './marker-detail-panel/marker-detail-panel.component';
import {
  stickerPinIcon,
  draftPinIcon,
  searchPinIcon,
  clusterIcon,
  clusterBreakdown,
  ringColorOfClub,
  CLUSTER_TOP_N,
} from '../../util/marker-icon';
import { Router } from '@angular/router';
import { createHeatLayer } from '../../util/heat-layer';
import { clubsOfLeague, leaguesOfCountry, selectableCountries } from '../../util/club-cascade';
import { clubMap, leagueMap, countryMap } from '../../const/clubMaps';
import { Club, League } from '../../model/football';
import { addBaseLayers, ZOOM_RANGE } from '../../util/base-layers';

type LayerMode = 'markers' | 'heat' | 'territory';
type TerritoryScope = 'area' | 'prefecture';

/** 日本全体が収まる初期表示 */
const JAPAN_CENTER: [number, number] = [36.5, 137.0];
const JAPAN_ZOOM = 5;

@Component({
    selector: 'app-map',
    imports: [
        CommonModule,
        FormsModule,
        MatFormFieldModule,
        MatSelectModule,
        MatInputModule,
        MatButtonModule,
        MatIconModule,
        MarkerDetailPanelComponent,
    ],
    templateUrl: './map.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './map.component.css'
})
export class MapComponent implements AfterViewInit, OnDestroy {
  private map!: Leaflet.Map;
  private L!: typeof Leaflet;

  // ---- レイヤー ----
  private markerLayer: Leaflet.LayerGroup | null = null;
  private heatLayer: any = null;
  private territoryLayer: Leaflet.LayerGroup | null = null;
  private prefectureLayer: Leaflet.GeoJSON | null = null;
  private searchMarker: Leaflet.Marker | null = null;
  private locationMarker: Leaflet.CircleMarker | null = null;

  // ---- 状態 ----
  public pins: Pin[] = [];
  public selectedPin: Pin | null = null;
  public showPanel = false;

  public layerMode: LayerMode = 'markers';
  /** 勢力図の単位。以前の「都道府県勢力図」チェックは、勢力図の中の切り替えにまとめた */
  public territoryScope: TerritoryScope = 'area';

  /** フィルターがかかっているか(フィルターボタンに印を付ける) */
  get hasActiveFilter(): boolean {
    return this.selectedCountryId !== null;
  }

  // ---- パネル開閉 ----
  // 地図を広く見せるため、最初は両方閉じる。
  // パソコンでは、最後に開いていたパネルを覚えておき、次回もその状態で始める。
  public leftPanelOpen = false;
  public rightPanelOpen = false;

  /** 統計(クラブ別・都道府県別)を読み込み済みか。右パネルを初めて開いたときに読む */
  private statsLoaded = false;

  /** 狭い画面では左右パネルを同時に開かない(重なって地図が見えなくなるため) */
  private get isNarrowScreen(): boolean {
    return typeof window !== 'undefined' && window.innerWidth <= 800;
  }

  openLeftPanel(): void {
    this.leftPanelOpen = true;
    if (this.isNarrowScreen) this.rightPanelOpen = false;
    this.savePanelState();
  }

  closeLeftPanel(): void {
    this.leftPanelOpen = false;
    this.savePanelState();
  }

  openRightPanel(): void {
    this.rightPanelOpen = true;
    if (this.isNarrowScreen) this.leftPanelOpen = false;
    this.savePanelState();
    // 閉じている間はランキングを更新していないので、開いた時点の表示範囲で取り直す
    this.scheduleRankingUpdate();
    this.ensureStatsLoaded();
  }

  closeRightPanel(): void {
    this.rightPanelOpen = false;
    this.savePanelState();
  }

  /** 検索バー右端のフィルターボタン */
  toggleLeftPanel(): void {
    if (this.leftPanelOpen) this.closeLeftPanel();
    else this.openLeftPanel();
  }

  /** 右下のランキングボタン */
  toggleRightPanel(): void {
    if (this.rightPanelOpen) this.closeRightPanel();
    else this.openRightPanel();
  }

  private static readonly PANEL_STATE_KEY = 'fsmj.mapPanels';

  /** パネルの開閉状態を保存する(保存できない環境では何もしない) */
  private savePanelState(): void {
    if (this.isNarrowScreen) return; // スマホでは毎回閉じた状態から始めるので保存しない
    try {
      localStorage.setItem(
        MapComponent.PANEL_STATE_KEY,
        JSON.stringify({ left: this.leftPanelOpen, right: this.rightPanelOpen })
      );
    } catch {
      // プライベートブラウズなどで保存できなくても、動作には影響させない
    }
  }

  /** 保存されたパネルの開閉状態を戻す。スマホでは地図を優先し、常に閉じた状態から始める */
  private restorePanelState(): void {
    if (typeof window === 'undefined' || this.isNarrowScreen) return;
    try {
      const saved = JSON.parse(localStorage.getItem(MapComponent.PANEL_STATE_KEY) ?? 'null');
      if (saved && typeof saved === 'object') {
        this.leftPanelOpen = saved.left === true;
        this.rightPanelOpen = saved.right === true;
      }
    } catch {
      // 壊れた値が入っていても、閉じた状態で始めるだけ
    }
  }

  // ---- フィルター ----
  public countries = selectableCountries();
  public filteredLeagues: League[] = [];
  public filteredClubs: Club[] = [];
  public selectedCountryId: number | null = null;
  public selectedLeagueId: number | null = null;
  public selectedClubId: number | null = null;

  // ---- 検索 ----
  public searchQuery = '';
  public searchResults: AddressSearchResult[] = [];
  public searching = false;

  // ---- 統計 ----
  public ranking: RankingEntry[] = [];
  public clubStats: ClubStat[] = [];
  public prefectureStats: PrefectureStat[] = [];
  public rightTab: 'ranking' | 'clubs' | 'prefectures' = 'ranking';

  private rankingTimer: any = null;
  private geojsonCache: any = null;

  // ---- 投稿用ピン ----
  /** 置かれている投稿用ピンの位置。null なら置かれていない */
  public draftLatLng: { lat: number; lng: number } | null = null;
  private draftMarker: Leaflet.Marker | null = null;

  constructor(
    private http: HttpClient,
    private locationService: LocationService,
    private mapService: MapService,
    private statsService: StatsService,
    private router: Router
  ) {}

  async ngAfterViewInit(): Promise<void> {
    if (typeof window === 'undefined') return;

    // パネルは閉じた状態から始め、パソコンでは前回の開閉状態を戻す
    this.restorePanelState();

    // ピンのデータは地図ライブラリと無関係なので、ライブラリの読み込みと同時に取りに行く
    // (以前は地図を作り終えてから取得を始めていたため、その分ピンの表示が遅れていた)
    const pinsRequest = this.mapService.getAllPins(this.currentFilter).catch((error) => {
      console.error('Error loading pins:', error);
      return [] as Pin[];
    });

    const L = await import('leaflet');
    this.L = L;
    await this.loadClusterPlugin(L);

    // 拡大率の範囲は地図そのものに指定する。
    // 画像タイルの背景なら背景の設定から自動で決まるが、ベクタータイル(OpenFreeMap)では決まらず、
    // 未設定だと markercluster が「Map has no maxZoom specified」で止まる。
    this.map = L.map('map', { zoomControl: false, ...ZOOM_RANGE }).setView(JAPAN_CENTER, JAPAN_ZOOM);

    // ヒートマップや勢力図の色が一番見やすい「シンプル(Positron)」から始める。
    // 右側はパネル・現在地ボタン・ズームで埋まっているので、背景の切り替えは左下に置く
    await addBaseLayers(L, this.map, { initial: 'positron', switcher: 'bottomleft' });

    // 拡大・縮小ボタンは Leaflet 標準のものを使わず、右下の丸ボタンの列に自前で置く
    // (標準のものは位置を細かく決められず、他のボタンと重なっていたため)

    // 何もない場所のクリック: 開いている詳細パネルを閉じるだけ。
    // (以前は新規投稿パネルを開いていたが、地図を触るたびに開いて邪魔だったため廃止)
    this.map.on('click', () => {
      this.closeDetail();
      this.hideHoverTooltip();
    });
    // 拡大・縮小するとまとまり方が変わるので、内訳の吹き出しは閉じる
    this.map.on('zoomstart', () => this.hideHoverTooltip());
    // 長押し(スマホ)・右クリック(パソコン): その場所に投稿用ピンを置く
    this.map.on('contextmenu', (e: Leaflet.LeafletMouseEvent) => this.placeDraftPin(e.latlng));
    // ランキングは右パネルを開いているときだけ更新する(見えていないのに問い合わせない)
    this.map.on('moveend', () => {
      if (this.rightPanelOpen) this.scheduleRankingUpdate();
    });

    await this.reloadPins(pinsRequest);

    if (this.rightPanelOpen) {
      this.scheduleRankingUpdate();
      this.ensureStatsLoaded();
    }
  }

  ngOnDestroy(): void {
    if (this.rankingTimer) clearTimeout(this.rankingTimer);
    if (this.map) this.map.remove();
  }

  // ================= フィルター =================

  onCountryChange(): void {
    this.filteredLeagues = leaguesOfCountry(this.selectedCountryId);
    this.selectedLeagueId = null;
    this.selectedClubId = null;
    this.filteredClubs = [];
    this.applyFilters();
  }

  onLeagueChange(): void {
    this.filteredClubs = clubsOfLeague(this.selectedLeagueId);
    this.selectedClubId = null;
    this.applyFilters();
  }

  onClubChange(): void {
    this.applyFilters();
  }

  clearFilters(): void {
    this.selectedCountryId = null;
    this.selectedLeagueId = null;
    this.selectedClubId = null;
    this.filteredLeagues = [];
    this.filteredClubs = [];
    this.applyFilters();
  }

  get currentFilter(): PinFilter {
    return {
      countryId: this.selectedCountryId,
      leagueId: this.selectedLeagueId,
      clubId: this.selectedClubId,
    };
  }

  async applyFilters(): Promise<void> {
    await this.reloadPins();
    if (this.layerMode === 'heat') {
      await this.renderHeatmap();
    }
  }

  // ================= ピン表示 =================

  /** @param prefetched 先に取得を始めておいたリクエスト(初回表示用)。無ければここで取得する */
  private async reloadPins(prefetched?: Promise<Pin[]>): Promise<void> {
    try {
      this.pins = await (prefetched ?? this.mapService.getAllPins(this.currentFilter));
    } catch (error) {
      console.error('Error loading pins:', error);
      this.pins = [];
    }
    if (this.layerMode === 'markers') {
      this.renderMarkers();
    }
  }

  /** クラブのマーカー(ステッカー+画びょう)。クラブごとに使い回される */
  private iconForClub(club: Pin['club']): Leaflet.Icon {
    return stickerPinIcon(this.L, club.clubId, { color1: club.color1, color2: club.color2 });
  }

  /**
   * ピンを表示する。近くのピンはクラスター(件数を書いた丸)にまとめる。
   * まとめた丸のリングは、含まれるクラブの割合で塗り分ける(marker-icon.ts の clusterIcon)。
   * まったく同じ場所に重なったピンは、一番拡大した状態でクリックすると放射状に広がって選べる。
   */
  private renderMarkers(): void {
    if (this.markerLayer) {
      this.markerLayer.remove();
    }

    const pinIds = new Map<Leaflet.Marker, number>();
    // マウスがある端末か。スマホはタップでも mouseover が起きるので、吹き出しはパソコンだけにする
    const canHover = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;

    this.markerLayer = this.createClusterGroup({
      showCoverageOnHover: false,
      // まとめる範囲(px)。既定の80だと日本全体の表示で大きくまとまりすぎるので少し狭める
      maxClusterRadius: 50,
      // ピンが大きいので、放射状に広げたときの間隔を広めにとる
      spiderfyDistanceMultiplier: 1.8,
      iconCreateFunction: (cluster: any) =>
        clusterIcon(
          this.L,
          (cluster.getAllChildMarkers() as Leaflet.Marker[]).map((m) => pinIds.get(m) ?? -1)
        ),
    });

    const markers = this.pins.map((pin) => {
      const marker = this.L.marker([pin.latitude, pin.longitude], {
        icon: this.iconForClub(pin.club),
      });
      pinIds.set(marker, pin.club.clubId);
      marker.on('click', () => {
        this.hideHoverTooltip();
        this.showMarkerDetail(pin);
      });
      // パソコン: カーソルを乗せるとクラブ名・場所・投稿日の吹き出しを出す(詳細はクリックで)
      if (canHover) {
        marker.on('mouseover', () => this.showPinTooltip(pin));
        marker.on('mouseout', () => this.hideHoverTooltip());
      }
      return marker;
    });

    // まとめた丸にマウスを乗せる(スマホは長押し)と、クラブの内訳を出す
    const showBreakdown = (e: any) => {
      const cluster = e.layer;
      if (typeof cluster?.getAllChildMarkers !== 'function') return;
      const ids = (cluster.getAllChildMarkers() as Leaflet.Marker[]).map((m) => pinIds.get(m) ?? -1);
      const size = cluster.options?.icon?.options?.iconSize?.[1] ?? 50;
      this.showClusterTooltip(cluster.getLatLng(), ids, size / 2);
    };
    if (canHover) {
      this.markerLayer.on('clustermouseover', showBreakdown);
      this.markerLayer.on('clustermouseout', () => this.hideHoverTooltip());
    }
    this.markerLayer.on('clustercontextmenu', (e: any) => {
      e.originalEvent?.preventDefault?.();
      showBreakdown(e);
    });

    try {
      // まとめて追加するほうが、1本ずつ追加するより速い
      (this.markerLayer as any).addLayers(markers);
      this.markerLayer.addTo(this.map);
    } catch (error) {
      // クラスターで何か失敗しても、ピンが全部消えることのないよう、まとめずに表示する
      console.error('クラスターの表示に失敗したため、ピンをまとめずに表示します:', error);
      this.markerLayer?.remove();
      this.markerLayer = this.L.layerGroup(markers).addTo(this.map);
    }
  }

  /** 今出している吹き出し(クラスターの内訳 / ピンの概要) */
  private hoverTooltip?: Leaflet.Tooltip;

  /**
   * クラスターの内訳(上位5クラブの件数 + 「ほか○クラブ ○件」)を吹き出しで出す。
   * クラブ名は textContent で入れる(HTMLとして解釈させない)。
   */
  private showClusterTooltip(latlng: Leaflet.LatLng, clubIds: number[], radius: number): void {
    this.hideHoverTooltip();
    const breakdown = clusterBreakdown(clubIds);

    const root = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'cluster-tooltip-title';
    title.textContent = `${clubIds.length}件のステッカー`;
    root.appendChild(title);

    for (const [clubId, count] of breakdown.slice(0, CLUSTER_TOP_N)) {
      const row = document.createElement('div');
      row.className = 'cluster-tooltip-row';
      const dot = document.createElement('span');
      dot.className = 'cluster-tooltip-dot';
      dot.style.background = ringColorOfClub(clubId); // リングと同じ色
      const name = document.createElement('span');
      name.className = 'cluster-tooltip-name';
      name.textContent = this.clubName(clubId);
      const num = document.createElement('span');
      num.className = 'cluster-tooltip-count';
      num.textContent = `${count}`;
      row.append(dot, name, num);
      root.appendChild(row);
    }

    const rest = breakdown.slice(CLUSTER_TOP_N);
    if (rest.length > 0) {
      const restCount = rest.reduce((sum, [, count]) => sum + count, 0);
      const row = document.createElement('div');
      row.className = 'cluster-tooltip-rest';
      row.textContent = `ほか${rest.length}クラブ ${restCount}件`;
      root.appendChild(row);
    }

    this.openHoverTooltip(latlng, root, radius);
  }

  /**
   * ピンの吹き出し(クラブ名・場所・投稿日)。データはピン一覧に入っているものだけ使い、追加の通信はしない。
   * 文字は textContent で入れる(投稿者が入力した住所などをHTMLとして解釈させない)。
   */
  private showPinTooltip(pin: Pin): void {
    const root = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'cluster-tooltip-title';
    title.textContent = pin.club.clubName || this.clubName(pin.club.clubId);
    root.appendChild(title);

    const lines = [pin.addressText, this.formatPostedDate(pin.createdAt)];
    for (const text of lines) {
      if (!text) continue;
      const line = document.createElement('div');
      line.className = 'cluster-tooltip-sub';
      line.textContent = text;
      root.appendChild(line);
    }

    // 針の先端が座標なので、ピンの頭の上に出す
    this.openHoverTooltip(this.L.latLng(pin.latitude, pin.longitude), root, 51);
  }

  /** 投稿日を「2026/12/14 投稿」の形に */
  private formatPostedDate(createdAt?: string): string {
    if (!createdAt) return '';
    const d = new Date(createdAt);
    if (isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}/${mm}/${dd} 投稿`;
  }

  /** 吹き出しを出す(同時に出すのは1つだけ) */
  private openHoverTooltip(latlng: Leaflet.LatLng, content: HTMLElement, offsetY: number): void {
    this.hideHoverTooltip();
    this.hoverTooltip = this.L.tooltip({
      direction: 'top',
      offset: [0, -offsetY],
      className: 'cluster-tooltip',
    })
      .setLatLng(latlng)
      .setContent(content)
      .addTo(this.map);
  }

  private hideHoverTooltip(): void {
    this.hoverTooltip?.remove();
    this.hoverTooltip = undefined;
  }

  /** markercluster のファクトリ(ngAfterViewInit で読み込んだもの) */
  private createClusterGroup!: (options: any) => Leaflet.LayerGroup;

  /**
   * Leaflet.markercluster を読み込む。
   * このプラグインは古い作り(UMD)で、グローバルの L に機能を追加する。
   * import('leaflet') の戻り値は書き換えられないことがあるため、
   * 実体(default)をグローバルに置いてから読み込み、その実体から markerClusterGroup を取り出す。
   */
  private async loadClusterPlugin(L: typeof Leaflet): Promise<void> {
    const leafletObject = ((L as any).default ?? L) as any;
    (window as any).L = leafletObject;
    await import('leaflet.markercluster');
    if (typeof leafletObject.markerClusterGroup !== 'function') {
      // 読み込みに失敗しても地図は使えるよう、まとめずに表示する
      console.warn('Leaflet.markercluster を読み込めませんでした。ピンをまとめずに表示します。');
      this.createClusterGroup = () => L.layerGroup();
      return;
    }
    this.createClusterGroup = (options) => leafletObject.markerClusterGroup(options);
  }

  showMarkerDetail(pin: Pin): void {
    this.selectedPin = pin;
    this.showPanel = true;
  }

  closeDetail(): void {
    this.showPanel = false;
    this.selectedPin = null;
  }

  // ================= 投稿用ピン =================

  /** 「ここに投稿」ボタン: 今見えている地図の中央にピンを置く */
  placeDraftPinAtCenter(): void {
    if (!this.map) return;
    this.placeDraftPin(this.map.getCenter());
  }

  /** 投稿用ピンを置く(すでに置かれていれば移動する)。ピンはドラッグで調整できる */
  private placeDraftPin(latlng: Leaflet.LatLng): void {
    this.closeDetail();

    if (this.draftMarker) {
      this.draftMarker.setLatLng(latlng);
    } else {
      this.draftMarker = this.L.marker(latlng, {
        icon: draftPinIcon(this.L),
        draggable: true,
        zIndexOffset: 1000, // クラブのピンより手前に表示する
        title: 'ドラッグで位置を調整できます',
      }).addTo(this.map);

      this.draftMarker.on('dragend', () => {
        const p = this.draftMarker!.getLatLng();
        this.draftLatLng = { lat: p.lat, lng: p.lng };
      });
    }

    this.draftLatLng = { lat: latlng.lat, lng: latlng.lng };
  }

  cancelDraft(): void {
    this.draftMarker?.remove();
    this.draftMarker = null;
    this.draftLatLng = null;
  }

  /** 投稿用ピンの位置を持って投稿画面へ。住所の取得は投稿画面側で行う */
  postAtDraft(): void {
    if (!this.draftLatLng) return;
    const { lat, lng } = this.draftLatLng;
    this.router.navigate(['/putSticker'], {
      queryParams: { lat: lat.toFixed(6), lng: lng.toFixed(6) },
    });
  }

  // ================= 地域検索 =================

  async onSearch(): Promise<void> {
    if (!this.searchQuery.trim()) return;
    this.searching = true;
    try {
      this.searchResults = await this.locationService.searchAddress(this.searchQuery);
      if (this.searchResults.length === 1) {
        this.moveToSearchResult(this.searchResults[0]);
      }
    } catch (error) {
      console.error('Address search failed:', error);
      this.searchResults = [];
    } finally {
      this.searching = false;
    }
  }

  zoomIn(): void {
    this.map?.zoomIn();
  }

  zoomOut(): void {
    this.map?.zoomOut();
  }

  /** 現在地へ移動(モバイルでの街歩き用) */
  async locateMe(): Promise<void> {
    try {
      const location = await this.locationService.getCurrentLocation();
      this.map.flyTo([location.lat, location.lng], 15);

      // 現在地の青い丸は、検索結果のピンとは別に持つ(以前は同じ変数で、片方を出すともう片方が消えていた)
      if (this.locationMarker) this.locationMarker.remove();
      this.locationMarker = this.L.circleMarker([location.lat, location.lng], {
        radius: 8,
        color: '#1a73e8',
        fillColor: '#1a73e8',
        fillOpacity: 0.7,
      }).addTo(this.map);
    } catch (error) {
      console.error('Failed to get current location:', error);
      alert(
        error instanceof LocationError
          ? error.message
          : '現在地を取得できませんでした。位置情報の許可を確認してください。'
      );
    }
  }

  moveToSearchResult(result: AddressSearchResult): void {
    this.map.flyTo([result.latitude, result.longitude], 14);

    if (this.searchMarker) this.searchMarker.remove();
    this.searchMarker = this.L.marker([result.latitude, result.longitude], {
      icon: searchPinIcon(this.L),
      title: result.displayName,
    })
      .addTo(this.map)
      .bindPopup(result.displayName);

    this.searchResults = [];
  }

  /** 検索欄の「×」を出すか(入力中の文字か、検索結果のピンがあるとき) */
  get canClearSearch(): boolean {
    return this.searchQuery.length > 0 || this.searchMarker !== null;
  }

  /** 検索欄の「×」: 入力・候補一覧・検索結果のピンをまとめて消す */
  clearSearch(): void {
    this.searchQuery = '';
    this.searchResults = [];
    this.searchMarker?.remove();
    this.searchMarker = null;
  }

  // ================= レイヤー切替 =================

  async setLayerMode(mode: LayerMode): Promise<void> {
    this.layerMode = mode;
    this.hideHoverTooltip();

    // 一旦すべて外す
    if (this.markerLayer) this.markerLayer.remove();
    if (this.heatLayer) {
      this.heatLayer.remove();
      this.heatLayer = null;
    }
    if (this.territoryLayer) this.territoryLayer.remove();
    if (this.prefectureLayer) this.prefectureLayer.remove();

    if (mode === 'markers') {
      this.renderMarkers();
    } else if (mode === 'heat') {
      await this.renderHeatmap();
    } else if (mode === 'territory') {
      if (this.territoryScope === 'prefecture') await this.renderPrefectureLayer();
      else await this.renderTerritory();
    }
  }

  /** 勢力図の単位(エリア = 細かいマス目 / 都道府県)を切り替える */
  async setTerritoryScope(scope: TerritoryScope): Promise<void> {
    if (this.territoryScope === scope && this.layerMode === 'territory') return;
    this.territoryScope = scope;
    await this.setLayerMode('territory');
  }

  /** 切り替えボタンの下に出す、今の表示の短い説明 */
  get layerCaption(): string {
    if (this.layerMode === 'heat') return '投稿が多い場所ほど赤く表示';
    if (this.layerMode === 'territory') {
      return this.territoryScope === 'prefecture'
        ? '各都道府県で一番多いクラブの色'
        : '各エリアで一番多いクラブの色';
    }
    return '';
  }

  private async renderHeatmap(): Promise<void> {
    try {
      const data = await this.statsService.getHeatmap(this.selectedClubId);
      const latlngs: [number, number][] = data.points.map((p) => [p.latitude, p.longitude]);

      if (this.heatLayer) this.heatLayer.remove();
      this.heatLayer = createHeatLayer(this.L, latlngs, { radius: 25, blur: 20 });
      this.heatLayer.addTo(this.map);
    } catch (error) {
      console.error('Error rendering heatmap:', error);
    }
  }

  private async renderTerritory(): Promise<void> {
    try {
      const data = await this.statsService.getTerritory(0.05);

      if (this.territoryLayer) this.territoryLayer.remove();
      this.territoryLayer = this.L.layerGroup();

      for (const cell of data.cells) {
        const club = clubMap.get(cell.clubId);
        const color = club?.color1 ?? '#888888';
        const name = club?.clubName ?? `Club ${cell.clubId}`;

        const rect = this.L.rectangle(
          [
            [cell.minLat, cell.minLng],
            [cell.maxLat, cell.maxLng],
          ],
          { color, weight: 1, fillColor: color, fillOpacity: 0.45 }
        );
        rect.bindTooltip(`${name} (${cell.count}/${cell.total}件)`, { sticky: true });
        this.territoryLayer.addLayer(rect);
      }

      this.territoryLayer.addTo(this.map);
    } catch (error) {
      console.error('Error rendering territory:', error);
    }
  }

  // ================= 都道府県勢力図 =================

  private async renderPrefectureLayer(): Promise<void> {
    try {
      if (this.prefectureStats.length === 0) {
        this.prefectureStats = await this.statsService.getPrefectureStats();
      }
      if (!this.geojsonCache) {
        this.geojsonCache = await new Promise((resolve, reject) =>
          this.http
            .get<any>('assets/geos/japan.geojson')
            .subscribe({ next: resolve, error: reject })
        );
      }

      const statsByState = new Map(this.prefectureStats.map((s) => [s.state, s]));

      if (this.prefectureLayer) this.prefectureLayer.remove();

      this.prefectureLayer = this.L.geoJSON(this.geojsonCache, {
        style: (feature: any) => {
          const stat = statsByState.get(feature?.properties?.nam_ja);
          const topClub = stat?.clubs[0];
          const color = topClub
            ? clubMap.get(topClub.clubId)?.color1 ?? '#577590'
            : '#cccccc';
          return {
            fillColor: color,
            weight: 1,
            color: 'white',
            fillOpacity: stat ? 0.55 : 0.15,
          };
        },
        onEachFeature: (feature: any, layer: any) => {
          const stateName = feature?.properties?.nam_ja;
          const stat = statsByState.get(stateName);
          if (!stat) {
            layer.bindPopup(`<b>${stateName}</b><br>投稿なし`);
            return;
          }
          const top3 = stat.clubs
            .slice(0, 3)
            .map((c, i) => `${i + 1}. ${this.clubName(c.clubId)} (${c.count}件)`)
            .join('<br>');
          layer.bindPopup(`<b>${stateName}</b> 全${stat.total}件<br>${top3}`);
        },
      });

      this.prefectureLayer.addTo(this.map);
    } catch (error) {
      console.error('Error rendering prefecture layer:', error);
    }
  }

  // ================= 統計・ランキング =================

  private scheduleRankingUpdate(): void {
    if (this.rankingTimer) clearTimeout(this.rankingTimer);
    this.rankingTimer = setTimeout(() => this.updateRanking(), 400);
  }

  private async updateRanking(): Promise<void> {
    if (!this.map) return;
    const bounds = this.map.getBounds();
    try {
      this.ranking = await this.statsService.getRanking({
        minLat: bounds.getSouth(),
        minLng: bounds.getWest(),
        maxLat: bounds.getNorth(),
        maxLng: bounds.getEast(),
      });
    } catch (error) {
      console.error('Error updating ranking:', error);
    }
  }

  /** 右パネルの統計(クラブ別・都道府県別)を、まだなら読み込む */
  private ensureStatsLoaded(): void {
    if (this.statsLoaded) return;
    this.statsLoaded = true;
    this.loadStats();
  }

  private async loadStats(): Promise<void> {
    try {
      [this.clubStats, this.prefectureStats] = await Promise.all([
        this.statsService.getClubStats(),
        this.statsService.getPrefectureStats(),
      ]);
    } catch (error) {
      console.error('Error loading stats:', error);
      this.statsLoaded = false; // 次に右パネルを開いたときに再試行する
    }
  }

  /** クラブ統計から地図表示: そのクラブのピンにズーム */
  async focusClub(clubId: number): Promise<void> {
    this.selectedClubId = clubId;
    const club = clubMap.get(clubId);
    if (club) {
      const league = leagueMap.get(club.leagueId);
      this.selectedLeagueId = club.leagueId;
      this.selectedCountryId = league?.countryId ?? null;
      this.filteredLeagues = leaguesOfCountry(this.selectedCountryId);
      this.filteredClubs = clubsOfLeague(this.selectedLeagueId);
    }

    // マーカーモードに戻してフィルター適用
    if (this.layerMode !== 'markers') {
      await this.setLayerMode('markers');
    }
    await this.applyFilters();

    if (this.pins.length > 0) {
      const latlngs = this.pins.map((p) => [p.latitude, p.longitude] as [number, number]);
      this.map.fitBounds(this.L.latLngBounds(latlngs).pad(0.3));
    }
  }

  // ================= 表示ヘルパー =================

  clubName(clubId: number): string {
    return clubMap.get(clubId)?.clubName ?? `Club ${clubId}`;
  }

  clubColor(clubId: number): string {
    return clubMap.get(clubId)?.color1 ?? '#888888';
  }

  leagueNameOfClub(clubId: number): string {
    const club = clubMap.get(clubId);
    if (!club) return '';
    return leagueMap.get(club.leagueId)?.leagueName ?? '';
  }

  countryNameOfClub(clubId: number): string {
    const club = clubMap.get(clubId);
    if (!club) return '';
    const league = leagueMap.get(club.leagueId);
    if (!league) return '';
    return countryMap.get(league.countryId) ?? '';
  }

  stars(count: number, max: number): string {
    if (max <= 0) return '';
    const n = Math.max(1, Math.round((count / max) * 5));
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  }

  get maxPrefectureTotal(): number {
    return this.prefectureStats.length > 0 ? this.prefectureStats[0].total : 0;
  }
}
