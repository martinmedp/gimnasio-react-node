-- AlterTable
ALTER TABLE `cliente` ADD COLUMN `autorizacionDatosEn` DATETIME(3) NULL,
    ADD COLUMN `autorizacionOrigen` VARCHAR(191) NULL,
    ADD COLUMN `autorizacionVersion` VARCHAR(191) NULL;
