import { Router, type Response } from "express";
import { type ApiSuccessResponse } from "@pariksha/shared";
import { badRequest } from "../lib/errors.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { isValidUuid } from "../services/examSerialization.js";
import {
  exportStudentMarksheetPdf,
  getStudentPublishedResultDetail,
  getStudentResultsDashboard,
} from "../services/examGrading.js";

function sendSuccess<T>(res: Response, data: T, status = 200): void {
  res.setHeader("Cache-Control", "no-store, private, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
    requestId: res.locals.requestId as string | undefined,
  };
  res.status(status).json(payload);
}

export function createStudentResultsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireRoles("STUDENT"));

  router.get("/", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const dashboard = await getStudentResultsDashboard(user.id);
      sendSuccess(res, dashboard);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const examId = req.params.examId;
      if (!isValidUuid(examId)) {
        throw badRequest("Invalid exam identifier", "INVALID_ID");
      }
      const detail = await getStudentPublishedResultDetail({
        examId,
        studentId: user.id,
      });
      sendSuccess(res, detail);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/marksheet.pdf", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const examId = req.params.examId;
      if (!isValidUuid(examId)) {
        throw badRequest("Invalid exam identifier", "INVALID_ID");
      }

      const pdf = await exportStudentMarksheetPdf({
        examId,
        studentId: user.id,
        studentName: user.fullName,
        studentEmail: user.email,
      });

      res.setHeader("Cache-Control", "no-store, private, must-revalidate");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="marksheet-${examId}.pdf"`,
      );
      res.status(200).send(pdf);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
