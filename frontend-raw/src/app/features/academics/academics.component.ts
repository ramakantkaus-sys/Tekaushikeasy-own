import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { BatchItem, CourseItem, LmsCourse } from '../../core/models/erp.models';

@Component({
  selector: 'app-academics',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Curriculum, Timetable, Homework &amp; R2 Media</div>
        <h1 class="tk-title">Academics, Timetable &amp; LMS</h1>
        <p class="tk-sub">Courses, batches, subjects, class timetables, lesson plans, homework, holidays &amp; R2 LMS storage.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="exportCsv()"><i class="ri-download-line"></i>Export CSV</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="newCourseOpen.set(true)"><i class="ri-add-line"></i>Add Course</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='courses'" (click)="tab.set('courses')">Courses ({{ courses().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='batches'" (click)="tab.set('batches')">Batches ({{ batches().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='subjects'" (click)="tab.set('subjects')">Subjects ({{ subjects().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='timetable'" (click)="tab.set('timetable')">Timetable ({{ timetable().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='lessons'" (click)="tab.set('lessons')">Lesson Plans ({{ lessons().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='homework'" (click)="tab.set('homework')">Homework ({{ homework().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='holidays'" (click)="tab.set('holidays')">Holidays ({{ holidays().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='lms'" (click)="tab.set('lms')">LMS &amp; R2</button>
    </div>

    @if (tab() === 'courses') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Order</th><th>Code</th><th>Course Name</th><th>Description</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (c of courses(); track c.Id) {
              <tr><td class="tk-mono">{{ c.Order }}</td><td class="tk-mono">{{ c.Code }}</td><td><strong>{{ c.Name }}</strong></td><td>{{ c.Description || '--' }}</td>
              <td><span class="tk-badge tk-badge-emerald">{{ c.IsPublished ? 'Published' : 'Draft' }}</span></td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="deleteCourse(c.Id)">Delete</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'batches') {
      <div class="tk-grid-3">
        @for (b of batches(); track b.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between"><strong>{{ b.Name }}</strong><span class="tk-badge tk-badge-indigo">Sec {{ b.Section }}</span></div>
            <div style="font-size:12.5px;color:var(--tk-muted);margin-top:6px">Course: {{ b.Course }} • Capacity: {{ b.Capacity }}</div>
          </div>
        }
      </div>
    }

    @if (tab() === 'subjects') {
      <div class="tk-grid-4">
        @for (s of subjects(); track s.Id) {
          <div class="tk-card"><strong>{{ s.Name }}</strong><div class="tk-mono" style="font-size:12px;color:var(--tk-muted)">{{ s.Code }}</div></div>
        }
      </div>
    }

    @if (tab() === 'timetable') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="ttForm.DayPeriod" placeholder="Day & Period (e.g. Mon 09:00-09:45)" />
          <input class="tk-input" [(ngModel)]="ttForm.BatchName" placeholder="Class / Batch" />
          <input class="tk-input" [(ngModel)]="ttForm.SubjectTeacher" placeholder="Subject & Teacher" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addGeneric('/api/v1/timetable', ttForm, 'Timetable slot added.')">Add Slot</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Slot</th><th>Class / Batch</th><th>Subject &amp; Faculty</th><th>Action</th></tr></thead>
          <tbody>
            @for (t of timetable(); track t.Id) {
              <tr><td class="tk-mono">{{ t.DayPeriod }}</td><td><strong>{{ t.BatchName }}</strong></td><td>{{ t.SubjectTeacher }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="delGeneric('/api/v1/timetable', t.Id)">Delete</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'lessons') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="lpForm.Topic" placeholder="Lesson Plan Topic" />
          <input class="tk-input" [(ngModel)]="lpForm.Subject" placeholder="Subject & Class" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addGeneric('/api/v1/lessonplan', lpForm, 'Lesson plan saved.')">Add Lesson Plan</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (l of lessons(); track l.Id) {
          <div class="tk-card"><strong>{{ l.Topic }}</strong><div style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ l.Subject }}</div>
          <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="delGeneric('/api/v1/lessonplan', l.Id)">Delete</button></div>
        }
      </div>
    }

    @if (tab() === 'homework') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="hwForm.Title" placeholder="Homework Title" />
          <input class="tk-input" [(ngModel)]="hwForm.BatchName" placeholder="Class / Batch" />
          <input class="tk-input" type="date" [(ngModel)]="hwForm.DueDate" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addGeneric('/api/v1/homework', hwForm, 'Homework assigned.')">Assign Homework</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (h of homework(); track h.Id) {
          <div class="tk-card"><strong>{{ h.Title }}</strong><div class="tk-mono" style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ h.BatchName }} • Due {{ h.DueDate }}</div>
          <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="delGeneric('/api/v1/homework', h.Id)">Delete</button></div>
        }
      </div>
    }

    @if (tab() === 'holidays') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="holForm.Title" placeholder="Holiday Name" />
          <input class="tk-input" type="date" [(ngModel)]="holForm.Date" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addGeneric('/api/v1/holiday', holForm, 'Holiday added.')">Add Holiday</button>
        </div>
      </div>
      <div class="tk-grid-4">
        @for (h of holidays(); track h.Id) {
          <div class="tk-card"><strong>{{ h.Title }}</strong><div class="tk-mono" style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ h.Date }}</div>
          <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="delGeneric('/api/v1/holiday', h.Id)">Remove</button></div>
        }
      </div>
    }

    @if (tab() === 'lms') {
      <div class="tk-card" style="margin-bottom:16px">
        <h3 style="margin:0 0 10px;font-size:15.5px">Direct Upload to Cloudflare R2 Object Storage</h3>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
          <input type="file" (change)="onFileSelected($event)" />
          <button class="tk-btn tk-btn-primary" type="button" [disabled]="!selectedFile || uploading()" (click)="uploadToR2()">
            {{ uploading() ? 'Uploading to R2...' : 'Upload Asset to R2' }}
          </button>
        </div>
        @if (uploadedUrl()) {
          <div class="tk-alert tk-alert-ok" style="margin-top:12px"><span class="tk-mono" style="word-break:break-all">Stored in R2! <a [href]="uploadedUrl()" target="_blank" style="text-decoration:underline">Open File</a></span></div>
        }
      </div>
      <div class="tk-grid-3">
        @for (l of lmsCourses(); track l.Id) {
          <div class="tk-card"><strong>{{ l.Title }}</strong><p style="font-size:12.5px;color:var(--tk-muted);margin:6px 0 0">{{ l.Description }}</p></div>
        }
      </div>
    }

    @if (newCourseOpen()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal">
          <div style="display:flex;justify-content:space-between;margin-bottom:12px"><h3 style="margin:0">Create Course</h3><button class="tk-btn tk-btn-sm" type="button" (click)="newCourseOpen.set(false)">×</button></div>
          <form (ngSubmit)="saveCourse()">
            <div class="tk-field"><label>Course Name</label><input class="tk-input" [(ngModel)]="form.Name" name="cn" required /></div>
            <div class="tk-field"><label>Course Code</label><input class="tk-input" [(ngModel)]="form.Code" name="cc" required /></div>
            <div class="tk-field"><label>Description</label><textarea class="tk-textarea" rows="2" [(ngModel)]="form.Description" name="cd"></textarea></div>
            <div style="display:flex;justify-content:flex-end;gap:8px"><button class="tk-btn" type="button" (click)="newCourseOpen.set(false)">Cancel</button><button class="tk-btn tk-btn-primary" type="submit">Save Course</button></div>
          </form>
        </div>
      </div>
    }
  `
})
export class AcademicsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'courses' | 'batches' | 'subjects' | 'timetable' | 'lessons' | 'homework' | 'holidays' | 'lms'>('courses');
  readonly courses = signal<CourseItem[]>([]);
  readonly batches = signal<BatchItem[]>([]);
  readonly subjects = signal<any[]>([]);
  readonly timetable = signal<any[]>([]);
  readonly lessons = signal<any[]>([]);
  readonly homework = signal<any[]>([]);
  readonly holidays = signal<any[]>([]);
  readonly lmsCourses = signal<LmsCourse[]>([]);
  readonly newCourseOpen = signal(false);
  readonly uploading = signal(false);
  readonly uploadedUrl = signal('');
  readonly toast = signal('');

  selectedFile: File | null = null;
  form = { Name: '', Code: '', Description: '' };
  ttForm = { DayPeriod: '', BatchName: '', SubjectTeacher: '' };
  lpForm = { Topic: '', Subject: '' };
  hwForm = { Title: '', BatchName: '', DueDate: new Date().toISOString().slice(0, 10) };
  holForm = { Title: '', Date: new Date().toISOString().slice(0, 10) };

  ngOnInit(): void { this.loadAll(); }

  loadAll(): void {
    forkJoin({
      courses: this.api.listCourses(),
      batches: this.api.listBatches(),
      subjects: this.api.listSubjects(),
      timetable: this.api.listResource('/api/v1/timetable'),
      lessons: this.api.listResource('/api/v1/lessonplan'),
      homework: this.api.listResource('/api/v1/homework'),
      holidays: this.api.listResource('/api/v1/holiday'),
      lms: this.api.listLmsCourses()
    }).subscribe(res => {
      this.courses.set(res.courses); this.batches.set(res.batches); this.subjects.set(res.subjects);
      this.timetable.set(res.timetable); this.lessons.set(res.lessons); this.homework.set(res.homework);
      this.holidays.set(res.holidays); this.lmsCourses.set(res.lms);
    });
  }

  saveCourse(): void {
    this.api.createCourse(this.form).subscribe(() => { this.toast.set('Course created.'); this.form = { Name: '', Code: '', Description: '' }; this.newCourseOpen.set(false); this.loadAll(); });
  }
  deleteCourse(id: string): void { this.api.deleteCourse(id).subscribe(() => { this.toast.set('Course deleted.'); this.loadAll(); }); }
  addGeneric(path: string, body: any, msg: string): void {
    this.api.createResource(path, { ...body }).subscribe(() => { this.toast.set(msg); this.loadAll(); });
  }
  delGeneric(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => this.loadAll()); }
  exportCsv(): void {
    this.api.exportCoursesCsv().subscribe(blob => { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = 'teckausigy_courses.csv'; a.click(); URL.revokeObjectURL(u); });
  }
  onFileSelected(ev: Event): void { this.selectedFile = (ev.target as HTMLInputElement).files?.[0] || null; }
  uploadToR2(): void {
    if (!this.selectedFile) return;
    this.uploading.set(true);
    this.api.uploadLmsAsset(this.selectedFile).subscribe({
      next: res => { this.uploading.set(false); this.uploadedUrl.set(res.Url); this.toast.set(`Uploaded ${res.Key}`); },
      error: () => this.uploading.set(false)
    });
  }
}
