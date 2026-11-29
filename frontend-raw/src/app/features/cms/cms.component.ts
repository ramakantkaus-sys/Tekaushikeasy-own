import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-cms',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Campus Portal, Engagement &amp; Operations</div>
        <h1 class="tk-title">CMS, Events, Activities &amp; Tasks</h1>
        <p class="tk-sub">Manage PostgreSQL campus events, news circulars, co-curricular competitions, and staff tasks.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='events'" (click)="tab.set('events')">Campus Events ({{ events().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='news'" (click)="tab.set('news')">News &amp; Circulars ({{ news().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='activities'" (click)="tab.set('activities')">Activities ({{ activities().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='tasks'" (click)="tab.set('tasks')">Staff Tasks ({{ tasks().length }})</button>
    </div>

    @if (tab() === 'events') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="evForm.Title" placeholder="Event Title" />
          <input class="tk-input" type="date" [(ngModel)]="evForm.StartDate" />
          <input class="tk-input" [(ngModel)]="evForm.Description" placeholder="Venue / Details" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addEvent()">Publish Event</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (ev of events(); track ev.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between"><strong>{{ ev.Title }}</strong><span class="tk-badge tk-badge-indigo">{{ ev.StartDate }}</span></div>
            <p style="font-size:12.5px;color:var(--tk-muted);margin:6px 0">{{ ev.Description || ev.EventType }}</p>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/cms/event', ev.Id)">Delete</button>
          </div>
        }
      </div>
    }

    @if (tab() === 'news') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="newsForm.Title" placeholder="Notice / Circular Headline" />
          <input class="tk-input" [(ngModel)]="newsForm.Summary" placeholder="Short Notice Summary" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addNews()">Post Circular</button>
        </div>
      </div>
      <div class="tk-grid-2">
        @for (n of news(); track n.Id) {
          <div class="tk-card">
            <strong>{{ n.Title }}</strong>
            <p style="font-size:12.5px;color:var(--tk-muted);margin:6px 0">{{ n.Summary }}</p>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/cms/news', n.Id)">Delete</button>
          </div>
        }
      </div>
    }

    @if (tab() === 'activities') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="actForm.Name" placeholder="Competition / Club (e.g. Robotics Olympiad)" />
          <input class="tk-input" [(ngModel)]="actForm.Category" placeholder="Category (STEM / Sports / Arts)" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addAct()">Create Activity</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (a of activities(); track a.Id) {
          <div class="tk-card">
            <strong>{{ a.Name }}</strong> <span class="tk-badge tk-badge-cyan">{{ a.Category }}</span>
            <div style="margin-top:8px"><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/activity-master', a.Id)">Delete</button></div>
          </div>
        }
      </div>
    }

    @if (tab() === 'tasks') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="taskForm.Title" placeholder="Task Title (e.g. Verify Scholarship Forms)" />
          <input class="tk-input" [(ngModel)]="taskForm.Assignee" placeholder="Assigned Staff" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addTask()">Assign Task</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Task</th><th>Assignee</th><th>Action</th></tr></thead>
          <tbody>
            @for (t of tasks(); track t.Id) {
              <tr><td><strong>{{ t.Title }}</strong></td><td>{{ t.Assignee || 'Staff' }}</td>
              <td><button class="tk-btn tk-btn-sm" type="button" (click)="del('/api/v1/tasks', t.Id)">Mark Done</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `
})
export class CmsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'events' | 'news' | 'activities' | 'tasks'>('events');
  readonly events = signal<any[]>([]);
  readonly news = signal<any[]>([]);
  readonly activities = signal<any[]>([]);
  readonly tasks = signal<any[]>([]);
  readonly toast = signal('');

  evForm = { Title: '', StartDate: new Date().toISOString().slice(0, 10), Description: '' };
  newsForm = { Title: '', Summary: '' };
  actForm = { Name: '', Category: 'STEM' };
  taskForm = { Title: '', Assignee: '' };

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      events: this.api.listResource('/api/v1/cms/event'),
      news: this.api.listResource('/api/v1/cms/news'),
      activities: this.api.listResource('/api/v1/activity-master'),
      tasks: this.api.listResource('/api/v1/tasks')
    }).subscribe(r => { this.events.set(r.events); this.news.set(r.news); this.activities.set(r.activities); this.tasks.set(r.tasks); });
  }

  addEvent(): void { if (this.evForm.Title) this.api.createResource('/api/v1/cms/event', this.evForm).subscribe(() => { this.toast.set('Event published.'); this.evForm.Title = ''; this.load(); }); }
  addNews(): void { if (this.newsForm.Title) this.api.createResource('/api/v1/cms/news', this.newsForm).subscribe(() => { this.toast.set('Circular posted.'); this.newsForm.Title = ''; this.load(); }); }
  addAct(): void { if (this.actForm.Name) this.api.createResource('/api/v1/activity-master', this.actForm).subscribe(() => { this.toast.set('Activity created.'); this.actForm.Name = ''; this.load(); }); }
  addTask(): void { if (this.taskForm.Title) this.api.createResource('/api/v1/tasks', this.taskForm).subscribe(() => { this.toast.set('Task assigned.'); this.taskForm.Title = ''; this.load(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Updated.'); this.load(); }); }
}
