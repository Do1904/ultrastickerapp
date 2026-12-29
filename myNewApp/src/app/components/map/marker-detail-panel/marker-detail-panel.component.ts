import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { Pin } from '../../../model/pin';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

/**
 * 地図のピンをクリックしたときに出る、投稿の詳細パネル。
 *
 * 以前は、地図の何もない場所をクリックしたときの「新規投稿」パネルも兼ねていて、
 * そのたびに住所検索サービス(Nominatim)へ問い合わせていた。
 * 新規投稿は地図ページの「ここに投稿」ボタンと投稿用ピンに置き換えたので、
 * このパネルは既存の投稿の表示だけを担う。
 */
@Component({
    selector: 'app-marker-detail-panel',
    imports: [CommonModule, RouterModule],
    templateUrl: './marker-detail-panel.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./marker-detail-panel.component.css', '../../../../sticker.css']
})
export class MarkerDetailPanelComponent {
  @Input() data: Pin | null = null;
  @Output() closed = new EventEmitter<void>();

  close() {
    this.closed.emit();
  }

  onImgError(event: any) {
    console.error('Image failed to load:', event.target.src);
  }
}
