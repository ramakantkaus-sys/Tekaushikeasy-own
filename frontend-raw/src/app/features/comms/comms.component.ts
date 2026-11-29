import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-comms',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Omnichannel Messaging</div>
        <h1 class="tk-title">Chategy, WhatsApp, Email &amp; SMS</h1>
        <p class="tk-sub">Real-time SignalR Chategy rooms, Meta WhatsApp Cloud API v25, Gmail SMTP &amp; SMS dispatch.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='chategy'" (click)="tab.set('chategy')">Chategy Realtime</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='whatsapp'" (click)="tab.set('whatsapp')">WhatsApp Cloud API</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='email'" (click)="tab.set('email')">Email &amp; SMS Dispatch</button>
    </div>

    @if (tab() === 'chategy') {
      <div class="tk-grid-2">
        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0;font-size:15.5px">Conversations</h3>
            <button class="tk-btn tk-btn-sm tk-btn-primary" type="button" (click)="newRoom()">+ New Room</button>
          </div>
          @for (c of conversations(); track c.Id) {
            <button type="button" (click)="selectConv(c)" style="width:100%;text-align:left;padding:10px;border-radius:10px;border:1px solid var(--tk-border);margin-bottom:8px;background:#f8faff">
              <strong>{{ c.Title }}</strong>
            </button>
          } @empty {
            <p style="font-size:12.5px;color:var(--tk-muted)">Create a conversation room to start messaging.</p>
          }
        </div>

        <div class="tk-card">
          <h3 style="margin:0 0 10px;font-size:15.5px">{{ activeConv()?.Title || 'Select Conversation' }}</h3>
          <div style="max-height:280px;overflow-y:auto;margin-bottom:10px">
            @for (m of messages(); track m.Id) {
              <div style="padding:8px 10px;border-radius:9px;background:#f1f5ff;margin-bottom:6px;font-size:13px">
                <strong>{{ m.SenderName }}:</strong> {{ m.Body }}
              </div>
            }
          </div>
          @if (activeConv()) {
            <div style="display:flex;gap:8px">
              <input class="tk-input" [(ngModel)]="msgText" (keyup.enter)="sendChat()" placeholder="Type message..." />
              <button class="tk-btn tk-btn-primary" type="button" (click)="sendChat()">Send</button>
            </div>
          }
        </div>
      </div>
    }

    @if (tab() === 'whatsapp') {
      <div class="tk-grid-2">
        <div class="tk-card">
          <h3 style="margin:0 0 10px;font-size:15.5px">Send WhatsApp Message</h3>
          <div class="tk-field"><label>Recipient Mobile (with country code)</label><input class="tk-input" [(ngModel)]="waTo" placeholder="+917206242521" /></div>
          <div class="tk-field"><label>Message</label><textarea class="tk-textarea" rows="3" [(ngModel)]="waMsg"></textarea></div>
          <button class="tk-btn tk-btn-primary" type="button" (click)="sendWa()">Dispatch via WhatsApp Cloud</button>
        </div>

        <div class="tk-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0;font-size:15.5px">WhatsApp Templates ({{ waTemplates().length }})</h3>
            <button class="tk-btn tk-btn-sm" type="button" (click)="syncWa()">Sync Meta Templates</button>
          </div>
          @for (t of waTemplates(); track t.Id) {
            <div style="padding:8px 10px;border:1px solid var(--tk-border);border-radius:8px;margin-bottom:6px;font-size:12.5px">
              <strong>{{ t.Name }}</strong> <span class="tk-badge tk-badge-emerald">{{ t.Status }}</span>
            </div>
          }
        </div>
      </div>
    }

    @if (tab() === 'email') {
      <div class="tk-grid-2">
        <div class="tk-card">
          <h3 style="margin:0 0 10px;font-size:15.5px">Send Email (Gmail SMTP)</h3>
          <div class="tk-field"><label>To</label><input class="tk-input" [(ngModel)]="mailTo" placeholder="parent@example.com" /></div>
          <div class="tk-field"><label>Subject</label><input class="tk-input" [(ngModel)]="mailSubj" /></div>
          <div class="tk-field"><label>Body (HTML)</label><textarea class="tk-textarea" rows="3" [(ngModel)]="mailBody"></textarea></div>
          <button class="tk-btn tk-btn-primary" type="button" (click)="sendEmail()">Send Email</button>
        </div>

        <div class="tk-card">
          <h3 style="margin:0 0 10px;font-size:15.5px">Send SMS (Twilio)</h3>
          <div class="tk-field"><label>Mobile</label><input class="tk-input" [(ngModel)]="smsTo" placeholder="+917206242521" /></div>
          <div class="tk-field"><label>SMS Text</label><textarea class="tk-textarea" rows="3" [(ngModel)]="smsMsg"></textarea></div>
          <button class="tk-btn tk-btn-primary" type="button" (click)="sendSms()">Send SMS</button>
        </div>
      </div>
    }
  `
})
export class CommsComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly tab = signal<'chategy' | 'whatsapp' | 'email'>('chategy');
  readonly conversations = signal<any[]>([]);
  readonly activeConv = signal<any>(null);
  readonly messages = signal<any[]>([]);
  readonly waTemplates = signal<any[]>([]);
  readonly toast = signal('');

  msgText = '';
  waTo = ''; waMsg = '';
  mailTo = ''; mailSubj = 'Teckausigy Campus Update'; mailBody = '<p>Hello from Teckausigy ERP!</p>';
  smsTo = ''; smsMsg = '';

  ngOnInit(): void {
    forkJoin({
      convs: this.api.getChategyConversations(),
      tpls: this.api.getWhatsappTemplates()
    }).subscribe(res => {
      this.conversations.set(res.convs);
      this.waTemplates.set(res.tpls);
      if (res.convs[0]) this.selectConv(res.convs[0]);
    });
  }

  selectConv(c: any): void {
    this.activeConv.set(c);
    this.api.getChategyMessages(c.Id).subscribe(m => this.messages.set(m));
  }

  newRoom(): void {
    this.api.createChategyConversation('Staff Coordination ' + new Date().toLocaleTimeString()).subscribe(c => {
      this.conversations.update(arr => [c, ...arr]);
      this.selectConv(c);
    });
  }

  sendChat(): void {
    const c = this.activeConv();
    if (!c || !this.msgText.trim()) return;
    this.api.sendChategyMessage(c.Id, this.msgText.trim()).subscribe(m => {
      this.messages.update(arr => [...arr, m]);
      this.msgText = '';
    });
  }

  sendWa(): void {
    this.api.sendWhatsapp(this.waTo, this.waMsg).subscribe(() => this.toast.set('WhatsApp dispatch executed.'));
  }

  syncWa(): void {
    this.api.syncWhatsappTemplates().subscribe(r => this.toast.set(`Synced ${r.synced || 0} templates.`));
  }

  sendEmail(): void {
    this.api.sendEmail({ To: this.mailTo, Subject: this.mailSubj, HtmlBody: this.mailBody }).subscribe(() => this.toast.set('Email dispatched via SMTP.'));
  }

  sendSms(): void {
    this.api.sendSms(this.smsTo, this.smsMsg).subscribe(() => this.toast.set('SMS dispatched.'));
  }
}
