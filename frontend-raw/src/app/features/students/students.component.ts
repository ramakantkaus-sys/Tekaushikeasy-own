import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { InstallmentSummary, StudentItem } from '../../core/models/erp.models';

@Component({
  selector: 'app-students',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Student Information System (SIS)</div>
        <h1 class="tk-title">Students &amp; Daily Attendance</h1>
        <p class="tk-sub">Search live PostgreSQL student records, inspect installment summaries, and mark daily attendance.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="loadStudents()"><i class="ri-refresh-line"></i>Reload</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px">
      <div class="tk-tabs" style="margin-bottom:0">
        <button type="button" class="tk-tab" [class.active]="tab()==='roster'" (click)="tab.set('roster')">Student Roster ({{ students().length }})</button>
        <button type="button" class="tk-tab" [class.active]="tab()==='attendance'" (click)="tab.set('attendance')">Daily Attendance Register</button>
      </div>
      <div style="display:flex;gap:8px;min-width:260px">
        <input class="tk-input" [(ngModel)]="keyword" (keyup.enter)="loadStudents()" placeholder="Search name, enrollment no, mobile..." />
        <button class="tk-btn" type="button" (click)="loadStudents()">Search</button>
      </div>
    </div>

    @if (tab() === 'roster') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead>
            <tr><th>Enrollment #</th><th>Roll</th><th>Student Name</th><th>Father Name</th><th>Course / Batch</th><th>Mobile</th><th>Actions</th></tr>
          </thead>
          <tbody>
            @for (s of students(); track s.Id) {
              <tr>
                <td class="tk-mono">{{ s.EnrollmentNo }}</td>
                <td>{{ s.RollNo }}</td>
                <td><strong>{{ s.Name }}</strong></td>
                <td>{{ s.FatherName || '--' }}</td>
                <td>{{ s.CourseName }} • {{ s.BatchName }} ({{ s.Section }})</td>
                <td>{{ s.Mobile }}</td>
                <td><button class="tk-btn tk-btn-sm" type="button" (click)="openProfile(s)">360° Fee Profile</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div class="tk-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px">
          <div style="display:flex;align-items:center;gap:10px">
            <label style="font-weight:600;font-size:13px">Attendance Date:</label>
            <input class="tk-input" type="date" style="width:auto" [(ngModel)]="attendanceDate" />
          </div>
          <button class="tk-btn tk-btn-primary" type="button" (click)="saveAttendance()"><i class="ri-save-line"></i>Save Attendance to PostgreSQL</button>
        </div>

        <div class="tk-table-wrap">
          <table class="tk-table">
            <thead><tr><th>Enrollment #</th><th>Student</th><th>Batch</th><th>Status</th></tr></thead>
            <tbody>
              @for (s of students(); track s.Id) {
                <tr>
                  <td class="tk-mono">{{ s.EnrollmentNo }}</td>
                  <td><strong>{{ s.Name }}</strong></td>
                  <td>{{ s.BatchName }} ({{ s.Section }})</td>
                  <td>
                    <select class="tk-select" style="width:140px;padding:5px 8px" [value]="attMap[s.Id] || 'Present'" (change)="setAtt(s.Id, $event)">
                      <option value="Present">Present</option>
                      <option value="Absent">Absent</option>
                      <option value="Late">Late</option>
                    </select>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }

    @if (selectedStudent(); as st) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal" style="max-width:650px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <div>
              <div class="tk-mono" style="font-size:11.5px;color:var(--tk-indigo)">{{ st.EnrollmentNo }}</div>
              <h3 style="margin:0">{{ st.Name }}</h3>
            </div>
            <button class="tk-btn tk-btn-sm" type="button" (click)="selectedStudent.set(null)">×</button>
          </div>
          @if (feeSummary(); as fs) {
            <div class="tk-grid-3" style="margin-bottom:14px">
              <div class="tk-card" style="padding:12px"><div class="tk-eyebrow">Payable</div><strong>₹{{ fs.AmountPayable | number }}</strong></div>
              <div class="tk-card" style="padding:12px"><div class="tk-eyebrow">Paid</div><strong style="color:var(--tk-emerald)">₹{{ fs.AmountPaid | number }}</strong></div>
              <div class="tk-card" style="padding:12px"><div class="tk-eyebrow">Due</div><strong style="color:var(--tk-rose)">₹{{ fs.AmountDue | number }}</strong></div>
            </div>
            <h4 style="margin:8px 0;font-size:13px">Due Installments</h4>
            @for (d of fs.CurrentDueInstallments; track d.Id) {
              <div style="padding:8px 10px;border:1px solid var(--tk-border);border-radius:8px;margin-bottom:6px;display:flex;justify-content:space-between">
                <span>{{ d.InstallmentName }} ({{ d.CategoryName }})</span>
                <strong>₹{{ d.PayableAmount | number }}</strong>
              </div>
            } @empty {
              <p style="font-size:12.5px;color:var(--tk-muted)">Zero pending dues.</p>
            }
          }
        </div>
      </div>
    }
  `
})
export class StudentsComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly tab = signal<'roster' | 'attendance'>('roster');
  readonly students = signal<StudentItem[]>([]);
  readonly selectedStudent = signal<StudentItem | null>(null);
  readonly feeSummary = signal<InstallmentSummary | null>(null);
  readonly toast = signal('');

  keyword = '';
  attendanceDate = new Date().toISOString().slice(0, 10);
  attMap: Record<string, string> = {};

  ngOnInit(): void {
    this.loadStudents();
  }

  loadStudents(): void {
    this.api.searchStudents(this.keyword).subscribe(res => {
      const list = res.Items || [];
      this.students.set(list);
      for (const s of list) {
        if (!this.attMap[s.Id]) this.attMap[s.Id] = 'Present';
      }
    });
  }

  setAtt(id: string, ev: Event): void {
    this.attMap[id] = (ev.target as HTMLSelectElement).value;
  }

  saveAttendance(): void {
    const recs = this.students().map(s => ({ StudentId: s.Id, BatchId: s.BatchId, Status: this.attMap[s.Id] || 'Present' }));
    this.api.markStudentAttendance(this.attendanceDate, recs).subscribe(() => {
      this.toast.set(`Saved attendance for ${recs.length} students on ${this.attendanceDate}.`);
    });
  }

  openProfile(s: StudentItem): void {
    this.selectedStudent.set(s);
    this.feeSummary.set(null);
    this.api.getStudentFeeSummary(s.Id).subscribe(fs => this.feeSummary.set(fs));
  }
}
