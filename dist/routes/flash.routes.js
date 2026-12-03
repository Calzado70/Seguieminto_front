/* Gian Carlos ADSO */
import { Router } from "express";
import {
  archivo_plano,
  packing_list,
  entrega,
  inventario_inicial,
  materia,
  inventario_produccion,
} from "../controllers/home.controller.js";

const flashRoutes = Router();

flashRoutes.get("/plano", archivo_plano);
flashRoutes.get("/packing", packing_list);
flashRoutes.get("/entrega", entrega);
flashRoutes.get("/inicial", inventario_inicial);
flashRoutes.get("/materia", materia);
// Captura sin credenciales; administrar y validar exigen administrador.
flashRoutes.get("/inventario-produccion", inventario_produccion);

export default flashRoutes;