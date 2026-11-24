-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "convalidadas" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "groupId" INTEGER,
ADD COLUMN     "role" "Role" NOT NULL DEFAULT 'USER',
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Group" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "datos" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Group_nombre_key" ON "Group"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "Credential_moodleUid_key" ON "Credential"("moodleUid");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- ---------- Datos iniciales (escrito a mano) ----------
-- El horario que antes estaba fijo en client/src/data/horario.js pasa a ser el primer grupo.
INSERT INTO "Group" ("nombre", "datos", "updatedAt") VALUES ('2 GS DAW', '{"franjas":[{"id":"P1","inicio":"15:10","fin":"16:05"},{"id":"P2","inicio":"16:05","fin":"17:00"},{"id":"P3","inicio":"17:00","fin":"17:55"},{"id":"ESPLAI","inicio":"17:55","fin":"18:15","descanso":true,"texto":"Esplai"},{"id":"P4","inicio":"18:15","fin":"19:10"},{"id":"P5","inicio":"19:10","fin":"20:05"},{"id":"P6","inicio":"20:05","fin":"21:00"}],"profesorado":{"AEH":{"nombre":"Àngela Estornell Huguet","correo":"a.estornellhuguet@edu.gva.es"},"ECM":{"nombre":"Edgar Carbonell Martínez","correo":"e.carbonellmartine@edu.gva.es"},"IGG":{"nombre":"Isidro Gomar García","correo":""},"JCA":{"nombre":"José Castillo Aliaga","correo":"j.castilloaliaga@edu.gva.es"},"JSA":{"nombre":"Julia Sisternes Alacot","correo":""},"MSL":{"nombre":"Marc Semper Lloret","correo":"m.semperlloret@edu.gva.es"}},"asignaturas":{"servidor":{"corto":"Desarrollo web en entorno servidor","completo":"Desarrollo WEB en entorno servidor","codigo":"FP-2CFS,845144,GS,190","profesor":"MSL","grupo":"2 GS DAM/DAW","color":"#45B5B8"},"cliente":{"corto":"Desarrollo web en entorno cliente","completo":"Desarrollo WEB en entorno cliente","codigo":"FP-2CFS,845144,GS,190","profesor":"JCA","grupo":"2 GS DAM/DAW","color":"#B8B35C"},"interfaces":{"corto":"Diseño de interfaces","completo":"Diseño de interfaces WEB","codigo":"FP-2CFS,845144,GS,190","profesor":"IGG","grupo":"2 GS DAM/DAW","color":"#6DBE5E"},"despliegue":{"corto":"Despliegue de aplicaciones","completo":"Despliegue de aplicaciones WEB","codigo":"FP-2CFS,845144,GS,190","profesor":"ECM","grupo":"2 GS DAM/DAW","color":"#5B9BD5"},"nube":{"corto":"Introducción a la nube pública","completo":"Introducción a la nube pública","codigo":"FP-2CFS,845144,GS,190","profesor":"AEH","grupo":"2 GS DAM/DAW","color":"#A8D58E"},"proyecto":{"corto":"Proyecto intermodular","completo":"Proyecto intermodular 2 de Desarrollo de aplicaciones WEB","codigo":"FP-2CFS,845144,GS,190","profesor":"MSL","grupo":"2 GS DAM/DAW","color":"#B5615B"},"itinerario":{"corto":"Itinerario personal","completo":"Itinerario personal para la empleabilidad II","codigo":"FP-2CFS,829144,GS,190","profesor":"JSA","grupo":"1/2 GS ASIX","color":"#F4C08E"},"digitalizacion":{"corto":"Digitalización aplicada","completo":"Digitalización aplicada al sistema productivo","codigo":"FP-2CFS,845144,GS,190","profesor":"MSL","grupo":"2 GS DAM/DAW","color":"#C69BD0"},"sostenibilidad":{"corto":"Sostenibilidad aplicada","completo":"Sostenibilidad aplicada al sistema productivo","codigo":"FP-2CFS,845144,GS,190","profesor":"MSL","grupo":"2 GS DAM/DAW","color":"#A9D8E8"}},"horario":[{"dia":0,"asignatura":"servidor","desde":"P1","hasta":"P3"},{"dia":0,"asignatura":"nube","desde":"P4","hasta":"P5"},{"dia":0,"asignatura":"digitalizacion","desde":"P6","hasta":"P6"},{"dia":1,"asignatura":"servidor","desde":"P1","hasta":"P3"},{"dia":1,"asignatura":"sostenibilidad","desde":"P4","hasta":"P4"},{"dia":1,"asignatura":"interfaces","desde":"P5","hasta":"P6"},{"dia":2,"asignatura":"nube","desde":"P1","hasta":"P1"},{"dia":2,"asignatura":"interfaces","desde":"P2","hasta":"P3"},{"dia":2,"asignatura":"cliente","desde":"P4","hasta":"P6"},{"dia":3,"asignatura":"despliegue","desde":"P1","hasta":"P3"},{"dia":3,"asignatura":"cliente","desde":"P4","hasta":"P6"},{"dia":4,"asignatura":"proyecto","desde":"P1","hasta":"P3"},{"dia":4,"asignatura":"itinerario","desde":"P4","hasta":"P6"}]}'::jsonb, CURRENT_TIMESTAMP);

-- Los usuarios que ya existían (solo quien creó la app) quedan en ese grupo, como administradores,
-- y conservan las convalidaciones que antes estaban marcadas en el archivo.
UPDATE "User" SET
  "groupId" = (SELECT "id" FROM "Group" WHERE "nombre" = '2 GS DAW'),
  "role" = 'ADMIN',
  "convalidadas" = ARRAY['itinerario']::TEXT[];
