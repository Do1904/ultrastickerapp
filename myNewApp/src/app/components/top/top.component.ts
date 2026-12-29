import { Component } from '@angular/core';

import { RouterModule } from '@angular/router';
import { ImageSliderComponent } from '../image-slider/image-slider.component';

@Component({
    selector: 'app-top',
    imports: [ImageSliderComponent, RouterModule],
    templateUrl: './top.component.html',
    styleUrls: ['./top.component.scss', '../../../sticker.css']
})
export class TopComponent {
}
