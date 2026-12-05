-- Memoria de los días de faltas ya leídos en Web Família (para no volver a pedir los que no cambian).
ALTER TABLE "CredencialWebFamilia" ADD COLUMN "cache" JSONB;
