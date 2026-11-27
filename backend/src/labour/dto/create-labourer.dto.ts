import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsNumber, IsIn, IsOptional } from 'class-validator';

export const WORK_GROUPS = ['SAWMILL', 'FACTORY'] as const;
export type WorkGroup = (typeof WORK_GROUPS)[number];

export class CreateLabourerDto {
  @ApiProperty({ example: 'John Doe', description: 'Name of the labourer' })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiProperty({
    example: 500,
    description: 'Default daily wage for the labourer',
  })
  @IsNumber()
  defaultDailyWage: number;

  @ApiProperty({
    required: false,
    nullable: true,
    enum: WORK_GROUPS,
    description: 'Sawmill or Factory floor (L-1); null clears it, absent keeps it',
  })
  @IsOptional()
  @IsIn(WORK_GROUPS)
  workGroup?: WorkGroup | null;
}
