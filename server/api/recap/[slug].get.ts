import { recapSlugSchema } from "../../../shared/utils/schemas";
import { computeComparison, computeRecap } from "../../utils/recap";

export default defineEventHandler(async (event) => {
  const { year, month } = await getValidatedRouterParams(event, recapSlugSchema.parse);

  if (month < 1 || month > 12) {
    throw createError({ statusCode: 400, statusMessage: "Month must be 1-12" });
  }

  const recap = await computeRecap(year, month);
  recap.comparison = await computeComparison(recap, year, month);

  return recap;
});
