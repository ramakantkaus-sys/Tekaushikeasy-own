import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-ai-copilot',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Groq GPT-OSS 120B + Gemini Fallback</div>
        <h1 class="tk-title">Teckausigy AI Copilot &amp; SQL Reporting</h1>
        <p class="tk-sub">Ask campus administration questions, run live read-only SQL queries from plain English, or rewrite circulars.</p>
      </div>
    </div>

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='chat'" (click)="tab.set('chat')">IntelliChat</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='sql'" (click)="tab.set('sql')">Natural Language SQL</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='rewrite'" (click)="tab.set('rewrite')">Writing Assistant</button>
    </div>

    @if (tab() === 'chat') {
      <div class="tk-card">
        <div style="display:flex;gap:8px;margin-bottom:12px">
          <input class="tk-input" [(ngModel)]="chatPrompt" (keyup.enter)="askChat()" placeholder="Ask Teckausigy AI anything about campus operations..." />
          <button class="tk-btn tk-btn-primary" type="button" [disabled]="loading()" (click)="askChat()">{{ loading() ? 'Thinking...' : 'Ask AI' }}</button>
        </div>
        @if (chatReply()) {
          <div style="padding:14px;border-radius:10px;background:#f8faff;border:1px solid #dbeafe;white-space:pre-wrap">{{ chatReply() }}</div>
        }
      </div>
    }

    @if (tab() === 'sql') {
      <div class="tk-card">
        <div style="display:flex;gap:8px;margin-bottom:12px">
          <input class="tk-input" [(ngModel)]="sqlPrompt" (keyup.enter)="runSql()" placeholder="e.g. List all CRM enquiries sorted by newest first" />
          <button class="tk-btn tk-btn-primary" type="button" [disabled]="loading()" (click)="runSql()">{{ loading() ? 'Querying...' : 'Generate & Run SQL' }}</button>
        </div>
        @if (sqlResult(); as r) {
          <div class="tk-mono" style="padding:10px;border-radius:9px;background:#0f172a;color:#e2e8f0;font-size:12px;margin-bottom:12px;overflow-x:auto">{{ r.GeneratedSql }}</div>
          <div style="font-size:12px;color:var(--tk-muted);margin-bottom:8px">Rows returned: {{ r.Data?.length || 0 }} • {{ r.DurationMs }} ms</div>
          <pre style="background:#f8fafc;border:1px solid var(--tk-border);border-radius:10px;padding:12px;font-size:12px;overflow-x:auto">{{ r.Data | json }}</pre>
        }
      </div>
    }

    @if (tab() === 'rewrite') {
      <div class="tk-card">
        <div class="tk-field"><label>Draft Text</label><textarea class="tk-textarea" rows="3" [(ngModel)]="draftText" placeholder="Tomorrow holiday due to heavy rain, parents stay safe."></textarea></div>
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:12px">
          <select class="tk-select" style="width:180px" [(ngModel)]="tone">
            <option value="professional">Professional</option>
            <option value="warm">Warm &amp; Parent-Friendly</option>
            <option value="concise">Concise</option>
          </select>
          <button class="tk-btn tk-btn-primary" type="button" [disabled]="loading()" (click)="rewrite()">Rewrite Notice</button>
        </div>
        @if (rewriteOut()) {
          <div style="padding:14px;border-radius:10px;background:#ecfdf5;border:1px solid #a7f3d0;white-space:pre-wrap">{{ rewriteOut() }}</div>
        }
      </div>
    }
  `
})
export class AiCopilotComponent {
  private readonly api = inject(ApiService);
  readonly tab = signal<'chat' | 'sql' | 'rewrite'>('chat');
  readonly loading = signal(false);
  readonly chatReply = signal('');
  readonly sqlResult = signal<any>(null);
  readonly rewriteOut = signal('');

  chatPrompt = 'Give 3 quick priorities for improving admissions conversions this week.';
  sqlPrompt = 'Show student names, enrollment numbers and mobile numbers';
  draftText = '';
  tone = 'professional';

  askChat(): void {
    this.loading.set(true);
    this.api.aiChat(this.chatPrompt).subscribe({
      next: r => { this.loading.set(false); this.chatReply.set(r.Reply); },
      error: () => this.loading.set(false)
    });
  }

  runSql(): void {
    this.loading.set(true);
    this.api.aiReportingSql(this.sqlPrompt).subscribe({
      next: r => { this.loading.set(false); this.sqlResult.set(r); },
      error: () => this.loading.set(false)
    });
  }

  rewrite(): void {
    this.loading.set(true);
    this.api.aiRewrite(this.draftText, this.tone).subscribe({
      next: r => { this.loading.set(false); this.rewriteOut.set(r.Result); },
      error: () => this.loading.set(false)
    });
  }
}
