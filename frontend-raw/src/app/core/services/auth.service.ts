import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, map, catchError, throwError, of, switchMap } from 'rxjs';
import { AuthTokenBundle, UserContext } from '../models/erp.models';

const TOKEN_STORAGE_KEY = 'oauth2_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly currentUser = signal<UserContext | null>(null);
  readonly isAuthenticated = computed(() => Boolean(this.getAccessToken()));

  getTokenBundle(): AuthTokenBundle | null {
    try {
      const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthTokenBundle;
    } catch {
      return null;
    }
  }

  getAccessToken(): string {
    const b = this.getTokenBundle();
    return b?.access_token || b?.AccessToken || localStorage.getItem('access_token') || '';
  }

  getRefreshToken(): string {
    const b = this.getTokenBundle();
    return b?.refresh_token || b?.RefreshToken || '';
  }

  saveTokens(tokens: AuthTokenBundle): void {
    const normalized: AuthTokenBundle = {
      access_token: tokens.access_token || tokens.AccessToken || '',
      refresh_token: tokens.refresh_token || tokens.RefreshToken || '',
      AccessToken: tokens.AccessToken || tokens.access_token || '',
      RefreshToken: tokens.RefreshToken || tokens.refresh_token || ''
    };
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(normalized));
  }

  clearTokens(): void {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem('access_token');
    this.currentUser.set(null);
  }

  loginWithPassword(Username: string, Password: string): Observable<UserContext> {
    return this.http.post<AuthTokenBundle>('/api/v1/auth', {
      GrantType: 'password',
      Username,
      Password,
      DevicePlatform: 'Web'
    }).pipe(
      tap(res => this.saveTokens(res)),
      switchMap(() => this.loadCurrentUser())
    );
  }

  requestLoginOtp(UsernameOrTarget: string): Observable<{ Body: string; success: boolean; message: string }> {
    return this.http.post<{ Body: string; success: boolean; message: string }>('/api/v1/auth/get-otp', {
      Username: UsernameOrTarget,
      Mobile: UsernameOrTarget,
      Email: UsernameOrTarget
    });
  }

  loginWithOtp(Username: string, Otp: string, Guid?: string): Observable<UserContext> {
    return this.http.post<AuthTokenBundle>('/api/v1/auth', {
      GrantType: 'otp',
      Username,
      Password: Otp,
      Guid,
      DevicePlatform: 'Web'
    }).pipe(
      tap(res => this.saveTokens(res)),
      switchMap(() => this.loadCurrentUser())
    );
  }

  refreshToken(): Observable<string> {
    const rt = this.getRefreshToken();
    if (!rt) return throwError(() => new Error('No refresh token available'));
    return this.http.post<AuthTokenBundle>('/api/v1/auth', {
      GrantType: 'refresh_token',
      RefreshToken: rt
    }).pipe(
      tap(res => this.saveTokens(res)),
      map(res => res.access_token || res.AccessToken || ''),
      catchError(err => {
        this.clearTokens();
        return throwError(() => err);
      })
    );
  }

  loadCurrentUser(): Observable<UserContext> {
    return this.http.get<UserContext>('/api/v1/system-user/current').pipe(
      tap(user => this.currentUser.set(user))
    );
  }

  ensureUserLoaded(): Observable<UserContext | null> {
    if (!this.getAccessToken()) return of(null);
    if (this.currentUser()) return of(this.currentUser());
    return this.loadCurrentUser().pipe(catchError(() => of(null)));
  }

  switchCampus(campusId: string): Observable<UserContext> {
    return this.http.post<AuthTokenBundle>(`/api/v1/auth/switch-campus/${campusId}`, {}).pipe(
      tap(res => this.saveTokens(res)),
      switchMap(() => this.loadCurrentUser())
    );
  }

  switchPersona(persona: string): Observable<UserContext> {
    return this.http.post<AuthTokenBundle>(`/api/v1/auth/switch-persona/${persona}`, {}).pipe(
      tap(res => this.saveTokens(res)),
      switchMap(() => this.loadCurrentUser())
    );
  }

  initiateQrSession(): Observable<{ SessionId: string; QrCodeData?: string; ExpiresAt?: string }> {
    return this.http.post<{ SessionId: string; QrCodeData?: string; ExpiresAt?: string }>('/api/v1/auth/qr/initiate', {});
  }

  authorizeQrSession(SessionId: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>('/api/v1/auth/qr/authorize', { SessionId });
  }

  pollQrStatus(sessionId: string): Observable<{ Status: string; Tokens?: AuthTokenBundle }> {
    return this.http.get<{ Status: string; Tokens?: AuthTokenBundle }>(`/api/v1/auth/qr/status/${sessionId}`);
  }

  logout(): void {
    const rt = this.getRefreshToken();
    this.http.post('/api/v1/auth/logout', { RefreshToken: rt }).pipe(
      catchError(() => of(null))
    ).subscribe(() => {
      this.clearTokens();
      this.router.navigateByUrl('/auth/login');
    });
  }
}
