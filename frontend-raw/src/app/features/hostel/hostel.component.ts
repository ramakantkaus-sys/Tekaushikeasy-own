import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-hostel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Residential Campus Management</div>
        <h1 class="tk-title">Hostel, Rooms &amp; Bed Allocations</h1>
        <p class="tk-sub">Manage hostel buildings, room capacities, warden assignments, and student bed allocations.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='hostels'" (click)="tab.set('hostels')">Hostels ({{ hostels().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='rooms'" (click)="tab.set('rooms')">Rooms ({{ rooms().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='allocs'" (click)="tab.set('allocs')">Allocations ({{ allocations().length }})</button>
    </div>

    @if (tab() === 'hostels') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="hostelForm.Name" placeholder="Hostel Name (e.g. Aryabhatta Boys)" />
          <input class="tk-input" [(ngModel)]="hostelForm.WardenName" placeholder="Warden Name" />
          <select class="tk-select" [(ngModel)]="hostelForm.Type"><option value="Boys">Boys</option><option value="Girls">Girls</option></select>
          <button class="tk-btn tk-btn-primary" type="button" (click)="addHostel()">Create Hostel</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (h of hostels(); track h.Id) {
          <div class="tk-card">
            <div style="display:flex;justify-content:space-between"><strong>{{ h.Name }}</strong><span class="tk-badge tk-badge-indigo">{{ h.Type }}</span></div>
            <div style="font-size:12px;color:var(--tk-muted);margin:6px 0">Warden: {{ h.WardenName || 'Assigned' }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/hostel', h.Id)">Delete</button>
          </div>
        }
      </div>
    }

    @if (tab() === 'rooms') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="roomForm.RoomNumber" placeholder="Room # (e.g. A-101)" />
          <input class="tk-input" [(ngModel)]="roomForm.HostelName" placeholder="Hostel Name" />
          <input class="tk-input" type="number" [(ngModel)]="roomForm.Capacity" placeholder="Beds" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addRoom()">Add Room</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Room #</th><th>Hostel</th><th>Bed Capacity</th><th>Action</th></tr></thead>
          <tbody>
            @for (r of rooms(); track r.Id) {
              <tr><td class="tk-mono"><strong>{{ r.RoomNumber }}</strong></td><td>{{ r.HostelName }}</td><td>{{ r.Capacity }} Beds</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/hostelroom', r.Id)">Delete</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'allocs') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="allocForm.StudentName" placeholder="Student Name" />
          <input class="tk-input" [(ngModel)]="allocForm.RoomNumber" placeholder="Room # (e.g. A-101)" />
          <input class="tk-input" type="number" [(ngModel)]="allocForm.MonthlyFee" placeholder="Monthly Fee (INR)" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addAlloc()">Allocate Bed</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Student</th><th>Room #</th><th>Monthly Fee</th><th>Action</th></tr></thead>
          <tbody>
            @for (a of allocations(); track a.Id) {
              <tr><td><strong>{{ a.StudentName }}</strong></td><td class="tk-mono">{{ a.RoomNumber }}</td><td>₹{{ a.MonthlyFee | number }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/hostel-allocation', a.Id)">Vacate</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `
})
export class HostelComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'hostels' | 'rooms' | 'allocs'>('hostels');
  readonly hostels = signal<any[]>([]);
  readonly rooms = signal<any[]>([]);
  readonly allocations = signal<any[]>([]);
  readonly toast = signal('');

  hostelForm = { Name: '', WardenName: '', Type: 'Boys' };
  roomForm = { RoomNumber: '', HostelName: '', Capacity: 4 };
  allocForm = { StudentName: '', RoomNumber: '', MonthlyFee: 6500 };

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      hostels: this.api.listResource('/api/v1/hostel'),
      rooms: this.api.listResource('/api/v1/hostelroom'),
      allocs: this.api.listResource('/api/v1/hostel-allocation')
    }).subscribe(r => { this.hostels.set(r.hostels); this.rooms.set(r.rooms); this.allocations.set(r.allocs); });
  }

  addHostel(): void {
    if (!this.hostelForm.Name) return;
    this.api.createResource('/api/v1/hostel', this.hostelForm).subscribe(() => { this.toast.set('Hostel saved.'); this.hostelForm.Name = ''; this.load(); });
  }
  addRoom(): void {
    if (!this.roomForm.RoomNumber) return;
    this.api.createResource('/api/v1/hostelroom', this.roomForm).subscribe(() => { this.toast.set('Room added.'); this.roomForm.RoomNumber = ''; this.load(); });
  }
  addAlloc(): void {
    if (!this.allocForm.StudentName) return;
    this.api.createResource('/api/v1/hostel-allocation', this.allocForm).subscribe(() => { this.toast.set('Room allocated.'); this.allocForm.StudentName = ''; this.load(); });
  }
  del(path: string, id: string): void {
    this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Removed.'); this.load(); });
  }
}
