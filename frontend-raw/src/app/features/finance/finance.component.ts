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
        <div class="tk-eyebrow">Razorpay Gateway &amp; Ledger ERP</div>
        <h1 class="tk-title">Tuition Finance &amp; Accounting</h1>
        <p class="tk-sub">Payment history, live Razorpay order checkout, official receipts &amp; Tally XML export.</p>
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
      <button type="button" class="tk-tab" [class.active]="tab()==='payments'" (click)="tab.set('payments')">Payment History ({{ payments().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='ledgers'" (click)="tab.set('ledgers')">Chart of Ledgers ({{ ledgers().length }})</button>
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
                <td>{{ p.Mode }}</td>
                <td><strong>₹{{ p.Amount | number }}</strong></td>
                <td><span class="tk-badge" [ngClass]="p.Status==='Completed'?'tk-badge-emerald':'tk-badge-amber'">{{ p.Status }}</span></td>
                <td>{{ p.PaymentDate | date:'mediumDate' }}</td>
                <td><button class="tk-btn tk-btn-sm" type="button" (click)="viewReceipt(p.PaymentId)">View Receipt</button></td>
              </tr>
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
              <tr>
                <td class="tk-mono">{{ l.Code }}</td>
                <td><strong>{{ l.Name }}</strong></td>
                <td>{{ l.GroupName }}</td>
                <td>₹{{ l.OpeningBalance | number }}</td>
                <td><strong>₹{{ l.CurrentBalance | number }}</strong></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (orderModal()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal">
          <div style="display:flex;justify-content:space-between;margin-bottom:12px">
            <h3 style="margin:0">Create Live Razorpay Order</h3>
            <button class="tk-btn tk-btn-sm" type="button" (click)="orderModal.set(false)">×</button>
          </div>
          <div class="tk-field"><label>Amount (INR)</label><input class="tk-input" type="number" [(ngModel)]="orderAmount" /></div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button class="tk-btn" type="button" (click)="orderModal.set(false)">Cancel</button>
            <button class="tk-btn tk-btn-primary" type="button" (click)="createOrder()">Generate Order ID</button>
          </div>
        </div>
      </div>
    }

    @if (receiptHtml()) {
      <div class="tk-modal-backdrop">
        <div class="tk-modal" style="max-width:640px">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px">
            <h3 style="margin:0">Official Fee Receipt</h3>
            <button class="tk-btn tk-btn-sm" type="button" (click)="receiptHtml.set('')">×</button>
          </div>
          <div style="border:1px solid var(--tk-border);border-radius:10px;padding:12px;background:#fff" [innerHTML]="receiptHtml()"></div>
        </div>
      </div>
    }
  `
})
export class FinanceComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly tab = signal<'payments' | 'ledgers'>('payments');
  readonly payments = signal<PaymentHistoryItem[]>([]);
  readonly ledgers = signal<any[]>([]);
  readonly orderModal = signal(false);
  readonly receiptHtml = signal('');
  readonly toast = signal('');

  orderAmount = 2500;

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    forkJoin({
      payments: this.api.getPaymentHistory(),
      ledgers: this.api.listLedgers()
    }).subscribe(res => {
      this.payments.set(res.payments);
      this.ledgers.set(res.ledgers);
    });
  }

  createOrder(): void {
    this.api.initiateOnlinePayment({ Amount: this.orderAmount }).subscribe(res => {
      this.toast.set(`Razorpay Order created: ${res.OrderId} (Key: ${res.PublishableKey})`);
      this.orderModal.set(false);
      this.loadAll();
    });
  }

  viewReceipt(paymentId: string): void {
    this.api.getReceiptHtml(paymentId).subscribe(html => this.receiptHtml.set(html));
  }

  downloadTally(): void {
    this.api.exportTallyVouchers().subscribe(xml => {
      const blob = new Blob([xml], { type: 'application/xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'teckausigy_tally_vouchers.xml';
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}
