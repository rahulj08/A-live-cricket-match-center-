import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { chatService } from "../services/chat";

export const chatRouter = Router({ mergeParams: true });

const postChatSchema = z.object({
  text: z.string().trim().min(1, "Message cannot be empty").max(500, "Message must be 500 characters or fewer"),
});

chatRouter.post("/:id/chat", requireAuth, async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const parsed = postChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid chat payload", details: parsed.error.flatten() });
      return;
    }

    const authUser = (req as typeof req & { user?: { id?: string } }).user;
    if (!authUser?.id) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const result = await chatService.sendMessage(matchId, authUser.id, parsed.data.text);
    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        res.status(404).json({ error: result.error });
        return;
      }
      if (result.code === "RATE_LIMITED") {
        res.setHeader("Retry-After", String(result.retryAfterSec));
        res.status(429).json({ error: result.error, retryAfterSec: result.retryAfterSec });
        return;
      }
      if (result.code === "DUPLICATE_SPAM") {
        res.status(409).json({ error: result.error });
        return;
      }
      res.status(422).json({
        error: result.error,
        categories: result.categories,
      });
      return;
    }

    res.status(201).json({ message: result.message });
  } catch (err) {
    next(err);
  }
});

chatRouter.get("/:id/chat", async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const messages = await chatService.listRecentMessages(matchId, 50);
    res.json({
      matchId,
      messages: messages.reverse(),
    });
  } catch (err) {
    next(err);
  }
});