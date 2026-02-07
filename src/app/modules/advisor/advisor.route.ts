import { Router } from "express";
import { StudentControllers } from "./advisor.controller";

const router = Router();
router.get("/get-all-students", StudentControllers.getAllStudents);



export const AdvisorRoutes = router;