import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-front-office',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Campus Security &amp; Helpdesk</div>
        <h1 class="tk-title">Visitors, Gate Pass &amp; Service Desk</h1>
        <p class="tk-sub">PostgreSQL visitor check-in/out log, early-exit student gate passes, and campus support tickets.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='visitors'" (click)="tab.set('visitors')">Visitors Log ({{ visitors().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='gate'" (click)="tab.set('gate')">Student Gate Pass ({{ passes().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='desk'" (click)="tab.set('desk')">Service Desk Tickets ({{ tickets().length }})</button>
    </div>

    @if (tab() === 'visitors') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="visForm.VisitorName" placeholder="Visitor Full Name" />
          <input class="tk-input" [(ngModel)]="visForm.Mobile" placeholder="Mobile Number" />
          <input class="tk-input" [(ngModel)]="visForm.Purpose" placeholder="Purpose (e.g. Admission Meeting)" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="checkIn()">Check-In Visitor</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Visitor</th><th>Mobile</th><th>Purpose</th><th>Check-In</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (v of visitors(); track v.Id) {
              <tr>
                <td><strong>{{ v.VisitorName }}</strong></td><td>{{ v.Mobile }}</td><td>{{ v.Purpose }}</td>
                <td class="tk-mono" style="font-size:12px">{{ v.CheckInAt | date:'short' }}</td>
                <td><span class="tk-badge" [ngClass]="v.CheckOutAt?'tk-badge-emerald':'tk-badge-amber'">{{ v.CheckOutAt ? 'Checked Out' : 'On Campus' }}</span></td>
                <td>
                  @if (!v.CheckOutAt) {
                    <button class="tk-btn tk-btn-sm" type="button" (click)="checkOut(v.Id)">Check Out</button>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'gate') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="gateForm.StudentName" placeholder="Student Name" />
          <input class="tk-input" [(ngModel)]="gateForm.GuardianName" placeholder="Escort / Guardian" />
          <input class="tk-input" [(ngModel)]="gateForm.Reason" placeholder="Exit Reason" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="issuePass()">Issue Gate Pass</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Student</th><th>Guardian</th><th>Reason</th><th>Action</th></tr></thead>
          <tbody>
            @for (p of passes(); track p.Id) {
              <tr><td><strong>{{ p.StudentName }}</strong></td><td>{{ p.GuardianName }}</td><td>{{ p.Reason }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/front-office/student-gate-pass', p.Id)">Close</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'desk') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="ticketForm.Subject" placeholder="Ticket Subject" />
          <input class="tk-input" [(ngModel)]="ticketForm.Category" placeholder="Category (IT / Transport / Fees)" />
          <select class="tk-select" [(ngModel)]="ticketForm.Priority"><option value="High">High</option><option value="Normal">Normal</option></select>
          <button class="tk-btn tk-btn-primary" type="button" (click)="addTicket()">Open Ticket</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Subject</th><th>Category</th><th>Priority</th><th>Action</th></tr></thead>
          <tbody>
            @for (t of tickets(); track t.Id) {
              <tr><td><strong>{{ t.Subject }}</strong></td><td>{{ t.Category }}</td><td><span class="tk-badge tk-badge-indigo">{{ t.Priority }}</span></td>
              <td><button class="tk-btn tk-btn-sm" type="button" (click)="del('/api/v1/service-request', t.Id)">Resolve</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `
})
export class FrontOfficeComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'visitors' | 'gate' | 'desk'>('visitors');
  readonly visitors = signal<any[]>([]);
  readonly passes = signal<any[]>([]);
  readonly tickets = signal<any[]>([]);
  readonly toast = signal('');

  visForm = { VisitorName: '', Mobile: '', Purpose: '' };
  gateForm = { StudentName: '', GuardianName: '', Reason: '' };
  ticketForm = { Subject: '', Category: 'General', Priority: 'Normal' };

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      visitors: this.api.searchVisitors(),
      passes: this.api.listResource('/api/v1/front-office/student-gate-pass'),
      tickets: this.api.listResource('/api/v1/service-request')
    }).subscribe(r => { this.visitors.set(r.visitors); this.passes.set(r.passes); this.tickets.set(r.tickets); });
  }

  checkIn(): void {
    if (!this.visForm.VisitorName) return;
    this.api.checkInVisitor(this.visForm).subscribe(() => { this.toast.set('Visitor checked in.'); this.visForm = { VisitorName: '', Mobile: '', Purpose: '' }; this.load(); });
  }
  checkOut(id: string): void { this.api.checkOutVisitor(id).subscribe(() => { this.toast.set('Visitor checked out.'); this.load(); }); }
  issuePass(): void { if (this.gateForm.StudentName) this.api.createResource('/api/v1/front-office/student-gate-pass', this.gateForm).subscribe(() => { this.toast.set('Gate pass issued.'); this.gateForm.StudentName = ''; this.load(); }); }
  addTicket(): void { if (this.ticketForm.Subject) this.api.createResource('/api/v1/service-request', this.ticketForm).subscribe(() => { this.toast.set('Ticket logged.'); this.ticketForm.Subject = ''; this.load(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Closed.'); this.load(); }); }
}
