import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { DamagePhotoDto } from '../../damage-photos/dto/damage-photo.dto';
import { MAX_DAMAGE_PHOTOS_PER_ZONE } from '../../damage-photos/damage-photo-limits';

export class VehicleDamageFieldsDto {
  @IsOptional()
  @IsUUID()
  vehiclePartId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsString()
  comment?: string;

  @IsOptional()
  @IsBoolean()
  partOrderRequired?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DAMAGE_PHOTOS_PER_ZONE)
  @ValidateNested({ each: true })
  @Type(() => DamagePhotoDto)
  photos?: DamagePhotoDto[];
}

export class RepairDecisionItemDto extends VehicleDamageFieldsDto {
  @IsUUID()
  repairTypeId: string;
}
