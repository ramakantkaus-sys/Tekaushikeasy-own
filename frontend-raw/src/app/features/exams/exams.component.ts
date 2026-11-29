import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-exams',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Assessment &amp; NEP 360° Engine</div>
        <h1 class="tk-title">Examinations, Question Banks &amp; Marksheets</h1>
        <p class="tk-sub">Exam schedules, question banks, marks entry, assignments, and printable CBSE/NEP 360 report cards.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="previewTemplate('nep360')"><i class="ri-printer-line"></i>NEP 360 Preview</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="previewTemplate('cbse-secondary')"><i class="ri-file-text-line"></i>CBSE Marksheet</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='schedules'" (click)="tab.set('schedules')">Exam Schedules ({{ schedules().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='qbank'" (click)="tab.set('qbank')">Question Banks ({{ qbanks().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='marks'" (click)="tab.set('marks')">Marks Register ({{ marks().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='assignments'" (click)="tab.set('assignments')">Assignments ({{ assignments().length }})</button>
    </div>

    @if (tab() === 'schedules') {
      <div class="tk-card" style="margin-bottom:16px">
        <h3 style="margin:0 0 10px;font-size:15px">Create Exam Schedule</h3>
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="newSched.Title" placeholder="Exam Name (e.g. Mid-Term 2026)" />
          <input class="tk-input" [(ngModel)]="newSched.Subject" placeholder="Subject" />
          <input class="tk-input" type="date" [(ngModel)]="newSched.ExamDate" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addSchedule()">Add Schedule</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Exam Title</th><th>Subject</th><th>Date</th><th>Room / Shift</th><th>Action</th></tr></thead>
          <tbody>
            @for (s of schedules(); track s.Id) {
              <tr>
                <td><strong>{{ s.Title }}</strong></td>
                <td>{{ s.Subject }}</td>
                <td class="tk-mono">{{ s.ExamDate }}</td>
                <td>{{ s.Shift || 'Morning' }}</td>
                <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/exam/schedule', s.Id)">Delete</button></td>
              </tr>
            } @empty { <tr><td colspan="5" style="text-align:center;color:var(--tk-muted)">No exam schedules added yet.</td></tr> }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'qbank') {
      <div class="tk-card" style="margin-bottom:16px">
        <h3 style="margin:0 0 10px;font-size:15px">New Question Bank</h3>
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="newQb.Title" placeholder="Bank Title (e.g. JEE Physics Vol 1)" />
          <input class="tk-input" [(ngModel)]="newQb.Subject" placeholder="Subject" />
          <input class="tk-input" type="number" [(ngModel)]="newQb.QuestionCount" placeholder="Questions" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addQb()">Create Bank</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (q of qbanks(); track q.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between"><strong>{{ q.Title }}</strong><span class="tk-badge tk-badge-indigo">{{ q.Subject }}</span></div>
            <div style="font-size:12px;color:var(--tk-muted);margin:6px 0">Questions: {{ q.QuestionCount || 0 }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/assessment-question-bank', q.Id)">Remove</button>
          </div>
        }
      </div>
    }

    @if (tab() === 'marks') {
      <div class="tk-card" style="margin-bottom:16px">
        <h3 style="margin:0 0 10px;font-size:15px">Record Student Marks</h3>
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="newMark.StudentName" placeholder="Student Name" />
          <input class="tk-input" [(ngModel)]="newMark.Subject" placeholder="Subject" />
          <input class="tk-input" type="number" [(ngModel)]="newMark.MarksObtained" placeholder="Score / 100" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addMark()">Save Marks</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Student</th><th>Subject</th><th>Score</th><th>Grade</th><th>Action</th></tr></thead>
          <tbody>
            @for (m of marks(); track m.Id) {
              <tr>
                <td><strong>{{ m.StudentName }}</strong></td>
                <td>{{ m.Subject }}</td>
                <td class="tk-mono">{{ m.MarksObtained }} / 100</td>
                <td><span class="tk-badge tk-badge-emerald">{{ m.MarksObtained >= 80 ? 'A+' : m.MarksObtained >= 60 ? 'A' : 'B' }}</span></td>
                <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/exam/marks', m.Id)">Delete</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'assignments') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="newAsg.Title" placeholder="Assignment Title" />
          <input class="tk-input" type="date" [(ngModel)]="newAsg.DueDate" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addAsg()">Publish Assignment</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (a of assignments(); track a.Id) {
          <div class="tk-card">
            <strong>{{ a.Title }}</strong>
            <div class="tk-mono" style="font-size:12px;color:var(--tk-muted);margin:6px 0">Due: {{ a.DueDate }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/assignments', a.Id)">Delete</button>
          </div>
        }
      </div>
    }

    @if (printHtml()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal" style="max-width:680px">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px">
            <h3 style="margin:0">Printable Report Card Preview</h3>
            <button class="tk-btn tk-btn-sm" type="button" (click)="printHtml.set('')">×</button>
          </div>
          <div style="border:1px solid var(--tk-border);border-radius:10px;padding:12px" [innerHTML]="printHtml()"></div>
        </div>
      </div>
    }
  `
})
export class ExamsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'schedules' | 'qbank' | 'marks' | 'assignments'>('schedules');
  readonly schedules = signal<any[]>([]);
  readonly qbanks = signal<any[]>([]);
  readonly marks = signal<any[]>([]);
  readonly assignments = signal<any[]>([]);
  readonly printHtml = signal('');
  readonly toast = signal('');

  newSched = { Title: '', Subject: '', ExamDate: new Date().toISOString().slice(0, 10), Shift: 'Morning' };
  newQb = { Title: '', Subject: '', QuestionCount: 25 };
  newMark = { StudentName: '', Subject: '', MarksObtained: 85 };
  newAsg = { Title: '', DueDate: new Date().toISOString().slice(0, 10) };

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      schedules: this.api.listResource('/api/v1/exam/schedule'),
      qbanks: this.api.listResource('/api/v1/assessment-question-bank'),
      marks: this.api.listResource('/api/v1/exam/marks'),
      assignments: this.api.listResource('/api/v1/assignments')
    }).subscribe(r => {
      this.schedules.set(r.schedules);
      this.qbanks.set(r.qbanks);
      this.marks.set(r.marks);
      this.assignments.set(r.assignments);
    });
  }

  addSchedule(): void {
    if (!this.newSched.Title) return;
    this.api.createResource('/api/v1/exam/schedule', this.newSched).subscribe(() => { this.toast.set('Exam schedule saved.'); this.newSched.Title = ''; this.load(); });
  }
  addQb(): void {
    if (!this.newQb.Title) return;
    this.api.createResource('/api/v1/assessment-question-bank', this.newQb).subscribe(() => { this.toast.set('Question bank created.'); this.newQb.Title = ''; this.load(); });
  }
  addMark(): void {
    if (!this.newMark.StudentName) return;
    this.api.createResource('/api/v1/exam/marks', this.newMark).subscribe(() => { this.toast.set('Marks saved.'); this.newMark.StudentName = ''; this.load(); });
  }
  addAsg(): void {
    if (!this.newAsg.Title) return;
    this.api.createResource('/api/v1/assignments', this.newAsg).subscribe(() => { this.toast.set('Assignment published.'); this.newAsg.Title = ''; this.load(); });
  }
  del(path: string, id: string): void {
    this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Deleted.'); this.load(); });
  }
  previewTemplate(tpl: string): void {
    this.api.getPrintableTemplateHtml(tpl).subscribe(h => this.printHtml.set(h));
  }
}
