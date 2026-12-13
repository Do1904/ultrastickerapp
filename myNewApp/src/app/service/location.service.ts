import { Injectable } from '@angular/core';
import { LatLngLiteral } from 'leaflet';
import { isoToPrefecture } from '../const/prefecture';

export interface AddressSearchResult {
  displayName: string;
  latitude: number;
  longitude: number;
}

/**
 * 現在地の取得に失敗したときのエラー。
 * message はそのまま利用者に見せられる日本語にしてある。
 */
export class LocationError extends Error {
  constructor(message: string, readonly reason: 'insecure' | 'unsupported' | 'denied' | 'unavailable' | 'timeout') {
    super(message);
    this.name = 'LocationError';
  }
}

@Injectable({
  providedIn: 'root',
})
export class LocationService {
  constructor() {}

  /**
   * 現在地を取得する。
   * 以前は timeout を指定していなかったため、位置が取れない環境では
   * いつまでも応答が返らず「ボタンを押しても何も起きない」状態になっていた。
   */
  async getCurrentLocation(): Promise<LatLngLiteral> {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw new LocationError(
        '位置情報は https または localhost で開いたページでのみ使えます。',
        'insecure'
      );
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      throw new LocationError('このブラウザは位置情報の取得に対応していません。', 'unsupported');
    }

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          resolve({
            lat: coords.latitude,
            lng: coords.longitude,
          });
        },
        (error) => reject(this.toLocationError(error)),
        {
          enableHighAccuracy: true, // 街中のステッカーの位置なので精度を優先
          timeout: 15000, // 15秒で諦める(指定しないと無期限に待ち続ける)
          maximumAge: 60000, // 1分以内に取得した位置があれば再利用する
        }
      );
    });
  }

  private toLocationError(error: GeolocationPositionError): LocationError {
    switch (error.code) {
      case error.PERMISSION_DENIED:
        return new LocationError(
          '位置情報の利用が許可されていません。\n' +
            '・ブラウザ: アドレスバー左端のアイコン → 位置情報を「許可」\n' +
            '・Mac: システム設定 → プライバシーとセキュリティ → 位置情報サービス で、使っているブラウザをオン',
          'denied'
        );
      case error.POSITION_UNAVAILABLE:
        return new LocationError(
          '現在地を特定できませんでした。Wi-Fi がオンになっているか確認してください(Mac は周囲の Wi-Fi から位置を推定します)。',
          'unavailable'
        );
      case error.TIMEOUT:
      default:
        return new LocationError(
          '現在地の取得に時間がかかりすぎました。電波の良い場所でもう一度お試しください。',
          'timeout'
        );
    }
  }

  /** 逆ジオコーディング(座標 → 住所) */
  async convertToAddress(lat: number, lng: number): Promise<any> {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=ja`
    );
    if (!response.ok) {
      throw new Error('Failed to fetch address from OpenStreetMap');
    }
    const data = await response.json();
    const address = data.address || {};
    const addressOverview = data.display_name;
    const prefecture =
      address.province ||
      address.state ||
      isoToPrefecture[address['ISO3166-2-lvl4']] ||
      null;
    const addressObject = {
      country: address.country || null,
      state: prefecture,
      city: address.city || address.town || address.village || null,
      district: address.road || address.suburb || null,
      neighbourhood: address.neighbourhood || null,
      postcode: address.postcode || null,
      addressOverview: addressOverview || 'Address not found',
    };
    return addressObject;
  }

  /** 住所・地名検索(例: 渋谷、新宿、大阪)。日本国内を優先して検索する。 */
  async searchAddress(query: string): Promise<AddressSearchResult[]> {
    if (!query || query.trim().length === 0) return [];

    const url =
      `https://nominatim.openstreetmap.org/search?format=json&countrycodes=jp&limit=5&accept-language=ja&q=` +
      encodeURIComponent(query.trim());

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Failed to search address');
    }
    const data = await response.json();

    return (data as any[]).map((item) => ({
      displayName: item.display_name,
      latitude: parseFloat(item.lat),
      longitude: parseFloat(item.lon),
    }));
  }
}
