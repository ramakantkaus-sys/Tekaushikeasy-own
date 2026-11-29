import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AdminLogEntry, AdmissionStage, AttendanceDay, BatchItem, CourseItem,
  CrmDashboardData, DashboardStats, EmployeeItem, EnquiryItem, FeeSummary,
  FleetTrip, InstallmentSummary, LmsCourse, PaymentHistoryItem, StudentItem
} from '../models/erp.models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // Health & Campus Info
  getHealth(): Observable<any> { return this.http.get('/health'); }
  getCampusInfo(): Observable<any> { return this.http.get('/api/v1/utility/campus-info'); }
  getAcademicYears(): Observable<any[]> { return this.http.get<any[]>('/api/v1/academic-year'); }

  // Dashboard Stats
  getDashboardStats(): Observable<DashboardStats> { return this.http.get<DashboardStats>('/api/v1/dashboard-stats'); }
  getAttendanceTrend(): Observable<AttendanceDay[]> { return this.http.get<AttendanceDay[]>('/api/v1/dashboard-stats/attendance-trend'); }
  getFeeSummary(): Observable<FeeSummary> { return this.http.get<FeeSummary>('/api/v1/dashboard-stats/fee-summary'); }
  getGenderComposition(): Observable<{ Total: number; Male: number; Female: number; NotSpecified: number }> {
    return this.http.get<any>('/api/v1/dashboard-stats/student-gender-composition');
  }
  getClassDistribution(): Observable<{ ClassName: string; StudentCount: number }[]> {
    return this.http.get<any[]>('/api/v1/dashboard-stats/class-distribution');
  }
  getUpcomingEvents(): Observable<any[]> { return this.http.get<any[]>('/api/v1/dashboard-stats/upcoming-events'); }
  getMyNotifications(): Observable<{ Items: any[]; TotalRecords: number }> {
    return this.http.get<any>('/api/v1/notifications/app/my-notifications');
  }
  getVisitorApprovals(): Observable<any[]> { return this.http.get<any[]>('/api/v1/visitors/my-approvals'); }

  // CRM Admissions
  getCrmStages(): Observable<AdmissionStage[]> { return this.http.get<AdmissionStage[]>('/api/v1/crm-admission-stage'); }
  getCrmDashboard(): Observable<CrmDashboardData> { return this.http.get<CrmDashboardData>('/api/v1/enquiry/dashboard-data'); }
  getCrmStats(): Observable<any> { return this.http.get('/api/v1/enquiry/stats'); }
  searchEnquiries(SearchText = ''): Observable<EnquiryItem[]> {
    return this.http.post<EnquiryItem[]>('/api/v1/enquiry/search', { SearchText });
  }
  getEnquiryById(id: string): Observable<EnquiryItem> { return this.http.get<EnquiryItem>(`/api/v1/enquiry/${id}`); }
  createEnquiry(payload: Partial<EnquiryItem>): Observable<EnquiryItem> {
    return this.http.post<EnquiryItem>('/api/v1/enquiry', payload);
  }
  moveEnquiryStage(enquiryId: string, stageId: string): Observable<EnquiryItem> {
    return this.http.put<EnquiryItem>(`/api/v1/enquiry/${enquiryId}/stage/${stageId}`, {});
  }
  addEnquiryNote(enquiryId: string, Note: string): Observable<any> {
    return this.http.post(`/api/v1/enquiry/${enquiryId}/quick-note`, { Note });
  }
  addFollowUp(payload: { EnquiryId: string; Channel: string; Remarks: string; NextFollowUpDate?: string }): Observable<any> {
    return this.http.post('/api/v1/enquiry/followup', payload);
  }
  generateOffer(enquiryId: string, payload: { OfferSeatLockAmount: number; OfferScholarshipPercent: number; Remarks: string }): Observable<any> {
    return this.http.post(`/api/v1/enquiry/${enquiryId}/generate-offer`, payload);
  }
  emailOffer(enquiryId: string): Observable<any> { return this.http.post(`/api/v1/enquiry/${enquiryId}/email-offer`, {}); }
  requestEnquiryPayment(payload: { EnquiryId: string; Amount: number; Category: string; Channel?: string; SendViaGateway?: boolean }): Observable<any> {
    return this.http.post('/api/v1/enquiry/request-payment', payload);
  }
  convertEnquiryToStudent(enquiryId: string): Observable<{ success: boolean; StudentEnrollmentId: string; EnrollmentNo: string }> {
    return this.http.post<any>(`/api/v1/enquiry/${enquiryId}/convert-to-student`, {});
  }
  deleteEnquiry(enquiryId: string): Observable<any> { return this.http.delete(`/api/v1/enquiry/${enquiryId}`); }

  // Students & Attendance
  searchStudents(FreeText = ''): Observable<{ Items: StudentItem[]; TotalRecords: number }> {
    return this.http.post<any>('/api/v1/student/search', { FreeText });
  }
  getStudentFeeSummary(studentId: string): Observable<InstallmentSummary> {
    return this.http.get<InstallmentSummary>(`/api/v1/fee/installment/student/${studentId}/summary`);
  }
  markStudentAttendance(Date: string, Records: { StudentId: string; BatchId?: string; Status: string }[]): Observable<any> {
    return this.http.post('/api/v1/attendance/student/daily-attendance', { Date, Records });
  }

  // Courses, Batches, Subjects, LMS & Assessments
  listCourses(): Observable<CourseItem[]> { return this.http.post<CourseItem[]>('/api/v1/course/list', {}); }
  createCourse(payload: Partial<CourseItem>): Observable<CourseItem> { return this.http.post<CourseItem>('/api/v1/course', payload); }
  deleteCourse(id: string): Observable<any> { return this.http.delete(`/api/v1/course/${id}`); }
  exportCoursesCsv(): Observable<Blob> { return this.http.get('/api/v1/course/export', { responseType: 'blob' }); }
  listBatches(): Observable<BatchItem[]> { return this.http.post<BatchItem[]>('/api/v1/batch/search', {}); }
  listSubjects(): Observable<any[]> { return this.http.get<any[]>('/api/v1/subject'); }
  listLmsCourses(): Observable<LmsCourse[]> { return this.http.get<LmsCourse[]>('/api/v1/lms/course'); }
  uploadLmsAsset(file: File): Observable<{ AssetId: string; Key: string; Url: string }> {
    const fd = new FormData();
    fd.append('file', file);
    return this.http.post<any>('/api/v1/lms/asset/upload-direct', fd);
  }
  listAssessments(): Observable<any[]> { return this.http.get<any[]>('/api/v1/online-assessment'); }

  // Finance, Payments & Ledgers
  listFeeCategories(): Observable<any[]> { return this.http.get<any[]>('/api/v1/fee-category'); }
  getPaymentHistory(): Observable<PaymentHistoryItem[]> { return this.http.post<PaymentHistoryItem[]>('/api/v1/fee/payment-history', {}); }
  getActivePaymentProviders(): Observable<any[]> { return this.http.get<any[]>('/api/v1/payment-gateway-config/providers'); }
  initiateOnlinePayment(payload: { Amount: number; StudentEnrollmentId?: string }): Observable<any> {
    return this.http.post('/api/v1/online-payment/initiate', payload);
  }
  listLedgers(): Observable<any[]> { return this.http.get<any[]>('/api/v1/ledger'); }
  exportTallyVouchers(): Observable<string> {
    return this.http.post('/api/v1/accounting-export/tally/vouchers', {}, { responseType: 'text' });
  }
  getReceiptHtml(paymentId: string): Observable<string> {
    return this.http.get(`/default/receipt/${paymentId}`, { responseType: 'text' });
  }

  // HR / Employees
  searchEmployees(): Observable<EmployeeItem[]> { return this.http.post<EmployeeItem[]>('/api/v1/employee/search', {}); }
  listDepartments(): Observable<any[]> { return this.http.get<any[]>('/api/v1/department'); }
  listDesignations(): Observable<any[]> { return this.http.get<any[]>('/api/v1/designation'); }

  // Chategy, WhatsApp, Email & SMS
  getChategyContacts(): Observable<any[]> { return this.http.get<any[]>('/api/v1/chategy/contacts'); }
  getChategyConversations(): Observable<any[]> { return this.http.get<any[]>('/api/v1/chategy/conversations'); }
  createChategyConversation(Title: string): Observable<any> { return this.http.post('/api/v1/chategy/conversations', { Title, IsGroup: true }); }
  getChategyMessages(id: string): Observable<any[]> { return this.http.get<any[]>(`/api/v1/chategy/conversations/${id}/messages`); }
  sendChategyMessage(id: string, Body: string): Observable<any> { return this.http.post(`/api/v1/chategy/conversations/${id}/messages`, { Body }); }
  getWhatsappSessions(): Observable<any[]> { return this.http.get<any[]>('/api/v1/notifications/whatsapp/chats/sessions'); }
  getWhatsappTemplates(): Observable<any[]> { return this.http.get<any[]>('/api/v1/notification/template/whatsapp'); }
  syncWhatsappTemplates(): Observable<any> { return this.http.post('/api/v1/notification/template/whatsapp/sync', {}); }
  sendWhatsapp(To: string, Message: string): Observable<any> { return this.http.post('/api/v1/notifications/whatsapp/send', { To, Message }); }
  sendEmail(payload: { To: string; Subject: string; HtmlBody: string }): Observable<any> { return this.http.post('/api/v1/email/send', payload); }
  sendSms(To: string, Message: string): Observable<any> { return this.http.post('/api/v1/sms/send', { To, Message }); }

  // Transport Fleet & GPS
  getActiveFleet(): Observable<FleetTrip[]> { return this.http.get<FleetTrip[]>('/api/v1/transport-trip/active-fleet'); }
  pushFleetTelemetry(TripId: string, Lat: number, Lng: number): Observable<any> {
    return this.http.post('/api/v1/transport-trip/telemetry', { TripId, Lat, Lng });
  }
  getFleetFirebaseToken(): Observable<any> { return this.http.get('/api/v1/transport-trip/firebase-fleet-token'); }

  // AI Copilot
  aiChat(Message: string): Observable<{ Reply: string }> { return this.http.post<any>('/api/v1/ai/chat/chat', { Message }); }
  aiReportingSql(Query: string): Observable<{ GeneratedSql: string; SelectedTables: string[]; Data: any[]; DurationMs: number }> {
    return this.http.post<any>('/api/v1/ai/reporting/query', { Query });
  }
  aiRewrite(text: string, tone: string): Observable<{ Result: string }> {
    return this.http.get<any>('/api/v1/ai/assistant/rewrite', { params: { text, tone } });
  }

  // Admin Logs, Settings & Devices
  getLogFiles(): Observable<{ Files: any[] }> { return this.http.get<any>('/admin/logs/api/files'); }
  getLogEntries(): Observable<{ Items: AdminLogEntry[]; TotalRecords: number }> { return this.http.get<any>('/admin/logs/api/entries'); }
  syncLogsToR2(): Observable<{ success: boolean; key: string; stored: string; count: number }> {
    return this.http.post<any>('/admin/logs/api/sync-cloud', {});
  }
  downloadLogsCsv(): Observable<Blob> { return this.http.get('/admin/logs/api/download', { responseType: 'blob' }); }
  getSettingGroups(): Observable<string[]> { return this.http.get<string[]>('/api/v1/setting/groups'); }
  getSettingsByGroup(name: string): Observable<any[]> { return this.http.get<any[]>(`/api/v1/setting/get-settings/${name}`); }
  saveSettings(SettingName: string, Data: Record<string, any>): Observable<any> {
    return this.http.post('/api/v1/setting/save-setting', { SettingName, Data });
  }
  getMyDevices(): Observable<any[]> { return this.http.get<any[]>('/api/v1/system-user-device/my-devices'); }
  testEmail(To: string): Observable<any> { return this.http.post('/api/v1/server/test-email', { To }); }
}
