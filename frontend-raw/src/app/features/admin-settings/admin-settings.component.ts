import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AdminLogEntry } from '../../core/models/erp.models';

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">SuperAdmin Control Plane</div>
        <h1 class="tk-title">Audit Logs, Devices &amp; Cluster Settings</h1>
        <p class="tk-sub">Inspect auth/notification logs, sync snapshots to Cloudflare R2, and configure campus settings.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="syncR2()"><i class="ri-cloud-line"></i>Sync Snapshot to R2</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="downloadCsv()"><i class="ri-file-download-line"></i>Download CSV</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    @if (rbacError()) {
      <div class="tk-alert tk-alert-err"><span>{{ rbacError() }}</span></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='logs'" (click)="tab.set('logs')">Audit Stream ({{ logs().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='settings'" (click)="tab.set('settings')">Settings Groups</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='devices'" (click)="tab.set('devices')">My Devices ({{ devices().length }})</button>
    </div>

    @if (tab() === 'logs') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Source</th><th>Event</th><th>Details</th><th>Timestamp</th></tr></thead>
          <tbody>
            @for (l of logs(); track l.Id) {
              <tr>
                <td><span class="tk-badge tk-badge-indigo">{{ l.Source }}</span></td>
                <td><strong>{{ l.Title }}</strong></td>
                <td style="font-size:12.5px">{{ l.Detail }}</td>
                <td class="tk-mono" style="font-size:12px">{{ l.Timestamp | date:'medium' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'settings') {
      <div class="tk-card">
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
          @for (g of groups(); track g) {
            <button type="button" class="tk-btn tk-btn-sm" [class.tk-btn-primary]="selectedGroup()===g" (click)="loadGroup(g)">{{ g }}</button>
          }
        </div>
        @for (item of groupSettings(); track item.Name) {
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f1f5f9">
            <div>
              <strong>{{ item.DisplayName }}</strong>
              <div class="tk-mono" style="font-size:11px;color:var(--tk-muted)">{{ item.Name }} ({{ item.Type }})</div>
            </div>
            <span class="tk-mono" style="font-size:12.5px">{{ item.Value }}</span>
          </div>
        }
      </div>
    }

    @if (tab() === 'devices') {
      <div class="tk-grid-3">
        @for (d of devices(); track d.id) {
          <div class="tk-card">
            <strong>{{ d.device_name }}</strong>
            <div style="font-size:12px;color:var(--tk-muted);margin-top:4px">{{ d.os }} • {{ d.platform }}</div>
            <div style="margin-top:8px"><span class="tk-badge tk-badge-emerald">{{ d.is_trusted ? 'Trusted' : 'Untrusted' }}</span></div>
          </div>
        }
      </div>
    }
  `
})
export class AdminSettingsComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly tab = signal<'logs' | 'settings' | 'devices'>('logs');
  readonly logs = signal<AdminLogEntry[]>([]);
  readonly groups = signal<string[]>([]);
  readonly selectedGroup = signal('GeneralSettings');
  readonly groupSettings = signal<any[]>([]);
  readonly devices = signal<any[]>([]);
  readonly toast = signal('');
  readonly rbacError = signal('');

  ngOnInit(): void {
    forkJoin({
      groups: this.api.getSettingGroups(),
      devices: this.api.getMyDevices()
    }).subscribe(res => {
      this.groups.set(res.groups);
      this.devices.set(res.devices);
      if (res.groups[0]) this.loadGroup(res.groups[0]);
    });

    this.api.getLogEntries().subscribe({
      next: res => this.logs.set(res.Items || []),
      error: err => {
        if (err.status === 403) this.rbacError.set('Audit log endpoints require a SuperAdmin login (admin / admin123).');
      }
    });
  }

  loadGroup(g: string): void {
    this.selectedGroup.set(g);
    this.api.getSettingsByGroup(g).subscribe(rows => this.groupSettings.set(rows));
  }

  syncR2(): void {
    this.api.syncLogsToR2().subscribe({
      next: r => this.toast.set(`Synced ${r.count} logs to ${r.stored}: ${r.key}`),
      error: () => this.rbacError.set('SuperAdmin permission required for R2 sync.')
    });
  }

  downloadCsv(): void {
    this.api.downloadLogsCsv().subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'teckausigy-audit-logs.csv';
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.rbacError.set('SuperAdmin permission required to download audit CSV.')
    });
  }
}
