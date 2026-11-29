import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AdmissionStage, CourseItem, CrmDashboardData, EnquiryItem } from '../../core/models/erp.models';

@Component({
  selector: 'app-crm',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    .kanban { display: flex; gap: 14px; overflow-x: auto; padding-bottom: 10px; align-items: flex-start; }
    .stage-col { min-width: 270px; width: 270px; background: #f1f5ff; border: 1px solid var(--tk-border); border-radius: 14px; padding: 12px; }
    .lead-card { background: #fff; border: 1px solid var(--tk-border); border-radius: 11px; padding: 11px; margin-bottom: 10px; box-shadow: var(--tk-shadow); }
  `],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Admissions Funnel &amp; Counselling</div>
        <h1 class="tk-title">Admissions CRM</h1>
        <p class="tk-sub">Kanban pipeline stages, follow-ups, Razorpay payment links, offers &amp; 1-click enrollment.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="loadCrm()"><i class="ri-refresh-line"></i>Refresh</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="createModalOpen.set(true)"><i class="ri-user-add-line"></i>New Enquiry</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok">
        <span>{{ toast() }}</span>
        <button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button>
      </div>
    }

    @if (crmDash(); as d) {
      <div class="tk-grid-4" style="margin-bottom:16px">
        <div class="tk-card"><div class="tk-eyebrow">Total Enquiries</div><div style="font-size:24px;font-weight:700">{{ d.TotalEnquiries }}</div></div>
        <div class="tk-card"><div class="tk-eyebrow">Conversion Rate</div><div style="font-size:24px;font-weight:700">{{ d.ConversionRate }}%</div></div>
        <div class="tk-card"><div class="tk-eyebrow">Pending Follow-Ups</div><div style="font-size:24px;font-weight:700">{{ d.FollowUpsPending }}</div></div>
        <div class="tk-card"><div class="tk-eyebrow">Enquiries Today</div><div style="font-size:24px;font-weight:700">{{ d.EnquiriesToday }}</div></div>
      </div>
    }

    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:14px">
      <div class="tk-tabs" style="margin-bottom:0">
        <button type="button" class="tk-tab" [class.active]="view()==='kanban'" (click)="view.set('kanban')">Kanban Board</button>
        <button type="button" class="tk-tab" [class.active]="view()==='table'" (click)="view.set('table')">List View ({{ enquiries().length }})</button>
      </div>
      <div style="display:flex;gap:8px;min-width:260px">
        <input class="tk-input" [(ngModel)]="searchText" (keyup.enter)="search()" placeholder="Search student, mobile, enquiry no..." />
        <button class="tk-btn" type="button" (click)="search()">Filter</button>
      </div>
    </div>

    @if (view() === 'kanban') {
      <div class="kanban">
        @for (st of stages(); track st.Id) {
          <div class="stage-col">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <strong style="font-size:13.5px">{{ st.Name }}</strong>
              <span class="tk-badge tk-badge-indigo">{{ st.Enquiries.length }}</span>
            </div>
            @for (lead of st.Enquiries; track lead.Id) {
              <div class="lead-card">
                <div style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start">
                  <strong style="font-size:13.5px">{{ lead.FullName }}</strong>
                  <span class="tk-badge" [ngClass]="lead.LeadPriority==='Hot'?'tk-badge-rose':lead.LeadPriority==='Warm'?'tk-badge-amber':'tk-badge-cyan'">{{ lead.LeadPriority || 'Warm' }}</span>
                </div>
                <div style="font-size:11.5px;color:var(--tk-muted);margin:4px 0 8px">
                  {{ lead.EnquiryNo }} • {{ lead.CourseName || 'General' }}<br>{{ lead.Mobile }}
                </div>
                <div style="display:flex;gap:6px;align-items:center">
                  <select class="tk-select" style="padding:4px 6px;font-size:11.5px" [value]="lead.StageId" (change)="moveStage(lead.Id, $event)">
                    @for (opt of stages(); track opt.Id) {
                      <option [value]="opt.Id">{{ opt.Name }}</option>
                    }
                  </select>
                  <button class="tk-btn tk-btn-sm" type="button" (click)="openDetail(lead.Id)">Manage</button>
                </div>
              </div>
            } @empty {
              <div style="font-size:12px;color:var(--tk-outline);text-align:center;padding:12px">No leads in stage</div>
            }
          </div>
        }
      </div>
    } @else {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead>
            <tr><th>Enquiry #</th><th>Student</th><th>Parent</th><th>Mobile</th><th>Course</th><th>Stage</th><th>Priority</th><th>Actions</th></tr>
          </thead>
          <tbody>
            @for (e of enquiries(); track e.Id) {
              <tr>
                <td class="tk-mono">{{ e.EnquiryNo }}</td>
                <td><strong>{{ e.FullName }}</strong></td>
                <td>{{ e.FatherName || '--' }}</td>
                <td>{{ e.Mobile }}</td>
                <td>{{ e.CourseName || '--' }}</td>
                <td><span class="tk-badge tk-badge-indigo">{{ e.StageName || e.Status }}</span></td>
                <td>{{ e.LeadPriority }}</td>
                <td style="display:flex;gap:6px">
                  <button class="tk-btn tk-btn-sm" type="button" (click)="openDetail(e.Id)">Inspect</button>
                  <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="removeEnquiry(e.Id)">Delete</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (createModalOpen()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
            <h3 style="margin:0">New Admission Enquiry</h3>
            <button class="tk-btn tk-btn-sm" type="button" (click)="createModalOpen.set(false)">×</button>
          </div>
          <form (ngSubmit)="createEnquiry()">
            <div class="tk-grid-2">
              <div class="tk-field"><label>Student Name</label><input class="tk-input" [(ngModel)]="newLead.StudentName" name="sn" required /></div>
              <div class="tk-field"><label>Parent Name</label><input class="tk-input" [(ngModel)]="newLead.FatherName" name="fn" /></div>
              <div class="tk-field"><label>Mobile</label><input class="tk-input" [(ngModel)]="newLead.Mobile" name="mob" required /></div>
              <div class="tk-field"><label>Email</label><input class="tk-input" [(ngModel)]="newLead.Email" name="em" type="email" /></div>
              <div class="tk-field">
                <label>Course</label>
                <select class="tk-select" [(ngModel)]="newLead.CourseId" name="cid">
                  <option value="">Select Course</option>
                  @for (c of courses(); track c.Id) { <option [value]="c.Id">{{ c.Name }}</option> }
                </select>
              </div>
              <div class="tk-field">
                <label>Priority</label>
                <select class="tk-select" [(ngModel)]="newLead.LeadPriority" name="prio">
                  <option value="Hot">Hot</option>
                  <option value="Warm">Warm</option>
                  <option value="Cold">Cold</option>
                </select>
              </div>
            </div>
            <div class="tk-field"><label>Remarks</label><textarea class="tk-textarea" rows="2" [(ngModel)]="newLead.Remarks" name="rem"></textarea></div>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              <button class="tk-btn" type="button" (click)="createModalOpen.set(false)">Cancel</button>
              <button class="tk-btn tk-btn-primary" type="submit">Create Enquiry</button>
            </div>
          </form>
        </div>
      </div>
    }

    @if (selectedLead(); as lead) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal" style="max-width:680px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <div>
              <div class="tk-mono" style="font-size:11.5px;color:var(--tk-indigo)">{{ lead.EnquiryNo }}</div>
              <h3 style="margin:0">{{ lead.FullName }}</h3>
            </div>
            <button class="tk-btn tk-btn-sm" type="button" (click)="selectedLead.set(null)">×</button>
          </div>

          <div class="tk-grid-2" style="background:#f8faff;padding:12px;border-radius:10px;margin-bottom:14px;font-size:12.5px">
            <div><strong>Mobile:</strong> {{ lead.Mobile }}</div>
            <div><strong>Email:</strong> {{ lead.Email || '--' }}</div>
            <div><strong>Course:</strong> {{ lead.CourseName || 'General' }}</div>
            <div><strong>Status:</strong> {{ lead.StageName || lead.Status }}</div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
            <button class="tk-btn tk-btn-sm" type="button" (click)="doOffer(lead.Id)">Generate Offer</button>
            <button class="tk-btn tk-btn-sm" type="button" (click)="doPaymentLink(lead.Id)">Request ₹500 Fee</button>
            <button class="tk-btn tk-btn-sm tk-btn-primary" type="button" (click)="doConvert(lead.Id)">Convert to Student SIS</button>
          </div>

          <div class="tk-field">
            <label>Log Quick Note / Follow-Up</label>
            <div style="display:flex;gap:8px">
              <input class="tk-input" [(ngModel)]="noteText" placeholder="Parent called, interested in morning batch..." />
              <button class="tk-btn tk-btn-primary" type="button" (click)="saveNote(lead.Id)">Save Note</button>
            </div>
          </div>

          <h4 style="margin:12px 0 8px;font-size:13px">Follow-Up Timeline</h4>
          @for (f of lead.FollowUps || []; track f.Id) {
            <div style="padding:8px 10px;border-radius:8px;background:#f8fafc;border:1px solid var(--tk-border);margin-bottom:6px;font-size:12.5px">
              <strong>{{ f.ActivityType }}</strong>: {{ f.Description }}
              <div style="font-size:11px;color:var(--tk-outline)">{{ f.CreatedByName }}</div>
            </div>
          }
        </div>
      </div>
    }
  `
})
export class CrmComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly view = signal<'kanban' | 'table'>('kanban');
  readonly stages = signal<AdmissionStage[]>([]);
  readonly enquiries = signal<EnquiryItem[]>([]);
  readonly courses = signal<CourseItem[]>([]);
  readonly crmDash = signal<CrmDashboardData | null>(null);
  readonly selectedLead = signal<EnquiryItem | null>(null);
  readonly createModalOpen = signal(false);
  readonly toast = signal('');

  searchText = '';
  noteText = '';
  newLead: Partial<EnquiryItem> = { StudentName: '', FatherName: '', Mobile: '', Email: '', CourseId: '', LeadPriority: 'Warm', Remarks: '' };

  ngOnInit(): void {
    this.loadCrm();
  }

  loadCrm(): void {
    forkJoin({
      stages: this.api.getCrmStages(),
      enqs: this.api.searchEnquiries(this.searchText),
      dash: this.api.getCrmDashboard(),
      courses: this.api.listCourses()
    }).subscribe(res => {
      this.stages.set(res.stages);
      this.enquiries.set(res.enqs);
      this.crmDash.set(res.dash);
      this.courses.set(res.courses);
    });
  }

  search(): void {
    this.api.searchEnquiries(this.searchText).subscribe(rows => this.enquiries.set(rows));
  }

  moveStage(id: string, ev: Event): void {
    const stageId = (ev.target as HTMLSelectElement).value;
    this.api.moveEnquiryStage(id, stageId).subscribe(() => {
      this.toast.set('Stage updated in PostgreSQL CRM.');
      this.loadCrm();
    });
  }

  openDetail(id: string): void {
    this.api.getEnquiryById(id).subscribe(lead => this.selectedLead.set(lead));
  }

  createEnquiry(): void {
    this.api.createEnquiry(this.newLead).subscribe(created => {
      this.toast.set(`Created enquiry ${created.EnquiryNo}`);
      this.createModalOpen.set(false);
      this.newLead = { StudentName: '', FatherName: '', Mobile: '', Email: '', CourseId: '', LeadPriority: 'Warm', Remarks: '' };
      this.loadCrm();
    });
  }

  saveNote(id: string): void {
    if (!this.noteText.trim()) return;
    this.api.addEnquiryNote(id, this.noteText.trim()).subscribe(() => {
      this.noteText = '';
      this.openDetail(id);
    });
  }

  doOffer(id: string): void {
    this.api.generateOffer(id, { OfferSeatLockAmount: 25000, OfferScholarshipPercent: 10, Remarks: 'Provisional Offer' }).subscribe(r => {
      this.toast.set(`Offer ${r.OfferNumber} created (₹${r.SeatLockAmount}).`);
    });
  }

  doPaymentLink(id: string): void {
    this.api.requestEnquiryPayment({ EnquiryId: id, Amount: 500, Category: 'ApplicationFee' }).subscribe(r => {
      this.toast.set(`Razorpay demand ${r.DemandNumber} created (${r.PaymentId}).`);
    });
  }

  doConvert(id: string): void {
    this.api.convertEnquiryToStudent(id).subscribe(r => {
      this.toast.set(`Converted to Student SIS: ${r.EnrollmentNo}`);
      this.selectedLead.set(null);
      this.loadCrm();
    });
  }

  removeEnquiry(id: string): void {
    this.api.deleteEnquiry(id).subscribe(() => {
      this.toast.set('Enquiry deleted.');
      this.loadCrm();
    });
  }
}
