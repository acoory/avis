import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PartOrderStatus,
  Prisma,
  RepairExecutionMode,
  VehicleCheckItemOperationalStatus,
  VehicleCheckMode,
  VehicleCheckStatus,
} from '../../prisma/generated/client.cjs';
import type { CurrentUserPayload } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateExecutionStatusDto } from './dto/update-execution-status.dto';
import { UpdateOperationalStatusDto } from './dto/update-operational-status.dto';
import { UpdatePartOrderDto } from './dto/update-part-order.dto';

@Injectable()
export class VehicleCheckItemsService {
  constructor(private readonly prisma: PrismaService) {}

  async updateExecutionStatus(id: string, dto: UpdateExecutionStatusDto) {
    const item = await this.prisma.vehicleCheckItem.findUnique({
      where: { id },
      select: {
        executionMode: true,
        id: true,
        operationalStatus: true,
        selectedForSummary: true,
        vehicleCheckId: true,
        vehicleCheck: { select: { status: true, mode: true } },
      },
    });

    if (!item) {
      throw new NotFoundException('Vehicle check item not found');
    }

    if (
      item.vehicleCheck.mode === VehicleCheckMode.SIMPLE ||
      item.vehicleCheck.status !== VehicleCheckStatus.SUMMARY_READY ||
      !item.selectedForSummary ||
      item.operationalStatus !== VehicleCheckItemOperationalStatus.ACTIVE ||
      item.executionMode !== RepairExecutionMode.ON_SITE
    ) {
      throw new BadRequestException(
        'Only an active on-site repair from a ready summary can be completed',
      );
    }

    const updated = await this.prisma.vehicleCheckItem.update({
      where: { id },
      data: { executionCompletedAt: dto.completed ? new Date() : null },
      include: this.vehicleCheckItemInclude(),
    });

    if (dto.completed) {
      await this.completeVehicleCheckWhenAllInterventionsAreDone(
        item.vehicleCheckId,
      );
    }

    return updated;
  }

  async updatePartOrder(id: string, dto: UpdatePartOrderDto) {
    const item = await this.prisma.vehicleCheckItem.findUnique({
      where: { id },
      select: {
        id: true,
        operationalStatus: true,
        vehicleCheckId: true,
        vehicleCheck: { select: { status: true, mode: true } },
      },
    });

    if (!item) {
      throw new NotFoundException('Vehicle check item not found');
    }

    if (item.vehicleCheck.mode === VehicleCheckMode.SIMPLE) {
      throw new BadRequestException('La commande de pièces est réservée aux contrôles complets.');
    }

    if (item.operationalStatus !== VehicleCheckItemOperationalStatus.ACTIVE) {
      throw new BadRequestException(
        'Part orders cannot be updated on an inactive repair item',
      );
    }

    if (item.vehicleCheck.status === VehicleCheckStatus.COMPLETED) {
      throw new BadRequestException(
        'Part orders cannot be updated on a completed vehicle check',
      );
    }

    const status = dto.partOrderStatus;

    const updated = await this.prisma.vehicleCheckItem.update({
      where: { id },
      data: {
        partOrderRequired:
          dto.partOrderRequired ??
          (status ? status !== PartOrderStatus.NOT_REQUIRED : undefined),
        partOrderStatus: status,
        partOrderPrice: status ? null : undefined,
        partOrderReference: status ? null : undefined,
        partOrderedAt:
          status === PartOrderStatus.ORDERED
            ? new Date()
            : status
              ? null
              : undefined,
      },
      include: { repairType: true, vehiclePart: true },
    });

    if (status === PartOrderStatus.ORDERED) {
      await this.completeVehicleCheckWhenAllInterventionsAreDone(
        item.vehicleCheckId,
      );
    }

    return updated;
  }

