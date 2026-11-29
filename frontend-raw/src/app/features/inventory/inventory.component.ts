import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Campus Procurement, Stores &amp; Assets</div>
        <h1 class="tk-title">Inventory, Vendors &amp; Asset Allocation</h1>
        <p class="tk-sub">Track store stock, vendors, staff asset allocations, and purchase orders.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='items'" (click)="tab.set('items')">Store Items ({{ items().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='assets'" (click)="tab.set('assets')">Asset Allocations ({{ assets().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='vendors'" (click)="tab.set('vendors')">Vendors ({{ vendors().length }})</button>
    </div>

    @if (tab() === 'items') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="itemForm.Name" placeholder="Item Name (e.g. Lab Microscope)" />
          <input class="tk-input" [(ngModel)]="itemForm.Category" placeholder="Category" />
          <input class="tk-input" type="number" [(ngModel)]="itemForm.Quantity" placeholder="Stock Qty" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addItem()">Add Stock Item</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Item</th><th>Category</th><th>Available Qty</th><th>Action</th></tr></thead>
          <tbody>
            @for (it of items(); track it.Id) {
              <tr><td><strong>{{ it.Name }}</strong></td><td>{{ it.Category || 'General' }}</td><td class="tk-mono">{{ it.Quantity }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/inventory/items', it.Id)">Delete</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'assets') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="assetForm.ItemName" placeholder="Asset / Laptop / Kit" />
          <input class="tk-input" [(ngModel)]="assetForm.SerialNo" placeholder="Serial Number" />
          <input class="tk-input" [(ngModel)]="assetForm.AssignedTo" placeholder="Staff / Department" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addAsset()">Allocate Asset</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Asset</th><th>Serial #</th><th>Assigned To</th><th>Action</th></tr></thead>
          <tbody>
            @for (a of assets(); track a.Id) {
              <tr><td><strong>{{ a.ItemName }}</strong></td><td class="tk-mono">{{ a.SerialNo }}</td><td>{{ a.AssignedTo }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/inventory/asset-allocation', a.Id)">Release</button></td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'vendors') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="vendorForm.Name" placeholder="Vendor Company" />
          <input class="tk-input" [(ngModel)]="vendorForm.Mobile" placeholder="Contact Mobile" />
          <input class="tk-input" [(ngModel)]="vendorForm.Gstin" placeholder="GSTIN (Optional)" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addVendor()">Add Vendor</button>
        </div>
      </div>
      <div class="tk-grid-3">
        @for (v of vendors(); track v.Id) {
          <div class="tk-card">
            <strong>{{ v.Name }}</strong>
            <div style="font-size:12px;color:var(--tk-muted);margin:6px 0">{{ v.Mobile }} • GST: {{ v.Gstin || 'N/A' }}</div>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/vendor', v.Id)">Remove</button>
          </div>
        }
      </div>
    }
  `
})
export class InventoryComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'items' | 'assets' | 'vendors'>('items');
  readonly items = signal<any[]>([]);
  readonly assets = signal<any[]>([]);
  readonly vendors = signal<any[]>([]);
  readonly toast = signal('');

  itemForm = { Name: '', Category: 'Equipment', Quantity: 10 };
  assetForm = { ItemName: '', SerialNo: '', AssignedTo: '' };
  vendorForm = { Name: '', Mobile: '', Gstin: '' };

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      items: this.api.listResource('/api/v1/inventory/items'),
      assets: this.api.listResource('/api/v1/inventory/asset-allocation'),
      vendors: this.api.listResource('/api/v1/vendor')
    }).subscribe(r => { this.items.set(r.items); this.assets.set(r.assets); this.vendors.set(r.vendors); });
  }

  addItem(): void { if (this.itemForm.Name) this.api.createResource('/api/v1/inventory/items', this.itemForm).subscribe(() => { this.toast.set('Item added.'); this.itemForm.Name = ''; this.load(); }); }
  addAsset(): void { if (this.assetForm.ItemName) this.api.createResource('/api/v1/inventory/asset-allocation', this.assetForm).subscribe(() => { this.toast.set('Asset allocated.'); this.assetForm.ItemName = ''; this.load(); }); }
  addVendor(): void { if (this.vendorForm.Name) this.api.createResource('/api/v1/vendor', this.vendorForm).subscribe(() => { this.toast.set('Vendor added.'); this.vendorForm.Name = ''; this.load(); }); }
  del(path: string, id: string): void { this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Updated.'); this.load(); }); }
}
