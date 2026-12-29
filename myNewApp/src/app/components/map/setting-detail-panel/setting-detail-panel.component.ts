import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';

@Component({
    selector: 'app-setting-detail-panel',
    imports: [],
    templateUrl: './setting-detail-panel.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './setting-detail-panel.component.css'
})
export class SettingDetailPanelComponent {
  @Input() showPrefectures: boolean = true;
  @Output() togglePrefecture = new EventEmitter<void>();

}