  async updateOperationalStatus(
    id: string,
    dto: UpdateOperationalStatusDto,
    user: CurrentUserPayload,
  ) {
    const existing = await this.prisma.vehicleCheckItem.findUnique({
      where: { id },
      select: {
        id: true,
        vehicleCheckId: true,
        operationalStatus: true,
        operationalComment: true,
        vehicleCheck: { select: { mode: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException('Vehicle check item not found');
    }
    if (existing.vehicleCheck.mode === VehicleCheckMode.SIMPLE) {
      throw new BadRequestException('Le suivi des interventions est réservé aux contrôles complets.');
    }

    const operationalComment = dto.operationalComment?.trim() || null;

    if (
      dto.operationalStatus !== VehicleCheckItemOperationalStatus.ACTIVE &&
      !operationalComment
    ) {
      throw new BadRequestException(
        'A comment is required for this repair status',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.vehicleCheckItem.update({
        where: { id },
        data: {
          operationalStatus: dto.operationalStatus,
          operationalComment,
          ...(dto.operationalStatus !== VehicleCheckItemOperationalStatus.ACTIVE
            ? {
                executionCompletedAt: null,
                partOrderRequired: false,
                partOrderStatus: PartOrderStatus.NOT_REQUIRED,
                partOrderPrice: null,
                partOrderReference: null,
                partOrderedAt: null,
              }
            : {}),
        },
        include: { repairType: true, vehiclePart: true },
      });

      if (
        existing.operationalStatus !== dto.operationalStatus ||
        (existing.operationalComment ?? null) !== operationalComment
      ) {
        await tx.vehicleCheckItemStatusHistory.create({
          data: {
            vehicleCheckItemId: id,
            userId: user.sub,
            fromStatus: existing.operationalStatus,
            toStatus: dto.operationalStatus,
            comment: operationalComment,
          },
        });
      }

      await this.refreshVehicleCheckTotals(tx, existing.vehicleCheckId);
      return tx.vehicleCheckItem.findUniqueOrThrow({
        where: { id: updated.id },
        include: this.vehicleCheckItemInclude(),
      });
    });
  }

  private vehicleCheckItemInclude() {
    return {
      repairType: true,
      vehiclePart: true,
      statusHistories: {
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' as const },
      },
      photos: {
        orderBy: { createdAt: 'asc' as const },
      },
    };
  }

  private async completeVehicleCheckWhenAllInterventionsAreDone(
    vehicleCheckId: string,
  ) {
    const vehicleCheck = await this.prisma.vehicleCheck.findUnique({
      where: { id: vehicleCheckId },
      select: {
        items: {
          where: {
            operationalStatus: VehicleCheckItemOperationalStatus.ACTIVE,
            selectedForSummary: true,
          },
          select: {
            executionCompletedAt: true,
            executionMode: true,
            partOrderRequired: true,
            partOrderStatus: true,
          },
        },
        publicShare: { select: { takenInChargeAt: true, vehicleRecoveredAt: true } },
        status: true,
      },
    });

    if (
      !vehicleCheck ||
      vehicleCheck.status !== VehicleCheckStatus.SUMMARY_READY
    ) {
      return;
    }

    const hasPendingPartOrder = vehicleCheck.items.some(
      (currentItem) =>
        currentItem.partOrderRequired &&
        currentItem.partOrderStatus === PartOrderStatus.TO_ORDER,
    );
    const hasPendingOnSiteRepair = vehicleCheck.items.some(
      (currentItem) =>
        currentItem.executionMode === RepairExecutionMode.ON_SITE &&
        !currentItem.executionCompletedAt,
    );
    const hasExternalRepair = vehicleCheck.items.some(
      (currentItem) =>
        currentItem.executionMode === RepairExecutionMode.EXTERNAL_PROVIDER,
    );
    const hasPendingExternalRepair =
      (hasExternalRepair || Boolean(vehicleCheck.publicShare?.takenInChargeAt)) &&
      !vehicleCheck.publicShare?.vehicleRecoveredAt;

    if (
      !hasPendingPartOrder &&
      !hasPendingOnSiteRepair &&
      !hasPendingExternalRepair
    ) {
      await this.prisma.vehicleCheck.update({
        where: { id: vehicleCheckId },
        data: {
          completedAt: new Date(),
          status: VehicleCheckStatus.COMPLETED,
        },
      });
    }
  }

  private async refreshVehicleCheckTotals(
    tx: Prisma.TransactionClient,
    vehicleCheckId: string,
  ) {
    const [vehicleCheck, totals] = await Promise.all([
      tx.vehicleCheck.findUnique({
        where: { id: vehicleCheckId },
        select: { constructorAllowanceAmount: true },
      }),
      tx.vehicleCheckItem.aggregate({
        where: {
          vehicleCheckId,
          operationalStatus: VehicleCheckItemOperationalStatus.ACTIVE,
          selectedForSummary: true,
        },
        _sum: {
          totalInternalSavingAmount: true,
          totalInternalCost: true,
        },
      }),
    ]);

    if (!vehicleCheck) {
      throw new NotFoundException('Vehicle check not found');
    }

    await tx.vehicleCheck.update({
      where: { id: vehicleCheckId },
      data: {
        totalInternalSavingAmount: totals._sum.totalInternalSavingAmount ?? 0,
        totalInternalCost: totals._sum.totalInternalCost ?? 0,
        allowanceDifferenceAmount: vehicleCheck.constructorAllowanceAmount,
      },
    });
  }
}
