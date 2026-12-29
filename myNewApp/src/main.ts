import { provideZoneChangeDetection } from "@angular/core";
import { bootstrapApplication, provideProtractorTestingSupport } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/components/app/app.component';
import { provideRouter } from '@angular/router';
import routeConfig from './app/app.routes';
import { provideHttpClient, withXhr } from "@angular/common/http";
import { ErrorStateMatcher, ShowOnDirtyErrorStateMatcher } from '@angular/material/core';
import { provideAnimations } from '@angular/platform-browser/animations';

bootstrapApplication(AppComponent,
  {
    providers: [
      // Angular 21 から既定が「zone.js なし」になったため、これまで通りの動きを明示的に指定
      provideZoneChangeDetection(),
      provideAnimations(),
      provideProtractorTestingSupport(),
      provideRouter(routeConfig),
      provideHttpClient(withXhr()),
      { provide: ErrorStateMatcher, useClass: ShowOnDirtyErrorStateMatcher }
    ]
  }
).catch(err => console.error(err));