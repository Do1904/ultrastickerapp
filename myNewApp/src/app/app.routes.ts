import { Routes } from '@angular/router';
import { StickerComponent } from './components/sticker/sticker.component';
import { DetailsComponent } from './components/details/details.component';
import { StickerFormComponent } from './components/sticker-form/sticker-form.component';
import { EditStickerComponent } from './components/edit-sticker/edit-sticker.component';
import { TopComponent } from './components/top/top.component';
import { MapComponent } from './components/map/map.component';
import { LoginComponent } from './components/login/login.component';
import { authGuard } from './guard/auth.guard';


export const routeConfig: Routes = [
  // 初めて来た人にはまずトップページ(アプリの紹介)を見せる
  {
    path: '',
    redirectTo: 'top',
    pathMatch: 'full'
  },
  {
    path: 'top',
    component: TopComponent,
    title: 'Football Sticker Map Japan'
  },
  // 旧URL(/about)のブックマークや共有リンクが切れないようにする
  {
    path: 'about',
    redirectTo: 'top',
    pathMatch: 'full'
  },
  {
    path: 'map',
    component: MapComponent,
    title: 'Map | Football Sticker Map Japan'
  },
  {
    path: 'allStickers',
    component: StickerComponent,
    title: 'sticker page'
  },
  {
    path: 'details/:id',
    component: DetailsComponent,
    title: 'sticker details'
  },
  {
    path: 'login',
    component: LoginComponent,
    title: 'ログイン | Football Sticker Map Japan'
  },
  {
    path: 'putSticker',
    component: StickerFormComponent,
    title: 'put new Sticker',
    canActivate: [authGuard]
  },
  {
    path: 'editSticker/:id',
    component: EditStickerComponent,
    title: 'edit Sticker',
    canActivate: [authGuard]
  }
];

export default routeConfig;
