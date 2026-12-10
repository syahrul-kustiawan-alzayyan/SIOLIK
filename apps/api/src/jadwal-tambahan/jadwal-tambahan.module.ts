import { Module } from "@nestjs/common";
import { JadwalTambahanController } from "./jadwal-tambahan.controller";
import { JadwalTambahanService } from "./jadwal-tambahan.service";
import { PrismaModule } from "../prisma/prisma.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { AuthModule } from "../auth/auth.module";
import { RolesGuard } from "../auth/roles.guard";

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule],
  controllers: [JadwalTambahanController],
  providers: [JadwalTambahanService, RolesGuard],
})
export class JadwalTambahanModule {}
