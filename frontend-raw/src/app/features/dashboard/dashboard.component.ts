import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AttendanceDay, DashboardStats, FeeSummary } from '../../core/models/erp.models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  styles: [`
    .kpi-val { font-size: 28px; font-weight: 700; margin: 6px 0 2px; font-variant-numeric: tabular-nums; }
    .bar-row { display: grid; grid-template-columns: 70px 1fr 48px; gap: 10px; align-items: center; margin-bottom: 10px; font-size: 12.5px; }
    .track { height: 9px; border-radius: 999px; background: var(--tk-surface-low); overflow: hidden; }
    .fill { height: 100%; border-radius: 999px; background: var(--tk-grad); }
  `],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">PostgreSQL 18 Live Analytics</div>
        <h1 class="tk-title">Institutional Dashboard</h1>
        <p class="tk-sub">Real-time enrollment, attendance, fee collection, class distribution &amp; campus alerts.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="loadAll()"><i class="ri-refresh-line"></i>Refresh</button>
        <a class="tk-btn tk-btn-primary" routerLink="/crm"><i class="ri-user-add-line"></i>Open CRM Pipeline</a>
      </div>
    </div>

    @if (stats(); as s) {
      <div class="tk-grid-4" style="margin-bottom:18px">
        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="tk-eyebrow">Active Students</span>
            <span class="tk-badge tk-badge-emerald">{{ s.TotalStaff }} Staff</span>
          </div>
          <div class="kpi-val">{{ s.TotalStudent }}</div>
          <div style="font-size:12px;color:var(--tk-muted)">Boys {{ s.MaleStudents }} • Girls {{ s.FemaleStudents }}</div>
        </div>

        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="tk-eyebrow">Today Attendance</span>
            <span class="tk-badge tk-badge-cyan">Student / Staff</span>
          </div>
          <div class="kpi-val">{{ s.TodaysStudentAttendancePercent }}%</div>
          <div style="font-size:12px;color:var(--tk-muted)">Staff Present: {{ s.TodaysStaffAttendancePercent }}%</div>
        </div>

        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="tk-eyebrow">Fee Collected (Month)</span>
            <span class="tk-badge tk-badge-indigo">Razorpay + Cash</span>
          </div>
          <div class="kpi-val">₹{{ (fee()?.MonthFeeCollected || s.MonthFeeCollected) | number }}</div>
          <div style="font-size:12px;color:var(--tk-rose)">Pending Due: ₹{{ (fee()?.TotalFeeDue || s.TotalFeeDue) | number }}</div>
        </div>

        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="tk-eyebrow">New Inquiries (Month)</span>
            <span class="tk-badge tk-badge-amber">Visitors {{ s.VisitorsNotCheckedOut }}</span>
          </div>
          <div class="kpi-val">{{ s.NewEnquiriesThisMonth }}</div>
          <div style="font-size:12px;color:var(--tk-muted)">Visitors Today: {{ s.VisitorsVisitedToday }}</div>
        </div>
      </div>
    }

    <div class="tk-grid-2" style="margin-bottom:18px">
      <div class="tk-card">
        <h3 style="margin:0 0 14px;font-size:16px">7-Day Student Attendance Trend</h3>
        @for (d of attendance(); track d.Date) {
          <div class="bar-row">
            <span class="tk-mono">{{ d.DayName }}</span>
            <div class="track"><div class="fill" [style.width.%]="d.StudentAttendancePercent"></div></div>
            <span class="tk-mono" style="text-align:right;font-weight:700">{{ d.StudentAttendancePercent }}%</span>
          </div>
        }
      </div>

      <div class="tk-card">
        <h3 style="margin:0 0 14px;font-size:16px">Enrollment by Course / Class</h3>
        @for (c of classes(); track c.ClassName) {
          <div class="bar-row" style="grid-template-columns:130px 1fr 48px">
            <span style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{{ c.ClassName }}</span>
            <div class="track"><div class="fill" [style.width.%]="c.StudentCount * 20" style="background:var(--tk-emerald)"></div></div>
            <span class="tk-mono" style="text-align:right;font-weight:700">{{ c.StudentCount }}</span>
          </div>
        } @empty {
          <p style="color:var(--tk-muted);font-size:13px">No course enrollments recorded yet.</p>
        }
      </div>
    </div>

    <div class="tk-grid-2">
      <div class="tk-card">
        <h3 style="margin:0 0 12px;font-size:16px">Upcoming Campus Events</h3>
        @for (ev of events(); track ev.Id) {
          <div style="padding:10px 12px;border-radius:10px;background:#f8faff;border:1px solid #eef2ff;margin-bottom:8px;display:flex;justify-content:space-between;gap:10px">
            <div>
              <div style="font-weight:700;font-size:13.5px">{{ ev.Title }}</div>
              <div style="font-size:12px;color:var(--tk-muted)">{{ ev.Description || ev.EventType }}</div>
            </div>
            <span class="tk-badge tk-badge-indigo">{{ ev.StartDate }}</span>
          </div>
        } @empty {
          <p style="color:var(--tk-muted);font-size:13px">No upcoming events scheduled.</p>
        }
      </div>

      <div class="tk-card">
        <h3 style="margin:0 0 12px;font-size:16px">Recent Campus Notifications</h3>
        @for (n of notifications(); track n.Id) {
          <div style="padding:10px 12px;border-radius:10px;background:#f8faff;border:1px solid #eef2ff;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;gap:8px">
              <strong style="font-size:13px">{{ n.Title }}</strong>
              <span class="tk-badge tk-badge-cyan">{{ n.Category || 'System' }}</span>
            </div>
            <div style="font-size:12px;color:var(--tk-muted);margin-top:3px">{{ n.Body }}</div>
          </div>
        } @empty {
          <p style="color:var(--tk-muted);font-size:13px">No notifications yet.</p>
        }
      </div>
    </div>
  `
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly stats = signal<DashboardStats | null>(null);
  readonly fee = signal<FeeSummary | null>(null);
  readonly attendance = signal<AttendanceDay[]>([]);
  readonly classes = signal<{ ClassName: string; StudentCount: number }[]>([]);
  readonly events = signal<any[]>([]);
  readonly notifications = signal<any[]>([]);

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    forkJoin({
      stats: this.api.getDashboardStats(),
      fee: this.api.getFeeSummary(),
      att: this.api.getAttendanceTrend(),
      cls: this.api.getClassDistribution(),
      ev: this.api.getUpcomingEvents(),
      notif: this.api.getMyNotifications()
    }).subscribe(res => {
      this.stats.set(res.stats);
      this.fee.set(res.fee);
      this.attendance.set(res.att);
      this.classes.set(res.cls);
      this.events.set(res.ev);
      this.notifications.set(res.notif.Items || []);
    });
  }
}
