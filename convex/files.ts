import { mutation } from "./_generated/server";
import { getCurrentUserOrThrow } from "./helpers";

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    // Only active users can upload receipts or avatars
    await getCurrentUserOrThrow(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});
