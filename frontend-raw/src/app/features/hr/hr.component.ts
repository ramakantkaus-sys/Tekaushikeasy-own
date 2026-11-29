import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../core/services/api.service';
import { EmployeeItem } from '../../core/models/erp.models';

@Component({
  selector: 'app-hr',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Human Resource Management (HRMS)</div>
        <h1 class="tk-title">Faculty &amp; Staff Directory</h1>
        <p class="tk-sub">Live PostgreSQL staff directory with departments, designations &amp; shift timings.</p>
      </div>
      <button class="tk-btn" type="button" (click)="loadAll()"><i class="ri-refresh-line"></i>Refresh</button>
    </div>

    <div class="tk-table-wrap">
      <table class="tk-table">
        <thead><tr><th>Emp Code</th><th>Name</th><th>Category</th><th>Department</th><th>Designation</th><th>Shift</th><th>Contact</th><th>Status</th></tr></thead>
        <tbody>
          @for (e of employees(); track e.Id) {
            <tr>
              <td class="tk-mono">{{ e.EmployeeCode }}</td>
              <td><strong>{{ e.Name }}</strong></td>
              <td><span class="tk-badge tk-badge-indigo">{{ e.StaffCategory }}</span></td>
              <td>{{ e.DepartmentName || '--' }}</td>
              <td>{{ e.DesignationName || '--' }}</td>
              <td class="tk-mono" style="font-size:12px">{{ e.ShiftStartTime }} – {{ e.ShiftEndTime }}</td>
              <td style="font-size:12px">{{ e.Email }}<br>{{ e.Mobile }}</td>
              <td><span class="tk-badge tk-badge-emerald">{{ e.Status }}</span></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `
})
export class HrComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly employees = signal<EmployeeItem[]>([]);

  ngOnInit(): void { this.loadAll(); }
  loadAll(): void { this.api.searchEmployees().subscribe(rows => this.employees.set(rows)); }
}
