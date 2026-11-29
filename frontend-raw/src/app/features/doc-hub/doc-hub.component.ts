import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-doc-hub',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Official Documents &amp; Credentials</div>
        <h1 class="tk-title">Doc-Hub: Certificates, ID Cards &amp; TC</h1>
        <p class="tk-sub">Issue bonafide/achievement certificates, configure digital ID card templates, and manage transfer certificates.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='certs'" (click)="tab.set('certs')">Certificates ({{ certs().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='idcards'" (click)="tab.set('idcards')">Digital ID Cards ({{ idCards().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='tc'" (click)="tab.set('tc')">Transfer Certificates ({{ tcs().length }})</button>
    </div>

    @if (tab() === 'certs') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="certForm.RecipientName" placeholder="Student / Staff Name" />
          <select class="tk-select" [(ngModel)]="certForm.CertificateType">
            <option value="Bonafide">Bonafide Certificate</option>
            <option value="Merit">Academic Merit</option>
            <option value="Character">Character Certificate</option>
          </select>
          <input class="tk-input" [(ngModel)]="certForm.Remarks" placeholder="Citation / Year" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="issueCert()">Issue Certificate</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Recipient</th><th>Type</th><th>Citation</th><th>Action</th></tr></thead>
          <tbody>
            @for (c of certs(); track c.Id) {
              <tr><td><strong>{{ c.RecipientName }}</strong></td><td><span class="tk-badge tk-badge-indigo">{{ c.CertificateType }}</span></td><td>{{ c.Remarks || '--' }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/certificates', c.Id)">Revoke</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'idcards') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="idForm.HolderName" placeholder="Card Holder Name" />
          <input class="tk-input" [(ngModel)]="idForm.CardCode" placeholder="Roll / Emp Code" />
          <select class="tk-select" [(ngModel)]="idForm.HolderType"><option value="Student">Student</option><option value="Staff">Staff</option></select>
          <button class="tk-btn tk-btn-primary" type="button" (click)="issueId()">Generate ID Card</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (card of idCards(); track card.Id) {
          <div class="tk-card" style="border-top:4px solid var(--tk-indigo)">
            <div style="display:flex;justify-content:space-between"><strong>{{ card.HolderName }}</strong><span class="tk-badge tk-badge-emerald">{{ card.HolderType }}</span></div>
            <div class="tk-mono" style="font-size:12px;color:var(--tk-muted);margin:8px 0">ID: {{ card.CardCode || card.Id.slice(0,8) }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/idcards/issue', card.Id)">Deactivate</button>
          </div>
        }
      </div>
    }

    @if (tab() === 'tc') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="tcForm.StudentName" placeholder="Student Name" />
          <input class="tk-input" [(ngModel)]="tcForm.EnrollmentNo" placeholder="Enrollment #" />
          <input class="tk-input" [(ngModel)]="tcForm.Reason" placeholder="Reason for Leaving" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="issueTc()">Generate TC</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Student</th><th>Enrollment #</th><th>Reason</th><th>Action</th></tr></thead>
          <tbody>
            @for (t of tcs(); track t.Id) {
              <tr><td><strong>{{ t.StudentName }}</strong></td><td class="tk-mono">{{ t.EnrollmentNo }}</td><td>{{ t.Reason }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/tc', t.Id)">Delete</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `
})
export class DocHubComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'certs' | 'idcards' | 'tc'>('certs');
  readonly certs = signal<any[]>([]);
  readonly idCards = signal<any[]>([]);
  readonly tcs = signal<any[]>([]);
  readonly toast = signal('');

  certForm = { RecipientName: '', CertificateType: 'Bonafide', Remarks: '' };
  idForm = { HolderName: '', CardCode: '', HolderType: 'Student' };
  tcForm = { StudentName: '', EnrollmentNo: '', Reason: 'Parent Transfer' };

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      certs: this.api.listResource('/api/v1/certificates'),
      idCards: this.api.listResource('/api/v1/idcards/issue'),
      tcs: this.api.listResource('/api/v1/tc')
    }).subscribe(r => { this.certs.set(r.certs); this.idCards.set(r.idCards); this.tcs.set(r.tcs); });
  }

  issueCert(): void { if (this.certForm.RecipientName) this.api.createResource('/api/v1/certificates', this.certForm).subscribe(() => { this.toast.set('Certificate issued.'); this.certForm.RecipientName = ''; this.load(); }); }
  issueId(): void { if (this.idForm.HolderName) this.api.createResource('/api/v1/idcards/issue', this.idForm).subscribe(() => { this.toast.set('Digital ID generated.'); this.idForm.HolderName = ''; this.load(); }); }
  issueTc(): void { if (this.tcForm.StudentName) this.api.createResource('/api/v1/tc', this.tcForm).subscribe(() => { this.toast.set('Transfer Certificate issued.'); this.tcForm.StudentName = ''; this.load(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Updated.'); this.load(); }); }
}
