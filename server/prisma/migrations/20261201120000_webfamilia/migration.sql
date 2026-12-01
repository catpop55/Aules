-- Sincronización de faltas con Web Família: origen de cada falta y credenciales cifradas.
CREATE TYPE "OrigenFalta" AS ENUM ('MANUAL', 'WEB_FAMILIA');

ALTER TABLE "Falta" ALTER COLUMN "asignatura" DROP NOT NULL;
ALTER TABLE "Falta" ADD COLUMN "origen" "OrigenFalta" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "Falta" ADD COLUMN "modulo" TEXT;
ALTER TABLE "Falta" ADD COLUMN "hora" TEXT;

CREATE TABLE "CredencialWebFamilia" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "usuarioEnc" TEXT NOT NULL,
    "claveEnc" TEXT NOT NULL,
    "ultimaSync" TIMESTAMP(3),
    "ultimoIntento" TIMESTAMP(3),
    "error" TEXT,
    "rechazada" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CredencialWebFamilia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CredencialWebFamilia_userId_key" ON "CredencialWebFamilia"("userId");

ALTER TABLE "CredencialWebFamilia" ADD CONSTRAINT "CredencialWebFamilia_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
