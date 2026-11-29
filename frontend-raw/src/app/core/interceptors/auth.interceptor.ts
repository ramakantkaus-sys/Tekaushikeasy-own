import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const isAuthEndpoint = req.url.includes('/api/v1/auth') && !req.url.includes('/api/v1/auth/switch-') && !req.url.includes('/api/v1/auth/logout') && !req.url.includes('/api/v1/auth/qr/authorize') && !req.url.includes('/api/v1/auth/qr/scan');
  const token = auth.getAccessToken();
  const cloned = token && !isAuthEndpoint
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(cloned).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !isAuthEndpoint && !req.headers.has('X-Teckausigy-Retried')) {
        if (auth.getRefreshToken()) {
          return auth.refreshToken().pipe(
            switchMap(newToken => {
              const retried = req.clone({
                setHeaders: {
                  Authorization: `Bearer ${newToken}`,
                  'X-Teckausigy-Retried': '1'
                }
              });
              return next(retried);
            }),
            catchError(refreshErr => {
              auth.clearTokens();
              router.navigateByUrl('/auth/login');
              return throwError(() => refreshErr);
            })
          );
        }
        auth.clearTokens();
        router.navigateByUrl('/auth/login');
      }
      return throwError(() => err);
    })
  );
};
