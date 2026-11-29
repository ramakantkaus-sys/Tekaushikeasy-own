export interface AuthTokenBundle {
  access_token: string;
  refresh_token: string;
  AccessToken?: string;
  RefreshToken?: string;
}

export interface CampusInfo {
  Id: string;
  Name: string;
  Code: string;
}

export interface UserContext {
  UserId: string;
  Name: string;
  UserName: string;
  UserType: 'Staff' | 'Parent' | 'Student' | string;
  CampusId: string;
  AcademicYearId?: string;
  IsSuperAdmin: boolean;
  Email?: string;
  Mobile?: string;
  AccessibleCampuses?: { CampusId: string; CampusName: string; CampusCode: string }[];
  Roles?: string[];
  Acls?: string[];
}

export interface DashboardStats {
  TotalStudent: number;
  MaleStudents: number;
  FemaleStudents: number;
  TodaysStudentAttendancePercent: number;
  TodaysStaffAttendancePercent: number;
  TotalStaff: number;
  StaffOnLeaveToday: number;
  PendingLeaveApplications: number;
  VisitorsVisitedToday: number;
  VisitorsNotCheckedOut: number;
  NewEnquiriesThisMonth: number;
  TodayFeeCollected: number;
  MonthFeeCollected: number;
  TotalFeeDue: number;
}

export interface FeeSummary {
  TodayFeeCollected: number;
  MonthFeeCollected: number;
  TotalFeeDue: number;
  MonthlyTrend: { Month: string; Collected: number }[];
}

export interface AttendanceDay {
  Date: string;
  DayName: string;
  StudentAttendancePercent: number;
  StaffAttendancePercent: number;
}

export interface EnquiryItem {
  Id: string;
  EnquiryNo: string;
  FullName: string;
  StudentName?: string;
  FatherName?: string;
  MotherName?: string;
  Mobile: string;
  Email?: string;
  Gender?: string;
  CourseId?: string;
  CourseName?: string;
  StageId?: string;
  StageName?: string;
  StageColor?: string;
  CounsellorName?: string;
  Source?: string;
  LeadPriority?: string;
  Status?: string;
  Remarks?: string;
  CreatedOn?: string;
  FollowUps?: { Id: string; ActivityType: string; Channel?: string; Description: string; NextFollowUpDate?: string; CreatedByName?: string; CreatedOn: string }[];
}

export interface AdmissionStage {
  Id: string;
  Name: string;
  SequenceOrder: number;
  ColorCode: string;
  SlaHours: number;
  IsDefault?: boolean;
  IsTerminalWon?: boolean;
  IsTerminalLost?: boolean;
  Enquiries: EnquiryItem[];
}

export interface CrmDashboardData {
  TotalEnquiries: number;
  ConversionRate: number;
  FollowUpsPending: number;
  EnquiriesToday: number;
  RecentActivities: { Id: string; ActivityType: string; StudentName: string; Description: string; CreatedOn: string; CreatedByName: string }[];
}

export interface StudentItem {
  Id: string;
  StudentEnrollmentId: string;
  EnrollmentNo: string;
  RollNo: number;
  Name: string;
  FirstName: string;
  LastName: string;
  Gender: string;
  FatherName: string;
  Mobile: string;
  Email?: string;
  CourseId?: string;
  CourseName: string;
  BatchId?: string;
  BatchName: string;
  Section: string;
  Status: string;
}

export interface InstallmentSummary {
  CampusId: string;
  StudentId: string;
  TotalAmount: number;
  AmountWaivedOff: number;
  AmountPayable: number;
  AmountPaid: number;
  AmountDue: number;
  CurrentDueInstallments: { Id: string; InstallmentName: string; CategoryName: string; PayableAmount: number; PaidAmount: number; DueDate: string; Status: string }[];
  InstallmentHistory: { Id: string; InstallmentName: string; CategoryName: string; InstallmentAmount: number; PaidAmount: number; DueDate: string; Status: string }[];
}

export interface CourseItem {
  Id: string;
  Code: string;
  Name: string;
  Order: number;
  IsPublished: boolean;
  Description: string;
}

export interface BatchItem {
  Id: string;
  BatchId: string;
  Name: string;
  Code: string;
  Section: string;
  CourseId: string;
  Course: string;
  AcademicYear?: string;
  Capacity: number;
}

export interface PaymentHistoryItem {
  PaymentId: string;
  EnrollmentNo: string;
  FullName: string;
  FatherName: string;
  Amount: number;
  Fine: number;
  Status: string;
  ReferenceNo: string;
  TransactionId: string;
  PaymentDate: string;
  Mode: string;
}

export interface LmsCourse {
  Id: string;
  Title: string;
  Description: string;
  CourseId: string;
  IsPublished: boolean;
}

export interface EmployeeItem {
  Id: string;
  EmployeeCode: string;
  Name: string;
  Email: string;
  Mobile: string;
  StaffCategory: string;
  DepartmentName: string;
  DesignationName: string;
  ShiftName: string;
  ShiftStartTime: string;
  ShiftEndTime: string;
  Status: string;
}

export interface FleetTrip {
  TripId: string;
  RouteName: string;
  VehicleName: string;
  VehicleRegistrationNo: string;
  DriverName: string;
  DriverMobile: string;
  Status: string;
  Lat: number;
  Lng: number;
}

export interface AdminLogEntry {
  Id: string;
  Source: string;
  Title: string;
  UserName?: string;
  Detail: string;
  Timestamp: string;
}
