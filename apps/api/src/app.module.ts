import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { HealthModule } from "./health/health.module";
import { AuditModule } from "./audit/audit.module";
import { LabsModule } from "./labs/labs.module";
import { SchedulesModule } from "./schedules/schedules.module";
import { CoursesModule } from "./courses/courses.module";
import { BookingsModule } from "./bookings/bookings.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { JadwalTambahanModule } from "./jadwal-tambahan/jadwal-tambahan.module";
import { IssuesModule } from "./issues/issues.module";
import { InventoryModule } from "./inventory/inventory.module";
import { AttendanceModule } from "./attendance/attendance.module";
import { ReportsModule } from "./reports/reports.module";
import { RecruitmentModule } from "./recruitment/recruitment.module";
import { FilesModule } from "./files/files.module";
import { ProdiModule } from "./prodi/prodi.module";
import { PeriodeModule } from "./periode/periode.module";
import { SystemBugModule } from "./system-bug/system-bug.module";
import { InsentifModule } from "./insentif/insentif.module";
import { ContentModule } from "./content/content.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    UsersModule,
    HealthModule,
    AuditModule,
    LabsModule,
    SchedulesModule,
    CoursesModule,
    BookingsModule,
    NotificationsModule,
    JadwalTambahanModule,
    IssuesModule,
    InventoryModule,
    AttendanceModule,
    ReportsModule,
    RecruitmentModule,
    FilesModule,
    ProdiModule,
    PeriodeModule,
    SystemBugModule,
    InsentifModule,
    ContentModule,
  ],
})
export class AppModule {}
