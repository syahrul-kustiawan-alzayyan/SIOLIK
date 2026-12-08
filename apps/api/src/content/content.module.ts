import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { RolesGuard } from "../auth/roles.guard";
import { ContentController } from "./content.controller";
import { ContentPublicController } from "./content-public.controller";
import { ContentService } from "./content.service";

@Module({
  imports: [PrismaModule, AuditModule, AuthModule],
  controllers: [ContentController, ContentPublicController],
  providers: [ContentService, RolesGuard],
})
export class ContentModule {}
