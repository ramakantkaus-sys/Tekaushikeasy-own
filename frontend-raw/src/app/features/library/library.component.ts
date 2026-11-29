import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-library',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tk-page-head">
      <div>
        <div class="tk-eyebrow">Campus Knowledge Center</div>
        <h1 class="tk-title">Library &amp; Circulation Desk</h1>
        <p class="tk-sub">Manage books, categories, ISBN catalog, and student issue/return circulation.</p>
      </div>
    </div>

    @if (toast()) {
      <div class="tk-alert tk-alert-ok"><span>{{ toast() }}</span><button class="tk-btn tk-btn-sm" type="button" (click)="toast.set('')">×</button></div>
    }

    <div class="tk-tabs">
      <button type="button" class="tk-tab" [class.active]="tab()==='books'" (click)="tab.set('books')">Book Catalog ({{ books().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='issues'" (click)="tab.set('issues')">Issued / Circulation ({{ issues().length }})</button>
      <button type="button" class="tk-tab" [class.active]="tab()==='cats'" (click)="tab.set('cats')">Categories ({{ cats().length }})</button>
    </div>

    @if (tab() === 'books') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="bookForm.Title" placeholder="Book Title" />
          <input class="tk-input" [(ngModel)]="bookForm.Author" placeholder="Author" />
          <input class="tk-input" [(ngModel)]="bookForm.Isbn" placeholder="ISBN / Call #" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addBook()">Add Book</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Title</th><th>Author</th><th>ISBN</th><th>Action</th></tr></thead>
          <tbody>
            @for (b of books(); track b.Id) {
              <tr><td><strong>{{ b.Title }}</strong></td><td>{{ b.Author || '--' }}</td><td class="tk-mono">{{ b.Isbn || '--' }}</td>
              <td><button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/library/book', b.Id)">Delete</button></td></tr>
            } @empty { <tr><td colspan="4" style="text-align:center;color:var(--tk-muted)">No books cataloged yet.</td></tr> }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'issues') {
      <div class="tk-card" style="margin-bottom:16px">
        <div class="tk-grid-4">
          <input class="tk-input" [(ngModel)]="issueForm.BookTitle" placeholder="Book Title" />
          <input class="tk-input" [(ngModel)]="issueForm.BorrowerName" placeholder="Student / Staff Name" />
          <input class="tk-input" type="date" [(ngModel)]="issueForm.DueDate" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="issueBook()">Issue Book</button>
        </div>
      </div>
      <div class="tk-table-wrap">
        <table class="tk-table">
          <thead><tr><th>Book</th><th>Borrower</th><th>Due Date</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (i of issues(); track i.Id) {
              <tr>
                <td><strong>{{ i.BookTitle }}</strong></td><td>{{ i.BorrowerName }}</td><td class="tk-mono">{{ i.DueDate }}</td>
                <td><span class="tk-badge tk-badge-amber">{{ i.Status || 'Issued' }}</span></td>
                <td><button class="tk-btn tk-btn-sm" type="button" (click)="del('/api/v1/library/book-allocation', i.Id)">Mark Returned</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (tab() === 'cats') {
      <div class="tk-card" style="margin-bottom:16px">
        <div style="display:flex;gap:8px">
          <input class="tk-input" [(ngModel)]="catName" placeholder="Category (e.g. Science, NCERT, Reference)" />
          <button class="tk-btn tk-btn-primary" type="button" (click)="addCat()">Add Category</button>
        </div>
      </div>
      <div class="tk-grid-4">
        @for (c of cats(); track c.Id) {
          <div class="tk-card" style="display:flex;justify-content:space-between;align-items:center">
            <strong>{{ c.Name }}</strong>
            <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="del('/api/v1/library/book/category', c.Id)">×</button>
          </div>
        }
      </div>
    }
  `
})
export class LibraryComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly tab = signal<'books' | 'issues' | 'cats'>('books');
  readonly books = signal<any[]>([]);
  readonly issues = signal<any[]>([]);
  readonly cats = signal<any[]>([]);
  readonly toast = signal('');

  bookForm = { Title: '', Author: '', Isbn: '' };
  issueForm = { BookTitle: '', BorrowerName: '', DueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), Status: 'Issued' };
  catName = '';

  ngOnInit(): void { this.load(); }

  load(): void {
    forkJoin({
      books: this.api.listResource('/api/v1/library/book'),
      issues: this.api.listResource('/api/v1/library/book-allocation'),
      cats: this.api.listResource('/api/v1/library/book/category')
    }).subscribe(r => { this.books.set(r.books); this.issues.set(r.issues); this.cats.set(r.cats); });
  }

  addBook(): void {
    if (!this.bookForm.Title) return;
    this.api.createResource('/api/v1/library/book', this.bookForm).subscribe(() => { this.toast.set('Book added.'); this.bookForm = { Title: '', Author: '', Isbn: '' }; this.load(); });
  }
  issueBook(): void {
    if (!this.issueForm.BookTitle) return;
    this.api.createResource('/api/v1/library/book-allocation', this.issueForm).subscribe(() => { this.toast.set('Book issued.'); this.issueForm.BookTitle = ''; this.load(); });
  }
  addCat(): void {
    if (!this.catName.trim()) return;
    this.api.createResource('/api/v1/library/book/category', { Name: this.catName.trim() }).subscribe(() => { this.catName = ''; this.load(); });
  }
  del(path: string, id: string): void {
    this.api.deleteResource(path, id).subscribe(() => { this.toast.set('Updated.'); this.load(); });
  }
}
