import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { EmployeeItem } from '../../core/models/erp.models';

@Component({
  selector: 'app-hr',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Human Resource Management (HRMS)</div>
        <h1 class="tk-title">Faculty, Leaves, Shifts &amp; Departments</h1>
        <p class="tk-sub">Staff directory, leave applications &amp; approvals, shift definitions, departments, and designations.</p>
      </div>
      <button class="tk-btn" type="button" (click)="loadAll()"><i class="ri-refresh-line"></i>Refresh</button>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='staff'" (click)="tab.set('staff')">Staff Directory ({{ employees().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='leaves'" (click)="tab.set('leaves')">Leave Requests ({{ leaves().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='shifts'" (click)="tab.set('shifts')">Shifts ({{ shifts().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='depts'" (click)="tab.set('depts')">Depts &amp; Designations</button>
    </div>

    @if (tab() === 'staff') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Emp Code</th><th>Name</th><th>Category</th><th>Department</th><th>Designation</th><th>Shift</th><th>Contact</th><th>Status</th></tr></thead>
          <tbody>
            @for (e of employees(); track e.Id) {
              <tr>
                <td class="tk-mono">{{ e.EmployeeCode }}</td><td><strong>{{ e.Name }}</strong></td>
                <td><span class="tk-badge tk-badge-indigo">{{ e.StaffCategory }}</span></td>
                <td>{{ e.DepartmentName || '--' }}</td><td>{{ e.DesignationName || '--' }}</td>
                <td class="tk-mono" style="font-size:12px">{{ e.ShiftStartTime }} – {{ e.ShiftEndTime }}</td>
                <td style="font-size:12px">{{ e.Email }}<br>{{ e.Mobile }}</td>
                <td><span class="tk-badge tk-badge-emerald">{{ e.Status }}</span></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'leaves') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="leaveForm.StaffName" placeholder="Staff Member" />
          <input class="tk-input" [(ngModel)]="leaveForm.LeaveType" placeholder="Type (CL / SL / EL)" />
          <input class="tk-input" type="date" [(ngModel)]="leaveForm.FromDate" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addLeave()">Apply Leave</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Staff</th><th>Leave Type</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (l of leaves(); track l.Id) {
              <tr>
                <td><strong>{{ l.StaffName }}</strong></td><td>{{ l.LeaveType }}</td><td class="tk-mono">{{ l.FromDate }}</td>
                <td><span class="tk-badge" [ngClass]="l.Status==='Approved'?'tk-badge-emerald':'tk-badge-amber'">{{ l.Status || 'Pending' }}</span></td>
                <td style="display:flex;gap:6px">
                  <button class="tk-btn tk-btn-sm" type="button" (click)="approveLeave(l.Id)">Approve</button>
                  <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/staff-leaves', l.Id)">Delete</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'shifts') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="shiftForm.Name" placeholder="Shift Name (e.g. Morning Faculty)" />
          <input class="tk-input" [(ngModel)]="shiftForm.StartTime" placeholder="08:00" />
          <input class="tk-input" [(ngModel)]="shiftForm.EndTime" placeholder="15:30" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addShift()">Add Shift</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (s of shifts(); track s.Id) {
          <div class="tk-card"><strong>{{ s.Name }}</strong><div class="tk-mono" style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ s.StartTime }} – {{ s.EndTime }}</div>
          <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/shift', s.Id)">Remove</button></div>
        }
      </div>
    }

    @if (tab() === 'depts') {
      <div class="tk-grid-2">
        <div class="tk-card">
          <h3 style="margin:0 0 10px;font-size:15.5px">Departments</h3>
          @for (d of depts(); track d.Id) { <div style="padding:7px 0;border-bottom:1px solid #f1f5f9"><strong>{{ d.Name }}</strong> <span class="tk-mono">({{ d.Code }})</span></div> }
        </div>
        <div class="tk-card">
          <h3 style="margin:0 0 10px;font-size:15.5px">Designations</h3>
          @for (d of desigs(); track d.Id) { <div style="padding:7px 0;border-bottom:1px solid #f1f5f9"><strong>{{ d.Name }}</strong> <span class="tk-mono">({{ d.Code }})</span></div> }
        </div>
      </div>
    }
  `
})
export class HrComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'staff' | 'leaves' | 'shifts' | 'depts'>('staff');
  readonly employees = signal<EmployeeItem[]>([]);
  readonly leaves = signal<any[]>([]);
  readonly shifts = signal<any[]>([]);
  readonly depts = signal<any[]>([]);
  readonly desigs = signal<any[]>([]);
  readonly toast = signal('');

  leaveForm = { StaffName: '', LeaveType: 'Casual Leave', FromDate: new Date().toISOString().slice(0, 10), Status: 'Pending' };
  shiftForm = { Name: '', StartTime: '08:00', EndTime: '15:30' };

  ngOnInit(): void { this.loadAll(); }

  loadAll(): void {
    forkJoin({
      emp: this.api.searchEmployees(),
      leaves: this.api.listResource('/api/v1/staff-leaves'),
      shifts: this.api.listResource('/api/v1/shift'),
      depts: this.api.listDepartments(),
      desigs: this.api.listDesignations()
    }).subscribe(r => { this.employees.set(r.emp); this.leaves.set(r.leaves); this.shifts.set(r.shifts); this.depts.set(r.depts); this.desigs.set(r.desigs); });
  }

  addLeave(): void { if (this.leaveForm.StaffName) this.api.createResource('/api/v1/staff-leaves', this.leaveForm).subscribe(() => { this.toast.set('Leave applied.'); this.leaveForm.StaffName = ''; this.loadAll(); }); }
  approveLeave(id: string): void { this.api.updateResource('/api/v1/staff-leaves', id, { Status: 'Approved' }).subscribe(() => { this.toast.set('Leave approved.'); this.loadAll(); }); }
  addShift(): void { if (this.shiftForm.Name) this.api.createResource('/api/v1/shift', this.shiftForm).subscribe(() => { this.shiftForm.Name = ''; this.loadAll(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => this.loadAll()); }
}
