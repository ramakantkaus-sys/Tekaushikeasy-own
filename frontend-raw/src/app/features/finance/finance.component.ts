import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { PaymentHistoryItem } from '../../core/models/erp.models';

@Component({
  selector: 'app-finance',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Razorpay Gateway, Waivers, Wallets &amp; Vouchers</div>
        <h1 class="tk-title">Tuition Finance &amp; Accounting</h1>
        <p class="tk-sub">Payment history, live Razorpay orders, fee categories, concessions, day book vouchers &amp; Tally XML.</p>
      </div>
      <div class="tk-actions">
        <button class="tk-btn" type="button" (click)="downloadTally()"><i class="ri-file-code-line"></i>Export Tally XML</button>
        <button class="tk-btn tk-btn-primary" type="button" (click)="orderModal.set(true)"><i class="ri-bank-card-line"></i>Create Razorpay Order</button>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='payments'" (click)="tab.set('payments')">Payments ({{ payments().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='categories'" (click)="tab.set('categories')">Fee Heads ({{ categories().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='waivers'" (click)="tab.set('waivers')">Waivers ({{ waivers().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='vouchers'" (click)="tab.set('vouchers')">Day Book Vouchers ({{ vouchers().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='ledgers'" (click)="tab.set('ledgers')">Ledgers ({{ ledgers().length }})</button>
    </div>

    @if (tab() === 'payments') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Ref #</th><th>Student</th><th>Mode</th><th>Amount</th><th>Status</th><th>Date</th><th>Receipt</th></tr></thead>
          <tbody>
            @for (p of payments(); track p.PaymentId) {
              <tr>
                <td class="tk-mono">{{ p.ReferenceNo || p.PaymentId.slice(0,8) }}</td>
                <td><strong>{{ p.FullName || 'Campus Payment' }}</strong><br><span class="tk-mono" style="font-size:11px;color:var(--tk-muted)">{{ p.EnrollmentNo }}</span></td>
                <td>{{ p.Mode }}</td><td><strong>₹{{ p.Amount | number }}</strong></td>
                <td><span class="tk-badge" [ngClass]="p.Status==='Completed'?'tk-badge-emerald':'tk-badge-amber'">{{ p.Status }}</span></td>
                <td>{{ p.PaymentDate | date:'mediumDate' }}</td>
                <td><button class="tk-btn tk-btn-sm" type="button" (click)="viewReceipt(p.PaymentId)">Receipt</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'categories') {
      <div class="tk-grid-4">
        @for (c of categories(); track c.Id) {
          <div class="tk-card"><strong>{{ c.Name }}</strong><div class="tk-mono" style="font-size:12px;color:var(--tk-muted)">{{ c.Code }}</div></div>
        }
      </div>
    }

    @if (tab() === 'waivers') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-3">
          <input class="tk-input" [(ngModel)]="waiverForm.Name" placeholder="Waiver Rule (e.g. Sibling 15%)" />
          <input class="tk-input" type="number" [(ngModel)]="waiverForm.Percent" placeholder="Discount %" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addWaiver()">Save Waiver Rule</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (w of waivers(); track w.Id) {
          <div class="tk-card"><strong>{{ w.Name }}</strong><span class="tk-badge tk-badge-emerald" style="margin-left:8px">{{ w.Percent }}% Off</span>
          <div style="margin-top:8px"><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/waiver', w.Id)">Delete</button></div></div>
        }
      </div>
    }

    @if (tab() === 'vouchers') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <select class="tk-select" [(ngModel)]="vchForm.VoucherType"><option value="Receipt">Receipt</option><option value="Payment">Payment</option><option value="Journal">Journal</option></select>
          <input class="tk-input" type="number" [(ngModel)]="vchForm.Amount" placeholder="Amount (INR)" />
          <input class="tk-input" [(ngModel)]="vchForm.Narration" placeholder="Narration" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addVoucher()">Post Voucher</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Voucher #</th><th>Type</th><th>Amount</th><th>Narration</th></tr></thead>
          <tbody>
            @for (v of vouchers(); track v.Id) {
              <tr><td class="tk-mono">{{ v.VoucherNo }}</td><td><span class="tk-badge tk-badge-indigo">{{ v.VoucherType }}</span></td><td><strong>₹{{ v.Amount | number }}</strong></td><td>{{ v.Narration }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'ledgers') {
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Code</th><th>Ledger Name</th><th>Group</th><th>Opening</th><th>Current Balance</th></tr></thead>
          <tbody>
            @for (l of ledgers(); track l.Id) {
              <tr><td class="tk-mono">{{ l.Code }}</td><td><strong>{{ l.Name }}</strong></td><td>{{ l.GroupName }}</td><td>₹{{ l.OpeningBalance | number }}</td><td><strong>₹{{ l.CurrentBalance | number }}</strong></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (orderModal()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal">
          <div style="display:flex;justify-content:space-between;margin-bottom:12px"><h3 style="margin:0">Create Live Razorpay Order</h3><button class="tk-btn tk-btn-sm" type="button" (click)="orderModal.set(false)">×</button></div>
          <div class="tk-field"><label>Amount (INR)</label><input class="tk-input" type="number" [(ngModel)]="orderAmount" /></div>
          <div style="display:flex;justify-content:flex-end;gap:8px"><button class="tk-btn" type="button" (click)="orderModal.set(false)">Cancel</button><button class="tk-btn tk-btn-primary" type="button" (click)="createOrder()">Generate Order ID</button></div>
        </div>
      </div>
    }

    @if (receiptHtml()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal" style="max-width:640px">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">Official Fee Receipt</h3><button class="tk-btn tk-btn-sm" type="button" (click)="receiptHtml.set('')">×</button></div>
          <div style="border:1px solid var(--tk-border);border-radius:10px;padding:12px;background:#fff" [innerHTML]="receiptHtml()"></div>
        </div>
      </div>
    }
  `
})
export class FinanceComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'payments' | 'categories' | 'waivers' | 'vouchers' | 'ledgers'>('payments');
  readonly payments = signal<PaymentHistoryItem[]>([]);
  readonly categories = signal<any[]>([]);
  readonly waivers = signal<any[]>([]);
  readonly vouchers = signal<any[]>([]);
  readonly ledgers = signal<any[]>([]);
  readonly orderModal = signal(false);
  readonly receiptHtml = signal('');
  readonly toast = signal('');

  orderAmount = 2500;
  waiverForm = { Name: '', Percent: 10 };
  vchForm = { VoucherType: 'Receipt', Amount: 1000, Narration: '' };

  ngOnInit(): void { this.loadAll(); }

  loadAll(): void {
    forkJoin({
      payments: this.api.getPaymentHistory(),
      categories: this.api.listFeeCategories(),
      waivers: this.api.listResource('/api/v1/waiver'),
      vouchers: this.api.listResource('/api/v1/voucher'),
      ledgers: this.api.listLedgers()
    }).subscribe(res => {
      this.payments.set(res.payments); this.categories.set(res.categories);
      this.waivers.set(res.waivers); this.vouchers.set(res.vouchers); this.ledgers.set(res.ledgers);
    });
  }

  createOrder(): void { this.api.initiateOnlinePayment({ Amount: this.orderAmount }).subscribe(r => { this.toast.set(`Razorpay Order: ${r.OrderId}`); this.orderModal.set(false); this.loadAll(); }); }
  viewReceipt(id: string): void { this.api.getReceiptHtml(id).subscribe(h => this.receiptHtml.set(h)); }
  addWaiver(): void { if (this.waiverForm.Name) this.api.createResource('/api/v1/waiver', this.waiverForm).subscribe(() => { this.waiverForm.Name = ''; this.loadAll(); }); }
  addVoucher(): void { if (this.vchForm.Narration) this.api.createResource('/api/v1/voucher', this.vchForm).subscribe(() => { this.toast.set('Voucher posted.'); this.vchForm.Narration = ''; this.loadAll(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => this.loadAll()); }
  downloadTally(): void {
    this.api.exportTallyVouchers().subscribe(xml => { const b = new Blob([xml], { type: 'application/xml' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = 'teckausigy_tally.xml'; a.click(); URL.revokeObjectURL(u); });
  }
}
