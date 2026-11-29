import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { FleetTrip } from '../../core/models/erp.models';

@Component({
  selector: 'app-transport',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Firebase RTDB Live GPS Telemetry</div>
        <h1 class="tk-title">Transport Fleet Radar</h1>
        <p class="tk-sub">Monitor campus buses and push live GPS telemetry to PostgreSQL &amp; Firebase RTDB.</p>
      </div>
      <button class="tk-btn" type="button" (click)="loadFleet()"><i class="ri-refresh-line"></i>Refresh Fleet</button>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-grid-3">
      @for (f of fleet(); track f.TripId) {
        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>{{ f.RouteName }}</strong>
            <span class="tk-badge tk-badge-emerald">{{ f.Status }}</span>
          </div>
          <div style="font-size:12.5px;color:var(--tk-muted);margin:8px 0">
            {{ f.VehicleName }} ({{ f.VehicleRegistrationNo }})<br>
            Driver: {{ f.DriverName }} • {{ f.DriverMobile }}
          </div>
          <div class="tk-mono" style="font-size:12px;background:#f8faff;padding:8px;border-radius:8px;margin-bottom:10px">
            GPS: {{ f.Lat | number:'1.4-4' }}, {{ f.Lng | number:'1.4-4' }}
          </div>
          <button class="tk-btn tk-btn-sm tk-btn-primary" type="button" (click)="pingGps(f)">
            <i class="ri-map-pin-line"></i>Simulate GPS Ping (RTDB)
          </button>
        </div>
      } @empty {
        <div class="tk-card">No active transport trips configured.</div>
      }
    </div>
  `
})
export class TransportComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly fleet = signal<FleetTrip[]>([]);
  readonly toast = signal('');

  ngOnInit(): void { this.loadFleet(); }
  loadFleet(): void { this.api.getActiveFleet().subscribe(rows => this.fleet.set(rows)); }

  pingGps(f: FleetTrip): void {
    const lat = Number((f.Lat + (Math.random() - 0.5) * 0.002).toFixed(5));
    const lng = Number((f.Lng + (Math.random() - 0.5) * 0.002).toFixed(5));
    this.api.pushFleetTelemetry(f.TripId, lat, lng).subscribe(() => {
      this.toast.set(`Updated ${f.VehicleName} GPS -> ${lat}, ${lng} (PG18 + Firebase RTDB)`);
      this.loadFleet();
    });
  }
}
