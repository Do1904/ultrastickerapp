import { Component, ChangeDetectionStrategy } from '@angular/core';

import { RouterModule } from '@angular/router';
import { ImageSliderComponent } from '../image-slider/image-slider.component';

@Component({
    selector: 'app-top',
    imports: [ImageSliderComponent, RouterModule],
    templateUrl: './top.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./top.component.scss', '../../../sticker.css']
})
export class TopComponent {
}
