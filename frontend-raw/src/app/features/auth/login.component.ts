import { Component, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    .auth-shell {
      min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
      background: radial-gradient(circle at top right, #eef2ff 0%, #f8fafc 45%, #ecfeff 100%);
    }
    .auth-card {
      width: 100%; max-width: 920px; display: grid; grid-template-columns: 1.05fr 1fr;
      background: #fff; border: 1px solid var(--tk-border); border-radius: 20px;
      box-shadow: 0 24px 60px -15px rgba(79, 70, 229, 0.2); overflow: hidden;
    }
    .auth-left { padding: 36px; background: var(--tk-grad); color: #fff; display: flex; flex-direction: column; justify-content: space-between; }
    .auth-right { padding: 34px; }
    .demo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
    .demo-btn {
      padding: 9px 10px; border-radius: 10px; border: 1px solid var(--tk-border); background: #f8faff;
      text-align: left; font-size: 12px; transition: all 140ms ease;
    }
    .demo-btn:hover { background: #e0e7ff; border-color: var(--tk-indigo); }
    @media (max-width: 820px) { .auth-card { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="auth-shell">
      <div class="auth-card">
        <div class="auth-left">
          <div>
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:24px">
              <img src="images/logo/logo-white.svg" alt="Teckausigy" style="height:34px" />
            </div>
            <h1 style="font-size:28px;line-height:1.2;margin:0 0 12px">Teckausigy Enterprise EdTech OS</h1>
            <p style="opacity:.9;font-size:14px;margin:0">100% self-hosted on PostgreSQL 18, Cloudflare R2, Groq AI, Razorpay, Firebase Fleet GPS &amp; SignalR realtime hubs.</p>
          </div>

          <div style="background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.22);border-radius:14px;padding:16px;margin-top:24px;font-size:12.5px">
            <div style="font-weight:700;margin-bottom:6px"><i class="ri-shield-check-line"></i> Uncompiled Angular 19 Build</div>
            <div style="opacity:.9">Shares single sign-on tokens with <code>/app/</code> and <code>/portal</code> on your local server.</div>
          </div>
        </div>

        <div class="auth-right">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
            <h2 style="margin:0;font-size:20px">Sign In</h2>
            <a href="/app/auth/login" class="tk-btn tk-btn-sm">Legacy /app</a>
          </div>

          <div class="tk-tabs">
            <button type="button" class="tk-tab" [class.active]="mode()==='password'" (click)="mode.set('password')">Password</button>
            <button type="button" class="tk-tab" [class.active]="mode()==='otp'" (click)="mode.set('otp')">OTP</button>
            <button type="button" class="tk-tab" [class.active]="mode()==='qr'" (click)="startQr()">QR Session</button>
          </div>

          @if (error()) {
            <div class="tk-alert tk-alert-err"><span>{{ error() }}</span></div>
          }
          @if (info()) {
            <div class="tk-alert tk-alert-ok"><span>{{ info() }}</span></div>
          }

          @if (mode() === 'password') {
            <form (ngSubmit)="submitPassword()">
              <div class="tk-field">
                <label>Username / Email / Mobile</label>
                <input class="tk-input" [(ngModel)]="username" name="username" required placeholder="admin" />
              </div>
              <div class="tk-field">
                <label>Password</label>
                <input class="tk-input" type="password" [(ngModel)]="password" name="password" required placeholder="••••••••" />
              </div>
              <button class="tk-btn tk-btn-primary" style="width:100%;justify-content:center;padding:10px" [disabled]="loading()">
                {{ loading() ? 'Signing in...' : 'Sign In to Teckausigy' }}
              </button>
            </form>
          }

          @if (mode() === 'otp') {
            <div class="tk-field">
              <label>Account Identifier (Username / Email / Phone)</label>
              <input class="tk-input" [(ngModel)]="username" placeholder="admin or ramakantsharma2103@gmail.com" />
            </div>
            <button class="tk-btn" style="width:100%;justify-content:center;margin-bottom:12px" type="button" (click)="sendOtp()" [disabled]="loading()">
              Send Login OTP (Email / SMS)
            </button>
            @if (otpGuid()) {
              <div class="tk-field">
                <label>6-Digit OTP</label>
                <input class="tk-input tk-mono" [(ngModel)]="otpCode" placeholder="123456" />
              </div>
              <button class="tk-btn tk-btn-primary" style="width:100%;justify-content:center" type="button" (click)="verifyOtp()" [disabled]="loading()">
                Verify &amp; Sign In
              </button>
            }
          }

          @if (mode() === 'qr') {
            <div style="text-align:center;padding:14px;border:1px dashed var(--tk-border);border-radius:12px;background:#f8faff">
              <div style="font-size:12px;color:var(--tk-muted);margin-bottom:6px">Live SignalR QR Auth Session</div>
              <div class="tk-mono" style="font-size:14px;font-weight:700;word-break:break-all;margin-bottom:8px">{{ qrSessionId() || 'Creating session...' }}</div>
              <span class="tk-badge tk-badge-indigo">{{ qrState() }}</span>
            </div>
          }

          <div style="margin-top:20px;border-top:1px solid var(--tk-border);padding-top:14px">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--tk-outline)">Instant Self-Hosted Demo Accounts</div>
            <div class="demo-grid">
              <button type="button" class="demo-btn" (click)="quickLogin('admin','admin123')"><strong>SuperAdmin</strong><br><span style="color:var(--tk-muted)">admin / admin123</span></button>
              <button type="button" class="demo-btn" (click)="quickLogin('teacher','teacher123')"><strong>Faculty</strong><br><span style="color:var(--tk-muted)">teacher / teacher123</span></button>
              <button type="button" class="demo-btn" (click)="quickLogin('parent','parent123')"><strong>Parent</strong><br><span style="color:var(--tk-muted)">parent / parent123</span></button>
              <button type="button" class="demo-btn" (click)="quickLogin('student','student123')"><strong>Student</strong><br><span style="color:var(--tk-muted)">student / student123</span></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class LoginComponent implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly mode = signal<'password' | 'otp' | 'qr'>('password');
  readonly loading = signal(false);
  readonly error = signal('');
  readonly info = signal('');
  readonly otpGuid = signal('');
  readonly qrSessionId = signal('');
  readonly qrState = signal('Waiting');

  username = 'admin';
  password = '';
  otpCode = '';
  private qrPollTimer: any;

  ngOnDestroy(): void {
    if (this.qrPollTimer) clearInterval(this.qrPollTimer);
  }

  submitPassword(): void {
    this.error.set('');
    this.loading.set(true);
    this.auth.loginWithPassword(this.username, this.password).subscribe({
      next: () => { this.loading.set(false); this.router.navigateByUrl('/dashboard'); },
      error: err => { this.loading.set(false); this.error.set(err?.error?.message || 'Login failed'); }
    });
  }

  quickLogin(u: string, p: string): void {
    this.username = u;
    this.password = p;
    this.submitPassword();
  }

  sendOtp(): void {
    this.error.set('');
    this.loading.set(true);
    this.auth.requestLoginOtp(this.username).subscribe({
      next: r => { this.loading.set(false); this.otpGuid.set(r.Body); this.info.set(r.message || 'OTP sent'); },
      error: err => { this.loading.set(false); this.error.set(err?.error?.message || 'Failed to send OTP'); }
    });
  }

  verifyOtp(): void {
    this.error.set('');
    this.loading.set(true);
    this.auth.loginWithOtp(this.username, this.otpCode, this.otpGuid()).subscribe({
      next: () => { this.loading.set(false); this.router.navigateByUrl('/dashboard'); },
      error: err => { this.loading.set(false); this.error.set(err?.error?.message || 'Invalid OTP'); }
    });
  }

  startQr(): void {
    this.mode.set('qr');
    this.error.set('');
    if (this.qrPollTimer) clearInterval(this.qrPollTimer);
    this.auth.initiateQrSession().subscribe({
      next: r => {
        this.qrSessionId.set(r.SessionId);
        this.qrState.set('Scan with mobile app');
        this.qrPollTimer = setInterval(() => {
          this.auth.pollQrStatus(r.SessionId).subscribe(st => {
            this.qrState.set(st.Status);
            if (st.Tokens) {
              clearInterval(this.qrPollTimer);
              this.auth.saveTokens(st.Tokens);
              this.auth.loadCurrentUser().subscribe(() => this.router.navigateByUrl('/dashboard'));
            }
          });
        }, 2000);
      },
      error: err => this.error.set(err?.error?.message || 'Failed to initiate QR session')
    });
  }
}
