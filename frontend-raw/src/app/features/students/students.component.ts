import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { BatchItem, InstallmentSummary, StudentItem } from '../../core/models/erp.models';

@Component({
  selector: 'app-students',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Student Information System (SIS)</div>
        <h1 class="tk-title">Students, Attendance, Houses &amp; Promotions</h1>
        <p class="tk-sub">Search live student records, mark attendance, manage campus houses, batch promotions, and student releases.</p>
      </div>
      <button class="tk-btn" type="button" (click)="loadStudents()"><i class="ri-refresh-line"></i>Reload</button>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px">
      <div class="tk-tabs" style="margin-bottom:0">
        <button type="button" class="tk-tab" [class.active]="tab()==='roster'" (click)="tab.set('roster')">Roster ({{ students().length }})</button>
        <button type="button" class="tk-tab" [class.active]="tab()==='attendance'" (click)="tab.set('attendance')">Daily Attendance</button>
        <button type="button" class="tk-tab" [class.active]="tab()==='houses'" (click)="tab.set('houses')">Houses ({{ houses().length }})</button>
        <button type="button" class="tk-tab" [class.active]="tab()==='promote'" (click)="tab.set('promote')">Promote / Section</button>
        <button type="button" class="tk-tab" [class.active]="tab()==='releases'" (click)="tab.set('releases')">Releases ({{ releases().length }})</button>
      </div>
      <div style="display:flex;gap:8px;min-width:250px" *ngIf="tab()==='roster' || tab()==='attendance'">
        <input class="tk-input" [(ngModel)]="keyword" (keyup.enter)="loadStudents()" placeholder="Search name, enrollment no, mobile..." />
        <button class="tk-btn" type="button" (click)="loadStudents()">Search</button>
      </div>
    </div>

    @if (tab() === 'roster') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Enrollment #</th><th>Roll</th><th>Student Name</th><th>Father Name</th><th>Course / Batch</th><th>Mobile</th><th>Actions</th></tr></thead>
          <tbody>
            @for (s of students(); track s.Id) {
              <tr>
                <td class="tk-mono">{{ s.EnrollmentNo }}</td><td>{{ s.RollNo }}</td><td><strong>{{ s.Name }}</strong></td>
                <td>{{ s.FatherName || '--' }}</td><td>{{ s.CourseName }} • {{ s.BatchName }} ({{ s.Section }})</td><td>{{ s.Mobile }}</td>
                <td><button class="tk-btn tk-btn-sm" type="button" (click)="openProfile(s)">360° Fee Profile</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'attendance') {
      <div class="tk-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px">
          <div style="display:flex;align-items:center;gap:10px">
            <label style="font-weight:600;font-size:13px">Attendance Date:</label>
            <input class="tk-input" type="date" style="width:auto" [(ngModel)]="attendanceDate" />
          </div>
          <button class="tk-btn tk-btn-primary" type="button" (click)="saveAttendance()"><i class="ri-save-line"></i>Save Attendance</button>
        </div>
        <div class="tk-table-wrap">
          <table class="tk-table">
            <thead><tr><th>Enrollment #</th><th>Student</th><th>Batch</th><th>Status</th></tr></thead>
            <tbody>
              @for (s of students(); track s.Id) {
                <tr>
                  <td class="tk-mono">{{ s.EnrollmentNo }}</td><td><strong>{{ s.Name }}</strong></td><td>{{ s.BatchName }} ({{ s.Section }})</td>
                  <td>
                    <select class="tk-select" style="width:140px;padding:5px 8px" [value]="attMap[s.Id] || 'Present'" (change)="setAtt(s.Id, $event)">
                      <option value="Present">Present</option><option value="Absent">Absent</option><option value="Late">Late</option>
                    </select>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }

    @if (tab() === 'houses') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="houseForm.Name" placeholder="House Name (e.g. Ramanujan Emerald)" />
          <input class="tk-input" [(ngModel)]="houseForm.Motto" placeholder="Motto / Color" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addHouse()">Create House</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (h of houses(); track h.Id) {
          <div class="tk-card">
            <strong>{{ h.Name }}</strong>
            <div style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ h.Motto || 'Campus House' }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/house', h.Id)">Delete</button>
          </div>
        }
      </div>
    }

    @if (tab() === 'promote') {
      <div class="tk-card">
        <h3 style="margin:0 0 10px;font-size:15.5px">Promote Student to Target Batch</h3>
        <div class="tk-grid-3">
          <select class="tk-select" [(ngModel)]="promoteStudentId">
            <option value="">Select Student</option>
            @for (s of students(); track s.Id) { <option [value]="s.Id">{{ s.Name }} ({{ s.CourseName }})</option> }
          </select>
          <select class="tk-select" [(ngModel)]="promoteBatchId">
            <option value="">Target Batch</option>
            @for (b of batches(); track b.Id) { <option [value]="b.Id">{{ b.Course }} — {{ b.Name }}</option> }
          </select>
          <button class="tk-btn tk-btn-primary" type="button" (click)="runPromote()">Promote / Transfer</button>
        </div>
      </div>
    }

    @if (tab() === 'releases') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="relForm.StudentName" placeholder="Student Name" />
          <input class="tk-input" [(ngModel)]="relForm.ClearanceStatus" placeholder="Fee & Library Clearance Status" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addRelease()">Initiate Release</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Student</th><th>Clearance</th><th>Action</th></tr></thead>
          <tbody>
            @for (r of releases(); track r.Id) {
              <tr><td><strong>{{ r.StudentName }}</strong></td><td>{{ r.ClearanceStatus }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/student-releases', r.Id)">Remove</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (selectedStudent(); as st) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal" style="max-width:650px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <div><div class="tk-mono" style="font-size:11.5px;color:var(--tk-indigo)">{{ st.EnrollmentNo }}</div><h3 style="margin:0">{{ st.Name }}</h3></div>
            <button class="tk-btn tk-btn-sm" type="button" (click)="selectedStudent.set(null)">×</button>
          </div>
          @if (feeSummary(); as fs) {
            <div class="tk-grid-3" style="margin-bottom:14px">
              <div class="tk-card" style="padding:12px"><div class="tk-eyebrow">Payable</div><strong>₹{{ fs.AmountPayable | number }}</strong></div>
              <div class="tk-card" style="padding:12px"><div class="tk-eyebrow">Paid</div><strong style="color:var(--tk-emerald)">₹{{ fs.AmountPaid | number }}</strong></div>
              <div class="tk-card" style="padding:12px"><div class="tk-eyebrow">Due</div><strong style="color:var(--tk-rose)">₹{{ fs.AmountDue | number }}</strong></div>
            </div>
            @for (d of fs.CurrentDueInstallments; track d.Id) {
              <div style="padding:8px 10px;border:1px solid var(--tk-border);border-radius:8px;margin-bottom:6px;display:flex;justify-content:space-between">
                <span>{{ d.InstallmentName }} ({{ d.CategoryName }})</span><strong>₹{{ d.PayableAmount | number }}</strong>
              </div>
            } @empty { <p style="font-size:12.5px;color:var(--tk-muted)">Zero pending dues.</p> }
          }
        </div>
      </div>
    }
  `
})
export class StudentsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'roster' | 'attendance' | 'houses' | 'promote' | 'releases'>('roster');
  readonly students = signal<StudentItem[]>([]);
  readonly batches = signal<BatchItem[]>([]);
  readonly houses = signal<any[]>([]);
  readonly releases = signal<any[]>([]);
  readonly selectedStudent = signal<StudentItem | null>(null);
  readonly feeSummary = signal<InstallmentSummary | null>(null);
  readonly toast = signal('');

  keyword = '';
  attendanceDate = new Date().toISOString().slice(0, 10);
  attMap: Record<string, string> = {};
  houseForm = { Name: '', Motto: '' };
  relForm = { StudentName: '', ClearanceStatus: 'Fee & Library Cleared' };
  promoteStudentId = '';
  promoteBatchId = '';

  ngOnInit(): void { this.loadStudents(); }

  loadStudents(): void {
    forkJoin({
      st: this.api.searchStudents(this.keyword),
      batches: this.api.listBatches(),
      houses: this.api.listResource('/api/v1/house'),
      releases: this.api.listResource('/api/v1/student-releases')
    }).subscribe(res => {
      const list = res.st.Items || [];
      this.students.set(list);
      this.batches.set(res.batches);
      this.houses.set(res.houses);
      this.releases.set(res.releases);
      for (const s of list) { if (!this.attMap[s.Id]) this.attMap[s.Id] = 'Present'; }
    });
  }

  setAtt(id: string, ev: Event): void { this.attMap[id] = (ev.target as HTMLSelectElement).value; }
  saveAttendance(): void {
    const recs = this.students().map(s => ({ StudentId: s.Id, BatchId: s.BatchId, Status: this.attMap[s.Id] || 'Present' }));
    this.api.markStudentAttendance(this.attendanceDate, recs).subscribe(() => this.toast.set(`Saved attendance for ${recs.length} students.`));
  }
  openProfile(s: StudentItem): void { this.selectedStudent.set(s); this.feeSummary.set(null); this.api.getStudentFeeSummary(s.Id).subscribe(fs => this.feeSummary.set(fs)); }
  addHouse(): void { if (this.houseForm.Name) this.api.createResource('/api/v1/house', this.houseForm).subscribe(() => { this.houseForm.Name = ''; this.loadStudents(); }); }
  addRelease(): void { if (this.relForm.StudentName) this.api.createResource('/api/v1/student-releases', this.relForm).subscribe(() => { this.relForm.StudentName = ''; this.loadStudents(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => this.loadStudents()); }
  runPromote(): void {
    if (!this.promoteStudentId || !this.promoteBatchId) return;
    const b = this.batches().find(x => x.Id === this.promoteBatchId);
    this.api.promoteStudents({ StudentIds: [this.promoteStudentId], TargetBatchId: this.promoteBatchId, TargetCourseId: b?.CourseId }).subscribe(() => {
      this.toast.set('Student promoted to new batch.'); this.loadStudents();
    });
  }
}
