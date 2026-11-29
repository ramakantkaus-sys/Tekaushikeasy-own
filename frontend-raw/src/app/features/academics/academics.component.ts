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
        <div class="tk-eyebrow">Curriculum, R2 Media &amp; Assessments</div>
        <h1 class="tk-title">Academics, LMS &amp; Exams</h1>
        <p class="tk-sub">Manage courses, batches, subjects, R2 digital assets &amp; online assessments.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="exportCsv()"><i class="ri-download-line"></i>Export Courses CSV</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="newCourseOpen.set(true)"><i class="ri-add-line"></i>Add Course</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='courses'" (click)="tab.set('courses')">Courses ({{ courses().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='batches'" (click)="tab.set('batches')">Batches ({{ batches().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='lms'" (click)="tab.set('lms')">LMS &amp; R2 Storage</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='exams'" (click)="tab.set('exams')">Online Assessments ({{ exams().length }})</button>
    </div>

    @if (tab() === 'courses') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Order</th><th>Code</th><th>Course Name</th><th>Description</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (c of courses(); track c.Id) {
              <tr>
                <td class="tk-mono">{{ c.Order }}</td>
                <td class="tk-mono">{{ c.Code }}</td>
                <td><strong>{{ c.Name }}</strong></td>
                <td>{{ c.Description || '--' }}</td>
                <td><span class="tk-badge tk-badge-emerald">{{ c.IsPublished ? 'Published' : 'Draft' }}</span></td>
                <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="deleteCourse(c.Id)">Delete</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'batches') {
      <div class="tk-grid-3">
        @for (b of batches(); track b.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="font-size:16px">{{ b.Name }}</strong>
              <span class="tk-badge tk-badge-indigo">Sec {{ b.Section }}</span>
            </div>
            <div style="font-size:12.5px;color:var(--tk-muted);margin-top:6px">
              Course: {{ b.Course }} • Code: {{ b.Code }}<br>
              Capacity: {{ b.Capacity }} • AY: {{ b.AcademicYear }}
            </div>
          </div>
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
          <div class="tk-alert tk-alert-ok" style="margin-top:12px">
            <span class="tk-mono" style="word-break:break-all">Stored in R2! Presigned playback URL: <a [href]="uploadedUrl()" target="_blank" style="text-decoration:underline">Open File</a></span>
          </div>
        }
      </div>

      <div class="tk-grid-3">
        @for (l of lmsCourses(); track l.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between">
              <strong style="font-size:15px">{{ l.Title }}</strong>
              <span class="tk-badge tk-badge-emerald">{{ l.IsPublished ? 'Live' : 'Draft' }}</span>
            </div>
            <p style="font-size:12.5px;color:var(--tk-muted);margin:8px 0 0">{{ l.Description || 'Self-hosted Teckausigy LMS curriculum.' }}</p>
          </div>
        }
      </div>
    }

    @if (tab() === 'exams') {
      <div class="tk-grid-2">
        @for (ex of exams(); track ex.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>{{ ex.Title }}</strong>
              <span class="tk-badge tk-badge-indigo">{{ ex.Status }}</span>
            </div>
            <p style="font-size:12.5px;color:var(--tk-muted);margin:6px 0">{{ ex.Description || 'Online Assessment' }}</p>
            <div class="tk-mono" style="font-size:12px">Duration: {{ ex.DurationMinutes }} mins • Total Marks: {{ ex.TotalMarks }}</div>
          </div>
        } @empty {
          <div class="tk-card">No online assessments found.</div>
        }
      </div>
    }

    @if (newCourseOpen()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal">
          <div style="display:flex;justify-content:space-between;margin-bottom:12px">
            <h3 style="margin:0">Create Course</h3>
            <button class="tk-btn tk-btn-sm" type="button" (click)="newCourseOpen.set(false)">×</button>
          </div>
          <form (ngSubmit)="saveCourse()">
            <div class="tk-field"><label>Course Name</label><input class="tk-input" [(ngModel)]="form.Name" name="cn" required /></div>
            <div class="tk-field"><label>Course Code</label><input class="tk-input" [(ngModel)]="form.Code" name="cc" required /></div>
            <div class="tk-field"><label>Description</label><textarea class="tk-textarea" rows="2" [(ngModel)]="form.Description" name="cd"></textarea></div>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              <button class="tk-btn" type="button" (click)="newCourseOpen.set(false)">Cancel</button>
              <button class="tk-btn tk-btn-primary" type="submit">Save Course</button>
            </div>
          </form>
        </div>
      </div>
    }
  `
})
export class AcademicsComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly tab = signal<'courses' | 'batches' | 'lms' | 'exams'>('courses');
  readonly courses = signal<CourseItem[]>([]);
  readonly batches = signal<BatchItem[]>([]);
  readonly lmsCourses = signal<LmsCourse[]>([]);
  readonly exams = signal<any[]>([]);
  readonly newCourseOpen = signal(false);
  readonly uploading = signal(false);
  readonly uploadedUrl = signal('');
  readonly toast = signal('');

  selectedFile: File | null = null;
  form = { Name: '', Code: '', Description: '' };

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    forkJoin({
      courses: this.api.listCourses(),
      batches: this.api.listBatches(),
      lms: this.api.listLmsCourses(),
      exams: this.api.listAssessments()
    }).subscribe(res => {
      this.courses.set(res.courses);
      this.batches.set(res.batches);
      this.lmsCourses.set(res.lms);
      this.exams.set(res.exams);
    });
  }

  saveCourse(): void {
    this.api.createCourse(this.form).subscribe(() => {
      this.toast.set(`Course ${this.form.Name} created.`);
      this.form = { Name: '', Code: '', Description: '' };
      this.newCourseOpen.set(false);
      this.loadAll();
    });
  }

  deleteCourse(id: string): void {
    this.api.deleteCourse(id).subscribe(() => {
      this.toast.set('Course removed.');
      this.loadAll();
    });
  }

  exportCsv(): void {
    this.api.exportCoursesCsv().subscribe(blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'teckausigy_courses.csv';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  onFileSelected(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.selectedFile = input.files?.[0] || null;
  }

  uploadToR2(): void {
    if (!this.selectedFile) return;
    this.uploading.set(true);
    this.api.uploadLmsAsset(this.selectedFile).subscribe({
      next: res => { this.uploading.set(false); this.uploadedUrl.set(res.Url); this.toast.set(`Uploaded ${res.Key}`); },
      error: () => { this.uploading.set(false); }
    });
  }
}
