import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { VehicleDamageFieldsDto } from '../../repair-decisions/dto/repair-decision-item.dto';

export class VehicleCheckItemDto extends VehicleDamageFieldsDto {
  @IsOptional()
  @IsUUID()
  repairTypeId?: string;

  @IsOptional()
  @IsBoolean()
  retained?: boolean;
}
