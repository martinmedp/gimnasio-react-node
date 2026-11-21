/*
  Warnings:

  - You are about to drop the column `entrenadorId` on the `horarioentrenador` table. All the data in the column will be lost.
  - You are about to drop the `entrenador` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `usuarioId` to the `HorarioEntrenador` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE `horarioentrenador` DROP FOREIGN KEY `HorarioEntrenador_entrenadorId_fkey`;

-- AlterTable
ALTER TABLE `horarioentrenador` DROP COLUMN `entrenadorId`,
    ADD COLUMN `usuarioId` INTEGER NOT NULL;

-- AlterTable
ALTER TABLE `usuario` ADD COLUMN `especialidad` VARCHAR(191) NULL;

-- DropTable
DROP TABLE `entrenador`;

-- AddForeignKey
ALTER TABLE `HorarioEntrenador` ADD CONSTRAINT `HorarioEntrenador_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `Usuario`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
