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
        <div class="tk-eyebrow">Admissions Funnel, Counsellors &amp; Webhooks</div>
        <h1 class="tk-title">Admissions CRM</h1>
        <p class="tk-sub">Kanban pipeline stages, counsellors, follow-ups, Razorpay payment links, inbound webhooks &amp; enrollment.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="loadCrm()"><i class="ri-refresh-line"></i>Refresh</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="createModalOpen.set(true)"><i class="ri-user-add-line"></i>New Enquiry</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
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
        <button type="button" class="tk-tab" [class.active]="view()==='kanban'" (click)="view.set('kanban')">Kanban</button>
        <button type="button" class="tk-tab" [class.active]="view()==='table'" (click)="view.set('table')">List ({{ enquiries().length }})</button>
        <button type="button" class="tk-tab" [class.active]="view()==='stages'" (click)="view.set('stages')">Stages ({{ stages().length }})</button>
        <button type="button" class="tk-tab" [class.active]="view()==='agents'" (click)="view.set('agents')">Counsellors ({{ agents().length }})</button>
        <button type="button" class="tk-tab" [class.active]="view()==='webhooks'" (click)="view.set('webhooks')">Inbound Webhooks</button>
      </div>
      <div style="display:flex;gap:8px;min-width:250px" *ngIf="view()==='kanban' || view()==='table'">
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
                    @for (opt of stages(); track opt.Id) { <option [value]="opt.Id">{{ opt.Name }}</option> }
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
    }

    @if (view() === 'table') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Enquiry #</th><th>Student</th><th>Parent</th><th>Mobile</th><th>Course</th><th>Stage</th><th>Priority</th><th>Actions</th></tr></thead>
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

    @if (view() === 'stages') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="stageForm.Name" placeholder="Stage Name (e.g. Campus Tour)" />
          <input class="tk-input" type="number" [(ngModel)]="stageForm.SlaHours" placeholder="SLA Hours" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addStage()">Add Pipeline Stage</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Order</th><th>Stage Name</th><th>SLA Hours</th><th>Leads</th><th>Action</th></tr></thead>
          <tbody>
            @for (st of stages(); track st.Id) {
              <tr>
                <td class="tk-mono">{{ st.SequenceOrder }}</td><td><strong>{{ st.Name }}</strong></td><td>{{ st.SlaHours }}h</td><td>{{ st.Enquiries.length }}</td>
                <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="delStage(st.Id)">Delete</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (view() === 'agents') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="agentForm.Name" placeholder="Counsellor Name" />
          <input class="tk-input" [(ngModel)]="agentForm.EmployeeCode" placeholder="Employee Code" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addAgent()">Add Counsellor</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (a of agents(); track a.Id) {
          <div class="tk-card">
            <strong>{{ a.Name }}</strong>
            <div class="tk-mono" style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ a.EmployeeCode }} • Caller: {{ a.IsCaller }} • Counsellor: {{ a.IsCounsellor }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="delAgent(a.Id)">Remove</button>
          </div>
        }
      </div>
    }

    @if (view() === 'webhooks' && webhookCfg(); as wh) {
      <div class="tk-card">
        <h3 style="margin:0 0 10px;font-size:15.5px">Inbound Lead Webhook Providers (Shiksha, Meta, Google, JustDial)</h3>
        <div class="tk-mono" style="font-size:12px;margin-bottom:12px">Strategy: {{ wh.AssignmentStrategy }} • Key: {{ wh.ApiKey }}</div>
        @for (p of wh.SupportedProviders || []; track p.Provider) {
          <div style="padding:10px;border:1px solid var(--tk-border);border-radius:10px;margin-bottom:8px;background:#f8faff">
            <strong>{{ p.DisplayName }}</strong>
            <div class="tk-mono" style="font-size:11.5px;color:var(--tk-indigo);word-break:break-all">{{ p.WebhookUrl }}</div>
          </div>
        }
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
                  <option value="Hot">Hot</option><option value="Warm">Warm</option><option value="Cold">Cold</option>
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
            <div><div class="tk-mono" style="font-size:11.5px;color:var(--tk-indigo)">{{ lead.EnquiryNo }}</div><h3 style="margin:0">{{ lead.FullName }}</h3></div>
            <button class="tk-btn tk-btn-sm" type="button" (click)="selectedLead.set(null)">×</button>
          </div>
          <div class="tk-grid-2" style="background:#f8faff;padding:12px;border-radius:10px;margin-bottom:14px;font-size:12.5px">
            <div><strong>Mobile:</strong> {{ lead.Mobile }}</div><div><strong>Email:</strong> {{ lead.Email || '--' }}</div>
            <div><strong>Course:</strong> {{ lead.CourseName || 'General' }}</div><div><strong>Status:</strong> {{ lead.StageName || lead.Status }}</div>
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
  readonly view = signal<'kanban' | 'table' | 'stages' | 'agents' | 'webhooks'>('kanban');
  readonly stages = signal<AdmissionStage[]>([]);
  readonly enquiries = signal<EnquiryItem[]>([]);
  readonly courses = signal<CourseItem[]>([]);
  readonly agents = signal<any[]>([]);
  readonly webhookCfg = signal<any>(null);
  readonly crmDash = signal<CrmDashboardData | null>(null);
  readonly selectedLead = signal<EnquiryItem | null>(null);
  readonly createModalOpen = signal(false);
  readonly toast = signal('');

  searchText = '';
  noteText = '';
  stageForm = { Name: '', SlaHours: 24 };
  agentForm = { Name: '', EmployeeCode: 'EMP-99' };
  newLead: Partial<EnquiryItem> = { StudentName: '', FatherName: '', Mobile: '', Email: '', CourseId: '', LeadPriority: 'Warm', Remarks: '' };

  ngOnInit(): void { this.loadCrm(); }

  loadCrm(): void {
    forkJoin({
      stages: this.api.getCrmStages(),
      enqs: this.api.searchEnquiries(this.searchText),
      dash: this.api.getCrmDashboard(),
      courses: this.api.listCourses(),
      agents: this.api.getEnquiryAgents(),
      wh: this.api.getCrmWebhook()
    }).subscribe(res => {
      this.stages.set(res.stages); this.enquiries.set(res.enqs); this.crmDash.set(res.dash);
      this.courses.set(res.courses); this.agents.set(res.agents); this.webhookCfg.set(res.wh);
    });
  }

  search(): void { this.api.searchEnquiries(this.searchText).subscribe(rows => this.enquiries.set(rows)); }
  moveStage(id: string, ev: Event): void {
    this.api.moveEnquiryStage(id, (ev.target as HTMLSelectElement).value).subscribe(() => { this.toast.set('Stage updated.'); this.loadCrm(); });
  }
  openDetail(id: string): void { this.api.getEnquiryById(id).subscribe(lead => this.selectedLead.set(lead)); }
  createEnquiry(): void {
    this.api.createEnquiry(this.newLead).subscribe(created => {
      this.toast.set(`Created enquiry ${created.EnquiryNo}`); this.createModalOpen.set(false);
      this.newLead = { StudentName: '', FatherName: '', Mobile: '', Email: '', CourseId: '', LeadPriority: 'Warm', Remarks: '' };
      this.loadCrm();
    });
  }
  saveNote(id: string): void { if (this.noteText.trim()) this.api.addEnquiryNote(id, this.noteText.trim()).subscribe(() => { this.noteText = ''; this.openDetail(id); }); }
  doOffer(id: string): void { this.api.generateOffer(id, { OfferSeatLockAmount: 25000, OfferScholarshipPercent: 10, Remarks: 'Provisional Offer' }).subscribe(r => this.toast.set(`Offer ${r.OfferNumber} created.`)); }
  doPaymentLink(id: string): void { this.api.requestEnquiryPayment({ EnquiryId: id, Amount: 500, Category: 'ApplicationFee' }).subscribe(r => this.toast.set(`Razorpay demand ${r.DemandNumber} created.`)); }
  doConvert(id: string): void { this.api.convertEnquiryToStudent(id).subscribe(r => { this.toast.set(`Converted to Student SIS: ${r.EnrollmentNo}`); this.selectedLead.set(null); this.loadCrm(); }); }
  removeEnquiry(id: string): void { this.api.deleteEnquiry(id).subscribe(() => { this.toast.set('Enquiry deleted.'); this.loadCrm(); }); }
  addStage(): void { if (this.stageForm.Name) this.api.createCrmStage(this.stageForm).subscribe(() => { this.stageForm.Name = ''; this.loadCrm(); }); }
  delStage(id: string): void { this.api.deleteCrmStage(id).subscribe(() => this.loadCrm()); }
  addAgent(): void { if (this.agentForm.Name) this.api.createEnquiryAgent(this.agentForm).subscribe(() => { this.agentForm.Name = ''; this.loadCrm(); }); }
  delAgent(id: string): void { this.api.deleteEnquiryAgent(id).subscribe(() => this.loadCrm()); }
}
