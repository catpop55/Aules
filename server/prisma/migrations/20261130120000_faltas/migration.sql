-- Contador de faltas: ajustes por alumno y tabla de faltas.
ALTER TABLE "Settings" ADD COLUMN "faltasPorcentaje" DOUBLE PRECISION NOT NULL DEFAULT 15;
ALTER TABLE "Settings" ADD COLUMN "faltasJustificadas" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "Falta" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "asignatura" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "franja" TEXT,
    "sesiones" INTEGER NOT NULL DEFAULT 1,
    "justificada" BOOLEAN NOT NULL DEFAULT false,
    "nota" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Falta_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Falta_userId_fecha_idx" ON "Falta"("userId", "fecha");

ALTER TABLE "Falta" ADD CONSTRAINT "Falta_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
