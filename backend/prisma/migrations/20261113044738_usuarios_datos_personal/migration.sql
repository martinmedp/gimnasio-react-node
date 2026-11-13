/*
  Warnings:

  - A unique constraint covering the columns `[documento]` on the table `Usuario` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `usuario` ADD COLUMN `contactoEmergenciaNombre` VARCHAR(191) NULL,
    ADD COLUMN `contactoEmergenciaTelefono` VARCHAR(191) NULL,
    ADD COLUMN `direccion` VARCHAR(191) NULL,
    ADD COLUMN `documento` VARCHAR(191) NULL,
    ADD COLUMN `fechaIngreso` DATETIME(3) NULL,
    ADD COLUMN `fechaNacimiento` DATETIME(3) NULL,
    ADD COLUMN `fotoUrl` VARCHAR(191) NULL,
    ADD COLUMN `telefono` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `Usuario_documento_key` ON `Usuario`(`documento`);
