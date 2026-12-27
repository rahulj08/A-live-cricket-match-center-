import { Router } from "express";
import { z } from "zod";
import { answerMatchQuestion } from "../services/askMatch";

export const askRouter = Router({ mergeParams: true });

const askSchema = z.object({
  question: z.string().trim().min(2).max(300),
});

askRouter.post("/:id/ask", async (req, res, next) => {
  try {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid question payload" });
      return;
    }

    const matchId = String(req.params.id);
    const result = await answerMatchQuestion(matchId, parsed.data.question);
    res.json(result);
  } catch (err) {
    next(err);
  }
});